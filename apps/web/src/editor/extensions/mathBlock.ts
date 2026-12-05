import { Node, mergeAttributes } from '@tiptap/core';
import { ReactNodeViewRenderer } from '@tiptap/react';
import { MathBlockView } from '../nodeviews/MathBlockView';

export interface MathBlockAttrs {
  latex: string;
  label: string | null;
}

/** Equação em bloco renderizada com KaTeX; numeração automática quando tem rótulo. */
export const MathBlock = Node.create({
  name: 'mathBlock',
  group: 'block',
  atom: true,
  selectable: true,
  draggable: true,
  isolating: true,

  addAttributes() {
    return {
      latex: { default: '' },
      label: { default: null },
    };
  },

  parseHTML() {
    return [{ tag: 'div[data-editmytex-math-block]' }];
  },

  renderHTML({ HTMLAttributes }) {
    return [
      'div',
      mergeAttributes(HTMLAttributes, { 'data-editmytex-math-block': 'true' }),
    ];
  },

  addNodeView() {
    return ReactNodeViewRenderer(MathBlockView);
  },
});
