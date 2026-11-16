import { describe, expect, it } from 'vitest';
import { defaultSettings } from '../defaults.js';
import type {
  Acronym,
  BibEntry,
  BibEntryType,
  Chapter,
  ChapterContent,
  DocNode,
  DocumentIssue,
  DocumentLanguage,
  DocumentSettings,
  ImageAsset,
  Project,
  TemplateId,
} from '../types.js';
import { checkDocument, summarizeIssues, summaryLabel } from './checkDocument.js';

// ---------------------------------------------------------------------------
// Apoio
// ---------------------------------------------------------------------------

function words(count: number, prefix = 'palavra'): string {
  return Array.from({ length: count }, (_, index) => `${prefix}${index % 7}`).join(' ');
}

function completeSettings(
  template: TemplateId = 'dissertacao',
  language: DocumentLanguage = 'pt-BR',
): DocumentSettings {
  const settings = defaultSettings(template, 'Título do trabalho', language);
  settings.info = {
    ...settings.info,
    title: 'Título do trabalho',
    subtitle: '',
    authors: ['Ana Silva'],
    authorDetails: [{ name: 'Ana Silva', affiliation: 'Universidade X', email: 'ana@exemplo.br' }],
    advisor: 'Prof. Souza',
    coAdvisor: '',
    institution: 'Universidade X',
    faculty: 'Instituto de Computação',
    program: 'Programa de Pós-Graduação em Computação',
    city: 'São Paulo',
    year: '2026',
    preamble: '',
    abstractPt: words(200),
    keywordsPt: ['um', 'dois', 'três'],
    abstractEn: words(200, 'word'),
    keywordsEn: ['one', 'two', 'three'],
  };
  return settings;
}

function makeProject(
  settings: DocumentSettings = completeSettings(),
  title = 'Dissertação',
): Project {
  return {
    id: 'p1',
    title,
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

function crossRef(target: string, format: 'number' | 'number-title' = 'number'): DocNode {
  return { type: 'crossRef', attrs: { target, format } };
}

function citation(...keys: string[]): DocNode {
  return { type: 'citation', attrs: { keys, mode: 'parenthetical', locator: null } };
}

function acronymNode(key: string): DocNode {
  return { type: 'acronym', attrs: { key } };
}

function hint(value: string): DocNode {
  return { type: 'hint', attrs: { text: value } };
}

interface FigureAttrs {
  label?: string;
  caption?: string;
  source?: string;
  imageId?: string;
}

function figure(attrs: FigureAttrs = {}): DocNode {
  return {
    type: 'figure',
    attrs: {
      imageId: 'img-1',
      caption: 'Legenda da figura',
      label: 'fig-uma',
      width: 80,
      source: 'Elaborado pelo autor',
      ...attrs,
    },
  };
}

interface TableAttrs {
  label?: string | null;
  caption?: string;
  source?: string;
  variant?: 'table' | 'chart';
}

function table(attrs: TableAttrs = {}): DocNode {
  return {
    type: 'table',
    attrs: {
      label: 'tab-uma',
      caption: 'Legenda da tabela',
      source: 'Elaborado pelo autor',
      ...attrs,
    },
    content: [
      {
        type: 'tableRow',
        content: [
          { type: 'tableHeader', content: [paragraph(text('Coluna'))] },
        ],
      },
    ],
  };
}

function doc(...content: DocNode[]): ChapterContent {
  return { type: 'doc', content };
}

let chapterPosition = 0;

function chapter(
  id: string,
  content: ChapterContent,
  overrides: Partial<Chapter> = {},
): Chapter {
  chapterPosition += 1;
  return {
    id,
    projectId: 'p1',
    title: 'Introdução',
    kind: 'chapter',
    position: chapterPosition,
    included: true,
    wordGoal: null,
    notes: '',
    content,
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

function defaultContent(): ChapterContent {
  return doc(
    heading(1, 'Introdução', 'sec-introducao'),
    paragraph(text('Texto de abertura do capítulo.')),
  );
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

function bibEntry(key: string, type: BibEntryType, fields: Record<string, string>): BibEntry {
  return {
    id: `bib-${key}`,
    projectId: 'p1',
    attachment: null,
    key,
    type,
    fields,
    createdAt: '2026-01-01T00:00:00.000Z',
  };
}

function acronym(key: string, long = 'Forma por extenso'): Acronym {
  return {
    id: `acr-${key}`,
    projectId: 'p1',
    key,
    long,
    createdAt: '2026-01-01T00:00:00.000Z',
  };
}

interface Fixture {
  project?: Project;
  chapters?: Chapter[];
  images?: ImageAsset[];
  bib?: BibEntry[];
  acronyms?: Acronym[];
}

function run(fixture: Fixture = {}) {
  return checkDocument({
    project: fixture.project ?? makeProject(),
    chapters: fixture.chapters ?? [chapter('c1', defaultContent())],
    images: fixture.images ?? [],
    bib: fixture.bib ?? [],
    acronyms: fixture.acronyms ?? [],
  });
}

function codes(issues: DocumentIssue[]): string[] {
  return issues.map((issue) => issue.code);
}

function find(issues: DocumentIssue[], code: string): DocumentIssue[] {
  return issues.filter((issue) => issue.code === code);
}

// ---------------------------------------------------------------------------
// Referências cruzadas e rótulos
// ---------------------------------------------------------------------------

describe('checkDocument — referências cruzadas', () => {
  it('aponta referência para rótulo inexistente como erro', () => {
    const issues = run({
      chapters: [
        chapter(
          'c1',
          doc(
            heading(1, 'Introdução', 'sec-introducao'),
            paragraph(text('Veja '), crossRef('fig-fantasma'), text('.')),
          ),
        ),
      ],
    });

    const broken = find(issues, 'broken_crossref');
    expect(broken).toHaveLength(1);
    expect(broken[0]).toMatchObject({
      severity: 'error',
      chapterId: 'c1',
      target: 'fig-fantasma',
    });
  });

  it('não acusa referência para rótulo existente', () => {
    const issues = run({
      images: [image('img-1')],
      chapters: [
        chapter(
          'c1',
          doc(
            heading(1, 'Introdução', 'sec-introducao'),
            paragraph(text('Veja '), crossRef('fig-uma'), text('.')),
            figure(),
          ),
        ),
      ],
    });

    expect(find(issues, 'broken_crossref')).toHaveLength(0);
  });

  it('considera seções: rótulo sec- removido quebra a referência', () => {
    const issues = run({
      chapters: [
        chapter(
          'c1',
          doc(
            heading(1, 'Introdução', 'sec-introducao'),
            paragraph(text('Conforme a '), crossRef('sec-revisao', 'number-title'), text('.')),
          ),
        ),
      ],
    });

    expect(find(issues, 'broken_crossref')[0]).toMatchObject({
      target: 'sec-revisao',
      chapterId: 'c1',
    });
  });

  it('não repete o mesmo alvo quebrado no mesmo capítulo', () => {
    const issues = run({
      chapters: [
        chapter(
          'c1',
          doc(
            heading(1, 'Introdução'),
            paragraph(crossRef('fig-x'), text(' e '), crossRef('fig-x')),
          ),
        ),
      ],
    });

    expect(find(issues, 'broken_crossref')).toHaveLength(1);
  });

  it('acusa rótulo duplicado entre figuras', () => {
    const issues = run({
      images: [image('img-1')],
      chapters: [
        chapter(
          'c1',
          doc(
            heading(1, 'Introdução'),
            paragraph(text('Veja '), crossRef('fig-uma')),
            figure(),
            figure({ caption: 'Outra legenda' }),
          ),
        ),
      ],
    });

    const duplicates = find(issues, 'duplicate_label');
    expect(duplicates).toHaveLength(1);
    expect(duplicates[0]).toMatchObject({
      severity: 'error',
      target: 'fig-uma',
      chapterId: 'c1',
    });
    expect(duplicates[0]?.message).toContain('2');
  });

  it('acusa rótulo duplicado entre título e figura', () => {
    const issues = run({
      images: [image('img-1')],
      chapters: [
        chapter(
          'c1',
          doc(
            heading(1, 'Introdução', 'sec-x'),
            heading(2, 'Detalhes', 'sec-x'),
            paragraph(text('Texto.')),
          ),
        ),
      ],
    });

    expect(find(issues, 'duplicate_label')).toHaveLength(1);
  });
});

// ---------------------------------------------------------------------------
// Bibliografia
// ---------------------------------------------------------------------------

describe('checkDocument — bibliografia', () => {
  const article = bibEntry('silva2024', 'article', {
    author: 'Silva, Ana',
    title: 'Um artigo',
    journal: 'Revista',
    year: '2024',
  });

  it('aponta citação sem entrada na bibliografia', () => {
    const issues = run({
      bib: [article],
      chapters: [
        chapter(
          'c1',
          doc(
            heading(1, 'Introdução'),
            paragraph(text('Como mostram '), citation('fantasma'), text(' e '), citation('silva2024')),
          ),
        ),
      ],
    });

    const missing = find(issues, 'missing_bib_entry');
    expect(missing).toHaveLength(1);
    expect(missing[0]).toMatchObject({
      severity: 'error',
      target: 'fantasma',
      chapterId: 'c1',
    });
    expect(find(issues, 'unused_bib_entry')).toHaveLength(0);
  });

  it('sugere remover referência não citada', () => {
    const issues = run({
      bib: [
        article,
        bibEntry('outra2020', 'book', {
          author: 'Outra, Bia',
          title: 'Livro',
          publisher: 'Editora',
          year: '2020',
        }),
      ],
      chapters: [
        chapter(
          'c1',
          doc(heading(1, 'Introdução'), paragraph(citation('silva2024'))),
        ),
      ],
    });

    const unused = find(issues, 'unused_bib_entry');
    expect(unused).toHaveLength(1);
    expect(unused[0]).toMatchObject({ severity: 'info', target: 'outra2020' });
  });

  it('lista campos obrigatórios faltantes por tipo', () => {
    const issues = run({
      bib: [
        bibEntry('artigo', 'article', { title: 'Sem autor e revista', year: '2020' }),
        bibEntry('evento', 'inproceedings', { author: 'Silva', title: 'Trabalho' }),
        bibEntry('tese', 'phdthesis', { author: 'Silva', title: 'Tese', year: '2020' }),
        bibEntry('web', 'online', { url: 'https://exemplo.br' }),
      ],
    });

    const warnings = find(issues, 'bib_missing_fields');
    expect(warnings).toHaveLength(4);
    expect(warnings[0]?.message).toContain('author');
    expect(warnings[0]?.message).toContain('journal');
    expect(warnings[1]?.message).toContain('booktitle');
    expect(warnings[1]?.message).toContain('year');
    expect(warnings[2]?.message).toContain('school');
    expect(warnings[3]?.message).toContain('urldate');
    expect(warnings.every((issue) => issue.severity === 'warning')).toBe(true);
  });

  it('aceita editor no lugar do autor em livros', () => {
    const issues = run({
      bib: [
        bibEntry('livro', 'book', {
          editor: 'Editor, Eva',
          title: 'Coletânea',
          publisher: 'Editora',
          year: '2020',
        }),
      ],
    });

    expect(find(issues, 'bib_missing_fields')).toHaveLength(0);
  });

  it('acusa duplicidade pelo DOI', () => {
    const issues = run({
      bib: [
        bibEntry('a2020', 'article', {
          author: 'Silva',
          title: 'Primeiro',
          journal: 'Revista',
          year: '2020',
          doi: '10.1000/ABC',
        }),
        bibEntry('b2020', 'article', {
          author: 'Silva',
          title: 'Segundo',
          journal: 'Revista',
          year: '2021',
          doi: 'https://doi.org/10.1000/abc',
        }),
      ],
    });

    const duplicates = find(issues, 'duplicate_bib_entry');
    expect(duplicates).toHaveLength(1);
    expect(duplicates[0]?.message).toContain('a2020');
    expect(duplicates[0]?.message).toContain('b2020');
    expect(duplicates[0]?.message).toContain('DOI');
  });

  it('acusa duplicidade por título normalizado e ano', () => {
    const issues = run({
      bib: [
        bibEntry('a2020', 'misc', { title: 'Redes Neurais e Aprendizado', year: '2020' }),
        bibEntry('b2020', 'misc', { title: 'redes neurais e aprendizado!', year: '2020' }),
      ],
    });

    const duplicates = find(issues, 'duplicate_bib_entry');
    expect(duplicates).toHaveLength(1);
    expect(duplicates[0]?.message).toContain('mesmo título e ano');
  });

  it('não acusa duplicidade quando o ano difere', () => {
    const issues = run({
      bib: [
        bibEntry('a2020', 'misc', { title: 'Mesmo título', year: '2020' }),
        bibEntry('b2021', 'misc', { title: 'Mesmo título', year: '2021' }),
      ],
    });

    expect(find(issues, 'duplicate_bib_entry')).toHaveLength(0);
  });
});

// ---------------------------------------------------------------------------
// Figuras e tabelas
// ---------------------------------------------------------------------------

describe('checkDocument — figuras e tabelas', () => {
  it('acusa figura sem imagem como erro, com o número e o ir-até', () => {
    const issues = run({
      images: [image('img-1')],
      chapters: [
        chapter(
          'c1',
          doc(
            heading(1, 'Introdução'),
            paragraph(text('Veja '), crossRef('fig-uma')),
            figure({ imageId: '' }),
          ),
        ),
      ],
    });

    const withoutImage = find(issues, 'figure_without_image');
    expect(withoutImage).toHaveLength(1);
    expect(withoutImage[0]).toMatchObject({
      severity: 'error',
      chapterId: 'c1',
      target: 'fig-uma',
      message: 'Figura 1 sem imagem: envie o arquivo na própria figura.',
    });
  });

  it('acusa figura cuja imagem não existe mais no projeto', () => {
    const issues = run({
      chapters: [
        chapter(
          'c1',
          doc(
            heading(1, 'Introdução'),
            paragraph(text('Veja '), crossRef('fig-uma')),
            figure({ imageId: 'img-apagada' }),
          ),
        ),
      ],
    });

    expect(find(issues, 'figure_without_image')).toHaveLength(1);
  });

  it('numera as figuras na ordem dos capítulos incluídos', () => {
    const issues = run({
      images: [image('img-1')],
      chapters: [
        chapter(
          'c1',
          doc(heading(1, 'Introdução'), figure({ label: 'fig-a', imageId: 'img-1' })),
        ),
        chapter(
          'c2',
          doc(heading(1, 'Método'), figure({ label: 'fig-b', imageId: '' })),
          { title: 'Método' },
        ),
        chapter(
          'c3',
          doc(heading(1, 'Fora'), figure({ label: 'fig-fora', imageId: '' })),
          { included: false },
        ),
      ],
    });

    const withoutImage = find(issues, 'figure_without_image');
    expect(withoutImage).toHaveLength(1);
    expect(withoutImage[0]).toMatchObject({
      chapterId: 'c2',
      target: 'fig-b',
      message: 'Figura 2 sem imagem: envie o arquivo na própria figura.',
    });
  });

  it('não acusa figura com imagem existente', () => {
    const issues = run({
      images: [image('img-1')],
      chapters: [
        chapter(
          'c1',
          doc(
            heading(1, 'Introdução'),
            paragraph(text('Veja '), crossRef('fig-uma')),
            figure({ imageId: 'img-1' }),
          ),
        ),
      ],
    });

    expect(find(issues, 'figure_without_image')).toHaveLength(0);
  });

  it('acusa figura sem legenda como erro', () => {
    const issues = run({
      images: [image('img-1')],
      chapters: [
        chapter(
          'c1',
          doc(
            heading(1, 'Introdução'),
            paragraph(text('Veja '), crossRef('fig-uma')),
            figure({ caption: '' }),
          ),
        ),
      ],
    });

    const withoutCaption = find(issues, 'figure_without_caption');
    expect(withoutCaption).toHaveLength(1);
    expect(withoutCaption[0]).toMatchObject({
      severity: 'error',
      target: 'fig-uma',
    });
  });

  it('sugere preencher a fonte vazia com o padrão do idioma', () => {
    const issues = run({
      images: [image('img-1')],
      chapters: [
        chapter(
          'c1',
          doc(
            heading(1, 'Introdução'),
            paragraph(text('Veja '), crossRef('fig-uma')),
            figure({ source: '' }),
          ),
        ),
      ],
    });

    const withoutSource = find(issues, 'figure_without_source');
    expect(withoutSource).toHaveLength(1);
    expect(withoutSource[0]?.severity).toBe('info');
    expect(withoutSource[0]?.message).toContain('Elaborado pelo autor');
  });

  it('avisa quando a figura nunca é citada no texto', () => {
    const issues = run({
      images: [image('img-1')],
      chapters: [
        chapter(
          'c1',
          doc(
            heading(1, 'Introdução'),
            paragraph(text('Texto sem referência.')),
            figure(),
          ),
        ),
      ],
    });

    expect(find(issues, 'figure_not_referenced')).toHaveLength(1);
  });

  it('não avisa quando a figura é citada por referência cruzada', () => {
    const issues = run({
      images: [image('img-1')],
      chapters: [
        chapter(
          'c1',
          doc(
            heading(1, 'Introdução'),
            paragraph(text('Veja '), crossRef('fig-uma')),
            figure(),
          ),
        ),
      ],
    });

    expect(find(issues, 'figure_not_referenced')).toHaveLength(0);
  });

  it('aplica as mesmas regras às tabelas', () => {
    const issues = run({
      chapters: [
        chapter(
          'c1',
          doc(
            heading(1, 'Introdução'),
            paragraph(text('Tabela sem nada.')),
            table({ caption: '', source: '' }),
          ),
        ),
      ],
    });

    expect(find(issues, 'table_without_caption')).toHaveLength(1);
    expect(find(issues, 'table_without_source')).toHaveLength(1);
    expect(find(issues, 'table_not_referenced')).toHaveLength(1);
  });

  it('sugere remover imagem que não aparece em nenhuma figura', () => {
    const issues = run({
      images: [image('img-1', 'usada.png'), image('img-2', 'sobrando.png')],
      chapters: [
        chapter(
          'c1',
          doc(
            heading(1, 'Introdução'),
            paragraph(text('Veja '), crossRef('fig-uma')),
            figure(),
          ),
        ),
      ],
    });

    const unused = find(issues, 'image_unused');
    expect(unused).toHaveLength(1);
    expect(unused[0]).toMatchObject({ severity: 'info', target: 'img-2' });
    expect(unused[0]?.message).toContain('sobrando.png');
  });
});

// ---------------------------------------------------------------------------
// Siglas
// ---------------------------------------------------------------------------

describe('checkDocument — siglas', () => {
  const ml = acronym('ML', 'Machine Learning');

  it('acusa sigla usada sem cadastro', () => {
    const issues = run({
      chapters: [
        chapter(
          'c1',
          doc(heading(1, 'Introdução'), paragraph(text('Usamos '), acronymNode('LLM'))),
        ),
      ],
    });

    expect(find(issues, 'undefined_acronym')[0]).toMatchObject({
      severity: 'error',
      target: 'LLM',
      chapterId: 'c1',
    });
  });

  it('não acusa a primeira ocorrência como uso antes da definição', () => {
    const issues = run({
      acronyms: [ml],
      chapters: [
        chapter(
          'c1',
          doc(
            heading(1, 'Introdução'),
            paragraph(acronymNode('ML'), text(' é usado desde cedo.')),
          ),
        ),
      ],
    });

    expect(find(issues, 'undefined_acronym')).toHaveLength(0);
    expect(find(issues, 'acronym_unused')).toHaveLength(0);
    expect(codes(issues).some((code) => code.includes('before'))).toBe(false);
  });

  it('sugere remover sigla que não aparece no texto', () => {
    const issues = run({ acronyms: [ml] });

    expect(find(issues, 'acronym_unused')[0]).toMatchObject({
      severity: 'info',
      target: 'ML',
    });
  });
});

// ---------------------------------------------------------------------------
// Configurações: resumo, palavras-chave e informações obrigatórias
// ---------------------------------------------------------------------------

describe('checkDocument — resumo e palavras-chave', () => {
  it('avisa quando o resumo está fora dos limites do modelo', () => {
    const settings = completeSettings();
    settings.info.abstractPt = words(40);
    const issues = run({ project: makeProject(settings) });

    const abstract = find(issues, 'abstract_length');
    expect(abstract).toHaveLength(1);
    expect(abstract[0]).toMatchObject({ severity: 'warning', settingsTab: 'informacoes' });
    expect(abstract[0]?.message).toContain('150');
    expect(abstract[0]?.message).toContain('500');
  });

  it('avisa quando o resumo obrigatório está vazio', () => {
    const settings = completeSettings();
    settings.info.abstractPt = '';
    const issues = run({ project: makeProject(settings) });

    expect(find(issues, 'abstract_length')).toHaveLength(1);
  });

  it('em inglês exige o abstract e trata o resumo como opcional', () => {
    const settings = completeSettings('dissertacao', 'en');
    settings.info.abstractEn = '';
    const issues = run({ project: makeProject(settings) });

    const abstract = find(issues, 'abstract_length');
    expect(abstract).toHaveLength(1);
    expect(abstract[0]?.message).toContain('Abstract');

    settings.info.abstractPt = '';
    expect(find(run({ project: makeProject(settings) }), 'abstract_length')).toHaveLength(1);
  });

  it('usa os termos do idioma no resumo secundário preenchido', () => {
    const settings = completeSettings('dissertacao', 'en');
    settings.info.abstractPt = words(20, 'muito');
    const issues = run({ project: makeProject(settings) });

    const abstract = find(issues, 'abstract_length');
    expect(abstract).toHaveLength(1);
    expect(abstract[0]?.message).toContain('Resumo');
  });

  it('avisa quando a quantidade de palavras-chave está fora dos limites', () => {
    const settings = completeSettings();
    settings.info.keywordsPt = ['um', 'dois'];
    const issues = run({ project: makeProject(settings) });

    const keywords = find(issues, 'keywords_count');
    expect(keywords).toHaveLength(1);
    expect(keywords[0]).toMatchObject({ severity: 'warning', settingsTab: 'informacoes' });
    expect(keywords[0]?.message).toContain('2');
  });

  it('não verifica resumo quando o elemento está desligado', () => {
    const settings = completeSettings();
    settings.elements.abstract = false;
    settings.info.abstractPt = '';
    settings.info.keywordsPt = [];

    expect(codes(run({ project: makeProject(settings) }))).not.toContain('abstract_length');
  });
});

describe('checkDocument — informações obrigatórias', () => {
  it('cobra os dados da dissertação', () => {
    const settings = completeSettings();
    settings.info.title = '';
    settings.info.advisor = '';
    settings.info.city = '';
    const issues = run({ project: makeProject(settings) });

    const missing = find(issues, 'missing_required_info');
    expect(missing.map((issue) => issue.target).sort()).toEqual(['advisor', 'city', 'title']);
    expect(missing.every((issue) => issue.severity === 'error')).toBe(true);
    expect(missing.every((issue) => issue.settingsTab === 'informacoes')).toBe(true);
  });

  it('em artigo exige título e ao menos um autor', () => {
    const settings = completeSettings('artigo');
    settings.info.title = '';
    settings.info.authors = [];
    settings.info.authorDetails = [];
    const issues = run({ project: makeProject(settings) });

    const missing = find(issues, 'missing_required_info');
    expect(missing.map((issue) => issue.target).sort()).toEqual(['authors', 'title']);
  });

  it('em artigo IEEE/SBC exige afiliação de cada autor', () => {
    const settings = completeSettings('artigo');
    settings.articleLayout = 'ieee';
    settings.info.authors = ['Ana Silva', 'Bruno Lima'];
    settings.info.authorDetails = [
      { name: 'Ana Silva', affiliation: 'Universidade X', email: '' },
      { name: 'Bruno Lima', affiliation: '', email: '' },
    ];
    const issues = run({ project: makeProject(settings) });

    const missing = find(issues, 'missing_required_info');
    expect(missing).toHaveLength(1);
    expect(missing[0]?.target).toBe('affiliation');
    expect(missing[0]?.message).toContain('Bruno Lima');
  });

  it('em artigo ABNT não exige afiliação', () => {
    const settings = completeSettings('artigo');
    settings.articleLayout = 'abnt';
    settings.info.authorDetails = [{ name: 'Ana Silva', affiliation: '', email: '' }];

    expect(find(run({ project: makeProject(settings) }), 'missing_required_info')).toHaveLength(0);
  });

  it('não acusa nada quando os dados estão completos', () => {
    expect(find(run(), 'missing_required_info')).toHaveLength(0);
  });
});

// ---------------------------------------------------------------------------
// Estrutura e escrita
// ---------------------------------------------------------------------------

describe('checkDocument — estrutura do texto', () => {
  it('avisa quando o capítulo está vazio', () => {
    const issues = run({
      chapters: [chapter('c1', doc(heading(1, 'Introdução'), paragraph()))],
    });

    expect(find(issues, 'empty_chapter')[0]).toMatchObject({
      severity: 'warning',
      chapterId: 'c1',
    });
  });

  it('avisa quando o capítulo tem dicas mas nenhum texto', () => {
    const issues = run({
      chapters: [
        chapter('c1', doc(heading(1, 'Introdução'), hint('Escreva a introdução.'))),
      ],
    });

    expect(find(issues, 'empty_chapter')).toHaveLength(1);
    expect(find(issues, 'hints_remaining')).toHaveLength(1);
  });

  it('informa capítulo com título e somente figuras', () => {
    const issues = run({
      images: [image('img-1')],
      chapters: [
        chapter(
          'c1',
          doc(heading(1, 'Introdução', 'sec-i'), figure(), paragraph(crossRef('fig-uma'))),
        ),
      ],
    });

    expect(find(issues, 'chapter_without_text_after_heading')[0]).toMatchObject({
      severity: 'info',
      chapterId: 'c1',
    });
  });

  it('não informa capítulo vazio quando há apenas uma equação', () => {
    const issues = run({
      chapters: [
        chapter(
          'c1',
          doc(
            heading(1, 'Introdução'),
            { type: 'mathBlock', attrs: { latex: 'E = mc^2', label: 'eq-energia' } },
            paragraph(text('Veja '), crossRef('eq-energia'), text('.')),
          ),
        ),
      ],
    });

    expect(find(issues, 'empty_chapter')).toHaveLength(0);
  });

  it('avisa salto de nível de título', () => {
    const issues = run({
      chapters: [
        chapter(
          'c1',
          doc(
            heading(1, 'Introdução', 'sec-i'),
            paragraph(text('Texto.')),
            heading(3, 'Detalhe', 'sec-detalhe'),
            paragraph(text('Mais texto.')),
          ),
        ),
      ],
    });

    const skip = find(issues, 'heading_skip');
    expect(skip).toHaveLength(1);
    expect(skip[0]).toMatchObject({
      severity: 'warning',
      target: 'sec-detalhe',
      chapterId: 'c1',
    });
  });

  it('não avisa níveis em sequência', () => {
    const issues = run({
      chapters: [
        chapter(
          'c1',
          doc(
            heading(1, 'Introdução'),
            paragraph(text('Texto.')),
            heading(2, 'Seção'),
            paragraph(text('Texto.')),
            heading(3, 'Subseção'),
            paragraph(text('Texto.')),
          ),
        ),
      ],
    });

    expect(find(issues, 'heading_skip')).toHaveLength(0);
  });

  it('avisa parágrafo muito longo e não avisa no limite', () => {
    const long = run({
      chapters: [
        chapter(
          'c1',
          doc(heading(1, 'Introdução'), paragraph(text(words(351)))),
        ),
      ],
    });
    expect(find(long, 'very_long_paragraph')[0]).toMatchObject({ severity: 'info' });

    const limit = run({
      chapters: [
        chapter(
          'c1',
          doc(heading(1, 'Introdução'), paragraph(text(words(350)))),
        ),
      ],
    });
    expect(find(limit, 'very_long_paragraph')).toHaveLength(0);
  });

  it('agrupa trechos pendentes contíguos e resume o texto', () => {
    const issues = run({
      chapters: [
        chapter(
          'c1',
          doc(
            heading(1, 'Introdução'),
            paragraph(
              text('Antes '),
              text('revisar', [{ type: 'pending' }]),
              text(' este trecho', [{ type: 'pending' }]),
              text(' depois.'),
              text('Outro pendente', [{ type: 'pending' }]),
            ),
          ),
        ),
      ],
    });

    const pending = find(issues, 'pending_marker');
    expect(pending).toHaveLength(2);
    expect(pending[0]).toMatchObject({ severity: 'warning', chapterId: 'c1' });
    expect(pending[0]?.message).toContain('revisar este trecho');
    expect(pending[1]?.message).toContain('Outro pendente');
  });

  it('conta as dicas da estrutura guiada por capítulo', () => {
    const issues = run({
      chapters: [
        chapter(
          'c1',
          doc(
            heading(1, 'Introdução'),
            paragraph(text('Texto.')),
            hint('Dica 1'),
            hint('Dica 2'),
          ),
        ),
      ],
    });

    const hints = find(issues, 'hints_remaining');
    expect(hints).toHaveLength(1);
    expect(hints[0]).toMatchObject({ severity: 'info', chapterId: 'c1' });
    expect(hints[0]?.message).toContain('2');
  });

  it('avisa citações sem lista de referências ligada', () => {
    const settings = completeSettings();
    settings.elements.bibliography = false;
    const issues = run({
      project: makeProject(settings),
      bib: [
        bibEntry('silva2024', 'article', {
          author: 'Silva',
          title: 'Título',
          journal: 'Revista',
          year: '2024',
        }),
      ],
      chapters: [
        chapter(
          'c1',
          doc(heading(1, 'Introdução'), paragraph(citation('silva2024'))),
        ),
      ],
    });

    expect(find(issues, 'no_bibliography_but_citations')[0]).toMatchObject({
      severity: 'warning',
      settingsTab: 'elementos',
    });
  });

  it('não avisa quando não há citações', () => {
    const settings = completeSettings();
    settings.elements.bibliography = false;

    expect(
      find(run({ project: makeProject(settings) }), 'no_bibliography_but_citations'),
    ).toHaveLength(0);
  });
});

// ---------------------------------------------------------------------------
// Idioma e capítulos excluídos
// ---------------------------------------------------------------------------

describe('checkDocument — casos gerais', () => {
  it('verifica um projeto recém-criado sem quebrar', () => {
    const settings = defaultSettings('dissertacao');
    const issues = run({
      project: makeProject(settings),
      chapters: [chapter('c1', { type: 'doc', content: [] })],
    });

    expect(codes(issues)).toEqual(
      expect.arrayContaining([
        'empty_chapter',
        'abstract_length',
        'keywords_count',
        'missing_required_info',
      ]),
    );
  });
});

describe('checkDocument — idioma e capítulos excluídos', () => {
  it('usa os termos do documento nas citações de rótulos', () => {
    const settings = completeSettings('dissertacao', 'en');
    const issues = run({
      project: makeProject(settings),
      images: [image('img-1')],
      chapters: [
        chapter(
          'c1',
          doc(
            heading(1, 'Introduction'),
            paragraph(text('See '), crossRef('fig-uma')),
            figure({ source: '' }),
          ),
        ),
      ],
    });

    expect(find(issues, 'figure_without_source')[0]?.message).toContain(
      'Prepared by the author',
    );
  });

  it('ignora capítulos excluídos da verificação', () => {
    const issues = run({
      chapters: [
        chapter('c1', defaultContent()),
        chapter(
          'c2',
          doc(
            heading(1, 'Apêndice'),
            paragraph(citation('fantasma'), text(' ')),
            paragraph(text('x', [{ type: 'pending' }])),
            figure({ label: 'fig-fora', caption: '', source: '' }),
          ),
          { included: false, kind: 'appendix' },
        ),
      ],
    });

    expect(find(issues, 'missing_bib_entry')).toHaveLength(0);
    expect(find(issues, 'pending_marker')).toHaveLength(0);
    expect(find(issues, 'figure_without_caption')).toHaveLength(0);
  });

  it('não gera problemas em um documento completo', () => {
    const settings = completeSettings();
    const issues = run({
      project: makeProject(settings),
      images: [image('img-1'), image('img-2')],
      bib: [
        bibEntry('silva2024', 'article', {
          author: 'Silva, Ana',
          title: 'Um artigo',
          journal: 'Revista',
          year: '2024',
        }),
      ],
      chapters: [
        chapter(
          'c1',
          doc(
            heading(1, 'Introdução', 'sec-introducao'),
            paragraph(
              text('Como mostra a literatura '),
              citation('silva2024'),
              text(', a figura a seguir resume o método.'),
            ),
            paragraph(text('Veja a '), crossRef('fig-metodo'), text('.')),
            figure({ label: 'fig-metodo', caption: 'Método', imageId: 'img-1' }),
          ),
        ),
      ],
    });

    expect(find(issues, 'image_unused')).toHaveLength(1);
    expect(find(issues, 'image_unused')[0]?.target).toBe('img-2');
    expect(issues.filter((issue) => issue.severity === 'error')).toHaveLength(0);
    expect(issues.filter((issue) => issue.severity === 'warning')).toHaveLength(0);
  });
});

describe('summarizeIssues', () => {
  it('conta por severidade e monta o resumo', () => {
    const issues = run({
      chapters: [
        chapter(
          'c1',
          doc(
            heading(1, 'Introdução'),
            paragraph(crossRef('fig-x'), text(' '), text('pendente', [{ type: 'pending' }])),
            hint('Dica'),
          ),
        ),
      ],
    });

    const summary = summarizeIssues(issues);
    expect(summary.total).toBe(issues.length);
    expect(summary.errors).toBe(1);
    expect(summary.warnings).toBe(1);
    expect(summary.infos).toBe(1);
    expect(summaryLabel(summary)).toBe('1 erro · 1 aviso · 1 sugestão');
    expect(summaryLabel(summarizeIssues([]))).toBe('Nenhum problema encontrado');
  });
});

describe('checkDocument — quadros (ABNT separa quadro de tabela)', () => {
  it('aplica as regras de tabela ao quadro, com o nome "Quadro"', () => {
    const issues = run({
      chapters: [
        chapter(
          'c1',
          doc(
            heading(1, 'Introdução', 'sec-introducao'),
            paragraph(text('Texto.')),
            table({ label: 'qua-comparativo', caption: '', source: '', variant: 'chart' }),
          ),
        ),
      ],
    });
    const caption = find(issues, 'table_without_caption')[0];
    expect(caption?.message).toBe('Quadro "qua-comparativo" está sem legenda.');
    const notReferenced = find(issues, 'table_not_referenced')[0];
    expect(notReferenced?.message).toContain('não é citado no texto');
    expect(find(issues, 'table_without_source')[0]?.message).toContain('Quadro "qua-comparativo"');
  });

  it('referência a quadro existente não é quebrada; rótulo qua- duplicado é erro', () => {
    const issues = run({
      chapters: [
        chapter(
          'c1',
          doc(
            heading(1, 'Introdução', 'sec-introducao'),
            paragraph(text('Ver '), crossRef('qua-comparativo')),
            table({ label: 'qua-comparativo', variant: 'chart' }),
            table({ label: 'qua-comparativo', variant: 'chart' }),
          ),
        ),
      ],
    });
    expect(codes(issues)).not.toContain('broken_crossref');
    expect(codes(issues)).toContain('duplicate_label');
    expect(codes(issues)).not.toContain('table_not_referenced');
  });
});
