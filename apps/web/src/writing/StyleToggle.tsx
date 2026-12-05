import { SpellCheck } from 'lucide-react';
import './writing.css';
import { useStyleReview } from './styleReviewStore';
import { t } from '@editmytex/shared';

export interface StyleToggleProps {
  className?: string;
  /** Mostra o rótulo textual ao lado do ícone (padrão: verdadeiro). */
  showLabel?: boolean;
}

/**
 * Botão de ligar/desligar a revisão de estilo. Pode ser montado na barra de
 * ferramentas (W2) ou no cabeçalho/painel lateral (W1).
 */
export function StyleToggle({ className, showLabel = true }: StyleToggleProps) {
  const { enabled, toggle } = useStyleReview();

  return (
    <button
      type="button"
      className={[
        'style-toggle',
        enabled ? 'style-toggle--active' : '',
        className ?? '',
      ]
        .filter(Boolean)
        .join(' ')}
      aria-pressed={enabled}
      aria-label={t('Revisão de estilo')}
      title={
        enabled
          ? t('Desativar a revisão de estilo')
          : t('Ativar a revisão de estilo (sublinha frases longas, repetições e vícios)')
      }
      onClick={toggle}
    >
      <SpellCheck size={16} aria-hidden="true" />
      {showLabel ? <span>{t('Estilo')}</span> : null}
    </button>
  );
}
