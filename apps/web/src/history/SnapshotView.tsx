/**
 * Projeto no momento de um ponto do histórico, em modo somente leitura.
 *
 * Mostra a faixa "Visualizando … — somente leitura", a lista de capítulos
 * daquele ponto, o conteúdo renderizado e, opcionalmente, as diferenças por
 * palavra em relação ao projeto atual. A lista de pontos e as ações sobre o
 * ponto ficam no painel Histórico, à esquerda.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Bookmark,
  ChevronLeft,
  ChevronRight,
  Eye,
  RotateCcw,
} from 'lucide-react';
import {
  t,
  DOCUMENT_TERMS,
  EMPTY_DOC,
  type ChapterKind,
  type ProjectCommit,
  type SnapshotChapter,
} from '@editmytex/shared';
import { errorMessage } from '../api/client';
import { useChapters } from '../api/hooks';
import { Button, ConfirmDialog, Toggle, useToast } from '../ui';
import { commitsApi, fetchCurrentChapter, historyKeys } from './api';
import { docToPlainText, diffWords, compareChapters } from './diff';
import { ReadOnlyDocument } from './ReadOnlyDocument';
import { formatSnapshotStamp } from './summary';

const KIND_LABELS: Record<ChapterKind, string> = {
  chapter: t('Capítulo'),
  appendix: t('Apêndice'),
  annex: t('Anexo'),
};

export interface SnapshotViewProps {
  projectId: string;
  commitId: string;
  commits: ProjectCommit[];
  canEdit: boolean;
  focusChapterId: string | null;
  onNavigate: (commitId: string) => void;
  onBack: () => void;
  onRestored: () => Promise<void>;
}

export function SnapshotView({
  projectId,
  commitId,
  commits,
  canEdit,
  focusChapterId,
  onNavigate,
  onBack,
  onRestored,
}: SnapshotViewProps) {
  const { push } = useToast();

  const [chapterId, setChapterId] = useState<string | null>(focusChapterId);
  const [showDiff, setShowDiff] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const closeConfirm = useCallback(() => setConfirmOpen(false), []);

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
    chapters.find((chapter) => chapter.id === chapterId)?.title ?? t('Capítulo');

  const handleRestoreChapter = async () => {
    if (!chapterId) return;
    setBusy(true);
    try {
      const result = await commitsApi.restore(projectId, commitId, [chapterId]);
      // O ponto de segurança guarda o estado atual; nomeá-lo deixa o desfazer explícito.
      if (result.commit && result.commit.trigger === 'restore' && !result.commit.label) {
        try {
          await commitsApi.rename(projectId, result.commit.id, t('Antes da restauração'));
        } catch {
          // Sem nome o ponto continua existindo; o aviso abaixo segue verdadeiro.
        }
      }
      setConfirmOpen(false);
      await onRestored();
      push(
        t('Restaurado. Para desfazer, restaure o ponto \'Antes da restauração\'.'),
        'success',
      );
    } catch (error) {
      push(errorMessage(error, t('Não foi possível restaurar este ponto.')), 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleKeyDown = useCallback(
    (event: KeyboardEvent) => {
      if (confirmOpen) return;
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
    [confirmOpen, newerId, olderId, onBack, onNavigate],
  );

  useEffect(() => {
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [handleKeyDown]);

  const settings = snapshot?.settings;
  const terms = DOCUMENT_TERMS[settings?.language === 'en' ? 'en' : 'pt-BR'];

  return (
    <div
      className="history-view"
      role="region"
      aria-label={t('Projeto no ponto selecionado')}
    >
      <header className="history-view__bar">
        <span className="history-view__stamp">
          <Eye size={15} aria-hidden="true" />
          <span>
            {t('Visualizando')} {stamp || t('o ponto selecionado')} {t('— somente leitura')}
          </span>
        </span>
        {commit?.label ? (
          <span className="history-badge">
            <Bookmark size={11} aria-hidden="true" />
            {commit.label}
          </span>
        ) : null}

        <div className="history-view__nav" aria-label={t('Navegação entre pontos')}>
          <Button
            variant="ghost"
            size="sm"
            aria-label={t('Ponto anterior')}
            disabled={!olderId}
            onClick={() => olderId && onNavigate(olderId)}
            iconLeft={<ChevronLeft size={16} />}
          >
            {t('Anterior')}
          </Button>
          <span className="history-view__position">
            {index >= 0 ? t('{0} de {length}', { 0: index + 1, length: commits.length }) : ''}
          </span>
          <Button
            variant="ghost"
            size="sm"
            aria-label={t('Próximo ponto')}
            disabled={!newerId}
            onClick={() => newerId && onNavigate(newerId)}
            iconRight={<ChevronRight size={16} />}
          >
            {t('Próximo')}
          </Button>
        </div>

        <div className="history-view__bar-actions">
          <Button variant="primary" size="sm" onClick={onBack}>
            {t('Voltar ao presente')}
          </Button>
        </div>
      </header>

      <div className="history-view__actions">
        <Toggle
          label={t('Mostrar diferenças com o atual')}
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
              onClick={() => setConfirmOpen(true)}
            >
              {t('Restaurar este capítulo')}
            </Button>
          ) : null}
        </div>
      </div>

      <div className="history-view__body">
        <nav className="history-view__chapters" aria-label={t('Capítulos neste ponto')}>
          {snapshotQuery.isLoading ? (
            <p className="history-view__state">{t('Carregando ponto…')}</p>
          ) : snapshotQuery.isError ? (
            <div className="history-view__state">
              <p>{t('Não foi possível abrir este ponto.')}</p>
              <Button variant="outline" size="sm" onClick={() => void snapshotQuery.refetch()}>
                {t('Tentar novamente')}
              </Button>
            </div>
          ) : chapters.length === 0 ? (
            <p className="history-view__state">{t('Este ponto não tem capítulos.')}</p>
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
                        {chapter.included ? '' : t(' · fora do PDF')}
                      </span>
                      {removed ? (
                        <span className="history-chapter__badge">{t('removido depois')}</span>
                      ) : null}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}

          {showDiff && comparison.addedLater.length > 0 ? (
            <div className="history-added-later">
              <h3>{t('Criados depois deste ponto')}</h3>
              <ul>
                {comparison.addedLater.map((chapter) => (
                  <li key={chapter.id}>{chapter.title}</li>
                ))}
              </ul>
            </div>
          ) : null}
        </nav>

        <section className="history-view__content" aria-label={t('Conteúdo do capítulo neste ponto')}>
          <div className="history-paper">
            {!chapterId ? (
              <p className="history-view__state">{t('Este ponto não tem capítulos.')}</p>
            ) : chapterQuery.isLoading ? (
              <p className="history-view__state">{t('Carregando capítulo…')}</p>
            ) : chapterQuery.isError || !snapshotChapter ? (
              <div className="history-view__state">
                <p>{t('Não foi possível carregar este capítulo.')}</p>
                <Button variant="outline" size="sm" onClick={() => void chapterQuery.refetch()}>
                  {t('Tentar novamente')}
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
                      <span className="history-diff__legend-removed">{t('removido')}</span>
                      <span className="history-diff__legend-added">{t('adicionado')}</span>
                    </div>
                    {currentChapterQuery.isLoading ? (
                      <p className="history-view__state">{t('Comparando com o atual…')}</p>
                    ) : (
                      <div className="history-diff" aria-label={t('Diferenças com o atual')}>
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
                              ? t('Sem diferenças neste capítulo.')
                              : t('Este capítulo não existe mais no projeto atual.')}
                          </p>
                        )}
                      </div>
                    )}
                    {!currentChapterQuery.data && !currentChapterQuery.isLoading ? (
                      <p className="history-diff-note">
                        {t('Este capítulo foi removido do projeto atual; todo o texto aparece como removido.')}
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
        open={confirmOpen}
        title={t('Restaurar este capítulo?')}
        message={t('O conteúdo de "{selectedTitle}" volta para {stamp}. O estado atual vira um ponto e pode ser recuperado depois.', { selectedTitle, stamp })}
        confirmLabel={t('Restaurar capítulo')}
        loading={busy}
        onConfirm={() => void handleRestoreChapter()}
        onClose={closeConfirm}
      />
    </div>
  );
}
