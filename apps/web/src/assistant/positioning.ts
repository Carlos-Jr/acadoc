/**
 * Posicionamento do popover do Assistente junto à seleção, à figura ou ao
 * cursor, com reposicionamento ao rolar a página (via @floating-ui/dom).
 */
import { useLayoutEffect, useState, type CSSProperties, type RefObject } from 'react';
import { computePosition, flip, offset, shift, type VirtualElement } from '@floating-ui/dom';
import type { Editor } from '@tiptap/core';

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

/** Âncora sobre um intervalo de texto (a seleção do editor). */
export function rangeAnchor(editor: Editor, from: number, to: number): AssistantAnchor | null {
  try {
    const start = editor.view.coordsAtPos(clamp(from, 0, editor.state.doc.content.size));
    const end = editor.view.coordsAtPos(clamp(to, 0, editor.state.doc.content.size));
    const rect = rectFrom({
      left: Math.min(start.left, end.left),
      right: Math.max(start.right, end.right),
      top: Math.min(start.top, end.top),
      bottom: Math.max(start.bottom, end.bottom),
    });
    return { getBoundingClientRect: () => rect };
  } catch {
    return null;
  }
}

/** Âncora em uma posição (cursor ou nó da figura). */
export function positionAnchor(editor: Editor, pos: number): AssistantAnchor | null {
  try {
    const coords = editor.view.coordsAtPos(clamp(pos, 0, editor.state.doc.content.size));
    const rect = rectFrom(coords);
    return { getBoundingClientRect: () => rect };
  } catch {
    return null;
  }
}

/** API do posicionamento; `anchor` pode ser nulo enquanto a seleção não existe. */
export function useAssistantPosition(
  anchor: AssistantAnchor | null,
  floatingRef: RefObject<HTMLElement | null>,
  active: boolean,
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
    let cancelled = false;

    const update = (): void => {
      const floating = floatingRef.current;
      if (!floating) return;
      void computePosition(anchor as unknown as VirtualElement, floating, {
        placement: 'bottom-start',
        strategy: 'fixed',
        middleware: [offset(8), flip({ padding: 8 }), shift({ padding: 8 })],
      }).then(({ x, y }) => {
        if (cancelled) return;
        setStyle({
          position: 'fixed',
          top: `${Math.round(y)}px`,
          left: `${Math.round(x)}px`,
          opacity: 1,
        });
      });
    };

    update();
    window.addEventListener('resize', update);
    window.addEventListener('scroll', update, true);
    return () => {
      cancelled = true;
      window.removeEventListener('resize', update);
      window.removeEventListener('scroll', update, true);
    };
  }, [anchor, active, floatingRef]);

  return style;
}
