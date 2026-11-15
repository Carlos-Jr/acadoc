/**
 * Provedor do histórico do projeto.
 *
 * Mantém os pontos automáticos (pausa, troca de capítulo, saída da página e
 * antes do PDF), a linha do tempo e a visualização de um ponto em modo somente
 * leitura. O editor continua sendo montado como `children`; ao abrir um ponto,
 * ele é desmontado para que nenhum salvamento automático desfaça a restauração.
 */
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import type { ProjectCommit, ProjectRole } from '@acadoc/shared';
import { useProject } from '../api/hooks';
import { commitsApi, historyKeys } from './api';
import { HistoryContext, type HistoryContextValue } from './context';
import { HISTORY_EVENTS } from './events';
import { HistoryTimeline } from './HistoryTimeline';
import { SnapshotView } from './SnapshotView';
import { useAutoCommits } from './useAutoCommits';
import './history.css';

const PAGE_SIZE = 50;

export interface HistoryProviderProps {
  projectId: string;
  activeChapterId: string | null;
  /** Papel do usuário no projeto; sem ele, o papel vem de GET /projects/:id. */
  role?: ProjectRole;
  children?: ReactNode;
}

export function HistoryProvider({
  projectId,
  activeChapterId,
  role: roleProp,
  children,
}: HistoryProviderProps) {
  const projectQuery = useProject(projectId);
  const client = useQueryClient();
  const role = roleProp ?? projectQuery.data?.role ?? 'owner';
  const canEdit = role !== 'reviewer';

  const [timelineOpen, setTimelineOpen] = useState(false);
  const [selectedCommitId, setSelectedCommitId] = useState<string | null>(null);
  const [focusChapterId, setFocusChapterId] = useState<string | null>(null);
  const [lastCommit, setLastCommit] = useState<ProjectCommit | null>(null);

  useEffect(() => {
    setLastCommit(null);
    setSelectedCommitId(null);
    setTimelineOpen(false);
    setFocusChapterId(null);
  }, [projectId]);

  const commitsQuery = useInfiniteQuery({
    queryKey: historyKeys.commits(projectId),
    queryFn: ({ pageParam }) =>
      commitsApi.list(projectId, { before: pageParam, limit: PAGE_SIZE }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (lastPage) =>
      lastPage.commits.length < PAGE_SIZE
        ? undefined
        : lastPage.commits[lastPage.commits.length - 1]?.createdAt,
    enabled: Boolean(projectId),
  });

  const commits = useMemo(
    () => (commitsQuery.data?.pages ?? []).flatMap((page) => page.commits),
    [commitsQuery.data],
  );

  useEffect(() => {
    const newest = commits[0];
    if (!newest) return;
    setLastCommit((current) => {
      if (!current) return newest;
      return new Date(current.createdAt).getTime() >= new Date(newest.createdAt).getTime()
        ? current
        : newest;
    });
  }, [commits]);

  const handleCommit = useCallback(
    (commit: ProjectCommit) => {
      setLastCommit(commit);
      void client.invalidateQueries({ queryKey: historyKeys.all(projectId) });
    },
    [client, projectId],
  );

  const auto = useAutoCommits({
    projectId,
    activeChapterId,
    enabled: canEdit,
    onCommit: handleCommit,
  });

  const openTimeline = useCallback(() => setTimelineOpen(true), []);
  const closeTimeline = useCallback(() => setTimelineOpen(false), []);

  useEffect(() => {
    const handleOpen = (event: Event) => {
      const detail = (event as CustomEvent<{ chapterId?: string } | undefined>).detail;
      setFocusChapterId(detail?.chapterId ?? null);
      setTimelineOpen(true);
    };
    window.addEventListener(HISTORY_EVENTS.open, handleOpen);
    return () => window.removeEventListener(HISTORY_EVENTS.open, handleOpen);
  }, []);

  useEffect(() => {
    const handleShortcut = (event: KeyboardEvent) => {
      if (!event.ctrlKey || !event.altKey || event.key.toLowerCase() !== 'h') return;
      event.preventDefault();
      setTimelineOpen((open) => !open);
    };
    document.addEventListener('keydown', handleShortcut);
    return () => document.removeEventListener('keydown', handleShortcut);
  }, []);

  const { hasNextPage, isFetchingNextPage, fetchNextPage, refetch } = commitsQuery;
  const loadMore = useCallback(() => {
    if (hasNextPage && !isFetchingNextPage) void fetchNextPage();
  }, [fetchNextPage, hasNextPage, isFetchingNextPage]);

  const handleSelect = useCallback((commitId: string) => {
    setSelectedCommitId(commitId);
  }, []);

  const handleBack = useCallback(() => {
    setSelectedCommitId(null);
  }, []);

  const handleRestored = useCallback(async () => {
    // Recarrega projeto, capítulos, imagens e bibliografia antes de qualquer
    // remontagem do editor.
    await client.invalidateQueries({ queryKey: ['project', projectId], refetchType: 'all' });
    void client.invalidateQueries({ queryKey: historyKeys.all(projectId) });
    void client.invalidateQueries({ queryKey: ['projects'] });
    // A visualização do ponto continua aberta: o usuário compara o resultado e
    // volta ao presente pelo botão próprio, quando o editor é remontado já com
    // os dados restaurados.
    window.dispatchEvent(
      new CustomEvent(HISTORY_EVENTS.restored, { detail: { projectId } }),
    );
  }, [client, projectId]);

  const value = useMemo<HistoryContextValue>(
    () => ({
      projectId,
      role,
      canEdit,
      timelineOpen,
      openTimeline,
      closeTimeline,
      lastCommit,
      saving: auto.saving,
      saveFailed: auto.failed,
      savePoint: auto.saveNow,
    }),
    [
      auto.failed,
      auto.saveNow,
      auto.saving,
      canEdit,
      closeTimeline,
      lastCommit,
      openTimeline,
      projectId,
      role,
      timelineOpen,
    ],
  );

  return (
    <HistoryContext.Provider value={value}>
      {selectedCommitId ? (
        <SnapshotView
          projectId={projectId}
          commitId={selectedCommitId}
          commits={commits}
          canEdit={canEdit}
          focusChapterId={focusChapterId}
          timelineOpen={timelineOpen}
          onOpenTimeline={openTimeline}
          onNavigate={handleSelect}
          onBack={handleBack}
          onRestored={handleRestored}
        />
      ) : (
        children
      )}

      {timelineOpen ? (
        <HistoryTimeline
          commits={commits}
          loading={commitsQuery.isLoading}
          error={commitsQuery.isError}
          onRetry={() => void refetch()}
          hasNextPage={Boolean(hasNextPage)}
          loadingMore={isFetchingNextPage}
          onLoadMore={loadMore}
          selectedCommitId={selectedCommitId}
          onSelect={handleSelect}
          onClose={closeTimeline}
          canEdit={canEdit}
          onSavePoint={auto.saveNow}
          saving={auto.saving}
        />
      ) : null}
    </HistoryContext.Provider>
  );
}
