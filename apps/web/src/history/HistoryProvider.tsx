/**
 * Provedor do histórico do projeto.
 *
 * Mantém os pontos automáticos (pausa, troca de capítulo, saída da página e
 * antes do PDF), a lista de pontos e o ponto em visualização. A lista aparece
 * no painel Histórico da barra lateral; o ponto escolhido substitui o editor
 * na área central (`HistorySnapshot`, montado pela página do projeto).
 *
 * O editor continua sendo montado como `children`; ao abrir um ponto, ele é
 * desmontado pela página para que nenhum salvamento automático desfaça a
 * restauração.
 */
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import type { ProjectCommit, ProjectRole } from '@editmytex/shared';
import { useProject } from '../api/hooks';
import { isPanelVisible, useUiStore } from '../sidebar/uiStore';
import { commitsApi, historyKeys } from './api';
import { HistoryContext, type HistoryContextValue } from './context';
import { HISTORY_EVENTS } from './events';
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

  const activePanel = useUiStore((state) => state.activePanel);
  const collapsed = useUiStore((state) => state.collapsed);
  const openPanel = useUiStore((state) => state.openPanel);
  const closePanel = useUiStore((state) => state.closePanel);
  const timelineOpen = activePanel === 'history' && isPanelVisible({ activePanel, collapsed });

  const [selectedCommitId, setSelectedCommitId] = useState<string | null>(null);
  const [focusChapterId, setFocusChapterId] = useState<string | null>(null);
  const [lastCommit, setLastCommit] = useState<ProjectCommit | null>(null);

  useEffect(() => {
    setLastCommit(null);
    setSelectedCommitId(null);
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

  const openTimeline = useCallback(() => openPanel('history'), [openPanel]);
  const closeTimeline = useCallback(() => closePanel(), [closePanel]);

  useEffect(() => {
    const handleOpen = (event: Event) => {
      const detail = (event as CustomEvent<{ chapterId?: string } | undefined>).detail;
      setFocusChapterId(detail?.chapterId ?? null);
      openPanel('history');
    };
    window.addEventListener(HISTORY_EVENTS.open, handleOpen);
    return () => window.removeEventListener(HISTORY_EVENTS.open, handleOpen);
  }, [openPanel]);

  useEffect(() => {
    const handleShortcut = (event: KeyboardEvent) => {
      if (!event.ctrlKey || !event.altKey || event.key.toLowerCase() !== 'h') return;
      event.preventDefault();
      const state = useUiStore.getState();
      if (state.activePanel === 'history' && !state.collapsed) state.closePanel();
      else state.openPanel('history');
    };
    document.addEventListener('keydown', handleShortcut);
    return () => document.removeEventListener('keydown', handleShortcut);
  }, []);

  const { hasNextPage, isFetchingNextPage, fetchNextPage, refetch } = commitsQuery;
  const loadMore = useCallback(() => {
    if (hasNextPage && !isFetchingNextPage) void fetchNextPage();
  }, [fetchNextPage, hasNextPage, isFetchingNextPage]);

  const reloadCommits = useCallback(() => {
    void refetch();
  }, [refetch]);

  const selectCommit = useCallback((commitId: string) => {
    setSelectedCommitId(commitId);
  }, []);

  const backToPresent = useCallback(() => {
    setSelectedCommitId(null);
  }, []);

  const afterRestore = useCallback(async () => {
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
      commits,
      commitsLoading: commitsQuery.isLoading,
      commitsError: commitsQuery.isError,
      reloadCommits,
      hasNextPage: Boolean(hasNextPage),
      loadingMore: isFetchingNextPage,
      loadMore,
      selectedCommitId,
      selectCommit,
      backToPresent,
      focusChapterId,
      afterRestore,
    }),
    [
      afterRestore,
      auto.failed,
      auto.saveNow,
      auto.saving,
      backToPresent,
      canEdit,
      closeTimeline,
      commits,
      commitsQuery.isError,
      commitsQuery.isLoading,
      focusChapterId,
      hasNextPage,
      isFetchingNextPage,
      lastCommit,
      loadMore,
      openTimeline,
      projectId,
      reloadCommits,
      role,
      selectCommit,
      selectedCommitId,
      timelineOpen,
    ],
  );

  return <HistoryContext.Provider value={value}>{children}</HistoryContext.Provider>;
}
