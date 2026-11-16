import { Extension } from '@tiptap/core';
import { planHeadingLabels } from '../headingLabels';
import { useProjectData } from '../projectStore';

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    headingLabels: {
      /** Atribui rótulo estável (`sec-…`) aos títulos que ainda não têm. */
      ensureHeadingLabels: () => ReturnType;
    };
  }
}

/**
 * Atribui automaticamente o atributo `label` dos títulos.
 *
 * O rótulo é único no projeto inteiro e não muda quando o título é renomeado.
 * Rótulos já existentes nunca são tocados.
 */
export const HeadingLabels = Extension.create({
  name: 'headingLabels',

  addGlobalAttributes() {
    return [
      {
        types: ['heading'],
        attributes: {
          label: {
            default: null,
            parseHTML: (element) => element.getAttribute('data-label'),
            renderHTML: (attributes) =>
              typeof attributes.label === 'string' && attributes.label
                ? { 'data-label': attributes.label }
                : {},
          },
        },
      },
    ];
  },

  addCommands() {
    return {
      ensureHeadingLabels:
        () =>
        ({ editor, state, tr, dispatch }) => {
          if (!editor.isEditable) return false;
          const taken = new Set(useProjectData.getState().numbering.byLabel.keys());
          const changes = planHeadingLabels(state.doc, taken);
          if (changes.length === 0) return false;

          for (const change of changes) {
            const node = state.doc.nodeAt(change.pos);
            if (!node || node.type.name !== 'heading') continue;
            tr.setNodeMarkup(change.pos, undefined, { ...node.attrs, label: change.label });
          }
          // O rótulo é metadado automático, não uma edição do texto: ele não
          // ocupa um passo do histórico. Sem isso, o Ctrl+Z desfazia primeiro o
          // rótulo (que o `onUpdate` recolocava em seguida, criando outro passo)
          // e a alteração do usuário — a colagem de LaTeX, por exemplo, que
          // costuma trazer títulos novos — nunca chegava a ser desfeita.
          tr.setMeta('addToHistory', false);
          if (dispatch) dispatch(tr);
          return true;
        },
    };
  },

  onCreate() {
    // Documentos antigos podem ter títulos sem rótulo: completa na primeira
    // carga do documento, quando o índice do projeto já está disponível.
    queueMicrotask(() => {
      if (this.editor.isDestroyed || !this.editor.isEditable) return;
      if (!useProjectData.getState().indexReady) return;
      this.editor.commands.ensureHeadingLabels();
    });
  },
});
