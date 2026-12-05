import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen, waitFor } from '@testing-library/react';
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

const SELF_NAME = 'Ana Teste';

/** Bloqueio do capítulo aberto; `userId` decide se é outra pessoa ou outra aba sua. */
function lockState(lock: { userId: string; displayName: string; sessionKey: string }): PresenceState {
  const self = lock.userId === 'u1';
  return {
    others: self
      ? []
      : [
          {
            userId: lock.userId,
            displayName: lock.displayName,
            color: '#0f766e',
            sessionKey: lock.sessionKey,
            chapterId: 'c1',
            blockIndex: 1,
            lastSeenAt: '2026-04-01T12:00:00.000Z',
          },
        ],
    locks: [
      {
        chapterId: 'c1',
        userId: lock.userId,
        displayName: lock.displayName,
        sessionKey: lock.sessionKey,
        since: '2026-04-01T12:00:00.000Z',
      },
    ],
    lockGranted: false,
  };
}

const grantedState: PresenceState = { others: [], locks: [], lockGranted: true };

const ownLock = { userId: 'u1', displayName: SELF_NAME, sessionKey: 'outra-aba' };
const otherLock = { userId: 'u2', displayName: 'Maria Souza', sessionKey: 'sessao-maria' };

function Harness({ reloadLatest }: { reloadLatest?: () => Promise<void> }) {
  const presence = usePresence('p1', 'c1', null, {
    canWrite: true,
    currentUserId: 'u1',
    reloadLatest,
  });
  return (
    <div>
      <span data-testid="editable">{String(presence.editable)}</span>
      <span data-testid="holder">
        {presence.holder ? `${presence.holder.displayName}:${String(presence.holder.self)}` : ''}
      </span>
      <span data-testid="notice">{presence.notice ?? ''}</span>
      {presence.holder ? (
        <PresenceHolderBar name={presence.holder.displayName} color={presence.holder.color} />
      ) : presence.notice ? (
        <PresenceGrantedNote text={presence.notice} />
      ) : null}
    </div>
  );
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

describe('presença: bloqueio do próprio usuário em outra aba/dispositivo', () => {
  beforeEach(() => {
    resetPresenceSessionKey();
    window.sessionStorage.clear();
    usePresenceStore.getState().clear();
    setupFetch();
    respond = () => grantedState;
    vi.useFakeTimers({ shouldAdvanceTime: true });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    usePresenceStore.getState().clear();
  });

  it('outra aba do próprio usuário: aviso próprio e botão «Editar aqui»', async () => {
    respond = () => lockState(ownLock);
    const reloadLatest = vi.fn(async () => undefined);
    render(<Harness reloadLatest={reloadLatest} />);

    await waitFor(() => expect(screen.getByTestId('holder')).toHaveTextContent(`${SELF_NAME}:true`));
    expect(screen.getByTestId('editable')).toHaveTextContent('false');
    expect(
      screen.getByText(/Este capítulo está aberto em outra aba ou dispositivo seu/),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Editar aqui' })).toBeInTheDocument();
    // Não é outra pessoa: nada de "Fulano está editando este capítulo".
    expect(screen.queryByText(/está editando este capítulo/)).toBeNull();
    // O aviso próprio não libera a edição sozinho.
    expect(reloadLatest).not.toHaveBeenCalled();
  });

  it('«Editar aqui» envia takeOver, recarrega do servidor e libera a edição', async () => {
    respond = () => lockState(ownLock);
    const reloadLatest = vi.fn(async () => undefined);
    render(<Harness reloadLatest={reloadLatest} />);

    const button = await screen.findByRole('button', { name: 'Editar aqui' });
    expect(heartbeats[0]?.takeOver).toBeUndefined();

    // O servidor transfere o bloqueio para esta sessão.
    respond = () => grantedState;
    await act(async () => {
      button.click();
      await Promise.resolve();
    });

    await waitFor(() => expect(heartbeats).toHaveLength(2));
    expect(heartbeats[1]).toMatchObject({ chapterId: 'c1', wantsLock: true, takeOver: true });

    await waitFor(() => expect(reloadLatest).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.getByTestId('editable')).toHaveTextContent('true'));
    expect(screen.getByTestId('holder')).toHaveTextContent('');
    expect(screen.queryByRole('button', { name: 'Editar aqui' })).toBeNull();
    expect(
      screen.getByText('Agora você pode editar', { selector: '.presence-bar--granted p' }),
    ).toBeInTheDocument();

    // O pedido não se repete nos heartbeats seguintes.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(4_000);
    });
    await waitFor(() => expect(heartbeats.length).toBeGreaterThan(2));
    expect(heartbeats.at(-1)?.takeOver).toBeUndefined();
  });

  it('bloqueio de outra pessoa continua com o aviso normal e sem «Editar aqui»', async () => {
    respond = () => lockState(otherLock);
    render(<Harness />);

    await waitFor(() => expect(screen.getByTestId('holder')).toHaveTextContent('Maria Souza:false'));
    expect(screen.getByTestId('editable')).toHaveTextContent('false');
    expect(
      screen.getByText(/está editando este capítulo/, { selector: '.presence-bar--holder p' }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Editar aqui' })).toBeNull();
    expect(
      screen.queryByText(/Este capítulo está aberto em outra aba ou dispositivo seu/),
    ).toBeNull();
  });

  it('a aba que perdeu o bloqueio entra em leitura no heartbeat seguinte', async () => {
    // Esta aba começa editando (é ela quem detém o bloqueio).
    respond = () => grantedState;
    render(<Harness />);
    await waitFor(() => expect(screen.getByTestId('editable')).toHaveTextContent('true'));
    expect(screen.getByTestId('holder')).toHaveTextContent('');

    // Outra aba/dispositivo da mesma pessoa assumiu: o próximo heartbeat nega.
    respond = () => lockState({ ...ownLock, sessionKey: 'outra-aba-2' });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(4_000);
    });

    await waitFor(() => expect(screen.getByTestId('editable')).toHaveTextContent('false'));
    expect(screen.getByTestId('holder')).toHaveTextContent(`${SELF_NAME}:true`);
    expect(
      screen.getByText(/Este capítulo está aberto em outra aba ou dispositivo seu/),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Editar aqui' })).toBeInTheDocument();
  });
});
