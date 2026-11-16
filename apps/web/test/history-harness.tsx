import { HistoryPanel, HistorySnapshot, useHistory } from '../src/history';

/**
 * Reproduz o layout do editor nos testes do histórico: o painel da esquerda e,
 * na área central, o capítulo ou o ponto selecionado.
 */
function HarnessBody() {
  const { selectedCommitId } = useHistory();
  return (
    <>
      <HistoryPanel />
      <main>
        {selectedCommitId ? <HistorySnapshot /> : <div data-testid="editor">Editor</div>}
      </main>
    </>
  );
}

export function HistoryHarness() {
  return <HarnessBody />;
}
