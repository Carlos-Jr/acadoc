import { describe, expect, it } from 'vitest';
import { act, render, screen, waitFor } from '@testing-library/react';
import type { Editor } from '@tiptap/core';
import type { DocNode } from '@editmytex/shared';
import { EditorHarness } from './editorHarness';

function renderEditor(content?: DocNode): Editor {
  let editor: Editor | null = null;
  render(
    <EditorHarness
      content={content}
      onReady={(instance) => {
        editor = instance;
      }}
    />,
  );
  if (!editor) throw new Error('O editor não foi criado.');
  return editor as Editor;
}

/**
 * Digita caractere por caractere pelo caminho das regras de entrada do
 * ProseMirror (é ele que transforma Markdown em nós).
 */
function typeText(editor: Editor, value: string): void {
  act(() => {
    for (const char of value) {
      const { from, to } = editor.state.selection;
      const handled = editor.view.someProp('handleTextInput', (handler) =>
        handler.call(undefined, editor.view, from, to, char, () => editor.state.tr.insertText(char, from, to)) === true,
      );
      if (!handled) editor.view.dispatch(editor.state.tr.insertText(char, from, to));
    }
  });
}

function press(editor: Editor, key: string): void {
  act(() => {
    editor.view.dom.dispatchEvent(
      new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }),
    );
  });
}

function blocks(editor: Editor): DocNode[] {
  return editor.getJSON().content ?? [];
}

describe('bloco de código sem os atalhos do Markdown', () => {
  it('digitar ``` e espaço não cria bloco de código', () => {
    const editor = renderEditor();

    typeText(editor, '```');
    typeText(editor, ' ');

    expect(blocks(editor).map((node) => node.type)).toEqual(['paragraph']);
    expect(editor.getText()).toBe('``` ');
  });

  it('digitar ``` e Enter não cria bloco de código', async () => {
    const editor = renderEditor();

    typeText(editor, '```');
    press(editor, 'Enter');

    await waitFor(() => {
      expect(blocks(editor).some((node) => node.type === 'codeBlock')).toBe(false);
    });
    expect(blocks(editor).map((node) => node.type)).not.toContain('codeBlock');
  });

  it('mantém o bloco de código que veio colado do LaTeX', async () => {
    const editor = renderEditor({
      type: 'doc',
      content: [
        {
          type: 'codeBlock',
          attrs: { language: null },
          content: [{ type: 'text', text: 'modelo.fit(X, y)' }],
        },
      ],
    });

    await waitFor(() => expect(screen.getByText('modelo.fit(X, y)')).toBeInTheDocument());
    expect(blocks(editor)[0]?.type).toBe('codeBlock');
  });
});
