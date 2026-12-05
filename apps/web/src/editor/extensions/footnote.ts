import { Node, mergeAttributes } from '@tiptap/core';
import { ReactNodeViewRenderer } from '@tiptap/react';
import { FootnoteView } from '../nodeviews/FootnoteView';

export interface FootnoteAttrs {
  text: string;
}

/** Nota de rodapé: nó inline atômico com o texto da nota. */
export const Footnote = Node.create({
  name: 'footnote',
  group: 'inline',
  inline: true,
  atom: true,
  selectable: true,

  addAttributes() {
    return {
      text: { default: '' },
    };
  },

  parseHTML() {
    return [{ tag: 'span[data-editmytex-footnote]' }];
  },

  renderHTML({ HTMLAttributes }) {
    return [
      'span',
      mergeAttributes(HTMLAttributes, { 'data-editmytex-footnote': 'true' }),
    ];
  },

  addNodeView() {
    return ReactNodeViewRenderer(FootnoteView);
  },
});
