/**
 * Âncoras de comentários por citação de texto.
 *
 * O comentário guarda o trecho exato (`quote`) e até 32 caracteres de contexto
 * antes e depois (`prefix`/`suffix`). Na leitura, o trecho é procurado no texto
 * atual com tolerância a espaços e a pequenas edições: quando o texto mudou, o
 * contexto decide qual ocorrência é a certa e um trecho encurtado ainda é
 * destacado.
 */
import type { TextAnchor } from '@editmytex/shared';
import type { Node as ProseMirrorNode } from '@tiptap/pm/model';
import { buildTextMap, toDocumentRange, type TextRange } from '../textMap';

const CONTEXT_LENGTH = 32;
/** Trechos menores que isto são considerados ambíguos demais para encurtar. */
const MIN_QUOTE_LENGTH = 8;

function normalizeContext(value: string): string {
  return value.replace(/\s+/g, ' ').trim();
}

/** Trecho, contexto anterior e posterior de uma seleção do editor. */
export function computeAnchor(doc: ProseMirrorNode, from: number, to: number): TextAnchor {
  const quote = doc.textBetween(from, to, '\n', ' ').trim();
  const before = normalizeContext(doc.textBetween(0, from, '\n', ' '));
  const after = normalizeContext(doc.textBetween(to, doc.content.size, '\n', ' '));
  return {
    quote,
    prefix: before.slice(-CONTEXT_LENGTH),
    suffix: after.slice(0, CONTEXT_LENGTH),
  };
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

interface QuoteMatch {
  start: number;
  length: number;
}

function matchQuote(text: string, quote: string): QuoteMatch[] {
  const words = normalizeContext(quote).split(' ').filter(Boolean);
  if (words.length === 0) return [];
  const pattern = new RegExp(words.map(escapeRegExp).join('\\s+'), 'g');
  const matches: QuoteMatch[] = [];
  let match = pattern.exec(text);
  while (match) {
    matches.push({ start: match.index, length: match[0].length });
    pattern.lastIndex = match.index + Math.max(1, match[0].length);
    match = pattern.exec(text);
  }
  return matches;
}

function commonSuffixLength(value: string, suffix: string): number {
  let count = 0;
  while (
    count < value.length &&
    count < suffix.length &&
    value[value.length - 1 - count] === suffix[suffix.length - 1 - count]
  ) {
    count += 1;
  }
  return count;
}

function commonPrefixLength(value: string, prefix: string): number {
  let count = 0;
  while (count < value.length && count < prefix.length && value[count] === prefix[count]) {
    count += 1;
  }
  return count;
}

function scoreMatch(text: string, match: QuoteMatch, anchor: TextAnchor): number {
  const before = text.slice(Math.max(0, match.start - CONTEXT_LENGTH), match.start);
  const after = text.slice(match.start + match.length, match.start + match.length + CONTEXT_LENGTH);
  return (
    commonSuffixLength(normalizeContext(before), normalizeContext(anchor.prefix)) +
    commonPrefixLength(normalizeContext(after), normalizeContext(anchor.suffix))
  );
}

/** Trecho do documento correspondente à âncora, com tolerância a mudanças. */
export function locateAnchor(doc: ProseMirrorNode, anchor: TextAnchor): TextRange | null {
  const quote = normalizeContext(anchor.quote);
  if (!quote) return null;

  const map = buildTextMap(doc);
  const candidates = matchQuote(map.text, quote);
  if (candidates.length > 0) {
    let best = candidates[0]!;
    let bestScore = scoreMatch(map.text, best, anchor);
    for (const candidate of candidates.slice(1)) {
      const score = scoreMatch(map.text, candidate, anchor);
      if (score > bestScore) {
        best = candidate;
        bestScore = score;
      }
    }
    return toDocumentRange(map, best.start, best.length);
  }

  // O trecho foi editado: tenta o prefixo dele, palavra por palavra.
  const words = quote.split(' ');
  for (let size = words.length - 1; size >= 1; size -= 1) {
    const shortened = words.slice(0, size).join(' ');
    if (shortened.length < MIN_QUOTE_LENGTH) break;
    const partial = matchQuote(map.text, shortened);
    if (partial.length === 0) continue;
    const best = partial[0]!;
    return toDocumentRange(map, best.start, best.length);
  }

  // Edição dentro da última palavra: usa o maior prefixo ainda encontrado.
  for (let length = quote.length - 1; length >= MIN_QUOTE_LENGTH; length -= 1) {
    const partial = matchQuote(map.text, quote.slice(0, length));
    if (partial.length === 0) continue;
    const best = partial[0]!;
    return toDocumentRange(map, best.start, best.length);
  }

  return null;
}

/** Intervalos de todos os comentários abertos, em posições do documento. */
export function commentRanges(
  doc: ProseMirrorNode,
  comments: Array<{ id: string; anchor: TextAnchor }>,
): Array<TextRange & { commentId: string }> {
  const ranges: Array<TextRange & { commentId: string }> = [];
  for (const comment of comments) {
    const range = locateAnchor(doc, comment.anchor);
    if (range) ranges.push({ ...range, commentId: comment.id });
  }
  return ranges;
}
