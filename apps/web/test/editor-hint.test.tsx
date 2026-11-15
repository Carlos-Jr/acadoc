import { describe, expect, it } from 'vitest';
import { act, render, screen, waitFor } from '@testing-library/react';
import type { Editor } from '@tiptap/core';
import { EditorHarness } from './editorHarness';
import { computeTextStats } from '../src/editor/stats';

const content = {
  type: 'doc',
  content: [
    { type: 'hint', attrs: { text: 'Apresente o problema de pesquisa em um parágrafo.' } },
    { type: 'paragraph', content: [{ type: 'text', text: 'Texto do autor.' }] },
    { type: 'hint', attrs: { text: 'Cite ao menos três trabalhos recentes.' } },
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

describe('dicas de escrita', () => {
  it('mostra a dica e permite dispensá-la sem ir para o PDF', async () => {
    const editor = renderEditor();

    expect(
      await screen.findByText('Apresente o problema de pesquisa em um parágrafo.'),
    ).toBeInTheDocument();
    const stats = computeTextStats(editor.state.doc);
    expect(stats.words).toBe(3); // Só "Texto do autor."

    const dismiss = screen.getAllByRole('button', { name: 'Dispensar dica' })[0]!;
    act(() => {
      dismiss.click();
    });

    await waitFor(() => {
      expect(
        screen.queryByText('Apresente o problema de pesquisa em um parágrafo.'),
      ).not.toBeInTheDocument();
    });
  });

  it('remove todas as dicas pelo comando do capítulo', async () => {
    const editor = renderEditor();
    await screen.findByText('Apresente o problema de pesquisa em um parágrafo.');

    act(() => {
      editor.commands.removeAllHints();
    });

    await waitFor(() => {
      expect(screen.queryByText('Cite ao menos três trabalhos recentes.')).not.toBeInTheDocument();
    });
    expect(JSON.stringify(editor.getJSON())).not.toContain('"hint"');
  });
});
