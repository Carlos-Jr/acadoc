import { Node, mergeAttributes } from '@tiptap/core';
import { ReactNodeViewRenderer } from '@tiptap/react';
import { FigureView } from '../nodeviews/FigureView';

export interface FigureAttrs {
  imageId: string;
  caption: string;
  label: string;
  width: number;
  /** Fonte ABNT; vazio = "Elaborado pelo autor". */
  source: string;
}

/**
 * Figura em bloco: imagem do projeto, legenda editável no próprio cartão,
 * rótulo e numeração automática pela ordem no documento.
 */
export const Figure = Node.create({
  name: 'figure',
  group: 'block',
  atom: true,
  selectable: true,
  draggable: true,
  isolating: true,

  addAttributes() {
    return {
      imageId: { default: '' },
      caption: { default: '' },
      label: { default: '' },
      source: { default: '' },
      width: {
        default: 80,
        parseHTML: (element) => {
          const value = Number(element.getAttribute('data-width'));
          return Number.isFinite(value) ? value : 80;
        },
        renderHTML: (attributes) => ({ 'data-width': String(attributes.width ?? 80) }),
      },
    };
  },

  parseHTML() {
    return [{ tag: 'figure[data-editmytex-figure]' }];
  },

  renderHTML({ HTMLAttributes }) {
    return [
      'figure',
      mergeAttributes(HTMLAttributes, { 'data-editmytex-figure': 'true' }),
    ];
  },

  addNodeView() {
    return ReactNodeViewRenderer(FigureView);
  },
});
