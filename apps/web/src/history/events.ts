/**
 * Eventos compartilhados entre o editor e o histórico do projeto.
 *
 * Quem abre a linha do tempo não precisa conhecer o módulo: basta disparar
 * `acadoc:open-history` na janela. O editor avisa o histórico pelos eventos de
 * salvamento e de digitação.
 */
export const HISTORY_EVENTS = {
  /** { chapterId?: string } — abre a linha do tempo, opcionalmente junto do capítulo. */
  open: 'acadoc:open-history',
  /** { chapterId: string } — disparado após cada salvamento automático bem-sucedido. */
  chapterSaved: 'acadoc:chapter-saved',
  /** Disparado a cada edição do texto. */
  userTyping: 'acadoc:user-typing',
  /** Disparado antes de gerar o PDF. */
  beforeCompile: 'acadoc:before-compile',
  /** { projectId, chapterIds: string[] | null } — o projeto foi restaurado. */
  restored: 'acadoc:restored',
} as const;

/** Abre a linha do tempo pela interface (usado por menus e atalhos). */
export function openHistory(detail: { chapterId?: string } = {}): void {
  window.dispatchEvent(new CustomEvent(HISTORY_EVENTS.open, { detail }));
}
