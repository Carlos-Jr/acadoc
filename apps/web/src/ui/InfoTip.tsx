import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
} from 'react';
import { createPortal } from 'react-dom';
import { Info } from 'lucide-react';
import { t } from '@editmytex/shared';

export interface InfoTipProps {
  /** Explicação curta: aparece ao passar o mouse ou ao focar o ícone. */
  children: string;
  /** Nome acessível do botão (padrão: "Mais informações"). */
  label?: string;
  /** Classe extra no botão, para alinhar com o título ao redor. */
  className?: string;
}

/** Distância entre o ícone e a dica, e entre a dica e a borda da janela. */
const GAP = 6;
const MARGIN = 8;
/** Largura máxima da dica antes de quebrar linha. */
const MAX_WIDTH = 260;
/** Espera curta para a dica não piscar quando o mouse só atravessa o ícone. */
const HOVER_DELAY = 120;

/**
 * Dica de ajuda ao lado de um título, no lugar dos textos explicativos que
 * ficavam sempre visíveis. Mostra a explicação no hover e no foco por teclado
 * e é desenhada em um portal com posição fixa: não é cortada pela rolagem nem
 * pelo `overflow` do painel.
 */
export function InfoTip({ children, label = t('Mais informações'), className }: InfoTipProps) {
  const tipId = useId();
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const tipRef = useRef<HTMLDivElement | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [open, setOpen] = useState(false);
  const [style, setStyle] = useState<CSSProperties | null>(null);

  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  useEffect(() => clearTimer, [clearTimer]);

  // Posiciona abaixo do ícone; sobe quando não sobra espaço e nunca sai da janela.
  useLayoutEffect(() => {
    if (!open) {
      setStyle(null);
      return;
    }

    const update = () => {
      const anchor = buttonRef.current;
      const tip = tipRef.current;
      if (!anchor) return;

      const rect = anchor.getBoundingClientRect();
      const width = tip?.offsetWidth ?? MAX_WIDTH;
      const height = tip?.offsetHeight ?? 0;
      const below = rect.bottom + GAP;
      const above = rect.top - height - GAP;
      const top = below + height > window.innerHeight - MARGIN ? Math.max(MARGIN, above) : below;
      const left = Math.min(
        Math.max(MARGIN, rect.left + rect.width / 2 - width / 2),
        Math.max(MARGIN, window.innerWidth - width - MARGIN),
      );

      setStyle({ top, left });
    };

    update();
    window.addEventListener('resize', update);
    window.addEventListener('scroll', update, true);
    return () => {
      window.removeEventListener('resize', update);
      window.removeEventListener('scroll', update, true);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [open]);

  const show = useCallback(() => {
    clearTimer();
    setOpen(true);
  }, [clearTimer]);

  const showLater = useCallback(() => {
    clearTimer();
    timerRef.current = setTimeout(() => {
      timerRef.current = null;
      setOpen(true);
    }, HOVER_DELAY);
  }, [clearTimer]);

  const hide = useCallback(() => {
    clearTimer();
    setOpen(false);
  }, [clearTimer]);

  const handleMouseEnter = () => showLater();
  const handleMouseLeave = () => hide();
  const handleFocus = () => show();
  const handleBlur = () => hide();

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        className={['info-tip', className ?? ''].filter(Boolean).join(' ')}
        aria-label={label}
        aria-describedby={open ? tipId : undefined}
        onMouseEnter={handleMouseEnter}
        onMouseLeave={handleMouseLeave}
        onFocus={handleFocus}
        onBlur={handleBlur}
      >
        <Info size={14} aria-hidden="true" />
      </button>
      {open
        ? createPortal(
            <div
              ref={tipRef}
              id={tipId}
              role="tooltip"
              className="info-tip__bubble"
              style={style ?? { top: 0, left: 0, visibility: 'hidden' }}
            >
              {children}
            </div>,
            document.body,
          )
        : null}
    </>
  );
}
