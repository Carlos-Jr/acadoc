import type { ChangeEvent } from 'react';
import { ChevronDown, Search } from 'lucide-react';

export interface PanelSearchProps {
  /** Rótulo acessível e placeholder, ex.: "Buscar imagens". */
  label: string;
  value: string;
  onChange: (value: string) => void;
}

/** Campo de busca dos painéis da barra lateral. */
export function PanelSearch({ label, value, onChange }: PanelSearchProps) {
  return (
    <div className="panel-search">
      <Search size={15} aria-hidden="true" className="panel-search__icon" />
      <input
        type="search"
        className="panel-search__input"
        aria-label={label}
        placeholder={label}
        value={value}
        onChange={(event: ChangeEvent<HTMLInputElement>) => onChange(event.target.value)}
      />
    </div>
  );
}

export interface PanelOption<T extends string> {
  value: T;
  label: string;
}

export interface PanelSegmentedProps<T extends string> {
  label: string;
  options: Array<PanelOption<T>>;
  value: T;
  onChange: (value: T) => void;
}

/** Alternância entre modos/filtros (ex.: Todas / Citadas / Não citadas). */
export function PanelSegmented<T extends string>({
  label,
  options,
  value,
  onChange,
}: PanelSegmentedProps<T>) {
  return (
    <div className="panel-segmented" role="group" aria-label={label}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          className={['panel-segmented__item', option.value === value ? 'panel-segmented__item--active' : '']
            .filter(Boolean)
            .join(' ')}
          aria-pressed={option.value === value}
          onClick={() => onChange(option.value)}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

export interface PanelSelectProps<T extends string> {
  label: string;
  options: Array<PanelOption<T>>;
  value: T;
  onChange: (value: T) => void;
}

/** Seletor compacto de ordenação. */
export function PanelSelect<T extends string>({ label, options, value, onChange }: PanelSelectProps<T>) {
  return (
    <label className="panel-select">
      <span className="visually-hidden">{label}</span>
      <select
        className="panel-select__input"
        aria-label={label}
        value={value}
        onChange={(event) => onChange(event.target.value as T)}
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
      <ChevronDown className="panel-select__chevron" size={14} aria-hidden="true" />
    </label>
  );
}

export interface PanelGroupLabelProps {
  children: string;
  count?: number;
}

/** Rótulo de agrupamento dentro de um painel. */
export function PanelGroupLabel({ children, count }: PanelGroupLabelProps) {
  return (
    <p className="panel-group-label">
      <span>{children}</span>
      {typeof count === 'number' ? <span className="panel-group-label__count">{count}</span> : null}
    </p>
  );
}
