/**
 * Mapa entre o texto corrido do documento e as posições do ProseMirror.
 *
 * Serve para localizar trechos (localizar/substituir e comentários) sem perder
 * a correspondência com a posição real no documento. Nós atômicos (citação,
 * referência, equação, sigla, nota) não entram no texto: o usuário não os lê
 * como texto e a posição deles não deve ser confundida com caracteres.
 */
import type { Node as ProseMirrorNode } from '@tiptap/pm/model';

export interface DocumentTextMap {
  text: string;
  /** Posição do documento para cada caractere de `text`. */
  positions: number[];
}

/** Constrói o texto corrido do documento com o mapa de posições. */
export function buildTextMap(doc: ProseMirrorNode): DocumentTextMap {
  let text = '';
  const positions: number[] = [];

  const append = (value: string, position: number) => {
    for (let index = 0; index < value.length; index += 1) {
      text += value[index];
      positions.push(position + index);
    }
  };

  const appendSeparator = (position: number) => {
    if (text.length === 0) return;
    if (text.endsWith('\n')) return;
    text += '\n';
    positions.push(position);
  };

  doc.descendants((node, pos) => {
    if (node.isText) {
      append(node.text ?? '', pos);
      return true;
    }
    if (node.isBlock && node.type.name !== 'doc') {
      appendSeparator(pos);
    }
    return true;
  });

  return { text, positions };
}

export interface TextRange {
  from: number;
  to: number;
}

function normalize(value: string, caseSensitive: boolean): string {
  return caseSensitive ? value : value.toLocaleLowerCase('pt-BR');
}

/** Converte um intervalo do texto corrido em posições do documento. */
export function toDocumentRange(map: DocumentTextMap, start: number, length: number): TextRange | null {
  const from = map.positions[start];
  const last = map.positions[start + length - 1];
  if (from === undefined || last === undefined) return null;
  return { from, to: last + 1 };
}

/** Todas as ocorrências de `query` no texto do documento. */
export function findTextMatches(
  doc: ProseMirrorNode,
  query: string,
  caseSensitive = false,
): TextRange[] {
  if (!query) return [];
  const map = buildTextMap(doc);
  const haystack = normalize(map.text, caseSensitive);
  const needle = normalize(query, caseSensitive);
  if (!needle) return [];

  const matches: TextRange[] = [];
  let index = haystack.indexOf(needle);
  while (index !== -1) {
    const range = toDocumentRange(map, index, needle.length);
    if (range) matches.push(range);
    index = haystack.indexOf(needle, index + Math.max(1, needle.length));
  }
  return matches;
}
