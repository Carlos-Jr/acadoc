import { useMemo, useState } from 'react';
import type { ProjectSummary } from '@acadoc/shared';
import { Link } from 'react-router';
import {
  ArrowRight,
  Copy,
  MoreHorizontal,
  Pencil,
  Plus,
  Search,
  Trash2,
  Users,
} from 'lucide-react';
import { errorMessage } from '../api/client';
import {
  useDeleteProject,
  useDuplicateProject,
  useProjects,
  useUpdateProject,
} from '../api/hooks';
import { formatRelativeDate } from '../lib/format';
import {
  Button,
  ConfirmDialog,
  Dialog,
  IconButton,
  Menu,
  MenuItem,
  Popover,
  Select,
  TextField,
  useToast,
} from '../ui';
import { AppHeader } from './AppHeader';
import { CreateProjectDialog } from '../dialogs/CreateProjectDialog';
import {
  PROJECT_ROLE_LABELS,
  PROJECT_SORT_OPTIONS,
  canEditProject,
  filterProjects,
  isSharedProject,
  sortProjects,
  type ProjectSort,
} from './projectFilters';

/** Nome curto do modelo, para o chip do cartão. */
const TEMPLATE_SHORT_LABELS: Record<ProjectSummary['template'], string> = {
  artigo: 'Artigo',
  tcc: 'TCC',
  dissertacao: 'Dissertação',
  tese: 'Tese',
};

function ProjectsIllustration() {
  return (
    <svg
      className="empty-state__illustration"
      viewBox="0 0 180 132"
      aria-hidden="true"
      focusable="false"
    >
      <rect x="28" y="10" width="86" height="112" rx="10" fill="var(--surface)" stroke="var(--border-strong)" />
      <rect x="44" y="28" width="54" height="8" rx="4" fill="var(--accent-soft-strong)" />
      <rect x="44" y="48" width="46" height="5" rx="2.5" fill="var(--border-strong)" />
      <rect x="44" y="62" width="54" height="5" rx="2.5" fill="var(--border-strong)" />
      <rect x="44" y="76" width="38" height="5" rx="2.5" fill="var(--border-strong)" />
      <rect x="44" y="96" width="54" height="5" rx="2.5" fill="var(--border)" />
      <circle cx="132" cy="96" r="24" fill="var(--accent)" />
      <path d="M132 86v20M122 96h20" stroke="#fff" strokeWidth="3.4" strokeLinecap="round" />
    </svg>
  );
}

function ProjectCard({
  project,
  onRename,
  onDuplicate,
  onDelete,
}: {
  project: ProjectSummary;
  onRename: (project: ProjectSummary) => void;
  onDuplicate: (project: ProjectSummary) => void;
  onDelete: (project: ProjectSummary) => void;
}) {
  const shared = isSharedProject(project);
  const canEdit = canEditProject(project);
  const isOwner = project.role === 'owner';
  const hasActions = canEdit || isOwner;

  return (
    <article className="project-card project-card--clickable">
      <Link
        className="project-card__overlay"
        to={`/projeto/${project.id}`}
        aria-label={`Abrir ${project.title}`}
      />
      <div className="project-card__top">
        <span className="chip chip--template">{TEMPLATE_SHORT_LABELS[project.template]}</span>
        {hasActions ? (
          <Popover
            align="end"
            ariaLabel={`Opções de ${project.title}`}
            trigger={(props) => (
              <IconButton label={`Opções de ${project.title}`} size="sm" {...props}>
                <MoreHorizontal size={18} />
              </IconButton>
            )}
          >
            {(close) => (
              <Menu label={`Opções de ${project.title}`}>
                {canEdit ? (
                  <MenuItem
                    icon={<Pencil size={16} />}
                    onSelect={() => {
                      close();
                      onRename(project);
                    }}
                  >
                    Renomear
                  </MenuItem>
                ) : null}
                {canEdit ? (
                  <MenuItem
                    icon={<Copy size={16} />}
                    onSelect={() => {
                      close();
                      onDuplicate(project);
                    }}
                  >
                    Duplicar projeto
                  </MenuItem>
                ) : null}
                {isOwner ? (
                  <MenuItem
                    icon={<Trash2 size={16} />}
                    danger
                    onSelect={() => {
                      close();
                      onDelete(project);
                    }}
                  >
                    Excluir projeto
                  </MenuItem>
                ) : null}
              </Menu>
            )}
          </Popover>
        ) : null}
      </div>
      <div className="project-card__body">
        <h2 className="project-card__title">{project.title}</h2>
        <p className="project-card__meta">Editado {formatRelativeDate(project.updatedAt)}</p>
        {shared ? (
          <p className="project-card__shared">
            <Users size={14} aria-hidden="true" />
            <span>Compartilhado por {project.ownerName}</span>
            <span className="project-card__role">{PROJECT_ROLE_LABELS[project.role]}</span>
          </p>
        ) : null}
      </div>
      <div className="project-card__footer">
        <span className="project-card__open">
          Abrir
          <ArrowRight size={15} aria-hidden="true" />
        </span>
      </div>
    </article>
  );
}

export function ProjectsPage() {
  const { data: projects, isLoading, isError, error, refetch } = useProjects();
  const deleteProject = useDeleteProject();
  const duplicateProject = useDuplicateProject();
  const toast = useToast();

  const [createOpen, setCreateOpen] = useState(false);
  const [renameTarget, setRenameTarget] = useState<ProjectSummary | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ProjectSummary | null>(null);
  const [renameTitle, setRenameTitle] = useState('');
  const [renameError, setRenameError] = useState('');
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<ProjectSort>('recent');

  const renameMutation = useUpdateProject(renameTarget?.id ?? '');

  const visibleProjects = useMemo(
    () => sortProjects(filterProjects(projects ?? [], query), sort),
    [projects, query, sort],
  );

  const hasProjects = Boolean(projects && projects.length > 0);

  const openRename = (project: ProjectSummary) => {
    setRenameTarget(project);
    setRenameTitle(project.title);
    setRenameError('');
  };

  const handleRename = () => {
    if (!renameTarget) return;
    if (!renameTitle.trim()) {
      setRenameError('Informe um nome para o projeto.');
      return;
    }
    renameMutation.mutate(
      { title: renameTitle.trim() },
      {
        onSuccess: () => {
          toast.push('Projeto renomeado.');
          setRenameTarget(null);
        },
        onError: (mutationError) => setRenameError(errorMessage(mutationError)),
      },
    );
  };

  const handleDuplicate = (project: ProjectSummary) => {
    duplicateProject.mutate(project.id, {
      onSuccess: (copy) => toast.push(`Projeto duplicado: “${copy.title}”.`),
      onError: (mutationError) => toast.push(errorMessage(mutationError), 'error'),
    });
  };

  const handleDelete = () => {
    if (!deleteTarget) return;
    deleteProject.mutate(deleteTarget.id, {
      onSuccess: () => {
        toast.push('Projeto excluído.');
        setDeleteTarget(null);
      },
      onError: (mutationError) => toast.push(errorMessage(mutationError), 'error'),
    });
  };

  return (
    <div className="page-shell">
      <AppHeader />
      <main className="page-content">
        <div className="page-heading">
          <div>
            <h1>Seus projetos</h1>
            <p>Escolha um documento para continuar escrevendo ou comece um novo.</p>
          </div>
          <Button
            variant="primary"
            iconLeft={<Plus size={18} aria-hidden="true" />}
            onClick={() => setCreateOpen(true)}
          >
            Novo projeto
          </Button>
        </div>

        {isLoading ? (
          <div className="project-grid" aria-label="Carregando projetos">
            {[1, 2, 3].map((item) => (
              <div key={item} className="project-card project-card--skeleton" aria-hidden="true" />
            ))}
          </div>
        ) : isError ? (
          <div className="empty-state">
            <p>{errorMessage(error, 'Não foi possível carregar seus projetos.')}</p>
            <Button variant="outline" onClick={() => void refetch()}>
              Tentar novamente
            </Button>
          </div>
        ) : !hasProjects ? (
          <div className="empty-state empty-state--projects">
            <ProjectsIllustration />
            <h2>Comece pelo seu primeiro projeto</h2>
            <p>
              Escolha um modelo — artigo, TCC, dissertação ou tese — e o Acadoc prepara a estrutura
              do documento para você escrever.
            </p>
            <Button
              variant="primary"
              iconLeft={<Plus size={18} aria-hidden="true" />}
              onClick={() => setCreateOpen(true)}
            >
              Criar meu primeiro projeto
            </Button>
          </div>
        ) : (
          <>
            <div className="projects-toolbar">
              <TextField
                label="Buscar projetos"
                type="search"
                placeholder="Buscar pelo título"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
              <Select
                label="Ordenar por"
                value={sort}
                options={PROJECT_SORT_OPTIONS}
                onChange={(event) => setSort(event.target.value as ProjectSort)}
              />
            </div>

            {visibleProjects.length === 0 ? (
              <div className="empty-state">
                <span className="empty-state__icon" aria-hidden="true">
                  <Search size={26} />
                </span>
                <h2>Nenhum projeto encontrado</h2>
                <p>Não há projetos com “{query}”. Tente outro termo.</p>
                <Button variant="outline" onClick={() => setQuery('')}>
                  Limpar busca
                </Button>
              </div>
            ) : (
              <div className="project-grid">
                {visibleProjects.map((project) => (
                  <ProjectCard
                    key={project.id}
                    project={project}
                    onRename={openRename}
                    onDuplicate={handleDuplicate}
                    onDelete={setDeleteTarget}
                  />
                ))}
                <button
                  type="button"
                  className="project-card project-card--new"
                  onClick={() => setCreateOpen(true)}
                >
                  <Plus size={22} aria-hidden="true" />
                  <span>Novo projeto</span>
                </button>
              </div>
            )}
          </>
        )}
      </main>

      <CreateProjectDialog open={createOpen} onClose={() => setCreateOpen(false)} />

      <Dialog
        open={renameTarget !== null}
        onClose={() => setRenameTarget(null)}
        title="Renomear projeto"
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setRenameTarget(null)}>
              Cancelar
            </Button>
            <Button variant="primary" onClick={handleRename} loading={renameMutation.isPending}>
              Salvar nome
            </Button>
          </>
        }
      >
        <TextField
          label="Nome do projeto"
          autoFocus
          value={renameTitle}
          onChange={(event) => setRenameTitle(event.target.value)}
          error={renameError || undefined}
          onKeyDown={(event) => {
            if (event.key === 'Enter') handleRename();
          }}
        />
      </Dialog>

      <ConfirmDialog
        open={deleteTarget !== null}
        title="Excluir projeto"
        message={`O projeto “${deleteTarget?.title ?? ''}” e todos os seus documentos, imagens e referências serão excluídos. Esta ação não pode ser desfeita.`}
        confirmLabel="Excluir projeto"
        danger
        loading={deleteProject.isPending}
        onConfirm={handleDelete}
        onClose={() => setDeleteTarget(null)}
      />
    </div>
  );
}
