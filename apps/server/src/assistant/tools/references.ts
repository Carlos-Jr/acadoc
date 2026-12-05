/**
 * Ferramentas de bibliografia do chat do Assistente.
 *
 * A busca usa a API pública do Crossref com um timeout curto e nunca envia
 * dados do usuário; a inclusão por DOI reaproveita a mesma consulta da rota
 * `/bib/doi` (Crossref e, se precisar, doi.org).
 */
import type { DatabaseSync } from 'node:sqlite';
import {
  t,
  citationLabel,
  type BibEntry,
  type BibEntryType,
} from '@editmytex/shared';

import { insertBibEntry, listBibEntries } from '../../db/bib.js';
import { BIB_ENTRY_TYPES } from '../../http/schemas.js';
import { HttpError } from '../../http/errors.js';
import {
  bibTypeFromCrossref,
  cleanText,
  lookupDoi,
  normalizeDoi,
  suggestBibKey,
  uniqueBibKey,
} from '../../routes/doi.js';
import type { FetchLike } from '../client.js';

export const CROSSREF_SEARCH_URL = 'https://api.crossref.org/works';
export const REFERENCE_SEARCH_TIMEOUT_MS = 10_000;
export const DEFAULT_REFERENCE_LIMIT = 5;
export const MAX_REFERENCE_LIMIT = 10;
const CROSSREF_SELECT = 'DOI,title,author,editor,issued,container-title,publisher,type';

/** Candidato devolvido pela busca — não é salvo na bibliografia. */
export interface ReferenceCandidate {
  doi: string;
  titulo: string;
  autores: string[];
  ano: number | null;
  veiculo: string | null;
  tipo: BibEntryType;
}

/** Falha amigável da busca externa (rede, timeout ou resposta inválida). */
export class ReferenceSearchError extends Error {
  constructor(
    message = 'Não foi possível consultar o Crossref agora. Tente novamente em instantes.',
  ) {
    super(message);
    this.name = 'ReferenceSearchError';
  }
}

export interface ReferenceSearchOptions {
  fetchImpl?: FetchLike;
  timeoutMs?: number;
  /** Sinal externo (pedido HTTP); aborted também interrompe a busca. */
  signal?: AbortSignal;
}

interface CrossrefItem {
  [key: string]: unknown;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function asText(value: unknown): string {
  if (typeof value === 'string') return value;
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return '';
}

function firstText(value: unknown): string {
  if (Array.isArray(value)) {
    for (const item of value) {
      const text = cleanText(asText(item));
      if (text) return text;
    }
    return '';
  }
  return cleanText(asText(value));
}

function firstListText(value: unknown): string {
  if (Array.isArray(value)) {
    for (const item of value) {
      const text = cleanText(asText(item));
      if (text) return text;
    }
    return '';
  }
  return cleanText(asText(value));
}

function personName(value: unknown): string {
  if (!isRecord(value)) return cleanText(asText(value));
  const given = cleanText(asText(value.given));
  const family = cleanText(asText(value.family));
  if (given && family) return `${given} ${family}`;
  if (family) return family;
  return cleanText(asText(value.name)) || given;
}

function candidateAuthors(item: CrossrefItem): string[] {
  const source = Array.isArray(item.author)
    ? item.author
    : Array.isArray(item.editor)
      ? item.editor
      : [];
  return source.map(personName).filter(Boolean);
}

function candidateYear(item: CrossrefItem): number | null {
  for (const key of ['issued', 'published-print', 'published-online', 'published', 'created']) {
    const value = item[key];
    if (!isRecord(value)) continue;
    const parts = value['date-parts'];
    if (!Array.isArray(parts) || !Array.isArray(parts[0])) continue;
    const first = (parts[0] as unknown[])[0];
    const year =
      typeof first === 'number' ? first : Number.parseInt(asText(first), 10);
    if (Number.isFinite(year) && year > 0) return year;
  }
  return null;
}

/** Normaliza um item do Crossref para o formato usado pelo chat. */
export function candidateFromCrossref(item: CrossrefItem): ReferenceCandidate | null {
  const titulo = firstText(item.title);
  if (!titulo) return null;

  const veiculo =
    firstListText(item['container-title']) || cleanText(asText(item.publisher)) || null;

  return {
    doi: cleanText(asText(item.DOI)),
    titulo,
    autores: candidateAuthors(item),
    ano: candidateYear(item),
    veiculo: veiculo || null,
    tipo: bibTypeFromCrossref(asText(item.type), item),
  };
}

function normalizeLimit(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_REFERENCE_LIMIT;
  const integer = Math.trunc(value);
  return Math.min(MAX_REFERENCE_LIMIT, Math.max(1, integer));
}

/**
 * Busca referências bibliográficas no Crossref.
 *
 * Lança `ReferenceSearchError` (mensagem amigável) quando a rede falha, o
 * tempo esgota ou a resposta não é interpretável.
 */
export async function searchReferences(
  consulta: string,
  limite: number = DEFAULT_REFERENCE_LIMIT,
  options: ReferenceSearchOptions = {},
): Promise<ReferenceCandidate[]> {
  const query = consulta.trim();
  if (!query) return [];

  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  const controller = new AbortController();
  const timer = setTimeout(
    () => controller.abort(),
    options.timeoutMs ?? REFERENCE_SEARCH_TIMEOUT_MS,
  );
  // O pedido do navegador e o tempo limite se somam: qualquer um dos dois
  // aborta a consulta ao Crossref.
  const signal = options.signal
    ? AbortSignal.any([options.signal, controller.signal])
    : controller.signal;

  const params = new URLSearchParams({
    'query.bibliographic': query,
    rows: String(normalizeLimit(limite)),
    select: CROSSREF_SELECT,
  });

  try {
    const response = await fetchImpl(`${CROSSREF_SEARCH_URL}?${params.toString()}`, {
      headers: {
        Accept: 'application/json',
        'User-Agent': 'editMytex/0.1 (editor de documentos academicos)',
      },
      signal,
    });

    if (!response.ok) {
      try {
        await response.body?.cancel();
      } catch {
        // O corpo do erro não é usado.
      }
      throw new ReferenceSearchError();
    }

    let payload: unknown;
    try {
      payload = await response.json();
    } catch {
      throw new ReferenceSearchError(t('O Crossref devolveu uma resposta inválida. Tente novamente.'));
    }

    const items = isRecord(payload) && isRecord(payload.message) ? payload.message.items : null;
    if (!Array.isArray(items)) {
      throw new ReferenceSearchError(t('O Crossref devolveu uma resposta inválida. Tente novamente.'));
    }

    const candidates: ReferenceCandidate[] = [];
    for (const item of items) {
      if (!isRecord(item)) continue;
      const candidate = candidateFromCrossref(item);
      if (candidate) candidates.push(candidate);
    }
    return candidates;
  } catch (error) {
    if (error instanceof ReferenceSearchError) throw error;
    throw new ReferenceSearchError();
  } finally {
    clearTimeout(timer);
  }
}

// ---------------------------------------------------------------------------
// Biblioteca do projeto
// ---------------------------------------------------------------------------

/** Entrada resumida para o modelo (sem o conteúdo completo dos campos). */
export interface ReferenceSummary {
  chave: string;
  tipo: BibEntryType;
  autores: string;
  ano: string;
  titulo: string;
  doi: string;
}

function normalizeSearch(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

export function referenceSummary(entry: BibEntry): ReferenceSummary {
  return {
    chave: entry.key,
    tipo: entry.type,
    autores: entry.fields.author ?? entry.fields.editor ?? '',
    ano: entry.fields.year ?? '',
    titulo: entry.fields.title ?? '',
    doi: entry.fields.doi ?? '',
  };
}

/** Rótulo curto de citação, ex.: "Vaswani et al. (2017)". */
export function referenceLabel(entry: { fields: Record<string, string> }): string {
  return citationLabel(entry, 'narrative');
}

export function listReferences(
  db: DatabaseSync,
  projectId: string,
  busca?: string,
): ReferenceSummary[] {
  const entries = listBibEntries(db, projectId).map(referenceSummary);
  const term = normalizeSearch(busca?.trim() ?? '');
  if (!term) return entries;

  return entries.filter((entry) =>
    normalizeSearch(
      `${entry.chave} ${entry.autores} ${entry.ano} ${entry.titulo} ${entry.doi} ${entry.tipo}`,
    ).includes(term),
  );
}

function findEntryByDoi(
  db: DatabaseSync,
  projectId: string,
  doi: string,
): BibEntry | null {
  const normalized = normalizeDoi(doi)?.toLowerCase() ?? null;
  if (!normalized) return null;
  return (
    listBibEntries(db, projectId).find((entry) => {
      const value = entry.fields.doi;
      if (typeof value !== 'string') return false;
      return normalizeDoi(value)?.toLowerCase() === normalized;
    }) ?? null
  );
}

export interface AddedReference {
  entry: BibEntry;
  /** false quando a referência já existia no projeto. */
  created: boolean;
}

/**
 * Inclui a referência de um DOI. Um DOI já presente devolve a entrada
 * existente, sem duplicar.
 */
export async function addReferenceByDoi(
  db: DatabaseSync,
  projectId: string,
  rawDoi: string,
  options: { fetchImpl?: FetchLike } = {},
): Promise<AddedReference> {
  // A consulta é a mesma da rota REST; erros de rede/DOI inexistente chegam
  // como HttpError e são traduzidos pelo executor da ferramenta.
  const draft = await lookupDoi(rawDoi, options.fetchImpl);
  const doi = normalizeDoi(draft.fields.doi ?? '') ?? normalizeDoi(rawDoi);
  if (doi) {
    const existing = findEntryByDoi(db, projectId, doi);
    if (existing) return { entry: existing, created: false };
  }

  const key = uniqueBibKey(db, projectId, draft.suggestedKey);
  const entry = insertBibEntry(db, {
    projectId,
    key,
    type: draft.type,
    fields: draft.fields,
  });
  return { entry, created: true };
}

export interface ReferenceDataInput {
  key?: string;
  type: BibEntryType;
  fields: Record<string, string>;
}

/**
 * Valida os campos mínimos de uma referência informada pelo usuário/modelo.
 * Devolve a mensagem de erro ou `null` quando está completa.
 */
export function referenceDataProblem(input: ReferenceDataInput): string | null {
  if (!BIB_ENTRY_TYPES.includes(input.type)) {
    return 'Informe o tipo da referência (type).';
  }

  const title = (input.fields.title ?? '').trim();
  if (!title) return 'Informe o título da referência (fields.title).';

  const authors =
    (input.fields.author ?? '').trim() ||
    (input.fields.editor ?? '').trim() ||
    (input.fields.institution ?? '').trim() ||
    (input.fields.organization ?? '').trim();
  if (!authors) {
    return 'Informe o autor ou a instituição da referência (fields.author ou fields.institution).';
  }

  const year = (input.fields.year ?? '').trim();
  if (!/^\d{4}$/.test(year)) return 'Informe o ano da referência com quatro dígitos (fields.year).';

  return null;
}

/** Inclui uma referência a partir de dados já fornecidos (não consulta a rede). */
export function addReferenceFromData(
  db: DatabaseSync,
  projectId: string,
  input: ReferenceDataInput,
): AddedReference {
  const doi = normalizeDoi(input.fields.doi ?? '');
  if (doi) {
    const existing = findEntryByDoi(db, projectId, doi);
    if (existing) return { entry: existing, created: false };
  }

  const base =
    (input.key ?? '').trim() ||
    suggestBibKey(input.fields.author ?? input.fields.editor ?? '', input.fields.year ?? '');
  const key = uniqueBibKey(db, projectId, base);

  const entry = insertBibEntry(db, {
    projectId,
    key,
    type: input.type,
    fields: input.fields,
  });
  return { entry, created: true };
}

/** Converte um erro da consulta de DOI em mensagem amigável para a ferramenta. */
export function referenceLookupMessage(error: unknown): string {
  if (error instanceof HttpError) return error.message;
  return 'Não foi possível consultar o DOI agora. Tente novamente em instantes.';
}
