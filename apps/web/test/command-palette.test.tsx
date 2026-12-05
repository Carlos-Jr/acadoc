import { useCallback, useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { Editor } from '@tiptap/core';
import { CommandPalette } from '../src/commands/CommandPalette';
import {
  CommandContextProvider,
  clearRecentCommands,
  registerCommands,
} from '../src/commands/registry';
import type { Command, CommandContext } from '../src/commands/types';
import { EditorHarness } from './editorHarness';

let editor: Editor | null = null;
const navigate = vi.fn();

function Harness() {
  const [context, setContext] = useState<CommandContext | null>(null);

  const handleReady = useCallback((instance: Editor) => {
    editor = instance;
    setContext((current) =>
      current?.editor === instance
        ? current
        : {
            projectId: 'projeto-1',
            chapterId: 'capitulo-1',
            editor: instance,
            role: 'editor',
            language: 'pt-BR',
            hasSelection: false,
            navigate,
          },
    );
  }, []);

  return (
    <>
      <EditorHarness onReady={handleReady} />
      {context ? (
        <CommandContextProvider value={context} userId="teste">
          <CommandPalette userId="teste" />
        </CommandContextProvider>
      ) : null}
    </>
  );
}

function palette() {
  return screen.queryByRole('dialog', { name: 'Paleta de comandos' });
}

function input() {
  return screen.getByRole('combobox', { name: 'Buscar comando' });
}

function openWithShortcut() {
  fireEvent.keyDown(window, { key: 'k', ctrlKey: true });
}

function options(): HTMLElement[] {
  return screen.queryAllByRole('option');
}

async function openPalette() {
  render(<Harness />);
  await waitFor(() => expect(editor).not.toBeNull());
  openWithShortcut();
  await screen.findByRole('dialog', { name: 'Paleta de comandos' });
}

const runAction = vi.fn();
const runFormat = vi.fn();

const COMMANDS: Command[] = [
  {
    id: 'teste.pdf',
    title: 'Gerar PDF',
    description: 'Gera o PDF do projeto',
    group: 'Documento',
    keywords: ['pdf'],
    shortcut: 'Ctrl+Alt+9',
    run: runAction,
  },
  {
    id: 'teste.figura',
    title: 'Figura',
    description: 'Imagem do projeto com legenda',
    group: 'Inserir',
    slash: true,
    run: runAction,
  },
  {
    id: 'teste.acao',
    title: 'Ação de teste',
    description: 'Comando de execução desta suíte',
    group: 'Projeto',
    run: runAction,
  },
  {
    id: 'teste.negrito',
    title: 'Negrito de teste',
    description: 'Formatação de percurso desta suíte',
    group: 'Formatar',
    run: runFormat,
  },
  {
    id: 'teste.goto',
    title: '2 Metodologia',
    description: 'Vai para o capítulo 2',
    group: 'Ir para',
    run: runAction,
  },
];

let dispose: () => void;

beforeEach(() => {
  editor = null;
  navigate.mockReset();
  runAction.mockReset();
  runFormat.mockReset();
  clearRecentCommands('teste');
  dispose = registerCommands('teste-paleta', COMMANDS);
});

afterEach(() => {
  dispose();
  clearRecentCommands('teste');
});

describe('paleta de comandos', () => {
  it('abre com Ctrl+K, foca a busca e fecha com Esc devolvendo o foco ao texto', async () => {
    await openPalette();

    expect(input()).toHaveFocus();
    expect(input()).toHaveAttribute('placeholder', 'Buscar comando, capítulo, figura…');

    fireEvent.keyDown(input(), { key: 'Escape' });

    await waitFor(() => expect(palette()).toBeNull());
    await waitFor(() => expect(editor!.view.dom).toHaveFocus());
  });

  it('abre pelo evento global com a busca já preenchida', async () => {
    render(<Harness />);
    await waitFor(() => expect(editor).not.toBeNull());
    editor!.view.dom.focus();

    act(() => {
      window.dispatchEvent(
        new CustomEvent('editmytex:open-palette', { detail: { query: 'figura' } }),
      );
    });

    await screen.findByRole('dialog', { name: 'Paleta de comandos' });
    expect(input()).toHaveValue('figura');
    expect(options().some((option) => option.textContent?.includes('Figura'))).toBe(true);
  });

  it('navega com as setas e executa com Enter', async () => {
    await openPalette();

    fireEvent.change(input(), { target: { value: 'execucao' } });
    expect(options()).toHaveLength(1);
    expect(options()[0]).toHaveAttribute('aria-selected', 'true');

    fireEvent.keyDown(input(), { key: 'Enter' });

    await waitFor(() => expect(palette()).toBeNull());
    expect(runAction).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(editor!.view.dom).toHaveFocus());
  });

  it('as setas e o Tab percorrem a lista', async () => {
    await openPalette();
    const list = options();
    expect(list.length).toBeGreaterThan(2);
    expect(list[0]).toHaveAttribute('aria-selected', 'true');

    fireEvent.keyDown(input(), { key: 'ArrowDown' });
    expect(options()[1]).toHaveAttribute('aria-selected', 'true');

    fireEvent.keyDown(input(), { key: 'ArrowUp' });
    expect(options()[0]).toHaveAttribute('aria-selected', 'true');

    fireEvent.keyDown(input(), { key: 'Tab', shiftKey: true });
    expect(options()[options().length - 1]).toHaveAttribute('aria-selected', 'true');
  });

  it('agrupa os resultados por grupo e mostra o atalho à direita', async () => {
    await openPalette();

    fireEvent.change(input(), { target: { value: 'pdf' } });
    expect(screen.getByRole('group', { name: 'Documento' })).toBeInTheDocument();
    expect(options()[0]).toHaveTextContent('Gerar PDF');
    expect(screen.getByText('Ctrl+Alt+9')).toBeInTheDocument();
  });

  it('os prefixos restringem o escopo: "/" insere e "#" navega', async () => {
    await openPalette();

    fireEvent.change(input(), { target: { value: '/' } });
    const insert = options().map((option) => option.textContent ?? '');
    expect(insert.some((text) => text.includes('Figura'))).toBe(true);
    expect(insert.some((text) => text.includes('Gerar PDF'))).toBe(false);
    expect(insert.some((text) => text.includes('Metodologia'))).toBe(false);

    fireEvent.change(input(), { target: { value: '#' } });
    const goto = options().map((option) => option.textContent ?? '');
    expect(goto.some((text) => text.includes('2 Metodologia'))).toBe(true);
    expect(goto.some((text) => text.includes('Figura'))).toBe(false);

    fireEvent.change(input(), { target: { value: '> execucao' } });
    const actions = options().map((option) => option.textContent ?? '');
    expect(actions.some((text) => text.includes('Ação de teste'))).toBe(true);
    expect(actions.some((text) => text.includes('Metodologia'))).toBe(false);
  });

  it('com a busca vazia mostra os recentes', async () => {
    await openPalette();
    fireEvent.change(input(), { target: { value: 'percurso' } });
    fireEvent.keyDown(input(), { key: 'Enter' });
    await waitFor(() => expect(runFormat).toHaveBeenCalledTimes(1));

    // O foco volta ao texto; o atalho abre de novo com a busca vazia.
    await waitFor(() => expect(editor!.view.dom).toHaveFocus());
    openWithShortcut();
    await screen.findByRole('dialog', { name: 'Paleta de comandos' });

    expect(screen.getByText(/recentes/i)).toBeInTheDocument();
    expect(options()[0]).toHaveTextContent('Negrito de teste');
  });

  it('abre sem contexto publicado (páginas fora do editor) e executa ações do aplicativo', async () => {
    render(<CommandPalette userId="teste" />);
    openWithShortcut();
    await screen.findByRole('dialog', { name: 'Paleta de comandos' });

    const titles = options().map((option) => option.textContent ?? '');
    expect(titles.some((text) => text.includes('Gerar PDF'))).toBe(true);
    // Comandos que exigem editor ficam de fora enquanto não há texto aberto.
    expect(titles.some((text) => text.includes('Limpar formatação'))).toBe(false);

    fireEvent.change(input(), { target: { value: 'execucao' } });
    fireEvent.keyDown(input(), { key: 'Enter' });
    await waitFor(() => expect(runAction).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(palette()).toBeNull());
  });

  it('um comando que pede a paleta de novo não a fecha', async () => {
    await openPalette();
    const disposeExtra = registerCommands('teste-paleta-reabrir', [
      {
        id: 'teste.reabrir',
        title: 'Abrir a paleta de teste',
        description: 'Reabre a paleta de comandos',
        group: 'Exibir',
        run: () => {
          window.dispatchEvent(new CustomEvent('editmytex:open-palette'));
        },
      },
    ]);

    try {
      fireEvent.change(input(), { target: { value: 'reabre' } });
      expect(options()).toHaveLength(1);
      fireEvent.click(options()[0]!);

      await waitFor(() => expect(palette()).not.toBeNull());
      expect(input()).toHaveFocus();
      expect(input()).toHaveValue('');
    } finally {
      disposeExtra();
    }
  });

  it('fecha ao clicar fora e devolve o foco ao texto', async () => {
    await openPalette();
    const dialog = screen.getByRole('dialog', { name: 'Paleta de comandos' });
    fireEvent.mouseDown(dialog.parentElement!);

    await waitFor(() => expect(palette()).toBeNull());
    await waitFor(() => expect(editor!.view.dom).toHaveFocus());
  });
});
