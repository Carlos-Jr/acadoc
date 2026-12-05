import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { BibEntry, CitationStyle } from '@editmytex/shared';
import { Search } from 'lucide-react';
import { citationDisplay, entrySummary, type CitationMode } from '../../lib/citation';
import { normalizeTerm } from './slashCommands';
import { useActiveOptionIntoView } from './useActiveOptionIntoView';
import { t } from '@editmytex/shared';

export interface CitationChoice {
  keys: string[];
  mode: CitationMode;
  /** Página ou localização (citação direta), ex.: "p. 10". */
  locator?: string | null;
}

export interface CitationListHandle {
  onKeyDown: (event: KeyboardEvent) => boolean;
}

export interface CitationListProps {
  entries: BibEntry[];
  citationStyle: CitationStyle;
  citationNumbers?: Map<string, number>;
  /** Busca inicial (texto digitado depois de "@"). */
  query?: string;
  /** Mostra um campo de busca com foco automático (seletores flutuantes). */
  searchable?: boolean;
  emptyMessage?: string;
  onSelect: (choice: CitationChoice) => void;
  onClose?: () => void;
}

/** Filtra referências por autor, título, ano ou chave. */
export function filterCitations(entries: BibEntry[], query: string): BibEntry[] {
  const term = normalizeTerm(query.trim());
  if (!term) return entries;
  return entries.filter((entry) => {
    const haystack = normalizeTerm(
      [
        entry.key,
        entry.fields.author ?? '',
        entry.fields.title ?? '',
        entry.fields.year ?? '',
        entry.fields.journal ?? '',
        entry.fields.booktitle ?? '',
      ].join(' '),
    );
    return haystack.includes(term);
  });
}

/**
 * Lista navegável de referências da bibliografia.
 *
 * Cada referência mostra as duas formas de citar, já no estilo do projeto:
 * entre parênteses — "(Silva, 2024)" — e no texto — "Silva (2024)", usada em
 * "Segundo Silva (2024)…". Enter insere entre parênteses e Shift+Enter no texto.
 * O campo "Página" acrescenta a localização da citação direta: "Silva (2024, p. 10)".
 */
export const CitationList = forwardRef<CitationListHandle, CitationListProps>(
  function CitationList(
    {
      entries,
      citationStyle,
      citationNumbers,
      query: initialQuery = '',
      searchable = false,
      emptyMessage,
      onSelect,
      onClose,
    },
    ref,
  ) {
    const [query, setQuery] = useState(initialQuery);
    const [selected, setSelected] = useState(0);
    const [locator, setLocator] = useState('');
    const inputRef = useRef<HTMLInputElement | null>(null);
    const listRef = useRef<HTMLDivElement | null>(null);
    useActiveOptionIntoView(listRef, selected);

    useEffect(() => {
      setQuery(initialQuery);
      setSelected(0);
    }, [initialQuery]);

    useEffect(() => {
      if (searchable) inputRef.current?.focus();
    }, [searchable]);

    const filtered = useMemo(() => filterCitations(entries, query), [entries, query]);

    useEffect(() => {
      if (selected > filtered.length - 1) setSelected(0);
    }, [filtered.length, selected]);

    const choose = (index: number, mode: CitationMode) => {
      const entry = filtered[index];
      if (!entry) return;
      onSelect({ keys: [entry.key], mode, locator: locator.trim() || null });
    };

    const formatted = (key: string, mode: CitationMode) =>
      citationDisplay([key], entries, mode, locator.trim() || null, citationStyle, citationNumbers).text;

    const move = (delta: number) => {
      if (filtered.length === 0) return;
      setSelected((current) => (current + delta + filtered.length) % filtered.length);
    };

    useImperativeHandle(ref, () => ({
      onKeyDown: (event: KeyboardEvent) => {
        if (event.key === 'ArrowDown') {
          move(1);
          return true;
        }
        if (event.key === 'ArrowUp') {
          move(-1);
          return true;
        }
        if (event.key === 'Enter' || event.key === 'Tab') {
          if (filtered.length === 0) return false;
          choose(selected, event.shiftKey ? 'narrative' : 'parenthetical');
          return true;
        }
        return false;
      },
    }));

    return (
      <div className="selector">
        <div className="selector__header">
          <span>{t('Citação bibliográfica')}</span>
          {query ? <span className="selector__query">“{query}”</span> : null}
        </div>

        {searchable ? (
          <label className="selector__search">
            <Search size={16} aria-hidden="true" />
            <input
              ref={inputRef}
              type="search"
              aria-label={t('Buscar referência')}
              placeholder={t('Buscar por autor, título ou ano')}
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setSelected(0);
              }}
              onKeyDown={(event) => {
                if (event.key === 'ArrowDown') {
                  event.preventDefault();
                  move(1);
                } else if (event.key === 'ArrowUp') {
                  event.preventDefault();
                  move(-1);
                } else if (event.key === 'Enter' && filtered.length > 0) {
                  event.preventDefault();
                  choose(selected, event.shiftKey ? 'narrative' : 'parenthetical');
                } else if (event.key === 'Escape') {
                  onClose?.();
                }
              }}
            />
          </label>
        ) : null}

        {entries.length === 0 ? (
          <p className="selector__empty">
            {t('Nenhuma referência cadastrada. Adicione na seção Bibliografia.')}
          </p>
        ) : filtered.length === 0 ? (
          <p className="selector__empty">
            {emptyMessage ?? t('Nenhuma referência encontrada para “{query}”.', { query })}
          </p>
        ) : (
          <div className="selector__list" ref={listRef} role="listbox" aria-label={t('Referências')}>
            {filtered.map((entry, index) => (
              <div
                key={entry.id}
                role="option"
                aria-selected={index === selected}
                className={[
                  'selector__item',
                  'selector__item--citation',
                  index === selected ? 'selector__item--active' : '',
                ]
                  .filter(Boolean)
                  .join(' ')}
                onMouseEnter={() => setSelected(index)}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => choose(index, 'parenthetical')}
                title={entrySummary(entry)}
              >
                <span className="selector__item-text">
                  <span className="selector__item-main">{entrySummary(entry)}</span>
                  <span className="selector__item-meta">
                    {entry.fields.year ?? ''}
                    {entry.fields.year ? ' · ' : ''}
                    {entry.key}
                  </span>
                </span>
                <span className="selector__citation-forms">
                  <button
                    type="button"
                    tabIndex={-1}
                    className="selector__citation-form"
                    aria-label={t('Citar entre parênteses: {0}', { 0: formatted(entry.key, 'parenthetical') })}
                    title={t('Entre parênteses (Enter)')}
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={(event) => {
                      event.stopPropagation();
                      choose(index, 'parenthetical');
                    }}
                  >
                    {formatted(entry.key, 'parenthetical')}
                  </button>
                  <button
                    type="button"
                    tabIndex={-1}
                    className="selector__citation-form selector__citation-form--narrative"
                    aria-label={t('Citar no texto: {0}', { 0: formatted(entry.key, 'narrative') })}
                    title={t('No texto, ex.: “Segundo Silva (2024)” (Shift+Enter)')}
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={(event) => {
                      event.stopPropagation();
                      choose(index, 'narrative');
                    }}
                  >
                    {formatted(entry.key, 'narrative')}
                  </button>
                </span>
              </div>
            ))}
          </div>
        )}

        <label className="selector__locator">
          <span>{t('Página (opcional)')}</span>
          <input
            type="text"
            aria-label={t('Página ou localização da citação')}
            placeholder={t('p. 10')}
            value={locator}
            onChange={(event) => setLocator(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'ArrowDown') {
                event.preventDefault();
                move(1);
              } else if (event.key === 'ArrowUp') {
                event.preventDefault();
                move(-1);
              } else if (event.key === 'Enter' && filtered.length > 0) {
                event.preventDefault();
                choose(selected, event.shiftKey ? 'narrative' : 'parenthetical');
              } else if (event.key === 'Escape') {
                onClose?.();
              }
            }}
          />
        </label>

        <div className="selector__preview" aria-live="polite">
          <span className="selector__preview-label">{t('Pré-visualização')}</span>
          {filtered[selected] ? (
            <>
              <span className="selector__preview-chip">
                {formatted(filtered[selected]!.key, 'parenthetical')}
              </span>
              <span className="selector__preview-chip selector__preview-chip--narrative">
                {formatted(filtered[selected]!.key, 'narrative')}
              </span>
            </>
          ) : (
            <span className="selector__preview-empty">{t('Nenhuma referência selecionada')}</span>
          )}
        </div>

        <div className="selector__hint">
          <kbd>Enter</kbd> {t('entre parênteses')}
          <span aria-hidden="true">·</span>
          <kbd>Shift</kbd>+<kbd>Enter</kbd> {t('no texto')}
          {searchable ? (
            <>
              <span aria-hidden="true">·</span>
              <kbd>{t('Esc')}</kbd> {t('fechar')}
            </>
          ) : null}
        </div>
      </div>
    );
  },
);
