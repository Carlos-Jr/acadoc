import { describe, expect, it } from 'vitest';
import { act, render } from '@testing-library/react';
import type { Editor } from '@tiptap/core';
import { getFindState } from '../src/editor/find/findReplace';
import { findTextMatches } from '../src/editor/textMap';
import { EditorHarness } from './editorHarness';

const content = {
  type: 'doc',
  content: [
    { type: 'paragraph', content: [{ type: 'text', text: 'gato gato Gato' }] },
    { type: 'paragraph', content: [{ type: 'text', text: 'um gato sozinho' }] },
  ],
} as const;

function renderEditor() {
  let editor: Editor | null = null;
  render(
    <EditorHarness
      content={content as never}
      onReady={(instance) => {
        editor = instance;
      }}
    />,
  );
  if (!editor) throw new Error('O editor não foi criado.');
  return editor as Editor;
}

function bodyText(editor: Editor): string {
  return JSON.stringify(editor.getJSON());
}

describe('localizar e substituir', () => {
  it('conta as ocorrências ignorando maiúsculas por padrão', () => {
    const editor = renderEditor();

    act(() => {
      editor.commands.setFindQuery({ query: 'gato' });
    });

    expect(getFindState(editor).matches).toHaveLength(4);
  });

  it('diferencia maiúsculas quando pedido', () => {
    const editor = renderEditor();

    act(() => {
      editor.commands.setFindQuery({ query: 'gato', caseSensitive: true });
    });

    expect(getFindState(editor).matches).toHaveLength(3);
    expect(findTextMatches(editor.state.doc, 'gato', true)).toHaveLength(3);
  });

  it('navega entre as ocorrências', () => {
    const editor = renderEditor();

    act(() => {
      editor.commands.setFindQuery({ query: 'gato' });
    });
    act(() => {
      editor.commands.findNext();
    });

    expect(getFindState(editor).index).toBe(0);
    expect(editor.state.selection.from).toBe(1);

    act(() => {
      editor.commands.findNext();
    });
    expect(getFindState(editor).index).toBe(1);

    act(() => {
      editor.commands.findPrevious();
    });
    expect(getFindState(editor).index).toBe(0);
  });

  it('substitui todas as ocorrências', () => {
    const editor = renderEditor();

    act(() => {
      editor.commands.setFindQuery({ query: 'gato' });
    });
    act(() => {
      editor.commands.replaceAllFindMatches('felino');
    });

    const json = bodyText(editor);
    expect(json).toContain('felino felino felino');
    expect(json).toContain('um felino sozinho');
    expect(json).not.toContain('gato');
  });

  it('substitui a ocorrência atual e seleciona a próxima', () => {
    const editor = renderEditor();

    act(() => {
      editor.commands.setFindQuery({ query: 'gato' });
    });
    act(() => {
      editor.commands.findNext();
    });
    act(() => {
      editor.commands.replaceFindMatch('felino');
    });

    expect(bodyText(editor)).toContain('felino gato Gato');
    expect(getFindState(editor).matches).toHaveLength(3);
  });
});
