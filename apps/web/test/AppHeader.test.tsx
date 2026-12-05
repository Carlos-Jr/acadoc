import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router';
import { defaultSettings, type Project, type User } from '@editmytex/shared';
import { AppHeader } from '../src/app/AppHeader';
import { PresenceAvatars } from '../src/presence';
import { useLastPdfStore, rememberPdf } from '../src/pdf/lastPdfStore';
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
  useLastPdfStore.getState().reset();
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

describe('AppHeader: PDF e exportações', () => {
  it('reúne PDF, último PDF e exportações no botão dividido', async () => {
    const userEventSetup = userEvent.setup();
    mockProject(buildProject());
    renderHeader('/projeto/p1', {
      onGeneratePdf: () => undefined,
      onGeneratePdfDraft: () => undefined,
    });

    await screen.findByRole('button', { name: 'Renomear projeto: Meu trabalho' });
    await userEventSetup.click(screen.getByRole('button', { name: 'PDF e exportação' }));

    const menu = screen.getByRole('menu', { name: 'PDF e exportação' });
    const items = Array.from(menu.querySelectorAll('[role="menuitem"]')).map(
      (item) => item.textContent?.trim() ?? '',
    );
    // A ordem pedida: completo, rascunho, último PDF (quando houver), separador,
    // depois as exportações.
    expect(items).toEqual([
      'Gerar PDF',
      'PDF rápido (rascunho)',
      'Exportar Word (.docx)',
      'Exportar Markdown (.md)',
      'Exportar pacote (.zip)',
      'Exportar referências (.bib)',
    ]);
    // Sem PDF gerado nesta sessão, a opção de baixar o último nem aparece.
    expect(screen.queryByRole('menuitem', { name: 'Baixar último PDF' })).toBeNull();
    expect(screen.getByRole('menuitem', { name: 'Exportar Word (.docx)' })).toHaveAttribute(
      'href',
      '/api/projects/p1/export?format=docx',
    );
    expect(screen.getByRole('menuitem', { name: 'Exportar Markdown (.md)' })).toHaveAttribute(
      'href',
      '/api/projects/p1/export?format=md',
    );
    expect(screen.getByRole('menuitem', { name: 'Exportar pacote (.zip)' })).toHaveAttribute(
      'href',
      '/api/projects/p1/export?format=zip',
    );
    expect(screen.getByRole('menuitem', { name: 'Exportar referências (.bib)' })).toHaveAttribute(
      'href',
      '/api/projects/p1/bib/export',
    );
  });

  it('mostra o último PDF gerado nesta sessão', async () => {
    const userEventSetup = userEvent.setup();
    mockProject(buildProject());
    rememberPdf('p1', {
      jobId: 'j9',
      createdAt: '2024-01-01T12:00:00.000Z',
      mode: 'full',
    });
    renderHeader('/projeto/p1', { onGeneratePdf: () => undefined });

    await screen.findByRole('button', { name: 'Renomear projeto: Meu trabalho' });
    await userEventSetup.click(screen.getByRole('button', { name: 'PDF e exportação' }));

    expect(screen.getByRole('menuitem', { name: 'Baixar último PDF' })).toHaveAttribute(
      'href',
      '/api/projects/p1/compile/j9/pdf?download=1',
    );
  });

  it('gera o PDF pela parte principal e pelo menu, inclusive o rascunho', async () => {
    const userEventSetup = userEvent.setup();
    const onGeneratePdf = vi.fn();
    const onGeneratePdfDraft = vi.fn();
    mockProject(buildProject());
    renderHeader('/projeto/p1', { onGeneratePdf, onGeneratePdfDraft });

    await screen.findByRole('button', { name: 'Renomear projeto: Meu trabalho' });
    await userEventSetup.click(screen.getByRole('button', { name: 'Gerar PDF' }));
    expect(onGeneratePdf).toHaveBeenCalledTimes(1);

    await userEventSetup.click(screen.getByRole('button', { name: 'PDF e exportação' }));
    await userEventSetup.click(screen.getByRole('menuitem', { name: 'Gerar PDF' }));
    expect(onGeneratePdf).toHaveBeenCalledTimes(2);

    await userEventSetup.click(screen.getByRole('button', { name: 'PDF e exportação' }));
    await userEventSetup.click(
      screen.getByRole('menuitem', { name: 'PDF rápido (rascunho)' }),
    );
    expect(onGeneratePdfDraft).toHaveBeenCalledTimes(1);
  });

  it('não oferece o rascunho como "último PDF"', async () => {
    const userEventSetup = userEvent.setup();
    mockProject(buildProject());
    rememberPdf('p1', {
      jobId: 'rascunho-1',
      createdAt: '2024-01-01T12:00:00.000Z',
      mode: 'draft',
    });
    renderHeader('/projeto/p1', {
      onGeneratePdf: () => undefined,
      onGeneratePdfDraft: () => undefined,
    });

    await screen.findByRole('button', { name: 'Renomear projeto: Meu trabalho' });
    await userEventSetup.click(screen.getByRole('button', { name: 'PDF e exportação' }));

    // O atalho só aponta para o último PDF COMPLETO.
    expect(screen.queryByRole('menuitem', { name: 'Baixar último PDF' })).toBeNull();
  });

  it('mostra Compartilhar para o dono e dispara o evento', async () => {
    const userEventSetup = userEvent.setup();
    mockProject(buildProject('owner'));
    const listener = vi.fn();
    window.addEventListener('editmytex:open-share', listener);
    renderHeader();

    await userEventSetup.click(await screen.findByRole('button', { name: 'Mais ações' }));
    await userEventSetup.click(screen.getByRole('menuitem', { name: 'Compartilhar' }));

    expect(listener).toHaveBeenCalledTimes(1);
    const event = listener.mock.calls[0]?.[0] as CustomEvent<{ projectId: string }>;
    expect(event.detail.projectId).toBe('p1');
    window.removeEventListener('editmytex:open-share', listener);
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
    window.addEventListener('editmytex:open-history', listener);
    renderHeader();

    await userEventSetup.click(await screen.findByRole('button', { name: 'Mais ações' }));
    await userEventSetup.click(screen.getByRole('menuitem', { name: 'Histórico' }));

    expect(listener).toHaveBeenCalledTimes(1);
    window.removeEventListener('editmytex:open-history', listener);
  });

  it('abre a verificação do documento pelo menu "⋯"', async () => {
    const userEventSetup = userEvent.setup();
    mockProject(buildProject());
    const listener = vi.fn();
    window.addEventListener('editmytex:open-review', listener);
    renderHeader();

    await userEventSetup.click(await screen.findByRole('button', { name: 'Mais ações' }));
    await userEventSetup.click(screen.getByRole('menuitem', { name: 'Verificar documento' }));

    expect(listener).toHaveBeenCalledTimes(1);
    const event = listener.mock.calls[0]?.[0] as CustomEvent<{ projectId: string }>;
    expect(event.detail.projectId).toBe('p1');
    window.removeEventListener('editmytex:open-review', listener);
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

  it('com texto aguardando a pausa de digitação mostra "Editando", não "Salvando…"', async () => {
    mockProject(buildProject());
    renderHeader('/', { saveState: 'pending' });

    expect(screen.getByRole('status', { name: 'Alterações ainda não salvas' })).toHaveTextContent('Editando');
    expect(screen.queryByText('Salvando…')).not.toBeInTheDocument();
  });
});

describe('AppHeader: presença', () => {
  const others = [
    {
      userId: 'u2',
      displayName: 'Maria Souza',
      color: '#0f766e',
      sessionKey: 'aba-maria',
      chapterId: 'c1',
      blockIndex: 1,
      lastSeenAt: '2024-01-01T00:00:00.000Z',
    },
  ];

  it('mostra o avatar de quem mais está no projeto, com a dica do capítulo', async () => {
    mockProject(buildProject());
    renderHeader('/projeto/p1', {
      presence: (
        <PresenceAvatars others={others} chapterTitle={() => 'Introdução'} />
      ),
    });

    const avatar = await screen.findByText('MS');
    expect(avatar).toHaveAttribute('title', 'Maria Souza — Introdução');
    expect(avatar).toHaveStyle({ background: '#0f766e' });
  });

  it('os avatares não viram botões nem mudam o indicador de salvamento', async () => {
    mockProject(buildProject());
    renderHeader('/projeto/p1', {
      saveState: 'saved',
      presence: <PresenceAvatars others={others} chapterTitle={() => 'Introdução'} />,
    });

    await screen.findByText('MS');
    expect(screen.getByRole('status', { name: 'Salvo' })).toBeInTheDocument();
    expect(screen.getAllByRole('button').length).toBeLessThanOrEqual(6);
  });
});
