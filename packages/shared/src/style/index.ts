import type { DocumentLanguage } from '../types.js';
import { findLongSentences, findRepeatedWords, sortAndDedupe } from './rules.js';
import { findEnglishStyleIssues } from './en.js';
import { findPortugueseStyleIssues } from './pt.js';
import type { StyleFinding } from './types.js';

export * from './types.js';
export * from './text.js';
export {
  MAX_SENTENCE_WORDS,
  REPETITION_WINDOW,
  findLongSentences,
  findRepeatedWords,
  finding,
  sortAndDedupe,
} from './rules.js';
export { findPortugueseStyleIssues, PORTUGUESE_COLLOQUIAL_RULES } from './pt.js';
export { findEnglishStyleIssues, ENGLISH_CONTRACTIONS } from './en.js';

/**
 * Analisa o texto de um parágrafo e devolve os achados de estilo.
 * As mensagens ficam em português (idioma da interface); as sugestões seguem o idioma do texto.
 */
export function analyzeStyle(
  text: string,
  language: DocumentLanguage = 'pt-BR',
): StyleFinding[] {
  if (!text.trim()) return [];

  const common = [...findLongSentences(text), ...findRepeatedWords(text, language)];
  const specific =
    language === 'en' ? findEnglishStyleIssues(text) : findPortugueseStyleIssues(text);

  return sortAndDedupe([...common, ...specific]);
}

/** Analisa vários parágrafos, mantendo um resultado por parágrafo. */
export function analyzeParagraphs(
  paragraphs: string[],
  language: DocumentLanguage = 'pt-BR',
): StyleFinding[][] {
  return paragraphs.map((paragraph) => analyzeStyle(paragraph, language));
}
