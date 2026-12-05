import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { defaultSettings, type CompileJob, type CompileMode, type Project } from '@editmytex/shared';
import {
  announceCompile,
  COMPILE_STEPS,
  compileDialogTitle,
  DRAFT_COMPILE_STEPS,
  GeneratePdfDialog,
} from '../src/dialogs/GeneratePdfDialog';
import { useLastPdfStore } from '../src/pdf/lastPdfStore';
import { resetAssistantStatus } from '../src/assistant/status';
import { clearAssistantChats, getChatSession } from '../src/assistant/chat/store';
import { useUiStore } from '../src/sidebar/uiStore';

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

function job(
  status: CompileJob['status'],
  message: string | null = null,
  mode: CompileMode = 'full',
): CompileJob {
  return {
    id: 'j1',
    projectId: 'p1',
    status,
    mode,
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

function renderDialog(
  project: Project | undefined = buildProject(),
  onClose = () => undefined,
  mode: CompileMode = 'full',
) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <GeneratePdfDialog open projectId="p1" project={project} mode={mode} onClose={onClose} />
    </QueryClientProvider>,
  );
}

const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  fetchMock.mockReset();
  useLastPdfStore.getState().reset();
  resetAssistantStatus();
  clearAssistantChats();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('GeneratePdfDialog', () => {
  it('avisa o restante da interface antes de compilar', () => {
    const listener = vi.fn();
    window.addEventListener('editmytex:before-compile', listener);

    announceCompile('p1');

    expect(listener).toHaveBeenCalledTimes(1);
    const event = listener.mock.calls[0]?.[0] as CustomEvent<{ projectId: string; mode: string }>;
    expect(event.detail.projectId).toBe('p1');
    expect(event.detail.mode).toBe('full');
    expect(compileDialogTitle('draft')).toBe('PDF rápido (rascunho)');
    window.removeEventListener('editmytex:before-compile', listener);
  });

  it('dispara o aviso e mostra as etapas amigáveis durante a geração', async () => {
    const events: string[] = [];
    const listener = () => events.push('before-compile');
    window.addEventListener('editmytex:before-compile', listener);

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

    window.removeEventListener('editmytex:before-compile', listener);
  });

  it('mostra download e visualização depois do sucesso', async () => {
    const listener = vi.fn();
    window.addEventListener('editmytex:before-compile', listener);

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

    window.removeEventListener('editmytex:before-compile', listener);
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

  it('com o PDF pronto a barra fica cheia e para de animar', async () => {
    fetchMock.mockImplementation(async (input) => {
      const url = String(input);
      if (url === '/api/projects/p1/compile') return jsonResponse({ job: job('queued') }, 202);
      return jsonResponse({ job: job('success') });
    });
    vi.stubGlobal('fetch', fetchMock);
    renderDialog();

    await screen.findByText(/PDF pronto/);
    const bar = screen.getByRole('progressbar');
    // Animação só enquanto há compilação em andamento.
    expect(bar.className).toContain('progress-bar--done');
    expect(bar).toHaveAttribute('aria-valuenow', '100');
    expect(bar).toHaveAttribute('aria-valuetext', 'PDF pronto');
    expect(bar.querySelector('.progress-bar__fill')).not.toBeNull();
    expect(useLastPdfStore.getState().byProject.p1?.jobId).toBe('j1');
  });

  it('enquanto compila, a barra segue em movimento', async () => {
    fetchMock.mockImplementation(async (input) => {
      const url = String(input);
      if (url === '/api/projects/p1/compile') return jsonResponse({ job: job('queued') }, 202);
      return jsonResponse({ job: job('running') });
    });
    vi.stubGlobal('fetch', fetchMock);
    renderDialog();

    await waitFor(() =>
      expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuetext', COMPILE_STEPS[0]),
    );
    const bar = screen.getByRole('progressbar');
    expect(bar.className).not.toContain('progress-bar--done');
    expect(bar).not.toHaveAttribute('aria-valuenow');
  });

  it('no modo rascunho usa título e passos próprios e pede mode draft', async () => {
    const bodies: unknown[] = [];
    fetchMock.mockImplementation(async (input, init) => {
      const url = String(input);
      if (url === '/api/projects/p1/compile' && init?.method === 'POST') {
        bodies.push(JSON.parse(String(init.body)));
        return jsonResponse({ job: job('queued', null, 'draft') }, 202);
      }
      if (url === '/api/projects/p1/compile/j1') {
        return jsonResponse({ job: job('success', null, 'draft') });
      }
      return jsonResponse({});
    });
    vi.stubGlobal('fetch', fetchMock);

    renderDialog(buildProject(), () => undefined, 'draft');

    expect(
      screen.getByRole('dialog', { name: 'PDF rápido (rascunho)' }),
    ).toBeInTheDocument();
    expect(await screen.findByText(DRAFT_COMPILE_STEPS[0])).toBeInTheDocument();
    for (const step of DRAFT_COMPILE_STEPS) {
      expect(screen.getByText(step)).toBeInTheDocument();
    }
    expect(screen.queryByText(COMPILE_STEPS[0])).toBeNull();
    expect(bodies).toEqual([{ mode: 'draft' }]);

    await screen.findByText(/PDF pronto/);
    expect(useLastPdfStore.getState().byProject.p1?.mode).toBe('draft');
  });

  it('não avisa sobre capa incompleta no rascunho', async () => {
    fetchMock.mockImplementation(async (input) => {
      const url = String(input);
      if (url === '/api/projects/p1/compile') {
        return jsonResponse({ job: job('queued', null, 'draft') }, 202);
      }
      return jsonResponse({ job: job('running', null, 'draft') });
    });
    vi.stubGlobal('fetch', fetchMock);

    // Projeto sem autor, instituição, cidade nem orientador.
    renderDialog({ ...buildProject(), settings: defaultSettings('tcc', 'Meu trabalho') }, () => undefined, 'draft');

    await screen.findByText(DRAFT_COMPILE_STEPS[0]);
    expect(screen.queryByText(/faltam autor/)).toBeNull();
    expect(screen.queryByText(/capa e a folha de rosto/)).toBeNull();
  });

  it('com erro não sobra barra de progresso animando', async () => {
    fetchMock.mockImplementation(async (input) => {
      const url = String(input);
      if (url === '/api/projects/p1/compile') return jsonResponse({ job: job('queued') }, 202);
      return jsonResponse({ job: job('error', 'Falhou.') });
    });
    vi.stubGlobal('fetch', fetchMock);
    renderDialog();

    expect(await screen.findByText('Falhou.')).toBeInTheDocument();
    expect(screen.queryByRole('progressbar')).toBeNull();
  });
});

describe('GeneratePdfDialog com detalhes do erro', () => {
  const excerpt = '…efetiva de aproximadamente 1,0 min⁻¹, inferida da curva…';
  const failedJob: CompileJob = {
    ...job(
      'error',
      `O caractere "⁻" (U+207B, sinal de menos sobrescrito) não pôde ser representado no PDF no capítulo "Metodologia". Trecho: "${excerpt}". Substitua-o por um caractere comum e tente novamente.`,
    ),
    logAvailable: true,
    details: {
      location: {
        area: 'chapter',
        chapter: 'Metodologia',
        chapterId: 'cap-met',
        section: 'Investigação de formulações',
        excerpt,
        search: '⁻',
      },
      character: { char: '⁻', codePoint: 'U+207B', name: 'sinal de menos sobrescrito', invisible: false },
      occurrences: [
        {
          area: 'chapter',
          chapter: 'Metodologia',
          chapterId: 'cap-met',
          section: 'Investigação de formulações',
          excerpt,
          search: '⁻',
        },
        {
          area: 'chapter',
          chapter: 'Metodologia',
          chapterId: 'cap-met',
          section: null,
          excerpt: '…erro médio de 0,277 min⁻¹.',
          search: '⁻',
        },
      ],
      latexError: '! LaTeX Error: Unicode character ⁻ (U+207B)\nl.4233 aproximadamente 1,0 min⁻',
    },
  };

  function mockFailure(assistantEnabled: boolean) {
    fetchMock.mockImplementation(async (input, init) => {
      const url = String(input);
      if (url === '/api/projects/p1/compile' && init?.method === 'POST') {
        return jsonResponse({ job: job('queued') }, 202);
      }
      if (url === '/api/projects/p1/compile/j1') return jsonResponse({ job: failedJob });
      if (url === '/api/projects/p1/compile/j1/log') {
        return new Response('$ pandoc chapters.md\nregistro inteiro do LaTeX', { status: 200 });
      }
      if (url.endsWith('/api/assistant/status')) return jsonResponse({ enabled: assistantEnabled });
      return jsonResponse({});
    });
    vi.stubGlobal('fetch', fetchMock);
  }

  it('mostra onde está o erro, o caractere e as outras ocorrências', async () => {
    mockFailure(false);
    renderDialog();

    expect(await screen.findByText('Capítulo "Metodologia" › seção "Investigação de formulações"')).toBeInTheDocument();
    // O trecho aparece no painel, não repetido na mensagem.
    expect(screen.getByText(/não pôde ser representado no PDF no capítulo "Metodologia"\. Substitua-o/)).toBeInTheDocument();
    expect(screen.getAllByText('⁻', { selector: 'mark' }).length).toBeGreaterThan(0);
    expect(screen.getByText(/sinal de menos sobrescrito/, { selector: '.compile-error__character' })).toBeInTheDocument();
    expect(screen.getByText('O mesmo caractere aparece em mais 1 lugar')).toBeInTheDocument();
    // Assistente desligado: sem o botão de ajuda.
    expect(screen.queryByRole('button', { name: 'Pedir ajuda ao Assistente' })).not.toBeInTheDocument();
  });

  it('abre o erro do LaTeX e o registro completo', async () => {
    mockFailure(false);
    renderDialog();

    fireEvent.click(await screen.findByRole('button', { name: 'Ver erro do LaTeX' }));
    expect(screen.getByLabelText('Erro do LaTeX')).toHaveTextContent('l.4233 aproximadamente 1,0 min⁻');

    fireEvent.click(screen.getByRole('button', { name: 'Registro completo' }));
    expect(await screen.findByLabelText('Registro completo da compilação')).toHaveTextContent(
      'registro inteiro do LaTeX',
    );
  });

  it('"Mostrar no texto" leva ao capítulo e procura o caractere', async () => {
    mockFailure(false);
    const onClose = vi.fn();
    const navigate = vi.fn();
    window.addEventListener('editmytex:navigate', navigate);
    try {
      renderDialog(buildProject(), onClose);
      fireEvent.click(await screen.findByRole('button', { name: 'Mostrar no texto' }));
      expect(navigate).toHaveBeenCalledTimes(1);
      const event = navigate.mock.calls[0]?.[0] as CustomEvent;
      expect(event.detail).toEqual({ chapterId: 'cap-met', target: null, find: '⁻' });
      expect(onClose).toHaveBeenCalled();
    } finally {
      window.removeEventListener('editmytex:navigate', navigate);
    }
  });

  it('"Pedir ajuda ao Assistente" anexa o capítulo do erro e deixa a mensagem pronta no chat', async () => {
    mockFailure(true);
    const onClose = vi.fn();
    renderDialog(buildProject(), onClose);

    fireEvent.click(await screen.findByRole('button', { name: 'Pedir ajuda ao Assistente' }));
    const session = getChatSession('p1');
    // Vai junto só o capítulo do erro e o próprio erro do PDF.
    expect(session.attach).toEqual({ kind: 'chapter', chapterId: 'cap-met' });
    expect(session.attachCompileError).toBe(true);
    expect(session.pendingDraft).toContain('A geração do PDF falhou');
    expect(useUiStore.getState().activePanel).toBe('assistant');
    expect(onClose).toHaveBeenCalled();
  });
});
