import { afterEach, describe, expect, it } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import type { Editor } from '@tiptap/core';
import type { BibEntry } from '@editmytex/shared';
import { EditorHarness } from './editorHarness';
import { useProjectData } from '../src/editor/projectStore';

const entry: BibEntry = {
  id: 'bib-1',
  projectId: 'projeto-1',
  attachment: null,
  key: 'silva2024',
  type: 'article',
  fields: {
    author: 'Silva, João',
    title: 'Escrita acadêmica na prática',
    year: '2024',
    journal: 'Revista de Letras',
  },
  createdAt: new Date().toISOString(),
};

function renderEditor() {
  let editor: Editor | null = null;

  useProjectData.setState({
    bibliography: [entry],
    citationStyle: 'abnt',
    citationNumbers: new Map(),
  });

  render(
    <EditorHarness
      onReady={(instance) => {
        editor = instance;
      }}
    />,
  );
  if (!editor) throw new Error('O editor não foi criado.');
  return editor as Editor;
}

function pressEnter(editor: Editor, shiftKey = false) {
  act(() => {
    editor.view.dom.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'Enter',
        shiftKey,
        bubbles: true,
        cancelable: true,
      }),
    );
  });
}

describe('citação inline com "@"', () => {
  afterEach(() => {
    useProjectData.setState({ bibliography: [] });
  });

  it('abre o seletor com busca por autor, título e ano', async () => {
    const editor = renderEditor();

    act(() => {
      editor.commands.insertContent('@silva');
    });

    expect(await screen.findByText(/Escrita acadêmica na prática/)).toBeInTheDocument();
  });

  it('insere citação parentética com Enter', async () => {
    const editor = renderEditor();

    act(() => {
      editor.commands.insertContent('@silva');
    });
    await screen.findByText(/Escrita acadêmica na prática/);
    pressEnter(editor);

    const citations = JSON.stringify(editor.getJSON());
    expect(citations).toContain('"citation"');
    expect(citations).toContain('silva2024');
    expect(citations).toContain('parenthetical');
  });

  it('insere citação narrativa com Shift+Enter', async () => {
    const editor = renderEditor();

    act(() => {
      editor.commands.insertContent('@silva');
    });
    await screen.findByText(/Escrita acadêmica na prática/);
    pressEnter(editor, true);

    const citations = JSON.stringify(editor.getJSON());
    expect(citations).toContain('"citation"');
    expect(citations).toContain('narrative');
  });
});
