import type { Editor } from '@tiptap/core';

/** Retângulo de um trecho do documento, em coordenadas da janela. */
export function documentRect(editor: Editor, from: number, to = from): DOMRect | null {
  try {
    const start = editor.view.coordsAtPos(from);
    const end = to > from ? editor.view.coordsAtPos(to) : start;
    const left = Math.min(start.left, end.left);
    const right = Math.max(start.right, end.right);
    const top = Math.min(start.top, end.top);
    const bottom = Math.max(start.bottom, end.bottom);
    return new DOMRect(left, top, Math.max(0, right - left), Math.max(0, bottom - top));
  } catch {
    return null;
  }
}

/** Âncora que reposiciona o menu a cada rolagem (posição viva do documento). */
export function anchorAt(editor: Editor, pos: number, to = pos): () => DOMRect | null {
  return () => {
    const max = editor.state.doc.content.size;
    const from = Math.min(Math.max(0, pos), max);
    const end = Math.min(Math.max(from, to), max);
    return documentRect(editor, from, end);
  };
}

/** Âncora da seleção atual (para menus abertos pela barra de ferramentas). */
export function selectionAnchor(editor: Editor): () => DOMRect | null {
  const { from, to } = editor.state.selection;
  return anchorAt(editor, from, to);
}

/** Uma posição é válida para inserir conteúdo? */
export function clampPosition(editor: Editor, pos: number): number {
  return Math.min(Math.max(0, pos), editor.state.doc.content.size);
}
