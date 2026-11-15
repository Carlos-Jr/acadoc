import { describe, expect, it } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { Editor } from '@tiptap/core';
import { EditorHarness } from './editorHarness';

const content = {
  type: 'doc',
  content: [
    {
      type: 'paragraph',
      content: [
        { type: 'text', text: 'Primeiro' },
        { type: 'footnote', attrs: { text: 'Uma observação' } },
        { type: 'text', text: ' e segundo' },
        { type: 'footnote', attrs: { text: 'Outra observação' } },
      ],
    },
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

describe('notas de rodapé', () => {
  it('numera as notas ao vivo no capítulo', async () => {
    renderEditor();

    expect(await screen.findByRole('button', { name: 'Nota de rodapé 1' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Nota de rodapé 2' })).toBeInTheDocument();
  });

  it('abre o campo de edição ao clicar no número e salva o texto', async () => {
    const editor = renderEditor();
    const first = await screen.findByRole('button', { name: 'Nota de rodapé 1' });

    act(() => {
      first.click();
    });

    const field = await screen.findByLabelText('Texto da nota de rodapé');
    expect(field).toHaveValue('Uma observação');

    fireEvent.change(field, { target: { value: 'Texto revisado' } });

    act(() => {
      screen.getByRole('button', { name: 'Salvar nota' }).click();
    });

    await waitFor(() => {
      expect(JSON.stringify(editor.getJSON())).toContain('Texto revisado');
    });
  });

  it('insere uma nota nova pelo comando do editor', async () => {
    const editor = renderEditor();

    act(() => {
      editor.commands.setTextSelection(editor.state.doc.content.size - 1);
      editor.chain().insertContent({ type: 'footnote', attrs: { text: '' } }).run();
    });

    expect(await screen.findByRole('button', { name: 'Nota de rodapé 3' })).toBeInTheDocument();
    expect(await screen.findByLabelText('Texto da nota de rodapé')).toBeInTheDocument();
  });
});
