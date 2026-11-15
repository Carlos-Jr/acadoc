/**
 * Serialização de entradas da bibliografia no formato BibTeX.
 */
import type { BibEntryInput } from '../api.js';

const FIELD_ORDER = [
  'author', 'editor', 'title', 'booktitle', 'journal', 'year', 'volume',
  'number', 'pages', 'publisher', 'address', 'edition', 'month', 'doi',
  'url', 'isbn', 'issn', 'note',
];

/** Gera o conteúdo de um arquivo `.bib`. */
export function toBibtex(entries: BibEntryInput[]): string {
  if (entries.length === 0) return '';

  const formatted = entries.map(formatEntry).join('\n\n');
  return `${formatted}\n`;
}

function formatEntry(entry: BibEntryInput): string {
  const keys = Object.keys(entry.fields).sort(compareFields);
  if (keys.length === 0) return `@${entry.type.toLowerCase()}{${entry.key}}`;

  const lines = keys.map((key) => {
    const value = formatValue(entry.fields[key] ?? '');
    return `  ${key} = ${value}`;
  });

  return `@${entry.type.toLowerCase()}{${entry.key},\n${lines.join(',\n')}\n}`;
}

function compareFields(a: string, b: string): number {
  const indexA = FIELD_ORDER.indexOf(a);
  const indexB = FIELD_ORDER.indexOf(b);

  if (indexA !== -1 && indexB !== -1) return indexA - indexB;
  if (indexA !== -1) return -1;
  if (indexB !== -1) return 1;
  return a < b ? -1 : a > b ? 1 : 0;
}

function formatValue(value: string): string {
  const normalized = value.replace(/\s+/g, ' ').trim();
  const safe = hasBalancedBraces(normalized)
    ? normalized
    : escapeBraces(normalized);

  return `{${safe}}`;
}

function escapeBraces(value: string): string {
  let output = '';
  let escaped = false;

  for (const char of value) {
    if (escaped) {
      output += char;
      escaped = false;
      continue;
    }
    if (char === '\\') {
      output += char;
      escaped = true;
      continue;
    }
    if (char === '{') {
      output += '\\{';
      continue;
    }
    if (char === '}') {
      output += '\\}';
      continue;
    }
    output += char;
  }

  return output;
}

function hasBalancedBraces(value: string): boolean {
  let depth = 0;

  for (let index = 0; index < value.length; index += 1) {
    const char = value[index];
    if (char === '\\') {
      index += 1;
      continue;
    }
    if (char === '{') depth += 1;
    else if (char === '}') {
      depth -= 1;
      if (depth < 0) return false;
    }
  }

  return depth === 0;
}
