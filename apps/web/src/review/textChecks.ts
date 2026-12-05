/**
 * Verificações de texto da revisão: maiúscula no início da frase e espaço
 * depois da pontuação.
 *
 * As funções são puras: recebem o conteúdo do capítulo (JSON do TipTap) e
 * devolvem avisos de severidade "sugestão" com o trecho que deve ser levado ao
 * editor. Títulos, citações, equações, referências cruzadas e outros nós
 * protegidos não entram na checagem.
 */
import type { Chapter, ChapterContent, DocNode, DocumentIssue } from '@editmytex/shared';
import { t } from '@editmytex/shared';

/** Sentinela no lugar de um nó que não deve ser lido como texto corrido. */
const SENTINEL = '\u0000';

export const SENTENCE_START_CODE = 'sentence_start_lowercase';
export const MISSING_SPACE_CODE = 'punctuation_without_space';

/** Tipos de verificação que podem ser desativados no painel. */
export const TEXT_CHECK_CODES = [SENTENCE_START_CODE, MISSING_SPACE_CODE] as const;

export type TextCheckCode = (typeof TEXT_CHECK_CODES)[number];

export function isTextCheck(code: string): code is TextCheckCode {
  return (TEXT_CHECK_CODES as readonly string[]).includes(code);
}

/** Trecho para o editor localizar o problema (mesmo formato dos comentários). */
export interface TextIssueLocation {
  quote: string;
  prefix: string;
  suffix: string;
}

const locations = new WeakMap<DocumentIssue, TextIssueLocation>();

/** Localização do aviso no texto, quando ele veio de uma verificação textual. */
export function textIssueLocation(issue: DocumentIssue): TextIssueLocation | null {
  return locations.get(issue) ?? null;
}

interface TextSegment {
  text: string;
  sectionLabel: string | null;
}

interface FoundProblem {
  index: number;
  message: string;
  code: TextCheckCode;
}

const ABBREVIATIONS = new Set([
  'al',
  'apud',
  'art',
  'cap',
  'cf',
  'cit',
  'dr',
  'dra',
  'ed',
  'eds',
  'eg',
  'eq',
  'etc',
  'ex',
  'fig',
  'figs',
  'ibid',
  'id',
  'ie',
  'inc',
  'ltd',
  'n',
  'no',
  'op',
  'p',
  'ph',
  'pp',
  'prof',
  'proff',
  'sc',
  'sec',
  'sr',
  'sra',
  'st',
  'tab',
  'v',
  'vol',
  'vs',
]);

const CLOSING_AFTER_PUNCTUATION = new Set([
  ')',
  ']',
  '}',
  '>',
  '»',
  '”',
  '’',
  '"',
  "'",
  '.',
  ',',
  ';',
  ':',
  '!',
  '?',
  '…',
  '—',
  '–',
  '-',
]);

const OPENERS = new Set(['"', "'", '“', '”', '‘', '’', '«', '»', '(', '[', '{', '—', '–', '-']);

const URL_PATTERN = /^(?:https?:\/\/|ftp:\/\/|www\.)\S+$/iu;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/u;
const DOMAIN_PATTERN =
  /^(?:[\p{L}\p{N}-]+\.)+(?:com|org|net|edu|gov|br|io|co|dev|info|me|app|site|online|pdf|html?)(?:\/.*)?$/iu;

function isLowerLetter(value: string | undefined): boolean {
  return Boolean(value && /\p{Ll}/u.test(value));
}

function isSeparator(value: string | undefined): boolean {
  return !value || value === SENTINEL || /\s/u.test(value);
}

function normalize(value: string): string {
  return value.split(SENTINEL).join(' ').replace(/\s+/gu, ' ').trim();
}

/** Texto de um trecho inline; nós protegidos viram uma fronteira. */
function inlineText(node: DocNode): string {
  if (node.type === 'text') return node.text ?? '';
  if (!node.content || node.content.length === 0) return SENTINEL;
  return node.content.map(inlineText).join('');
}

/** Parágrafos do capítulo com o rótulo da seção em que aparecem. */
function collectSegments(content: ChapterContent | null | undefined): TextSegment[] {
  const segments: TextSegment[] = [];
  let sectionLabel: string | null = null;

  const visit = (node: DocNode): void => {
    if (node.type === 'heading') {
      const label = node.attrs?.label;
      sectionLabel = typeof label === 'string' && label.trim() ? label.trim() : null;
      return;
    }
    if (node.type === 'hint' || node.type === 'codeBlock' || node.type === 'mathBlock') return;
    if (node.type === 'paragraph') {
      segments.push({ text: inlineText(node), sectionLabel });
      return;
    }
    for (const child of node.content ?? []) visit(child);
  };

  visit(content ?? { type: 'doc' });
  return segments;
}

/** Trecho em volta do problema, alinhado a palavras, para levar ao editor. */
function quoteAround(text: string, index: number): TextIssueLocation {
  let start = Math.max(0, index - 20);
  let end = Math.min(text.length, index + 28);

  while (start > 0 && !isSeparator(text[start - 1])) start -= 1;
  while (end < text.length && !isSeparator(text[end])) end += 1;

  const quote = normalize(text.slice(start, end));
  const prefix = normalize(text.slice(Math.max(0, start - 32), start));
  const suffix = normalize(text.slice(end, end + 32));
  return { quote, prefix, suffix };
}

function snippet(location: TextIssueLocation): string {
  return location.quote;
}

function tokenBefore(text: string, index: number): string {
  let start = index;
  while (start > 0 && !isSeparator(text[start - 1])) start -= 1;
  return text.slice(start, index);
}

function tokenAround(text: string, index: number): string {
  let start = index;
  let end = index + 1;
  while (start > 0 && !isSeparator(text[start - 1])) start -= 1;
  while (end < text.length && !isSeparator(text[end])) end += 1;
  return text.slice(start, end);
}

function trimToken(token: string): string {
  return token
    .replace(/^[^\p{L}\p{N}.]+/u, '')
    .replace(/[^\p{L}\p{N}.]+$/u, '')
    .replace(/\.+$/u, '');
}

function looksLikeUrlOrEmail(token: string): boolean {
  const cleaned = token.replace(/^[("'“‘«\[]+/u, '').replace(/[)"'”’»\].,;:!?]+$/u, '');
  return (
    URL_PATTERN.test(cleaned) ||
    EMAIL_PATTERN.test(cleaned) ||
    DOMAIN_PATTERN.test(cleaned)
  );
}

function isAllCaps(token: string): boolean {
  return /\p{Lu}/u.test(token) && token === token.toLocaleUpperCase();
}

/**
 * Token que não inicia uma frase: abreviação, sigla, número, inicial, URL ou
 * e-mail. É o que evita a maioria dos falsos positivos.
 */
function isNonSentenceToken(token: string): boolean {
  const trimmed = trimToken(token);
  if (!trimmed) return false;
  if (looksLikeUrlOrEmail(token)) return true;
  if (isAllCaps(trimmed)) return true;
  if (/^\d+(?:[.,]\d+)*$/u.test(trimmed)) return true;

  const parts = trimmed.split('.').filter(Boolean);
  if (parts.length === 0) return false;
  if (parts.length === 1) {
    return (
      /^\p{Lu}$/u.test(parts[0]!) ||
      ABBREVIATIONS.has(parts[0]!.toLocaleLowerCase())
    );
  }
  return parts.every(
    (part) => ABBREVIATIONS.has(part.toLocaleLowerCase()) || /^\p{L}$/u.test(part),
  );
}

function isEllipsisAt(text: string, index: number): boolean {
  if (text[index] !== '.') return false;
  return (
    text[index - 1] === '.' ||
    text[index + 1] === '.' ||
    text[index - 1] === '…' ||
    text[index + 1] === '…'
  );
}

/**
 * Ponto que pertence a uma abreviação pontuada ("i.e.", "e.g.", "U.S.A.",
 * "p.ex.", "Ph.D."). Só vale quando há outro ponto imediatamente antes ou
 * depois da parte abreviada — assim "et al.fim" continua sendo falta de espaço.
 */
function isDottedAbbreviationAt(text: string, index: number): boolean {
  if (text[index] !== '.') return false;

  let start = index;
  while (start > 0 && /\p{L}/u.test(text[start - 1]!)) start -= 1;
  const before = text.slice(start, index).toLocaleLowerCase();

  let end = index + 1;
  while (end < text.length && /\p{L}/u.test(text[end]!)) end += 1;
  const after = text.slice(index + 1, end).toLocaleLowerCase();

  if (!before || !after) return false;
  const known = (part: string): boolean =>
    ABBREVIATIONS.has(part) || /^\p{L}$/u.test(part);
  if (!known(before) || !known(after)) return false;

  return text[start - 1] === '.' || text[end] === '.';
}

function isNumberWithDecimal(text: string, index: number): boolean {
  const punctuation = text[index];
  if (punctuation !== '.' && punctuation !== ',' && punctuation !== ':') return false;
  return /\d/u.test(text[index - 1] ?? '') && /\d/u.test(text[index + 1] ?? '');
}

function isOrdinal(text: string, index: number): boolean {
  return ['º', 'ª', '°'].includes(text[index + 1] ?? '');
}

function startsLikeUrlOrEmail(text: string, index: number): boolean {
  const token = tokenAround(text, index);
  return looksLikeUrlOrEmail(token);
}

function startsLikeAbbreviation(text: string, index: number): boolean {
  return isNonSentenceToken(tokenAround(text, index));
}

/** Índices de letras minúsculas que deveriam iniciar uma frase. */
function findLowercaseStarts(text: string): number[] {
  const found: number[] = [];

  // Início do parágrafo, ignorando aspas, parênteses e travessões de abertura.
  // Se um nó protegido (citação, equação, referência) vem antes, o texto é
  // continuação e não inicia frase.
  let first = 0;
  let startsAfterProtectedNode = false;
  while (first < text.length && (isSeparator(text[first]) || OPENERS.has(text[first]!))) {
    if (text[first] === SENTINEL) startsAfterProtectedNode = true;
    first += 1;
  }
  if (
    !startsAfterProtectedNode &&
    isLowerLetter(text[first]) &&
    !startsLikeUrlOrEmail(text, first) &&
    !startsLikeAbbreviation(text, first)
  ) {
    found.push(first);
  }

  const pattern = /[.!?](\s+)(\p{L})/gu;
  let match = pattern.exec(text);
  while (match) {
    const letterIndex = match.index + 1 + match[1]!.length;
    const letter = text[letterIndex];
    if (isLowerLetter(letter)) {
      const punctuation = text[match.index]!;
      const skipAbbreviation =
        punctuation === '.' && isNonSentenceToken(tokenBefore(text, match.index));
      const skipEllipsis = punctuation === '.' && isEllipsisAt(text, match.index);
      const skipAfterProtected = text[match.index - 1] === SENTINEL;
      if (
        !skipAbbreviation &&
        !skipEllipsis &&
        !skipAfterProtected &&
        !startsLikeUrlOrEmail(text, letterIndex)
      ) {
        found.push(letterIndex);
      }
    }
    match = pattern.exec(text);
  }

  return found;
}

function checkSentenceStarts(text: string): FoundProblem[] {
  return findLowercaseStarts(text).map((index) => {
    const location = quoteAround(text, index);
    return {
      index,
      code: SENTENCE_START_CODE,
      message: t('A frase começa com letra minúscula: "{0}".', { 0: snippet(location) }),
    };
  });
}

/** Índices de pontuação sem o espaço que deveria vir depois. */
function findMissingSpaces(text: string): number[] {
  const found: number[] = [];

  for (let index = 0; index < text.length; index += 1) {
    const punctuation = text[index]!;
    if (!['.', ',', ';', ':', '!', '?'].includes(punctuation)) continue;

    const next = text[index + 1];
    if (next === undefined || isSeparator(next)) continue;
    if (CLOSING_AFTER_PUNCTUATION.has(next)) continue;
    if (isEllipsisAt(text, index)) continue;
    if (isNumberWithDecimal(text, index)) continue;
    if (isOrdinal(text, index)) continue;

    const token = tokenAround(text, index);
    if (looksLikeUrlOrEmail(token)) continue;
    if (isDottedAbbreviationAt(text, index)) continue;

    found.push(index);
  }

  return found;
}

function checkMissingSpaces(text: string): FoundProblem[] {
  return findMissingSpaces(text).map((index) => {
    const location = quoteAround(text, index);
    return {
      index,
      code: MISSING_SPACE_CODE,
      message: t('Falta espaço depois de "{0}": "{1}".', { 0: text[index], 1: snippet(location) }),
    };
  });
}

function makeIssue(
  problem: FoundProblem,
  segment: TextSegment,
  chapterId: string,
): DocumentIssue {
  const location = quoteAround(segment.text, problem.index);
  const issue: DocumentIssue = {
    code: problem.code,
    severity: 'info',
    message: problem.message,
    chapterId,
    target: segment.sectionLabel,
    settingsTab: null,
  };
  locations.set(issue, location);
  return issue;
}

/** Verificações textuais de um capítulo. */
export function checkTextStyle(chapter: Chapter): DocumentIssue[] {
  const issues: DocumentIssue[] = [];
  for (const segment of collectSegments(chapter.content)) {
    if (!segment.text.includes(SENTINEL) && segment.text.trim().length === 0) continue;
    const problems = [
      ...checkSentenceStarts(segment.text),
      ...checkMissingSpaces(segment.text),
    ].sort((a, b) => a.index - b.index);
    for (const problem of problems) {
      issues.push(makeIssue(problem, segment, chapter.id));
    }
  }
  return issues;
}

/** Verificações textuais de todos os capítulos informados. */
export function checkTextStyleForChapters(chapters: Chapter[]): DocumentIssue[] {
  return chapters
    .filter((chapter) => chapter.included !== false)
    .flatMap((chapter) => checkTextStyle(chapter));
}
