/**
 * Rótulos de citação usados no editor e na interface.
 */
import type { BibEntryInput } from '../api.js';
import type { CitationStyle } from '../types.js';
import { decodeLatexText } from './parse.js';

export type CitationMode = 'narrative' | 'parenthetical';

export interface CitationSource {
  fields: Record<string, string>;
}

export interface FormatCitationOptions {
  mode: CitationMode;
  style: CitationStyle;
  /** Localização na obra, ex.: "p. 10". */
  locator?: string | null;
  /** Número de cada chave pela ordem da primeira citação (estilo IEEE). */
  numbers?: Map<string, number>;
}

/**
 * Monta o rótulo curto de citação de uma entrada.
 *
 * - narrativa: `Vaswani et al. (2017)`, `Silva (2024)`, `Silva e Souza (2024)`
 * - parentética: `(Vaswani et al., 2017)`, `(Silva, 2024)`
 */
export function citationLabel(entry: CitationSource, mode: CitationMode): string {
  const authors = authorNames(entry.fields);
  const year = entryYear(entry.fields);
  const names = formatAuthorNames(authors);

  return mode === 'narrative' ? `${names} (${year})` : `(${names}, ${year})`;
}

/**
 * Monta a citação completa conforme o estilo do documento.
 *
 * - ABNT: até três autores separados por `;`, `et al.` a partir de quatro;
 *   narrativa com vírgulas e `e` antes do último autor.
 * - APA: `&` na parentética e `e` na narrativa; `et al.` a partir de três.
 * - IEEE: `[n]` pela ordem da primeira citação no documento.
 */
export function formatCitation(
  entries: BibEntryInput[],
  options: FormatCitationOptions,
): string {
  if (entries.length === 0) return '';

  const locator = options.locator?.trim() ?? '';

  if (options.style === 'ieee') {
    return formatIeee(entries, locator, options.numbers);
  }

  const lastIndex = entries.length - 1;
  const items = entries.map((entry, index) => {
    const names = formatAuthorList(authorNames(entry.fields), options.style, options.mode);
    const year = entryYear(entry.fields);
    const location = index === lastIndex && locator ? `, ${locator}` : '';

    return options.mode === 'narrative'
      ? `${names} (${year}${location})`
      : `${names}, ${year}${location}`;
  });

  if (options.mode === 'narrative') return items.join('; ');
  return `(${items.join('; ')})`;
}

function formatIeee(
  entries: BibEntryInput[],
  locator: string,
  numbers: Map<string, number> | undefined,
): string {
  const values = entries.map((entry, index) => numbers?.get(entry.key) ?? index + 1);
  const labels = values.map((value) => `[${value}]`);

  if (locator) {
    const last = labels.length - 1;
    labels[last] = `[${values[last]}, ${locator}]`;
  }

  return labels.join(', ');
}

/**
 * Lista de autores conforme estilo e modo.
 *
 * Os nomes já chegam como sobrenomes (ou nomes institucionais).
 */
function formatAuthorList(
  authors: string[],
  style: CitationStyle,
  mode: CitationMode,
): string {
  const hasOthers = authors.some((author) => author.toLowerCase() === 'others');
  const names = authors.filter((author) => author.toLowerCase() !== 'others');

  if (names.length === 0) return 'Anônimo';

  const limit = style === 'apa' ? 2 : 3;
  if (hasOthers || names.length > limit) return `${names[0]!} et al.`;

  if (names.length === 1) return names[0]!;

  if (mode === 'narrative') {
    if (names.length === 2) return `${names[0]!} e ${names[1]!}`;
    return `${names[0]!}, ${names[1]!} e ${names[2]!}`;
  }

  if (style === 'apa') return `${names[0]!} & ${names[1]!}`;
  return names.join('; ');
}

function authorNames(fields: Record<string, string>): string[] {
  const raw = String(fields.author ?? '').trim() || String(fields.editor ?? '').trim();
  if (!raw) return [];

  return splitAuthors(raw)
    .map(familyName)
    .filter((name) => name.length > 0);
}

function splitAuthors(raw: string): string[] {
  const authors: string[] = [];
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

    authors.push(raw.slice(start, index));
    index += separator[0].length - 1;
    start = index + 1;
  }

  authors.push(raw.slice(start));
  return authors.map((author) => author.trim()).filter(Boolean);
}

function familyName(rawAuthor: string): string {
  const trimmed = rawAuthor.trim();
  if (!trimmed) return '';

  // Nome institucional protegido por chaves: {IBM Research}
  if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
    return decodeLatexText(trimmed.slice(1, -1)).trim();
  }

  const decoded = decodeLatexText(trimmed);
  const comma = decoded.indexOf(',');
  if (comma !== -1) return decoded.slice(0, comma).trim();

  const parts = decoded.split(/\s+/).filter(Boolean);
  return parts.at(-1) ?? decoded;
}

function formatAuthorNames(authors: string[]): string {
  const hasOthers = authors.some((author) => author.toLowerCase() === 'others');
  const names = authors.filter((author) => author.toLowerCase() !== 'others');

  if (names.length === 0) return 'Anônimo';
  if (!hasOthers && names.length === 1) return names[0]!;
  if (!hasOthers && names.length === 2) return `${names[0]!} e ${names[1]!}`;
  return `${names[0]!} et al.`;
}

function entryYear(fields: Record<string, string>): string {
  const candidates = [fields.year, fields.date];

  for (const candidate of candidates) {
    if (!candidate) continue;
    const match = /\d{4}/.exec(decodeLatexText(String(candidate)));
    if (match) return match[0];
  }

  return 's.d.';
}
