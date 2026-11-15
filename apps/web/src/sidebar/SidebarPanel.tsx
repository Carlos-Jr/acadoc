import { useCallback, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';
import { ChevronsLeft } from 'lucide-react';
import { IconButton } from '../ui';
import {
  PANEL_MAX_WIDTH,
  PANEL_MIN_WIDTH,
  clampPanelWidth,
  useUiStore,
} from './uiStore';

export interface SidebarPanelProps {
  title: string;
  children: ReactNode;
}

/** Passo do ajuste de largura pelo teclado. */
const KEYBOARD_STEP = 16;

/**
 * Painel lateral redimensionável (220–420 px).
 *
 * A rolagem é própria: listas longas (100+ imagens) não crescem a página.
 */
export function SidebarPanel({ title, children }: SidebarPanelProps) {
  const panelWidth = useUiStore((state) => state.panelWidth);
  const setPanelWidth = useUiStore((state) => state.setPanelWidth);
  const closePanel = useUiStore((state) => state.closePanel);
  const [dragWidth, setDragWidth] = useState<number | null>(null);

  const dragRef = useRef<{ startX: number; startWidth: number } | null>(null);

  const handlePointerDown = useCallback(
    (event: PointerEvent<HTMLDivElement>) => {
      event.preventDefault();
      const startWidth = panelWidth;
      dragRef.current = { startX: event.clientX, startWidth };
      setDragWidth(startWidth);

      const onMove = (moveEvent: globalThis.PointerEvent) => {
        const current = dragRef.current;
        if (!current) return;
        setDragWidth(clampPanelWidth(current.startWidth + moveEvent.clientX - current.startX));
      };

      const onUp = (upEvent: globalThis.PointerEvent) => {
        const current = dragRef.current;
        dragRef.current = null;
        setDragWidth(null);
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        if (!current) return;
        setPanelWidth(current.startWidth + upEvent.clientX - current.startX);
      };

      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
    },
    [panelWidth, setPanelWidth],
  );

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      setPanelWidth(panelWidth - KEYBOARD_STEP);
    } else if (event.key === 'ArrowRight') {
      event.preventDefault();
      setPanelWidth(panelWidth + KEYBOARD_STEP);
    }
  };

  const width = dragWidth ?? panelWidth;

  return (
    <aside
      className="panel"
      aria-label={`Painel: ${title}`}
      style={{ width, flexBasis: width }}
    >
      <header className="panel__header">
        <h2 className="panel__title">{title}</h2>
        <IconButton label="Recolher painel" size="sm" onClick={closePanel}>
          <ChevronsLeft size={17} />
        </IconButton>
      </header>

      <div className="panel__body">{children}</div>

      <div
        className="panel__resizer"
        role="separator"
        aria-orientation="vertical"
        aria-label="Redimensionar painel"
        aria-valuemin={PANEL_MIN_WIDTH}
        aria-valuemax={PANEL_MAX_WIDTH}
        aria-valuenow={Math.round(width)}
        tabIndex={0}
        onPointerDown={handlePointerDown}
        onKeyDown={handleKeyDown}
      />
    </aside>
  );
}
