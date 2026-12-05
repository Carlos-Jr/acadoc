import { TextArea } from '../../ui';
import {
  abstractCounterText,
  countWords,
  rangeState,
  type AbstractLimits,
} from './validation';
import { t } from '@editmytex/shared';

export interface AbstractFieldProps {
  label: string;
  value: string;
  hint: string;
  limits: AbstractLimits;
  error?: string;
  onChange: (value: string) => void;
}

/** Resumo/abstract com contador de palavras e faixa recomendada colorida. */
export function AbstractField({
  label,
  value,
  hint,
  limits,
  error,
  onChange,
}: AbstractFieldProps) {
  const words = countWords(value);
  const state = words === 0 ? 'empty' : rangeState(words, limits.min, limits.max);

  return (
    <div className="abstract-field">
      <TextArea
        label={label}
        rows={5}
        hint={hint}
        error={error}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
      <p className={`abstract-counter abstract-counter--${state}`} aria-live="polite">
        <span className="abstract-counter__value">{abstractCounterText(words, limits)}</span>
        {state === 'below' ? <span> {t('· abaixo do recomendado')}</span> : null}
        {state === 'within' ? <span> {t('· dentro do recomendado')}</span> : null}
        {state === 'above' ? <span> {t('· acima do recomendado')}</span> : null}
      </p>
    </div>
  );
}
