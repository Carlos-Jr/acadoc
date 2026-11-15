import {
  forwardRef,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react';
import {
  autoUpdate,
  computePosition,
  flip,
  offset,
  shift,
  size,
  type Middleware,
} from '@floating-ui/dom';
import { isRectVisible, scrollParentOf } from './anchor';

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
  /**
   * Elemento dentro do contêiner que rola o texto (normalmente o DOM do
   * editor). O `autoUpdate` passa a observar o ancestral rolável real — o
   * cartão do editor — em vez de só a janela, então o menu acompanha a rolagem
   * interna.
   */
  scrollTarget?: HTMLElement | null;
  /** Esconde o menu quando a âncora sai da área visível (padrão: sim). */
  hideWhenOffscreen?: boolean;
  /**
   * Força o menu escondido sem desmontá-lo (o conteúdo continua montado; é o
   * que mantém vivo, por exemplo, o popover do Assistente aberto pelo menu).
   */
  hidden?: boolean;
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
 * tela): abre logo abaixo quando há espaço e acima quando não há, reposiciona
 * ao rolar (inclusive dentro do cartão do editor) e se esconde quando a âncora
 * deixa a área visível.
 */
export const FloatingMenu = forwardRef<HTMLDivElement, FloatingMenuProps>(function FloatingMenu(
  {
    anchor,
    children,
    className,
    placement = 'bottom-start',
    ariaLabel,
    role = 'menu',
    onClose,
    minWidth = 300,
    scrollTarget = null,
    hideWhenOffscreen = true,
    hidden = false,
  },
  forwardedRef,
) {
  const ref = useRef<HTMLDivElement | null>(null);
  const anchorRef = useRef(anchor);
  anchorRef.current = anchor;
  const [style, setStyle] = useState<CSSProperties | null>(null);
  const [offscreen, setOffscreen] = useState(false);

  const setVisibility = useCallback((nextHidden: boolean) => {
    setOffscreen((current) => (current === nextHidden ? current : nextHidden));
  }, []);

  const update = useCallback(() => {
    const element = ref.current;
    if (!element) return;

    const rect = anchorRef.current();
    const container = scrollTarget ? scrollParentOf(scrollTarget) : null;
    if (!rect || (hideWhenOffscreen && !isRectVisible(rect, container))) {
      setVisibility(true);
      return;
    }

    const boundary = container ?? undefined;
    const middleware: Middleware[] = [
      offset(6),
      flip({ padding: 8, boundary }),
      shift({ padding: 8, boundary }),
      size({
        padding: 8,
        boundary,
        apply({ availableHeight }) {
          if (!element) return;
          element.style.maxHeight = `${Math.max(200, availableHeight)}px`;
        },
      }),
    ];

    void computePosition(virtualReference(rect), element, {
      placement,
      strategy: 'fixed',
      middleware,
    }).then(({ x, y }) => {
      if (!ref.current) return;
      setStyle((current) =>
        current && current.left === `${x}px` && current.top === `${y}px`
          ? current
          : { left: `${x}px`, top: `${y}px` },
      );
      setVisibility(false);
    });
  }, [placement, scrollTarget, hideWhenOffscreen, setVisibility]);

  // A âncora também muda sem rolagem (digitação, nova seleção): reposiciona.
  useLayoutEffect(() => {
    update();
  }, [update, anchor]);

  useLayoutEffect(() => {
    const floating = ref.current;
    if (!floating) return;

    // Observar um nó de dentro do contêiner (o conteúdo do editor) faz o
    // `autoUpdate` escutar a rolagem do cartão, não só a da janela.
    const reference =
      scrollTarget ??
      virtualReference(anchorRef.current() ?? new DOMRect(0, 0, 0, 0));

    return autoUpdate(reference, floating, update, {
      ancestorScroll: true,
      ancestorResize: true,
      // jsdom não expõe estes observadores; o navegador expõe.
      elementResize: typeof ResizeObserver === 'function',
      layoutShift: typeof IntersectionObserver === 'function',
    });
  }, [scrollTarget, update]);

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

  const setNodeRef = useCallback(
    (element: HTMLDivElement | null) => {
      ref.current = element;
      if (typeof forwardedRef === 'function') forwardedRef(element);
      else if (forwardedRef) forwardedRef.current = element;
    },
    [forwardedRef],
  );

  const concealed = hidden || offscreen;

  return (
    <div
      ref={setNodeRef}
      className={['floating-menu', className ?? ''].filter(Boolean).join(' ')}
      style={{
        position: 'fixed',
        left: style?.left ?? -9999,
        top: style?.top ?? -9999,
        minWidth,
        ...style,
        visibility: concealed ? 'hidden' : undefined,
      }}
      role={role}
      aria-label={ariaLabel}
      data-placement={style ? placement : undefined}
      data-hidden={concealed ? 'true' : undefined}
    >
      {children}
    </div>
  );
});
