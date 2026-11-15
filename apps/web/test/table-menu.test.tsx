import { describe, expect, it } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Editor } from '@tiptap/core';
import { EditorHarness } from './editorHarness';

const cell = (type: 'tableHeader' | 'tableCell', text: string) => ({
  type,
  content: [{ type: 'paragraph', content: text ? [{ type: 'text', text }] : [] }],
});

const doc = {
  type: 'doc',
  content: [
    { type: 'paragraph', content: [{ type: 'text', text: 'Antes da tabela.' }] },
    {
      type: 'table',
      attrs: { caption: 'Resultados', label: 'tab-resultados', source: '' },
      content: [
        { type: 'tableRow', content: [cell('tableHeader', 'A'), cell('tableHeader', 'B')] },
        { type: 'tableRow', content: [cell('tableCell', '1'), cell('tableCell', '2')] },
      ],
    },
    { type: 'paragraph', content: [{ type: 'text', text: 'Depois.' }] },
  ],
};

function setup() {
  let editor: Editor | null = null;
  render(<EditorHarness content={doc} onReady={(instance) => (editor = instance)} />);
  return () => editor as unknown as Editor;
}

const tableOf = (editor: Editor) => {
  let table: { childCount: number; firstChild: { childCount: number } | null } | null = null;
  editor.state.doc.descendants((node) => {
    if (node.type.name === 'table') table = node as never;
    return !table;
  });
  return table as { childCount: number; firstChild: { childCount: number } | null } | null;
};

describe('menu "⋯" da tabela', () => {
  it('adiciona linha e coluna mesmo com o cursor fora da tabela', async () => {
    const user = userEvent.setup();
    const editor = setup();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Opções da tabela' })).toBeInTheDocument());

    await user.click(screen.getByRole('button', { name: 'Opções da tabela' }));
    await user.click(screen.getByRole('menuitem', { name: 'Adicionar linha abaixo' }));
    expect(tableOf(editor())?.childCount).toBe(3);

    await user.click(screen.getByRole('button', { name: 'Opções da tabela' }));
    await user.click(screen.getByRole('menuitem', { name: 'Adicionar coluna à direita' }));
    expect(tableOf(editor())?.firstChild?.childCount).toBe(3);
  });

  it('remove a tabela inteira, mantendo o texto ao redor', async () => {
    const user = userEvent.setup();
    const editor = setup();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Opções da tabela' })).toBeInTheDocument());
    await user.click(screen.getByRole('button', { name: 'Opções da tabela' }));
    await user.click(screen.getByRole('menuitem', { name: 'Remover tabela' }));
    expect(tableOf(editor())).toBeNull();
    const text = editor().state.doc.textContent;
    expect(text).toContain('Antes da tabela.');
    expect(text).toContain('Depois.');
  });
});
