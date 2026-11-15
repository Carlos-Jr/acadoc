import type { ReactNode } from 'react';
import { AlertCircle, Check, Download, Loader2, Menu as MenuIcon, Settings } from 'lucide-react';
import { Button, IconButton } from '../ui';
import { Logo } from './Logo';
import { UserMenu } from './UserMenu';

export type SaveState = 'saved' | 'saving' | 'error';

export interface AppHeaderProps {
  saveState?: SaveState;
  onRetrySave?: () => void;
  onOpenSettings?: () => void;
  onGeneratePdf?: () => void;
  generatingPdf?: boolean;
  breadcrumb?: ReactNode;
  /** Exibe o botão de menu que abre a gaveta da barra lateral. */
  onToggleSidebar?: () => void;
  sidebarOpen?: boolean;
}

function SaveIndicator({ state, onRetry }: { state: SaveState; onRetry?: () => void }) {
  if (state === 'saving') {
    return (
      <span
        className="save-indicator save-indicator--saving"
        role="status"
        aria-label="Salvando"
        title="Salvando…"
      >
        <Loader2 size={16} className="spin" aria-hidden="true" />
        <span className="save-indicator__text">Salvando…</span>
      </span>
    );
  }
  if (state === 'error') {
    return (
      <button
        type="button"
        className="save-indicator save-indicator--error"
        role="status"
        aria-label="Erro ao salvar"
        onClick={onRetry}
        title="Tentar salvar novamente"
      >
        <AlertCircle size={16} aria-hidden="true" />
        <span className="save-indicator__text">Erro ao salvar</span>
      </button>
    );
  }
  return (
    <span className="save-indicator" role="status" aria-label="Salvo" title="Salvo">
      <Check size={17} aria-hidden="true" />
      <span className="save-indicator__text">Salvo</span>
    </span>
  );
}

export function AppHeader({
  saveState,
  onRetrySave,
  onOpenSettings,
  onGeneratePdf,
  generatingPdf = false,
  breadcrumb,
  onToggleSidebar,
  sidebarOpen = false,
}: AppHeaderProps) {
  return (
    <header className="app-header">
      <div className="app-header__left">
        {onToggleSidebar ? (
          <IconButton
            label={sidebarOpen ? 'Fechar menu' : 'Abrir menu'}
            className="app-header__menu"
            aria-expanded={sidebarOpen}
            onClick={onToggleSidebar}
          >
            <MenuIcon size={20} />
          </IconButton>
        ) : null}
        <Logo />
        {breadcrumb ? <div className="app-header__breadcrumb">{breadcrumb}</div> : null}
      </div>
      <div className="app-header__actions">
        {saveState ? (
          <>
            <SaveIndicator state={saveState} onRetry={onRetrySave} />
            <span className="app-header__divider" aria-hidden="true" />
          </>
        ) : null}
        {onOpenSettings ? (
          <Button
            variant="outline"
            className="app-header__action"
            aria-label="Configurações do documento"
            title="Configurações do documento"
            iconLeft={<Settings size={17} aria-hidden="true" />}
            onClick={onOpenSettings}
          >
            Configurações do documento
          </Button>
        ) : null}
        {onGeneratePdf ? (
          <Button
            variant="primary"
            className="app-header__action"
            aria-label="Gerar PDF"
            title="Gerar PDF"
            iconLeft={<Download size={18} aria-hidden="true" />}
            onClick={onGeneratePdf}
            loading={generatingPdf}
          >
            Gerar PDF
          </Button>
        ) : null}
        <UserMenu />
      </div>
    </header>
  );
}
