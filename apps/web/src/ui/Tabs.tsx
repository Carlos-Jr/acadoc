import { t } from '@editmytex/shared';
export interface TabItem {
  id: string;
  label: string;
  /** Contagem discreta à direita do rótulo; fica fora do nome acessível. */
  count?: number;
}

export interface TabsProps {
  items: TabItem[];
  active: string;
  onChange: (id: string) => void;
  label?: string;
  idPrefix?: string;
}

export function Tabs({ items, active, onChange, label = t('Seções'), idPrefix = 'tab' }: TabsProps) {
  return (
    <div className="tabs" role="tablist" aria-label={label}>
      {items.map((item) => {
        const selected = item.id === active;
        return (
          <button
            key={item.id}
            type="button"
            role="tab"
            id={`${idPrefix}-${item.id}`}
            aria-selected={selected}
            aria-controls={`${idPrefix}-panel-${item.id}`}
            tabIndex={selected ? 0 : -1}
            title={item.count === undefined ? undefined : `${item.label}: ${item.count}`}
            className={['tabs__tab', selected ? 'tabs__tab--active' : ''].filter(Boolean).join(' ')}
            onClick={() => onChange(item.id)}
          >
            {item.label}
            {item.count === undefined ? null : (
              <span className="tabs__badge" aria-hidden="true">
                {item.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
