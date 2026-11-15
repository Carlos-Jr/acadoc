/**
 * Marcadores de nós protegidos (citações, referências, fórmulas, siglas e
 * notas) que o Assistente deve preservar exatamente.
 *
 * O contrato usa o formato `⟦n⟧`; a comparação é por multiconjunto para que
 * nenhum marcador seja removido, duplicado ou renumerado.
 */

const MARKER_PATTERN = /⟦(\d+)⟧/g;

export function countMarkers(text: string): Map<string, number> {
  const counts = new Map<string, number>();
  for (const match of text.matchAll(MARKER_PATTERN)) {
    const id = match[1];
    if (id === undefined) continue;
    counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  return counts;
}

/** O texto de saída tem exatamente os mesmos marcadores (e quantidades) da entrada. */
export function markersPreserved(input: string, output: string): boolean {
  const expected = countMarkers(input);
  const actual = countMarkers(output);

  if (expected.size !== actual.size) return false;
  for (const [id, count] of expected) {
    if (actual.get(id) !== count) return false;
  }
  return true;
}

/** A saída não introduz marcadores novos nem renumera os existentes. */
export function markersKnown(input: string, output: string): boolean {
  const expected = countMarkers(input);
  for (const [id, count] of countMarkers(output)) {
    if ((expected.get(id) ?? 0) < count) return false;
  }
  return true;
}
