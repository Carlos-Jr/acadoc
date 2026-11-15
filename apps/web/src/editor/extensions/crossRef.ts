import { Node, mergeAttributes } from '@tiptap/core';
import { ReactNodeViewRenderer } from '@tiptap/react';
import { CrossRefView } from '../nodeviews/CrossRefView';

/** Referência cruzada resolvida ao vivo para "Figura N", "Tabela N" ou "Equação (N)". */
export const CrossRef = Node.create({
  name: 'crossRef',
  group: 'inline',
  inline: true,
  atom: true,
  selectable: true,

  addAttributes() {
    return {
      target: { default: '' },
    };
  },

  parseHTML() {
    return [{ tag: 'span[data-acadoc-cross-ref]' }];
  },

  renderHTML({ HTMLAttributes }) {
    return [
      'span',
      mergeAttributes(HTMLAttributes, { 'data-acadoc-cross-ref': 'true' }),
    ];
  },

  addNodeView() {
    return ReactNodeViewRenderer(CrossRefView);
  },
});
