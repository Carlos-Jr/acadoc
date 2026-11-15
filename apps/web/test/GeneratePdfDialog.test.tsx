import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { defaultSettings, type CompileJob, type Project } from '@acadoc/shared';
import {
  announceCompile,
  COMPILE_STEPS,
  GeneratePdfDialog,
} from '../src/dialogs/GeneratePdfDialog';

function buildProject(): Project {
  const settings = defaultSettings('tcc', 'Meu trabalho');
  settings.info.authors = ['Ana Silva'];
  settings.info.institution = 'Universidade X';
  settings.info.city = 'Recife';
  settings.info.advisor = 'Prof. Souza';
  return {
    id: 'p1',
    title: 'Meu trabalho',
    template: 'tcc',
    updatedAt: '2024-01-01T00:00:00.000Z',
    role: 'owner',
    ownerName: 'Ana Silva',
    createdAt: '2024-01-01T00:00:00.000Z',
    settings,
  };
}

function job(status: CompileJob['status'], message: string | null = null): CompileJob {
  return {
    id: 'j1',
    projectId: 'p1',
    status,
    message,
    createdAt: '2024-01-01T12:00:00.000Z',
    finishedAt: status === 'success' || status === 'error' ? '2024-01-01T12:00:05.000Z' : null,
  };
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function renderDialog(project: Project | undefined = buildProject(), onClose = () => undefined) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <GeneratePdfDialog open projectId="p1" project={project} onClose={onClose} />
    </QueryClientProvider>,
  );
}

const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  fetchMock.mockReset();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('GeneratePdfDialog', () => {
  it('avisa o restante da interface antes de compilar', () => {
    const listener = vi.fn();
    window.addEventListener('acadoc:before-compile', listener);

    announceCompile('p1');

    expect(listener).toHaveBeenCalledTimes(1);
    const event = listener.mock.calls[0]?.[0] as CustomEvent<{ projectId: string }>;
    expect(event.detail.projectId).toBe('p1');
    window.removeEventListener('acadoc:before-compile', listener);
  });

  it('dispara o aviso e mostra as etapas amigáveis durante a geração', async () => {
    const events: string[] = [];
    const listener = () => events.push('before-compile');
    window.addEventListener('acadoc:before-compile', listener);

    fetchMock.mockImplementation(async (input, init) => {
      const url = String(input);
      if (url === '/api/projects/p1/compile' && init?.method === 'POST') {
        events.push('compile');
        return jsonResponse({ job: job('queued') }, 202);
      }
      if (url === '/api/projects/p1/compile/j1') return jsonResponse({ job: job('running') });
      return jsonResponse({});
    });
    vi.stubGlobal('fetch', fetchMock);

    renderDialog();

    expect(await screen.findByText(COMPILE_STEPS[0])).toBeInTheDocument();
    // As três etapas aparecem desde o início, mesmo antes de cada uma começar.
    for (const step of COMPILE_STEPS) {
      expect(screen.getByText(step)).toBeInTheDocument();
    }
    expect(screen.getByText(COMPILE_STEPS[0])).toHaveClass('compile-step--active');
    expect(events[0]).toBe('before-compile');
    expect(events).toContain('compile');

    window.removeEventListener('acadoc:before-compile', listener);
  });

  it('mostra download e visualização depois do sucesso', async () => {
    const listener = vi.fn();
    window.addEventListener('acadoc:before-compile', listener);

    fetchMock.mockImplementation(async (input, init) => {
      const url = String(input);
      if (url === '/api/projects/p1/compile' && init?.method === 'POST') {
        return jsonResponse({ job: job('queued') }, 202);
      }
      if (url === '/api/projects/p1/compile/j1') return jsonResponse({ job: job('success') });
      return jsonResponse({});
    });
    vi.stubGlobal('fetch', fetchMock);

    renderDialog();

    expect(await screen.findByText(/PDF pronto/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Baixar PDF' })).toHaveAttribute(
      'href',
      '/api/projects/p1/compile/j1/pdf?download=1',
    );
    expect(screen.getByRole('link', { name: 'Abrir em nova aba' })).toHaveAttribute(
      'href',
      '/api/projects/p1/compile/j1/pdf',
    );
    expect(screen.getByTitle('Visualização do PDF')).toBeInTheDocument();
    expect(listener).toHaveBeenCalled();
    expect(COMPILE_STEPS.every((step) => screen.getByText(step).className.includes('--done'))).toBe(
      true,
    );

    window.removeEventListener('acadoc:before-compile', listener);
  });

  it('explica a falha sem mostrar o log técnico', async () => {
    fetchMock.mockImplementation(async (input, init) => {
      const url = String(input);
      if (url === '/api/projects/p1/compile' && init?.method === 'POST') {
        return jsonResponse({ job: job('queued') }, 202);
      }
      if (url === '/api/projects/p1/compile/j1') {
        return jsonResponse({
          job: job('error', 'Uma imagem não foi encontrada. Envie-a novamente.'),
        });
      }
      return jsonResponse({});
    });
    vi.stubGlobal('fetch', fetchMock);

    renderDialog();

    expect(
      await screen.findByText('Uma imagem não foi encontrada. Envie-a novamente.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Tentar novamente' })).toBeInTheDocument();
  });

  it('avisa sobre a capa incompleta e oferece preencher agora', async () => {
    const settings = defaultSettings('tcc', 'Meu trabalho');
    const project: Project = {
      ...buildProject(),
      settings,
    };
    const onPreencherAgora = vi.fn();
    fetchMock.mockImplementation(async (input) => {
      const url = String(input);
      if (url === '/api/projects/p1/compile') return jsonResponse({ job: job('queued') }, 202);
      return jsonResponse({ job: job('running') });
    });
    vi.stubGlobal('fetch', fetchMock);

    render(
      <QueryClientProvider client={new QueryClient()}>
        <GeneratePdfDialog
          open
          projectId="p1"
          project={project}
          onPreencherAgora={onPreencherAgora}
          onClose={() => undefined}
        />
      </QueryClientProvider>,
    );

    expect(screen.getByText(/faltam autor, instituição, cidade, orientador/)).toBeInTheDocument();
  });

  it('descreve as etapas com o PDF ao final', async () => {
    fetchMock.mockImplementation(async (input) => {
      const url = String(input);
      if (url === '/api/projects/p1/compile') return jsonResponse({ job: job('queued') }, 202);
      return jsonResponse({ job: job('success') });
    });
    vi.stubGlobal('fetch', fetchMock);
    renderDialog();

    await waitFor(() => expect(screen.getByText(/PDF pronto/)).toBeInTheDocument());
  });
});
