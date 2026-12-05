import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { defaultSettings } from '@editmytex/shared';
import type {
  Acronym,
  Chapter,
  ChapterContent,
  DocNode,
  DocumentSettings,
  ImageAsset,
  Project,
} from '@editmytex/shared';
import { ReviewPanel } from '../src/review/ReviewPanel';
import { loadReviewData, type ReviewData } from '../src/review/checks';
import { evaluateDocument, groupIssues, splitIssues } from '../src/review/checks';

// ---------------------------------------------------------------------------
// Dados de teste
// ---------------------------------------------------------------------------

function words(count: number, prefix = 'palavra'): string {
  return Array.from({ length: count }, (_, index) => `${prefix}${index % 7}`).join(' ');
}

function completeSettings(): DocumentSettings {
  const settings = defaultSettings('dissertacao', 'Título da dissertação');
  settings.info = {
    ...settings.info,
    title: 'Título da dissertação',
    authors: ['Ana Silva'],
    authorDetails: [{ name: 'Ana Silva', affiliation: 'Universidade X', email: '' }],
    advisor: 'Prof. Souza',
    institution: 'Universidade X',
    program: 'Programa de Pós-Graduação em Computação',
    city: 'São Paulo',
    year: '2026',
    abstractPt: words(200),
    keywordsPt: ['um', 'dois', 'três'],
    abstractEn: words(200, 'word'),
    keywordsEn: ['one', 'two', 'three'],
  };
  return settings;
}

function makeProject(settings = completeSettings()): Project {
  return {
    id: 'p1',
    title: 'Dissertação',
    template: settings.template,
    updatedAt: '2026-01-01T00:00:00.000Z',
    role: 'owner',
    ownerName: 'Ana Silva',
    settings,
    createdAt: '2026-01-01T00:00:00.000Z',
  };
}

function text(value: string, marks?: DocNode['marks']): DocNode {
  return marks ? { type: 'text', text: value, marks } : { type: 'text', text: value };
}

function paragraph(...content: DocNode[]): DocNode {
  return { type: 'paragraph', content };
}

function heading(level: number, title: string, label?: string): DocNode {
  return {
    type: 'heading',
    attrs: label ? { level, label } : { level },
    content: [{ type: 'text', text: title }],
  };
}

function citation(...keys: string[]): DocNode {
  return { type: 'citation', attrs: { keys, mode: 'parenthetical', locator: null } };
}

function doc(...content: DocNode[]): ChapterContent {
  return { type: 'doc', content };
}

function chapter(id: string, title: string, content: ChapterContent): Chapter {
  return {
    id,
    projectId: 'p1',
    title,
    kind: 'chapter',
    position: 0,
    included: true,
    wordGoal: null,
    notes: '',
    content,
    updatedAt: '2026-01-01T00:00:00.000Z',
  };
}

function image(id: string, filename = 'arquivo.png'): ImageAsset {
  return {
    id,
    projectId: 'p1',
    filename,
    mimeType: 'image/png',
    defaultLabel: 'fig-arquivo',
    defaultCaption: 'Arquivo',
    size: 10,
    createdAt: '2026-01-01T00:00:00.000Z',
  };
}

function acronym(key: string): Acronym {
  return {
    id: `acr-${key}`,
    projectId: 'p1',
    key,
    long: 'Machine Learning',
    createdAt: '2026-01-01T00:00:00.000Z',
  };
}

/** Dados com problemas: 2 erros, 2 avisos e 3 sugestões. */
function dataWithIssues(): ReviewData {
  const content = doc(
    heading(1, 'Introdução', 'sec-introducao'),
    paragraph(
      text('Como mostra '),
      citation('fantasma'),
      text('. '),
      text('Revisar este trecho', [{ type: 'pending' }]),
    ),
    {
      type: 'figure',
      attrs: {
        imageId: 'img-1',
        caption: '',
        label: 'fig-uma',
        width: 80,
        source: '',
      },
    },
  );

  return {
    project: makeProject(),
    chapters: [chapter('c1', 'Introdução', content)],
    images: [image('img-1'), image('img-2', 'sobrando.png')],
    bib: [],
    acronyms: [acronym('ML')],
  };
}

/** Dados com muitas sugestões do mesmo tipo: 28 imagens não usadas. */
function dataWithManyUnusedImages(): ReviewData {
  return {
    project: makeProject(),
    chapters: [
      chapter(
        'c1',
        'Introdução',
        doc(
          heading(1, 'Introdução', 'sec-introducao'),
          paragraph(text('Texto de abertura do capítulo.')),
        ),
      ),
    ],
    images: Array.from({ length: 28 }, (_, index) =>
      image(`unused-${index}`, `figura-${index}.png`),
    ),
    bib: [],
    acronyms: [],
  };
}

function cleanData(): ReviewData {
  return {
    project: makeProject(),
    chapters: [
      chapter(
        'c1',
        'Introdução',
        doc(
          heading(1, 'Introdução', 'sec-introducao'),
          paragraph(text('Texto de abertura do capítulo.')),
        ),
      ),
    ],
    images: [],
    bib: [],
    acronyms: [],
  };
}

/** Dados com duas sugestões de texto: inicial minúscula e pontuação sem espaço. */
function dataWithTextIssues(): ReviewData {
  return {
    project: makeProject(),
    chapters: [
      chapter(
        'c1',
        'Introdução',
        doc(
          heading(1, 'Introdução', 'sec-introducao'),
          paragraph(text('O resultado foi bom.Mas o teste falhou. além disso.')),
        ),
      ),
    ],
    images: [],
    bib: [],
    acronyms: [],
  };
}

function dataWithSettingsIssue(): ReviewData {
  const settings = completeSettings();
  settings.info.abstractPt = '';
  const data = cleanData();
  return { ...data, project: makeProject(settings) };
}

function captureEvent(name: string) {
  const handler = vi.fn();
  window.addEventListener(name, handler);
  return {
    handler,
    stop: () => window.removeEventListener(name, handler),
  };
}

function json(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  });
}

function renderPanel(loadData: (projectId: string) => Promise<ReviewData>) {
  return render(<ReviewPanel projectId="p1" loadData={loadData} />);
}

// ---------------------------------------------------------------------------
// Testes
// ---------------------------------------------------------------------------

describe('ReviewPanel', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('carrega projeto, capítulos, imagens, bibliografia e siglas da API', async () => {
    const project = makeProject();
    const summary = {
      id: 'c1',
      projectId: 'p1',
      title: 'Introdução',
      kind: 'chapter' as const,
      position: 0,
      included: true,
      wordGoal: null,
      notes: '',
      updatedAt: '2026-01-01T00:00:00.000Z',
    };
    const fullChapter: Chapter = {
      ...summary,
      content: doc(heading(1, 'Introdução'), paragraph(text('Texto.'))),
    };

    const fetchMock = vi.fn<typeof fetch>(async (input) => {
      const url = String(input);
      if (url.endsWith('/acronyms')) return json({ acronyms: [acronym('ML')] });
      if (url.endsWith('/projects/p1/chapters/c1')) return json({ chapter: fullChapter });
      if (url.endsWith('/projects/p1/chapters')) return json({ chapters: [summary] });
      if (url.endsWith('/projects/p1/images')) return json({ images: [] });
      if (url.endsWith('/projects/p1/bib')) return json({ entries: [] });
      if (url.endsWith('/projects/p1')) return json({ project });
      throw new Error(`URL inesperada: ${url}`);
    });
    vi.stubGlobal('fetch', fetchMock);

    try {
      const data = await loadReviewData('p1');
      expect(data.project.id).toBe('p1');
      expect(data.chapters.map((item) => item.id)).toEqual(['c1']);
      expect(data.chapters[0]?.content.type).toBe('doc');
      expect(data.acronyms[0]?.key).toBe('ML');
      expect(data.images).toEqual([]);
      expect(data.bib).toEqual([]);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('carrega, verifica e mostra o resumo por severidade', async () => {
    const loadData = vi.fn().mockResolvedValue(dataWithIssues());
    renderPanel(loadData);

    expect(await screen.findByText(/não tem entrada na bibliografia/)).toBeInTheDocument();
    expect(screen.getByText('2 erros')).toBeInTheDocument();
    expect(screen.getByText('2 avisos')).toBeInTheDocument();
    expect(screen.getByText('3 sugestões')).toBeInTheDocument();
    expect(screen.getByText('7 no total')).toBeInTheDocument();
    expect(loadData).toHaveBeenCalledWith('p1');
  });

  it('mostra erros e avisos agrupados por capítulo e categoria', async () => {
    renderPanel(vi.fn().mockResolvedValue(dataWithIssues()));

    await screen.findByText(/não tem entrada na bibliografia/);

    expect(screen.queryByRole('heading', { name: 'Documento' })).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Introdução' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /Referências/ })).toBeInTheDocument();
    expect(screen.getAllByRole('heading', { name: /Figuras e tabelas/ })).toHaveLength(1);
    expect(screen.queryByRole('heading', { name: /Siglas/ })).not.toBeInTheDocument();
    expect(screen.getByText(/Trecho marcado como pendente/)).toBeInTheDocument();
    expect(screen.getByText(/está sem legenda/)).toBeInTheDocument();
  });

  it('recolhe as sugestões por padrão e as agrega por tipo', async () => {
    const user = userEvent.setup();
    renderPanel(vi.fn().mockResolvedValue(dataWithManyUnusedImages()));

    expect(await screen.findByText('28 sugestões')).toBeInTheDocument();
    const toggle = screen.getByRole('button', { name: /Sugestões/ });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByText(/não é usada em nenhuma figura/)).not.toBeInTheDocument();

    await user.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');

    const group = screen.getByRole('button', { name: '28 imagens não usadas' });
    expect(group).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByText(/não é usada em nenhuma figura/)).not.toBeInTheDocument();

    await user.click(group);
    expect(group).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getAllByText(/não é usada em nenhuma figura/)).toHaveLength(28);
  });

  it('deixa erros e avisos antes das sugestões', async () => {
    renderPanel(vi.fn().mockResolvedValue(dataWithIssues()));

    await screen.findByText(/não tem entrada na bibliografia/);
    const problem = screen.getByRole('heading', { name: 'Introdução' });
    const toggle = screen.getByRole('button', { name: /Sugestões/ });
    expect(
      problem.compareDocumentPosition(toggle) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it('leva ao capítulo com o evento editmytex:navigate', async () => {
    const user = userEvent.setup();
    const navigate = captureEvent('editmytex:navigate');
    renderPanel(vi.fn().mockResolvedValue(dataWithIssues()));

    await screen.findByText(/não tem entrada na bibliografia/);
    const firstGoTo = screen.getAllByRole('button', { name: 'Ir para' })[0];
    expect(firstGoTo).toBeDefined();
    await user.click(firstGoTo!);

    expect(navigate.handler).toHaveBeenCalledTimes(1);
    const event = navigate.handler.mock.calls[0]?.[0] as CustomEvent;
    expect(event.detail).toEqual({ chapterId: 'c1', target: null });
    // O painel continua aberto: só o capítulo muda.
    expect(screen.getByText('2 erros')).toBeInTheDocument();
    navigate.stop();
  });

  it('abre as configurações na aba que resolve o problema', async () => {
    const user = userEvent.setup();
    const settings = captureEvent('editmytex:open-settings');
    renderPanel(vi.fn().mockResolvedValue(dataWithSettingsIssue()));

    await screen.findByText(/está vazio/);
    expect(screen.queryByRole('button', { name: 'Ir para' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Abrir configurações/ }));

    expect(settings.handler).toHaveBeenCalledTimes(1);
    const event = settings.handler.mock.calls[0]?.[0] as CustomEvent;
    expect(event.detail).toEqual({ tab: 'informacoes' });
    settings.stop();
  });

  it('verifica novamente ao clicar no botão', async () => {
    const user = userEvent.setup();
    const loadData = vi
      .fn()
      .mockResolvedValueOnce(dataWithIssues())
      .mockResolvedValueOnce(cleanData());
    renderPanel(loadData);

    await screen.findByText(/não tem entrada na bibliografia/);
    await user.click(screen.getByRole('button', { name: /Verificar novamente/ }));

    expect(await screen.findByText('Tudo certo')).toBeInTheDocument();
    expect(loadData).toHaveBeenCalledTimes(2);
  });

  it('celebra discretamente quando não há problemas', async () => {
    renderPanel(vi.fn().mockResolvedValue(cleanData()));

    expect(await screen.findByText('Tudo certo')).toBeInTheDocument();
    expect(
      screen.getByText(/Nenhum problema encontrado/),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Ir para' })).not.toBeInTheDocument();
  });

  it('mostra erro de carregamento e permite tentar de novo', async () => {
    const user = userEvent.setup();
    const loadData = vi
      .fn()
      .mockRejectedValueOnce(new Error('Serviço indisponível'))
      .mockResolvedValueOnce(cleanData());
    renderPanel(loadData);

    expect(await screen.findByRole('alert')).toHaveTextContent('Serviço indisponível');
    await user.click(screen.getByRole('button', { name: /Tentar novamente/ }));

    expect(await screen.findByText('Tudo certo')).toBeInTheDocument();
    expect(loadData).toHaveBeenCalledTimes(2);
  });

  it('roda a verificação pura sem precisar de rede', async () => {
    const data = dataWithIssues();
    const issues = evaluateDocument(data);

    expect(issues.length).toBe(7);
    expect(issues.filter((issue) => issue.severity === 'error')).toHaveLength(2);
    expect(issues.filter((issue) => issue.severity === 'warning')).toHaveLength(2);
    expect(issues.filter((issue) => issue.severity === 'info')).toHaveLength(3);
    expect(splitIssues(issues).problems).toHaveLength(4);
    expect(groupIssues(splitIssues(issues).problems, data.chapters)[0]?.title).toBe('Introdução');
  });

  it('ignora uma ocorrência e não a traz de volta ao reabrir', async () => {
    const user = userEvent.setup();
    const loadData = vi.fn().mockResolvedValue(dataWithTextIssues());
    const first = renderPanel(loadData);

    expect(await screen.findByText('2 sugestões')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Sugestões/ }));
    await user.click(screen.getByRole('button', { name: '1 frase com inicial minúscula' }));
    expect(
      await screen.findByText(/A frase começa com letra minúscula/),
    ).toBeInTheDocument();

    await user.click(screen.getAllByRole('button', { name: 'Ignorar' })[0]!);
    expect(screen.getByText('1 sugestão')).toBeInTheDocument();
    expect(screen.getByText('1 no total')).toBeInTheDocument();
    expect(window.localStorage.getItem('editmytex:verificacao-ignorados:p1')).toContain(
      'sentence_start_lowercase',
    );

    first.unmount();
    renderPanel(loadData);
    expect(await screen.findByText('1 sugestão')).toBeInTheDocument();
    expect(screen.getByText('1 no total')).toBeInTheDocument();
  });

  it('desativa um tipo de verificação e oferece reativar', async () => {
    const user = userEvent.setup();
    renderPanel(vi.fn().mockResolvedValue(dataWithTextIssues()));

    expect(await screen.findByText('2 sugestões')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Sugestões/ }));
    await user.click(screen.getByRole('button', { name: '1 pontuação sem espaço' }));
    expect(await screen.findByText(/Falta espaço depois de/)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Não verificar mais isto' }));
    expect(screen.getByText('1 verificação desativada')).toBeInTheDocument();
    expect(screen.getByText('1 sugestão')).toBeInTheDocument();
    expect(screen.getByText('1 no total')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Reativar' }));
    expect(screen.queryByText(/verificação desativada/)).not.toBeInTheDocument();
    expect(screen.getByText('2 sugestões')).toBeInTheDocument();
    expect(screen.getByText('2 no total')).toBeInTheDocument();
  });
});
