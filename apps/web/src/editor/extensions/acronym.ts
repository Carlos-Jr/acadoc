import { Node, mergeAttributes } from '@tiptap/core';
import { ReactNodeViewRenderer } from '@tiptap/react';
import { AcronymView } from '../nodeviews/AcronymView';

export interface AcronymAttrs {
  key: string;
}

/**
 * Sigla do projeto (Acronym.key). Na primeira ocorrência do documento o editor
 * mostra "Forma longa (SIGLA)" em cinza claro, antecipando o PDF.
 */
export const Acronym = Node.create({
  name: 'acronym',
  group: 'inline',
  inline: true,
  atom: true,
  selectable: true,

  addAttributes() {
    return {
      key: { default: '' },
    };
  },

  parseHTML() {
    return [{ tag: 'span[data-editmytex-acronym]' }];
  },

  renderHTML({ HTMLAttributes }) {
    return [
      'span',
      mergeAttributes(HTMLAttributes, { 'data-editmytex-acronym': 'true' }),
    ];
  },

  addNodeView() {
    return ReactNodeViewRenderer(AcronymView);
  },
});
