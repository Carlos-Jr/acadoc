import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { defaultSettings } from '@editmytex/shared';
import { HistoryProvider } from '../src/history';
import { resetAssistantStatus } from '../src/assistant/status';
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

function renderSidebar(comments: unknown[] = [], canWrite = true) {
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
            canWrite={canWrite}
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
  resetAssistantStatus();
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

describe('painel Verificar documento', () => {
  it('abre a verificação na barra lateral, sem diálogo', async () => {
    const project = {
      id: 'p1',
      title: 'Meu trabalho',
      template: 'artigo',
      role: 'owner',
      ownerName: 'Ana Silva',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
      settings: defaultSettings('artigo', 'Meu trabalho'),
    };
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        const body = url.endsWith('/projects/p1')
          ? { project }
          : url.endsWith('/chapters')
            ? { chapters: [] }
            : url.endsWith('/images')
              ? { images: [] }
              : url.endsWith('/bib')
                ? { entries: [] }
                : { acronyms: [] };
        return new Response(JSON.stringify(body), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }),
    );
    useUiStore.setState({ activePanel: 'review' });
    renderSidebar();

    expect(
      screen.getByRole('complementary', { name: 'Painel: Verificar documento' }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(
      await screen.findByRole('button', { name: 'Verificar novamente' }),
    ).toBeInTheDocument();
  });
});

describe('painel Histórico', () => {
  it('mostra a linha do tempo dentro da barra lateral, não em gaveta', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        const body = url.includes('/commits')
          ? { commits: [] }
          : { project: { id: 'p1', title: 'Meu trabalho', role: 'owner' } };
        return new Response(JSON.stringify(body), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }),
    );
    useUiStore.setState({ activePanel: 'history' });
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <ToastProvider>
          <MemoryRouter>
            <HistoryProvider projectId="p1" activeChapterId={null} role="owner">
              <Sidebar
                projectId="p1"
                projectTitle="Meu trabalho"
                chapters={[]}
                activeChapterId={null}
                activeContent={null}
                onSelectChapter={() => undefined}
                images={[]}
                bibliography={[]}
                usage={usage}
                citationStyle="abnt"
                comments={[]}
                currentUserId="u1"
                canWrite
                canModerate
                onOpenHistory={() => undefined}
              />
            </HistoryProvider>
          </MemoryRouter>
        </ToastProvider>
      </QueryClientProvider>,
    );

    expect(
      screen.getByRole('complementary', { name: 'Painel: Histórico do projeto' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('group', { name: 'Histórico do projeto' })).toBeInTheDocument();
    expect(document.querySelector('.history-drawer')).toBeNull();
    expect(await screen.findByText(/Nenhum ponto ainda/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /salvar ponto agora/i })).toBeInTheDocument();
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

describe('painel Assistente no trilho', () => {
  function stubAssistant(enabled: boolean) {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(
            JSON.stringify({ enabled, acronyms: [], notes: [], entries: [], comments: [] }),
            { status: 200, headers: { 'content-type': 'application/json' } },
          ),
      ),
    );
  }

  it('abre o chat quando o Assistente está habilitado e o papel escreve', async () => {
    stubAssistant(true);
    useUiStore.setState({ ...DEFAULT_PREFERENCES, activePanel: 'assistant', collapsed: false });
    renderSidebar();

    expect(
      await screen.findByRole('complementary', { name: 'Painel: Assistente' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('group', { name: 'Chat do Assistente' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Assistente/ })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('esconde o Assistente para revisor', async () => {
    stubAssistant(true);
    useUiStore.setState({ ...DEFAULT_PREFERENCES, activePanel: 'assistant', collapsed: false });
    renderSidebar([], false);

    await screen.findByRole('button', { name: 'Documentos' });
    expect(screen.queryByRole('button', { name: /^Assistente/ })).not.toBeInTheDocument();
    expect(
      screen.queryByRole('complementary', { name: 'Painel: Assistente' }),
    ).not.toBeInTheDocument();
  });

  it('esconde o Assistente quando o servidor responde desabilitado', async () => {
    stubAssistant(false);
    useUiStore.setState({ ...DEFAULT_PREFERENCES, activePanel: 'assistant', collapsed: false });
    renderSidebar();

    await screen.findByRole('button', { name: 'Documentos' });
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: /^Assistente/ })).not.toBeInTheDocument(),
    );
    expect(
      screen.queryByRole('complementary', { name: 'Painel: Assistente' }),
    ).not.toBeInTheDocument();
  });
});
