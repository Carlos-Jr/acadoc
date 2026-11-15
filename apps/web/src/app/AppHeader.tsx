import {
  Component,
  useRef,
  useState,
  type ComponentType,
  type ErrorInfo,
  type ReactNode,
} from 'react';
import { useParams } from 'react-router';
import type { ProjectRole } from '@acadoc/shared';
import {
  AlertCircle,
  Check,
  ChevronDown,
  Clock,
  Download,
  Eye,
  FileArchive,
  FileText,
  Loader2,
  Menu as MenuIcon,
  Pencil,
  Settings,
  Share2,
  ShieldCheck,
} from 'lucide-react';
import { errorMessage, exportUrl } from '../api/client';
import { useProject, useUpdateProject } from '../api/hooks';
import { Button, IconButton, Menu, Popover } from '../ui';
import { Logo } from './Logo';
import { UserMenu } from './UserMenu';

export type SaveState = 'saved' | 'saving' | 'error';

/** Contrato do diálogo de verificação (implementado em `src/dialogs/ReviewDialog`). */
interface ReviewDialogProps {
  open: boolean;
  onClose: () => void;
  projectId: string;
}

// Integrações opcionais: os componentes são carregados quando o módulo existe,
// para que o cabeçalho não dependa de módulos em desenvolvimento.
const historyModules = import.meta.glob<{ HistoryStatus?: ComponentType }>(
  '../history/index.ts',
  { eager: true },
);
const HistoryStatus = Object.values(historyModules)[0]?.HistoryStatus ?? null;

const reviewModules = import.meta.glob<{ ReviewDialog?: ComponentType<ReviewDialogProps> }>(
  '../dialogs/ReviewDialog.tsx',
  { eager: true },
);
const ReviewDialog = Object.values(reviewModules)[0]?.ReviewDialog ?? null;

/**
 * Isola o indicador de histórico: fora de um `HistoryProvider` (por exemplo
 * em uma tela sem projeto) ele simplesmente não aparece.
 */
class SilentErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  constructor(props: { children: ReactNode }) {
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
    return this.state.failed ? null : this.props.children;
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
  const [reviewOpen, setReviewOpen] = useState(false);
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
    if (ReviewDialog) {
      setReviewOpen(true);
      return;
    }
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
    <>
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
            <SaveIndicator state={saveState} onRetry={onRetrySave} />
            {HistoryStatus && routeProjectId ? (
              <SilentErrorBoundary>
                <HistoryStatus />
              </SilentErrorBoundary>
            ) : null}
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
          <IconButton
            label="Histórico"
            variant="outline"
            className="app-header__icon"
            onClick={openHistory}
          >
            <Clock size={18} />
          </IconButton>
        ) : null}

        {routeProjectId && role === 'owner' ? (
          <IconButton
            label="Compartilhar"
            variant="outline"
            className="app-header__icon"
            onClick={openShare}
          >
            <Share2 size={18} />
          </IconButton>
        ) : null}

        {routeProjectId ? (
          <IconButton
            label="Verificar documento"
            variant="outline"
            className="app-header__icon"
            onClick={openReview}
          >
            <ShieldCheck size={18} />
          </IconButton>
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
            ariaLabel="Exportar"
            trigger={(props) => (
              <Button
                variant="outline"
                className="app-header__action app-header__export"
                aria-label="Exportar"
                title="Exportar"
                iconLeft={<Download size={17} aria-hidden="true" />}
                iconRight={<ChevronDown size={15} aria-hidden="true" />}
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
      {ReviewDialog && routeProjectId ? (
        <ReviewDialog
          open={reviewOpen}
          onClose={() => setReviewOpen(false)}
          projectId={routeProjectId}
        />
      ) : null}
    </>
  );
}
