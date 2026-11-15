import type { DocumentLanguage } from '../types.js';
import type { StyleFinding, StyleIssueKind } from './types.js';
import { toneOf } from './types.js';
import { countWords, splitSentences, tokenizeWords } from './text.js';

/** Limite de palavras por frase na escrita acadêmica. */
export const MAX_SENTENCE_WORDS = 40;

/** Janela (em palavras) usada para detectar repetições próximas. */
export const REPETITION_WINDOW = 15;

export function finding(
  from: number,
  to: number,
  kind: StyleIssueKind,
  message: string,
  suggestion?: string,
): StyleFinding {
  return { from, to, kind, message, suggestion, tone: toneOf(kind) };
}

/** Frases acima de `maxWords` palavras. */
export function findLongSentences(text: string, maxWords = MAX_SENTENCE_WORDS): StyleFinding[] {
  return splitSentences(text).flatMap((sentence) => {
    const words = countWords(sentence.text);
    if (words <= maxWords) return [];
    return [
      finding(
        sentence.from,
        sentence.to,
        'long-sentence',
        `Frase com ${words} palavras. O ideal é não passar de ${maxWords}.`,
        'Divida em duas ou mais frases, com uma ideia por frase.',
      ),
    ];
  });
}

/** Converte uma lista de palavras em conjunto de formas normalizadas. */
function normalizeSet(words: string[]): Set<string> {
  return new Set(words.map((word) => word.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()));
}

const STOPWORDS_PT = normalizeSet([
  'a', 'o', 'as', 'os', 'um', 'uma', 'uns', 'umas', 'ao', 'aos', 'à', 'às', 'de', 'do', 'da',
  'dos', 'das', 'em', 'no', 'na', 'nos', 'nas', 'num', 'numa', 'por', 'pelo', 'pela', 'pelos',
  'pelas', 'com', 'sem', 'sob', 'sobre', 'entre', 'para', 'pra', 'que', 'se', 'como', 'quando',
  'onde', 'e', 'ou', 'mas', 'porem', 'contudo', 'entretanto', 'todavia', 'entao', 'assim',
  'tambem', 'ja', 'nao', 'sim', 'muito', 'mais', 'menos', 'seu', 'sua', 'seus', 'suas', 'este',
  'esta', 'estes', 'estas', 'esse', 'essa', 'esses', 'essas', 'isso', 'isto', 'aquele',
  'aquela', 'aqueles', 'aquelas', 'aquilo', 'foi', 'foram', 'ser', 'sao', 'era', 'eram', 'tem',
  'têm', 'ter', 'ha', 'há', 'pode', 'podem', 'deve', 'devem', 'seja', 'sendo', 'sido', 'estar',
  'está', 'estão', 'estava', 'estavam', 'ainda', 'cada', 'qual', 'quais', 'cujo', 'cuja',
  'outro', 'outra', 'outros', 'outras', 'mesmo', 'mesma', 'mesmos', 'mesmas', 'apenas', 'so',
  'só', 'bem', 'mal', 'onde', 'aqui', 'ali', 'lá', 'agora', 'depois', 'antes', 'durante',
  'dentro', 'fora', 'desde', 'ate', 'até', 'quando', 'enquanto', 'porque', 'pois', 'embora',
]);

const STOPWORDS_EN = normalizeSet([
  'the', 'a', 'an', 'of', 'to', 'in', 'on', 'at', 'for', 'with', 'and', 'or', 'but', 'is',
  'are', 'was', 'were', 'be', 'been', 'being', 'this', 'that', 'these', 'those', 'it', 'its',
  'as', 'by', 'from', 'we', 'our', 'ours', 'they', 'their', 'theirs', 'he', 'she', 'his', 'her',
  'not', 'no', 'so', 'if', 'then', 'than', 'which', 'who', 'whom', 'whose', 'when', 'where',
  'while', 'can', 'could', 'may', 'might', 'must', 'shall', 'should', 'will', 'would', 'have',
  'has', 'had', 'do', 'does', 'did', 'i', 'you', 'your', 'yours', 'my', 'me', 'also', 'such',
  'into', 'over', 'under', 'about', 'between', 'through', 'during', 'after', 'before', 'more',
  'most', 'very', 'only', 'both', 'each', 'other', 'another', 'same', 'some', 'any', 'all',
  'there', 'here', 'however', 'therefore', 'thus', 'hence', 'per', 'via', 'using', 'used',
]);

function stopwordsFor(language: DocumentLanguage): Set<string> {
  return language === 'en' ? STOPWORDS_EN : STOPWORDS_PT;
}

/**
 * Palavras de conteúdo (≥ 4 letras, fora das stopwords) repetidas dentro de uma
 * janela de 15 palavras. A ocorrência posterior é a marcada.
 */
export function findRepeatedWords(
  text: string,
  language: DocumentLanguage = 'pt-BR',
  windowSize = REPETITION_WINDOW,
): StyleFinding[] {
  const stopwords = stopwordsFor(language);
  const tokens = tokenizeWords(text);
  const lastPosition = new Map<string, number>();
  const findings: StyleFinding[] = [];

  tokens.forEach((token, index) => {
    if (!/^\p{L}{4,}$/u.test(token.normalized)) return;
    if (stopwords.has(token.normalized)) return;

    const previous = lastPosition.get(token.normalized);
    lastPosition.set(token.normalized, index);

    if (previous === undefined || index - previous > windowSize) return;
    findings.push(
      finding(
        token.from,
        token.to,
        'repeated-word',
        `A palavra “${token.word}” se repete em poucas palavras.`,
        'Use um sinônimo ou reescreva a frase para evitar a repetição.',
      ),
    );
  });

  return findings;
}

/** Ordena e remove achados idênticos (mesmo trecho e mesmo tipo). */
export function sortAndDedupe(findings: StyleFinding[]): StyleFinding[] {
  const seen = new Set<string>();
  const unique: StyleFinding[] = [];
  for (const item of findings) {
    const key = `${item.from}:${item.to}:${item.kind}`;
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(item);
  }
  return unique.sort((a, b) => a.from - b.from || a.to - b.to || a.kind.localeCompare(b.kind));
}
