import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';

export interface PopoverTriggerProps {
  onClick: () => void;
  'aria-expanded': boolean;
  'aria-haspopup': 'menu' | 'dialog' | 'true';
}

export interface PopoverProps {
  trigger: (props: PopoverTriggerProps) => ReactNode;
  children: (close: () => void) => ReactNode;
  align?: 'start' | 'end';
  className?: string;
  ariaLabel?: string;
}

const MARGIN = 8;

/**
 * Menu flutuante ancorado ao gatilho.
 *
 * O painel é renderizado em um portal com posição fixa para não ser cortado
 * por contêineres com rolagem (barra de ferramentas estreita, barra lateral).
 */
export function Popover({
  trigger,
  children,
  align = 'start',
  className,
  ariaLabel,
}: PopoverProps) {
  const [open, setOpen] = useState(false);
  const [panelStyle, setPanelStyle] = useState<CSSProperties | null>(null);
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);

  useLayoutEffect(() => {
    if (!open) {
      setPanelStyle(null);
      return;
    }

    const update = () => {
      const triggerElement = wrapperRef.current;
      const panel = panelRef.current;
      if (!triggerElement) return;

      const rect = triggerElement.getBoundingClientRect();
      const width = panel?.offsetWidth ?? 200;
      const height = panel?.offsetHeight ?? 0;
      const left = align === 'end' ? rect.right - width : rect.left;
      const maxLeft = Math.max(MARGIN, window.innerWidth - width - MARGIN);
      const top = rect.bottom + 6;
      const maxTop = Math.max(MARGIN, window.innerHeight - height - MARGIN);

      setPanelStyle({
        top: Math.min(Math.max(MARGIN, top), maxTop),
        left: Math.min(Math.max(MARGIN, left), maxLeft),
      });
    };

    update();
    window.addEventListener('resize', update);
    window.addEventListener('scroll', update, true);
    return () => {
      window.removeEventListener('resize', update);
      window.removeEventListener('scroll', update, true);
    };
  }, [open, align]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (wrapperRef.current?.contains(target)) return;
      if (panelRef.current?.contains(target)) return;
      setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  return (
    <div className={['popover', className ?? ''].filter(Boolean).join(' ')} ref={wrapperRef} aria-label={ariaLabel}>
      {trigger({
        onClick: () => setOpen((value) => !value),
        'aria-expanded': open,
        'aria-haspopup': 'menu',
      })}
      {open
        ? createPortal(
            <div
              ref={panelRef}
              className={['popover__panel', `popover__panel--${align}`].join(' ')}
              style={panelStyle ?? undefined}
            >
              {children(() => setOpen(false))}
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}
