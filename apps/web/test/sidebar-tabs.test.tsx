import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Sidebar } from '../src/sidebar/Sidebar';
import { DEFAULT_PREFERENCES, useUiStore } from '../src/sidebar/uiStore';
import type { ProjectUsage } from '../src/sidebar/projectUsage';
import { ToastProvider } from '../src/ui';

const usage: ProjectUsage = {
  words: new Map(),
  images: new Map(),
  citations: new Map(),
  acronyms: new Map(),
  documents: new Map(),
};

/** Os painéis consultam a API ao abrir; listas vazias bastam aqui. */
function stubApi() {
  vi.stubGlobal(
    'fetch',
    vi.fn(
      async () =>
        new Response(JSON.stringify({ acronyms: [], notes: [], entries: [], comments: [] }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        }),
    ),
  );
}

function renderSidebar(comments: unknown[] = []) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <ToastProvider>
        <MemoryRouter>
          <Sidebar
            projectId="p1"
            projectTitle="Meu trabalho"
            chapters={[]}
            activeChapterId={null}
            activeContent={null}
            onSelectChapter={() => undefined}
            images={[{ id: 'i1' } as never]}
            bibliography={[
              {
                id: 'b1',
                projectId: 'p1',
                key: 'silva2024',
                type: 'article',
                attachment: null,
                createdAt: '2024-01-01T00:00:00.000Z',
                fields: { author: 'Silva', year: '2024' },
              },
            ]}
            usage={usage}
            citationStyle="abnt"
            comments={comments as never}
            currentUserId="u1"
            canWrite
            canModerate
            onOpenHistory={() => undefined}
          />
        </MemoryRouter>
      </ToastProvider>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  window.localStorage.clear();
  stubApi();
  useUiStore.setState({ ...DEFAULT_PREFERENCES, collapsed: false });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('painel Recursos', () => {
  it('abre em Imagens, com a busca da aba', () => {
    useUiStore.setState({ activePanel: 'resources', resourceTab: 'images' });
    renderSidebar();

    expect(screen.getByRole('complementary', { name: 'Painel: Recursos' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Imagens' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByLabelText('Buscar imagens')).toBeInTheDocument();
  });

  it('troca para Referências e para Siglas, cada aba com a sua busca', async () => {
    const user = userEvent.setup();
    useUiStore.setState({ activePanel: 'resources', resourceTab: 'images' });
    renderSidebar();

    await user.click(screen.getByRole('tab', { name: 'Referências' }));
    expect(useUiStore.getState().resourceTab).toBe('bibliography');
    expect(screen.getByLabelText(/buscar referências/i)).toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: 'Siglas' }));
    expect(useUiStore.getState().resourceTab).toBe('acronyms');
    expect(screen.getByLabelText('Buscar siglas')).toBeInTheDocument();
  });
});

describe('painel Escrita', () => {
  it('tem as abas Notas, Frases e Estatísticas', async () => {
    const user = userEvent.setup();
    useUiStore.setState({ activePanel: 'writing', writingTab: 'notes' });
    renderSidebar();

    expect(screen.getByRole('complementary', { name: 'Painel: Escrita' })).toBeInTheDocument();
    const tabs = within(
      screen.getByRole('tablist', { name: 'Ferramentas de escrita' }),
    ).getAllByRole('tab');
    expect(tabs.map((tab) => tab.textContent)).toEqual(['Notas', 'Frases', 'Estatísticas']);

    await user.click(screen.getByRole('tab', { name: 'Frases' }));
    expect(useUiStore.getState().writingTab).toBe('phrases');
  });
});

describe('selos do trilho', () => {
  it('leva só os comentários abertos para o trilho', () => {
    useUiStore.setState({ activePanel: 'documents' });
    renderSidebar([
      { id: 'c1', resolved: false, replies: [] },
      { id: 'c2', resolved: true, replies: [] },
    ]);

    expect(screen.getByRole('button', { name: 'Comentários (1)' })).toBeInTheDocument();
    expect(document.querySelectorAll('.rail__badge')).toHaveLength(1);
  });
});
