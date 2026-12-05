import { useEffect, useId, useRef, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { IconButton } from './IconButton';
import { InfoTip } from './InfoTip';
import { t } from '@editmytex/shared';

export interface DialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  /**
   * Explicação curta do diálogo: aparece em uma dica ao lado do título, só
   * quando traz informação que o usuário precisa antes de decidir.
   */
  info?: string;
  /** Faixa fixa entre o cabeçalho e o corpo (ex.: abas). */
  subheader?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
  /** Enter em um campo aciona o botão principal do rodapé (padrão: true). */
  submitOnEnter?: boolean;
}

/** Campos que recebem o foco ao abrir o diálogo. */
const FIELD =
  'input:not([disabled]):not([type="hidden"]):not([type="checkbox"]):not([type="radio"]), select:not([disabled]), textarea:not([disabled]), math-field, [contenteditable="true"]';

const TEXT_INPUT_TYPES = new Set(['text', 'number', 'email', 'password', 'search', 'url', 'tel', 'date', 'time']);

const FOCUSABLE =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function Dialog({
  open,
  onClose,
  title,
  info,
  subheader,
  children,
  footer,
  size = 'md',
  className,
  submitOnEnter = true,
}: DialogProps) {
  const titleId = useId();
  const panelRef = useRef<HTMLDivElement | null>(null);

  // A função de fechar muda de identidade a cada renderização de quem usa o diálogo;
  // guardá-la em uma ref evita que o efeito rode de novo a cada tecla (o que
  // devolvia o foco ao primeiro botão enquanto o usuário digitava).
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) return;
    const panel = panelRef.current;
    const previouslyFocused = document.activeElement as HTMLElement | null;

    // Foco inicial: mantém um autoFocus já aplicado; senão o primeiro campo;
    // senão o primeiro controle que não seja o botão de fechar.
    if (panel && !panel.contains(document.activeElement)) {
      const target =
        panel.querySelector<HTMLElement>('[data-autofocus]') ??
        panel.querySelector<HTMLElement>(FIELD) ??
        Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE)).find(
          (element) => !element.closest('.dialog__header'),
        ) ??
        // Sem campos: foca o primeiro controle fora da dica do título, para a
        // explicação não abrir sozinha ao aparecer o diálogo.
        Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE)).find(
          (element) => !element.closest('.info-tip'),
        ) ??
        panel.querySelector<HTMLElement>(FOCUSABLE);
      target?.focus();
    }

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        onCloseRef.current();
      }
      if (event.key !== 'Tab' || !panel) return;
      const focusables = Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
        (element) => element.offsetParent !== null,
      );
      if (focusables.length === 0) return;
      const firstElement = focusables[0];
      const lastElement = focusables[focusables.length - 1];
      if (!firstElement || !lastElement) return;
      if (event.shiftKey && document.activeElement === firstElement) {
        event.preventDefault();
        lastElement.focus();
      } else if (!event.shiftKey && document.activeElement === lastElement) {
        event.preventDefault();
        firstElement.focus();
      }
    };

    // Captura antes de qualquer campo: Esc fecha mesmo com o foco em um input.
    document.addEventListener('keydown', onKeyDown, true);
    return () => {
      document.removeEventListener('keydown', onKeyDown, true);
      // Devolve o foco a quem abriu o diálogo.
      if (previouslyFocused && previouslyFocused.isConnected) previouslyFocused.focus();
    };
  }, [open]);

  /**
   * Envio implícito, como em um formulário: Enter em um campo de uma linha (ou
   * Ctrl/Cmd+Enter em qualquer campo) aciona o botão principal do rodapé.
   * Respeita quem já tratou o Enter (preventDefault) e formulários nativos.
   */
  const handlePanelKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (!submitOnEnter || event.key !== 'Enter' || event.defaultPrevented) return;
    if (event.nativeEvent.isComposing || event.shiftKey || event.altKey) return;
    const target = event.target as HTMLElement;
    const withModifier = event.ctrlKey || event.metaKey;
    if (!withModifier) {
      if (!(target instanceof HTMLInputElement) || !TEXT_INPUT_TYPES.has(target.type)) return;
      if (target.form) return;
      if (target.getAttribute('aria-expanded') === 'true') return;
    }
    const primary = panelRef.current?.querySelector<HTMLButtonElement>(
      '.dialog__footer .btn--primary:not([disabled])',
    );
    if (!primary) return;
    event.preventDefault();
    primary.click();
  };

  if (!open) return null;

  return createPortal(
    <div
      className="dialog-overlay"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={panelRef}
        className={['dialog', `dialog--${size}`, className ?? ''].filter(Boolean).join(' ')}
        role="dialog"
        aria-modal="true"
        onKeyDown={handlePanelKeyDown}
        aria-labelledby={titleId}
      >
        <header className="dialog__header">
          <div className="dialog__heading">
            <h2 className="dialog__title" id={titleId}>
              {title}
            </h2>
            {info ? <InfoTip label={t('Sobre {title}', { title })}>{info}</InfoTip> : null}
          </div>
          <IconButton label={t('Fechar')} size="sm" onClick={onClose}>
            <X size={18} />
          </IconButton>
        </header>
        {subheader ? <div className="dialog__subheader">{subheader}</div> : null}
        <div className="dialog__body">{children}</div>
        {footer ? <footer className="dialog__footer">{footer}</footer> : null}
      </div>
    </div>,
    document.body,
  );
}
