import type { DocNode } from '@editmytex/shared';

/**
 * Nós inline: o texto deles é concatenado sem quebra, pois um mesmo parágrafo
 * pode ser dividido em vários nós por causa das marcas (ex.: uma palavra em
 * negrito no meio de outra).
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

/** Conta as palavras de um texto simples (sequências separadas por espaço). */
export function countTextWords(text: string): number {
  const trimmed = text.trim();
  return trimmed ? trimmed.split(/\s+/).length : 0;
}

/**
 * Conta as palavras de um documento do editor.
 *
 * Apenas o texto visível entra na conta: legendas, rótulos e o LaTeX das
 * equações ficam de fora, e os nós `hint` (dicas de escrita) são ignorados.
 */
export function countDocumentWords(content: DocNode): number {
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

/**
 * Devolve uma cópia do documento com os `imageId` remapeados (usada ao
 * duplicar um projeto, que copia as imagens com novos identificadores).
 */
export function remapImageIds(content: DocNode, mapping: Map<string, string>): DocNode {
  const remapped: DocNode = { ...content };

  if (content.attrs && typeof content.attrs.imageId === 'string') {
    const replacement = mapping.get(content.attrs.imageId);
    if (replacement) remapped.attrs = { ...content.attrs, imageId: replacement };
  }
  if (content.content) {
    remapped.content = content.content.map((child) => remapImageIds(child, mapping));
  }
  if (content.marks) {
    remapped.marks = content.marks.map((mark) => ({ ...mark }));
  }
  return remapped;
}
