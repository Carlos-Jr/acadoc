import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { BibEntry, CitationStyle } from '@acadoc/shared';
import { Search } from 'lucide-react';
import { citationDisplay, entrySummary, type CitationMode } from '../../lib/citation';
import { normalizeTerm } from './slashCommands';
import { useActiveOptionIntoView } from './useActiveOptionIntoView';

export interface CitationChoice {
  keys: string[];
  mode: CitationMode;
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
 * Enter insere a citação entre parênteses e Shift+Enter a citação narrativa
 * (no texto), como pede a escrita acadêmica.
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
      onSelect({ keys: [entry.key], mode });
    };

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
          <span>Citação bibliográfica</span>
          {query ? <span className="selector__query">“{query}”</span> : null}
        </div>

        {searchable ? (
          <label className="selector__search">
            <Search size={16} aria-hidden="true" />
            <input
              ref={inputRef}
              type="search"
              aria-label="Buscar referência"
              placeholder="Buscar por autor, título ou ano"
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
            Nenhuma referência cadastrada. Adicione na seção Bibliografia.
          </p>
        ) : filtered.length === 0 ? (
          <p className="selector__empty">
            {emptyMessage ?? `Nenhuma referência encontrada para “${query}”.`}
          </p>
        ) : (
          <div className="selector__list" ref={listRef} role="listbox" aria-label="Referências">
            {filtered.map((entry, index) => (
              <button
                key={entry.id}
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
                onClick={() => choose(index, 'parenthetical')}
                title={entrySummary(entry)}
              >
                <span className="selector__item-main">{entrySummary(entry)}</span>
                <span className="selector__item-meta">
                  {entry.fields.year ?? ''}
                  {entry.fields.year ? ' · ' : ''}
                  {entry.key}
                </span>
              </button>
            ))}
          </div>
        )}

        <div className="selector__preview" aria-live="polite">
          <span className="selector__preview-label">Pré-visualização</span>
          {filtered[selected] ? (
            <>
              <span className="selector__preview-chip">
                {citationDisplay(
                  [filtered[selected]!.key],
                  entries,
                  'parenthetical',
                  null,
                  citationStyle,
                  citationNumbers,
                ).text}
              </span>
              <span className="selector__preview-chip selector__preview-chip--narrative">
                {citationDisplay(
                  [filtered[selected]!.key],
                  entries,
                  'narrative',
                  null,
                  citationStyle,
                  citationNumbers,
                ).text}
              </span>
            </>
          ) : (
            <span className="selector__preview-empty">Nenhuma referência selecionada</span>
          )}
        </div>

        <div className="selector__hint">
          <kbd>Enter</kbd> entre parênteses
          <span aria-hidden="true">·</span>
          <kbd>Shift</kbd>+<kbd>Enter</kbd> no texto
          {searchable ? (
            <>
              <span aria-hidden="true">·</span>
              <kbd>Esc</kbd> fechar
            </>
          ) : null}
        </div>
      </div>
    );
  },
);
