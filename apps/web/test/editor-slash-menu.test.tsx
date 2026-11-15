import { describe, expect, it, vi } from 'vitest';
import { act, render, screen, waitFor } from '@testing-library/react';
import type { Editor } from '@tiptap/core';
import { registerCommands } from '../src/commands/registry';
import { EditorHarness, cursorRect } from './editorHarness';

function renderEditor(content?: Parameters<typeof EditorHarness>[0]['content']) {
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

describe('menu de comandos "/"', () => {
  it('abre imediatamente ao digitar "/" e lista os comandos com descrição', async () => {
    const editor = renderEditor();

    act(() => {
      editor.commands.insertContent('/');
    });

    expect(await screen.findByRole('listbox', { name: 'Inserir elemento' })).toBeInTheDocument();
    expect(screen.getByText('Fórmula numerada em destaque')).toBeInTheDocument();
    expect(
      screen.getByText(
        'Cita uma seção, figura, tabela ou equação com número automático',
      ),
    ).toBeInTheDocument();
    expect(screen.getByText('Observação no pé da página')).toBeInTheDocument();
    // O cabeçalho do menu já diz "Inserir": o grupo não repete o rótulo.
    expect(document.querySelectorAll('.slash-menu__group-label')).toHaveLength(0);
    expect(screen.getAllByText('Inserir')).toHaveLength(1);
  });

  it('lê os comandos do registro único (com slash)', async () => {
    const dispose = registerCommands('teste-slash', [
      {
        id: 'teste.citacao-rapida',
        title: 'Citação rápida',
        description: 'Comando vindo de outra fonte do registro',
        group: 'Inserir',
        slash: true,
        run: () => undefined,
      },
    ]);
    const editor = renderEditor();

    try {
      act(() => {
        editor.commands.insertContent('/');
      });
      act(() => {
        editor.commands.insertContent('rapida');
      });

      await screen.findByRole('listbox', { name: 'Inserir elemento' });
      expect(screen.getByText('Comando vindo de outra fonte do registro')).toBeInTheDocument();
    } finally {
      dispose();
    }
  });

  it('filtra pelo texto digitado depois da barra', async () => {
    const editor = renderEditor();

    act(() => {
      editor.commands.insertContent('/');
    });
    act(() => {
      editor.commands.insertContent('eq');
    });

    await screen.findByRole('listbox', { name: 'Inserir elemento' });
    expect(screen.getByText('Fórmula numerada em destaque')).toBeInTheDocument();
    expect(screen.queryByText('observação no pé da página')).not.toBeInTheDocument();
  });

  it('posiciona o menu junto ao cursor, logo abaixo da linha', async () => {
    // jsdom não calcula layout: informa as dimensões da janela para o
    // posicionamento (o navegador faz isso sozinho).
    Object.defineProperty(document.documentElement, 'clientWidth', {
      configurable: true,
      value: 1024,
    });
    Object.defineProperty(document.documentElement, 'clientHeight', {
      configurable: true,
      value: 768,
    });

    const editor = renderEditor();
    const coords = vi
      .spyOn(editor.view, 'coordsAtPos')
      .mockReturnValue(cursorRect(100, 200) as never);

    act(() => {
      editor.commands.insertContent('/');
    });

    const menu = await screen.findByRole('listbox', { name: 'Inserir elemento' });
    await waitFor(() => {
      expect(menu.style.left).toBe('100px');
    });
    // Rect termina em 218; o menu abre 6px abaixo.
    expect(menu.style.top).toBe('224px');
    expect(coords).toHaveBeenCalled();
  });

  it('insere uma nota de rodapé ao escolher o comando', async () => {
    const editor = renderEditor();

    act(() => {
      editor.commands.insertContent('/');
    });
    act(() => {
      editor.commands.insertContent('nota');
    });
    await screen.findByRole('listbox', { name: 'Inserir elemento' });

    act(() => {
      editor.view.dom.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }),
      );
    });

    const json = editor.getJSON();
    const types = JSON.stringify(json);
    expect(types).toContain('"footnote"');
  });
});
