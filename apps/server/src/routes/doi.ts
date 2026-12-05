/**
 * Consulta de DOI para a bibliografia.
 *
 * A fonte principal é a API JSON do Crossref (metadados completos); quando ela
 * não responde, o fallback é o BibTeX servido por doi.org. A entrada devolvida
 * NÃO é salva: o cliente mostra o formulário preenchido para o usuário revisar.
 */
import type { DatabaseSync } from 'node:sqlite';
import type { FastifyInstance } from 'fastify';
import {
  t,
  parseBibtex,
  type BibEntryInput,
  type BibEntryType,
} from '@editmytex/shared';

import type { Config } from '../config.js';
import type { Guards } from '../auth/guard.js';
import { findBibEntryByKey } from '../db/bib.js';
import { HttpError, notFoundError, validationError } from '../http/errors.js';
import { currentUser, loadProjectForUser } from './helpers.js';

const CROSSREF_WORKS_URL = 'https://api.crossref.org/works/';
const DOI_RESOLVER_URL = 'https://doi.org/';
const LOOKUP_TIMEOUT_MS = 20_000;
const USER_AGENT = 'editMytex/0.1 (editor de documentos academicos)';

type FetchLike = (input: string | URL | Request, init?: RequestInit) => Promise<Response>;
type CrossrefMessage = Record<string, unknown>;

export interface DoiEntryDraft {
  type: BibEntryType;
  fields: Record<string, string>;
  /** Chave derivada de sobrenome + ano, ainda não verificada no projeto */
  suggestedKey: string;
}

class DoiLookupError extends Error {}

// ---------------------------------------------------------------------------
// Texto
// ---------------------------------------------------------------------------

const LATIN_ENTITIES: Record<string, number> = {
  Agrave: 0xc0, agrave: 0xe0, Aacute: 0xc1, aacute: 0xe1, Acirc: 0xc2, acirc: 0xe2,
  Atilde: 0xc3, atilde: 0xe3, Auml: 0xc4, auml: 0xe4, Aring: 0xc5, aring: 0xe5,
  AElig: 0xc6, aelig: 0xe6, Ccedil: 0xc7, ccedil: 0xe7, Egrave: 0xc8, egrave: 0xe8,
  Eacute: 0xc9, eacute: 0xe9, Ecirc: 0xca, ecirc: 0xea, Euml: 0xcb, euml: 0xeb,
  Igrave: 0xcc, igrave: 0xec, Iacute: 0xcd, iacute: 0xed, Icirc: 0xce, icirc: 0xee,
  Iuml: 0xcf, iuml: 0xef, ETH: 0xd0, eth: 0xf0, Ntilde: 0xd1, ntilde: 0xf1,
  Ograve: 0xd2, ograve: 0xf2, Oacute: 0xd3, oacute: 0xf3, Ocirc: 0xd4, ocirc: 0xf4,
  Otilde: 0xd5, otilde: 0xf5, Ouml: 0xd6, ouml: 0xf6, Oslash: 0xd8, oslash: 0xf8,
  Ugrave: 0xd9, ugrave: 0xf9, Uacute: 0xda, uacute: 0xfa, Ucirc: 0xdb, ucirc: 0xfb,
  Uuml: 0xdc, uuml: 0xfc, Yacute: 0xdd, yacute: 0xfd, THORN: 0xde, thorn: 0xfe,
  szlig: 0xdf, Yuml: 0x178, yuml: 0xff,
};

const NAMED_ENTITIES: Record<string, string> = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00a0', ensp: '\u2002',
  emsp: '\u2003', thinsp: '\u2009', ndash: '\u2013', mdash: '\u2014', hellip: '\u2026',
  laquo: '\u00ab', raquo: '\u00bb', lsquo: '\u2018', rsquo: '\u2019', ldquo: '\u201c',
  rdquo: '\u201d', bull: '\u2022', middot: '\u00b7', deg: '\u00b0', times: '\u00d7',
  divide: '\u00f7', copy: '\u00a9', reg: '\u00ae', trade: '\u2122', minus: '\u2212',
  plusmn: '\u00b1', frac12: '\u00bd', sup2: '\u00b2', sup3: '\u00b3', micro: '\u00b5',
};

/** Decodifica entidades HTML nomeadas e numéricas. */
export function decodeHtmlEntities(input: string): string {
  return input.replace(/&(#x?[0-9a-fA-F]+|[a-zA-Z][a-zA-Z0-9]+);/g, (match, body: string) => {
    if (body.startsWith('#')) {
      const isHex = body[1] === 'x' || body[1] === 'X';
      const code = Number.parseInt(isHex ? body.slice(2) : body.slice(1), isHex ? 16 : 10);
      if (Number.isFinite(code) && code > 0 && code <= 0x10ffff) {
        return String.fromCodePoint(code);
      }
      return match;
    }
    if (body in LATIN_ENTITIES) return String.fromCharCode(LATIN_ENTITIES[body]!);
    return NAMED_ENTITIES[body] ?? NAMED_ENTITIES[body.toLowerCase()] ?? match;
  });
}

/** Remove tags (JATS/HTML), entidades, chaves de proteção e espaços extras. */
export function cleanText(value: string): string {
  let output = decodeHtmlEntities(value);
  output = output.replace(/<[^>]*>/g, ' ');
  output = decodeHtmlEntities(output);
  return output
    .replace(/[{}]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .normalize('NFC');
}

/** Títulos de referência em caixa alta, preservando acentos. */
export function normalizeTitle(value: string): string {
  return cleanText(value).toLocaleUpperCase('pt-BR');
}

function asText(value: unknown): string {
  if (typeof value === 'string') return value;
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return '';
}

function firstText(value: unknown): string {
  if (Array.isArray(value)) {
    for (const item of value) {
      const text = asText(item);
      if (text) return text;
    }
    return '';
  }
  return asText(value);
}

function textList(value: unknown): string[] {
  if (!Array.isArray(value)) {
    const single = cleanText(asText(value));
    return single ? [single] : [];
  }
  return value.map((item) => cleanText(asText(item))).filter(Boolean);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

// ---------------------------------------------------------------------------
// Crossref → BibTeX
// ---------------------------------------------------------------------------

/** Mapeia o tipo do Crossref para um dos tipos aceitos pelo contrato. */
export function bibTypeFromCrossref(rawType: string, message: CrossrefMessage = {}): BibEntryType {
  switch (rawType.toLowerCase()) {
    case 'journal-article':
      return 'article';
    case 'proceedings-article':
      return 'inproceedings';
    case 'book':
    case 'monograph':
    case 'edited-book':
    case 'reference-book':
      return 'book';
    case 'book-chapter':
    case 'reference-entry':
      return 'incollection';
    case 'dissertation': {
      const hint = [message.subtype, message.degree, message.genre]
        .flatMap((value) => (Array.isArray(value) ? value : [value]))
        .map((value) => asText(value))
        .join(' ')
        .toLowerCase();
      return /master|mestrado|msc/.test(hint) ? 'mastersthesis' : 'phdthesis';
    }
    case 'report':
    case 'standard':
      return 'techreport';
    case 'posted-content':
      return 'misc';
    default:
      return 'misc';
  }
}

function formatPeople(value: unknown): string {
  if (!Array.isArray(value)) return '';
  return value
    .map((person) => {
      if (!isRecord(person)) return cleanText(asText(person));
      const family = cleanText(asText(person.family));
      const given = cleanText(asText(person.given));
      if (family && given) return `${family}, ${given}`;
      if (family) return family;
      const literal = cleanText(asText(person.name));
      return literal || given;
    })
    .filter(Boolean)
    .join(' and ');
}

const DATE_KEYS = ['published-print', 'issued', 'published-online', 'published', 'created'];

function pickDate(message: CrossrefMessage): number[] {
  for (const key of DATE_KEYS) {
    const value = message[key];
    if (!isRecord(value)) continue;
    const parts = value['date-parts'];
    if (!Array.isArray(parts) || !Array.isArray(parts[0])) continue;
    const numbers = (parts[0] as unknown[])
      .map((part) => (typeof part === 'number' ? part : Number.parseInt(asText(part), 10)))
      .filter((part) => Number.isFinite(part) && part > 0);
    if (numbers.length > 0) return numbers;
  }
  return [];
}

function normalizePages(value: string): string {
  return cleanText(value)
    .replace(/\s*[-\u2010\u2011\u2012\u2013\u2014\u2015]\s*/g, '--')
    .replace(/-{3,}/g, '--');
}

function firstFamily(authors: string): string {
  const first = authors.split(' and ')[0]?.trim() ?? '';
  const comma = first.indexOf(',');
  return (comma > 0 ? first.slice(0, comma) : first).trim();
}

/** Token ASCII em minúsculas para chaves BibTeX (sem acentos nem espaços). */
function keyToken(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

/** Chave sugerida no formato sobrenome + ano (ex.: lecun2015). */
export function suggestBibKey(author: string, year: string, fallback = 'referencia'): string {
  const family = keyToken(firstFamily(author)) || keyToken(fallback) || 'referencia';
  const digits = year.replace(/[^0-9]/g, '').slice(0, 4);
  return `${family}${digits}`;
}

/** Converte o `message` do Crossref em uma entrada pronta para revisão. */
export function bibEntryFromCrossref(message: CrossrefMessage, fallbackDoi: string): DoiEntryDraft {
  const type = bibTypeFromCrossref(asText(message.type), message);
  const fields: Record<string, string> = {};

  const set = (key: string, value: string): void => {
    if (value) fields[key] = value;
  };

  set('title', normalizeTitle(firstText(message.title)));

  const authors = formatPeople(message.author);
  if (authors) {
    set('author', authors);
  } else {
    set('author', formatPeople(message.editor));
  }
  if (authors) set('editor', formatPeople(message.editor));

  const containers = textList(message['container-title']);
  const shortContainers = textList(message['short-container-title']);

  if (type === 'article') {
    set('journal', containers[0] ?? shortContainers[0] ?? '');
  } else if (type === 'inproceedings' || type === 'incollection' || type === 'inbook') {
    // O último container é o título do livro/anais; o primeiro costuma ser a série.
    set('booktitle', containers[containers.length - 1] ?? '');
    if (containers.length > 1) set('series', containers[0] ?? '');
  } else if (type === 'book') {
    set('series', containers[0] ?? '');
  }

  set('volume', cleanText(asText(message.volume)));
  set('number', cleanText(asText(message.issue) || asText(message.number)));
  set('pages', normalizePages(asText(message.page)));
  set('publisher', cleanText(asText(message.publisher)));
  set('address', cleanText(asText(message['publisher-location'])));
  set('edition', cleanText(asText(message.edition)));

  const date = pickDate(message);
  set('year', date[0] ? String(date[0]) : '');
  set('month', date[1] ? String(date[1]) : '');

  set('doi', cleanText(asText(message.DOI) || fallbackDoi));
  set('url', cleanText(asText(message.URL) || `${DOI_RESOLVER_URL}${fallbackDoi}`));
  set('issn', firstText(message.ISSN).trim());
  set('isbn', firstText(message.ISBN).trim());

  return {
    type,
    fields,
    suggestedKey: suggestBibKey(fields.author ?? '', fields.year ?? ''),
  };
}

// ---------------------------------------------------------------------------
// Consulta
// ---------------------------------------------------------------------------

/** Aceita DOI puro, `doi:` ou URL de doi.org. */
export function normalizeDoi(raw: string): string | null {
  let value = raw.trim();
  if (!value) return null;

  value = value.replace(/^doi:\s*/i, '');
  const url = /^https?:\/\/(?:dx\.)?doi\.org\/(.+)$/i.exec(value);
  if (url?.[1]) value = url[1];

  try {
    value = decodeURIComponent(value);
  } catch {
    // Mantém o valor original quando a sequência de escape é inválida.
  }

  value = value.trim();
  return /^10\.\d{4,9}\/\S+$/.test(value) ? value : null;
}

/** Codifica cada segmento do DOI, preservando as barras do caminho. */
function doiPath(doi: string): string {
  return doi.split('/').map((segment) => encodeURIComponent(segment)).join('/');
}

function requestInit(accept: string): RequestInit {
  return {
    headers: { Accept: accept, 'User-Agent': USER_AGENT },
    redirect: 'follow',
    signal: AbortSignal.timeout(LOOKUP_TIMEOUT_MS),
  };
}

async function fetchFromCrossref(
  doi: string,
  fetchImpl: FetchLike,
): Promise<DoiEntryDraft | null> {
  const response = await fetchImpl(
    `${CROSSREF_WORKS_URL}${doiPath(doi)}`,
    requestInit('application/json'),
  );
  if (response.status === 404) return null;
  if (!response.ok) throw new DoiLookupError(t('Crossref indisponível.'));

  const payload = (await response.json().catch(() => null)) as unknown;
  const message = isRecord(payload) ? payload.message : null;
  if (!isRecord(message)) throw new DoiLookupError(t('Resposta do Crossref inválida.'));
  return bibEntryFromCrossref(message, doi);
}

async function fetchFromDoiOrg(doi: string, fetchImpl: FetchLike): Promise<DoiEntryDraft | null> {
  const response = await fetchImpl(
    `${DOI_RESOLVER_URL}${doiPath(doi)}`,
    requestInit('application/x-bibtex'),
  );
  if (response.status === 404) return null;
  if (!response.ok) throw new DoiLookupError(t('doi.org indisponível.'));

  const body = await response.text();
  if (!body.trim()) throw new DoiLookupError(t('Resposta BibTeX vazia.'));

  const parsed = parseBibtex(body);
  const entry = parsed.entries[0];
  if (!entry) throw new DoiLookupError(t('BibTeX inválido.'));

  const fields: Record<string, string> = {};
  for (const [key, value] of Object.entries(entry.fields)) {
    fields[key] = key === 'title' ? normalizeTitle(value) : cleanText(value);
  }

  return {
    type: entry.type,
    fields,
    suggestedKey: suggestBibKey(
      fields.author ?? '',
      fields.year ?? '',
      entry.key ? keyToken(entry.key) : 'referencia',
    ),
  };
}

/**
 * Consulta o DOI no Crossref e, se necessário, no doi.org.
 * Lança 404 (`not_found`) quando o DOI não existe e 502 (`lookup_failed`)
 * quando nenhuma fonte pôde ser consultada.
 */
export async function lookupDoi(
  rawDoi: string,
  fetchImpl: FetchLike = fetch,
): Promise<DoiEntryDraft> {
  const doi = normalizeDoi(rawDoi);
  if (!doi) throw validationError(t('Informe um DOI válido. Exemplo: 10.1038/nature14539.'));

  let sawNotFound = false;

  try {
    const entry = await fetchFromCrossref(doi, fetchImpl);
    if (entry) return entry;
    sawNotFound = true;
  } catch {
    // Segue para o fallback do doi.org.
  }

  try {
    const entry = await fetchFromDoiOrg(doi, fetchImpl);
    if (entry) return entry;
    sawNotFound = true;
  } catch {
    // Ambas as fontes falharam; a resposta abaixo diferencia 404 de 502.
  }

  if (sawNotFound) throw notFoundError(t('DOI não encontrado. Confira o código informado.'));
  throw new HttpError(
    502,
    'lookup_failed',
    t('Não foi possível consultar o DOI agora. Tente novamente em instantes.'),
  );
}

/** Primeira chave livre: base, basea, baseb… */
export function uniqueBibKey(db: DatabaseSync, projectId: string, base: string): string {
  const normalized = keyToken(base) || 'referencia';
  if (!findBibEntryByKey(db, projectId, normalized)) return normalized;

  for (let index = 0; index < 26; index += 1) {
    const candidate = `${normalized}${String.fromCharCode(97 + index)}`;
    if (!findBibEntryByKey(db, projectId, candidate)) return candidate;
  }

  for (let index = 2; index < 1000; index += 1) {
    const candidate = `${normalized}${index}`;
    if (!findBibEntryByKey(db, projectId, candidate)) return candidate;
  }

  return `${normalized}${Date.now()}`;
}

export interface DoiRoutesDeps {
  db: DatabaseSync;
  config: Config;
  guards: Guards;
}

export function registerDoiRoutes(app: FastifyInstance, deps: DoiRoutesDeps): void {
  const { db, guards } = deps;
  const authenticated = { preHandler: guards.requireUser };

  app.post('/api/projects/:id/bib/doi', authenticated, async (request) => {
    const user = currentUser(request);
    const { id } = request.params as { id: string };
    // Consultar não salva, mas a inclusão de referências é feita por editores.
    const { project } = loadProjectForUser(db, id, user, 'editor');

    const body = isRecord(request.body) ? request.body : {};
    const raw = typeof body.doi === 'string' ? body.doi : '';
    if (!raw.trim()) throw validationError(t('Informe o DOI da referência.'));

    const draft = await lookupDoi(raw);
    const key = uniqueBibKey(db, project.id, draft.suggestedKey);
    const entry: BibEntryInput = { key, type: draft.type, fields: draft.fields };

    return { entry };
  });
}
