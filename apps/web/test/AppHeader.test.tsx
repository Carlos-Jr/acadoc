import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router';
import { defaultSettings, type Project, type User } from '@acadoc/shared';
import { AppHeader } from '../src/app/AppHeader';
import { AuthProvider } from '../src/app/AuthContext';
import { ToastProvider } from '../src/ui';

const user: User = {
  id: 'u1',
  username: 'ana',
  displayName: 'Ana Silva',
  role: 'user',
  createdAt: '2024-01-01T00:00:00.000Z',
};

function buildProject(role: Project['role'] = 'owner'): Project {
  return {
    id: 'p1',
    title: 'Meu trabalho',
    template: 'tcc',
    updatedAt: '2024-01-01T00:00:00.000Z',
    role,
    ownerName: role === 'owner' ? 'Ana Silva' : 'Bruno Lima',
    createdAt: '2024-01-01T00:00:00.000Z',
    settings: defaultSettings('tcc', 'Meu trabalho'),
  };
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function renderHeader(initialEntry = '/projeto/p1', props: Parameters<typeof AppHeader>[0] = {}) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[initialEntry]}>
        <ToastProvider>
          <AuthProvider>
            <Routes>
              <Route path="/projeto/:id" element={<AppHeader {...props} />} />
              <Route path="/" element={<AppHeader {...props} />} />
            </Routes>
          </AuthProvider>
        </ToastProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const fetchMock = vi.fn<typeof fetch>();

function mockProject(project: Project, onPatch?: (body: unknown) => void) {
  fetchMock.mockImplementation(async (input, init) => {
    const url = String(input);
    if (url === '/api/auth/me') return jsonResponse({ user });
    if (url === '/api/projects/p1' && (!init || !init.method || init.method === 'GET')) {
      return jsonResponse({ project });
    }
    if (url === '/api/projects/p1' && init?.method === 'PATCH') {
      const body = JSON.parse(String(init.body)) as { title?: string };
      onPatch?.(body);
      return jsonResponse({ project: { ...project, title: body.title ?? project.title } });
    }
    if (url === '/api/projects/p1/chapters') return jsonResponse({ chapters: [] });
    if (url === '/api/projects/p1/images') return jsonResponse({ images: [] });
    if (url === '/api/projects/p1/bib') return jsonResponse({ entries: [] });
    if (url === '/api/projects/p1/acronyms') return jsonResponse({ acronyms: [] });
    return jsonResponse({});
  });
  vi.stubGlobal('fetch', fetchMock);
}

beforeEach(() => {
  fetchMock.mockReset();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('AppHeader: título do projeto', () => {
  it('mostra o nome do projeto e renomeia ao clicar', async () => {
    const userEventSetup = userEvent.setup();
    const patches: unknown[] = [];
    mockProject(buildProject(), (body) => patches.push(body));
    renderHeader();

    const titleButton = await screen.findByRole('button', {
      name: 'Renomear projeto: Meu trabalho',
    });
    // O nome completo fica no tooltip mesmo quando o espaço aperta o rótulo.
    expect(titleButton).toHaveAttribute('title', 'Meu trabalho — clique para renomear');
    await userEventSetup.click(titleButton);

    const input = screen.getByLabelText('Nome do projeto');
    await userEventSetup.clear(input);
    await userEventSetup.type(input, 'Meu trabalho revisado{Enter}');

    await waitFor(() => expect(patches).toEqual([{ title: 'Meu trabalho revisado' }]));
  });

  it('cancela a renomeação com Esc', async () => {
    const userEventSetup = userEvent.setup();
    const patches: unknown[] = [];
    mockProject(buildProject(), (body) => patches.push(body));
    renderHeader();

    await userEventSetup.click(
      await screen.findByRole('button', { name: 'Renomear projeto: Meu trabalho' }),
    );
    await userEventSetup.type(screen.getByLabelText('Nome do projeto'), 'Outro nome{Escape}');

    expect(screen.queryByLabelText('Nome do projeto')).not.toBeInTheDocument();
    expect(patches).toHaveLength(0);
  });
});

describe('AppHeader: exportar e compartilhar', () => {
  it('oferece Word e fontes do projeto no item Exportar do menu "⋯"', async () => {
    const userEventSetup = userEvent.setup();
    mockProject(buildProject());
    renderHeader();

    await screen.findByRole('button', { name: 'Renomear projeto: Meu trabalho' });
    await userEventSetup.click(screen.getByRole('button', { name: 'Mais ações' }));
    await userEventSetup.click(screen.getByRole('menuitem', { name: 'Exportar' }));

    expect(screen.getByRole('menuitem', { name: 'Word (.docx)' })).toHaveAttribute(
      'href',
      '/api/projects/p1/export?format=docx',
    );
    expect(screen.getByRole('menuitem', { name: 'Fontes (.zip)' })).toHaveAttribute(
      'href',
      '/api/projects/p1/export?format=zip',
    );
  });

  it('mostra Compartilhar para o dono e dispara o evento', async () => {
    const userEventSetup = userEvent.setup();
    mockProject(buildProject('owner'));
    const listener = vi.fn();
    window.addEventListener('acadoc:open-share', listener);
    renderHeader();

    await userEventSetup.click(await screen.findByRole('button', { name: 'Mais ações' }));
    await userEventSetup.click(screen.getByRole('menuitem', { name: 'Compartilhar' }));

    expect(listener).toHaveBeenCalledTimes(1);
    const event = listener.mock.calls[0]?.[0] as CustomEvent<{ projectId: string }>;
    expect(event.detail.projectId).toBe('p1');
    window.removeEventListener('acadoc:open-share', listener);
  });

  it('oculta Compartilhar do revisor e mostra o modo revisão', async () => {
    const userEventSetup = userEvent.setup();
    mockProject(buildProject('reviewer'));
    renderHeader();

    expect(await screen.findByText('Modo revisão')).toBeInTheDocument();
    await userEventSetup.click(screen.getByRole('button', { name: 'Mais ações' }));
    expect(screen.queryByRole('menuitem', { name: 'Compartilhar' })).not.toBeInTheDocument();
  });

  it('abre o histórico pelo menu do cabeçalho', async () => {
    const userEventSetup = userEvent.setup();
    mockProject(buildProject());
    const listener = vi.fn();
    window.addEventListener('acadoc:open-history', listener);
    renderHeader();

    await userEventSetup.click(await screen.findByRole('button', { name: 'Mais ações' }));
    await userEventSetup.click(screen.getByRole('menuitem', { name: 'Histórico' }));

    expect(listener).toHaveBeenCalledTimes(1);
    window.removeEventListener('acadoc:open-history', listener);
  });

  it('abre a verificação do documento pelo menu "⋯"', async () => {
    const userEventSetup = userEvent.setup();
    mockProject(buildProject());
    const listener = vi.fn();
    window.addEventListener('acadoc:open-review', listener);
    renderHeader();

    await userEventSetup.click(await screen.findByRole('button', { name: 'Mais ações' }));
    await userEventSetup.click(screen.getByRole('menuitem', { name: 'Verificar documento' }));

    expect(listener).toHaveBeenCalledTimes(1);
    const event = listener.mock.calls[0]?.[0] as CustomEvent<{ projectId: string }>;
    expect(event.detail.projectId).toBe('p1');
    window.removeEventListener('acadoc:open-review', listener);
  });

  it('mantém o cabeçalho com no máximo seis botões, como pede a regra 4', async () => {
    mockProject(buildProject());
    renderHeader('/projeto/p1', { saveState: 'saved', onOpenSettings: () => undefined, onGeneratePdf: () => undefined });

    await screen.findByRole('button', { name: 'Renomear projeto: Meu trabalho' });
    const buttons = screen.getAllByRole('button');
    expect(buttons.length).toBeLessThanOrEqual(6);
    expect(screen.getByRole('button', { name: 'Configurações do documento' })).toHaveTextContent(
      'Configurações do documento',
    );
    expect(screen.getByRole('button', { name: 'Gerar PDF' })).toBeInTheDocument();
    // Ações secundárias ficam no menu, não como botões soltos.
    expect(screen.queryByRole('button', { name: 'Exportar' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Verificar documento' })).not.toBeInTheDocument();
  });
});

describe('AppHeader: estado de salvamento', () => {
  it('mostra o indicador Salvo e nada de projeto fora de um projeto', async () => {
    mockProject(buildProject());
    renderHeader('/', { saveState: 'saved' });

    expect(screen.getByRole('status', { name: 'Salvo' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Mais ações' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Gerar PDF' })).not.toBeInTheDocument();
  });
});
