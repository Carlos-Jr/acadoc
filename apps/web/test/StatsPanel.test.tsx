import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { WritingStats } from '@editmytex/shared';
import { StatsPanel } from '../src/writing/StatsPanel';
import { localDateKey } from '../src/writing/statsData';
import { ToastProvider } from '../src/ui';

const today = new Date();
const todayKey = localDateKey(today);

function stats(overrides: Partial<WritingStats> = {}): WritingStats {
  return {
    totalWords: 24680,
    days: [
      { date: todayKey, words: 150 },
      { date: '2026-11-14', words: 80 },
      { date: '2026-11-10', words: -12 },
    ],
    streak: 4,
    dailyGoal: 500,
    ...overrides,
  };
}

function response(body: unknown, ok = true, status = 200): Response {
  return {
    ok,
    status,
    json: async () => body,
  } as Response;
}

function stubFetch(...responses: Array<Response | Promise<Response> | Error>) {
  const mock = vi.fn();
  for (const item of responses) {
    if (item instanceof Error) mock.mockRejectedValueOnce(item);
    else mock.mockResolvedValueOnce(item);
  }
  vi.stubGlobal('fetch', mock);
  return mock;
}

beforeEach(() => {
  vi.unstubAllGlobals();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('StatsPanel', () => {
  it('mostra total, saldo de hoje, sequência e progresso da meta', async () => {
    stubFetch(response({ stats: stats() }));
    render(<ToastProvider><StatsPanel projectId="p1" /></ToastProvider>);

    expect(await screen.findByText('24.680')).toBeInTheDocument();
    expect(screen.getByLabelText('+150 palavras hoje')).toBeInTheDocument();
    expect(screen.getByLabelText('4 dias seguidos')).toBeInTheDocument();
    expect(screen.getByRole('progressbar', { name: 'Progresso da meta diária' })).toHaveAttribute(
      'aria-valuenow',
      '30',
    );
    expect(screen.getByText('150 de 500')).toBeInTheDocument();
  });

  it('desenha 30 barras no gráfico em SVG', async () => {
    stubFetch(response({ stats: stats() }));
    const { container } = render(<ToastProvider><StatsPanel projectId="p1" /></ToastProvider>);

    await screen.findByText('24.680');
    expect(container.querySelectorAll('rect.stats__bar')).toHaveLength(30);
    expect(screen.getByRole('img', { name: /últimos 30 dias/i })).toBeInTheDocument();
  });

  it('edita a meta diária', async () => {
    const fetchMock = stubFetch(
      response({ stats: stats() }),
      response({ stats: stats({ dailyGoal: 300 }) }),
    );
    render(<ToastProvider><StatsPanel projectId="p1" /></ToastProvider>);
    await screen.findByText('24.680');

    const input = screen.getByLabelText('Meta diária (palavras)');
    await waitFor(() => expect(input).toHaveValue(500));
    fireEvent.change(input, { target: { value: '300' } });
    await waitFor(() => expect(input).toHaveValue(300));
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));

    expect(await screen.findByText('Meta atualizada.')).toBeInTheDocument();
    const [url, init] = fetchMock.mock.calls[1] ?? [];
    expect(url).toBe('/api/projects/p1/stats/goal');
    expect(init?.method).toBe('PUT');
    expect(init?.body).toBe(JSON.stringify({ dailyGoal: 300 }));
    expect(screen.getByLabelText('Meta diária (palavras)')).toHaveValue(300);
  });

  it('remove a meta diária', async () => {
    const fetchMock = stubFetch(
      response({ stats: stats() }),
      response({ stats: stats({ dailyGoal: null }) }),
    );
    render(<ToastProvider><StatsPanel projectId="p1" /></ToastProvider>);
    await screen.findByText('24.680');

    fireEvent.click(screen.getByRole('button', { name: 'Remover' }));

    expect(await screen.findByText('Meta removida.')).toBeInTheDocument();
    const [url, init] = fetchMock.mock.calls[1] ?? [];
    expect(url).toBe('/api/projects/p1/stats/goal');
    expect(init?.body).toBe(JSON.stringify({ dailyGoal: null }));
  });

  it('valida a meta digitada', async () => {
    const fetchMock = stubFetch(response({ stats: stats() }));
    render(<ToastProvider><StatsPanel projectId="p1" /></ToastProvider>);
    await screen.findByText('24.680');

    const input = screen.getByLabelText('Meta diária (palavras)');
    await waitFor(() => expect(input).toHaveValue(500));
    fireEvent.change(input, { target: { value: '-3' } });
    const form = screen.getByRole('button', { name: 'Salvar' }).closest('form');
    expect(form).not.toBeNull();
    fireEvent.submit(form!);

    expect(screen.getByRole('alert')).toHaveTextContent('Informe um número inteiro');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('mostra erro e permite tentar de novo', async () => {
    const fetchMock = stubFetch(
      new Error('offline'),
      response({ stats: stats({ totalWords: 0, days: [], streak: 0, dailyGoal: null }) }),
    );
    render(<ToastProvider><StatsPanel projectId="p1" /></ToastProvider>);

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Não foi possível conectar ao servidor.');

    fireEvent.click(screen.getByRole('button', { name: 'Tentar novamente' }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    expect(await screen.findByLabelText('0 palavras no documento')).toBeInTheDocument();
  });

  it('atualiza ao clicar no botão de recarregar', async () => {
    const fetchMock = stubFetch(
      response({ stats: stats() }),
      response({ stats: stats({ totalWords: 25000 }) }),
    );
    render(<ToastProvider><StatsPanel projectId="p1" /></ToastProvider>);
    await screen.findByText('24.680');

    fireEvent.click(screen.getByRole('button', { name: 'Atualizar estatísticas' }));

    expect(await screen.findByText('25.000')).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
