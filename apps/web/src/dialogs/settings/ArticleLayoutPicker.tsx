import type { ArticleLayout } from '@acadoc/shared';

interface LayoutOption {
  id: ArticleLayout;
  label: string;
  description: string;
}

export const ARTICLE_LAYOUTS: LayoutOption[] = [
  {
    id: 'abnt',
    label: 'ABNT',
    description: 'Uma coluna, margens generosas. Padrão para trabalhos brasileiros.',
  },
  {
    id: 'sbc',
    label: 'SBC',
    description: 'Uma coluna no formato da Sociedade Brasileira de Computação.',
  },
  {
    id: 'ieee',
    label: 'IEEE',
    description: 'Duas colunas, citações numéricas. Para artigos internacionais.',
  },
];

function LayoutThumbnail({ layout }: { layout: ArticleLayout }) {
  if (layout === 'ieee') {
    return (
      <span className="layout-thumb layout-thumb--ieee" aria-hidden="true">
        <span className="layout-thumb__title" />
        <span className="layout-thumb__byline" />
        <span className="layout-thumb__columns">
          <span className="layout-thumb__column">
            <span className="layout-thumb__line" />
            <span className="layout-thumb__line" />
            <span className="layout-thumb__line layout-thumb__line--short" />
            <span className="layout-thumb__line" />
          </span>
          <span className="layout-thumb__column">
            <span className="layout-thumb__line" />
            <span className="layout-thumb__line" />
            <span className="layout-thumb__line" />
            <span className="layout-thumb__line layout-thumb__line--short" />
          </span>
        </span>
      </span>
    );
  }

  const sbc = layout === 'sbc';
  return (
    <span
      className={`layout-thumb ${sbc ? 'layout-thumb--sbc' : 'layout-thumb--abnt'}`}
      aria-hidden="true"
    >
      <span className={sbc ? 'layout-thumb__band' : 'layout-thumb__title'} />
      <span className="layout-thumb__byline" />
      <span className="layout-thumb__line" />
      <span className="layout-thumb__line" />
      <span className="layout-thumb__line layout-thumb__line--short" />
      <span className="layout-thumb__line" />
      <span className="layout-thumb__line" />
    </span>
  );
}

export interface ArticleLayoutPickerProps {
  value: ArticleLayout;
  onChange: (layout: ArticleLayout) => void;
}

/** Escolha do layout do artigo, com miniatura ilustrativa de cada opção. */
export function ArticleLayoutPicker({ value, onChange }: ArticleLayoutPickerProps) {
  return (
    <fieldset className="layout-fieldset">
      <legend className="field__label">Layout do artigo</legend>
      <div className="layout-grid" role="radiogroup" aria-label="Layout do artigo">
        {ARTICLE_LAYOUTS.map((option) => {
          const selected = option.id === value;
          return (
            <button
              key={option.id}
              type="button"
              role="radio"
              aria-checked={selected}
              className={['layout-card', selected ? 'layout-card--selected' : '']
                .filter(Boolean)
                .join(' ')}
              onClick={() => onChange(option.id)}
            >
              <LayoutThumbnail layout={option.id} />
              <span className="layout-card__title">{option.label}</span>
              <span className="layout-card__description">{option.description}</span>
              {selected ? <span className="layout-card__check">Selecionado</span> : null}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}
