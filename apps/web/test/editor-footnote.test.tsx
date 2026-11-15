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
    const field = await screen.findByLabelText('Texto da nota de rodapé');
    await waitFor(() => expect(field).toHaveFocus());
  });

  it('abre a nota nova focada, salva com Enter e deixa o cursor depois dela', async () => {
    const editor = renderEditor();

    act(() => {
      editor.commands.setTextSelection(editor.state.doc.content.size - 1);
      editor.chain().insertContent({ type: 'footnote', attrs: { text: '' } }).run();
    });

    const field = await screen.findByLabelText('Texto da nota de rodapé');
    await waitFor(() => expect(field).toHaveFocus());

    let notePos = -1;
    editor.state.doc.descendants((node, pos) => {
      if (node.type.name === 'footnote' && node.attrs.text === '') {
        notePos = pos;
        return false;
      }
      return true;
    });

    fireEvent.change(field, { target: { value: 'Texto digitado na nota.' } });
    fireEvent.keyDown(field, { key: 'Enter' });

    await waitFor(() => {
      expect(JSON.stringify(editor.getJSON())).toContain('Texto digitado na nota.');
    });
    expect(screen.queryByLabelText('Texto da nota de rodapé')).not.toBeInTheDocument();
    await waitFor(() => expect(editor.state.selection.from).toBeGreaterThan(notePos));
  });

  it('remove a nota vazia ao confirmar', async () => {
    const editor = renderEditor();

    act(() => {
      editor.commands.setTextSelection(editor.state.doc.content.size - 1);
      editor.chain().insertContent({ type: 'footnote', attrs: { text: '' } }).run();
    });

    const field = await screen.findByLabelText('Texto da nota de rodapé');
    fireEvent.keyDown(field, { key: 'Enter' });

    await waitFor(() => {
      const notes: string[] = [];
      editor.state.doc.descendants((node) => {
        if (node.type.name === 'footnote') notes.push(String(node.attrs.text));
        return true;
      });
      expect(notes).toEqual(['Uma observação', 'Outra observação']);
    });
    expect(screen.queryByLabelText('Texto da nota de rodapé')).not.toBeInTheDocument();
  });
});
