import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router';
import type { ProjectSummary, User } from '@acadoc/shared';
import { ProjectsPage } from '../src/app/ProjectsPage';
import { AuthProvider } from '../src/app/AuthContext';
import { ToastProvider } from '../src/ui';

const user: User = {
  id: 'u1',
  username: 'ana',
  displayName: 'Ana Silva',
  role: 'user',
  createdAt: '2024-01-01T00:00:00.000Z',
};

const projects: ProjectSummary[] = [
  {
    id: 'p1',
    title: 'Zeta: aprendizado profundo',
    template: 'dissertacao',
    updatedAt: '2024-02-01T00:00:00.000Z',
    role: 'owner',
    ownerName: 'Ana Silva',
  },
  {
    id: 'p2',
    title: 'Alfa: visão computacional',
    template: 'artigo',
    updatedAt: '2024-01-01T00:00:00.000Z',
    role: 'editor',
    ownerName: 'Bruno Lima',
  },
];

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

const fetchMock = vi.fn<typeof fetch>();

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/']}>
        <ToastProvider>
          <AuthProvider>
            <Routes>
              <Route path="/" element={<ProjectsPage />} />
              <Route path="/projeto/:id" element={<div>Abrindo projeto…</div>} />
            </Routes>
          </AuthProvider>
        </ToastProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

function projectTitles(): Array<string | null> {
  return screen.getAllByRole('heading', { level: 2 }).map((heading) => heading.textContent);
}

beforeEach(() => {
  fetchMock.mockReset();
  fetchMock.mockImplementation(async (input, init) => {
    const url = String(input);
    if (url === '/api/auth/me') return jsonResponse({ user });
    if (url === '/api/projects' && (!init || !init.method || init.method === 'GET')) {
      return jsonResponse({ projects });
    }
    if (url === '/api/projects' && init?.method === 'POST') {
      return jsonResponse({ project: { id: 'p3', title: 'Novo' } }, 201);
    }
    if (url === '/api/projects/p1/duplicate' && init?.method === 'POST') {
      return jsonResponse(
        { project: { id: 'p9', title: `${projects[0]?.title} (cópia)` } },
        201,
      );
    }
    return jsonResponse({});
  });
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('ProjectsPage: lista e busca', () => {
  it('ordena por edição recente e por título', async () => {
    const userEventSetup = userEvent.setup();
    renderPage();

    await waitFor(() => expect(projectTitles()).toEqual([projects[0]?.title, projects[1]?.title]));

    await userEventSetup.selectOptions(screen.getByLabelText('Ordenar por'), 'title');
    expect(projectTitles()).toEqual([projects[1]?.title, projects[0]?.title]);
  });

  it('filtra pelo título ignorando acentos', async () => {
    const userEventSetup = userEvent.setup();
    renderPage();

    const search = await screen.findByLabelText('Buscar projetos');
    await userEventSetup.type(search, 'visao');
    expect(projectTitles()).toEqual([projects[1]?.title]);

    await userEventSetup.clear(search);
    await userEventSetup.type(search, 'inexistente');
    expect(screen.getByText('Nenhum projeto encontrado')).toBeInTheDocument();

    await userEventSetup.click(screen.getByRole('button', { name: 'Limpar busca' }));
    expect(projectTitles()).toHaveLength(2);
  });

  it('abre o projeto ao clicar no cartão', async () => {
    renderPage();

    const link = await screen.findByRole('link', {
      name: `Abrir ${projects[0]?.title}`,
    });
    expect(link).toHaveAttribute('href', '/projeto/p1');
  });

  it('marca os projetos compartilhados com o dono e o papel', async () => {
    renderPage();

    expect(await screen.findByText('Compartilhado por Bruno Lima')).toBeInTheDocument();
    expect(screen.getByText('Editor')).toBeInTheDocument();
    expect(screen.queryByText(/Dono/)).not.toBeInTheDocument();
  });

  it('esconde excluir em projeto compartilhado', async () => {
    const userEventSetup = userEvent.setup();
    renderPage();

    await userEventSetup.click(
      await screen.findByRole('button', {
        name: `Opções de ${projects[1]?.title}`,
      }),
    );

    expect(screen.getByRole('menuitem', { name: 'Duplicar projeto' })).toBeInTheDocument();
    expect(screen.queryByRole('menuitem', { name: 'Excluir projeto' })).not.toBeInTheDocument();
  });

  it('não oferece ações no cartão de quem apenas revisa', async () => {
    const reviewed: ProjectSummary = {
      id: 'p4',
      title: 'Projeto revisado',
      template: 'tese',
      updatedAt: '2024-03-01T00:00:00.000Z',
      role: 'reviewer',
      ownerName: 'Bruno Lima',
    };
    fetchMock.mockImplementation(async (input) => {
      const url = String(input);
      if (url === '/api/auth/me') return jsonResponse({ user });
      if (url === '/api/projects') return jsonResponse({ projects: [reviewed] });
      return jsonResponse({});
    });

    renderPage();

    expect(await screen.findByText('Compartilhado por Bruno Lima')).toBeInTheDocument();
    expect(screen.getByText('Revisor')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Opções de/ })).not.toBeInTheDocument();
  });
});

describe('ProjectsPage: ações do cartão', () => {
  it('duplica o projeto e avisa o usuário', async () => {
    const userEventSetup = userEvent.setup();
    renderPage();

    await userEventSetup.click(
      await screen.findByRole('button', {
        name: `Opções de ${projects[0]?.title}`,
      }),
    );
    await userEventSetup.click(screen.getByRole('menuitem', { name: 'Duplicar projeto' }));

    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/projects/p1/duplicate',
        expect.objectContaining({ method: 'POST' }),
      ),
    );
    expect(
      await screen.findByText(`Projeto duplicado: “${projects[0]?.title} (cópia)”.`),
    ).toBeInTheDocument();
  });

  it('mostra o estado vazio ilustrado com a chamada para o primeiro projeto', async () => {
    fetchMock.mockImplementation(async (input) => {
      const url = String(input);
      if (url === '/api/auth/me') return jsonResponse({ user });
      if (url === '/api/projects') return jsonResponse({ projects: [] });
      return jsonResponse({});
    });

    renderPage();

    expect(await screen.findByText('Comece pelo seu primeiro projeto')).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Criar meu primeiro projeto' }),
    ).toBeInTheDocument();
    expect(document.querySelector('.empty-state__illustration')).not.toBeNull();
  });
});

describe('ProjectsPage: novo projeto', () => {
  it('envia o modelo e o idioma do documento escolhidos', async () => {
    const userEventSetup = userEvent.setup();
    renderPage();

    await userEventSetup.click(await screen.findByRole('button', { name: 'Novo projeto' }));

    const dialog = await screen.findByRole('dialog', { name: 'Novo projeto' });
    await userEventSetup.type(within(dialog).getByLabelText('Nome do projeto'), 'Meu artigo');
    await userEventSetup.click(within(dialog).getByRole('radio', { name: /Artigo científico/ }));
    await userEventSetup.selectOptions(
      within(dialog).getByLabelText('Idioma do documento'),
      'en',
    );
    await userEventSetup.click(within(dialog).getByRole('button', { name: 'Criar projeto' }));

    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/projects',
        expect.objectContaining({
          method: 'POST',
          body: JSON.stringify({ title: 'Meu artigo', template: 'artigo', language: 'en' }),
        }),
      ),
    );
  });
});
