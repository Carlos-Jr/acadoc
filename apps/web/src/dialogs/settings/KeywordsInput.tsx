import { useId, useState } from 'react';
import { X } from 'lucide-react';
import {
  keywordsCounterText,
  rangeState,
  type AbstractLimits,
} from './validation';
import { t } from '@editmytex/shared';

export interface KeywordsInputProps {
  label: string;
  value: string[];
  limits: AbstractLimits;
  error?: string;
  onChange: (value: string[]) => void;
}

/**
 * Palavras-chave como chips: Enter (ou vírgula) adiciona, o botão de cada chip
 * remove e Backspace no campo vazio apaga o último. A faixa recomendada
 * (normalmente 3 a 5) aparece colorida abaixo.
 */
export function KeywordsInput({ label, value, limits, error, onChange }: KeywordsInputProps) {
  const labelId = useId();
  const [draft, setDraft] = useState('');

  const add = (raw: string) => {
    const parts = raw
      .split(',')
      .map((part) => part.trim())
      .filter(Boolean);
    if (parts.length === 0) return;
    const next = [...value];
    for (const part of parts) {
      if (!next.some((keyword) => keyword.toLowerCase() === part.toLowerCase())) next.push(part);
    }
    onChange(next);
    setDraft('');
  };

  const remove = (index: number) => {
    onChange(value.filter((_, position) => position !== index));
  };

  const state =
    value.length === 0 ? 'empty' : rangeState(value.length, limits.keywordsMin, limits.keywordsMax);

  return (
    <div className="field keywords">
      <span className="field__label" id={labelId}>
        {label}
      </span>
      <div className="keywords__box">
        {value.length > 0 ? (
          <ul className="keywords__list" aria-label={`${label} adicionadas`}>
            {value.map((keyword, index) => (
              <li className="keyword-chip" key={`${keyword}-${index}`}>
                <span>{keyword}</span>
                <button
                  type="button"
                  className="keyword-chip__remove"
                  aria-label={t('Remover palavra-chave {keyword}', { keyword })}
                  onClick={() => remove(index)}
                >
                  <X size={12} aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        ) : null}
        <input
          className="keywords__input"
          aria-labelledby={labelId}
          placeholder={t('Digite e pressione Enter')}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' || event.key === ',') {
              event.preventDefault();
              add(draft);
              return;
            }
            if (event.key === 'Backspace' && draft === '' && value.length > 0) {
              event.preventDefault();
              remove(value.length - 1);
            }
          }}
          onBlur={() => add(draft)}
        />
      </div>
      <p className={`keywords__counter keywords__counter--${state}`} aria-live="polite">
        {keywordsCounterText(value.length, limits)}
      </p>
      {error ? (
        <p className="field__error" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
