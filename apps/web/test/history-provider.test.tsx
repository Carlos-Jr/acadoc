import { act, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CommitTrigger, ProjectCommit, ProjectRole } from '@editmytex/shared';
import { HistoryProvider, HistoryStatus } from '../src/history';
import { jsonResponse, makeCommit, makeProject, PROJECT_ID } from './history-fixtures';

interface RecordedRequest {
  url: string;
  method: string;
  body: unknown;
  keepalive: boolean | undefined;
}

const fetchMock = vi.fn<typeof fetch>();
let requests: RecordedRequest[] = [];
let listedCommits: ProjectCommit[] = [];
let commitHandler: (body: { trigger: CommitTrigger; label?: string }) => Promise<Response>;

async function flushMicrotasks(times = 6): Promise<void> {
  await act(async () => {
    for (let index = 0; index < times; index += 1) {
      await Promise.resolve();
    }
  });
}

function postRequests(): RecordedRequest[] {
  return requests.filter(
    (request) =>
      request.method === 'POST' && request.url === `/api/projects/${PROJECT_ID}/commits`,
  );
}

function setup(activeChapterId: string | null = 'c1', role?: ProjectRole) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const tree = (chapter: string | null) => (
    <QueryClientProvider client={client}>
      <HistoryProvider projectId={PROJECT_ID} activeChapterId={chapter} role={role}>
        <div>Editor</div>
        <HistoryStatus />
      </HistoryProvider>
    </QueryClientProvider>
  );
  const result = render(tree(activeChapterId));
  return {
    client,
    result,
    rerender: (chapter: string | null) => result.rerender(tree(chapter)),
  };
}

function emitSaved(chapterId = 'c1'): void {
  act(() => {
    window.dispatchEvent(new CustomEvent('editmytex:chapter-saved', { detail: { chapterId } }));
  });
}

beforeEach(() => {
  requests = [];
  listedCommits = [];
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
  commitHandler = async (body) =>
    jsonResponse(
      {
        commit: makeCommit({
          id: `k-${requests.length}`,
          trigger: body.trigger,
          label: body.label ?? null,
          createdAt: new Date().toISOString(),
        }),
      },
      201,
    );

  fetchMock.mockImplementation(async (input, init) => {
    const url = String(input);
    const method = (init?.method ?? 'GET').toUpperCase();
    const body = typeof init?.body === 'string' ? JSON.parse(init.body) : undefined;
    requests.push({ url, method, body, keepalive: (init as RequestInit | undefined)?.keepalive });

    if (method === 'POST' && url === `/api/projects/${PROJECT_ID}/commits`) {
      return commitHandler(body);
    }
    if (url.startsWith(`/api/projects/${PROJECT_ID}/commits?`)) {
      return jsonResponse({ commits: listedCommits });
    }
    if (url === `/api/projects/${PROJECT_ID}`) {
      return jsonResponse({ project: makeProject() });
    }
    return jsonResponse({});
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('pontos automáticos do histórico', () => {
  it('cria ponto após 2 minutos sem digitar, quando houve salvamento', async () => {
    vi.useFakeTimers();
    setup();
    await flushMicrotasks();

    emitSaved();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(119_000);
    });
    expect(postRequests()).toHaveLength(0);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(2_000);
    });
    expect(postRequests()).toHaveLength(1);
    expect(postRequests()[0]?.body).toEqual({ trigger: 'idle' });

    // Sem novo salvamento, o mesmo período não gera outro ponto (dedupe).
    await act(async () => {
      await vi.advanceTimersByTimeAsync(120_000);
    });
    expect(postRequests()).toHaveLength(1);
  });

  it('não cria ponto quando não houve salvamento no período', async () => {
    vi.useFakeTimers();
    setup();
    await flushMicrotasks();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(125_000);
    });

    expect(postRequests()).toHaveLength(0);
  });

  it('cria um novo ponto a cada período com novo salvamento', async () => {
    vi.useFakeTimers();
    setup();
    await flushMicrotasks();

    emitSaved();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(121_000);
    });
    expect(postRequests()).toHaveLength(1);

    emitSaved();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(121_000);
    });
    expect(postRequests()).toHaveLength(2);
    expect(postRequests().map((request) => (request.body as { trigger: string }).trigger)).toEqual([
      'idle',
      'idle',
    ]);
  });

  it('reinicia a contagem a cada digitação', async () => {
    vi.useFakeTimers();
    setup();
    await flushMicrotasks();

    emitSaved();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(90_000);
    });
    act(() => {
      window.dispatchEvent(new CustomEvent('editmytex:user-typing'));
    });

    await act(async () => {
      await vi.advanceTimersByTimeAsync(90_000);
    });
    expect(postRequests()).toHaveLength(0);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(40_000);
    });
    expect(postRequests()).toHaveLength(1);
    expect(postRequests()[0]?.body).toEqual({ trigger: 'idle' });
  });

  it('cria ponto ao trocar de capítulo quando há mudanças', async () => {
    vi.useFakeTimers();
    const view = setup('c1');
    await flushMicrotasks();

    emitSaved('c1');
    await flushMicrotasks();
    view.rerender('c2');
    await flushMicrotasks();

    expect(postRequests()).toHaveLength(1);
    expect(postRequests()[0]?.body).toEqual({ trigger: 'switch' });
  });

  it('espera o salvamento pendente do capítulo anterior antes do ponto', async () => {
    vi.useFakeTimers();
    const view = setup('c1');
    await flushMicrotasks();

    // A troca acontece antes de o salvamento do capítulo fechar.
    view.rerender('c2');
    await flushMicrotasks();
    expect(postRequests()).toHaveLength(0);

    emitSaved('c1');
    await flushMicrotasks();

    expect(postRequests()).toHaveLength(1);
    expect(postRequests()[0]?.body).toEqual({ trigger: 'switch' });
  });

  it('cria ponto ao esconder a página, com keepalive', async () => {
    setup();
    await flushMicrotasks();

    emitSaved();
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => 'hidden',
    });
    try {
      act(() => {
        document.dispatchEvent(new Event('visibilitychange'));
      });
      await flushMicrotasks();
    } finally {
      delete (document as { visibilityState?: string }).visibilityState;
    }

    expect(postRequests()).toHaveLength(1);
    expect(postRequests()[0]?.body).toEqual({ trigger: 'leave' });
    expect(postRequests()[0]?.keepalive).toBe(true);
  });

  it('cria ponto ao sair da página pelo pagehide', async () => {
    setup();
    await flushMicrotasks();

    emitSaved();
    act(() => {
      window.dispatchEvent(new Event('pagehide'));
    });
    await flushMicrotasks();

    expect(postRequests()).toHaveLength(1);
    expect(postRequests()[0]?.body).toEqual({ trigger: 'leave' });
    expect(postRequests()[0]?.keepalive).toBe(true);
  });

  it('cria ponto antes de gerar o PDF', async () => {
    setup();
    await flushMicrotasks();

    act(() => {
      window.dispatchEvent(new CustomEvent('editmytex:before-compile'));
    });
    await flushMicrotasks();

    expect(postRequests()).toHaveLength(1);
    expect(postRequests()[0]?.body).toEqual({ trigger: 'compile' });
  });

  it('nunca faz dois pedidos de ponto ao mesmo tempo', async () => {
    const pending: Array<() => void> = [];
    let active = 0;
    let maxActive = 0;

    commitHandler = async (body) => {
      active += 1;
      maxActive = Math.max(maxActive, active);
      await new Promise<void>((resolve) => pending.push(resolve));
      active -= 1;
      return jsonResponse(
        { commit: makeCommit({ id: `k${active}`, trigger: body.trigger }) },
        201,
      );
    };

    setup();
    await flushMicrotasks();

    emitSaved();
    act(() => {
      window.dispatchEvent(new CustomEvent('editmytex:before-compile'));
      window.dispatchEvent(new CustomEvent('editmytex:before-compile'));
    });
    await flushMicrotasks();

    // Um pedido em andamento; o segundo fica na fila.
    expect(pending).toHaveLength(1);
    expect(maxActive).toBe(1);

    pending.shift()?.();
    await flushMicrotasks();

    expect(pending).toHaveLength(1);
    expect(maxActive).toBe(1);

    pending.shift()?.();
    await flushMicrotasks();

    expect(postRequests()).toHaveLength(2);
    expect(maxActive).toBe(1);
  });

  it('não cria pontos automáticos para revisores', async () => {
    setup('c1', 'reviewer');
    await flushMicrotasks();

    emitSaved();
    act(() => {
      window.dispatchEvent(new CustomEvent('editmytex:before-compile'));
      window.dispatchEvent(new Event('pagehide'));
    });
    await flushMicrotasks();

    expect(postRequests()).toHaveLength(0);
  });

  it('mostra no indicador quando o último ponto foi salvo', async () => {
    listedCommits = [
      makeCommit({ id: 'k9', createdAt: new Date(Date.now() - 3 * 60_000).toISOString() }),
    ];
    setup();
    await flushMicrotasks();

    expect(
      await screen.findByRole('button', { name: /ponto salvo há 3 min/i }),
    ).toBeInTheDocument();
  });
});
