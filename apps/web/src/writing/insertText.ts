import type { Editor } from '@tiptap/core';

/**
 * Inserção de frases no cursor.
 *
 * O painel de frases não conhece o editor diretamente. Ele dispara o evento
 * `acadoc:insert-text` em `window` com `{ text }` (e `chapterId`, quando houver);
 * o editor de capítulos (W2) deve escutar o evento e inserir o texto no cursor.
 * Se o editor se registrar em `window.acadocEditor` (ou `window.__acadocEditor`),
 * a inserção acontece diretamente, sem depender do evento.
 */

export const INSERT_TEXT_EVENT = 'acadoc:insert-text';
export const GAP_MARKER = '[...]';

export interface InsertTextDetail {
  text: string;
  chapterId?: string;
  /** Trecho que deve ficar selecionado após a inserção (a primeira lacuna). */
  selectText?: string;
}

interface AcadocWindow extends Window {
  acadocEditor?: Editor;
  __acadocEditor?: Editor;
}

function currentEditor(): Editor | null {
  if (typeof window === 'undefined') return null;
  const target = window as AcadocWindow;
  const editor = target.acadocEditor ?? target.__acadocEditor;
  if (!editor || editor.isDestroyed) return null;
  return editor;
}

/** Insere o texto no cursor e seleciona a primeira lacuna, quando existir. */
export function insertAcademicText(text: string, chapterId?: string): boolean {
  const editor = currentEditor();

  if (editor) {
    editor.chain().focus().insertContent(text).run();

    const gapIndex = text.indexOf(GAP_MARKER);
    if (gapIndex >= 0) {
      const end = editor.state.selection.to;
      const from = Math.max(0, end - text.length + gapIndex);
      editor.chain().focus().setTextSelection({ from, to: from + GAP_MARKER.length }).run();
    }
    return true;
  }

  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent<InsertTextDetail>(INSERT_TEXT_EVENT, {
        detail: {
          text,
          ...(chapterId ? { chapterId } : {}),
          ...(text.includes(GAP_MARKER) ? { selectText: GAP_MARKER } : {}),
        },
      }),
    );
  }
  return false;
}
