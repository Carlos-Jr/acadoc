import { useState } from 'react';
import type { ChapterSummary } from '@acadoc/shared';
import {
  Check,
  EyeOff,
  FileText,
  GripVertical,
  MoreHorizontal,
  Pencil,
  Plus,
  Trash2,
} from 'lucide-react';
import { errorMessage } from '../api/client';
import {
  useCreateChapter,
  useDeleteChapter,
  useReorderChapters,
  useUpdateChapter,
} from '../api/hooks';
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
import { SidebarSection } from './SidebarSection';

export interface DocumentsPanelProps {
  projectId: string;
  chapters: ChapterSummary[];
  activeChapterId: string | null;
  onSelectChapter: (chapterId: string) => void;
}

export function DocumentsPanel({
  projectId,
  chapters,
  activeChapterId,
  onSelectChapter,
}: DocumentsPanelProps) {
  const createChapter = useCreateChapter(projectId);
  const updateChapter = useUpdateChapter(projectId);
  const deleteChapter = useDeleteChapter(projectId);
  const reorderChapters = useReorderChapters(projectId);
  const toast = useToast();

  const [addOpen, setAddOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [renameTarget, setRenameTarget] = useState<ChapterSummary | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ChapterSummary | null>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [formError, setFormError] = useState('');

  const openAdd = () => {
    setTitle('');
    setFormError('');
    setAddOpen(true);
  };

  const openRename = (chapter: ChapterSummary) => {
    setTitle(chapter.title);
    setFormError('');
    setRenameTarget(chapter);
  };

  const handleCreate = () => {
    if (!title.trim()) {
      setFormError('Informe o título do documento.');
      return;
    }
    createChapter.mutate(title.trim(), {
      onSuccess: (chapter) => {
        toast.push('Documento adicionado.');
        setAddOpen(false);
        onSelectChapter(chapter.id);
      },
      onError: (error) => setFormError(errorMessage(error)),
    });
  };

  const handleRename = () => {
    if (!renameTarget) return;
    if (!title.trim()) {
      setFormError('Informe o título do documento.');
      return;
    }
    updateChapter.mutate(
      { chapterId: renameTarget.id, body: { title: title.trim() } },
      {
        onSuccess: () => {
          toast.push('Documento renomeado.');
          setRenameTarget(null);
        },
        onError: (error) => setFormError(errorMessage(error)),
      },
    );
  };

  const toggleIncluded = (chapter: ChapterSummary) => {
    updateChapter.mutate(
      { chapterId: chapter.id, body: { included: !chapter.included } },
      {
        onSuccess: () =>
          toast.push(
            chapter.included ? 'Documento excluído do PDF.' : 'Documento incluído no PDF.',
          ),
        onError: (error) => toast.push(errorMessage(error), 'error'),
      },
    );
  };

  const handleDelete = () => {
    if (!deleteTarget) return;
    deleteChapter.mutate(deleteTarget.id, {
      onSuccess: () => {
        toast.push('Documento excluído.');
        setDeleteTarget(null);
      },
      onError: (error) => toast.push(errorMessage(error), 'error'),
    });
  };

  const handleDrop = (targetId: string) => {
    if (!draggingId || draggingId === targetId) {
      setDraggingId(null);
      return;
    }
    const ids = chapters.map((chapter) => chapter.id);
    const from = ids.indexOf(draggingId);
    const to = ids.indexOf(targetId);
    if (from < 0 || to < 0) {
      setDraggingId(null);
      return;
    }
    const next = [...ids];
    const [moved] = next.splice(from, 1);
    if (!moved) {
      setDraggingId(null);
      return;
    }
    next.splice(to, 0, moved);
    setDraggingId(null);
    reorderChapters.mutate(next, {
      onError: (error) => toast.push(errorMessage(error), 'error'),
    });
  };

  return (
    <>
      <SidebarSection
        title="Documentos"
        icon={<FileText size={20} />}
        action={
          <IconButton label="Adicionar documento" size="sm" variant="outline" onClick={openAdd}>
            <Plus size={17} />
          </IconButton>
        }
      >
        {chapters.length === 0 ? (
          <p className="sidebar-empty">Nenhum documento ainda.</p>
        ) : (
          <ul className="sidebar-list" aria-label="Documentos do projeto">
            {chapters.map((chapter, index) => {
              const active = chapter.id === activeChapterId;
              const optionsLabel = `Opções do documento ${index + 1}`;
              return (
                <li
                  key={chapter.id}
                  className={[
                    'sidebar-item',
                    active ? 'sidebar-item--active' : '',
                    chapter.included ? '' : 'sidebar-item--excluded',
                    draggingId === chapter.id ? 'sidebar-item--dragging' : '',
                  ]
                    .filter(Boolean)
                    .join(' ')}
                  draggable
                  onDragStart={(event) => {
                    setDraggingId(chapter.id);
                    event.dataTransfer.effectAllowed = 'move';
                    event.dataTransfer.setData('text/plain', chapter.id);
                  }}
                  onDragOver={(event) => {
                    event.preventDefault();
                    event.dataTransfer.dropEffect = 'move';
                  }}
                  onDrop={(event) => {
                    event.preventDefault();
                    handleDrop(chapter.id);
                  }}
                  onDragEnd={() => setDraggingId(null)}
                >
                  <span className="sidebar-item__grip" aria-hidden="true">
                    <GripVertical size={14} />
                  </span>
                  <button
                    type="button"
                    className="sidebar-item__main"
                    onClick={() => onSelectChapter(chapter.id)}
                    aria-current={active ? 'page' : undefined}
                    title={chapter.title}
                  >
                    <FileText size={18} aria-hidden="true" />
                    <span className="sidebar-item__label">{chapter.title}</span>
                    {!chapter.included ? (
                      <EyeOff size={14} aria-label="Excluído do PDF" className="sidebar-item__badge" />
                    ) : null}
                  </button>
                  <Popover
                    align="end"
                    ariaLabel={optionsLabel}
                    trigger={(props) => (
                      <IconButton label={optionsLabel} size="sm" {...props}>
                        <MoreHorizontal size={17} />
                      </IconButton>
                    )}
                  >
                    {(close) => (
                      <Menu label={optionsLabel}>
                        <MenuItem
                          icon={<Pencil size={16} />}
                          onSelect={() => {
                            close();
                            openRename(chapter);
                          }}
                        >
                          Renomear
                        </MenuItem>
                        <MenuItem
                          icon={chapter.included ? <EyeOff size={16} /> : <Check size={16} />}
                          onSelect={() => {
                            close();
                            toggleIncluded(chapter);
                          }}
                        >
                          {chapter.included ? 'Excluir do PDF' : 'Incluir no PDF'}
                        </MenuItem>
                        <MenuItem
                          icon={<Trash2 size={16} />}
                          danger
                          onSelect={() => {
                            close();
                            setDeleteTarget(chapter);
                          }}
                        >
                          Excluir documento
                        </MenuItem>
                      </Menu>
                    )}
                  </Popover>
                </li>
              );
            })}
          </ul>
        )}
      </SidebarSection>

      <Dialog
        open={addOpen}
        onClose={() => setAddOpen(false)}
        title="Adicionar documento"
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setAddOpen(false)}>
              Cancelar
            </Button>
            <Button variant="primary" onClick={handleCreate} loading={createChapter.isPending}>
              Criar documento
            </Button>
          </>
        }
      >
        <TextField
          label="Título do documento"
          placeholder="Ex.: Fundamentação teórica"
          autoFocus
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          error={formError || undefined}
          onKeyDown={(event) => {
            if (event.key === 'Enter') handleCreate();
          }}
        />
      </Dialog>

      <Dialog
        open={renameTarget !== null}
        onClose={() => setRenameTarget(null)}
        title="Renomear documento"
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setRenameTarget(null)}>
              Cancelar
            </Button>
            <Button variant="primary" onClick={handleRename} loading={updateChapter.isPending}>
              Salvar nome
            </Button>
          </>
        }
      >
        <TextField
          label="Título do documento"
          autoFocus
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          error={formError || undefined}
          onKeyDown={(event) => {
            if (event.key === 'Enter') handleRename();
          }}
        />
      </Dialog>

      <ConfirmDialog
        open={deleteTarget !== null}
        title="Excluir documento"
        message={`O documento “${deleteTarget?.title ?? ''}” e seu conteúdo serão excluídos. Esta ação não pode ser desfeita.`}
        confirmLabel="Excluir documento"
        danger
        loading={deleteChapter.isPending}
        onConfirm={handleDelete}
        onClose={() => setDeleteTarget(null)}
      />
    </>
  );
}
