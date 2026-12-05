import type { ChapterContent, DocNode } from '@editmytex/shared';

/**
 * Nós inline: o texto deles é concatenado sem quebra, pois um mesmo parágrafo
 * pode ser dividido em vários nós por causa das marcas (ex.: uma palavra em
 * negrito no meio de outra). A regra é a mesma de `countDocumentWords`.
 */
const INLINE_NODES = new Set([
  'text',
  'hardBreak',
  'mathInline',
  'citation',
  'crossRef',
  'footnote',
  'acronym',
]);

/**
 * Palavras do documento, em ordem, normalizadas em minúsculas e ignorando os
 * nós `hint` (dicas de escrita não contam como texto do autor).
 */
export function documentWordTokens(content: DocNode): string[] {
  const parts: string[] = [];

  const visit = (node: DocNode): void => {
    if (node.type === 'hint') return;
    if (node.type === 'text') {
      parts.push(node.text ?? '');
      return;
    }
    const inline = INLINE_NODES.has(node.type);
    for (const child of node.content ?? []) visit(child);
    if (!inline) parts.push('\n');
  };

  visit(content);
  const joined = parts.join('').trim();
  return joined ? joined.split(/\s+/).map((word) => word.toLowerCase()) : [];
}

/** Quantidade de palavras (mesma conta de `documentWordTokens`). */
export function countDocumentTokens(content: DocNode): number {
  return documentWordTokens(content).length;
}

function countTokens(tokens: string[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const token of tokens) counts.set(token, (counts.get(token) ?? 0) + 1);
  return counts;
}

export interface WordDiff {
  wordsAdded: number;
  wordsRemoved: number;
}

/**
 * Diferença de palavras entre duas versões: quantas palavras existem na nova
 * e não na antiga (e vice-versa), comparando as ocorrências de cada palavra.
 */
export function diffWords(previous: string[], next: string[]): WordDiff {
  const before = countTokens(previous);
  const after = countTokens(next);

  let wordsAdded = 0;
  for (const [token, count] of after) {
    wordsAdded += Math.max(0, count - (before.get(token) ?? 0));
  }

  let wordsRemoved = 0;
  for (const [token, count] of before) {
    wordsRemoved += Math.max(0, count - (after.get(token) ?? 0));
  }

  return { wordsAdded, wordsRemoved };
}

/** Identificadores de imagens referenciados pelo conteúdo do capítulo. */
export function collectImageIds(content: ChapterContent | DocNode, into: Set<string>): void {
  const value = content.attrs?.imageId;
  if (typeof value === 'string') into.add(value);
  for (const child of content.content ?? []) collectImageIds(child, into);
}
