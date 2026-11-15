// Histórico do projeto (pontos de salvamento automáticos e linha do tempo).
// O layout do editor monta <HistoryProvider> e abre a linha do tempo com o evento 'acadoc:open-history'.
export { HistoryProvider } from './HistoryProvider';
export type { HistoryProviderProps } from './HistoryProvider';
export { HistoryStatus } from './HistoryStatus';
export { useHistory } from './context';
export { openHistory } from './events';
