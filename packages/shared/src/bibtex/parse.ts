/**
 * Leitor de arquivos BibTeX.
 *
 * O objetivo é importar a maior parte dos arquivos usados na prática:
 * valores entre chaves (com chaves aninhadas), entre aspas, numéricos,
 * concatenação com `#`, macros `@string`, comentários `@comment`, além dos
 * acentos e comandos LaTeX mais comuns.
 */
import type { BibEntryInput } from '../api.js';
import type { BibEntryType } from '../types.js';

export interface BibtexParseError {
  /** Chave da entrada, quando o erro estiver associado a uma. */
  key?: string;
  message: string;
}

export interface BibtexParseResult {
  entries: BibEntryInput[];
  errors: BibtexParseError[];
}

const TYPE_MAP: Record<string, BibEntryType> = {
  article: 'article',
  book: 'book',
  inbook: 'inbook',
  incollection: 'incollection',
  inproceedings: 'inproceedings',
  conference: 'inproceedings',
  mastersthesis: 'mastersthesis',
  phdthesis: 'phdthesis',
  techreport: 'techreport',
  misc: 'misc',
  online: 'online',
  electronic: 'online',
  www: 'online',
  unpublished: 'unpublished',
};

/** Converte uma entrada BibTeX em um dos tipos aceitos pelo contrato. */
function entryTypeOf(raw: string): BibEntryType {
  return TYPE_MAP[raw.toLowerCase()] ?? 'misc';
}

export function parseBibtex(source: string): BibtexParseResult {
  const entries: BibEntryInput[] = [];
  const errors: BibtexParseError[] = [];
  const macros = new Map<string, string>();

  let index = 0;
  while (index < source.length) {
    const at = source.indexOf('@', index);
    if (at === -1) break;

    const comment = source.indexOf('%', index);
    if (comment !== -1 && comment < at) {
      const newline = source.indexOf('\n', comment);
      index = newline === -1 ? source.length : newline + 1;
      continue;
    }

    index = at + 1;
    let cursor = skipWhitespace(source, index);

    const typeMatch = /^[A-Za-z][A-Za-z0-9_-]*/.exec(source.slice(cursor));
    if (!typeMatch) {
      index = at + 1;
      continue;
    }

    const rawType = typeMatch[0]!;
    cursor += rawType.length;
    cursor = skipWhitespace(source, cursor);

    const lowerType = rawType.toLowerCase();
    const opener = source[cursor];

    if ((lowerType === 'comment' || lowerType === 'preamble') && opener !== '{' && opener !== '(') {
      const nextEntry = source.indexOf('@', cursor);
      index = nextEntry === -1 ? source.length : nextEntry;
      continue;
    }

    if (opener !== '{' && opener !== '(') {
      index = cursor;
      continue;
    }

    const closer = opener === '{' ? '}' : ')';
    const body = readDelimited(source, cursor, opener, closer);
    if (!body) {
      const partialKey = /^\s*([^,\s]+)/.exec(source.slice(cursor + 1))?.[1];
      errors.push({
        ...(partialKey ? { key: partialKey } : {}),
        message: `A entrada @${rawType} não foi fechada.`,
      });
      break;
    }

    index = body.end;
    const type = rawType.toLowerCase();

    if (type === 'comment' || type === 'preamble') continue;
    if (type === 'string') {
      parseStringDefinitions(body.content, macros, errors);
      continue;
    }

    parseEntry(type, body.content, macros, entries, errors);
  }

  return { entries, errors };
}

// ---------------------------------------------------------------------------
// Leitura de trechos delimitados
// ---------------------------------------------------------------------------

interface Delimited {
  content: string;
  end: number;
}

function readDelimited(source: string, start: number, open: string, close: string): Delimited | null {
  if (source[start] !== open) return null;

  let depth = 1;
  let cursor = start + 1;
  let content = '';

  while (cursor < source.length) {
    const char = source[cursor]!;
    if (char === '\\' && cursor + 1 < source.length) {
      content += char + source[cursor + 1]!;
      cursor += 2;
      continue;
    }
    if (char === open) {
      depth += 1;
      content += char;
      cursor += 1;
      continue;
    }
    if (char === close) {
      depth -= 1;
      if (depth === 0) return { content, end: cursor + 1 };
      content += char;
      cursor += 1;
      continue;
    }
    content += char;
    cursor += 1;
  }

  return null;
}

function readQuoted(source: string, start: number): Delimited | null {
  if (source[start] !== '"') return null;

  let cursor = start + 1;
  let depth = 0;
  let content = '';

  while (cursor < source.length) {
    const char = source[cursor]!;
    if (char === '\\' && cursor + 1 < source.length) {
      content += char + source[cursor + 1]!;
      cursor += 2;
      continue;
    }
    if (char === '{') depth += 1;
    if (char === '}' && depth > 0) depth -= 1;
    if (char === '"' && depth === 0) return { content, end: cursor + 1 };

    content += char;
    cursor += 1;
  }

  return null;
}

// ---------------------------------------------------------------------------
// Entradas
// ---------------------------------------------------------------------------

function parseEntry(
  type: string,
  body: string,
  macros: Map<string, string>,
  entries: BibEntryInput[],
  errors: BibtexParseError[],
): void {
  const keyMatch = /^\s*([^\s,%{}]+)/.exec(body);
  const key = keyMatch?.[1] ?? '';

  if (!key) {
    errors.push({ message: `A entrada @${type} não tem chave de citação.` });
    return;
  }

  let cursor = keyMatch![0].length;
  cursor = skipComment(body, skipWhitespace(body, cursor));
  cursor = skipWhitespace(body, cursor);

  if (cursor < body.length && body[cursor] !== ',') {
    errors.push({ key, message: `Texto inesperado após a chave da entrada "${key}".` });
    return;
  }
  if (cursor < body.length) cursor += 1;

  const fields: Record<string, string> = {};
  let failed = false;

  while (cursor < body.length) {
    cursor = skipSeparators(body, cursor);
    if (cursor >= body.length) break;

    const nameMatch = /^[A-Za-z][A-Za-z0-9_:.-]*/.exec(body.slice(cursor));
    if (!nameMatch) {
      errors.push({ key, message: `Campo inválido na entrada "${key}".` });
      failed = true;
      break;
    }

    const name = nameMatch[0]!.toLowerCase();
    cursor += nameMatch[0]!.length;
    cursor = skipComment(body, skipWhitespace(body, cursor));
    cursor = skipWhitespace(body, cursor);

    if (body[cursor] !== '=') {
      errors.push({ key, message: `O campo "${name}" da entrada "${key}" não tem "=".` });
      failed = true;
      break;
    }
    cursor += 1;
    cursor = skipComment(body, skipWhitespace(body, cursor));
    cursor = skipWhitespace(body, cursor);

    const value = parseValue(body, cursor, macros);
    if (!value) {
      errors.push({ key, message: `Valor inválido no campo "${name}" da entrada "${key}".` });
      failed = true;
      break;
    }

    fields[name] = value.value;
    cursor = skipComment(body, skipWhitespace(body, value.end));
    cursor = skipWhitespace(body, cursor);

    if (body[cursor] === ',') {
      cursor += 1;
      continue;
    }
    if (cursor >= body.length) break;

    errors.push({ key, message: `Texto inesperado após o campo "${name}" da entrada "${key}".` });
    failed = true;
    const nextComma = body.indexOf(',', cursor);
    if (nextComma === -1) break;
    cursor = nextComma + 1;
  }

  if (!failed) entries.push({ key, type: entryTypeOf(type), fields });
}

function parseStringDefinitions(
  body: string,
  macros: Map<string, string>,
  errors: BibtexParseError[],
): void {
  let cursor = 0;

  while (cursor < body.length) {
    cursor = skipSeparators(body, cursor);
    if (cursor >= body.length) break;

    const nameMatch = /^[A-Za-z][A-Za-z0-9_-]*/.exec(body.slice(cursor));
    if (!nameMatch) {
      errors.push({ message: 'Definição @string inválida.' });
      break;
    }

    const name = nameMatch[0]!;
    cursor += name.length;
    cursor = skipComment(body, skipWhitespace(body, cursor));
    cursor = skipWhitespace(body, cursor);

    if (body[cursor] !== '=') {
      errors.push({ message: `A definição @string "${name}" não tem "=".` });
      break;
    }
    cursor += 1;
    cursor = skipComment(body, skipWhitespace(body, cursor));
    cursor = skipWhitespace(body, cursor);

    const value = readValueExpression(body, cursor, macros);
    if (!value) {
      errors.push({ message: `Valor inválido na definição @string "${name}".` });
      break;
    }

    macros.set(name.toLowerCase(), value.raw);
    cursor = skipComment(body, skipWhitespace(body, value.end));
    cursor = skipWhitespace(body, cursor);

    if (body[cursor] === ',') {
      cursor += 1;
      continue;
    }
    if (cursor < body.length) {
      errors.push({ message: `Texto inesperado após a definição @string "${name}".` });
      break;
    }
  }
}

interface ParsedValue {
  value: string;
  end: number;
}

interface RawValue {
  raw: string;
  end: number;
}

function parseValue(
  source: string,
  start: number,
  macros: Map<string, string>,
): ParsedValue | null {
  const expression = readValueExpression(source, start, macros);
  if (!expression) return null;

  return { value: decodeLatexText(expression.raw), end: expression.end };
}

function readValueExpression(
  source: string,
  start: number,
  macros: Map<string, string>,
): RawValue | null {
  const pieces: string[] = [];
  let cursor = skipWhitespace(source, start);

  while (cursor < source.length) {
    cursor = skipComment(source, skipWhitespace(source, cursor));
    cursor = skipWhitespace(source, cursor);
    const char = source[cursor];
    if (char === undefined) break;

    let piece: string;

    if (char === '{') {
      const braced = readDelimited(source, cursor, '{', '}');
      if (!braced) return null;
      piece = braced.content;
      cursor = braced.end;
    } else if (char === '"') {
      const quoted = readQuoted(source, cursor);
      if (!quoted) return null;
      piece = quoted.content;
      cursor = quoted.end;
    } else {
      const tokenMatch = /^[^\s,#}()]+/.exec(source.slice(cursor));
      if (!tokenMatch) return null;

      const token = tokenMatch[0]!;
      cursor += token.length;
      piece = macros.get(token.toLowerCase()) ?? token;
    }

    pieces.push(piece);
    cursor = skipComment(source, skipWhitespace(source, cursor));
    cursor = skipWhitespace(source, cursor);

    if (source[cursor] === '#') {
      cursor += 1;
      continue;
    }
    break;
  }

  if (pieces.length === 0) return null;
  return { raw: pieces.join(''), end: cursor };
}

// ---------------------------------------------------------------------------
// Acentos e comandos LaTeX
// ---------------------------------------------------------------------------

const SYMBOL_ACCENTS: Record<string, string> = {
  "'": '\u0301',
  '`': '\u0300',
  '^': '\u0302',
  '"': '\u0308',
  '~': '\u0303',
  '=': '\u0304',
  '.': '\u0307',
};

const LETTER_ACCENTS: Record<string, string> = {
  u: '\u0306',
  v: '\u030C',
  H: '\u030B',
  c: '\u0327',
  k: '\u0328',
  r: '\u030A',
  b: '\u0331',
  d: '\u0323',
};

const SPECIAL_COMMANDS: Record<string, string> = {
  ss: 'ß',
  ae: 'æ',
  AE: 'Æ',
  oe: 'œ',
  OE: 'Œ',
  aa: 'å',
  AA: 'Å',
  o: 'ø',
  O: 'Ø',
  l: 'ł',
  L: 'Ł',
  i: 'i',
  j: 'j',
  dh: 'ð',
  DH: 'Ð',
  th: 'þ',
  TH: 'Þ',
  dj: 'đ',
  DJ: 'Đ',
  ng: 'ŋ',
  NG: 'Ŋ',
  textasciitilde: '\u0003',
  textasciicircum: '^',
  textbackslash: '\u0004',
  textendash: '–',
  textemdash: '—',
  ldots: '…',
  dots: '…',
  LaTeX: 'LaTeX',
  LaTeXe: 'LaTeX2e',
  TeX: 'TeX',
  BibTeX: 'BibTeX',
};

/**
 * Converte os acentos e comandos LaTeX mais comuns para Unicode.
 *
 * Também remove chaves de agrupamento e comandos de formatação, de modo que
 * `{DNA}` vire `DNA` e `\textit{Texto}` vire `Texto`.
 */
export function decodeLatexText(input: string): string {
  let out = input
    .replace(/\\\{/g, '\u0001')
    .replace(/\\\}/g, '\u0002')
    .replace(/\\\\/g, ' ');

  out = out.replace(
    /\\(ss|ae|AE|oe|OE|aa|AA|dh|DH|th|TH|dj|DJ|ng|NG|o|O|l|L|i|j|textasciitilde|textasciicircum|textbackslash|textendash|textemdash|ldots|dots|LaTeXe|LaTeX|BibTeX|TeX)(?![A-Za-z])/g,
    (_match, command: string) => SPECIAL_COMMANDS[command] ?? '',
  );

  out = out.replace(
    /\\(['`^"~=.])\s*\{?\s*([A-Za-z\u00C0-\u024F])\s*\}?/g,
    (_match, accent: string, letter: string) => (letter + SYMBOL_ACCENTS[accent]!).normalize('NFC'),
  );

  out = out.replace(
    /\\([uvHckrbd])(?![A-Za-z])\s*\{?\s*([A-Za-z\u00C0-\u024F])\s*\}?/g,
    (_match, accent: string, letter: string) => (letter + LETTER_ACCENTS[accent]!).normalize('NFC'),
  );

  out = out
    .replace(/\\([&%$#_{}])/g, '$1')
    .replace(/\\[A-Za-z]+\*?\s*/g, '')
    .replace(/\\[,;:! ]/g, ' ')
    .replace(/[{}]/g, '')
    .replace(/\u0001/g, '{')
    .replace(/\u0002/g, '}')
    .replace(/~/g, ' ')
    .replace(/\u0003/g, '~')
    .replace(/\u0004/g, '\\')
    .replace(/\s+/g, ' ')
    .trim();

  return out;
}

// ---------------------------------------------------------------------------
// Utilidades
// ---------------------------------------------------------------------------

function skipWhitespace(source: string, start: number): number {
  let cursor = start;
  while (cursor < source.length && /\s/.test(source[cursor]!)) cursor += 1;
  return cursor;
}

function skipSeparators(source: string, start: number): number {
  let cursor = start;

  while (cursor < source.length) {
    const char = source[cursor]!;
    if (/[\s,]/.test(char)) {
      cursor += 1;
      continue;
    }
    if (char === '%') {
      cursor = skipComment(source, cursor);
      continue;
    }
    break;
  }

  return cursor;
}

function skipComment(source: string, start: number): number {
  if (source[start] !== '%') return start;
  const newline = source.indexOf('\n', start);
  return newline === -1 ? source.length : newline + 1;
}


