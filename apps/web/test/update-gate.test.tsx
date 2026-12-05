import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  APP_VERSION,
  pendingWorkState,
  registerPendingWork,
  reportServerVersion,
  resetAppVersionForTests,
  useAppVersion,
  type PendingWorkState,
} from '../src/app/appVersion';
import { EDITOR_COUNTDOWN_S, UpdateGate } from '../src/app/UpdateGate';

describe('appVersion', () => {
  beforeEach(() => resetAppVersionForTests());

  it('em dev/testes nunca marca versão nova', () => {
    expect(APP_VERSION).toBe('dev');
    reportServerVersion('abc');
    expect(useAppVersion.getState().newVersion).toBeNull();
  });

  it('o pior estado de trabalho pendente vence', () => {
    let a: PendingWorkState = 'clean';
    let b: PendingWorkState = 'clean';
    const offA = registerPendingWork(() => a);
    registerPendingWork(() => b);
    expect(pendingWorkState()).toBe('clean');
    a = 'busy';
    expect(pendingWorkState()).toBe('busy');
    b = 'blocked';
    expect(pendingWorkState()).toBe('blocked');
    b = 'clean';
    offA();
    expect(pendingWorkState()).toBe('clean');
  });
});

describe('UpdateGate', () => {
  beforeEach(() => {
    resetAppVersionForTests();
    window.sessionStorage.clear();
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 404 })));
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  const announce = (version: string) => act(() => useAppVersion.setState({ newVersion: version }));

  it('sem editor aberto, recarrega na hora com a tela de atualização', () => {
    const reload = vi.fn();
    render(<UpdateGate reload={reload} />);
    expect(reload).not.toHaveBeenCalled();
    announce('v2');
    expect(reload).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Atualizando o editMytex…')).toBeInTheDocument();
  });

  it('com editor aberto, conta, espera salvar e só então recarrega', () => {
    vi.useFakeTimers();
    let state: PendingWorkState = 'busy';
    registerPendingWork(() => state);
    const reload = vi.fn();
    render(<UpdateGate reload={reload} />);
    announce('v2');
    expect(screen.getByRole('status')).toHaveTextContent(`Atualizando em ${EDITOR_COUNTDOWN_S} s`);
    for (let i = 0; i < EDITOR_COUNTDOWN_S; i++) act(() => vi.advanceTimersByTime(1000));
    expect(screen.getByRole('status')).toHaveTextContent('Salvando antes de atualizar');
    act(() => vi.advanceTimersByTime(2000));
    expect(reload).not.toHaveBeenCalled();
    state = 'clean';
    act(() => vi.advanceTimersByTime(500));
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('com texto que não pode ser salvo, só avisa e atualiza quando a pessoa pedir', async () => {
    registerPendingWork(() => 'blocked');
    const reload = vi.fn();
    render(<UpdateGate reload={reload} />);
    announce('v2');
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });
    // Contagem e espera não recarregam com texto bloqueado.
    expect(reload).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'Atualizar agora' }));
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('não entra em ciclo: a mesma versão não recarrega duas vezes sozinha', () => {
    window.sessionStorage.setItem('editmytex:update-tried', 'v2');
    const reload = vi.fn();
    render(<UpdateGate reload={reload} />);
    announce('v2');
    expect(reload).not.toHaveBeenCalled();
    expect(screen.getByRole('status')).toHaveTextContent('Há uma nova versão do editMytex.');
  });
});
