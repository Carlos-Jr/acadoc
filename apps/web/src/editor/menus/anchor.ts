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

const SCROLLABLE_OVERFLOW = /(auto|scroll|overlay)/;

/**
 * Ancestral que realmente rola o conteúdo (o cartão do editor rola por dentro,
 * não a janela). Devolve `null` quando quem rola é a própria página.
 */
export function scrollParentOf(element: Element | null): HTMLElement | null {
  if (!element || typeof window === 'undefined') return null;
  let current = element.parentElement;
  while (current && current !== document.body && current !== document.documentElement) {
    const styles = window.getComputedStyle(current);
    const overflowY = styles.overflowY || styles.overflow;
    const overflowX = styles.overflowX || styles.overflow;
    if (SCROLLABLE_OVERFLOW.test(overflowY) || SCROLLABLE_OVERFLOW.test(overflowX)) {
      return current;
    }
    current = current.parentElement;
  }
  return null;
}

export interface VisibleBounds {
  top: number;
  left: number;
  right: number;
  bottom: number;
}

/** Qualquer retângulo com as quatro bordas (DOMRect ou equivalente). */
export interface RectLike {
  top: number;
  left: number;
  right: number;
  bottom: number;
}

/**
 * Área em que a âncora precisa aparecer: a interseção entre a janela e o
 * contêiner de rolagem. Sem contêiner (ou sem medidas, como em testes sem
 * layout), vale a janela inteira.
 */
export function visibleBounds(container: HTMLElement | null): VisibleBounds {
  const viewport: VisibleBounds = {
    top: 0,
    left: 0,
    right: typeof window === 'undefined' ? 0 : window.innerWidth,
    bottom: typeof window === 'undefined' ? 0 : window.innerHeight,
  };
  if (!container) return viewport;
  const rect = container.getBoundingClientRect();
  // Ambiente sem layout (jsdom) mede tudo como zero: a janela serve de área.
  if (rect.width === 0 && rect.height === 0) return viewport;
  return {
    top: Math.max(viewport.top, rect.top),
    left: Math.max(viewport.left, rect.left),
    right: Math.min(viewport.right, rect.right),
    bottom: Math.min(viewport.bottom, rect.bottom),
  };
}

/** A âncora ainda aparece na área visível do contêiner de rolagem? */
export function isRectVisible(rect: RectLike | null, container: HTMLElement | null): boolean {
  if (!rect) return false;
  const bounds = visibleBounds(container);
  if (bounds.bottom <= bounds.top || bounds.right <= bounds.left) return true;

  const overlaps = (start: number, end: number, limitStart: number, limitEnd: number) => {
    // Cursor sem medidas (ambiente sem layout): o ponto é o que importa.
    if (start === end) return start >= limitStart && start <= limitEnd;
    return end > limitStart && start < limitEnd;
  };

  return (
    overlaps(rect.top, rect.bottom, bounds.top, bounds.bottom) &&
    overlaps(rect.left, rect.right, bounds.left, bounds.right)
  );
}
