import { Node, mergeAttributes } from '@tiptap/core';
import { ReactNodeViewRenderer } from '@tiptap/react';
import { CrossRefView } from '../nodeviews/CrossRefView';

/**
 * Referência cruzada resolvida ao vivo para "Figura N", "Seção 3.2" ou
 * "Seção 3.2 – Metodologia". O formato só tem efeito em seções.
 */
export const CrossRef = Node.create({
  name: 'crossRef',
  group: 'inline',
  inline: true,
  atom: true,
  selectable: true,

  addAttributes() {
    return {
      target: { default: '' },
      format: { default: 'number' },
    };
  },

  parseHTML() {
    return [{ tag: 'span[data-editmytex-cross-ref]' }];
  },

  renderHTML({ HTMLAttributes }) {
    return [
      'span',
      mergeAttributes(HTMLAttributes, { 'data-editmytex-cross-ref': 'true' }),
    ];
  },

  addNodeView() {
    return ReactNodeViewRenderer(CrossRefView);
  },
});
