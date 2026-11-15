import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react';
import { computePosition, flip, offset, shift, size } from '@floating-ui/dom';

export interface FloatingMenuProps {
  /** Retângulo do cursor/elemento que ancora o menu (recalculado ao rolar). */
  anchor: () => DOMRect | null;
  children: ReactNode;
  className?: string;
  placement?: 'bottom-start' | 'top-start';
  ariaLabel?: string;
  role?: 'menu' | 'listbox' | 'dialog';
  onClose?: () => void;
  /** Largura máxima em pixels (o menu nunca fica mais estreito que isso). */
  minWidth?: number;
}

function virtualReference(rect: DOMRect) {
  return {
    getBoundingClientRect: () => rect,
  } as unknown as Element;
}

/**
 * Painel flutuante posicionado junto ao cursor.
 *
 * O menu acompanha a linha em que o usuário está (nunca uma posição fixa da
 * tela): abre logo abaixo quando há espaço e acima quando não há, e se
 * reposiciona ao rolar ou redimensionar a janela.
 */
export function FloatingMenu({
  anchor,
  children,
  className,
  placement = 'bottom-start',
  ariaLabel,
  role = 'menu',
  onClose,
  minWidth = 300,
}: FloatingMenuProps) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [style, setStyle] = useState<CSSProperties | null>(null);

  const update = useCallback(() => {
    const element = ref.current;
    const rect = anchor();
    if (!element || !rect) return;
    void computePosition(virtualReference(rect), element, {
      placement,
      strategy: 'fixed',
      middleware: [
        offset(6),
        flip({ padding: 8 }),
        shift({ padding: 8 }),
        size({
          padding: 8,
          apply({ availableHeight }) {
            if (!element) return;
            element.style.maxHeight = `${Math.max(200, availableHeight)}px`;
          },
        }),
      ],
    }).then(({ x, y }) => {
      setStyle((current) =>
        current && current.left === `${x}px` && current.top === `${y}px`
          ? current
          : { left: `${x}px`, top: `${y}px` },
      );
    });
  }, [anchor, placement]);

  useLayoutEffect(() => {
    update();
    window.addEventListener('resize', update);
    document.addEventListener('scroll', update, true);
    return () => {
      window.removeEventListener('resize', update);
      document.removeEventListener('scroll', update, true);
    };
  }, [update]);

  useEffect(() => {
    if (!onClose) return;
    const onPointerDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (ref.current?.contains(target)) return;
      onClose();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        onClose();
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown, true);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown, true);
    };
  }, [onClose]);

  return (
    <div
      ref={ref}
      className={['floating-menu', className ?? ''].filter(Boolean).join(' ')}
      style={{
        position: 'fixed',
        left: style?.left ?? -9999,
        top: style?.top ?? -9999,
        minWidth,
        ...style,
      }}
      role={role}
      aria-label={ariaLabel}
      data-placement={style ? placement : undefined}
    >
      {children}
    </div>
  );
}
