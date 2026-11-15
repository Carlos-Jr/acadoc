import type { ReactNode } from 'react';

export interface SidebarSectionProps {
  title: string;
  icon: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
  onDragOver?: (event: React.DragEvent<HTMLElement>) => void;
  onDragLeave?: (event: React.DragEvent<HTMLElement>) => void;
  onDrop?: (event: React.DragEvent<HTMLElement>) => void;
}

export function SidebarSection({
  title,
  icon,
  action,
  children,
  className,
  onDragOver,
  onDragLeave,
  onDrop,
}: SidebarSectionProps) {
  return (
    <section
      className={['sidebar-section', className ?? ''].filter(Boolean).join(' ')}
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
      aria-label={title}
    >
      <header className="sidebar-section__header">
        <h2 className="sidebar-section__title">
          <span className="sidebar-section__icon" aria-hidden="true">
            {icon}
          </span>
          {title}
        </h2>
        {action ? <div className="sidebar-section__actions">{action}</div> : null}
      </header>
      <div className="sidebar-section__content">{children}</div>
    </section>
  );
}
