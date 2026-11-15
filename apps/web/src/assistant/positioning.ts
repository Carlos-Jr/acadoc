/**
 * Posicionamento do popover do Assistente junto à seleção, à figura ou ao
 * cursor, com reposicionamento ao rolar (inclusive dentro do cartão do editor,
 * via @floating-ui/dom) e ocultação quando a âncora sai da área visível.
 */
import { useLayoutEffect, useState, type CSSProperties, type RefObject } from 'react';
import {
  autoUpdate,
  computePosition,
  flip,
  offset,
  shift,
  type VirtualElement,
} from '@floating-ui/dom';
import type { Editor } from '@tiptap/core';
import { isRectVisible, scrollParentOf } from '../editor/menus/anchor';

export interface AssistantRect {
  x: number;
  y: number;
  width: number;
  height: number;
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface AssistantAnchor {
  getBoundingClientRect(): AssistantRect;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(value, max));
}

function rectFrom(coords: {
  left: number;
  right: number;
  top: number;
  bottom: number;
}): AssistantRect {
  return {
    x: coords.left,
    y: coords.top,
    width: Math.max(0, coords.right - coords.left),
    height: Math.max(1, coords.bottom - coords.top),
    top: coords.top,
    right: coords.right,
    bottom: coords.bottom,
    left: coords.left,
  };
}

function emptyRect(): AssistantRect {
  return rectFrom({ left: 0, right: 0, top: 0, bottom: 0 });
}

/** Mede o trecho agora (a rolagem e a quebra de linha mudam as coordenadas). */
function measure(editor: Editor, from: number, to: number): AssistantRect | null {
  try {
    const size = editor.state.doc.content.size;
    const start = editor.view.coordsAtPos(clamp(from, 0, size));
    const end = editor.view.coordsAtPos(clamp(to, 0, size));
    return rectFrom({
      left: Math.min(start.left, end.left),
      right: Math.max(start.right, end.right),
      top: Math.min(start.top, end.top),
      bottom: Math.max(start.bottom, end.bottom),
    });
  } catch {
    return null;
  }
}

/** Âncora viva sobre um intervalo de texto (a seleção do editor). */
export function rangeAnchor(editor: Editor, from: number, to: number): AssistantAnchor | null {
  if (!measure(editor, from, to)) return null;
  return { getBoundingClientRect: () => measure(editor, from, to) ?? emptyRect() };
}

/** Âncora viva em uma posição (cursor ou nó da figura). */
export function positionAnchor(editor: Editor, pos: number): AssistantAnchor | null {
  if (!measure(editor, pos, pos)) return null;
  return { getBoundingClientRect: () => measure(editor, pos, pos) ?? emptyRect() };
}

/**
 * API do posicionamento; `anchor` pode ser nulo enquanto a seleção não existe.
 *
 * `scrollTarget` é um nó de dentro do contêiner que rola o texto (o DOM do
 * editor): o `autoUpdate` observa o ancestral rolável real. O popover se
 * esconde quando a âncora deixa a área visível.
 */
export function useAssistantPosition(
  anchor: AssistantAnchor | null,
  floatingRef: RefObject<HTMLElement | null>,
  active: boolean,
  scrollTarget: HTMLElement | null = null,
): CSSProperties {
  const [style, setStyle] = useState<CSSProperties>({
    position: 'fixed',
    top: 0,
    left: 0,
    opacity: 0,
  });

  useLayoutEffect(() => {
    if (!active) return;
    if (!anchor) {
      // Sem coordenadas (ex.: ambiente sem layout), o popover fica centralizado.
      setStyle({
        position: 'fixed',
        top: '96px',
        left: '50%',
        transform: 'translateX(-50%)',
        opacity: 1,
      });
      return;
    }

    const container = scrollTarget ? scrollParentOf(scrollTarget) : null;
    const floating = floatingRef.current;
    if (!floating) return;
    let disposed = false;

    const update = (): void => {
      if (disposed) return;
      const rect = anchor.getBoundingClientRect();
      const visible = isRectVisible(rect, container);
      void computePosition(anchor as unknown as VirtualElement, floating, {
        placement: 'bottom-start',
        strategy: 'fixed',
        middleware: [
          offset(8),
          flip({ padding: 8, boundary: container ?? undefined }),
          shift({ padding: 8, boundary: container ?? undefined }),
        ],
      }).then(({ x, y }) => {
        if (disposed) return;
        setStyle({
          position: 'fixed',
          top: `${Math.round(y)}px`,
          left: `${Math.round(x)}px`,
          opacity: 1,
          visibility: visible ? undefined : 'hidden',
        });
      });
    };

    const reference =
      scrollTarget ?? ({ getBoundingClientRect: () => anchor.getBoundingClientRect() } as unknown as Element);
    const cleanup = autoUpdate(reference, floating, update, {
      ancestorScroll: true,
      ancestorResize: true,
      // jsdom não expõe estes observadores; o navegador expõe.
      elementResize: typeof ResizeObserver === 'function',
      layoutShift: typeof IntersectionObserver === 'function',
    });

    return () => {
      disposed = true;
      cleanup();
    };
  }, [anchor, active, floatingRef, scrollTarget]);

  return style;
}
