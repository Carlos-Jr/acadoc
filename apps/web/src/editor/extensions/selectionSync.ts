import { Extension } from '@tiptap/core';
import type { EditorView } from '@tiptap/pm/view';
import { Plugin } from '@tiptap/pm/state';
import { TextSelection } from '@tiptap/pm/state';

/**
 * Sincronização da seleção do editor com o cursor do DOM.
 *
 * O ProseMirror aprende a posição do cursor pelos eventos `selectionchange` do
 * navegador. Quando esse evento se perde — o caso típico é o primeiro clique
 * logo depois de o capítulo abrir, antes de o observador do editor começar a
 * escutar — o estado interno continua na posição anterior (o início do título
 * do capítulo). O próximo Enter, Backspace ou atalho age então nessa posição
 * errada: o Enter no início do título cria um parágrafo vazio no topo e o
 * texto digitado cai no título.
 *
 * Antes de cada comando estrutural (e no fim de cada clique) lemos o cursor
 * direto do DOM e, se ele não corresponder à seleção do documento, corrigimos
 * a seleção. Ler o DOM dispensa o observador e elimina a corrida.
 */

/** Teclas que agem sobre a estrutura do documento a partir do cursor. */
const STRUCTURAL_KEYS = new Set(['Enter', 'Backspace', 'Delete']);

/**
 * Posição do cursor simples do DOM dentro do documento.
 *
 * Devolve `null` quando não há cursor simples (seleção por arrasto, nó atômico
 * selecionado, cursor fora do editor ou durante a composição de texto).
 */
export function caretFromDom(view: EditorView): number | null {
  if (view.composing) return null;
  const domSelection = view.dom.ownerDocument.getSelection();
  if (!domSelection || !domSelection.isCollapsed) return null;
  const node = domSelection.focusNode;
  if (!node || !view.dom.contains(node)) return null;
  try {
    const position = view.posAtDOM(node, domSelection.focusOffset);
    if (position < 0 || position > view.state.doc.content.size) return null;
    return position;
  } catch {
    // Cursor em um ponto que não é posição válida (por exemplo, dentro do DOM
    // de um nó atômico): não há o que sincronizar.
    return null;
  }
}

/**
 * Seleção de texto equivalente ao cursor do DOM.
 *
 * `strict` limita o resultado a uma posição dentro de um bloco de texto — é o
 * que um clique precisa respeitar, para não roubar a seleção de uma figura ou
 * de uma dica. Sem `strict` (atalhos de teclado), um cursor entre blocos é
 * aproximado para o bloco de texto mais próximo.
 */
export function selectionFromDom(
  view: EditorView,
  strict = true,
): TextSelection | null {
  const position = caretFromDom(view);
  if (position === null) return null;
  const { doc } = view.state;
  const $pos = doc.resolve(position);
  if ($pos.parent.inlineContent) {
    return TextSelection.create(doc, position);
  }
  if (strict) return null;
  // Cursor entre blocos (por exemplo, depois do último nó atômico): aproxima
  // para o bloco de texto mais próximo, sempre com uma seleção de texto.
  const near = TextSelection.near($pos, -1) ?? TextSelection.near($pos, 1);
  return near instanceof TextSelection ? near : null;
}

/**
 * Corrige a seleção do documento a partir do cursor do DOM.
 * Devolve `true` quando a seleção mudou.
 */
export function syncSelectionFromDom(view: EditorView, strict = true): boolean {
  const selection = selectionFromDom(view, strict);
  if (!selection || selection.eq(view.state.selection)) return false;
  view.dispatch(view.state.tr.setSelection(selection).setMeta('selectionSync', true));
  return true;
}

export const SelectionSync = Extension.create({
  name: 'selectionSync',

  // Antes dos atalhos do StarterKit: a seleção precisa estar correta quando o
  // Enter, o Backspace ou o Delete forem executados.
  priority: 1010,

  addProseMirrorPlugins() {
    return [
      new Plugin({
        props: {
          handleKeyDown(view, event) {
            if (!STRUCTURAL_KEYS.has(event.key)) return false;
            // O cursor pode ter mudado por um clique ainda não observado.
            syncSelectionFromDom(view, false);
            return false;
          },
          handleDOMEvents: {
            mouseup(view) {
              // Clique que apenas posicionou o cursor em um bloco de texto.
              syncSelectionFromDom(view, true);
              return false;
            },
          },
        },
      }),
    ];
  },
});
