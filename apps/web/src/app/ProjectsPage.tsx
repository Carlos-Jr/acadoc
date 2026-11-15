import { useState } from 'react';
import type { ProjectSummary } from '@acadoc/shared';
import { Link } from 'react-router';
import { ArrowRight, MoreHorizontal, Pencil, Plus, Sparkles, Trash2 } from 'lucide-react';
import { errorMessage } from '../api/client';
import { useDeleteProject, useProjects, useUpdateProject } from '../api/hooks';
import { formatRelativeDate } from '../lib/format';
import {
  Button,
  ConfirmDialog,
  Dialog,
  IconButton,
  Menu,
  MenuItem,
  Popover,
  TextField,
  useToast,
} from '../ui';
import { AppHeader } from './AppHeader';
import { CreateProjectDialog } from '../dialogs/CreateProjectDialog';

/** Nome curto do modelo, para o chip do cartão. */
const TEMPLATE_SHORT_LABELS: Record<ProjectSummary['template'], string> = {
  artigo: 'Artigo',
  tcc: 'TCC',
  dissertacao: 'Dissertação',
  tese: 'Tese',
};

function ProjectCard({
  project,
  onRename,
  onDelete,
}: {
  project: ProjectSummary;
  onRename: (project: ProjectSummary) => void;
  onDelete: (project: ProjectSummary) => void;
}) {
  return (
    <article className="project-card project-card--clickable">
      <Link
        className="project-card__overlay"
        to={`/projeto/${project.id}`}
        aria-label={`Abrir ${project.title}`}
      />
      <div className="project-card__top">
        <span className="chip chip--template">{TEMPLATE_SHORT_LABELS[project.template]}</span>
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
              <MenuItem
                icon={<Pencil size={16} />}
                onSelect={() => {
                  close();
                  onRename(project);
                }}
              >
                Renomear
              </MenuItem>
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
            </Menu>
          )}
        </Popover>
      </div>
      <div className="project-card__body">
        <h2 className="project-card__title">{project.title}</h2>
        <p className="project-card__meta">
          Editado {formatRelativeDate(project.updatedAt)}
        </p>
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
  const toast = useToast();

  const [createOpen, setCreateOpen] = useState(false);
  const [renameTarget, setRenameTarget] = useState<ProjectSummary | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ProjectSummary | null>(null);
  const [renameTitle, setRenameTitle] = useState('');
  const [renameError, setRenameError] = useState('');

  const renameMutation = useUpdateProject(renameTarget?.id ?? '');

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
        ) : !projects || projects.length === 0 ? (
          <div className="empty-state">
            <span className="empty-state__icon" aria-hidden="true">
              <Sparkles size={28} />
            </span>
            <h2>Nenhum projeto ainda</h2>
            <p>Crie seu primeiro documento acadêmico e comece a escrever.</p>
            <Button
              variant="primary"
              iconLeft={<Plus size={18} aria-hidden="true" />}
              onClick={() => setCreateOpen(true)}
            >
              Novo projeto
            </Button>
          </div>
        ) : (
          <div className="project-grid">
            {projects.map((project) => (
              <ProjectCard
                key={project.id}
                project={project}
                onRename={openRename}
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
