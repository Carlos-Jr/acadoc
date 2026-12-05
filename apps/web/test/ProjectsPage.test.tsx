/// <reference types="node" />
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router';
import type { ProjectSummary, User } from '@editmytex/shared';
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

/** Dois documentos próprios, para exercitar busca e ordenação dentro da aba. */
const ownProjects: ProjectSummary[] = [
  projects[0] as ProjectSummary,
  {
    id: 'p5',
    title: 'Beta: redes neurais',
    template: 'tcc',
    updatedAt: '2024-01-15T00:00:00.000Z',
    role: 'owner',
    ownerName: 'Ana Silva',
  },
];

const reviewed: ProjectSummary = {
  id: 'p4',
  title: 'Projeto revisado',
  template: 'tese',
  updatedAt: '2024-03-01T00:00:00.000Z',
  role: 'reviewer',
  ownerName: 'Bruno Lima',
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

const fetchMock = vi.fn<typeof fetch>();

function mockApi(list: ProjectSummary[]) {
  fetchMock.mockImplementation(async (input, init) => {
    const url = String(input);
    if (url === '/api/auth/me') return jsonResponse({ user });
    if (url === '/api/projects' && (!init || !init.method || init.method === 'GET')) {
      return jsonResponse({ projects: list });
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
}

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

/** Títulos apenas dos cartões de projeto, sem os títulos dos estados vazios. */
function projectTitles(): string[] {
  return Array.from(document.querySelectorAll('.project-card__title')).map(
    (element) => element.textContent ?? '',
  );
}

beforeEach(() => {
  fetchMock.mockReset();
  mockApi(projects);
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('ProjectsPage: abas', () => {
  it('abre em "Meus documentos" e deixa os compartilhados na outra aba', async () => {
    const userEventSetup = userEvent.setup();
    renderPage();

    const mineTab = await screen.findByRole('tab', { name: 'Meus documentos' });
    expect(mineTab).toHaveAttribute('aria-selected', 'true');
    expect(within(mineTab).getByText('1')).toBeInTheDocument();
    expect(projectTitles()).toEqual([projects[0]?.title]);

    const sharedTab = screen.getByRole('tab', { name: 'Compartilhados comigo' });
    expect(within(sharedTab).getByText('1')).toBeInTheDocument();
    await userEventSetup.click(sharedTab);

    expect(sharedTab).toHaveAttribute('aria-selected', 'true');
    expect(mineTab).toHaveAttribute('aria-selected', 'false');
    expect(projectTitles()).toEqual([projects[1]?.title]);
  });

  it('oculta a aba de compartilhados quando não há nenhum projeto compartilhado', async () => {
    mockApi(ownProjects);
    renderPage();

    expect(await screen.findByRole('tab', { name: 'Meus documentos' })).toBeInTheDocument();
    expect(screen.queryByRole('tab', { name: 'Compartilhados comigo' })).not.toBeInTheDocument();
    expect(screen.getAllByRole('tab')).toHaveLength(1);
  });

  it('esconde "Novo projeto" fora da aba "Meus documentos"', async () => {
    const userEventSetup = userEvent.setup();
    renderPage();

    expect(await screen.findByRole('button', { name: 'Novo projeto' })).toBeInTheDocument();
    await waitFor(() => expect(document.querySelector('.project-card--new')).not.toBeNull());

    await userEventSetup.click(screen.getByRole('tab', { name: 'Compartilhados comigo' }));

    expect(screen.queryByRole('button', { name: 'Novo projeto' })).not.toBeInTheDocument();
    expect(document.querySelector('.project-card--new')).toBeNull();
  });

  it('tem estado vazio próprio quando só há documentos compartilhados', async () => {
    const userEventSetup = userEvent.setup();
    mockApi([reviewed]);
    renderPage();

    expect(await screen.findByText('Nenhum documento seu ainda')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Criar projeto' })).toBeInTheDocument();
    expect(screen.queryByText(reviewed.title)).not.toBeInTheDocument();

    await userEventSetup.click(screen.getByRole('tab', { name: 'Compartilhados comigo' }));

    expect(screen.getByRole('heading', { name: reviewed.title })).toBeInTheDocument();
    expect(screen.queryByText('Nenhum documento seu ainda')).not.toBeInTheDocument();
  });
});

describe('ProjectsPage: estado da aba ativa', () => {
  it('dá às duas abas o mesmo estado de aba ativa, sem variar por qual foi escolhida', async () => {
    const userEventSetup = userEvent.setup();
    renderPage();

    const mineTab = await screen.findByRole('tab', { name: 'Meus documentos' });
    const sharedTab = screen.getByRole('tab', { name: 'Compartilhados comigo' });
    expect(mineTab.className).toBe('tabs__tab tabs__tab--active');
    expect(sharedTab.className).toBe('tabs__tab');
    expect(within(mineTab).getByText('1')).toHaveClass('tabs__badge');
    expect(within(sharedTab).getByText('1')).toHaveClass('tabs__badge');

    await userEventSetup.click(sharedTab);

    expect(sharedTab.className).toBe('tabs__tab tabs__tab--active');
    expect(mineTab.className).toBe('tabs__tab');
  });

  it('mantém a cor da aba ativa sob o ponteiro nas abas globais', () => {
    const globalCss = readFileSync(resolve(import.meta.dirname, '../src/styles/global.css'), 'utf8');
    const rule = /\.tabs__tab--active:hover\s*\{([^}]*)\}/.exec(globalCss);
    expect(rule, 'falta a regra global da aba ativa sob o ponteiro').not.toBeNull();
    expect(rule?.[1]).toMatch(/color:\s*var\(--accent\)/);

    // A tela de projetos usa a mesma regra; não precisa de exceção local.
    const pagesCss = readFileSync(resolve(import.meta.dirname, '../src/styles/pages.css'), 'utf8');
    expect(pagesCss).not.toMatch(/\.projects-tabs \.tabs__tab--active:hover/);
  });
});

describe('ProjectsPage: lista e busca', () => {
  it('ordena por edição recente e por título dentro da aba', async () => {
    const userEventSetup = userEvent.setup();
    mockApi(ownProjects);
    renderPage();

    await waitFor(() =>
      expect(projectTitles()).toEqual([ownProjects[0]?.title, ownProjects[1]?.title]),
    );

    await userEventSetup.selectOptions(screen.getByLabelText('Ordenar por'), 'title');
    expect(projectTitles()).toEqual([ownProjects[1]?.title, ownProjects[0]?.title]);
  });

  it('filtra pelo título ignorando acentos dentro da aba', async () => {
    const userEventSetup = userEvent.setup();
    mockApi(ownProjects);
    renderPage();

    const search = await screen.findByLabelText('Buscar projetos');
    await userEventSetup.type(search, 'redes');
    expect(projectTitles()).toEqual([ownProjects[1]?.title]);

    await userEventSetup.clear(search);
    await userEventSetup.type(search, 'inexistente');
    expect(screen.getByText('Nenhum projeto encontrado')).toBeInTheDocument();

    await userEventSetup.click(screen.getByRole('button', { name: 'Limpar busca' }));
    expect(projectTitles()).toHaveLength(2);
  });

  it('mantém a mesma busca ao trocar de aba', async () => {
    const userEventSetup = userEvent.setup();
    renderPage();

    const search = await screen.findByLabelText('Buscar projetos');
    await userEventSetup.type(search, 'visao');
    expect(projectTitles()).toEqual([]);

    await userEventSetup.click(screen.getByRole('tab', { name: 'Compartilhados comigo' }));
    expect(projectTitles()).toEqual([projects[1]?.title]);

    await userEventSetup.clear(search);
    await userEventSetup.type(search, 'zeta');
    expect(projectTitles()).toEqual([]);
    expect(screen.getByText('Nenhum projeto encontrado')).toBeInTheDocument();
    expect(screen.getByText(/projetos compartilhados com “zeta”/)).toBeInTheDocument();
  });

  it('abre o projeto ao clicar no cartão', async () => {
    renderPage();

    const link = await screen.findByRole('link', {
      name: `Abrir ${projects[0]?.title}`,
    });
    expect(link).toHaveAttribute('href', '/projeto/p1');
  });

  it('marca os projetos compartilhados com o dono e o papel', async () => {
    const userEventSetup = userEvent.setup();
    renderPage();

    await userEventSetup.click(
      await screen.findByRole('tab', { name: 'Compartilhados comigo' }),
    );

    expect(await screen.findByText('Compartilhado por Bruno Lima')).toBeInTheDocument();
    expect(screen.getByText('Editor')).toBeInTheDocument();
    expect(screen.queryByText(/Dono/)).not.toBeInTheDocument();
  });

  it('não mostra dono nem papel nos documentos próprios', async () => {
    renderPage();

    await screen.findByRole('tab', { name: 'Meus documentos' });
    expect(screen.getByRole('heading', { name: projects[0]?.title })).toBeInTheDocument();
    expect(screen.queryByText(/Compartilhado por/)).not.toBeInTheDocument();
    expect(screen.queryByText('Dono')).not.toBeInTheDocument();
  });

  it('esconde excluir em projeto compartilhado', async () => {
    const userEventSetup = userEvent.setup();
    renderPage();

    await userEventSetup.click(
      await screen.findByRole('tab', { name: 'Compartilhados comigo' }),
    );
    await userEventSetup.click(
      await screen.findByRole('button', {
        name: `Opções de ${projects[1]?.title}`,
      }),
    );

    expect(screen.getByRole('menuitem', { name: 'Duplicar projeto' })).toBeInTheDocument();
    expect(screen.queryByRole('menuitem', { name: 'Excluir projeto' })).not.toBeInTheDocument();
  });

  it('não oferece ações no cartão de quem apenas revisa', async () => {
    const userEventSetup = userEvent.setup();
    mockApi([reviewed]);

    renderPage();

    await userEventSetup.click(
      await screen.findByRole('tab', { name: 'Compartilhados comigo' }),
    );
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
    mockApi([]);

    renderPage();

    expect(await screen.findByText('Comece pelo seu primeiro projeto')).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Criar meu primeiro projeto' }),
    ).toBeInTheDocument();
    expect(document.querySelector('.empty-state__illustration')).not.toBeNull();
    expect(screen.queryByRole('tablist')).not.toBeInTheDocument();
  });
});

describe('ProjectsPage: novo projeto', () => {
  it('envia o modelo e o idioma do documento escolhidos', async () => {
    const userEventSetup = userEvent.setup();
    renderPage();

    const [newProjectButton] = await screen.findAllByRole('button', { name: 'Novo projeto' });
    await userEventSetup.click(newProjectButton as HTMLElement);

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
