import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { defaultSettings, type ChapterSummary, type Project } from '@editmytex/shared';
import { SettingsDialog } from '../src/dialogs/SettingsDialog';
import { ToastProvider } from '../src/ui';

const chapters: ChapterSummary[] = [
  {
    id: 'c1',
    projectId: 'p1',
    title: 'Introdução',
    kind: 'chapter',
    position: 0,
    included: true,
    wordGoal: null,
    notes: '',
    updatedAt: '2024-01-01T00:00:00.000Z',
  },
  {
    id: 'c2',
    projectId: 'p1',
    title: 'Fundamentação teórica',
    kind: 'chapter',
    position: 1,
    included: false,
    wordGoal: null,
    notes: '',
    updatedAt: '2024-01-01T00:00:00.000Z',
  },
];

function buildProject(settings = defaultSettings('tcc', 'Meu trabalho')): Project {
  return {
    id: 'p1',
    title: 'Meu trabalho',
    template: settings.template,
    updatedAt: '2024-01-01T00:00:00.000Z',
    role: 'owner',
    ownerName: 'Ana',
    createdAt: '2024-01-01T00:00:00.000Z',
    settings,
  };
}

function renderDialog(
  onClose = () => undefined,
  initialTab?: string,
  project: Project = buildProject(),
  chapterList: ChapterSummary[] = chapters,
) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <ToastProvider>
        <SettingsDialog
          open
          project={project}
          chapters={chapterList}
          initialTab={initialTab}
          onClose={onClose}
        />
      </ToastProvider>
    </QueryClientProvider>,
  );
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

describe('SettingsDialog', () => {
  it('mantém as abas fora do corpo rolável', () => {
    renderDialog();
    const tablist = screen.getByRole('tablist', { name: 'Configurações' });
    const body = document.querySelector('.dialog__body');
    expect(body).not.toBeNull();
    expect(body?.contains(tablist)).toBe(false);
    expect(document.querySelector('.dialog__subheader')?.contains(tablist)).toBe(true);
  });

  it('fecha com Esc mesmo com o foco em um campo', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    renderDialog(onClose, 'informacoes');

    const title = screen.getByLabelText('Título do trabalho');
    await user.click(title);
    expect(title).toHaveFocus();

    await user.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('mostra o título do capítulo uma vez e o toggle "Incluir no PDF"', async () => {
    const user = userEvent.setup();
    renderDialog();

    await user.click(screen.getByRole('tab', { name: 'Arquivos' }));

    expect(screen.getAllByText('Introdução')).toHaveLength(1);
    expect(screen.getAllByRole('switch', { name: 'Incluir no PDF' })).toHaveLength(2);
  });
});

describe('SettingsDialog: elementos pré-textuais e validação', () => {
  it('abre direto na aba pedida pela verificação do documento', () => {
    renderDialog(() => undefined, 'pretextuais');
    expect(screen.getByRole('tab', { name: 'Elementos pré-textuais' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    expect(screen.getByLabelText('Dedicatória')).toBeInTheDocument();
  });

  it('edita dedicatória, agradecimentos e epígrafe com contagem de caracteres', async () => {
    const user = userEvent.setup();
    renderDialog();

    await user.click(screen.getByRole('tab', { name: 'Elementos pré-textuais' }));

    await user.type(screen.getByLabelText('Dedicatória'), 'Aos meus pais.');
    expect(screen.getByText('14 caracteres')).toBeInTheDocument();
    expect(screen.getByLabelText('Agradecimentos')).toBeInTheDocument();
    await user.type(screen.getByLabelText('Epígrafe'), 'Frase de abertura.');

    const tab = screen.getByRole('tab', { name: 'Elementos pré-textuais' });
    expect(within(tab).getByText('1')).toBeInTheDocument();
    expect(screen.getByLabelText('Autor da epígrafe')).toBeInTheDocument();
  });

  it('mostra as pendências do modelo na aba e nos campos obrigatórios', async () => {
    const user = userEvent.setup();
    renderDialog();

    const tab = screen.getByRole('tab', { name: 'Informações acadêmicas' });
    expect(within(tab).getByText('5')).toBeInTheDocument();
    expect(tab).toHaveAttribute(
      'title',
      'Informações acadêmicas: 5 pendentes',
    );

    await user.click(tab);
    expect(
      screen.getByText('Preencha: Autor, Instituição, Curso, Cidade, Orientador.'),
    ).toBeInTheDocument();
    expect(screen.getAllByText('Campo obrigatório para este modelo.').length).toBeGreaterThan(0);
  });

  it('adapta os rótulos do resumo ao idioma do documento', async () => {
    const user = userEvent.setup();
    renderDialog();

    await user.selectOptions(screen.getByLabelText('Idioma do documento'), 'en');
    await user.click(screen.getByRole('tab', { name: 'Informações acadêmicas' }));

    expect(screen.getByLabelText('Abstract (principal)')).toBeInTheDocument();
    expect(screen.getByLabelText('Resumo em português (opcional)')).toBeInTheDocument();
    expect(screen.getByLabelText('Keywords (principal)')).toBeInTheDocument();
  });

  it('usa chips de palavras-chave com a faixa recomendada', async () => {
    const user = userEvent.setup();
    renderDialog(() => undefined, 'informacoes', buildProject(defaultSettings('artigo', 'Artigo')));

    const input = screen.getByRole('textbox', { name: 'Palavras-chave' });
    await user.type(input, 'aprendizado profundo{Enter}');
    await user.type(input, 'educação{Enter}');

    expect(screen.getByText('aprendizado profundo')).toBeInTheDocument();
    expect(screen.getByText('2 de 3 a 5 palavras-chave')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Remover palavra-chave educação' }));
    expect(screen.queryByText('educação')).not.toBeInTheDocument();
    expect(screen.getByText('1 de 3 a 5 palavras-chave')).toBeInTheDocument();
  });
});

describe('SettingsDialog: artigo, citação e arquivos', () => {
  it('oferece ABNT autor-data, ABNT numérico e IEEE, com exemplo no texto', async () => {
    const user = userEvent.setup();
    renderDialog(() => undefined, 'formatacao', buildProject(defaultSettings('artigo', 'Artigo')));

    const select = screen.getByLabelText('Estilo de citação');
    expect(
      within(select)
        .getAllByRole('option')
        .map((option) => option.textContent),
    ).toEqual(['ABNT autor-data — (Silva, 2024)', 'ABNT numérico — (1)', 'IEEE — [1]']);
    expect(screen.queryByText(/APA/)).not.toBeInTheDocument();
    expect(screen.getByText(/todas as citações do projeto, no editor e no PDF/)).toBeInTheDocument();
    expect(screen.getByText('Segundo Silva (2024)')).toBeInTheDocument();

    await user.selectOptions(select, 'abnt-numeric');
    expect(screen.getByText('Segundo Silva (1)')).toBeInTheDocument();
    expect(screen.getByText('(1, p. 10)')).toBeInTheDocument();
  });

  it('sugere o estilo IEEE no layout IEEE sem trocar sozinho', async () => {
    const user = userEvent.setup();
    const settings = defaultSettings('artigo', 'Artigo');
    settings.articleLayout = 'ieee';
    renderDialog(() => undefined, 'formatacao', buildProject(settings));

    expect(screen.getByText(/O layout IEEE usa citações numéricas/)).toBeInTheDocument();
    expect(screen.getByLabelText('Estilo de citação')).toHaveValue('abnt');

    await user.click(screen.getByRole('button', { name: 'Usar IEEE' }));
    expect(screen.getByLabelText('Estilo de citação')).toHaveValue('ieee');
    expect(screen.queryByRole('button', { name: 'Usar IEEE' })).not.toBeInTheDocument();
  });

  it('agrupa os arquivos por tipo e permite trocar o tipo', async () => {
    const user = userEvent.setup();
    const chapterList: ChapterSummary[] = [
      ...chapters,
      {
        id: 'a1',
        projectId: 'p1',
        title: 'Apêndice A',
        kind: 'appendix',
        position: 2,
        included: true,
        wordGoal: null,
        notes: '',
        updatedAt: '2024-01-01T00:00:00.000Z',
      },
    ];
    renderDialog(() => undefined, 'arquivos', buildProject(), chapterList);

    expect(screen.getByRole('heading', { name: /Capítulos/ })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /Apêndices/ })).toBeInTheDocument();
    expect(screen.getAllByText('Apêndice A')).toHaveLength(1);

    await user.selectOptions(screen.getByLabelText('Tipo de Apêndice A'), 'annex');

    expect(screen.queryByRole('heading', { name: /Apêndices/ })).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /Anexos/ })).toBeInTheDocument();
  });

  it('lista e reordena autores mantendo os nomes sincronizados', async () => {
    const user = userEvent.setup();
    renderDialog(() => undefined, 'informacoes', buildProject(defaultSettings('artigo', 'Artigo')));

    await user.click(screen.getByRole('button', { name: 'Adicionar autor' }));
    await user.type(screen.getByLabelText('Autor 1'), 'Ana Silva');
    await user.click(screen.getByRole('button', { name: 'Adicionar autor' }));
    await user.type(screen.getByLabelText('Autor 2'), 'Bruno Lima');

    await user.click(screen.getByRole('button', { name: 'Mover autor 2 para cima' }));
    expect(screen.getByLabelText('Autor 1')).toHaveValue('Bruno Lima');
    expect(screen.getByLabelText('Autor 2')).toHaveValue('Ana Silva');
  });

  it('escolhe o layout do artigo com miniaturas ilustrativas', async () => {
    const user = userEvent.setup();
    renderDialog(() => undefined, 'informacoes', buildProject(defaultSettings('artigo', 'Artigo')));

    const group = screen.getByRole('radiogroup', { name: 'Layout do artigo' });
    expect(within(group).getAllByRole('radio')).toHaveLength(3);
    expect(within(group).getByRole('radio', { name: /ABNT/ })).toHaveAttribute(
      'aria-checked',
      'true',
    );

    await user.click(within(group).getByRole('radio', { name: /IEEE/ }));
    expect(within(group).getByRole('radio', { name: /IEEE/ })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    expect(document.querySelectorAll('.layout-thumb')).toHaveLength(3);
  });
});

describe('SettingsDialog: rodapé', () => {
  const fetchMock = vi.fn<typeof fetch>();
  let saved: Record<string, unknown> | null = null;

  beforeEach(() => {
    saved = null;
    fetchMock.mockReset();
    fetchMock.mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.endsWith('/settings') && init?.method === 'PUT') {
        saved = JSON.parse(String(init.body)) as Record<string, unknown>;
        return jsonResponse({ project: buildProject() });
      }
      return jsonResponse({});
    });
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('começa desligado, com as posições sugeridas e a pré-visualização vazia', async () => {
    const user = userEvent.setup();
    renderDialog(() => undefined, 'rodape');

    expect(screen.getByRole('tab', { name: 'Rodapé' })).toHaveAttribute('aria-selected', 'true');
    for (const label of ['Número da página', 'Título do documento', 'Nome do capítulo']) {
      expect(screen.getByRole('switch', { name: label })).toHaveAttribute('aria-checked', 'false');
    }

    const pagePosition = screen.getByLabelText('Posição de "Número da página"');
    expect(pagePosition).toBeDisabled();
    expect(pagePosition).toHaveValue('right');
    expect(screen.getByLabelText('Posição de "Título do documento"')).toHaveValue('left');
    expect(screen.getByLabelText('Posição de "Nome do capítulo"')).toHaveValue('center');

    expect(screen.getByTestId('footer-preview').textContent).not.toContain('12');

    await user.click(screen.getByRole('switch', { name: 'Número da página' }));
    expect(pagePosition).toBeEnabled();
  });

  it('liga os itens, escolhe as posições, pré-visualiza e salva', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    renderDialog(onClose, 'rodape');

    await user.click(screen.getByRole('switch', { name: 'Número da página' }));
    await user.selectOptions(screen.getByLabelText('Posição de "Número da página"'), 'center');
    await user.click(screen.getByRole('switch', { name: 'Título do documento' }));
    await user.selectOptions(screen.getByLabelText('Posição de "Título do documento"'), 'right');
    await user.click(screen.getByRole('switch', { name: 'Nome do capítulo' }));

    const preview = screen.getByTestId('footer-preview');
    expect(preview.textContent).toContain('12 · 1 Introdução');
    expect(preview.textContent).toContain('Meu trabalho');

    await user.click(screen.getByRole('button', { name: 'Salvar configurações' }));

    await waitFor(() => expect(saved).not.toBeNull());
    expect(saved).toMatchObject({
      footer: {
        pageNumber: { enabled: true, position: 'center' },
        documentTitle: { enabled: true, position: 'right' },
        sectionName: { enabled: true, position: 'center' },
      },
    });
    expect(onClose).toHaveBeenCalled();
  });

  it('junta na pré-visualização os itens que dividem a mesma posição', async () => {
    const user = userEvent.setup();
    const settings = defaultSettings('tcc', 'Meu trabalho');
    settings.footer = {
      pageNumber: { enabled: true, position: 'right' },
      documentTitle: { enabled: true, position: 'right' },
      sectionName: { enabled: false, position: 'center' },
    };
    renderDialog(() => undefined, 'rodape', buildProject(settings));

    const preview = screen.getByTestId('footer-preview');
    expect(preview.textContent).toContain('12 · Meu trabalho');
  });

  it('desabilita as opções nos leiautes SBC e IEEE', () => {
    const settings = defaultSettings('artigo', 'Artigo');
    settings.articleLayout = 'sbc';
    renderDialog(() => undefined, 'rodape', buildProject(settings));

    expect(
      screen.getByText(/Este leiaute segue o padrão da publicação e não permite configurar o rodapé/),
    ).toBeInTheDocument();
    for (const label of ['Número da página', 'Título do documento', 'Nome do capítulo']) {
      expect(screen.getByRole('switch', { name: label })).toBeDisabled();
    }
    expect(screen.getByLabelText('Posição de "Número da página"')).toBeDisabled();
  });
});

describe('SettingsDialog: salvar', () => {
  const fetchMock = vi.fn<typeof fetch>();
  let saved: Record<string, unknown> | null = null;

  beforeEach(() => {
    saved = null;
    fetchMock.mockReset();
    fetchMock.mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.endsWith('/settings') && init?.method === 'PUT') {
        saved = JSON.parse(String(init.body)) as Record<string, unknown>;
        return jsonResponse({ project: buildProject() });
      }
      return jsonResponse({});
    });
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('envia elementos pré-textuais, autores e idioma para a API', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    renderDialog(onClose);

    await user.click(screen.getByRole('tab', { name: 'Modelo' }));
    await user.selectOptions(screen.getByLabelText('Idioma do documento'), 'en');

    await user.click(screen.getByRole('tab', { name: 'Informações acadêmicas' }));
    await user.click(screen.getByRole('button', { name: 'Adicionar autor' }));
    await user.type(screen.getByLabelText('Autor 1'), 'Ana Silva');
    await user.type(
      screen.getByLabelText('Afiliação do autor 1'),
      'Universidade Federal de Pernambuco',
    );
    await user.type(screen.getByLabelText('E-mail do autor 1'), 'ana@ufpe.br');

    await user.click(screen.getByRole('tab', { name: 'Elementos pré-textuais' }));
    await user.type(screen.getByLabelText('Agradecimentos'), 'Ao orientador.');
    await user.type(screen.getByLabelText('Epígrafe'), 'Frase final.');
    await user.type(screen.getByLabelText('Autor da epígrafe'), 'Autor da frase');

    await user.click(screen.getByRole('button', { name: 'Salvar configurações' }));

    await waitFor(() => expect(saved).not.toBeNull());
    expect(saved).toMatchObject({
      language: 'en',
      pretextual: {
        acknowledgments: 'Ao orientador.',
        epigraph: 'Frase final.',
        epigraphAuthor: 'Autor da frase',
      },
      info: {
        authors: ['Ana Silva'],
        authorDetails: [
          {
            name: 'Ana Silva',
            affiliation: 'Universidade Federal de Pernambuco',
            email: 'ana@ufpe.br',
          },
        ],
      },
    });
    expect(onClose).toHaveBeenCalled();
  });

  it('envia o novo tipo de capítulo em PATCH separado', async () => {
    const user = userEvent.setup();
    const chapterPatches: unknown[] = [];
    fetchMock.mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.endsWith('/settings')) return jsonResponse({ project: buildProject() });
      if (url.includes('/chapters/c2') && init?.method === 'PATCH') {
        chapterPatches.push(JSON.parse(String(init.body)));
        return jsonResponse({ chapter: {} });
      }
      return jsonResponse({});
    });

    renderDialog(() => undefined, 'arquivos', buildProject());
    await user.selectOptions(screen.getByLabelText('Tipo de Fundamentação teórica'), 'appendix');
    await user.click(screen.getByRole('button', { name: 'Salvar configurações' }));

    await waitFor(() => expect(chapterPatches).toHaveLength(1));
    expect(chapterPatches[0]).toEqual({ kind: 'appendix' });
  });
});
