/**
 * Área central enquanto um ponto do histórico está aberto.
 *
 * A lista e as ações do ponto ficam no painel Histórico da barra lateral; aqui
 * aparece o documento daquele momento em modo somente leitura.
 */
import { useHistory } from './context';
import { SnapshotView } from './SnapshotView';

export function HistorySnapshot() {
  const {
    projectId,
    selectedCommitId,
    commits,
    canEdit,
    focusChapterId,
    selectCommit,
    backToPresent,
    afterRestore,
  } = useHistory();

  if (!selectedCommitId) return null;

  return (
    <SnapshotView
      projectId={projectId}
      commitId={selectedCommitId}
      commits={commits}
      canEdit={canEdit}
      focusChapterId={focusChapterId}
      onNavigate={selectCommit}
      onBack={backToPresent}
      onRestored={afterRestore}
    />
  );
}
