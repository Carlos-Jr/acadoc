import {
  Component,
  useEffect,
  useRef,
  useState,
  type ErrorInfo,
  type ReactNode,
} from 'react';
import { useParams } from 'react-router';
import type { ProjectRole } from '@acadoc/shared';
import {
  AlertCircle,
  Check,
  Clock,
  Download,
  Eye,
  FileArchive,
  FileText,
  Loader2,
  Menu as MenuIcon,
  MoreHorizontal,
  Pencil,
  Settings,
  Share2,
  ShieldCheck,
} from 'lucide-react';
import { errorMessage, exportUrl } from '../api/client';
import { useProject, useUpdateProject } from '../api/hooks';
import { useHistory } from '../history/context';
import { formatRelativeDate } from '../lib/format';
import { Button, IconButton, Menu, MenuItem, Popover } from '../ui';
import { Logo } from './Logo';
import { UserMenu } from './UserMenu';

export type SaveState = 'saved' | 'saving' | 'error';

/**
 * Isola o indicador de histórico: fora de um `HistoryProvider` (por exemplo
 * em uma tela sem projeto) ele mostra apenas o estado do salvamento.
 */
class SilentErrorBoundary extends Component<
  { children: ReactNode; fallback?: ReactNode },
  { failed: boolean }
> {
  constructor(props: { children: ReactNode; fallback?: ReactNode }) {
    super(props);
    this.state = { failed: false };
  }

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(_error: Error, _info: ErrorInfo): void {
    // O indicador é opcional; nenhuma ação é necessária.
  }

  render(): ReactNode {
    return this.state.failed ? this.props.fallback ?? null : this.props.children;
  }
}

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
  /** Projeto exibido; por padrão vem da rota `/projeto/:id`. */
  projectId?: string;
  /** Título já carregado pela página (evita uma consulta extra). */
  projectTitle?: string;
  /** Sobrescreve o papel do usuário no projeto. */
  role?: ProjectRole;
  /** Renomeia pelo chamador; sem ele, o cabeçalho usa a API do projeto. */
  onRenameProject?: (title: string) => void;
}

/** Indicador simples, usado quando o histórico ainda não está disponível. */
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

const STATUS_REFRESH_MS = 30_000;

/**
 * Indicador único do cabeçalho: une o estado do salvamento do capítulo ao
 * último ponto do histórico — "Salvo · ponto há 2 min" — e abre a linha do
 * tempo ao clicar. Precisa estar dentro de `HistoryProvider`.
 */
function HistorySaveIndicator({ state, onRetry }: { state: SaveState; onRetry?: () => void }) {
  const { lastCommit, saving, saveFailed, openTimeline } = useHistory();
  const [, setTick] = useState(0);

  useEffect(() => {
    const timer = window.setInterval(() => setTick((value) => value + 1), STATUS_REFRESH_MS);
    return () => window.clearInterval(timer);
  }, []);

  if (state === 'saving' || saving) {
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

  if (saveFailed) {
    return (
      <button
        type="button"
        className="save-indicator save-indicator--error"
        role="status"
        aria-label="Histórico do projeto: não foi possível salvar o ponto"
        onClick={openTimeline}
        title="Ver histórico do projeto"
      >
        <AlertCircle size={16} aria-hidden="true" />
        <span className="save-indicator__text">Ponto não salvo</span>
      </button>
    );
  }

  if (!lastCommit) {
    return (
      <span className="save-indicator" role="status" aria-label="Salvo" title="Salvo">
        <Check size={17} aria-hidden="true" />
        <span className="save-indicator__text">Salvo</span>
      </span>
    );
  }

  const relative = formatRelativeDate(lastCommit.createdAt);
  return (
    <button
      type="button"
      className="save-indicator save-indicator--link"
      aria-label={`Salvo · ponto ${relative}`}
      title="Ver histórico do projeto (Ctrl+Alt+H)"
      onClick={openTimeline}
    >
      <Check size={17} aria-hidden="true" />
      <span className="save-indicator__text">Salvo</span>
      <span className="save-indicator__detail">· ponto {relative}</span>
    </button>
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
  projectId,
  projectTitle,
  role: roleProp,
  onRenameProject,
}: AppHeaderProps) {
  const params = useParams<{ id?: string }>();
  const routeProjectId = projectId ?? params.id;
  const projectQuery = useProject(routeProjectId);
  const updateProject = useUpdateProject(routeProjectId ?? '');

  const project = projectQuery.data;
  const title = projectTitle ?? project?.title;
  const role = roleProp ?? project?.role;

  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState('');
  const [renameError, setRenameError] = useState('');
  const committingRef = useRef(false);

  const openHistory = () => {
    window.dispatchEvent(
      new CustomEvent('acadoc:open-history', { detail: { projectId: routeProjectId } }),
    );
  };

  const openShare = () => {
    window.dispatchEvent(
      new CustomEvent('acadoc:open-share', { detail: { projectId: routeProjectId } }),
    );
  };

  const openReview = () => {
    window.dispatchEvent(
      new CustomEvent('acadoc:open-review', { detail: { projectId: routeProjectId } }),
    );
  };

  const startRename = () => {
    if (!title || !routeProjectId) return;
    committingRef.current = false;
    setTitleDraft(title);
    setRenameError('');
    setEditingTitle(true);
  };

  const cancelRename = () => {
    committingRef.current = false;
    setEditingTitle(false);
    setRenameError('');
  };

  const commitRename = () => {
    if (!editingTitle || committingRef.current) return;
    const next = titleDraft.trim();
    if (!next) {
      setRenameError('Dê um nome ao projeto.');
      return;
    }
    if (next === title) {
      cancelRename();
      return;
    }
    if (onRenameProject) {
      onRenameProject(next);
      cancelRename();
      return;
    }
    if (!routeProjectId) {
      cancelRename();
      return;
    }
    committingRef.current = true;
    updateProject.mutate(
      { title: next },
      {
        onSuccess: () => {
          committingRef.current = false;
          setEditingTitle(false);
        },
        onError: (error) => {
          committingRef.current = false;
          setRenameError(errorMessage(error, 'Não foi possível renomear o projeto.'));
        },
      },
    );
  };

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
        {editingTitle ? (
          <form
            className="app-header__rename"
            onSubmit={(event) => {
              event.preventDefault();
              commitRename();
            }}
          >
            <input
              className="app-header__rename-input"
              aria-label="Nome do projeto"
              value={titleDraft}
              autoFocus
              onChange={(event) => {
                setTitleDraft(event.target.value);
                setRenameError('');
              }}
              onBlur={commitRename}
              onKeyDown={(event) => {
                if (event.key === 'Escape') {
                  event.preventDefault();
                  cancelRename();
                }
              }}
            />
            {renameError ? (
              <span className="app-header__rename-error" role="alert">
                {renameError}
              </span>
            ) : null}
          </form>
        ) : title && routeProjectId ? (
          <button
            type="button"
            className="app-header__project app-header__project--editable"
            aria-label={`Renomear projeto: ${title}`}
            title="Clique para renomear"
            onClick={startRename}
          >
            <span className="app-header__project-name">{title}</span>
            <Pencil size={13} className="app-header__project-icon" aria-hidden="true" />
          </button>
        ) : breadcrumb ? (
          <div className="app-header__breadcrumb">{breadcrumb}</div>
        ) : null}
      </div>

      <div className="app-header__actions">
        {saveState ? (
          <>
            <SilentErrorBoundary fallback={<SaveIndicator state={saveState} onRetry={onRetrySave} />}>
              <HistorySaveIndicator state={saveState} onRetry={onRetrySave} />
            </SilentErrorBoundary>
            <span className="app-header__divider" aria-hidden="true" />
          </>
        ) : null}

        {role === 'reviewer' ? (
          <span
            className="app-header__role"
            title="Você pode ler e comentar, mas não editar o conteúdo."
          >
            <Eye size={14} aria-hidden="true" />
            Modo revisão
          </span>
        ) : null}

        {routeProjectId ? (
          <Button
            variant="outline"
            className="app-header__action app-header__verify"
            aria-label="Verificar documento"
            title="Verificar documento"
            iconLeft={<ShieldCheck size={17} aria-hidden="true" />}
            onClick={openReview}
          >
            Verificar
          </Button>
        ) : null}

        {onOpenSettings ? (
          <Button
            variant="outline"
            className="app-header__action app-header__settings"
            aria-label="Configurações do documento"
            title="Configurações do documento"
            iconLeft={<Settings size={17} aria-hidden="true" />}
            onClick={onOpenSettings}
          >
            Configurações do documento
          </Button>
        ) : null}

        {routeProjectId ? (
          <Popover
            align="end"
            ariaLabel="Mais ações"
            trigger={(props) => (
              <Button
                variant="outline"
                className="app-header__action app-header__more"
                aria-label="Mais ações"
                title="Mais ações"
                iconLeft={<MoreHorizontal size={18} aria-hidden="true" />}
                {...props}
              >
                Mais
              </Button>
            )}
          >
            {(close) => (
              <Menu label="Mais ações">
                <MenuItem
                  icon={<ShieldCheck size={16} />}
                  onSelect={() => {
                    close();
                    openReview();
                  }}
                >
                  Verificar documento
                </MenuItem>
                <MenuItem
                  icon={<Clock size={16} />}
                  onSelect={() => {
                    close();
                    openHistory();
                  }}
                >
                  Histórico
                </MenuItem>
                {role === 'owner' ? (
                  <MenuItem
                    icon={<Share2 size={16} />}
                    onSelect={() => {
                      close();
                      openShare();
                    }}
                  >
                    Compartilhar
                  </MenuItem>
                ) : null}
              </Menu>
            )}
          </Popover>
        ) : null}

        {routeProjectId ? (
          <Popover
            align="end"
            ariaLabel="Exportar"
            trigger={(props) => (
              <Button
                variant="outline"
                className="app-header__action app-header__export"
                aria-label="Exportar"
                title="Exportar"
                iconLeft={<Download size={17} aria-hidden="true" />}
                {...props}
              >
                Exportar
              </Button>
            )}
          >
            {(close) => (
              <Menu label="Exportar">
                <a
                  className="menu__item"
                  role="menuitem"
                  href={exportUrl(routeProjectId, 'docx')}
                  download
                  onClick={close}
                >
                  <span className="menu__icon">
                    <FileText size={16} />
                  </span>
                  <span className="menu__label">Word (.docx)</span>
                </a>
                <a
                  className="menu__item"
                  role="menuitem"
                  href={exportUrl(routeProjectId, 'zip')}
                  download
                  onClick={close}
                >
                  <span className="menu__icon">
                    <FileArchive size={16} />
                  </span>
                  <span className="menu__label">Fontes (.zip)</span>
                </a>
                <p className="menu__caption">O arquivo é gerado na hora, com o conteúdo atual.</p>
              </Menu>
            )}
          </Popover>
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
