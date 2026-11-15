/**
 * Rótulo curto de citação usado no editor e na interface.
 */
import { decodeLatexText } from './parse.js';

export type CitationMode = 'narrative' | 'parenthetical';

export interface CitationSource {
  fields: Record<string, string>;
}

/**
 * Monta o rótulo de citação de uma entrada.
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
