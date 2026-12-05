import { useEffect, useMemo, useRef, useState } from 'react';
import { BookOpen, Images, LayoutList, Search, Sigma, Table2 } from 'lucide-react';
import type { DocumentTerms } from '@editmytex/shared';
import {
  formattedReference,
  kindLabel,
  referenceTargets,
  type CrossRefFormat,
  type NumberedItem,
  type Numbering,
} from '../numbering';
import { imagePreviewUrl } from '../../api/client';
import { Katex } from '../katex';
import { useProjectData } from '../projectStore';
import { normalizeTerm } from './slashCommands';
import { useActiveOptionIntoView } from './useActiveOptionIntoView';
import { t } from '@editmytex/shared';

export interface CrossRefChoice {
  target: string;
  format: CrossRefFormat;
}

export interface CrossRefListProps {
  numbering: Numbering;
  terms: DocumentTerms;
  initialTarget?: string | null;
  initialFormat?: CrossRefFormat;
  onSelect: (choice: CrossRefChoice) => void;
  onDelete?: () => void;
  onClose?: () => void;
  /** Chip existente: o alvo atual fica marcado. */
  editing?: boolean;
}

function kindIcon(kind: NumberedItem['kind']) {
  if (kind === 'figure') return <Images size={16} aria-hidden="true" />;
  if (kind === 'table') return <Table2 size={16} aria-hidden="true" />;
  if (kind === 'chart') return <LayoutList size={16} aria-hidden="true" />;
  if (kind === 'equation') return <Sigma size={16} aria-hidden="true" />;
  return <BookOpen size={16} aria-hidden="true" />;
}

interface Option {
  item: NumberedItem;
  group: string;
}

/** Opções na ordem do menu: seções (hierárquicas), figuras, tabelas, equações. */
export function crossRefOptions(numbering: Numbering, terms: DocumentTerms): Option[] {
  const options: Option[] = [];
  for (const section of numbering.sections) {
    if (!section.label) continue;
    options.push({ item: section, group: kindLabel(section.kind, terms) });
  }
  for (const item of referenceTargets(numbering)) {
    options.push({ item, group: kindLabel(item.kind, terms) });
  }
  return options;
}

function matchesOption(option: Option, term: string, terms: DocumentTerms): boolean {
  if (!term) return true;
  const haystack = normalizeTerm(
    [
      option.item.label,
      option.item.numberText ?? String(option.item.number),
      option.item.title ?? '',
      option.item.caption ?? '',
      option.item.latex ?? '',
      kindLabel(option.item.kind, terms),
    ].join(' '),
  );
  return haystack.includes(term);
}

/**
 * Contexto do alvo, para saber QUAL figura/tabela/equação é sem precisar
 * decorar números: miniatura da figura, legenda, fórmula e o rótulo.
 */
function OptionDetail({ item }: { item: NumberedItem }) {
  const isSection = item.kind === 'section' || item.kind === 'appendix' || item.kind === 'annex';
  if (isSection) return null;
  return (
    <span className="selector__item-detail">
      {item.kind === 'equation' && item.latex ? (
        <Katex latex={item.latex} className="selector__item-formula" />
      ) : item.caption ? (
        <span className="selector__item-caption">{item.caption}</span>
      ) : (
        <span className="selector__item-caption selector__item-caption--empty">{t('Sem legenda')}</span>
      )}
      <span className="selector__item-label">{item.label}</span>
    </span>
  );
}

/**
 * Seletor de referência cruzada.
 *
 * Lista seções com número e título (em ordem hierárquica) e também figuras,
 * tabelas e equações. O formato escolhido só tem efeito em seções: "número" ou
 * "número e título", sempre atualizado quando o título muda.
 */
export function CrossRefList({
  numbering,
  terms,
  initialTarget = null,
  initialFormat = 'number',
  onSelect,
  onDelete,
  onClose,
  editing = false,
}: CrossRefListProps) {
  const [query, setQuery] = useState('');
  const [format, setFormat] = useState<CrossRefFormat>(initialFormat);
  const [selected, setSelected] = useState(0);
  const listRef = useRef<HTMLDivElement | null>(null);
  useActiveOptionIntoView(listRef, selected);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const projectId = useProjectData((state) => state.projectId);

  useEffect(() => {
    setFormat(initialFormat);
    setQuery('');
  }, [initialFormat, initialTarget]);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const options = useMemo(() => crossRefOptions(numbering, terms), [numbering, terms]);
  const term = normalizeTerm(query.trim());
  const filtered = useMemo(
    () => options.filter((option) => matchesOption(option, term, terms)),
    [options, term, terms],
  );

  useEffect(() => {
    if (selected > filtered.length - 1) setSelected(0);
  }, [filtered.length, selected]);

  const choose = (index: number) => {
    const option = filtered[index];
    if (!option) return;
    onSelect({ target: option.item.label, format });
  };

  const preview = filtered[selected];

  return (
    <div className="selector selector--crossref">
      <div className="selector__header">
        <span>{editing ? t('Editar referência') : t('Referência cruzada')}</span>
        <div className="segmented segmented--sm" role="radiogroup" aria-label={t('Formato da referência')}>
          <button
            type="button"
            role="radio"
            aria-checked={format === 'number'}
            className={format === 'number' ? 'segmented__item--active' : undefined}
            onClick={() => setFormat('number')}
          >
            {t('Número')}
          </button>
          <button
            type="button"
            role="radio"
            aria-checked={format === 'number-title'}
            className={format === 'number-title' ? 'segmented__item--active' : undefined}
            onClick={() => setFormat('number-title')}
          >
            {t('Número e título')}
          </button>
        </div>
      </div>

      <label className="selector__search">
        <Search size={16} aria-hidden="true" />
        <input
          ref={inputRef}
          type="search"
          aria-label={t('Buscar seção, figura, tabela ou equação')}
          placeholder={t('Buscar seção, figura, tabela ou equação')}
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
          {options.length === 0
            ? t('Nenhum elemento com rótulo no projeto ainda.')
            : t('Nenhum elemento encontrado para “{query}”.', { query })}
        </p>
      ) : (
        <div className="selector__list" ref={listRef} role="listbox" aria-label={t('Alvos da referência')}>
          {filtered.map((option, index) => {
            const current = option.item.label === initialTarget;
            return (
              <button
                key={`${option.item.kind}:${option.item.label}`}
                type="button"
                role="option"
                aria-selected={index === selected}
                className={[
                  'selector__item',
                  index === selected ? 'selector__item--active' : '',
                  current ? 'selector__item--current' : '',
                ]
                  .filter(Boolean)
                  .join(' ')}
                style={
                  option.item.level && option.item.level > 1
                    ? { paddingLeft: `${10 + (option.item.level - 1) * 16}px` }
                    : undefined
                }
                onMouseEnter={() => setSelected(index)}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => choose(index)}
              >
                {option.item.kind === 'figure' && option.item.imageId && projectId ? (
                  <span className="selector__thumb" aria-hidden="true">
                    <img src={imagePreviewUrl(projectId, option.item.imageId)} alt="" loading="lazy" />
                  </span>
                ) : (
                  <span className="selector__item-icon" aria-hidden="true">
                    {kindIcon(option.item.kind)}
                  </span>
                )}
                <span className="selector__item-text">
                  <span className="selector__item-main">
                    {option.item.kind === 'figure' || option.item.kind === 'table' || option.item.kind === 'chart'
                      ? formattedReference(option.item, 'number', terms)
                      : formattedReference(option.item, format, terms)}
                  </span>
                  <OptionDetail item={option.item} />
                </span>
                <span className="selector__item-meta">{option.group}</span>
              </button>
            );
          })}
        </div>
      )}

      <div className="selector__preview" aria-live="polite">
        <span className="selector__preview-label">{t('Pré-visualização')}</span>
        {preview ? (
          <span className="cross-ref">
            {formattedReference(preview.item, format, terms)}
          </span>
        ) : (
          <span className="selector__preview-empty">{t('Nenhuma referência selecionada')}</span>
        )}
      </div>

      <div className="selector__hint">
        <kbd>↑</kbd> <kbd>↓</kbd> {t('navegar')} <span aria-hidden="true">·</span>
        <kbd>Enter</kbd> {t('inserir')}
        {onDelete ? (
          <>
            <span aria-hidden="true">·</span>
            <button type="button" className="selector__link-danger" onClick={onDelete}>
              {t('Remover referência')}
            </button>
          </>
        ) : null}
      </div>
    </div>
  );
}
