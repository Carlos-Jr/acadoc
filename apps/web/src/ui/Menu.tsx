import type { ReactNode } from 'react';

export interface MenuProps {
  children: ReactNode;
  label?: string;
  className?: string;
}

export function Menu({ children, label, className }: MenuProps) {
  return (
    <div
      className={['menu', className ?? ''].filter(Boolean).join(' ')}
      role="menu"
      aria-label={label}
    >
      {children}
    </div>
  );
}

export interface MenuItemProps {
  children: ReactNode;
  onSelect: () => void;
  icon?: ReactNode;
  danger?: boolean;
  disabled?: boolean;
  checked?: boolean;
}

export function MenuItem({
  children,
  onSelect,
  icon,
  danger = false,
  disabled = false,
  checked,
}: MenuItemProps) {
  return (
    <button
      type="button"
      role="menuitem"
      className={['menu__item', danger ? 'menu__item--danger' : ''].filter(Boolean).join(' ')}
      onClick={onSelect}
      disabled={disabled}
      aria-checked={checked}
    >
      {icon ? <span className="menu__icon">{icon}</span> : null}
      <span className="menu__label">{children}</span>
      {checked ? <span className="menu__check" aria-hidden="true">✓</span> : null}
    </button>
  );
}

export function MenuSeparator() {
  return <div className="menu__separator" role="separator" />;
}
