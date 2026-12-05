import { describe, expect, it } from 'vitest';
import { render } from '@testing-library/react';
import type { Editor } from '@tiptap/core';
import type { DocNode } from '@editmytex/shared';
import { EditorHarness } from './editorHarness';
import { captureChatContext } from '../src/assistant/chat/context';

const CONTENT = {
  type: 'doc',
  content: [
    {
      type: 'paragraph',
      content: [
        { type: 'text', text: 'Antes ' },
        {
          type: 'citation',
          attrs: { keys: ['silva2024'], mode: 'parenthetical', locator: null },
        },
        { type: 'text', text: ' depois do trecho.' },
      ],
    },
  ],
} as DocNode;

function renderEditor(content: DocNode): Editor {
  const holder: { current: Editor | null } = { current: null };
  render(
    <EditorHarness
      content={content}
      onReady={(instance) => {
        holder.current = instance;
      }}
    />,
  );
  if (!holder.current) throw new Error('O editor não foi criado.');
  return holder.current;
}

describe('contexto enviado ao chat', () => {
  it('serializa a seleção com marcadores, descrições e texto ao redor', () => {
    const editor = renderEditor(CONTENT);
    // "Antes " ocupa as posições 1..6; a citação é o nó atômico na posição 7.
    editor.commands.setTextSelection({ from: 7, to: 8 });

    const captured = captureChatContext(editor, 'cap-1');

    expect(captured.context.chapterId).toBe('cap-1');
    expect(captured.context.selection).toBe('⟦1⟧');
    expect(captured.context.placeholders['1']).toContain('citação');
    expect(captured.context.placeholders['1']).toContain('silva2024');
    expect(captured.context.before).toBe('Antes ');
    expect(captured.context.after).toBe(' depois do trecho.');
    expect(captured.serialized?.from).toBe(7);
    expect(captured.serialized?.to).toBe(8);
  });

  it('sem seleção, envia o cursor e uma seleção vazia', () => {
    const editor = renderEditor(CONTENT);
    editor.commands.setTextSelection(3);

    const captured = captureChatContext(editor, null);
    expect(captured.context).toMatchObject({
      chapterId: null,
      selection: '',
      placeholders: {},
    });
    expect(captured.serialized?.from).toBe(3);
    expect(captured.serialized?.to).toBe(3);
  });

  it('sem editor, devolve o contexto vazio com o capítulo informado', () => {
    expect(captureChatContext(null, 'cap-1')).toEqual({
      context: {
        chapterId: 'cap-1',
        selection: '',
        placeholders: {},
        before: '',
        after: '',
      },
      serialized: null,
    });
  });
});
