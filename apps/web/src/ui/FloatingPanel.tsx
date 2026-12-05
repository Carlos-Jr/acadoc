import { useEffect, useId, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { IconButton } from './IconButton';
import { t } from '@editmytex/shared';

export interface FloatingPanelProps {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  footer?: ReactNode;
  className?: string;
}

/**
 * Painel flutuante à direita, como o painel "Equação" da referência visual.
 * Não escurece o documento: o usuário continua vendo o texto ao redor.
 */
export function FloatingPanel({
  open,
  onClose,
  title,
  children,
  footer,
  className,
}: FloatingPanelProps) {
  const titleId = useId();

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return createPortal(
    <aside
      className={['floating-panel', className ?? ''].filter(Boolean).join(' ')}
      role="dialog"
      aria-modal="false"
      aria-labelledby={titleId}
    >
      <header className="floating-panel__header">
        <h2 id={titleId}>{title}</h2>
        <IconButton label={t('Fechar')} size="sm" onClick={onClose}>
          <X size={18} />
        </IconButton>
      </header>
      <div className="floating-panel__body">{children}</div>
      {footer ? <footer className="floating-panel__footer">{footer}</footer> : null}
    </aside>,
    document.body,
  );
}
