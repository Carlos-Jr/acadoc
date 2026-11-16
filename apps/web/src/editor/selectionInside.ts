import type { EditorState } from '@tiptap/pm/state';

/**
 * A seleção do editor está dentro (ou sobre) o nó que começa em `pos`?
 *
 * O foco do teclado fica no contenteditable raiz do ProseMirror, não no
 * elemento do NodeView: `:focus-within` não distingue um bloco do resto do
 * texto. Quem sabe onde o cursor está é a seleção do editor, e é ela que
 * decide se o cabeçalho de um bloco aparece.
 *
 * `pos` indefinido (NodeView ainda sem posição no documento) responde `false`.
 * Cursor imediatamente antes ou depois do nó também responde `false`: só conta
 * a seleção que entra no intervalo ocupado por ele.
 */
export function selectionInsideNode(
  state: EditorState,
  pos: number | null | undefined,
): boolean {
  if (typeof pos !== 'number') return false;
  // `nodeAt` estoura com posição fora do documento (bloco já removido, por
  // exemplo): a resposta é simplesmente "não está dentro".
  if (pos < 0 || pos >= state.doc.content.size) return false;
  const node = state.doc.nodeAt(pos);
  if (!node) return false;
  const { from, to } = state.selection;
  return from < pos + node.nodeSize && to > pos;
}
