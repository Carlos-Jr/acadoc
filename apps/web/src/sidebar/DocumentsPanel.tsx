import { useState } from 'react';
import type { ChapterKind, ChapterLock, ChapterSummary, PresenceUser } from '@editmytex/shared';
import {
  Check,
  EyeOff,
  FilePlus,
  FileText,
  GripVertical,
  History,
  Lock,
  MoreHorizontal,
  Paperclip,
  Pencil,
  Plus,
  Target,
  Trash2,
} from 'lucide-react';
import { errorMessage } from '../api/client';
import { useCreateChapterOfKind } from '../api/chapters';
import {
  useDeleteChapter,
  useReorderChapters,
  useUpdateChapter,
} from '../api/hooks';
import { presenceInChapter, presenceInitials } from '../presence';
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
import { PanelGroupLabel } from './PanelControls';

const KIND_LABELS: Record<ChapterKind, string> = {
  chapter: 'Capítulo',
  appendix: 'Apêndice',
  annex: 'Anexo',
};

const KIND_OPTIONS: Array<{ value: ChapterKind; label: string }> = [
  { value: 'chapter', label: 'Capítulo (numerado)' },
  { value: 'appendix', label: 'Apêndice (elaborado pelo autor)' },
  { value: 'annex', label: 'Anexo (documento de terceiros)' },
];

const SECTIONS: Array<{ kind: ChapterKind; title: string }> = [
  { kind: 'chapter', title: 'Capítulos' },
  { kind: 'appendix', title: 'Apêndices' },
  { kind: 'annex', title: 'Anexos' },
];

const wordFormatter = new Intl.NumberFormat('pt-BR');

export interface DocumentsPanelProps {
  projectId: string;
  chapters: ChapterSummary[];
  activeChapterId: string | null;
  onSelectChapter: (chapterId: string) => void;
  /** Palavras por capítulo (contadas do conteúdo). */
  wordCounts: Map<string, number>;
  canWrite: boolean;
  onOpenHistory: (chapterId: string | null) => void;
  /** Outras pessoas no projeto: avatares ao lado do capítulo em que estão. */
  presence?: PresenceUser[];
  /** Bloqueios de escrita válidos (cadeado no capítulo). */
  locks?: ChapterLock[];
}

function kindIcon(kind: ChapterKind) {
  if (kind === 'appendix') return <FilePlus size={18} aria-hidden="true" />;
  if (kind === 'annex') return <Paperclip size={18} aria-hidden="true" />;
  return <FileText size={18} aria-hidden="true" />;
}

export function DocumentsPanel({
  projectId,
  chapters,
  activeChapterId,
  onSelectChapter,
  wordCounts,
  canWrite,
  onOpenHistory,
  presence = [],
  locks = [],
}: DocumentsPanelProps) {
  const createChapter = useCreateChapterOfKind(projectId);
  const updateChapter = useUpdateChapter(projectId);
  const deleteChapter = useDeleteChapter(projectId);
  const reorderChapters = useReorderChapters(projectId);
  const toast = useToast();

  const [addOpen, setAddOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [kind, setKind] = useState<ChapterKind>('chapter');
  const [renameTarget, setRenameTarget] = useState<ChapterSummary | null>(null);
  const [goalTarget, setGoalTarget] = useState<ChapterSummary | null>(null);
  const [goalValue, setGoalValue] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<ChapterSummary | null>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [formError, setFormError] = useState('');

  const ordered = [...chapters].sort((a, b) => a.position - b.position);

  const openAdd = (initialKind: ChapterKind = 'chapter') => {
    setTitle('');
    setKind(initialKind);
    setFormError('');
    setAddOpen(true);
  };

  const openRename = (chapter: ChapterSummary) => {
    setTitle(chapter.title);
    setFormError('');
    setRenameTarget(chapter);
  };

  const openGoal = (chapter: ChapterSummary) => {
    setGoalTarget(chapter);
    setGoalValue(chapter.wordGoal ? String(chapter.wordGoal) : '');
    setFormError('');
  };

  const handleCreate = () => {
    if (!title.trim()) {
      setFormError('Informe o título do documento.');
      return;
    }
    createChapter.mutate(
      { title: title.trim(), kind },
      {
        onSuccess: (chapter) => {
          toast.push(`${KIND_LABELS[kind]} adicionado.`);
          setAddOpen(false);
          onSelectChapter(chapter.id);
        },
        onError: (error) => setFormError(errorMessage(error)),
      },
    );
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

  const changeKind = (chapter: ChapterSummary, next: ChapterKind) => {
    updateChapter.mutate(
      { chapterId: chapter.id, body: { kind: next } },
      {
        onSuccess: () => toast.push(`Agora é ${KIND_LABELS[next].toLowerCase()}.`),
        onError: (error) => toast.push(errorMessage(error), 'error'),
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

  const handleGoal = () => {
    if (!goalTarget) return;
    const trimmed = goalValue.trim();
    if (trimmed && !/^\d+$/.test(trimmed)) {
      setFormError('Informe um número de palavras.');
      return;
    }
    const value = trimmed ? Number(trimmed) : null;
    updateChapter.mutate(
      { chapterId: goalTarget.id, body: { wordGoal: value } },
      {
        onSuccess: () => {
          toast.push(value ? 'Meta de palavras definida.' : 'Meta de palavras removida.');
          setGoalTarget(null);
        },
        onError: (error) => setFormError(errorMessage(error)),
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
    const ids = ordered.map((chapter) => chapter.id);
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
      <div className="panel-toolbar">
        <span className="panel-toolbar__title">{chapters.length} documentos</span>
        {canWrite ? (
          <IconButton label="Adicionar documento" size="sm" variant="outline" onClick={() => openAdd('chapter')}>
            <Plus size={17} />
          </IconButton>
        ) : null}
      </div>

      {chapters.length === 0 ? (
        <p className="panel-empty">Nenhum documento ainda.</p>
      ) : (
        SECTIONS.map((section) => {
          const items = ordered.filter((chapter) => chapter.kind === section.kind);
          if (items.length === 0) return null;
          return (
            <section key={section.kind} className="panel-section" aria-label={section.title}>
              <PanelGroupLabel count={items.length}>{section.title}</PanelGroupLabel>
              <ul className="panel-list">
                {items.map((chapter) => {
                  const active = chapter.id === activeChapterId;
                  const words = wordCounts.get(chapter.id) ?? 0;
                  const goal = chapter.wordGoal ?? 0;
                  const ratio = goal > 0 ? Math.min(1, words / goal) : 0;
                  const optionsLabel = `Opções de ${chapter.title}`;
                  const here = presenceInChapter(presence, chapter.id);
                  const lock = locks.find((item) => item.chapterId === chapter.id) ?? null;
                  return (
                    <li
                      key={chapter.id}
                      className={[
                        'panel-item',
                        'doc-item',
                        active ? 'panel-item--active' : '',
                        chapter.included ? '' : 'panel-item--muted',
                        draggingId === chapter.id ? 'panel-item--dragging' : '',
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
                      <span className="panel-item__grip" aria-hidden="true">
                        <GripVertical size={14} />
                      </span>
                      <button
                        type="button"
                        className="panel-item__main doc-item__main"
                        onClick={() => onSelectChapter(chapter.id)}
                        aria-current={active ? 'page' : undefined}
                        title={chapter.title}
                      >
                        <span className="panel-item__icon">{kindIcon(chapter.kind)}</span>
                        <span className="doc-item__content">
                          <span className="doc-item__title">{chapter.title}</span>
                          <span className="doc-item__meta">
                            {wordFormatter.format(words)} {words === 1 ? 'palavra' : 'palavras'}
                            {goal > 0 ? ` de ${wordFormatter.format(goal)}` : ''}
                          </span>
                          {goal > 0 ? (
                            <span
                              className="doc-item__progress"
                              role="progressbar"
                              aria-label={`Meta de palavras de ${chapter.title}`}
                              aria-valuemin={0}
                              aria-valuemax={goal}
                              aria-valuenow={words}
                            >
                              <span
                                className={[
                                  'doc-item__progress-fill',
                                  ratio >= 1 ? 'doc-item__progress-fill--done' : '',
                                ]
                                  .filter(Boolean)
                                  .join(' ')}
                                style={{ width: `${Math.round(ratio * 100)}%` }}
                              />
                            </span>
                          ) : null}
                        </span>
                        {!chapter.included ? (
                          <EyeOff size={14} aria-label="Excluído do PDF" className="panel-item__badge" />
                        ) : null}
                      </button>

                      {here.length > 0 || lock ? (
                        <span className="doc-item__presence">
                          {lock ? (
                            <Lock
                              size={13}
                              className="doc-item__lock"
                              aria-label={`${lock.displayName} está editando este capítulo`}
                            />
                          ) : null}
                          {here.slice(0, 2).map((user) => (
                            <span
                              key={user.sessionKey}
                              className="presence-avatar presence-avatar--xs"
                              style={{ background: user.color }}
                              title={`${user.displayName} está neste capítulo`}
                              aria-label={`${user.displayName} está neste capítulo`}
                            >
                              {presenceInitials(user.displayName)}
                            </span>
                          ))}
                          {here.length > 2 ? (
                            <span
                              className="presence-avatar presence-avatar--xs presence-avatar--more"
                              title={here
                                .slice(2)
                                .map((user) => user.displayName)
                                .join(', ')}
                            >
                              +{here.length - 2}
                            </span>
                          ) : null}
                        </span>
                      ) : null}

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
                            {canWrite ? (
                              <MenuItem
                                icon={<Pencil size={16} />}
                                onSelect={() => {
                                  close();
                                  openRename(chapter);
                                }}
                              >
                                Renomear
                              </MenuItem>
                            ) : null}
                            {canWrite
                              ? (Object.keys(KIND_LABELS) as ChapterKind[]).map((value) => (
                                  <MenuItem
                                    key={value}
                                    icon={kindIcon(value)}
                                    checked={chapter.kind === value}
                                    onSelect={() => {
                                      close();
                                      if (chapter.kind !== value) changeKind(chapter, value);
                                    }}
                                  >
                                    {KIND_LABELS[value]}
                                  </MenuItem>
                                ))
                              : null}
                            {canWrite ? (
                              <MenuItem
                                icon={chapter.included ? <EyeOff size={16} /> : <Check size={16} />}
                                onSelect={() => {
                                  close();
                                  toggleIncluded(chapter);
                                }}
                              >
                                {chapter.included ? 'Excluir do PDF' : 'Incluir no PDF'}
                              </MenuItem>
                            ) : null}
                            {canWrite ? (
                              <MenuItem
                                icon={<Target size={16} />}
                                onSelect={() => {
                                  close();
                                  openGoal(chapter);
                                }}
                              >
                                Definir meta de palavras
                              </MenuItem>
                            ) : null}
                            <MenuItem
                              icon={<History size={16} />}
                              onSelect={() => {
                                close();
                                onOpenHistory(chapter.id);
                              }}
                            >
                              Histórico
                            </MenuItem>
                            {canWrite ? (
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
                            ) : null}
                          </Menu>
                        )}
                      </Popover>
                    </li>
                  );
                })}
              </ul>
            </section>
          );
        })
      )}

      {canWrite ? (
        <div className="panel-footer-actions">
          <Button
            variant="ghost"
            size="sm"
            block
            iconLeft={<FilePlus size={15} />}
            onClick={() => openAdd('appendix')}
          >
            Novo apêndice
          </Button>
          <Button
            variant="ghost"
            size="sm"
            block
            iconLeft={<Paperclip size={15} />}
            onClick={() => openAdd('annex')}
          >
            Novo anexo
          </Button>
        </div>
      ) : null}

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
        <div className="panel-dialog-form">
          <TextField
            label="Título do documento"
            placeholder="Ex.: Fundamentação teórica"
            autoFocus
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            error={formError || undefined}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
              event.preventDefault();
              handleCreate();
            }
            }}
          />
          <Select
            label="Tipo de seção"
            value={kind}
            options={KIND_OPTIONS}
            onChange={(event) => setKind(event.target.value as ChapterKind)}
          />
        </div>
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
            if (event.key === 'Enter') {
              event.preventDefault();
              handleRename();
            }
          }}
        />
      </Dialog>

      <Dialog
        open={goalTarget !== null}
        onClose={() => setGoalTarget(null)}
        title="Meta de palavras"
        info="A barra de progresso aparece sob o documento."
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setGoalTarget(null)}>
              Cancelar
            </Button>
            <Button variant="primary" onClick={handleGoal} loading={updateChapter.isPending}>
              Salvar meta
            </Button>
          </>
        }
      >
        <TextField
          label="Palavras"
          type="number"
          min={0}
          placeholder="Ex.: 3000"
          autoFocus
          value={goalValue}
          onChange={(event) => setGoalValue(event.target.value)}
          error={formError || undefined}
          hint="Deixe em branco para remover a meta."
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault();
              handleGoal();
            }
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
