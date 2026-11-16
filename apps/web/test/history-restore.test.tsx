import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, useLocation } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HistoryProvider, openHistory } from '../src/history';
import { DEFAULT_PREFERENCES, useUiStore } from '../src/sidebar/uiStore';
import { HistoryHarness } from './history-harness';
import { ToastProvider } from '../src/ui';
import { installHistoryApiMock, type HistoryApiMock } from './history-api-mock';
import {
  doc,
  makeChange,
  makeChapter,
  makeCommit,
  makeSnapshot,
  makeSnapshotChapter,
  PROJECT_ID,
} from './history-fixtures';

function LocationProbe() {
  const location = useLocation();
  return <div data-testid="location">{location.pathname}</div>;
}

const commit = makeCommit({
  id: 'k2',
  createdAt: new Date(2026, 2, 12, 14, 32).toISOString(),
  changes: [makeChange({ title: 'Introdução', wordsAdded: 120, wordsRemoved: 0 })],
});

function snapshotFor() {
  return makeSnapshot(commit, [
    makeSnapshotChapter({ id: 'c1', title: 'Introdução', position: 0 }),
    makeSnapshotChapter({ id: 'c2', title: 'Metodologia', position: 1 }),
  ]);
}

function renderHistory() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[`/projeto/${PROJECT_ID}`]}>
        <ToastProvider>
          <HistoryProvider projectId={PROJECT_ID} activeChapterId="c1">
            <HistoryHarness />
          </HistoryProvider>
          <LocationProbe />
        </ToastProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

async function openSnapshot() {
  const user = userEvent.setup();
  act(() => {
    openHistory();
  });
  const panel = await screen.findByRole('group', { name: 'Histórico do projeto' });
  await waitFor(() =>
    expect(within(panel).queryByText('Carregando histórico…')).toBeNull(),
  );
  await user.click(within(panel).getByRole('button', { name: /Ver projeto em 14:32/ }));
  await screen.findByText(/Visualizando .* — somente leitura/);
  return user;
}

let api: HistoryApiMock;

beforeEach(() => {
  useUiStore.setState({ ...DEFAULT_PREFERENCES, activePanel: 'documents', collapsed: false });
  api = installHistoryApiMock({
    commits: [commit],
    snapshotFor,
    snapshotChapterFor: (_commitId, chapterId) => ({
      ...makeSnapshotChapter({
        id: chapterId,
        title: chapterId === 'c1' ? 'Introdução' : 'Metodologia',
        position: chapterId === 'c1' ? 0 : 1,
      }),
      content: doc('Texto do ponto.'),
    }),
    currentChapter: makeChapter({ id: 'c1', content: doc('Texto atual.') }),
    currentChapters: [
      makeChapter({ id: 'c1', title: 'Introdução' }),
      makeChapter({ id: 'c2', title: 'Metodologia', position: 1 }),
    ],
    onRestore: () => makeCommit({ id: 'restauracao', trigger: 'restore', label: null }),
    onRename: (commitId, label) =>
      makeCommit({ id: commitId, trigger: 'restore', label }),
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('voltar no tempo', () => {
  it('restaura o projeto inteiro, invalida os dados e avisa como desfazer', async () => {
    renderHistory();
    const user = await openSnapshot();
    const projectCallsBefore = api.find(
      'GET',
      (request) => request.url === `/api/projects/${PROJECT_ID}`,
    ).length;
    const chapterCallsBefore = api.find(
      'GET',
      (request) => request.url === `/api/projects/${PROJECT_ID}/chapters`,
    ).length;

    await user.click(screen.getByRole('button', { name: 'Restaurar projeto inteiro' }));
    const dialog = await screen.findByRole('dialog', { name: 'Restaurar o projeto inteiro?' });
    await user.click(within(dialog).getByRole('button', { name: 'Restaurar projeto' }));

    await waitFor(() => {
      const restore = api.posts().find((request) => request.url.endsWith('/restore'));
      expect(restore?.url).toBe(`/api/projects/${PROJECT_ID}/commits/k2/restore`);
      expect(restore?.body).toEqual({});
    });

    expect(
      await screen.findByText(
        "Restaurado. Para desfazer, restaure o ponto 'Antes da restauração'.",
      ),
    ).toBeInTheDocument();

    // A visualização do ponto continua aberta até o usuário voltar ao presente.
    expect(screen.queryByTestId('editor')).toBeNull();
    await waitFor(() => {
      const projectCalls = api.find(
        'GET',
        (request) => request.url === `/api/projects/${PROJECT_ID}`,
      ).length;
      const chapterCalls = api.find(
        'GET',
        (request) => request.url === `/api/projects/${PROJECT_ID}/chapters`,
      ).length;
      expect(projectCalls).toBeGreaterThan(projectCallsBefore);
      expect(chapterCalls).toBeGreaterThan(chapterCallsBefore);
    });

    // Ao voltar, o editor é remontado com os dados já recarregados.
    await user.click(screen.getByRole('button', { name: 'Voltar ao presente' }));
    expect(await screen.findByTestId('editor')).toBeInTheDocument();

    // O ponto de segurança recebe o nome citado no aviso.
    const rename = api.find('PATCH', (request) => request.url.endsWith('/commits/restauracao'));
    expect(rename[0]?.body).toEqual({ label: 'Antes da restauração' });
  });

  it('restaura somente o capítulo selecionado', async () => {
    renderHistory();
    const user = await openSnapshot();

    await user.click(screen.getByRole('button', { name: 'Restaurar este capítulo' }));
    const dialog = await screen.findByRole('dialog', { name: 'Restaurar este capítulo?' });
    await user.click(within(dialog).getByRole('button', { name: 'Restaurar capítulo' }));

    await waitFor(() => {
      const restore = api.posts().find((request) => request.url.endsWith('/restore'));
      expect(restore?.body).toEqual({ chapterIds: ['c1'] });
    });
  });

  it('nomeia um ponto', async () => {
    renderHistory();
    const user = await openSnapshot();

    await user.click(screen.getByRole('button', { name: 'Nomear ponto' }));
    const dialog = await screen.findByRole('dialog', { name: 'Nomear ponto' });
    const field = within(dialog).getByLabelText('Nome do ponto');
    await user.clear(field);
    await user.type(field, 'Versão para a banca');
    await user.click(within(dialog).getByRole('button', { name: 'Salvar nome' }));

    await waitFor(() => {
      const patch = api.find('PATCH', (request) => request.url.endsWith('/commits/k2'));
      expect(patch[0]?.body).toEqual({ label: 'Versão para a banca' });
    });
  });

  it('cria um projeto a partir do ponto', async () => {
    renderHistory();
    const user = await openSnapshot();

    await user.click(screen.getByRole('button', { name: 'Criar projeto a partir daqui' }));
    const dialog = await screen.findByRole('dialog', {
      name: 'Criar projeto a partir daqui',
    });
    const field = within(dialog).getByLabelText('Título do novo projeto');
    await user.clear(field);
    await user.type(field, 'Nova dissertação');
    await user.click(within(dialog).getByRole('button', { name: 'Criar projeto' }));

    await waitFor(() => {
      const fork = api.posts().find((request) => request.url.endsWith('/fork'));
      expect(fork?.body).toEqual({ title: 'Nova dissertação' });
    });
    await waitFor(() => {
      expect(screen.getByTestId('location')).toHaveTextContent('/projeto/p2');
    });
  });
});
