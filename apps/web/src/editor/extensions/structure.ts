import { Extension } from '@tiptap/core';
import { Plugin } from '@tiptap/pm/state';
import { TextSelection } from '@tiptap/pm/state';
import type { EditorView } from '@tiptap/pm/view';
import type { Node as ProseMirrorNode } from '@tiptap/pm/model';

/**
 * Regras de estrutura do capítulo que valem antes dos atalhos padrão.
 *
 * - O título do capítulo (primeiro nó, nível 1) não é dividido: dividir o
 *   título criava um parágrafo vazio no topo e um título a mais, que a
 *   normalização do conteúdo transformava em título duplicado ao recarregar.
 *   O Enter no título abre o primeiro parágrafo logo abaixo dele.
 * - Backspace/Delete não removem uma dica de escrita encostada no cursor: a
 *   dica tem o próprio botão para ser dispensada.
 *
 * `priority` alta coloca os tratadores antes dos atalhos do StarterKit.
 */

function isPlainEnter(event: KeyboardEvent): boolean {
  return (
    event.key === 'Enter' && !event.shiftKey && !event.ctrlKey && !event.metaKey && !event.altKey
  );
}

/** Posição logo depois do título do capítulo, ou `null` se não houver título. */
function chapterTitleEnd(doc: ProseMirrorNode): number | null {
  const first = doc.firstChild;
  if (!first || first.type.name !== 'heading' || first.attrs.level !== 1) return null;
  return first.nodeSize;
}

/** Abre (ou reaproveita) o parágrafo logo abaixo do título. */
function openParagraphAfterTitle(view: EditorView): void {
  const { state } = view;
  const after = chapterTitleEnd(state.doc);
  if (after === null) return;
  const next = state.doc.nodeAt(after);
  if (next && next.type.name === 'paragraph' && next.content.size === 0) {
    // Já existe o parágrafo vazio logo abaixo do título.
    view.dispatch(state.tr.setSelection(TextSelection.create(state.doc, after + 1)));
    return;
  }
  const paragraph = state.schema.nodes.paragraph;
  if (!paragraph) return;
  const transaction = state.tr.insert(after, paragraph.create());
  transaction.setSelection(TextSelection.create(transaction.doc, after + 1));
  view.dispatch(transaction.scrollIntoView());
}

/** Cursor no começo de um bloco de texto que vem logo depois de uma dica. */
function cursorAfterHint(view: EditorView): boolean {
  const { $from, empty } = view.state.selection;
  if (!empty || $from.depth !== 1 || $from.parentOffset !== 0 || $from.index(0) === 0) {
    return false;
  }
  const before = view.state.doc.child($from.index(0) - 1);
  return before.type.name === 'hint';
}

/** Cursor no fim de um bloco de texto seguido por uma dica. */
function cursorBeforeHint(view: EditorView): boolean {
  const { $from, empty } = view.state.selection;
  if (!empty || $from.depth !== 1 || $from.parentOffset !== $from.parent.content.size) {
    return false;
  }
  const next = view.state.doc.child($from.index(0) + 1);
  return next.type.name === 'hint';
}

export const ChapterStructure = Extension.create({
  name: 'chapterStructure',

  priority: 1000,

  addProseMirrorPlugins() {
    return [
      new Plugin({
        props: {
          handleKeyDown(view, event) {
            const { state } = view;
            const { $from, empty } = state.selection;

            if (isPlainEnter(event) && empty && $from.depth === 1 && $from.index(0) === 0) {
              if (chapterTitleEnd(state.doc) === null) return false;
              event.preventDefault();
              openParagraphAfterTitle(view);
              return true;
            }

            if (event.key === 'Backspace' && cursorAfterHint(view)) {
              // Sem isso, o Backspace juntaria o parágrafo com a dica e a dica
              // desapareceria.
              event.preventDefault();
              return true;
            }

            if (event.key === 'Delete' && cursorBeforeHint(view)) {
              event.preventDefault();
              return true;
            }

            return false;
          },
        },
      }),
    ];
  },
});
