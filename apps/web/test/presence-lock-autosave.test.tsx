import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { fireEvent, act, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { defaultSettings, type Chapter, type Project } from '@editmytex/shared';
import type { Editor } from '@tiptap/core';
import { ChapterEditor } from '../src/editor/ChapterEditor';
import { AUTOSAVE_DEBOUNCE_MS } from '../src/editor/useChapterAutosave';
import { usePresenceStore } from '../src/presence';
import { ToastProvider } from '../src/ui';
import { queryKeys } from '../src/api/keys';

const projectId = 'projeto-1';

const project: Project = {
  id: projectId,
  title: 'Dissertação',
  template: 'dissertacao',
  updatedAt: '2026-03-01T10:00:00.000Z',
  role: 'owner',
  ownerName: 'Autora',
  createdAt: '2026-03-01T10:00:00.000Z',
  settings: defaultSettings('dissertacao', 'Dissertação'),
};

function makeChapter(): Chapter {
  return {
    id: 'cap-1',
    projectId,
    title: 'Introdução',
    kind: 'chapter',
    position: 0,
    included: true,
    wordGoal: null,
    notes: '',
    updatedAt: '2026-03-01T10:00:00.000Z',
    content: {
      type: 'doc',
      content: [
        {
          type: 'heading',
          attrs: { level: 1, label: 'sec-introducao' },
          content: [{ type: 'text', text: 'Introdução' }],
        },
        { type: 'paragraph', content: [{ type: 'text', text: 'Texto inicial.' }] },
      ],
    },
  };
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

const LOCKED_MESSAGE = 'Maria Souza está editando este capítulo.';

function setupFetch() {
  const patches: unknown[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = (init?.method ?? 'GET').toUpperCase();
      if (method === 'PATCH' && url.includes('/chapters/')) {
        patches.push(JSON.parse(String(init?.body ?? '{}')));
        return jsonResponse({ error: 'locked', message: LOCKED_MESSAGE }, 423);
      }
      return jsonResponse({ acronyms: [], comments: [], enabled: false, entries: [], images: [] });
    }),
  );
  return { patches };
}

interface PresenceProps {
  editable: boolean;
  holder: { displayName: string; color: string; self: boolean } | null;
  notice: string | null;
}

function renderChapter(
  chapter: Chapter,
  presence: PresenceProps,
  onReady: (editor: Editor | null) => void,
  onLockLost?: () => void,
) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  client.setQueryData(queryKeys.project(projectId), project);
  return render(
    <QueryClientProvider client={client}>
      <ToastProvider>
        <ChapterEditor
          projectId={projectId}
          chapter={chapter}
          onStateChange={() => undefined}
          onEditorReady={onReady}
          presence={presence}
          onLockLost={onLockLost}
        />
      </ToastProvider>
    </QueryClientProvider>,
  );
}

/** Avança o relógio simulado pela pausa de digitação que dispara o salvamento. */
async function passAutosaveDelay() {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(AUTOSAVE_DEBOUNCE_MS);
  });
}

describe('bloqueio de escrita por capítulo no editor', () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    usePresenceStore.getState().clear();
    window.localStorage.clear();
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: vi.fn(async () => undefined) },
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    usePresenceStore.getState().clear();
  });

  it('não envia PATCH sem o bloqueio desta sessão (modo leitura)', async () => {
    const { patches } = setupFetch();
    const chapter = makeChapter();
    let editor: Editor | null = null;
    renderChapter(chapter, { editable: false, holder: null, notice: null }, (instance) => {
      editor = instance;
    });
    await waitFor(() => expect(editor).not.toBeNull());

    act(() => {
      editor!.commands.insertContentAt(editor!.state.doc.content.size, {
        type: 'text',
        text: ' Texto que não deve sair.',
      });
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2_000);
    });

    expect(patches).toHaveLength(0);
    expect(editor!.isEditable).toBe(false);
  });

  it('com 423, entra em leitura, guarda o texto local e oferece copiar', async () => {
    const { patches } = setupFetch();
    const chapter = makeChapter();
    const onLockLost = vi.fn();
    let editor: Editor | null = null;

    renderChapter(chapter, { editable: true, holder: null, notice: null }, (instance) => {
      editor = instance;
    }, onLockLost);
    await waitFor(() => expect(editor).not.toBeNull());
    expect(editor!.isEditable).toBe(true);

    act(() => {
      editor!.commands.insertContentAt(editor!.state.doc.content.size, {
        type: 'text',
        text: ' Minha alteração.',
      });
    });
    await passAutosaveDelay();

    const alert = await screen.findByRole('alert', { name: 'Edição bloqueada' });
    expect(alert).toHaveTextContent(LOCKED_MESSAGE);
    expect(patches).toHaveLength(1);
    expect(onLockLost).toHaveBeenCalledTimes(1);

    // O texto local não se perde: fica guardado no navegador.
    const stored = window.localStorage.getItem('editmytex:bloqueado:projeto-1:cap-1');
    expect(stored).toContain('Minha alteração.');
    await waitFor(() => expect(editor!.isEditable).toBe(false));

    fireEvent.click(screen.getByRole('button', { name: 'Copiar minhas alterações' }));
    expect(navigator.clipboard.writeText).toHaveBeenCalledWith(
      expect.stringContaining('Minha alteração.'),
    );
    await screen.findByRole('button', { name: 'Copiado' });
  });

  it('ao receber o bloqueio de volta, sai da leitura sem apagar o aviso do texto guardado', async () => {
    setupFetch();
    const chapter = makeChapter();
    let editor: Editor | null = null;
    const onReady = (instance: Editor | null) => {
      editor = instance;
    };
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    client.setQueryData(queryKeys.project(projectId), project);
    const tree = (presence: PresenceProps) => (
      <QueryClientProvider client={client}>
        <ToastProvider>
          <ChapterEditor
            projectId={projectId}
            chapter={chapter}
            onStateChange={() => undefined}
            onEditorReady={onReady}
            presence={presence}
          />
        </ToastProvider>
      </QueryClientProvider>
    );

    const view = render(tree({ editable: true, holder: null, notice: null }));
    await waitFor(() => expect(editor).not.toBeNull());

    act(() => {
      editor!.commands.insertContentAt(editor!.state.doc.content.size, {
        type: 'text',
        text: ' Versão local.',
      });
    });
    await passAutosaveDelay();
    await screen.findByRole('alert', { name: 'Edição bloqueada' });
    await waitFor(() => expect(editor!.isEditable).toBe(false));

    // O próximo heartbeat mostra a outra pessoa: continua somente leitura.
    view.rerender(
      tree({
        editable: false,
        holder: { displayName: 'Maria Souza', color: '#0f766e', self: false },
        notice: null,
      }),
    );
    await screen.findByText(/Você pode ler/);
    expect(editor!.isEditable).toBe(false);

    // A pessoa sai: o hook de presença recarrega o capítulo e libera a edição.
    view.rerender(tree({ editable: true, holder: null, notice: 'Agora você pode editar' }));

    await waitFor(() => expect(editor!.isEditable).toBe(true));
    // As alterações locais continuam disponíveis para cópia até serem dispensadas.
    expect(
      screen.getByRole('button', { name: 'Copiar minhas alterações' }),
    ).toBeInTheDocument();

    await userEvent.setup({ advanceTimers: vi.advanceTimersByTime }).click(
      screen.getByRole('button', { name: 'Dispensar aviso de bloqueio' }),
    );
    expect(screen.queryByRole('alert', { name: 'Edição bloqueada' })).not.toBeInTheDocument();
    expect(window.localStorage.getItem('editmytex:bloqueado:projeto-1:cap-1')).toBeNull();
  });

  it('mostra quem está editando no topo do texto', async () => {
    setupFetch();
    const chapter = makeChapter();
    renderChapter(
      chapter,
      { editable: false, holder: { displayName: 'Maria Souza', color: '#0f766e', self: false }, notice: null },
      () => undefined,
    );

    expect(await screen.findByText(/está editando este capítulo/)).toBeInTheDocument();
    expect(screen.getByText(/a edição libera quando essa pessoa sair/)).toBeInTheDocument();
  });
});
