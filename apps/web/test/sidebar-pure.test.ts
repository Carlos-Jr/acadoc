import { describe, expect, it } from 'vitest';
import type {
  Acronym,
  BibEntry,
  ChapterContent,
  ChapterSummary,
  ImageAsset,
} from '@acadoc/shared';
import { countDocumentWords } from '../src/sidebar/wordCount';
import {
  filterAcronyms,
  filterBibliography,
  filterImages,
  groupByType,
  matchesQuery,
} from '../src/sidebar/panelFilters';
import {
  buildOutline,
  buildOutlineElements,
  computeChapterNumbers,
  nodeSize,
  positionedBlocks,
} from '../src/sidebar/outline';
import { formatReference, parseAuthors } from '../src/sidebar/referenceFormat';
import { buildProjectUsage } from '../src/sidebar/projectUsage';

function chapter(id: string, title: string, kind: ChapterSummary['kind'], included = true): ChapterSummary {
  return {
    id,
    projectId: 'p1',
    title,
    kind,
    position: 0,
    included,
    wordGoal: null,
    notes: '',
    updatedAt: '2024-01-01T00:00:00.000Z',
  };
}

const doc: ChapterContent = {
  type: 'doc',
  content: [
    { type: 'heading', attrs: { level: 1, label: 'sec-introducao' }, content: [{ type: 'text', text: 'Introdução' }] },
    { type: 'paragraph', content: [{ type: 'text', text: 'Texto com quatro palavras.' }] },
    { type: 'hint', attrs: { text: 'dica que não conta' } },
    {
      type: 'heading',
      attrs: { level: 2, label: 'sec-contexto' },
      content: [{ type: 'text', text: 'Contexto' }],
    },
    {
      type: 'heading',
      attrs: { level: 3, label: 'sec-detalhe' },
      content: [{ type: 'text', text: 'Detalhe' }],
    },
    {
      type: 'figure',
      attrs: { imageId: 'img1', caption: 'Arquitetura', label: 'fig-arquitetura' },
    },
    { type: 'table', attrs: { caption: 'Resultados', label: 'tab-resultados' }, content: [] },
    { type: 'mathBlock', attrs: { latex: 'E = mc^2', label: 'eq-energia' } },
    { type: 'mathBlock', attrs: { latex: 'x = 1', label: null } },
  ],
};

describe('contagem de palavras', () => {
  it('ignora dicas, legendas e equações', () => {
    expect(countDocumentWords(doc)).toBe(7);
  });

  it('tolera conteúdo ausente', () => {
    expect(countDocumentWords(null)).toBe(0);
  });
});

describe('numeração dos capítulos', () => {
  const chapters = [
    chapter('c1', 'Introdução', 'chapter'),
    chapter('c2', 'Fora do PDF', 'chapter', false),
    chapter('c3', 'Metodologia', 'chapter'),
    chapter('a1', 'Questionário', 'appendix'),
    chapter('a2', 'Instrumento', 'annex'),
  ];

  it('numera capítulos, apêndices e anexos na ordem incluída', () => {
    const numbers = computeChapterNumbers(chapters);
    expect(numbers.get('c1')?.prefix).toBe('1');
    expect(numbers.get('c2')?.prefix).toBe('');
    expect(numbers.get('c3')?.prefix).toBe('2');
    expect(numbers.get('a1')?.label).toBe('Apêndice A');
    expect(numbers.get('a2')?.label).toBe('Anexo A');
  });
});

describe('estrutura do capítulo', () => {
  it('numera títulos em níveis 1 a 4', () => {
    const headings = buildOutline(doc, '3');
    expect(headings.map((heading) => heading.number)).toEqual(['3', '3.1', '3.1.1']);
    expect(headings[1]?.label).toBe('sec-contexto');
  });

  it('numera figuras, tabelas e equações com o deslocamento do projeto', () => {
    const elements = buildOutlineElements(doc, { figure: 2, table: 0, chart: 0, equation: 1 });
    expect(elements.map((element) => `${element.kind}:${element.number}`)).toEqual([
      'figure:3',
      'table:1',
      'equation:2',
    ]);
  });

  it('calcula posições no documento', () => {
    const blocks = positionedBlocks(doc);
    expect(blocks[0]?.pos).toBe(0);
    expect(nodeSize(doc.content?.[0] ?? { type: 'doc' })).toBeGreaterThan(0);
    expect(blocks[1]?.pos).toBe(nodeSize(doc.content?.[0] ?? { type: 'doc' }));
  });
});

describe('busca e filtros', () => {
  const images: ImageAsset[] = [
    { id: 'i1', projectId: 'p1', filename: 'grafico.png', mimeType: 'image/png', defaultLabel: '', defaultCaption: '', size: 1, createdAt: '2024-02-01T00:00:00.000Z' },
    { id: 'i2', projectId: 'p1', filename: 'arquitetura.svg', mimeType: 'image/svg+xml', defaultLabel: '', defaultCaption: 'Sistema', size: 1, createdAt: '2024-01-01T00:00:00.000Z' },
  ];

  it('busca imagens sem acento e ordena por nome', () => {
    expect(filterImages(images, 'ARQUITETURA', 'name').map((image) => image.id)).toEqual(['i2']);
    expect(filterImages(images, '', 'name').map((image) => image.filename)).toEqual([
      'arquitetura.svg',
      'grafico.png',
    ]);
    expect(filterImages(images, '', 'date').map((image) => image.id)).toEqual(['i1', 'i2']);
  });

  const entries: BibEntry[] = [
    {
      id: 'b1', projectId: 'p1', attachment: null, key: 'silva2024', type: 'article',
      fields: { author: 'Silva, João', title: 'Redes neurais', year: '2024' },
      createdAt: '2024-01-01T00:00:00.000Z',
    },
    {
      id: 'b2', projectId: 'p1', attachment: null, key: 'vaswani2017', type: 'inproceedings',
      fields: { author: 'Vaswani, Ashish', title: 'Attention is all you need', year: '2017' },
      createdAt: '2024-03-01T00:00:00.000Z',
    },
  ];

  it('filtra por citadas e não citadas', () => {
    const counts = new Map([['silva2024', 3]]);
    expect(
      filterBibliography(entries, { query: '', sort: 'author', filter: 'cited', citationCounts: counts })
        .map((entry) => entry.key),
    ).toEqual(['silva2024']);
    expect(
      filterBibliography(entries, { query: '', sort: 'author', filter: 'uncited', citationCounts: counts })
        .map((entry) => entry.key),
    ).toEqual(['vaswani2017']);
    expect(
      filterBibliography(entries, { query: '', sort: 'recent', filter: 'all' }).map((entry) => entry.key),
    ).toEqual(['vaswani2017', 'silva2024']);
    expect(
      filterBibliography(entries, { query: '', sort: 'year', filter: 'all' }).map((entry) => entry.key),
    ).toEqual(['silva2024', 'vaswani2017']);
  });

  it('busca por autor, título, ano e chave', () => {
    expect(filterBibliography(entries, { query: 'vaswani', sort: 'author', filter: 'all' })).toHaveLength(1);
    expect(filterBibliography(entries, { query: 'neurais', sort: 'author', filter: 'all' })).toHaveLength(1);
    expect(filterBibliography(entries, { query: '2017', sort: 'author', filter: 'all' })).toHaveLength(1);
    expect(filterBibliography(entries, { query: 'silva2024', sort: 'author', filter: 'all' })).toHaveLength(1);
  });

  it('agrupa por tipo', () => {
    const groups = groupByType(entries);
    expect(groups.map((group) => group.type)).toEqual(['article', 'inproceedings']);
  });

  it('busca siglas pela sigla e pela forma longa', () => {
    const acronyms: Acronym[] = [
      { id: 's1', projectId: 'p1', key: 'LLM', long: 'Large Language Model', createdAt: '2024-01-01T00:00:00.000Z' },
      { id: 's2', projectId: 'p1', key: 'IA', long: 'Inteligência Artificial', createdAt: '2024-01-01T00:00:00.000Z' },
    ];
    expect(filterAcronyms(acronyms, 'llm').map((item) => item.key)).toEqual(['LLM']);
    expect(filterAcronyms(acronyms, 'inteligencia').map((item) => item.key)).toEqual(['IA']);
    expect(matchesQuery('Ação', 'acao')).toBe(true);
  });
});

describe('uso no projeto', () => {
  const chapters = [chapter('c1', 'Um', 'chapter'), chapter('c2', 'Dois', 'chapter')];

  const first: ChapterContent = {
    type: 'doc',
    content: [
      { type: 'paragraph', content: [{ type: 'text', text: 'uma duas três' }] },
      { type: 'figure', attrs: { imageId: 'img1', caption: '', label: 'fig-a' } },
      {
        type: 'citation',
        attrs: { keys: ['silva2024', 'souza2020'], mode: 'parenthetical', locator: null },
      },
      { type: 'acronym', attrs: { key: 'LLM' } },
    ],
  };

  const second: ChapterContent = {
    type: 'doc',
    content: [
      { type: 'paragraph', content: [{ type: 'text', text: 'quatro cinco' }] },
      { type: 'figure', attrs: { imageId: 'img1', caption: '', label: 'fig-b' } },
      { type: 'citation', attrs: { keys: ['silva2024'], mode: 'narrative', locator: null } },
      { type: 'acronym', attrs: { key: 'LLM' } },
    ],
  };

  it('conta palavras, imagens, citações e siglas por capítulo', () => {
    const documents = new Map([
      ['c1', first],
      ['c2', second],
    ]);
    const usage = buildProjectUsage(chapters, documents);

    expect(usage.words.get('c1')).toBe(3);
    expect(usage.words.get('c2')).toBe(2);
    expect(usage.images.get('img1')).toBe(2);
    expect(usage.citations.get('silva2024')).toBe(2);
    expect(usage.citations.get('souza2020')).toBe(1);
    expect(usage.acronyms.get('LLM')).toBe(2);
  });

  it('não reaproveita a contagem de um conteúdo diferente', () => {
    const changed: ChapterContent = {
      type: 'doc',
      content: [{ type: 'paragraph', content: [{ type: 'text', text: 'apenas uma' }] }],
    };
    const usage = buildProjectUsage([chapters[0]!], new Map([['c1', changed]]));
    expect(usage.words.get('c1')).toBe(2);
    expect(usage.images.size).toBe(0);
  });
});

describe('referência formatada', () => {
  const article = {
    key: 'silva2024',
    type: 'article' as const,
    fields: {
      author: 'Silva, João and Souza, Maria',
      title: 'Redes neurais aplicadas à educação',
      journal: 'Revista Brasileira de Informática',
      volume: '12',
      number: '3',
      pages: '10--20',
      year: '2024',
      doi: '10.1000/xyz',
    },
  };

  it('monta a referência no estilo ABNT', () => {
    const text = formatReference(article, 'abnt');
    expect(text).toContain('SILVA, João; SOUZA, Maria');
    expect(text).toContain('v. 12, n. 3, p. 10-20, 2024');
    expect(text).toContain('https://doi.org/10.1000/xyz');
  });

  it('monta a referência nos estilos APA e IEEE', () => {
    expect(formatReference(article, 'apa')).toContain('Silva, J., & Souza, M. (2024)');
    expect(formatReference(article, 'ieee')).toContain('J. Silva, M. Souza');
  });

  it('interpreta autores nos formatos comuns', () => {
    expect(parseAuthors('Silva, João and Souza, Maria')).toHaveLength(2);
    expect(parseAuthors('João Silva; Maria Souza')[1]?.family).toBe('Souza');
  });

  it('devolve vazio quando não há dados', () => {
    expect(formatReference({ type: 'article', fields: {} }, 'abnt')).toBe('');
  });
});
