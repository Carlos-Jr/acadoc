/** Contexto do histórico, consumido pelo indicador, pelo painel e pela lista. */
import { createContext, useContext } from 'react';
import type { ProjectCommit, ProjectRole } from '@editmytex/shared';
import { t } from '@editmytex/shared';

export interface HistoryContextValue {
  projectId: string;
  role: ProjectRole;
  /** Revisores leem o histórico, mas não restauram nem nomeiam pontos. */
  canEdit: boolean;
  /** O painel Histórico está aberto na barra lateral. */
  timelineOpen: boolean;
  openTimeline: () => void;
  closeTimeline: () => void;
  lastCommit: ProjectCommit | null;
  saving: boolean;
  saveFailed: boolean;
  savePoint: (label?: string) => void;
  /** Pontos já carregados, do mais novo para o mais antigo. */
  commits: ProjectCommit[];
  commitsLoading: boolean;
  commitsError: boolean;
  reloadCommits: () => void;
  hasNextPage: boolean;
  loadingMore: boolean;
  loadMore: () => void;
  /** Ponto em visualização; `null` = presente. */
  selectedCommitId: string | null;
  selectCommit: (commitId: string) => void;
  backToPresent: () => void;
  /** Capítulo a destacar ao abrir um ponto (o que estava aberto no editor). */
  focusChapterId: string | null;
  /** Recarrega projeto, capítulos e histórico depois de uma restauração. */
  afterRestore: () => Promise<void>;
}

export const HistoryContext = createContext<HistoryContextValue | null>(null);

export function useHistory(): HistoryContextValue {
  const context = useContext(HistoryContext);
  if (!context) {
    throw new Error(t('O histórico precisa estar dentro de HistoryProvider.'));
  }
  return context;
}
