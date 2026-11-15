/** Utilitários puros de texto usados pelos analisadores de estilo. */

export interface TextSpan {
  text: string;
  from: number;
  to: number;
}

export interface WordToken {
  /** Palavra como aparece no texto. */
  word: string;
  /** Forma normalizada (sem acentos, minúscula) para comparação. */
  normalized: string;
  from: number;
  to: number;
}

/** Abreviações comuns que não encerram uma frase no meio do texto acadêmico. */
const ABBREVIATIONS = new Set([
  'al', 'apud', 'cap', 'cf', 'dr', 'dra', 'ed', 'eq', 'eqs', 'etc', 'ex', 'fig', 'figs',
  'min', 'max', 'no', 'org', 'orgs', 'p', 'pp', 'prof', 'sec', 'sr', 'sra', 'tab', 'vol', 'vs',
]);

/** Remove acentos e coloca em minúsculas, preservando o restante do texto. */
export function normalizeWord(word: string): string {
  return word
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

/** Remove acentos de um texto, mantendo maiúsculas/minúsculas e pontuação. */
export function stripDiacritics(text: string): string {
  return text.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

const WORD_PATTERN = /[\p{L}\p{N}]+(?:['’\-][\p{L}\p{N}]+)*/gu;

/** Lista as palavras (letras ou números) do texto com suas posições. */
export function tokenizeWords(text: string): WordToken[] {
  const tokens: WordToken[] = [];
  for (const match of text.matchAll(WORD_PATTERN)) {
    const index = match.index ?? 0;
    tokens.push({
      word: match[0],
      normalized: normalizeWord(match[0]),
      from: index,
      to: index + match[0].length,
    });
  }
  return tokens;
}

/** Conta palavras de um trecho (sequências de letras/números, com hífen e apóstrofo). */
export function countWords(text: string): number {
  return tokenizeWords(text).length;
}

function isWhitespace(char: string | undefined): boolean {
  return char === undefined || /\s/u.test(char);
}

function isClosingPunctuation(char: string | undefined): boolean {
  return char !== undefined && /["'”’)\]]/u.test(char);
}

function tokenBefore(text: string, index: number): string {
  const before = text.slice(0, index);
  const match = before.match(/([\p{L}\p{N}.]+)$/u);
  return match?.[1] ?? '';
}

/**
 * Indica se o ponto na posição `index` encerra uma frase.
 * Evita abreviações, iniciais, decimais e URLs.
 */
function endsSentence(text: string, index: number): boolean {
  const next = text[index + 1];
  if (!isWhitespace(next)) return false;
  if (next !== undefined && /\d/u.test(next)) return false;

  const token = tokenBefore(text, index);
  if (!token) return true;

  const plain = token.replace(/\.+$/u, '');
  if (!plain) return true;
  if (/^\d+$/u.test(plain)) return true;
  if (/^[\p{Lu}]$/u.test(plain)) return false;
  if (ABBREVIATIONS.has(normalizeWord(plain))) return false;

  return true;
}

function trimSpan(text: string, from: number, to: number): TextSpan | null {
  let start = from;
  let end = to;
  while (start < end && isWhitespace(text[start])) start += 1;
  while (end > start && isWhitespace(text[end - 1])) end -= 1;
  if (start >= end) return null;
  return { text: text.slice(start, end), from: start, to: end };
}

/**
 * Divide o texto em frases, preservando as posições originais.
 * Quebras de linha também encerram uma frase.
 */
export function splitSentences(text: string): TextSpan[] {
  const spans: TextSpan[] = [];
  let start = 0;

  const push = (from: number, to: number) => {
    const span = trimSpan(text, from, to);
    if (span) spans.push(span);
  };

  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (char === '\n') {
      push(start, index);
      start = index + 1;
      continue;
    }
    if (char !== '.' && char !== '!' && char !== '?') continue;
    if (char === '.' && !endsSentence(text, index)) continue;

    let end = index + 1;
    while (end < text.length && isClosingPunctuation(text[end])) end += 1;
    push(start, end);
    start = end;
    index = end - 1;
  }

  push(start, text.length);
  return spans;
}

/** Cria um achado com os limites exatos do trecho encontrado. */
export function spanOfMatch(match: RegExpMatchArray, text: string): TextSpan | null {
  const from = match.index;
  if (from === undefined) return null;
  return trimSpan(text, from, from + match[0].length);
}
