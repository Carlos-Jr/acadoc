import { contentHash } from '@editmytex/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { defaultSettings, type Chapter, type Project } from '@editmytex/shared';
import type { Editor } from '@tiptap/core';
import { ChapterEditor } from '../src/editor/ChapterEditor';
import {
  AUTOSAVE_DEBOUNCE_MS,
  AUTOSAVE_MAX_WAIT_MS,
  type SaveState,
} from '../src/editor/useChapterAutosave';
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

function makeChapter(overrides: Partial<Chapter> = {}): Chapter {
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
    ...overrides,
  };
}

interface PatchRecord {
  body: {
    content?: { type: string };
    title?: string;
    baseContentHash?: string;
  };
}

interface FetchOptions {
  /** Atraso da resposta do PATCH, para simular salvamento ainda em andamento. */
  patchDelayMs?: number;
  patchStatus?: number;
  serverChapter?: Chapter;
}

function contentWithText(text: string): Chapter['content'] {
  return {
    type: 'doc',
    content: [
      {
        type: 'heading',
        attrs: { level: 1, label: 'sec-introducao' },
        content: [{ type: 'text', text: 'Introdução' }],
      },
      { type: 'paragraph', content: [{ type: 'text', text }] },
    ],
  };
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function setupFetch(chapter: Chapter, options: FetchOptions = {}) {
  const patches: PatchRecord[] = [];
  const commits: Array<{ trigger: string; label?: string }> = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = (init?.method ?? 'GET').toUpperCase();
      if (method === 'PATCH' && url.includes('/chapters/')) {
        const body = JSON.parse(String(init?.body ?? '{}')) as PatchRecord['body'];
        patches.push({ body });
        if (options.patchDelayMs) await new Promise((resolve) => setTimeout(resolve, options.patchDelayMs));
        if (options.patchStatus && options.patchStatus >= 400) {
          return jsonResponse({ error: 'conflict', message: 'Versão mais nova no servidor.' }, options.patchStatus);
        }
        return jsonResponse({
          chapter: {
            ...chapter,
            content: body.content,
            title: body.title ?? chapter.title,
            updatedAt: '2026-03-01T11:00:00.000Z',
          },
        });
      }
      if (method === 'POST' && url.endsWith('/commits')) {
        commits.push(JSON.parse(String(init?.body ?? '{}')) as { trigger: string; label?: string });
        return jsonResponse({ commit: null }, 200);
      }
      if (method === 'GET' && /\/chapters\/[^/]+$/.test(url)) {
        const server = options.serverChapter ?? chapter;
        return jsonResponse({ chapter: server });
      }
      return jsonResponse({ acronyms: [], comments: [], enabled: false, entries: [], images: [] });
    }),
  );
  return { patches, commits };
}

function renderChapter(
  chapter: Chapter,
  onReady: (editor: Editor | null) => void,
  onStateChange: (state: SaveState) => void = () => undefined,
) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  client.setQueryData(queryKeys.project(projectId), project);
  return render(
    <QueryClientProvider client={client}>
      <ToastProvider>
        <ChapterEditor
          projectId={projectId}
          chapter={chapter}
          onStateChange={onStateChange}
          onEditorReady={onReady}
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

describe('salvamento automático do capítulo', () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('não envia PATCH ao abrir um capítulo sem alterações do usuário', async () => {
    const chapter = makeChapter();
    const { patches } = setupFetch(chapter);
    let editor: Editor | null = null;

    renderChapter(chapter, (instance) => {
      editor = instance;
    });
    await waitFor(() => expect(editor).not.toBeNull());

    await act(async () => {
      await vi.advanceTimersByTimeAsync(2_000);
    });

    expect(patches).toHaveLength(0);
  });

  it('envia o conteúdo alterado com o hash do texto em que se baseou', async () => {
    const chapter = makeChapter();
    const { patches } = setupFetch(chapter);
    let editor: Editor | null = null;

    renderChapter(chapter, (instance) => {
      editor = instance;
    });
    await waitFor(() => expect(editor).not.toBeNull());

    act(() => {
      editor!.commands.insertContentAt(editor!.state.doc.content.size, {
        type: 'text',
        text: ' Nova frase.',
      });
    });
    await passAutosaveDelay();

    await waitFor(() => expect(patches).toHaveLength(1), { timeout: 3_000 });
    expect(patches[0]?.body.title).toBe('Introdução');
    expect(patches[0]?.body.baseContentHash).toBe(contentHash(chapter.content));
    expect(JSON.stringify(patches[0]?.body.content)).toContain('Nova frase.');
  });

  it('não salva a cada tecla: espera a pausa de digitação', async () => {
    const chapter = makeChapter();
    const { patches } = setupFetch(chapter);
    let editor: Editor | null = null;
    renderChapter(chapter, (instance) => {
      editor = instance;
    });
    await waitFor(() => expect(editor).not.toBeNull());

    for (const letter of ['a', 'b', 'c', 'd', 'e']) {
      act(() => {
        editor!.commands.insertContentAt(editor!.state.doc.content.size, { type: 'text', text: letter });
      });
      await act(async () => {
        await vi.advanceTimersByTimeAsync(1_000);
      });
    }
    expect(patches).toHaveLength(0);

    await passAutosaveDelay();
    await waitFor(() => expect(patches).toHaveLength(1));
    expect(JSON.stringify(patches[0]?.body.content)).toContain('"text":"e"');
  });

  it('durante a digitação o estado é "pendente"; "salvando" só enquanto o envio acontece', async () => {
    const chapter = makeChapter();
    const { patches } = setupFetch(chapter, { patchDelayMs: 500 });
    const states: SaveState[] = [];
    let editor: Editor | null = null;
    renderChapter(
      chapter,
      (instance) => {
        editor = instance;
      },
      (state) => states.push(state),
    );
    await waitFor(() => expect(editor).not.toBeNull());

    for (const letter of ['a', 'b', 'c']) {
      act(() => {
        editor!.commands.insertContentAt(editor!.state.doc.content.size, { type: 'text', text: letter });
      });
      await act(async () => {
        await vi.advanceTimersByTimeAsync(500);
      });
    }
    expect(patches).toHaveLength(0);
    expect(states.at(-1)).toBe('pending');
    expect(states).not.toContain('saving');

    // A última tecla foi há 500 ms: o envio sai depois do restante da pausa.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(AUTOSAVE_DEBOUNCE_MS - 500 + 100);
    });
    await waitFor(() => expect(patches).toHaveLength(1));
    expect(states.at(-1)).toBe('saving');

    await act(async () => {
      await vi.advanceTimersByTimeAsync(600);
    });
    await waitFor(() => expect(states.at(-1)).toBe('saved'));
  });

  it('salva durante digitação contínua ao atingir a espera máxima', async () => {
    const chapter = makeChapter();
    const { patches } = setupFetch(chapter);
    let editor: Editor | null = null;
    renderChapter(chapter, (instance) => {
      editor = instance;
    });
    await waitFor(() => expect(editor).not.toBeNull());

    const typingInterval = 1_000;
    const keystrokes = AUTOSAVE_MAX_WAIT_MS / typingInterval + 1;
    for (let i = 0; i < keystrokes; i += 1) {
      act(() => {
        editor!.commands.insertContentAt(editor!.state.doc.content.size, { type: 'text', text: 'x' });
      });
      await act(async () => {
        await vi.advanceTimersByTimeAsync(typingInterval);
      });
    }

    await waitFor(() => expect(patches).toHaveLength(1));
  });

  it('digitar durante um salvamento em andamento espera a resposta e usa a nova base (sem falso conflito)', async () => {
    const chapter = makeChapter();
    const { patches } = setupFetch(chapter, { patchDelayMs: 1_500 });
    let editor: Editor | null = null;
    renderChapter(chapter, (instance) => {
      editor = instance;
    });
    await waitFor(() => expect(editor).not.toBeNull());

    act(() => {
      editor!.commands.insertContentAt(editor!.state.doc.content.size, { type: 'text', text: ' Primeira.' });
    });
    await passAutosaveDelay();
    await waitFor(() => expect(patches).toHaveLength(1), { timeout: 3_000 });

    // o primeiro PATCH ainda não voltou: o usuário continua escrevendo
    act(() => {
      editor!.commands.insertContentAt(editor!.state.doc.content.size, { type: 'text', text: ' Segunda.' });
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(4_000);
    });

    await waitFor(() => expect(patches).toHaveLength(2), { timeout: 5_000 });
    // a base do segundo envio é o texto confirmado pelo primeiro, não o original
    expect(patches[1]?.body.baseContentHash).toBe(contentHash(patches[0]!.body.content as never));
    expect(patches[1]?.body.baseContentHash).not.toBe(contentHash(chapter.content));
    expect(JSON.stringify(patches[1]?.body.content)).toContain('Segunda.');
  });

  it('em conflito, guarda a versão local, mostra o aviso e carrega a versão do servidor', async () => {
    const chapter = makeChapter();
    const serverChapter = makeChapter({
      content: contentWithText('Versão do servidor.'),
      updatedAt: '2026-03-01T12:00:00.000Z',
    });
    const { patches, commits } = setupFetch(chapter, {
      patchStatus: 409,
      serverChapter,
    });
    let editor: Editor | null = null;

    renderChapter(chapter, (instance) => {
      editor = instance;
    });
    await waitFor(() => expect(editor).not.toBeNull());

    act(() => {
      editor!.commands.insertContentAt(editor!.state.doc.content.size, {
        type: 'text',
        text: ' Minha versão local.',
      });
    });
    await passAutosaveDelay();

    expect(await screen.findByRole('alert', { name: 'Conflito de versão' })).toBeInTheDocument();
    expect(screen.getByText(/alterado em outro lugar/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Copiar minha versão' })).toBeInTheDocument();
    await waitFor(() => {
      expect(JSON.stringify(editor!.getJSON())).toContain('Versão do servidor.');
    });
    expect(patches).toHaveLength(1);
    expect(commits.at(-1)).toEqual({
      trigger: 'manual',
      label: 'Versão local não salva (conflito)',
    });
    const stored = window.localStorage.getItem('editmytex:conflito:projeto-1:cap-1');
    expect(stored).toContain('Minha versão local.');
  });

  it('recarrega o capítulo ao receber editmytex:restored sem salvar por cima', async () => {
    const chapter = makeChapter();
    const fresh = makeChapter({
      content: contentWithText('Versão restaurada.'),
      updatedAt: '2026-03-01T13:00:00.000Z',
    });
    const { patches } = setupFetch(chapter, { serverChapter: fresh });
    let editor: Editor | null = null;

    renderChapter(chapter, (instance) => {
      editor = instance;
    });
    await waitFor(() => expect(editor).not.toBeNull());

    act(() => {
      window.dispatchEvent(
        new CustomEvent('editmytex:restored', { detail: { projectId } }),
      );
    });

    await waitFor(() => {
      expect(JSON.stringify(editor!.getJSON())).toContain('Versão restaurada.');
    });
    expect(patches).toHaveLength(0);
  });
});
