/**
 * Projeto no momento de um ponto do histórico, em modo somente leitura.
 *
 * Mostra a faixa "Visualizando … — somente leitura", a lista de capítulos
 * daquele ponto, o conteúdo renderizado e, opcionalmente, as diferenças por
 * palavra em relação ao projeto atual.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Bookmark,
  ChevronLeft,
  ChevronRight,
  Copy,
  Eye,
  History,
  RotateCcw,
} from 'lucide-react';
import {
  DOCUMENT_TERMS,
  EMPTY_DOC,
  type ChapterKind,
  type ProjectCommit,
  type SnapshotChapter,
} from '@acadoc/shared';
import { errorMessage } from '../api/client';
import { useChapters } from '../api/hooks';
import { queryKeys } from '../api/keys';
import { Button, ConfirmDialog, Dialog, TextField, Toggle, useToast } from '../ui';
import { commitsApi, fetchCurrentChapter, historyKeys } from './api';
import { docToPlainText, diffWords, compareChapters } from './diff';
import { ReadOnlyDocument } from './ReadOnlyDocument';
import { formatSnapshotStamp } from './summary';

const KIND_LABELS: Record<ChapterKind, string> = {
  chapter: 'Capítulo',
  appendix: 'Apêndice',
  annex: 'Anexo',
};

export interface SnapshotViewProps {
  projectId: string;
  commitId: string;
  commits: ProjectCommit[];
  canEdit: boolean;
  focusChapterId: string | null;
  timelineOpen: boolean;
  onOpenTimeline: () => void;
  onNavigate: (commitId: string) => void;
  onBack: () => void;
  onRestored: () => Promise<void>;
}

type ConfirmScope = 'chapter' | 'project';

export function SnapshotView({
  projectId,
  commitId,
  commits,
  canEdit,
  focusChapterId,
  timelineOpen,
  onOpenTimeline,
  onNavigate,
  onBack,
  onRestored,
}: SnapshotViewProps) {
  const client = useQueryClient();
  const navigate = useNavigate();
  const { push } = useToast();

  const [chapterId, setChapterId] = useState<string | null>(focusChapterId);
  const [showDiff, setShowDiff] = useState(false);
  const [confirm, setConfirm] = useState<ConfirmScope | null>(null);
  const [renameOpen, setRenameOpen] = useState(false);
  const [renameValue, setRenameValue] = useState('');
  const [forkOpen, setForkOpen] = useState(false);
  const [forkTitle, setForkTitle] = useState('');
  const [busy, setBusy] = useState(false);

  const closeConfirm = useCallback(() => setConfirm(null), []);
  const closeRename = useCallback(() => setRenameOpen(false), []);
  const closeFork = useCallback(() => setForkOpen(false), []);

  const snapshotQuery = useQuery({
    queryKey: historyKeys.snapshot(projectId, commitId),
    queryFn: () => commitsApi.snapshot(projectId, commitId).then((result) => result.snapshot),
  });
  const snapshot = snapshotQuery.data;

  const chapters = useMemo<SnapshotChapter[]>(
    () => [...(snapshot?.chapters ?? [])].sort((a, b) => a.position - b.position),
    [snapshot],
  );

  useEffect(() => {
    if (!snapshot) return;
    setChapterId((current) => {
      if (current && snapshot.chapters.some((chapter) => chapter.id === current)) return current;
      const focused = focusChapterId
        ? snapshot.chapters.find((chapter) => chapter.id === focusChapterId)
        : undefined;
      return focused?.id ?? chapters[0]?.id ?? null;
    });
  }, [snapshot, focusChapterId, chapters]);

  const chapterQuery = useQuery({
    queryKey: historyKeys.snapshotChapter(projectId, commitId, chapterId ?? ''),
    queryFn: () =>
      commitsApi.chapter(projectId, commitId, chapterId ?? '').then((result) => result.chapter),
    enabled: Boolean(chapterId),
  });
  const snapshotChapter = chapterQuery.data;

  const currentChaptersQuery = useChapters(projectId);
  const comparison = useMemo(
    () =>
      compareChapters(
        chapters.map((chapter) => ({ id: chapter.id, title: chapter.title })),
        currentChaptersQuery.data ?? [],
      ),
    [chapters, currentChaptersQuery.data],
  );

  const currentChapterQuery = useQuery({
    queryKey: historyKeys.currentChapter(projectId, chapterId ?? ''),
    queryFn: () => fetchCurrentChapter(projectId, chapterId ?? ''),
    enabled: showDiff && Boolean(chapterId),
  });

  const diffSegments = useMemo(() => {
    if (!showDiff || !snapshotChapter) return null;
    const before = docToPlainText(snapshotChapter.content ?? EMPTY_DOC);
    const after = currentChapterQuery.data
      ? docToPlainText(currentChapterQuery.data.content)
      : '';
    return diffWords(before, after);
  }, [showDiff, snapshotChapter, currentChapterQuery.data]);

  const commit = snapshot?.commit ?? commits.find((item) => item.id === commitId) ?? null;
  const stamp = commit ? formatSnapshotStamp(commit.createdAt) : '';

  const index = commits.findIndex((item) => item.id === commitId);
  const olderId = index >= 0 ? commits[index + 1]?.id : undefined;
  const newerId = index > 0 ? commits[index - 1]?.id : undefined;

  const selectedTitle =
    chapters.find((chapter) => chapter.id === chapterId)?.title ?? 'Capítulo';

  const openRename = () => {
    setRenameValue(commit?.label ?? '');
    setRenameOpen(true);
  };

  const openFork = () => {
    setForkTitle(snapshot ? `${snapshot.title} (${stamp})` : '');
    setForkOpen(true);
  };

  const handleRestore = async (scope: ConfirmScope) => {
    setBusy(true);
    try {
      const chapterIds = scope === 'chapter' && chapterId ? [chapterId] : undefined;
      const result = await commitsApi.restore(projectId, commitId, chapterIds);
      // O ponto de segurança guarda o estado atual; nomeá-lo deixa o desfazer explícito.
      if (result.commit && result.commit.trigger === 'restore' && !result.commit.label) {
        try {
          await commitsApi.rename(projectId, result.commit.id, 'Antes da restauração');
        } catch {
          // Sem nome o ponto continua existindo; o aviso abaixo segue verdadeiro.
        }
      }
      setConfirm(null);
      await onRestored();
      push(
        "Restaurado. Para desfazer, restaure o ponto 'Antes da restauração'.",
        'success',
      );
    } catch (error) {
      push(errorMessage(error, 'Não foi possível restaurar este ponto.'), 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleRename = async (label: string | null) => {
    setBusy(true);
    try {
      await commitsApi.rename(projectId, commitId, label);
      await client.invalidateQueries({ queryKey: historyKeys.all(projectId) });
      push(label ? 'Ponto nomeado.' : 'Nome do ponto removido.', 'success');
      setRenameOpen(false);
    } catch (error) {
      push(errorMessage(error, 'Não foi possível nomear o ponto.'), 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleFork = async () => {
    if (!snapshot) return;
    setBusy(true);
    try {
      const result = await commitsApi.fork(projectId, commitId, forkTitle.trim() || snapshot.title);
      await client.invalidateQueries({ queryKey: queryKeys.projects });
      setForkOpen(false);
      navigate(`/projeto/${result.project.id}`);
    } catch (error) {
      push(errorMessage(error, 'Não foi possível criar o projeto.'), 'error');
    } finally {
      setBusy(false);
    }
  };

  const dialogOpen = Boolean(confirm) || renameOpen || forkOpen;

  const handleKeyDown = useCallback(
    (event: KeyboardEvent) => {
      if (dialogOpen) return;
      const target = event.target as HTMLElement | null;
      const tag = target?.tagName ?? '';
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      if (event.key === 'ArrowLeft' && olderId) {
        event.preventDefault();
        onNavigate(olderId);
      } else if (event.key === 'ArrowRight' && newerId) {
        event.preventDefault();
        onNavigate(newerId);
      } else if (event.key === 'Escape') {
        event.preventDefault();
        onBack();
      }
    },
    [dialogOpen, newerId, olderId, onBack, onNavigate],
  );

  useEffect(() => {
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [handleKeyDown]);

  const settings = snapshot?.settings;
  const terms = DOCUMENT_TERMS[settings?.language === 'en' ? 'en' : 'pt-BR'];

  return (
    <div
      className={['history-view', timelineOpen ? 'history-view--with-drawer' : '']
        .filter(Boolean)
        .join(' ')}
      role="region"
      aria-label="Projeto no ponto selecionado"
    >
      <header className="history-view__bar">
        <span className="history-view__stamp">
          <Eye size={15} aria-hidden="true" />
          <span>
            Visualizando {stamp || 'o ponto selecionado'} — somente leitura
          </span>
        </span>
        {commit?.label ? <span className="history-badge">{commit.label}</span> : null}

        <div className="history-view__nav" aria-label="Navegação entre pontos">
          <Button
            variant="ghost"
            size="sm"
            aria-label="Ponto anterior"
            disabled={!olderId}
            onClick={() => olderId && onNavigate(olderId)}
            iconLeft={<ChevronLeft size={16} />}
          >
            Anterior
          </Button>
          <span className="history-view__position">
            {index >= 0 ? `${index + 1} de ${commits.length}` : ''}
          </span>
          <Button
            variant="ghost"
            size="sm"
            aria-label="Próximo ponto"
            disabled={!newerId}
            onClick={() => newerId && onNavigate(newerId)}
            iconRight={<ChevronRight size={16} />}
          >
            Próximo
          </Button>
        </div>

        <div className="history-view__bar-actions">
          {!timelineOpen ? (
            <Button
              variant="ghost"
              size="sm"
              iconLeft={<History size={15} />}
              onClick={onOpenTimeline}
            >
              Ver linha do tempo
            </Button>
          ) : null}
          <Button variant="primary" size="sm" onClick={onBack}>
            Voltar ao presente
          </Button>
        </div>
      </header>

      <div className="history-view__actions">
        <Toggle
          label="Mostrar diferenças com o atual"
          checked={showDiff}
          onChange={setShowDiff}
        />
        <div className="history-view__buttons">
          {canEdit ? (
            <Button
              variant="outline"
              size="sm"
              iconLeft={<RotateCcw size={15} />}
              disabled={busy || !chapterId || !snapshot}
              onClick={() => setConfirm('chapter')}
            >
              Restaurar este capítulo
            </Button>
          ) : null}
          {canEdit ? (
            <Button
              variant="outline"
              size="sm"
              iconLeft={<RotateCcw size={15} />}
              disabled={busy || !snapshot}
              onClick={() => setConfirm('project')}
            >
              Restaurar projeto inteiro
            </Button>
          ) : null}
          {canEdit ? (
            <Button
              variant="ghost"
              size="sm"
              iconLeft={<Bookmark size={15} />}
              disabled={busy || !snapshot}
              onClick={openRename}
            >
              Nomear ponto
            </Button>
          ) : null}
          <Button
            variant="ghost"
            size="sm"
            iconLeft={<Copy size={15} />}
            disabled={busy || !snapshot}
            onClick={openFork}
          >
            Criar projeto a partir daqui
          </Button>
        </div>
      </div>

      <div className="history-view__body">
        <nav className="history-view__chapters" aria-label="Capítulos neste ponto">
          {snapshotQuery.isLoading ? (
            <p className="history-view__state">Carregando ponto…</p>
          ) : snapshotQuery.isError ? (
            <div className="history-view__state">
              <p>Não foi possível abrir este ponto.</p>
              <Button variant="outline" size="sm" onClick={() => void snapshotQuery.refetch()}>
                Tentar novamente
              </Button>
            </div>
          ) : chapters.length === 0 ? (
            <p className="history-view__state">Este ponto não tem capítulos.</p>
          ) : (
            <ul className="history-chapters">
              {chapters.map((chapter) => {
                const removed = comparison.removedIds.has(chapter.id);
                return (
                  <li key={chapter.id}>
                    <button
                      type="button"
                      className={[
                        'history-chapter',
                        chapter.id === chapterId ? 'history-chapter--active' : '',
                        removed ? 'history-chapter--removed' : '',
                      ]
                        .filter(Boolean)
                        .join(' ')}
                      onClick={() => setChapterId(chapter.id)}
                      aria-current={chapter.id === chapterId || undefined}
                    >
                      <span className="history-chapter__title">{chapter.title}</span>
                      <span className="history-chapter__meta">
                        {KIND_LABELS[chapter.kind]}
                        {chapter.included ? '' : ' · fora do PDF'}
                      </span>
                      {removed ? (
                        <span className="history-chapter__badge">removido depois</span>
                      ) : null}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}

          {showDiff && comparison.addedLater.length > 0 ? (
            <div className="history-added-later">
              <h3>Criados depois deste ponto</h3>
              <ul>
                {comparison.addedLater.map((chapter) => (
                  <li key={chapter.id}>{chapter.title}</li>
                ))}
              </ul>
            </div>
          ) : null}
        </nav>

        <section className="history-view__content" aria-label="Conteúdo do capítulo neste ponto">
          <div className="history-paper">
            {!chapterId ? (
              <p className="history-view__state">Este ponto não tem capítulos.</p>
            ) : chapterQuery.isLoading ? (
              <p className="history-view__state">Carregando capítulo…</p>
            ) : chapterQuery.isError || !snapshotChapter ? (
              <div className="history-view__state">
                <p>Não foi possível carregar este capítulo.</p>
                <Button variant="outline" size="sm" onClick={() => void chapterQuery.refetch()}>
                  Tentar novamente
                </Button>
              </div>
            ) : (
              <>
                <header className="history-paper__header">
                  <span className="history-paper__kind">
                    {KIND_LABELS[snapshotChapter.kind]}
                  </span>
                  <h1>{snapshotChapter.title}</h1>
                </header>

                {showDiff ? (
                  <div className="history-diff-wrap">
                    <div className="history-diff-legend" aria-hidden="true">
                      <span className="history-diff__legend-removed">removido</span>
                      <span className="history-diff__legend-added">adicionado</span>
                    </div>
                    {currentChapterQuery.isLoading ? (
                      <p className="history-view__state">Comparando com o atual…</p>
                    ) : (
                      <div className="history-diff" aria-label="Diferenças com o atual">
                        {diffSegments && diffSegments.length > 0 ? (
                          diffSegments.map((segment, segmentIndex) =>
                            segment.type === 'equal' ? (
                              <span key={segmentIndex}>{segment.text}</span>
                            ) : segment.type === 'removed' ? (
                              <del key={segmentIndex} className="history-diff__removed">
                                {segment.text}
                              </del>
                            ) : (
                              <ins key={segmentIndex} className="history-diff__added">
                                {segment.text}
                              </ins>
                            ),
                          )
                        ) : (
                          <p className="history-view__state">
                            {currentChapterQuery.data
                              ? 'Sem diferenças neste capítulo.'
                              : 'Este capítulo não existe mais no projeto atual.'}
                          </p>
                        )}
                      </div>
                    )}
                    {!currentChapterQuery.data && !currentChapterQuery.isLoading ? (
                      <p className="history-diff-note">
                        Este capítulo foi removido do projeto atual; todo o texto aparece como
                        removido.
                      </p>
                    ) : null}
                  </div>
                ) : (
                  <ReadOnlyDocument
                    projectId={projectId}
                    content={snapshotChapter.content ?? EMPTY_DOC}
                    hideLeadingHeading
                    bib={snapshot?.bib ?? []}
                    acronyms={snapshot?.acronyms ?? []}
                    style={settings?.citationStyle ?? 'abnt'}
                    terms={terms}
                  />
                )}
              </>
            )}
          </div>
        </section>
      </div>

      <ConfirmDialog
        open={confirm === 'chapter'}
        title="Restaurar este capítulo?"
        message={`O conteúdo de "${selectedTitle}" volta para ${stamp}. O estado atual vira um ponto e pode ser recuperado depois.`}
        confirmLabel="Restaurar capítulo"
        loading={busy}
        onConfirm={() => void handleRestore('chapter')}
        onClose={closeConfirm}
      />

      <ConfirmDialog
        open={confirm === 'project'}
        title="Restaurar o projeto inteiro?"
        message={`Todos os capítulos, as configurações e a bibliografia voltam para ${stamp}. O estado atual vira o ponto "Antes da restauração" e pode ser recuperado depois.`}
        confirmLabel="Restaurar projeto"
        loading={busy}
        onConfirm={() => void handleRestore('project')}
        onClose={closeConfirm}
      />

      <Dialog
        open={renameOpen}
        onClose={closeRename}
        title="Nomear ponto"
        description="Pontos nomeados nunca são removidos automaticamente."
        size="sm"
        footer={
          <>
            {commit?.label ? (
              <Button
                variant="ghost"
                onClick={() => void handleRename(null)}
                disabled={busy}
                className="history-dialog__spacer"
              >
                Remover nome
              </Button>
            ) : null}
            <Button variant="ghost" onClick={closeRename}>
              Cancelar
            </Button>
            <Button
              variant="primary"
              onClick={() => void handleRename(renameValue.trim() || null)}
              loading={busy}
            >
              Salvar nome
            </Button>
          </>
        }
      >
        <TextField
          label="Nome do ponto"
          placeholder="Versão enviada ao orientador"
          value={renameValue}
          onChange={(event) => setRenameValue(event.target.value)}
          maxLength={80}
          autoFocus
        />
      </Dialog>

      <Dialog
        open={forkOpen}
        onClose={closeFork}
        title="Criar projeto a partir daqui"
        description="Um novo projeto é criado com os capítulos, as configurações e a bibliografia deste ponto. O projeto atual não muda."
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={closeFork}>
              Cancelar
            </Button>
            <Button variant="primary" onClick={() => void handleFork()} loading={busy}>
              Criar projeto
            </Button>
          </>
        }
      >
        <TextField
          label="Título do novo projeto"
          value={forkTitle}
          onChange={(event) => setForkTitle(event.target.value)}
          maxLength={120}
          autoFocus
        />
      </Dialog>
    </div>
  );
}
