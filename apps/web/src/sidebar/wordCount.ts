import type { ChapterContent, DocNode } from '@editmytex/shared';

/** Nós inline: o texto entra na mesma linha, sem quebrar palavras. */
const INLINE_NODES = new Set([
  'text',
  'hardBreak',
  'mathInline',
  'citation',
  'crossRef',
  'footnote',
  'acronym',
]);

/** Conta palavras de um texto simples (sequências separadas por espaço). */
export function countTextWords(text: string): number {
  const trimmed = text.trim();
  return trimmed ? trimmed.split(/\s+/).length : 0;
}

/**
 * Conta as palavras visíveis de um capítulo.
 *
 * Legendas, rótulos, LaTeX de equações e os nós `hint` (dicas de escrita) ficam
 * de fora, igual à contagem que o servidor grava nas estatísticas.
 */
export function countDocumentWords(content: DocNode | null | undefined): number {
  if (!content) return 0;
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
  return countTextWords(parts.join(''));
}

/** Texto corrido de um capítulo, sem nós especiais (usado em buscas). */
export function documentPlainText(content: DocNode | null | undefined): string {
  if (!content) return '';
  const parts: string[] = [];

  const visit = (node: DocNode): void => {
    if (node.type === 'text') {
      parts.push(node.text ?? '');
      return;
    }
    for (const child of node.content ?? []) visit(child);
    if (!INLINE_NODES.has(node.type)) parts.push(' ');
  };

  visit(content);
  return parts.join('').replace(/\s+/g, ' ').trim();
}

/** Documento vazio no formato do editor. */
export function emptyContent(): ChapterContent {
  return { type: 'doc', content: [{ type: 'paragraph' }] };
}
