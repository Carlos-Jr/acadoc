import { useEffect, useState } from 'react';
import { Sigma } from 'lucide-react';
import { MathField } from '../MathField';
import { Katex, renderLatex } from '../katex';
import { t } from '@editmytex/shared';

export interface InlineEquationPickerProps {
  onInsert: (latex: string) => void;
  onClose?: () => void;
}

/** Equação curta dentro do parágrafo: seletor flutuante junto ao cursor. */
export function InlineEquationPicker({ onInsert, onClose }: InlineEquationPickerProps) {
  const [latex, setLatex] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setError(null);
  }, [latex]);

  const submit = () => {
    const value = latex.trim();
    if (!value) {
      setError(t('Digite a equação.'));
      return;
    }
    const rendered = renderLatex(value);
    if (rendered.error) {
      setError(t('Não foi possível interpretar a equação.'));
      return;
    }
    onInsert(value);
  };

  return (
    <div className="selector selector--equation">
      <div className="selector__header">
        <span>
          <Sigma size={15} aria-hidden="true" /> {t('Equação em linha')}
        </span>
      </div>

      <MathField
        value={latex}
        onChange={setLatex}
        ariaLabel={t('Equação em linha')}
        placeholder={t('x^2 + y^2 = z^2')}
      />

      <div className="selector__preview" aria-live="polite">
        <span className="selector__preview-label">{t('Pré-visualização')}</span>
        {latex.trim() ? (
          <Katex latex={latex} />
        ) : (
          <span className="selector__preview-empty">{t('Digite a equação')}</span>
        )}
      </div>

      {error ? (
        <p className="field__error" role="alert">
          {error}
        </p>
      ) : null}

      <div className="selector__footer">
        <button type="button" className="btn btn--ghost btn--sm" onClick={onClose}>
          {t('Cancelar')}
        </button>
        <button type="button" className="btn btn--primary btn--sm" onClick={submit}>
          {t('Inserir equação')}
        </button>
      </div>
    </div>
  );
}
