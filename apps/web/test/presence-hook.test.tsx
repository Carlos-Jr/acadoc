import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen, waitFor } from '@testing-library/react';
import type { Editor } from '@tiptap/core';
import type { PresenceHeartbeat, PresenceState } from '@editmytex/shared';
import {
  PresenceGrantedNote,
  PresenceHolderBar,
  resetPresenceSessionKey,
  usePresence,
} from '../src/presence';
import { usePresenceStore } from '../src/presence/store';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function stateWith(
  overrides: Partial<PresenceState> & { otherName?: string } = {},
): PresenceState {
  const { otherName, ...rest } = overrides;
  return {
    others: otherName
      ? [
          {
            userId: 'u2',
            displayName: otherName,
            color: '#0f766e',
            sessionKey: 'sessao-maria',
            chapterId: 'c1',
            blockIndex: 1,
            lastSeenAt: '2026-04-01T12:00:00.000Z',
          },
        ]
      : [],
    locks: otherName
      ? [
          {
            chapterId: 'c1',
            userId: 'u2',
            displayName: otherName,
            sessionKey: 'sessao-maria',
            since: '2026-04-01T12:00:00.000Z',
          },
        ]
      : [],
    lockGranted: false,
    ...rest,
  };
}

interface HarnessProps {
  chapterId?: string | null;
  canWrite?: boolean;
  reloadLatest?: () => Promise<void>;
  editor?: Editor | null;
}

function Harness({ chapterId = 'c1', canWrite = true, reloadLatest, editor = null }: HarnessProps) {
  const presence = usePresence('p1', chapterId, editor, {
    canWrite,
    currentUserId: 'u1',
    reloadLatest,
  });
  return (
    <div>
      <span data-testid="editable">{String(presence.editable)}</span>
      <span data-testid="holder">{presence.holder?.displayName ?? ''}</span>
      <span data-testid="notice">{presence.notice ?? ''}</span>
      <span data-testid="granted">{String(presence.granted)}</span>
      <span data-testid="pending">{String(presence.pending)}</span>
      <button type="button" onClick={presence.refresh}>
        Pedir bloqueio
      </button>
      {/* Mesma regra do ChapterEditor: quem está editando tem prioridade sobre o aviso. */}
      {presence.holder ? (
        <PresenceHolderBar name={presence.holder.displayName} color={presence.holder.color} />
      ) : presence.notice ? (
        <PresenceGrantedNote text={presence.notice} />
      ) : null}
    </div>
  );
}

/** Editor mínimo: o hook só usa `on`/`off` e o índice do bloco do cursor. */
function fakeEditor(): Editor & { emit: (event: string) => void } {
  const handlers = new Map<string, Set<() => void>>();
  const editor = {
    isDestroyed: false,
    state: { selection: { $from: { index: () => 0 } } },
    on(event: string, callback: () => void) {
      const listeners = handlers.get(event) ?? new Set<() => void>();
      listeners.add(callback);
      handlers.set(event, listeners);
    },
    off(event: string, callback: () => void) {
      handlers.get(event)?.delete(callback);
    },
    emit(event: string) {
      for (const callback of handlers.get(event) ?? []) callback();
    },
  };
  return editor as unknown as Editor & { emit: (event: string) => void };
}

const fetchMock = vi.fn<typeof fetch>();
const heartbeats: PresenceHeartbeat[] = [];
let respond: (index: number, body: PresenceHeartbeat) => PresenceState;

function setupFetch() {
  fetchMock.mockReset();
  heartbeats.length = 0;
  fetchMock.mockImplementation(async (input, init) => {
    const url = String(input);
    const method = (init?.method ?? 'GET').toUpperCase();
    if (method === 'POST' && url.endsWith('/presence')) {
      const body = JSON.parse(String(init?.body ?? '{}')) as PresenceHeartbeat;
      heartbeats.push(body);
      return jsonResponse(respond(heartbeats.length - 1, body));
    }
    if (url.includes('/presence?')) return new Response(null, { status: 204 });
    return jsonResponse({});
  });
  vi.stubGlobal('fetch', fetchMock);
}

describe('presença: heartbeat e bloqueio do capítulo', () => {
  beforeEach(() => {
    resetPresenceSessionKey();
    window.sessionStorage.clear();
    usePresenceStore.getState().clear();
    setupFetch();
    respond = () => stateWith({ lockGranted: true });
    vi.useFakeTimers({ shouldAdvanceTime: true });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    usePresenceStore.getState().clear();
  });

  it('abrir um capítulo livre não mostra faixa nenhuma', async () => {
    let resolveFirst: ((state: PresenceState) => void) | null = null;
    fetchMock.mockImplementation(async (input, init) => {
      const url = String(input);
      if ((init?.method ?? 'GET') === 'POST' && url.endsWith('/presence')) {
        const body = JSON.parse(String(init?.body ?? '{}')) as PresenceHeartbeat;
        heartbeats.push(body);
        if (heartbeats.length === 1) {
          return new Promise<Response>((resolve) => {
            resolveFirst = (state) => resolve(jsonResponse(state));
          });
        }
        return jsonResponse(stateWith({ lockGranted: true }));
      }
      if (url.includes('/presence?')) return new Response(null, { status: 204 });
      return jsonResponse({});
    });

    const reloadLatest = vi.fn(async () => undefined);
    render(<Harness reloadLatest={reloadLatest} />);

    // Enquanto o primeiro heartbeat não volta: silêncio (sem leitura forçada,
    // sem aviso de bloqueio e sem faixa verde).
    await waitFor(() => expect(heartbeats).toHaveLength(1));
    expect(screen.getByTestId('pending')).toHaveTextContent('true');
    expect(screen.getByTestId('editable')).toHaveTextContent('true');
    expect(screen.getByTestId('notice')).toHaveTextContent('');
    expect(screen.queryByText(/Agora você pode editar/)).toBeNull();
    expect(screen.queryByText(/está editando este capítulo/)).toBeNull();

    await act(async () => {
      resolveFirst?.(stateWith({ lockGranted: true }));
      await Promise.resolve();
    });

    await waitFor(() => expect(reloadLatest).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.getByTestId('granted')).toHaveTextContent('true'));
    expect(screen.getByTestId('editable')).toHaveTextContent('true');
    // Capítulo livre: nenhuma faixa aparece depois do heartbeat.
    expect(screen.getByTestId('notice')).toHaveTextContent('');
    expect(screen.queryByText(/Agora você pode editar/)).toBeNull();
    expect(screen.queryByText(/está editando este capítulo/)).toBeNull();
  });

  it('envia o heartbeat imediato pedindo o bloqueio', async () => {
    render(<Harness />);
    await waitFor(() => expect(heartbeats).toHaveLength(1));
    expect(heartbeats[0]).toMatchObject({
      chapterId: 'c1',
      wantsLock: true,
      typing: false,
    });
    expect(heartbeats[0]?.sessionKey).toBeTruthy();
  });

  it('capítulo bloqueado: leitura com aviso; ao liberar, faixa verde que some sozinha', async () => {
    let releaseReload: (() => void) | null = null;
    const reloadLatest = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          releaseReload = resolve;
        }),
    );

    respond = () => stateWith({ otherName: 'Maria Souza' });
    render(<Harness reloadLatest={reloadLatest} />);

    await waitFor(() =>
      expect(screen.getByTestId('holder')).toHaveTextContent('Maria Souza'),
    );
    expect(screen.getByTestId('editable')).toHaveTextContent('false');
    expect(
      screen.getByText(/está editando este capítulo/, { selector: '.presence-bar--holder p' }),
    ).toBeTruthy();
    expect(screen.queryByText(/Agora você pode editar/)).toBeNull();

    // A pessoa sai e o próximo heartbeat concede o bloqueio.
    respond = () => stateWith({ lockGranted: true });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(4_000);
    });

    await waitFor(() => expect(reloadLatest).toHaveBeenCalled());
    // Enquanto a versão nova não chega, o editor continua em leitura.
    expect(screen.getByTestId('editable')).toHaveTextContent('false');
    expect(screen.getByTestId('holder')).toHaveTextContent('');

    await act(async () => {
      releaseReload?.();
      await Promise.resolve();
    });

    await waitFor(() => expect(screen.getByTestId('editable')).toHaveTextContent('true'));
    expect(
      screen.getByText('Agora você pode editar', { selector: '.presence-bar--granted p' }),
    ).toBeTruthy();

    // A faixa verde desaparece sozinha depois de ~4 s.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(4_100);
    });
    expect(screen.getByTestId('notice')).toHaveTextContent('');
    expect(document.querySelector('.presence-bar--granted')).toBeNull();
  });

  it('depois de um 423, avisa quando a edição volta', async () => {
    const reloadLatest = vi.fn(async () => undefined);
    render(<Harness reloadLatest={reloadLatest} />);
    await waitFor(() => expect(screen.getByTestId('editable')).toHaveTextContent('true'));
    expect(screen.getByTestId('notice')).toHaveTextContent('');

    // O servidor respondeu 423: a página pede um heartbeat e a pessoa entrou.
    respond = () => stateWith({ otherName: 'Maria Souza' });
    await act(async () => {
      screen.getByRole('button', { name: 'Pedir bloqueio' }).click();
      await Promise.resolve();
    });
    await waitFor(() => expect(screen.getByTestId('editable')).toHaveTextContent('false'));
    expect(screen.getByTestId('holder')).toHaveTextContent('Maria Souza');

    respond = () => stateWith({ lockGranted: true });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(4_000);
    });
    await waitFor(() => expect(screen.getByTestId('editable')).toHaveTextContent('true'));
    expect(
      screen.getByText('Agora você pode editar', { selector: '.presence-bar--granted p' }),
    ).toBeTruthy();
  });

  it('não descarta a digitação feita enquanto o primeiro heartbeat não voltava', async () => {
    let resolveFirst: ((state: PresenceState) => void) | null = null;
    respond = () => stateWith({ lockGranted: true });
    fetchMock.mockImplementation(async (input, init) => {
      const url = String(input);
      if ((init?.method ?? 'GET') === 'POST' && url.endsWith('/presence')) {
        const body = JSON.parse(String(init?.body ?? '{}')) as PresenceHeartbeat;
        heartbeats.push(body);
        if (heartbeats.length === 1) {
          return new Promise<Response>((resolve) => {
            resolveFirst = (state) => resolve(jsonResponse(state));
          });
        }
        return jsonResponse(stateWith({ lockGranted: true }));
      }
      if (url.includes('/presence?')) return new Response(null, { status: 204 });
      return jsonResponse({});
    });

    const editor = fakeEditor();
    const reloadLatest = vi.fn(async () => undefined);
    render(<Harness editor={editor} reloadLatest={reloadLatest} />);
    await waitFor(() => expect(heartbeats).toHaveLength(1));

    act(() => {
      editor.emit('update');
    });

    await act(async () => {
      resolveFirst?.(stateWith({ lockGranted: true }));
      await Promise.resolve();
    });

    await waitFor(() => expect(screen.getByTestId('granted')).toHaveTextContent('true'));
    expect(reloadLatest).not.toHaveBeenCalled();
  });

  it('não pede bloqueio para revisor', async () => {
    respond = () => stateWith({ otherName: 'Maria Souza' });
    render(<Harness canWrite={false} />);

    await waitFor(() => expect(heartbeats.length).toBeGreaterThan(0));
    expect(heartbeats[0]?.wantsLock).toBe(false);
    expect(screen.getByTestId('editable')).toHaveTextContent('false');
    // O revisor não recebe o aviso de bloqueio: ele já é somente leitura.
    expect(screen.getByTestId('holder')).toHaveTextContent('');
  });

  it('continua enviando com a aba oculta, em intervalo maior (10 s)', async () => {
    respond = () => stateWith({ lockGranted: true });
    const visibility = vi.spyOn(document, 'visibilityState', 'get');
    visibility.mockReturnValue('hidden');

    render(<Harness />);
    await waitFor(() => expect(heartbeats).toHaveLength(1));
    document.dispatchEvent(new Event('visibilitychange'));
    await waitFor(() => expect(heartbeats).toHaveLength(2));

    await act(async () => {
      await vi.advanceTimersByTimeAsync(9_000);
    });
    expect(heartbeats).toHaveLength(2);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(1_000);
    });
    expect(heartbeats).toHaveLength(3);

    visibility.mockRestore();
  });

  it('avisa a saída ao fechar a aba (sendBeacon) e ao desmontar', async () => {
    const sendBeacon = vi.fn((_url: string, _data?: Blob) => true);
    Object.defineProperty(navigator, 'sendBeacon', { value: sendBeacon, configurable: true });

    const view = render(<Harness />);
    await waitFor(() => expect(heartbeats).toHaveLength(1));

    act(() => {
      window.dispatchEvent(new Event('pagehide'));
    });
    expect(sendBeacon).toHaveBeenCalledTimes(1);
    expect(String(sendBeacon.mock.calls[0]?.[0])).toContain('/api/projects/p1/presence/leave');

    view.unmount();
    await waitFor(() =>
      expect(
        fetchMock.mock.calls.some(
          ([url, init]) =>
            String(url).includes('/presence?sessionKey=') && init?.method === 'DELETE',
        ),
      ).toBe(true),
    );
  });

  it('não fica editável com a resposta de um capítulo que não está mais aberto', async () => {
    let resolveFirst: ((state: PresenceState) => void) | null = null;
    respond = () => stateWith({ lockGranted: true });
    fetchMock.mockImplementation(async (input, init) => {
      const url = String(input);
      if ((init?.method ?? 'GET') === 'POST' && url.endsWith('/presence')) {
        const body = JSON.parse(String(init?.body ?? '{}')) as PresenceHeartbeat;
        heartbeats.push(body);
        if (heartbeats.length === 1) {
          return new Promise<Response>((resolve) => {
            resolveFirst = (state) => resolve(jsonResponse(state));
          });
        }
        return jsonResponse(stateWith({ lockGranted: false }));
      }
      if (url.includes('/presence?')) return new Response(null, { status: 204 });
      return jsonResponse({});
    });

    const reloadLatest = vi.fn(async () => undefined);
    const view = render(<Harness chapterId="c1" reloadLatest={reloadLatest} />);
    await waitFor(() => expect(heartbeats).toHaveLength(1));

    // O primeiro pedido ainda está no ar quando o usuário troca de capítulo.
    view.rerender(<Harness chapterId="c2" reloadLatest={reloadLatest} />);

    await act(async () => {
      resolveFirst?.(stateWith({ lockGranted: true }));
      await Promise.resolve();
    });

    await waitFor(() => expect(heartbeats.length).toBeGreaterThan(1));
    expect(heartbeats.at(-1)?.chapterId).toBe('c2');

    // O c2 continua livre (a resposta negada só tira a edição), e a concessão do
    // c1 não vale para ele.
    await waitFor(() => expect(screen.getByTestId('editable')).toHaveTextContent('false'));
    expect(screen.getByTestId('granted')).toHaveTextContent('false');
    expect(reloadLatest).not.toHaveBeenCalled();
  });
});
