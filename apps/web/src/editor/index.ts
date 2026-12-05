/**
 * Pontos de integração do editor com o restante do editMytex.
 *
 * O layout da página monta `ChapterEditor` e `ProjectIndexSync`; os painéis
 * (Estrutura, Siglas, Bibliografia, Revisão) conversam com o editor pelos
 * eventos `editmytex:*` e pelas funções exportadas aqui.
 */
export { ChapterEditor, type ChapterEditorHandle } from './ChapterEditor';
export { EditorStatusBar, type EditorStatusBarProps } from './EditorStatusBar';
export { ProjectIndexSync, type ProjectIndexSyncProps } from './ProjectIndexSync';
export { useProjectData } from './projectStore';
export { useEditorMenu, type PickerKind } from './menus/editorMenuStore';
export {
  insertAcronym,
  insertCitation,
  insertCodeBlock,
  insertCrossRef,
  insertEquation,
  insertFigure,
  insertFootnote,
  insertHint,
} from './insert';
export type { SaveState } from './useChapterAutosave';

import type { Editor } from '@tiptap/core';

/**
 * Remove todas as dicas de escrita do capítulo.
 *
 * Usado pelo menu do capítulo ("Dispensar todas as dicas"); o mesmo comando
 * também está disponível como `editor.commands.removeAllHints()`.
 */
export function dismissAllHints(editor: Editor): boolean {
  return editor.commands.removeAllHints();
}
