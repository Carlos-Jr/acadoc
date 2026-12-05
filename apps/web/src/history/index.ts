// Histórico do projeto (pontos de salvamento automáticos, painel e ponto aberto).
// O layout do editor monta <HistoryProvider>, o painel no trilho esquerdo e a
// visualização do ponto na área central; 'editmytex:open-history' abre o painel.
export { HistoryProvider } from './HistoryProvider';
export type { HistoryProviderProps } from './HistoryProvider';
export { HistoryPanel } from './HistoryPanel';
export { HistorySnapshot } from './HistorySnapshot';
export { HistoryStatus } from './HistoryStatus';
export { SnapshotActions } from './SnapshotActions';
export { useHistory } from './context';
export type { HistoryContextValue } from './context';
export { openHistory } from './events';
