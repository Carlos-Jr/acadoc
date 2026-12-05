/**
 * Conversão das entradas da bibliografia para CSL JSON.
 *
 * O Pandoc entende BibTeX, mas o mapeamento automático de alguns tipos perde
 * informação (por exemplo, o `booktitle` de `@inproceedings` não aparece no
 * estilo ABNT) e produz gêneros indesejados para teses. Gerar o CSL JSON
 * diretamente permite controlar o tipo e o campo de destino de cada entrada e
 * manter a mesma referência nos três estilos.
 */
import { decodeLatexText, type BibEntry, type CitationStyle } from '@editmytex/shared';

interface CslName {
  family?: string;
  given?: string;
  suffix?: string;
  literal?: string;
}

interface CslDate {
  'date-parts': number[][];
}

export interface CslItem {
  id: string;
  type: string;
  author?: CslName[];
  editor?: CslName[];
  title?: string;
  'container-title'?: string;
  'collection-title'?: string;
  publisher?: string;
  'publisher-place'?: string;
  issued?: CslDate;
  accessed?: CslDate;
  volume?: string;
  issue?: string;
  page?: string;
  edition?: string;
  genre?: string;
  number?: string;
  'chapter-number'?: string;
  DOI?: string;
  ISBN?: string;
  ISSN?: string;
  URL?: string;
  note?: string;
  event?: string;
}

/** Tipo CSL correspondente a cada tipo aceito pela biblioteca. */
const CSL_TYPES = {
  article: 'article-journal',
  book: 'book',
  inbook: 'chapter',
  incollection: 'chapter',
  inproceedings: 'paper-conference',
  mastersthesis: 'thesis',
  phdthesis: 'thesis',
  techreport: 'report',
  online: 'webpage',
  misc: 'document',
  unpublished: 'manuscript',
} as const satisfies Record<BibEntry['type'], string>;

/**
 * Converte as entradas para o formato CSL JSON usado pelo `--citeproc`.
 *
 * O estilo de citação é necessário apenas para contornar uma particularidade
 * do CSL da ABNT: em `paper-conference` o nome do evento sai uma única vez (em
 * caixa alta, pelo próprio CSL), e o `booktitle` vira o evento quando não há um
 * campo `eventtitle`/`event` que o substitua.
 */
export function bibToCslJson(entries: BibEntry[], citationStyle: CitationStyle): string {
  const items = entries.map((entry) => entryToCsl(entry, citationStyle));
  return `${JSON.stringify(items, null, 2)}\n`;
}

function entryToCsl(entry: BibEntry, citationStyle: CitationStyle): CslItem {
  const fields = normalizeFields(entry.fields);
  const type = CSL_TYPES[entry.type];
  const item: CslItem = { id: entry.key, type };

  const author = namesField(fields.get('author'));
  if (author.length > 0) item.author = author;

  const editor = namesField(fields.get('editor'));
  if (editor.length > 0) item.editor = editor;

  assignText(item, 'title', fields.get('title'));
  assignText(item, 'collection-title', fields.get('series'));
  assignText(item, 'publisher-place', fields.get('address') ?? fields.get('location'));
  assignText(item, 'publisher', publisherOf(entry.type, fields));
  assignText(item, 'volume', fields.get('volume'));
  if (entry.type === 'article') assignText(item, 'issue', fields.get('number'));
  assignText(item, 'edition', fields.get('edition'));
  assignText(item, 'note', fields.get('note') ?? fields.get('howpublished'));
  assignText(item, 'DOI', fields.get('doi'));
  assignText(item, 'ISBN', fields.get('isbn'));
  assignText(item, 'ISSN', fields.get('issn'));
  assignText(item, 'URL', fields.get('url'));
  assignText(item, 'chapter-number', fields.get('chapter'));

  const pages = fields.get('pages');
  if (pages) item.page = pages.replace(/\s*--+\s*/g, '-');

  const issued = parseDate(fields.get('year') || fields.get('date'));
  if (issued) item.issued = issued;

  const accessed = parseDate(fields.get('urldate') || fields.get('accessdate'));
  if (accessed) item.accessed = accessed;

  if (entry.type === 'techreport') {
    const reportNumber = fields.get('number');
    if (reportNumber) item.number = reportNumber;
  }

  if (entry.type === 'mastersthesis' || entry.type === 'phdthesis') {
    // Sem `type` explícito, não definir `genre`: o CSL da ABNT imprime
    // "mathesis" cru quando o gênero vem do BibTeX.
    assignText(item, 'genre', fields.get('type'));
  } else if (entry.type === 'techreport') {
    assignText(item, 'genre', fields.get('type'));
  } else if (entry.type === 'online') {
    assignText(item, 'genre', fields.get('type'));
  }

  applyContainer(entry.type, fields, item, citationStyle);

  return item;
}

/** Coloca o título do veículo (revista, livro ou anais) no campo correto. */
function applyContainer(
  type: BibEntry['type'],
  fields: Map<string, string>,
  item: CslItem,
  citationStyle: CitationStyle,
): void {
  const container = optionalText(type === 'article'
    ? fields.get('journal') ?? fields.get('journaltitle')
    : type === 'inbook' || type === 'incollection' || type === 'inproceedings'
      ? fields.get('booktitle')
      : undefined);

  const explicitEvent = optionalText(fields.get('eventtitle') ?? fields.get('event'));

  if (!container) {
    if (type === 'inproceedings') {
      const event = explicitEvent ?? optionalText(fields.get('organization'));
      if (event) item.event = event;
    }
    return;
  }

  if (type === 'inproceedings' && (citationStyle === 'abnt' || citationStyle === 'abnt-numeric')) {
    // No CSL da ABNT o nome do evento sai uma vez em caixa alta ("In: NOME DO
    // EVENTO, ano. Anais [...]"). Quando não há um evento explícito, o próprio
    // `booktitle` é o nome do evento: repetir em `container-title` duplicaria o
    // texto. Com um evento explícito, o `booktitle` continua sendo os anais.
    // Se `eventtitle` apenas repete o `booktitle`, vale a mesma regra.
    const event = explicitEvent && sameText(explicitEvent, container) ? undefined : explicitEvent;
    item.event = event ?? container;
    if (event) item['container-title'] = container;
    return;
  }

  if (type === 'inproceedings' && explicitEvent) item.event = explicitEvent;
  item['container-title'] = container;
}

function publisherOf(type: BibEntry['type'], fields: Map<string, string>): string | undefined {
  if (type === 'mastersthesis' || type === 'phdthesis') {
    return fields.get('school') ?? fields.get('institution') ?? fields.get('publisher');
  }
  if (type === 'techreport') {
    return fields.get('institution') ?? fields.get('publisher');
  }
  return fields.get('publisher') ?? fields.get('school') ?? fields.get('institution');
}

function normalizeFields(fields: Record<string, string>): Map<string, string> {
  const map = new Map<string, string>();
  for (const [key, value] of Object.entries(fields)) {
    map.set(key.trim().toLowerCase(), value);
  }
  return map;
}

function assignText<K extends keyof CslItem>(
  item: CslItem,
  key: K,
  raw: string | undefined,
): void {
  if (!raw) return;
  const text = cleanText(raw);
  if (text) item[key] = text as CslItem[K];
}

function cleanText(raw: string): string {
  return decodeLatexText(raw).replace(/\s+/g, ' ').trim();
}

/** Texto limpo ou `undefined` quando o campo está vazio. */
function optionalText(raw: string | undefined): string | undefined {
  if (!raw) return undefined;
  return cleanText(raw) || undefined;
}

/** Compara dois campos ignorando diferenças de caixa e espaçamento. */
function sameText(left: string, right: string): boolean {
  return cleanText(left).toLocaleLowerCase('pt-BR') === cleanText(right).toLocaleLowerCase('pt-BR');
}

// ---------------------------------------------------------------------------
// Nomes
// ---------------------------------------------------------------------------

/** Divide a lista de autores respeitando chaves e comandos LaTeX. */
function splitNames(raw: string): string[] {
  const names: string[] = [];
  let depth = 0;
  let start = 0;

  for (let index = 0; index < raw.length; index += 1) {
    const char = raw[index];
    if (char === '\\') {
      index += 1;
      continue;
    }
    if (char === '{') {
      depth += 1;
      continue;
    }
    if (char === '}') {
      depth = Math.max(0, depth - 1);
      continue;
    }
    if (depth !== 0 || !/\s/.test(char ?? '')) continue;

    const separator = /^\s+and\s+/i.exec(raw.slice(index));
    if (!separator) continue;

    names.push(raw.slice(start, index));
    index += separator[0].length - 1;
    start = index + 1;
  }

  names.push(raw.slice(start));
  return names.map((name) => name.trim()).filter(Boolean);
}

function namesField(raw: string | undefined): CslName[] {
  if (!raw) return [];

  return splitNames(raw)
    .map(parseName)
    .filter((name): name is CslName => name !== null);
}

function parseName(raw: string): CslName | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  // Nome institucional entre chaves: " {World Health Organization}".
  if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
    const literal = cleanText(trimmed.slice(1, -1));
    return literal ? { literal } : null;
  }

  const text = cleanText(trimmed);
  if (!text) return null;

  const parts = text.split(',').map((part) => part.trim());
  if (parts.length >= 2) {
    const family = parts[0]!;
    if (parts.length >= 3) {
      return { family, suffix: parts[1]!, given: parts.slice(2).join(', ') };
    }
    return { family, given: parts[1]! };
  }

  const tokens = text.split(' ');
  if (tokens.length === 1) return { literal: text };

  const family = tokens.pop()!;
  return { family, given: tokens.join(' ') };
}

// ---------------------------------------------------------------------------
// Datas
// ---------------------------------------------------------------------------

const MONTHS: Record<string, number> = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6,
  jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12,
  fev: 2, abr: 4, mai: 5, ago: 8, set: 9, out: 10,
  dez: 12,
};

/** Aceita `2017`, `2017-05`, `2017-05-10` e `10 jan. 2024`. */
function parseDate(raw: string | undefined): CslDate | undefined {
  if (!raw) return undefined;
  const text = cleanText(raw);
  if (!text) return undefined;

  const iso = /^(\d{4})(?:-(\d{1,2}))?(?:-(\d{1,2}))?$/.exec(text);
  if (iso) {
    const parts = [Number(iso[1])];
    if (iso[2]) parts.push(Number(iso[2]));
    if (iso[3]) parts.push(Number(iso[3]));
    return { 'date-parts': [parts] };
  }

  const dayMonthYear = /^(\d{1,2})\.?\s+([A-Za-zÀ-ÿ]+)\.?\s+(\d{4})$/.exec(text);
  if (dayMonthYear) {
    const month = MONTHS[dayMonthYear[2]!.slice(0, 3).toLowerCase()];
    if (month) {
      return { 'date-parts': [[Number(dayMonthYear[3]), month, Number(dayMonthYear[1])]] };
    }
  }

  const year = /^(\d{4})$/.exec(text);
  if (year) return { 'date-parts': [[Number(year[1])]] };

  return undefined;
}
