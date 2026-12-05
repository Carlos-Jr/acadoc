import type { ReactNode } from 'react';
import { InfoTip } from '../ui';
import { t } from '@editmytex/shared';

export interface SidebarSectionProps {
  title: string;
  icon: ReactNode;
  /** Explicação curta, mostrada em uma dica ao lado do título. */
  info?: string;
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
  info,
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
        <div className="sidebar-section__heading">
          <h2 className="sidebar-section__title">
            <span className="sidebar-section__icon" aria-hidden="true">
              {icon}
            </span>
            {title}
          </h2>
          {info ? <InfoTip label={t('Sobre {title}', { title })}>{info}</InfoTip> : null}
        </div>
        {action ? <div className="sidebar-section__actions">{action}</div> : null}
      </header>
      <div className="sidebar-section__content">{children}</div>
    </section>
  );
}
