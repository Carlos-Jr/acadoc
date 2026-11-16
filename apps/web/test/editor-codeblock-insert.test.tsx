import { useCallback, useState } from 'react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Editor } from '@tiptap/core';
import { CommandPalette } from '../src/commands/CommandPalette';
import { CommandContextProvider } from '../src/commands/registry';
import type { CommandContext } from '../src/commands/types';
import { EditorHarness } from './editorHarness';
import { Toolbar } from '../src/editor/Toolbar';
import { useProjectData } from '../src/editor/projectStore';
import { forgetCodeLanguage, rememberCodeLanguage } from '../src/editor/code/lastLanguage';

/**
 * Inserção do bloco de código pelo menu "+" e pela paleta: os dois caminhos
 * executam o mesmo comando do registro (`codeBlock`).
 */
function Harness({
  palette,
  onEditor,
}: {
  palette: boolean;
  onEditor: (editor: Editor) => void;
}) {
  const [editor, setEditor] = useState<Editor | null>(null);
  const [context, setContext] = useState<CommandContext | null>(null);

  const handleReady = useCallback(
    (instance: Editor) => {
      onEditor(instance);
      setEditor((current) => (current === instance ? current : instance));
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
              navigate: () => undefined,
            },
      );
    },
    [onEditor],
  );

  return (
    <>
      <EditorHarness onReady={handleReady} />
      {editor ? <Toolbar editor={editor} /> : null}
      {palette && context ? (
        <CommandContextProvider value={context} userId="teste">
          <CommandPalette userId="teste" />
        </CommandContextProvider>
      ) : null}
    </>
  );
}

async function renderHarness(options: { palette?: boolean } = {}): Promise<Editor> {
  let ready: Editor | null = null;
  render(
    <Harness palette={options.palette ?? false} onEditor={(instance) => (ready = instance)} />,
  );
  await screen.findByRole('toolbar', { name: 'Formatação do texto' });
  await waitFor(() => expect(ready).not.toBeNull());
  return ready as unknown as Editor;
}

function codeBlocks(editor: Editor): Array<Record<string, unknown>> {
  return (editor.getJSON().content ?? [])
    .filter((node) => node.type === 'codeBlock')
    .map((node) => (node.attrs ?? {}) as Record<string, unknown>);
}

/** Opção da paleta pelo título (o texto do item traz também a descrição). */
async function findOption(title: string): Promise<HTMLElement> {
  const options = await screen.findAllByRole('option');
  const option = options.find((item) => item.textContent?.includes(title));
  if (!option) throw new Error(`A paleta não listou "${title}".`);
  return option;
}

function openPalette(): HTMLElement {
  fireEvent.keyDown(window, { key: 'k', ctrlKey: true });
  return screen.getByRole('combobox', { name: 'Buscar comando' });
}

beforeEach(() => {
  useProjectData.getState().clear();
  forgetCodeLanguage('projeto-1');
});

afterEach(() => {
  useProjectData.getState().clear();
  forgetCodeLanguage('projeto-1');
});

describe('bloco de código pelo menu "+"', () => {
  it('insere o bloco com a última linguagem do projeto e o foco dentro dele', async () => {
    const user = userEvent.setup();
    const editor = await renderHarness();
    act(() => {
      useProjectData.getState().setProject('projeto-1');
    });
    rememberCodeLanguage('projeto-1', 'python');

    await user.click(screen.getByRole('button', { name: 'Mais inserções' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Inserir bloco de código' }));

    await waitFor(() => expect(codeBlocks(editor)).toHaveLength(1));
    expect(codeBlocks(editor)[0]).toEqual({ language: 'python', lineNumbers: false });
    expect(editor.state.selection.$from.parent.type.name).toBe('codeBlock');
    // O parágrafo abaixo do bloco deixa a escrita continuar depois do código.
    expect(editor.getJSON().content?.at(-1)?.type).toBe('paragraph');
  });

  it('sem linguagem usada antes, o bloco nasce em "Texto simples"', async () => {
    const user = userEvent.setup();
    const editor = await renderHarness();
    act(() => {
      useProjectData.getState().setProject('projeto-1');
    });

    await user.click(screen.getByRole('button', { name: 'Mais inserções' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Inserir bloco de código' }));

    await waitFor(() => expect(codeBlocks(editor)).toHaveLength(1));
    expect(codeBlocks(editor)[0]?.language).toBeNull();
  });
});

describe('bloco de código pela paleta de comandos', () => {
  it('aparece na busca e insere o bloco', async () => {
    const editor = await renderHarness({ palette: true });

    const input = openPalette();
    await screen.findByRole('dialog', { name: 'Paleta de comandos' });
    fireEvent.change(input, { target: { value: 'bloco' } });

    const all = await screen.findAllByRole('option');
    const option = all.find((item) => item.textContent?.includes('Bloco de código'));
    if (!option) throw new Error('A paleta não listou "Bloco de código".');
    fireEvent.click(option);

    await waitFor(() => expect(codeBlocks(editor)).toHaveLength(1));
    expect(editor.state.selection.$from.parent.type.name).toBe('codeBlock');
  });

  it('também é encontrado pela palavra "codigo"', async () => {
    await renderHarness({ palette: true });

    const input = openPalette();
    await screen.findByRole('dialog', { name: 'Paleta de comandos' });
    fireEvent.change(input, { target: { value: 'codigo' } });

    await waitFor(async () => expect(await findOption('Bloco de código')).toBeInTheDocument());
  });
});
