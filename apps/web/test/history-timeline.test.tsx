import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ProjectRole } from '@editmytex/shared';
import { HistoryProvider, openHistory } from '../src/history';
import { DEFAULT_PREFERENCES, useUiStore } from '../src/sidebar/uiStore';
import { HistoryHarness } from './history-harness';
import { ToastProvider } from '../src/ui';
import { installHistoryApiMock, type HistoryApiMock } from './history-api-mock';
import {
  doc,
  localIso,
  makeChange,
  makeCommit,
  makeChapter,
  makeSnapshot,
  makeSnapshotChapter,
  PROJECT_ID,
} from './history-fixtures';

function renderHistory(role?: ProjectRole) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const result = render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[`/projeto/${PROJECT_ID}`]}>
        <ToastProvider>
          <HistoryProvider projectId={PROJECT_ID} activeChapterId="c1" role={role}>
            <HistoryHarness />
          </HistoryProvider>
        </ToastProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return { ...result, client };
}

async function openTimeline() {
  act(() => {
    openHistory();
  });
  const drawer = await screen.findByRole('group', { name: 'Histórico do projeto' });
  await waitFor(() =>
    expect(within(drawer).queryByText('Carregando histórico…')).toBeNull(),
  );
  return drawer;
}

function todayAt(hour: number, minute: number): string {
  const date = new Date();
  date.setHours(hour, minute, 0, 0);
  return date.toISOString();
}

function yesterdayAt(hour: number, minute: number): string {
  const date = new Date();
  date.setDate(date.getDate() - 1);
  date.setHours(hour, minute, 0, 0);
  return date.toISOString();
}

const todayCommit = makeCommit({
  id: 'k2',
  trigger: 'idle',
  createdAt: todayAt(14, 32),
  changes: [makeChange({ title: 'Introdução', wordsAdded: 120, wordsRemoved: 0 })],
});

const yesterdayCommit = makeCommit({
  id: 'k1',
  createdAt: yesterdayAt(10, 5),
  label: 'Versão enviada ao orientador',
  changes: [
    makeChange({ chapterId: 'c2', title: 'Metodologia', wordsAdded: 0, wordsRemoved: 30 }),
  ],
});

function snapshotChapterContent(text: string) {
  return {
    ...makeSnapshotChapter({ id: 'c1', title: 'Introdução', position: 0 }),
    content: doc(text),
  };
}

function defaultSnapshot(commitId: string) {
  const commit = commitId === 'k2' ? todayCommit : yesterdayCommit;
  return makeSnapshot(commit, [
    makeSnapshotChapter({ id: 'c1', title: 'Introdução', position: 0 }),
    makeSnapshotChapter({ id: 'c2', title: 'Metodologia', position: 1 }),
  ]);
}

let api: HistoryApiMock;

beforeEach(() => {
  useUiStore.setState({ ...DEFAULT_PREFERENCES, activePanel: 'documents', collapsed: false });
  api = installHistoryApiMock({
    commits: [todayCommit, yesterdayCommit],
    snapshotFor: defaultSnapshot,
    snapshotChapterFor: (_commitId, chapterId) =>
      chapterId === 'c1'
        ? snapshotChapterContent('O gato subiu no telhado.')
        : {
            ...makeSnapshotChapter({ id: 'c2', title: 'Metodologia', position: 1 }),
            content: doc('Conteúdo da metodologia no ponto.'),
          },
    currentChapter: makeChapter({ id: 'c1', content: doc('O gato desceu do telhado.') }),
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('linha do tempo do projeto', () => {
  it('agrupa por dia e resume as mudanças de cada ponto', async () => {
    renderHistory();
    const drawer = await openTimeline();

    expect(within(drawer).getByRole('heading', { name: 'Hoje' })).toBeInTheDocument();
    expect(within(drawer).getByRole('heading', { name: 'Ontem' })).toBeInTheDocument();
    expect(within(drawer).getByText('Introdução +120')).toBeInTheDocument();
    expect(within(drawer).getByText('Metodologia −30')).toBeInTheDocument();
    expect(within(drawer).getByText('Versão enviada ao orientador')).toBeInTheDocument();
    // Ícone do gatilho com descrição acessível.
    expect(within(drawer).getByLabelText('Pausa na escrita')).toBeInTheDocument();
  });

  it('filtra somente os pontos nomeados', async () => {
    const user = userEvent.setup();
    renderHistory();
    const drawer = await openTimeline();

    await user.click(within(drawer).getByLabelText('Somente nomeados'));

    expect(within(drawer).queryByText('Introdução +120')).toBeNull();
    expect(within(drawer).getByText('Versão enviada ao orientador')).toBeInTheDocument();
  });

  it('navega entre pontos pelas setas do teclado', async () => {
    const user = userEvent.setup();
    renderHistory();
    await openTimeline();
    await user.click(screen.getByRole('button', { name: /Ver projeto em 14:32/ }));
    await screen.findByText('O gato subiu no telhado.');

    act(() => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft' }));
    });
    expect(await screen.findByText(/às 10:05/)).toBeInTheDocument();

    act(() => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }));
    });
    expect(await screen.findByText(/às 14:32/)).toBeInTheDocument();
  });

  it('abre e fecha a linha do tempo com Ctrl+Alt+H', async () => {
    renderHistory();

    act(() => {
      document.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'h', ctrlKey: true, altKey: true }),
      );
    });
    const drawer = await screen.findByRole('group', {
      name: 'Histórico do projeto',
    });
    await waitFor(() =>
      expect(within(drawer).queryByText('Carregando histórico…')).toBeNull(),
    );

    act(() => {
      document.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'h', ctrlKey: true, altKey: true }),
      );
    });
    await waitFor(() =>
      expect(screen.queryByRole('group', { name: 'Histórico do projeto' })).toBeNull(),
    );
  });

  it('mostra o autor quando há colaboradores', async () => {
    api.options.commits = [
      todayCommit,
      { ...yesterdayCommit, authorId: 'u2', authorName: 'Bruno Lima' },
    ];
    renderHistory();
    const drawer = await openTimeline();

    expect(within(drawer).getByText(/Bruno Lima/)).toBeInTheDocument();
  });

  it('abre o ponto em modo somente leitura e volta ao presente', async () => {
    const user = userEvent.setup();
    renderHistory();
    await openTimeline();

    await user.click(screen.getByRole('button', { name: /Ver projeto em 14:32/ }));

    expect(
      await screen.findByText(/Visualizando .* — somente leitura/),
    ).toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: 'Capítulos neste ponto' })).toBeInTheDocument();
    expect(await screen.findByText('O gato subiu no telhado.')).toBeInTheDocument();
    expect(screen.queryByTestId('editor')).toBeNull();

    await user.click(screen.getByRole('button', { name: 'Voltar ao presente' }));
    expect(await screen.findByTestId('editor')).toBeInTheDocument();
    expect(screen.queryByText(/Visualizando .* — somente leitura/)).toBeNull();
  });

  it('mostra diferenças por palavra com o projeto atual', async () => {
    const user = userEvent.setup();
    renderHistory();
    await openTimeline();
    await user.click(screen.getByRole('button', { name: /Ver projeto em 14:32/ }));
    await screen.findByText('O gato subiu no telhado.');

    await user.click(
      screen.getByRole('switch', { name: 'Mostrar diferenças com o atual' }),
    );

    await waitFor(() => {
      expect(document.querySelector('.history-diff__removed')).not.toBeNull();
    });
    expect(document.querySelector('.history-diff__removed')?.textContent).toContain('subiu');
    expect(document.querySelector('.history-diff__added')?.textContent).toContain('desceu');
  });

  it('pede os pontos anteriores com before na rolagem infinita', async () => {
    const user = userEvent.setup();
    const firstPage = Array.from({ length: 50 }, (_, index) =>
      makeCommit({
        id: `k${index}`,
        createdAt: new Date(Date.UTC(2026, 2, 12, 15, 0) - index * 60_000).toISOString(),
        changes: [makeChange({ title: `Capítulo ${index}`, wordsAdded: 10, wordsRemoved: 0 })],
      }),
    );
    const oldest = firstPage[49]!;
    const secondPage = [
      makeCommit({
        id: 'antigo',
        createdAt: new Date(Date.UTC(2026, 2, 9, 8, 0)).toISOString(),
        changes: [
          makeChange({ chapterId: 'c9', title: 'Revisão', wordsAdded: 0, wordsRemoved: 90 }),
        ],
      }),
    ];
    api.options.pages = [firstPage, secondPage];
    api.options.commits = firstPage;

    renderHistory();
    await openTimeline();
    expect(await screen.findByText('Capítulo 0 +10')).toBeInTheDocument();

    const firstList = api.requests.find(
      (request) => request.method === 'GET' && request.url.includes('/commits?'),
    );
    expect(firstList?.url).toContain('limit=50');
    expect(firstList?.url).not.toContain('before=');

    await user.click(screen.getByRole('button', { name: 'Carregar pontos anteriores' }));

    expect(await screen.findByText('Revisão −90')).toBeInTheDocument();
    const listCalls = api.requests.filter(
      (request) => request.method === 'GET' && request.url.includes('/commits?'),
    );
    expect(listCalls).toHaveLength(2);
    const secondUrl = new URL(listCalls[1]!.url, 'http://localhost');
    expect(secondUrl.searchParams.get('before')).toBe(oldest.createdAt);
  });

  it('salva um ponto manual com nome opcional', async () => {
    const user = userEvent.setup();
    api.options.onCreateCommit = (body) => {
      const commit = makeCommit({
        id: 'manual-1',
        trigger: body.trigger,
        label: body.label ?? null,
        createdAt: localIso(2026, 2, 12, 16, 0),
      });
      api.options.commits = [commit, todayCommit, yesterdayCommit];
      return commit;
    };

    renderHistory();
    const drawer = await openTimeline();
    await user.click(within(drawer).getByRole('button', { name: 'Salvar ponto agora' }));

    const dialog = await screen.findByRole('dialog', { name: 'Salvar ponto agora' });
    await user.type(
      within(dialog).getByLabelText('Nome do ponto (opcional)'),
      'Versão enviada ao orientador',
    );
    await user.click(within(dialog).getByRole('button', { name: 'Salvar ponto' }));

    await waitFor(() => {
      const post = api.posts().find((request) => request.url.endsWith('/commits'));
      expect(post?.body).toEqual({
        trigger: 'manual',
        label: 'Versão enviada ao orientador',
      });
    });
  });

  it('salva o ponto ao pressionar Enter no nome', async () => {
    const user = userEvent.setup();
    api.options.onCreateCommit = (body) =>
      makeCommit({
        id: 'manual-enter',
        trigger: body.trigger,
        label: body.label ?? null,
        createdAt: localIso(2026, 2, 12, 16, 5),
      });

    renderHistory();
    const drawer = await openTimeline();
    await user.click(within(drawer).getByRole('button', { name: 'Salvar ponto agora' }));

    const dialog = await screen.findByRole('dialog', { name: 'Salvar ponto agora' });
    const field = within(dialog).getByLabelText('Nome do ponto (opcional)');
    await user.type(field, 'Antes da revisão{Enter}');

    await waitFor(() => {
      const post = api.posts().find((request) => request.url.endsWith('/commits'));
      expect(post?.body).toEqual({ trigger: 'manual', label: 'Antes da revisão' });
    });
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Salvar ponto agora' })).not.toBeInTheDocument();
    });
  });

  it('é somente leitura para revisores', async () => {
    const user = userEvent.setup();
    renderHistory('reviewer');
    const drawer = await openTimeline();

    expect(within(drawer).queryByRole('button', { name: 'Salvar ponto agora' })).toBeNull();

    await user.click(screen.getByRole('button', { name: /Ver projeto em 14:32/ }));
    await screen.findByText(/Visualizando .* — somente leitura/);

    expect(screen.queryByRole('button', { name: 'Restaurar este capítulo' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Restaurar projeto inteiro' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Nomear ponto' })).toBeNull();
    expect(
      screen.getByRole('button', { name: 'Criar projeto a partir daqui' }),
    ).toBeInTheDocument();
  });
});
