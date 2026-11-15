import { describe, expect, it } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Editor } from '@tiptap/core';
import { EditorHarness } from './editorHarness';
import { TextColorDialog, TEXT_COLOR_EVENT } from '../src/app/TextColorDialog';

async function setup() {
  let editor: Editor | null = null;
  render(
    <>
      <EditorHarness onReady={(instance) => (editor = instance)} />
      <TextColorDialog />
    </>,
  );
  await waitFor(() => expect(editor).not.toBeNull());
  return editor as unknown as Editor;
}

function selectAll(instance: Editor) {
  instance.chain().focus().selectAll().run();
}

describe('cor do texto e realce', () => {
  it('fica fechado até um comando pedir', async () => {
    const editor = await setup();
    window.dispatchEvent(new CustomEvent(TEXT_COLOR_EVENT, { detail: { mode: 'color', editor } }));

    expect(await screen.findByRole('dialog', { name: 'Cor do texto' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Roxo' })).toBeInTheDocument();
  });

  it('aplica a cor escolhida ao trecho selecionado', async () => {
    const user = userEvent.setup();
    const editor = await setup();
    editor.commands.setContent({
      type: 'doc',
      content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Trecho colorido' }] }],
    });
    selectAll(editor);
    window.dispatchEvent(new CustomEvent(TEXT_COLOR_EVENT, { detail: { mode: 'color', editor } }));

    await user.click(await screen.findByRole('button', { name: 'Vermelho' }));

    expect(editor.getAttributes('textStyle').color).toBe('#c0392b');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('aplica realce e permite remover', async () => {
    const user = userEvent.setup();
    const editor = await setup();
    editor.commands.setContent({
      type: 'doc',
      content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Trecho realçado' }] }],
    });
    selectAll(editor);
    window.dispatchEvent(new CustomEvent(TEXT_COLOR_EVENT, { detail: { mode: 'highlight', editor } }));

    expect(await screen.findByRole('dialog', { name: 'Realce' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Amarelo' }));
    expect(editor.getAttributes('highlight').color).toBe('#fef08a');

    selectAll(editor);
    window.dispatchEvent(new CustomEvent(TEXT_COLOR_EVENT, { detail: { mode: 'highlight', editor } }));
    await user.click(await screen.findByRole('button', { name: 'Remover realce' }));
    expect(editor.isActive('highlight')).toBe(false);
  });
});
