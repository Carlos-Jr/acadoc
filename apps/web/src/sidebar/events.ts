/**
 * Eventos de integração entre a barra lateral e o editor.
 *
 * A barra lateral não conhece a instância TipTap: ela pede ao editor que
 * insira um nó, role até um elemento ou abra a linha do tempo por meio de
 * eventos em `window`. O lado do editor (e o do histórico) escuta estes nomes.
 */

/** Insere um nó no cursor. detail: `{ type, attrs }`. */
export const INSERT_EVENT = 'editmytex:insert';

/** Rola o editor até um elemento. detail: `{ pos }` e/ou `{ label }`. */
export const SCROLL_TO_EVENT = 'editmytex:scroll-to';

/** Abre a linha do tempo do projeto. detail: `{ chapterId }`. */
export const OPEN_HISTORY_EVENT = 'editmytex:open-history';

/** Abre o diálogo de compartilhamento. detail: `{ projectId }`. */
export const OPEN_SHARE_EVENT = 'editmytex:open-share';

/** Abre o leitor de referência. detail: `{ bibId }`. */
export const OPEN_READER_EVENT = 'editmytex:open-reader';

/** Liga/desliga o modo foco. detail: `{ on }`. */
export const FOCUS_MODE_EVENT = 'editmytex:focus-mode';

export type InsertDetail =
  | { type: 'acronym'; attrs: { key: string } }
  | {
      type: 'citation';
      attrs: { keys: string[]; mode: 'parenthetical' | 'narrative'; locator: string | null };
    }
  | { type: 'figure'; attrs: { imageId: string; caption?: string; label?: string } };

export interface ScrollTarget {
  /** Posição no documento ProseMirror. */
  pos?: number;
  /** Rótulo do elemento (fig-, tab-, eq- ou sec-). */
  label?: string;
  /** Trecho comentado (para destacar a âncora de um comentário). */
  quote?: string;
  prefix?: string;
  suffix?: string;
  commentId?: string;
}

function dispatch<T>(name: string, detail: T): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent<T>(name, { detail }));
}

export function requestInsert(detail: InsertDetail): void {
  dispatch(INSERT_EVENT, detail);
}

export function requestScrollTo(target: ScrollTarget): void {
  dispatch(SCROLL_TO_EVENT, target);
}

export function openHistory(chapterId: string | null): void {
  dispatch(OPEN_HISTORY_EVENT, { chapterId });
}

export function openShare(projectId: string): void {
  dispatch(OPEN_SHARE_EVENT, { projectId });
}

export function openReader(bibId: string): void {
  dispatch(OPEN_READER_EVENT, { bibId });
}

export function setFocusModeEvent(on: boolean): void {
  dispatch(FOCUS_MODE_EVENT, { on });
}

/** Tipos MIME de arrastar e soltar reconhecidos pelo editor. */
export const CITATION_DRAG_TYPE = 'application/x-editmytex-cite';
export const REFERENCE_DRAG_TYPE = 'application/x-editmytex-ref';
export const IMAGE_DRAG_TYPE = 'application/x-editmytex-image';
