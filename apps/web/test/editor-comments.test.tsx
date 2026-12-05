import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import type { Editor } from '@tiptap/core';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { EditorHarness } from './editorHarness';
import { SelectionMenu, normalizeLinkHref } from '../src/editor/components/SelectionMenu';
import { ToastProvider } from '../src/ui';

function Shell({ onReady }: { onReady: (editor: Editor) => void }) {
  const [editor, setEditor] = useState<Editor | null>(null);
  return (
    <>
      <EditorHarness
        onReady={(instance) => {
          setEditor(instance);
          onReady(instance);
        }}
      />
      {editor ? (
        <SelectionMenu editor={editor} projectId="projeto-1" chapterId="cap-1" />
      ) : null}
    </>
  );
}

function setup() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  let editor: Editor | null = null;
  render(
    <QueryClientProvider client={client}>
      <ToastProvider>
        <Shell
          onReady={(instance) => {
            editor = instance;
          }}
        />
      </ToastProvider>
    </QueryClientProvider>,
  );
  if (!editor) throw new Error('O editor não foi criado.');
  return editor as Editor;
}

describe('comentários a partir da seleção', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('mostra o botão flutuante ao selecionar e envia a âncora de texto', async () => {
    const requests: Array<{ url: string; body: unknown }> = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init?: RequestInit) => {
        requests.push({
          url: String(url),
          body: init?.body ? JSON.parse(String(init.body)) : null,
        });
        return new Response(
          JSON.stringify({
            comment: {
              id: 'c1',
              projectId: 'projeto-1',
              chapterId: 'cap-1',
              authorId: 'u1',
              authorName: 'Autora',
              anchor: { quote: 'Trecho', prefix: '', suffix: 'comentado aqui.' },
              body: 'Rever',
              resolved: false,
              replies: [],
              createdAt: new Date().toISOString(),
            },
          }),
          { status: 201, headers: { 'Content-Type': 'application/json' } },
        );
      }),
    );

    const editor = setup();
    vi.spyOn(editor.view, 'coordsAtPos').mockReturnValue({
      left: 100,
      right: 160,
      top: 120,
      bottom: 138,
    } as never);
    act(() => {
      editor.commands.insertContent('Trecho comentado aqui.');
    });
    act(() => {
      editor.commands.setTextSelection({ from: 1, to: 7 });
    });

    const button = await screen.findByRole('button', { name: 'Comentar' });
    fireEvent.click(button);

    const field = await screen.findByLabelText('Texto do comentário');
    fireEvent.change(field, { target: { value: 'Rever este trecho' } });
    const submit = screen.getAllByRole('button', { name: 'Comentar' }).at(-1)!;
    fireEvent.click(submit);

    await waitFor(() => {
      expect(requests.filter((request) => request.url.includes('/comments'))).toHaveLength(1);
    });
    const commentRequest = requests.find((request) => request.url.includes('/comments'))!;
    expect(commentRequest.url).toContain('/api/projects/projeto-1/comments');
    expect(commentRequest.body).toMatchObject({
      chapterId: 'cap-1',
      body: 'Rever este trecho',
      anchor: { quote: 'Trecho', prefix: '', suffix: 'comentado aqui.' },
    });
  });

  it('destaca comentários abertos no texto', async () => {
    const editor = setup();
    act(() => {
      editor.commands.insertContent('Trecho comentado aqui.');
    });
    act(() => {
      editor.commands.setCommentHighlights([
        {
          id: 'c1',
          projectId: 'projeto-1',
          chapterId: 'cap-1',
          authorId: 'u1',
          authorName: 'Autora',
          anchor: { quote: 'comentado', prefix: 'Trecho ', suffix: ' aqui.' },
          body: 'Rever',
          resolved: false,
          replies: [],
          createdAt: new Date().toISOString(),
        },
      ]);
    });

    await waitFor(() => {
      expect(document.querySelector('[data-comment-id="c1"]')).not.toBeNull();
    });
    expect(document.querySelector('[data-comment-id="c1"]')?.textContent).toBe('comentado');
  });
});

describe('ações do menu de seleção', () => {
  function selectionMenu() {
    return screen.queryByRole('menu', { name: 'Ações do trecho' });
  }

  function renderSelection() {
    const editor = setup();
    vi.spyOn(editor.view, 'coordsAtPos').mockReturnValue({
      left: 100,
      right: 160,
      top: 120,
      bottom: 138,
    } as never);
    act(() => {
      editor.commands.insertContent('Trecho em destaque no texto.');
    });
    act(() => {
      editor.commands.setTextSelection({ from: 1, to: 7 });
    });
    return editor;
  }

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('oferece negrito, itálico e link junto de comentar', async () => {
    const editor = renderSelection();

    expect(await screen.findByRole('button', { name: 'Negrito' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Itálico' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Link' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Comentar' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Negrito' }));
    expect(editor.isActive('bold')).toBe(true);
    expect(editor.getHTML()).toContain('<strong>Trecho</strong>');

    fireEvent.click(screen.getByRole('button', { name: 'Itálico' }));
    expect(editor.isActive('italic')).toBe(true);
  });

  it('aplica um link com endereço normalizado', async () => {
    const editor = renderSelection();

    fireEvent.click(await screen.findByRole('button', { name: 'Link' }));
    const field = await screen.findByLabelText('Endereço do link');
    fireEvent.change(field, { target: { value: 'exemplo.com' } });
    fireEvent.click(screen.getByRole('button', { name: 'Aplicar' }));

    await waitFor(() => {
      expect(editor.getHTML()).toContain('href="https://exemplo.com"');
    });
  });

  it('some ao perder o foco do texto, mas continua ao focar um campo do menu', async () => {
    const editor = renderSelection();
    fireEvent.click(await screen.findByRole('button', { name: 'Link' }));
    const field = await screen.findByLabelText('Endereço do link');

    // O foco vai para o campo de link: o menu precisa continuar aberto.
    fireEvent.blur(editor.view.dom, { relatedTarget: field });
    expect(selectionMenu()).not.toBeNull();

    // Foco fora do texto e do menu (barra de ferramentas, por exemplo).
    fireEvent.blur(editor.view.dom);
    await waitFor(() => expect(selectionMenu()).toBeNull());
  });

  it('normaliza endereços e recusa o que não é navegável', () => {
    expect(normalizeLinkHref('exemplo.com')).toBe('https://exemplo.com');
    expect(normalizeLinkHref('https://editmytex.app/guia')).toBe('https://editmytex.app/guia');
    expect(normalizeLinkHref('pessoa@exemplo.com')).toBe('mailto:pessoa@exemplo.com');
    expect(normalizeLinkHref('  ')).toBeNull();
    expect(normalizeLinkHref('javascript:alert(1)')).toBeNull();
  });
});
