import type { SettingsTabId } from './validation';
import { t } from '@editmytex/shared';

export interface SettingsTabItem {
  id: SettingsTabId;
  label: string;
}

export interface SettingsTabsProps {
  items: SettingsTabItem[];
  active: string;
  /** Pendências por aba; a bolinha com o número aparece só quando > 0. */
  pending: Partial<Record<SettingsTabId, number>>;
  onChange: (id: SettingsTabId) => void;
}

/**
 * Abas das configurações com indicador de completude.
 *
 * O contador fica em um elemento `aria-hidden` para não alterar o nome
 * acessível da aba; a descrição com a mesma informação vai no `title`.
 */
export function SettingsTabs({ items, active, pending, onChange }: SettingsTabsProps) {
  return (
    <div className="tabs" role="tablist" aria-label={t('Configurações')}>
      {items.map((item) => {
        const selected = item.id === active;
        const count = pending[item.id] ?? 0;
        return (
          <button
            key={item.id}
            type="button"
            role="tab"
            id={`settings-${item.id}`}
            aria-selected={selected}
            aria-controls={`settings-panel-${item.id}`}
            tabIndex={selected ? 0 : -1}
            className={['tabs__tab', selected ? 'tabs__tab--active' : ''].filter(Boolean).join(' ')}
            title={count > 0 ? `${item.label}: ${count} ${count === 1 ? 'pendente' : 'pendentes'}` : undefined}
            onClick={() => onChange(item.id)}
          >
            {item.label}
            {count > 0 ? (
              <span className="tabs__badge" aria-hidden="true">
                {count}
              </span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}
