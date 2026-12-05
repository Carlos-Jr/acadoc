import { useMemo, useState } from 'react';
import type { ProjectSummary } from '@editmytex/shared';
import { Link } from 'react-router';
import {
  ArrowRight,
  Copy,
  FileText,
  MoreHorizontal,
  Pencil,
  Plus,
  Search,
  Sparkles,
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
  Tabs,
  TextField,
  useToast,
  type TabItem,
} from '../ui';
import { AppHeader } from './AppHeader';
import { CreateProjectDialog } from '../dialogs/CreateProjectDialog';
import {
  PROJECT_ROLE_LABELS,
  PROJECT_SORT_OPTIONS,
  PROJECT_TAB_LABELS,
  canEditProject,
  countProjectsByTab,
  filterProjects,
  isSharedProject,
  projectsForTab,
  sortProjects,
  type ProjectSort,
  type ProjectsTab,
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
    <div className="empty-state__illustration projects-illustration" aria-hidden="true">
      <Sparkles className="projects-illustration__spark" size={20} strokeWidth={1.8} />
      <span className="projects-illustration__paper">
        <FileText size={62} strokeWidth={1.35} />
      </span>
      <span className="projects-illustration__badge">
        <Plus size={18} strokeWidth={2.6} />
      </span>
    </div>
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
  const [tab, setTab] = useState<ProjectsTab>('mine');

  const renameMutation = useUpdateProject(renameTarget?.id ?? '');

  const counts = useMemo(() => countProjectsByTab(projects ?? []), [projects]);

  // A aba de compartilhados só existe quando há ao menos um projeto assim.
  // Se os dados mudarem (por exemplo, o acesso for removido), volta para "meus".
  const activeTab: ProjectsTab = tab === 'shared' && counts.shared > 0 ? 'shared' : 'mine';

  const tabItems = useMemo<Array<TabItem & { id: ProjectsTab }>>(() => {
    const items: Array<TabItem & { id: ProjectsTab }> = [
      { id: 'mine', label: PROJECT_TAB_LABELS.mine, count: counts.mine },
    ];
    if (counts.shared > 0) {
      items.push({ id: 'shared', label: PROJECT_TAB_LABELS.shared, count: counts.shared });
    }
    return items;
  }, [counts]);

  const tabProjects = useMemo(
    () => projectsForTab(projects ?? [], activeTab),
    [projects, activeTab],
  );

  const visibleProjects = useMemo(
    () => sortProjects(filterProjects(tabProjects, query), sort),
    [tabProjects, query, sort],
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

  const renderEmptyList = () => {
    if (!query) {
      if (activeTab === 'shared') {
        return (
          <div className="empty-state">
            <span className="empty-state__icon" aria-hidden="true">
              <Users size={26} />
            </span>
            <h2>Nenhum projeto compartilhado com você</h2>
            <p>Quando alguém compartilhar um documento com você, ele aparece aqui.</p>
          </div>
        );
      }
      return (
        <div className="empty-state">
          <span className="empty-state__icon" aria-hidden="true">
            <FileText size={26} />
          </span>
          <h2>Nenhum documento seu ainda</h2>
          <p>Crie um projeto — artigo, TCC, dissertação ou tese — e comece a escrever.</p>
          <Button
            variant="primary"
            iconLeft={<Plus size={18} aria-hidden="true" />}
            onClick={() => setCreateOpen(true)}
          >
            Criar projeto
          </Button>
        </div>
      );
    }
    return (
      <div className="empty-state">
        <span className="empty-state__icon" aria-hidden="true">
          <Search size={26} />
        </span>
        <h2>Nenhum projeto encontrado</h2>
        <p>
          {activeTab === 'shared'
            ? `Não há projetos compartilhados com “${query}”. Tente outro termo.`
            : `Não há projetos com “${query}”. Tente outro termo.`}
        </p>
        <Button variant="outline" onClick={() => setQuery('')}>
          Limpar busca
        </Button>
      </div>
    );
  };

  return (
    <div className="page-shell">
      <AppHeader />
      <main className="page-content">
        <div className="page-heading">
          <div>
            <h1>Seus projetos</h1>
          </div>
          {activeTab === 'mine' ? (
            <Button
              variant="primary"
              iconLeft={<Plus size={18} aria-hidden="true" />}
              onClick={() => setCreateOpen(true)}
            >
              Novo projeto
            </Button>
          ) : null}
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
              Escolha um modelo — artigo, TCC, dissertação ou tese — e o editMytex prepara a estrutura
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
            <div className="projects-tabs">
              <Tabs
                items={tabItems}
                active={activeTab}
                onChange={(id) => setTab(id as ProjectsTab)}
                label="Documentos"
                idPrefix="projects"
              />
            </div>
            <div
              className="projects-panel"
              role="tabpanel"
              id={`projects-panel-${activeTab}`}
              aria-labelledby={`projects-${activeTab}`}
            >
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
                renderEmptyList()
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
                  {activeTab === 'mine' ? (
                    <button
                      type="button"
                      className="project-card project-card--new"
                      onClick={() => setCreateOpen(true)}
                    >
                      <Plus size={22} aria-hidden="true" />
                      <span>Novo projeto</span>
                    </button>
                  ) : null}
                </div>
              )}
            </div>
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
            if (event.key === 'Enter') {
              event.preventDefault();
              handleRename();
            }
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
