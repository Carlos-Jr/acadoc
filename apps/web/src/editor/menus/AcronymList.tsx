import { useEffect, useMemo, useRef, useState } from 'react';
import type { Acronym } from '@editmytex/shared';
import { Hash, Search } from 'lucide-react';
import { normalizeTerm } from './slashCommands';
import { useActiveOptionIntoView } from './useActiveOptionIntoView';
import { t } from '@editmytex/shared';

export interface AcronymListProps {
  acronyms: Acronym[];
  onSelect: (acronym: Acronym) => void;
  onClose?: () => void;
}

/** Seletor de siglas do projeto (comando "/sigla" e eventos dos painéis). */
export function AcronymList({ acronyms, onSelect, onClose }: AcronymListProps) {
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState(0);
  const listRef = useRef<HTMLDivElement | null>(null);
  useActiveOptionIntoView(listRef, selected);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const filtered = useMemo(() => {
    const term = normalizeTerm(query.trim());
    if (!term) return acronyms;
    return acronyms.filter((acronym) =>
      normalizeTerm(`${acronym.key} ${acronym.long}`).includes(term),
    );
  }, [acronyms, query]);

  useEffect(() => {
    if (selected > filtered.length - 1) setSelected(0);
  }, [filtered.length, selected]);

  const choose = (index: number) => {
    const acronym = filtered[index];
    if (acronym) onSelect(acronym);
  };

  return (
    <div className="selector">
      <div className="selector__header">
        <span>{t('Sigla')}</span>
      </div>

      <label className="selector__search">
        <Search size={16} aria-hidden="true" />
        <input
          ref={inputRef}
          type="search"
          aria-label={t('Buscar sigla')}
          placeholder={t('Buscar sigla ou forma por extenso')}
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setSelected(0);
          }}
          onKeyDown={(event) => {
            if (event.key === 'ArrowDown') {
              event.preventDefault();
              setSelected((current) =>
                filtered.length === 0 ? 0 : (current + 1) % filtered.length,
              );
            } else if (event.key === 'ArrowUp') {
              event.preventDefault();
              setSelected((current) =>
                filtered.length === 0 ? 0 : (current - 1 + filtered.length) % filtered.length,
              );
            } else if (event.key === 'Enter') {
              event.preventDefault();
              choose(selected);
            } else if (event.key === 'Escape') {
              onClose?.();
            }
          }}
        />
      </label>

      {filtered.length === 0 ? (
        <p className="selector__empty">
          {acronyms.length === 0
            ? t('Nenhuma sigla cadastrada. Adicione em Configurações › Arquivos.')
            : t('Nenhuma sigla encontrada para “{query}”.', { query })}
        </p>
      ) : (
        <div className="selector__list" ref={listRef} role="listbox" aria-label={t('Siglas do projeto')}>
          {filtered.map((acronym, index) => (
            <button
              key={acronym.id}
              type="button"
              role="option"
              aria-selected={index === selected}
              className={[
                'selector__item',
                index === selected ? 'selector__item--active' : '',
              ]
                .filter(Boolean)
                .join(' ')}
              onMouseEnter={() => setSelected(index)}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => choose(index)}
            >
              <span className="selector__item-icon" aria-hidden="true">
                <Hash size={16} />
              </span>
              <span className="selector__item-main">
                <span className="acronym-chip acronym-chip--preview">{acronym.key}</span>
                <span className="selector__item-long">{acronym.long}</span>
              </span>
            </button>
          ))}
        </div>
      )}

      <div className="selector__hint">
        <kbd>Enter</kbd> {t('inserir')} <span aria-hidden="true">·</span> <kbd>{t('Esc')}</kbd> {t('fechar')}
      </div>
    </div>
  );
}
