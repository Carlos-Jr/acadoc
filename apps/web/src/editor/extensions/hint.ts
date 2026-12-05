import { Node, mergeAttributes } from '@tiptap/core';
import { ReactNodeViewRenderer } from '@tiptap/react';
import { HintView } from '../nodeviews/HintView';

export interface HintAttrs {
  text: string;
}

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    hint: {
      /** Remove todas as dicas de escrita do capítulo. */
      removeAllHints: () => ReturnType;
    };
  }
}

/**
 * Dica de escrita da estrutura guiada (nó de bloco, não editável como texto).
 * Nunca vai para o PDF nem para a exportação; não conta palavras.
 */
export const Hint = Node.create({
  name: 'hint',
  group: 'block',
  atom: true,
  selectable: true,
  isolating: true,

  addAttributes() {
    return {
      text: { default: '' },
    };
  },

  parseHTML() {
    return [{ tag: 'div[data-editmytex-hint]' }];
  },

  renderHTML({ HTMLAttributes }) {
    return ['div', mergeAttributes(HTMLAttributes, { 'data-editmytex-hint': 'true' })];
  },

  addCommands() {
    return {
      removeAllHints:
        () =>
        ({ state, dispatch }) => {
          const positions: number[] = [];
          state.doc.descendants((node, pos) => {
            if (node.type.name === 'hint') {
              positions.push(pos);
              return false;
            }
            return true;
          });
          if (positions.length === 0) return false;
          if (dispatch) {
            const transaction = state.tr;
            for (const pos of positions.reverse()) {
              const node = state.doc.nodeAt(pos);
              if (node) transaction.delete(pos, pos + node.nodeSize);
            }
            dispatch(transaction);
          }
          return true;
        },
    };
  },

  addNodeView() {
    return ReactNodeViewRenderer(HintView);
  },
});
