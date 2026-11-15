/** Contexto do histórico, consumido pelo indicador e pelos painéis. */
import { createContext, useContext } from 'react';
import type { ProjectCommit, ProjectRole } from '@acadoc/shared';

export interface HistoryContextValue {
  projectId: string;
  role: ProjectRole;
  /** Revisores leem o histórico, mas não restauram nem nomeiam pontos. */
  canEdit: boolean;
  timelineOpen: boolean;
  openTimeline: () => void;
  closeTimeline: () => void;
  lastCommit: ProjectCommit | null;
  saving: boolean;
  saveFailed: boolean;
  savePoint: (label?: string) => void;
}

export const HistoryContext = createContext<HistoryContextValue | null>(null);

export function useHistory(): HistoryContextValue {
  const context = useContext(HistoryContext);
  if (!context) {
    throw new Error('O histórico precisa estar dentro de HistoryProvider.');
  }
  return context;
}
