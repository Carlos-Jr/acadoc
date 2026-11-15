import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Editor } from '@tiptap/core';
import { EditorHarness } from './editorHarness';
import { Toolbar } from '../src/editor/Toolbar';
import { registerCommands } from '../src/commands/registry';
import { EDITOR_COMMANDS } from '../src/commands/editorCommands';

function Harness() {
  const [editor, setEditor] = useState<Editor | null>(null);
  return (
    <>
      <EditorHarness onReady={setEditor} />
      {editor ? <Toolbar editor={editor} /> : null}
    </>
  );
}

async function renderToolbar() {
  registerCommands('editor', EDITOR_COMMANDS);
  render(<Harness />);
  await screen.findByRole('toolbar', { name: 'Formatação do texto' });
}

describe('barra de ferramentas enxuta', () => {
  it('mostra só o essencial, na ordem da regra 4', async () => {
    await renderToolbar();

    expect(screen.getByRole('combobox', { name: 'Estilo do parágrafo' })).toBeInTheDocument();
    const labels = screen
      .getAllByRole('button')
      .map((button) => button.getAttribute('aria-label') ?? button.textContent?.trim());
    expect(labels).toEqual([
      'Negrito',
      'Itálico',
      'Sublinhado',
      'Lista com marcadores',
      'Lista numerada',
      'Alinhamento',
      'Inserir',
      'Desfazer',
      'Refazer',
      'Buscar comando (Ctrl+K)',
    ]);
  });

  it('deixa de fora o que agora vive na paleta, nos atalhos e no menu de seleção', async () => {
    await renderToolbar();

    for (const name of ['Tachado', 'Cor do texto', 'Realce', 'Marcar como pendente', 'Localizar e substituir', 'Atalhos de teclado', 'Mais ferramentas']) {
      expect(screen.queryByRole('button', { name })).not.toBeInTheDocument();
    }
  });

  it('abre a paleta pelo campo "Buscar comando"', async () => {
    const user = userEvent.setup();
    await renderToolbar();
    const listener = vi.fn();
    window.addEventListener('acadoc:open-palette', listener);

    await user.click(screen.getByRole('button', { name: /buscar comando/i }));

    expect(listener).toHaveBeenCalledTimes(1);
    window.removeEventListener('acadoc:open-palette', listener);
  });

  it('lista todos os elementos acadêmicos no menu "+ Inserir", com descrição', async () => {
    const user = userEvent.setup();
    await renderToolbar();

    await user.click(screen.getByRole('button', { name: 'Inserir' }));

    await waitFor(() => expect(screen.getByRole('menu', { name: 'Inserir' })).toBeInTheDocument());
    const items = screen.getAllByRole('menuitem').map((item) => item.getAttribute('aria-label'));
    expect(items).toEqual([
      'Inserir figura',
      'Inserir tabela',
      'Inserir quadro',
      'Inserir equação',
      'Inserir equação em linha',
      'Inserir citação',
      'Referência cruzada',
      'Inserir nota de rodapé',
      'Inserir sigla',
      'Inserir separador',
    ]);
    expect(screen.getByText('Imagem do projeto com legenda e numeração')).toBeInTheDocument();
    expect(screen.getByText('Fórmula numerada em destaque')).toBeInTheDocument();
  });
});
