// Histórico do projeto (pontos de salvamento automáticos e linha do tempo).
// O layout do editor monta <HistoryProvider> e abre a linha do tempo com o evento 'acadoc:open-history'.
import type { ComponentType, ReactNode } from 'react';

export interface HistoryProviderProps { projectId: string; activeChapterId: string | null; children?: ReactNode }

/** Responsável pelos pontos automáticos; null enquanto o módulo não estiver disponível. */
export const HistoryProvider: ComponentType<HistoryProviderProps> | null = null;
