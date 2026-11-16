import { describe, expect, it } from 'vitest';
import { Schema, type Node as ProseMirrorNode } from '@tiptap/pm/model';
import { EditorState, NodeSelection, TextSelection } from '@tiptap/pm/state';
import { selectionInsideNode } from '../src/editor/selectionInside';

/**
 * Documento mínimo no formato do editor: um bloco de código entre dois
 * parágrafos. As posições servem para conferir as bordas do bloco.
 *
 *   0 ─ início do documento
 *   0 … 1              parágrafo "antes"
 *   2 … 16             bloco de código (14 posições de conteúdo)
 *   16 … 17            parágrafo "depois"
 */
function buildState(selection?: number): EditorState {
  const schema = new Schema({
    nodes: {
      doc: { content: 'block+' },
      paragraph: { group: 'block', content: 'text*' },
      codeBlock: { group: 'block', content: 'text*', code: true, defining: true },
      text: {},
    },
  });
  const doc = schema.node('doc', null, [
    schema.node('paragraph', null, [schema.text('antes')]),
    schema.node('codeBlock', null, [schema.text('código')]),
    schema.node('paragraph', null, [schema.text('depois')]),
  ]);
  const state = EditorState.create({ doc });
  return selection === undefined
    ? state
    : state.apply(state.tr.setSelection(TextSelection.create(state.doc, selection)));
}

function nodeAt(doc: ProseMirrorNode, index: number): number {
  let pos = 0;
  for (let i = 0; i < index; i += 1) pos += doc.child(i).nodeSize;
  return pos;
}

describe('selectionInsideNode', () => {
  it('reconhece o cursor dentro do bloco', () => {
    const base = buildState();
    const pos = nodeAt(base.doc, 1);
    const state = buildState(pos + 3);

    expect(selectionInsideNode(state, pos)).toBe(true);
  });

  it('reconhece o cursor no primeiro e no último instante do conteúdo', () => {
    const base = buildState();
    const pos = nodeAt(base.doc, 1);
    const size = base.doc.child(1).nodeSize;

    expect(selectionInsideNode(buildState(pos + 1), pos)).toBe(true);
    expect(selectionInsideNode(buildState(pos + size - 1), pos)).toBe(true);
  });

  it('não confunde os parágrafos vizinhos com o interior do bloco', () => {
    const base = buildState();
    const pos = nodeAt(base.doc, 1);
    const size = base.doc.child(1).nodeSize;

    // Cursor antes do bloco (fim do parágrafo anterior) e depois dele.
    expect(selectionInsideNode(buildState(pos), pos)).toBe(false);
    expect(selectionInsideNode(buildState(pos + size), pos)).toBe(false);
  });

  it('responde falso quando o nó não está na posição informada', () => {
    const state = buildState(3);

    expect(selectionInsideNode(state, undefined)).toBe(false);
    expect(selectionInsideNode(state, null)).toBe(false);
    // Posição além do documento: não há nó para comparar.
    expect(selectionInsideNode(state, state.doc.content.size + 5)).toBe(false);
    expect(selectionInsideNode(state, -1)).toBe(false);
  });

  it('considera o bloco inteiro selecionado como dentro dele', () => {
    const base = buildState();
    const pos = nodeAt(base.doc, 1);
    const state = base.apply(
      base.tr.setSelection(NodeSelection.create(base.doc, pos)),
    );

    expect(selectionInsideNode(state, pos)).toBe(true);
  });
});
