/**
 * Paginação ABNT (NBR 14724): todas as folhas a partir da folha de rosto são
 * contadas, o número só é impresso a partir da parte textual (canto superior
 * direito) e, quando o rodapé configurado leva o número para baixo, o cabeçalho
 * fica sem ele.
 *
 * A posição dos textos é conferida pela caixa de cada palavra (`pdftotext
 * -bbox`): o cabeçalho fica acima do bloco de texto e o rodapé abaixo dele, o
 * que distingue o número impresso da página do número de uma entrada do sumário.
 */
import { execFile, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import {
  defaultSettings,
  type AcademicInfo,
  type BibEntry,
  type Chapter,
  type ChapterContent,
  type ChapterKind,
  type DocumentElements,
  type DocNode,
  type ImageAsset,
  type Project,
  type TemplateId,
} from '@editmytex/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildDocumentMarkdown } from '../src/compiler/chapters.js';
import { compileProject } from '../src/compiler/index.js';
import type { CompilerConfig } from '../src/compiler/types.js';

const execFileAsync = promisify(execFile);

const repoRoot = fileURLToPath(new URL('../../..', import.meta.url));
const pandocBin = resolveBinary('PANDOC_BIN', path.join(repoRoot, '.tools', 'bin', 'pandoc'));
const tectonicBin = resolveBinary('TECTONIC_BIN', path.join(repoRoot, '.tools', 'bin', 'tectonic'));
const templatesDir = path.join(repoRoot, 'templates');
const hasTools = binaryAvailable(pandocBin) && binaryAvailable(tectonicBin);
const hasPdftotext = spawnSync('pdftotext', ['-v']).error === undefined;
const timeout = 300_000;

/** Faixa do cabeçalho: acima do início do bloco de texto (y ≈ 82). */
const HEADER_LIMIT = 75;
/** Faixa do rodapé: abaixo do fim do bloco de texto (a margem inferior é 2 cm). */
const FOOTER_LIMIT = 800;

const tinyPng = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAABAAAAAQAQAAAAA3iMLMAAAAIGNIUk0AAHomAACAhAAA+gAAAIDoAAB1MAAA6mAAADqYAAAXcJy6UTwAAAACYktHRAAB3YoTpAAAAAd0SU1FB+oLDwIxNyncxdAAAAAldEVYdGRhdGU6Y3JlYXRlADIwMjYtMTEtMTVUMDI6NDk6NTUrMDA6MDAHX135AAAAJXRFWHRkYXRlOm1vZGlmeQAyMDI2LTExLTE1VDAyOjQ5OjU1KzAwOjAwdgLlRQAAACh0RVh0ZGF0ZTp0aW1lc3RhbXAAMjAyNi0xMS0xNVQwMjo0OTo1NSswMDowMCEXxJoAAAAVSURBVAjXY/j/n+H/f4YDzIQRWCUAn00RHdn6w4YAAAAASUVORK5CYII=',
  'base64',
);

let tempRoot = '';
let sourceImagePath = '';
let chapterCounter = 0;

beforeAll(async () => {
  tempRoot = await mkdtemp(
    path.join(tmpdir(), 'editmytex-paginacao-'),
  );
  sourceImagePath = path.join(tempRoot, 'origem.png');
  await writeFile(sourceImagePath, tinyPng);
});

afterAll(async () => {
  if (!tempRoot) return;
  if (process.env.EDITMYTEX_KEEP_TEST_BUILD) return;
  await rm(tempRoot, { recursive: true, force: true });
});

describe('compilação — paginação ABNT', () => {
  it.skipIf(!hasTools || !hasPdftotext)(
    'conta desde a folha de rosto e imprime o número a partir da parte textual',
    async () => {
      const project = makeProject('dissertacao', {
        info: {
          title: 'Paginação ABNT',
          authors: ['Ana Silva'],
          institution: 'Universidade Federal',
          program: 'Computação',
          city: 'Recife',
          year: '2026',
          abstractPt: 'Resumo curto do documento.',
          keywordsPt: ['Teste'],
        },
      });

      const chapters: Chapter[] = [
        makeChapter('Introdução', {
          type: 'doc',
          content: [
            paragraph(
              text('Texto introdutório com citação '),
              { type: 'citation', attrs: { keys: ['vaswani2017'], mode: 'parenthetical', locator: null } },
              text('.'),
            ),
            figureNode('img-1', 'Dados coletados', 'fig-dados', 'Dados da pesquisa'),
          ],
        }),
        makeChapter('Metodologia', {
          type: 'doc',
          content: [paragraph(text('Método utilizado nesta pesquisa.'))],
        }),
        makeChapter('Resultados', {
          type: 'doc',
          content: [paragraph(text('Resultados obtidos com o método descrito. '.repeat(60)))],
        }),
        makeChapter(
          'Apêndice de teste',
          {
            type: 'doc',
            content: [
              headingNode(1, 'Apêndice de teste'),
              paragraph(text('Conteúdo do apêndice.')),
            ],
          },
          'appendix',
        ),
      ];

      const { pdfPath, workDir } = await compile(
        project,
        chapters,
        [makeImage('img-1', 'dados.png')],
        [makeBibEntry()],
        'paginacao-abnt',
      );
      const tex = await readFile(path.join(workDir, 'build.tex'), 'utf8');
      const pages = await readPdf(pdfPath);

      // O template abre as três partes do abnTeX2 e a folha de rosto não zera
      // o contador (só a capa não conta).
      expect(commandAt(tex, 'pretextual')).toBeGreaterThan(-1);
      expect(commandAt(tex, 'textual')).toBeGreaterThan(tex.indexOf('\\tableofcontents*'));
      expect(commandAt(tex, 'postextual')).toBeGreaterThan(commandAt(tex, 'textual'));
      expect(commandAt(tex, 'postextual')).toBeLessThan(tex.indexOf('\\chapter*{Referências}'));
      expect(tex).toMatch(/^\\begin\{titlingpage\*\}$/m);

      const folhaRosto = pageIndex(pages, 'Dissertação apresentada ao');
      const firstTextual = pageIndex(pages, '1 Introdução');
      expect(folhaRosto).toBe(1);
      expect(firstTextual).toBeGreaterThan(folhaRosto);

      // Folha de rosto = 1; capa não conta. A introdução vem depois de folha de
      // rosto, resumo, lista de figuras e sumário: é a página 5.
      const numberFor = (index: number): number => index - folhaRosto + 1;
      expect(numberFor(firstTextual)).toBe(5);

      // Capa e pré-textuais: nada impresso no cabeçalho nem no rodapé.
      for (let index = 0; index < firstTextual; index += 1) {
        expect(headerNumber(pages[index]!), `página ${index + 1} tem número no cabeçalho`).toBeNull();
        expect(footerWords(pages[index]!), `página ${index + 1} tem rodapé`).toEqual([]);
      }
      expect(pageText(pages[0]!)).toContain('Universidade Federal');
      expect(pageText(pages[0]!)).toContain('2026');

      // Abertura de capítulo: número no canto superior direito, sem nada abaixo.
      const intro = pages[firstTextual]!;
      expect(headerNumber(intro)).toBe(5);
      expect(footerWords(intro)).toEqual([]);
      // Estilo abntchapfirst: só o número no cabeçalho da primeira folha.
      expect(headerText(intro)).toBe('5');

      // Página de continuação e demais capítulos seguem a mesma contagem.
      const results = pageIndex(pages, '3 Resultados');
      expect(headerNumber(pages[results]!)).toBe(numberFor(results));
      expect(headerNumber(pages[results + 1]!)).toBe(numberFor(results + 1));

      // Lista de figuras e sumário apontam para a página impressa de verdade.
      const figurePage = pageIndex(pages, 'Figura 1 – Dados coletados Fonte:');
      expect(figurePage).toBe(firstTextual);
      expect(headerNumber(pages[figurePage]!)).toBe(numberFor(figurePage));
      expect(entryPageNumber(pages[pageIndex(pages, 'Lista de figuras')]!, 'Figura 1')).toBe(
        numberFor(figurePage),
      );
      expect(entryPageNumber(pages[pageIndex(pages, 'Sumário')]!, 'INTRODUÇÃO')).toBe(
        numberFor(firstTextual),
      );
      expect(entryPageNumber(pages[pageIndex(pages, 'Sumário')]!, 'APÊNDICE A')).toBe(
        numberFor(pageIndex(pages, 'APÊNDICE A – Apêndice de teste')),
      );

      // Elementos pós-textuais também recebem o número impresso.
      const references = pageIndex(pages, 'VASWANI');
      expect(headerNumber(pages[references]!)).toBe(numberFor(references));
      const appendix = pageIndex(pages, 'APÊNDICE A – Apêndice de teste');
      expect(appendix).toBeGreaterThan(references);
      expect(headerNumber(pages[appendix]!)).toBe(numberFor(appendix));

      // Conferência independente, uma página por vez: a primeira linha da
      // folha de abertura da introdução é o número impresso.
      const introPage = (await extractPage(pdfPath, firstTextual + 1)).trim().split('\n');
      expect(introPage[0]!.trim()).toBe('5');
      const lastPage = (await extractPage(pdfPath, appendix + 1)).trim().split('\n');
      expect(lastPage[0]!.trim()).toBe(String(numberFor(appendix)));
    },
    timeout,
  );

  it.skipIf(!hasTools || !hasPdftotext)(
    'leva o número para o rodapé à direita nas mesmas páginas',
    async () => {
      const project = makeProject('dissertacao', {
        info: {
          title: 'Paginação ABNT',
          authors: ['Ana Silva'],
          institution: 'Universidade Federal',
          program: 'Computação',
          city: 'Recife',
          year: '2026',
          abstractPt: 'Resumo curto do documento.',
          keywordsPt: ['Teste'],
        },
        footer: {
          pageNumber: { enabled: true, position: 'right' },
          documentTitle: { enabled: true, position: 'left' },
          sectionName: { enabled: true, position: 'center' },
        },
      });

      const chapters: Chapter[] = [
        makeChapter('Introdução', {
          type: 'doc',
          content: [paragraph(text('Texto introdutório com figura.')), figureNode('img-1', 'Dados coletados', 'fig-dados', '')],
        }),
        makeChapter('Metodologia', {
          type: 'doc',
          content: [paragraph(text('Método utilizado nesta pesquisa.'))],
        }),
        makeChapter('Resultados', {
          type: 'doc',
          content: [paragraph(text('Resultados obtidos com o método descrito. '.repeat(60)))],
        }),
      ];

      const { pdfPath, workDir } = await compile(
        project,
        chapters,
        [makeImage('img-1', 'dados.png')],
        [],
        'paginacao-rodape',
      );
      const tex = await readFile(path.join(workDir, 'build.tex'), 'utf8');
      const pages = await readPdf(pdfPath);

      // Com o número no rodapé, o cabeçalho fica vazio (nunca nos dois lugares).
      expect(tex).toMatch(/\\makeoddhead\{editmytexfooter\}\{\}\{\}\{\}/);
      expect(tex).toMatch(/\\makeevenhead\{editmytexfooter\}\{\}\{\}\{\}/);
      expect(tex).toContain('\\aliaspagestyle{chapter}{editmytexfooter}');

      const folhaRosto = pageIndex(pages, 'Dissertação apresentada ao');
      const firstTextual = pageIndex(pages, '1 Introdução');
      const numberFor = (index: number): number => index - folhaRosto + 1;
      expect(numberFor(firstTextual)).toBe(5);

      // Pré-textuais (capa, folha de rosto, resumo, listas e sumário): sem rodapé.
      for (let index = 0; index < firstTextual; index += 1) {
        expect(footerWords(pages[index]!), `página ${index + 1} tem rodapé`).toEqual([]);
        expect(headerNumber(pages[index]!)).toBeNull();
      }

      // Páginas textuais, inclusive a abertura de capítulo: título, capítulo e
      // número no rodapé, na última linha da página.
      const results = pageIndex(pages, '3 Resultados');
      expect(results).toBeGreaterThan(firstTextual);
      for (const index of [firstTextual, results, results + 1]) {
        const page = pages[index]!;
        expect(headerWords(page), `página ${index + 1} repetiu o número no cabeçalho`).toEqual([]);
        const footer = footerWords(page);
        expect(footer.length).toBeGreaterThan(0);
        expect(footer[footer.length - 1]!.text, `página ${index + 1}`).toBe(String(numberFor(index)));
        expect(footerText(page)).toContain('Paginação ABNT');
      }

      // O capítulo do rodapé acompanha a página aberta, inclusive na
      // continuação do capítulo.
      expect(footerText(pages[firstTextual]!)).toContain('1 Introdução');
      expect(footerText(pages[results]!)).toContain('3 Resultados');
      expect(footerText(pages[results + 1]!)).toContain('3 Resultados');

      // Extração por página: o número está na última linha e não na primeira.
      const introPage = (await extractPage(pdfPath, firstTextual + 1)).trim().split('\n');
      expect(introPage[0]!.trim()).toBe('1 Introdução');
      expect(introPage[introPage.length - 1]!.trim().split(/\s+/).pop()).toBe(
        String(numberFor(firstTextual)),
      );
    },
    timeout,
  );

  it.skipIf(!hasTools || !hasPdftotext)(
    'mantém o número no cabeçalho quando o rodapé traz só título e capítulo',
    async () => {
      const project = makeProject('dissertacao', {
        info: {
          title: 'Paginação ABNT',
          authors: ['Ana Silva'],
          institution: 'Universidade Federal',
          program: 'Computação',
          city: 'Recife',
          year: '2026',
          abstractPt: 'Resumo curto do documento.',
          keywordsPt: ['Teste'],
        },
        footer: {
          pageNumber: { enabled: false, position: 'right' },
          documentTitle: { enabled: true, position: 'left' },
          sectionName: { enabled: true, position: 'center' },
        },
      });

      const chapters: Chapter[] = [
        makeChapter('Introdução', {
          type: 'doc',
          content: [paragraph(text('Texto introdutório.')), figureNode('img-1', 'Dados coletados', 'fig-dados', '')],
        }),
        makeChapter('Metodologia', {
          type: 'doc',
          content: [paragraph(text('Método utilizado nesta pesquisa.'))],
        }),
      ];

      const { pdfPath } = await compile(
        project,
        chapters,
        [makeImage('img-1', 'dados.png')],
        [],
        'paginacao-cabecalho',
      );
      const pages = await readPdf(pdfPath);

      const folhaRosto = pageIndex(pages, 'Dissertação apresentada ao');
      const firstTextual = pageIndex(pages, '1 Introdução');
      const numberFor = (index: number): number => index - folhaRosto + 1;
      expect(numberFor(firstTextual)).toBe(5);

      for (let index = 0; index < firstTextual; index += 1) {
        expect(footerWords(pages[index]!)).toEqual([]);
        expect(headerNumber(pages[index]!)).toBeNull();
      }

      // Padrão ABNT preservado: o número continua no canto superior direito.
      const intro = pages[firstTextual]!;
      expect(headerNumber(intro)).toBe(5);
      const footer = footerWords(intro);
      expect(footer.length).toBeGreaterThan(0);
      expect(footer[footer.length - 1]!.text).not.toMatch(/^\d+$/);
      expect(footerText(intro)).toContain('Paginação ABNT');
      expect(footerText(intro)).toContain('1 Introdução');
    },
    timeout,
  );

  it.skipIf(!hasTools || !hasPdftotext)(
    'numera o artigo genérico a partir da primeira página do texto',
    async () => {
      const chapters: Chapter[] = [
        makeChapter('Introdução', { type: 'doc', content: [paragraph(text('Texto do artigo.'))] }),
      ];

      // Sem rodapé: o número fica no rodapé central, como no padrão da classe.
      const semRodape = makeProject('artigo', {
        info: {
          title: 'Artigo de verificação',
          authors: ['Ana Silva'],
          abstractPt: 'Resumo do artigo.',
          keywordsPt: ['Teste'],
        },
      });
      const plain = await compile(semRodape, chapters, [], [], 'paginacao-artigo');
      const plainTex = await readFile(path.join(plain.workDir, 'build.tex'), 'utf8');
      expect(commandAt(plainTex, 'textual')).toBeGreaterThan(-1);
      // Artigo não tem a parte pós-textual do abnTeX2.
      expect(commandAt(plainTex, 'postextual')).toBe(-1);

      const plainPages = await readPdf(plain.pdfPath);
      // Primeira página: título e resumo, sem número.
      expect(headerWords(plainPages[0]!)).toEqual([]);
      expect(footerWords(plainPages[0]!)).toEqual([]);
      // Primeira página do texto: página 1, número no rodapé.
      const firstText = pageIndex(plainPages, 'Texto do artigo');
      expect(footerText(plainPages[firstText]!)).toBe('1');
      expect(headerWords(plainPages[firstText]!)).toEqual([]);

      // Com o número no rodapé à direita, ele sai do centro e o cabeçalho fica vazio.
      const comRodape = makeProject('artigo', {
        info: {
          title: 'Artigo de verificação',
          authors: ['Ana Silva'],
          abstractPt: 'Resumo do artigo.',
          keywordsPt: ['Teste'],
        },
        footer: {
          pageNumber: { enabled: true, position: 'right' },
          documentTitle: { enabled: true, position: 'left' },
          sectionName: { enabled: true, position: 'center' },
        },
      });
      const withFooter = await compile(comRodape, chapters, [], [], 'paginacao-artigo-rodape');
      const withFooterPages = await readPdf(withFooter.pdfPath);
      const firstTextWithFooter = pageIndex(withFooterPages, 'Texto do artigo');
      const footer = footerWords(withFooterPages[firstTextWithFooter]!);
      expect(footer[footer.length - 1]!.text).toBe('1');
      expect(footerText(withFooterPages[firstTextWithFooter]!)).toContain('Artigo de verificação');
      expect(headerWords(withFooterPages[firstTextWithFooter]!)).toEqual([]);
      expect(footerWords(withFooterPages[0]!)).toEqual([]);
    },
    timeout,
  );
});

describe('markdown do documento — parte pós-textual', () => {
  const cited: ChapterContent = {
    type: 'doc',
    content: [
      paragraph(
        text('Texto com citação.'),
        { type: 'citation', attrs: { keys: ['vaswani2017'], mode: 'parenthetical', locator: null } },
      ),
    ],
  };
  const plain: ChapterContent = {
    type: 'doc',
    content: [paragraph(text('Texto sem citação.'))],
  };

  it('abre o \\postextual uma vez, antes de referências, apêndices e anexos', () => {
    const document = buildDocumentMarkdown(
      [
        makeChapter('Introdução', cited),
        makeChapter('Apêndice de teste', plain, 'appendix'),
        makeChapter('Anexo de teste', plain, 'annex'),
      ],
      [],
      { bibliography: true },
    );

    expect(document.markdown.split('\\postextual')).toHaveLength(2);
    expect(document.markdown.indexOf('\\postextual')).toBeLessThan(
      document.markdown.indexOf('\\chapter*{Referências}'),
    );
    expect(document.markdown.indexOf('\\postextual')).toBeLessThan(
      document.markdown.indexOf('\\begin{apendicesenv}'),
    );
  });

  it('abre o \\postextual antes do apêndice quando as referências estão desligadas', () => {
    const document = buildDocumentMarkdown([makeChapter('Apêndice de teste', plain, 'appendix')], [], {
      bibliography: false,
    });

    expect(document.markdown).toContain('\\postextual');
    expect(document.markdown.indexOf('\\postextual')).toBeLessThan(
      document.markdown.indexOf('\\begin{apendicesenv}'),
    );
  });

  it('não abre a parte pós-textual quando não há elementos depois do texto', () => {
    const document = buildDocumentMarkdown([makeChapter('Introdução', plain)], [], {
      bibliography: true,
    });

    expect(document.markdown).not.toContain('\\postextual');
  });

  it('não usa o \\postextual no artigo genérico', () => {
    const document = buildDocumentMarkdown([makeChapter('Introdução', cited)], [], {
      bibliography: true,
      article: true,
    });

    expect(document.markdown).toContain('\\section*{Referências}');
    expect(document.markdown).not.toContain('\\postextual');
  });
});

// ---------------------------------------------------------------------------
// Dados de teste
// ---------------------------------------------------------------------------
type SettingsOverrides = Partial<Omit<Project['settings'], 'info' | 'elements'>> & {
  info?: Partial<AcademicInfo>;
  elements?: Partial<DocumentElements>;
};

async function compile(
  project: Project,
  chapters: Chapter[],
  images: (ImageAsset & { path: string })[],
  bib: BibEntry[],
  name: string,
): Promise<{ workDir: string; pdfPath: string }> {
  const workDir = path.join(tempRoot, name);
  const result = await compileProject({
    project,
    chapters,
    images,
    bib,
    workDir,
    config: makeConfig(),
  });

  if (!result.ok) throw new Error(result.message);
  return { workDir, pdfPath: result.pdfPath };
}

function makeProject(template: TemplateId, overrides: SettingsOverrides = {}): Project {
  const base = defaultSettings(template, 'Documento de teste');
  const settings = {
    ...base,
    ...overrides,
    info: { ...base.info, ...(overrides.info ?? {}) },
    elements: { ...base.elements, ...(overrides.elements ?? {}) },
    pretextual: { ...base.pretextual, ...(overrides.pretextual ?? {}) },
  };

  return {
    id: 'proj-1',
    title: settings.info.title,
    template: settings.template,
    role: 'owner',
    ownerName: 'Ana Silva',
    updatedAt: '2026-01-01T00:00:00.000Z',
    createdAt: '2026-01-01T00:00:00.000Z',
    settings,
  };
}

function makeChapter(title: string, content: ChapterContent, kind: ChapterKind = 'chapter'): Chapter {
  chapterCounter += 1;
  return {
    id: `ch-${chapterCounter}`,
    projectId: 'proj-1',
    title,
    kind,
    position: chapterCounter,
    included: true,
    wordGoal: null,
    notes: '',
    content,
    updatedAt: '2026-01-01T00:00:00.000Z',
  };
}

function makeImage(id: string, filename: string): ImageAsset & { path: string } {
  return {
    id,
    projectId: 'proj-1',
    filename,
    mimeType: 'image/png',
    defaultLabel: 'fig-imagem',
    defaultCaption: 'Imagem',
    size: tinyPng.length,
    createdAt: '2026-01-01T00:00:00.000Z',
    path: sourceImagePath,
  };
}

function makeBibEntry(): BibEntry {
  return {
    id: 'bib-1',
    projectId: 'proj-1',
    attachment: null,
    key: 'vaswani2017',
    type: 'article',
    fields: {
      author: 'Vaswani, Ashish',
      title: 'Attention is all you need',
      year: '2017',
      journal: 'Advances in Neural Information Processing Systems',
    },
    createdAt: '2026-01-01T00:00:00.000Z',
  };
}

function makeConfig(): CompilerConfig {
  return {
    pandocBin,
    pdfEngine: 'tectonic',
    tectonicBin,
    templatesDir,
    timeoutMs: timeout,
  };
}

function text(value: string): DocNode {
  return { type: 'text', text: value };
}

function paragraph(...content: DocNode[]): DocNode {
  return { type: 'paragraph', content };
}

function headingNode(level: number, title: string): DocNode {
  return { type: 'heading', attrs: { level }, content: [text(title)] };
}

function figureNode(imageId: string, caption: string, label: string, source: string): DocNode {
  return { type: 'figure', attrs: { imageId, caption, label, width: 60, source } };
}

// ---------------------------------------------------------------------------
// Leitura do PDF: uma palavra por caixa (xMin, yMin, xMax, yMax)
// ---------------------------------------------------------------------------

interface PdfWord {
  text: string;
  xMin: number;
  yMin: number;
  xMax: number;
  yMax: number;
}

interface PdfPage {
  words: PdfWord[];
}

const WORD_PATTERN =
  /<word xMin="([\d.-]+)" yMin="([\d.-]+)" xMax="([\d.-]+)" yMax="([\d.-]+)">([\s\S]*?)<\/word>/g;

async function readPdf(pdfPath: string): Promise<PdfPage[]> {
  const { stdout } = await execFileAsync('pdftotext', ['-bbox', pdfPath, '-'], {
    maxBuffer: 64 * 1024 * 1024,
    encoding: 'utf8',
  });

  return stdout
    .split('<page ')
    .slice(1)
    .map((chunk) => ({
      words: [...chunk.matchAll(WORD_PATTERN)].map((match) => ({
        xMin: Number(match[1]),
        yMin: Number(match[2]),
        xMax: Number(match[3]),
        yMax: Number(match[4]),
        text: decodeEntities(match[5] ?? ''),
      })),
    }));
}

function decodeEntities(value: string): string {
  return value
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&');
}

/** Texto de uma única página, com o leiaute preservado (linha de cima e de baixo). */
async function extractPage(pdfPath: string, pageNumber: number): Promise<string> {
  const { stdout } = await execFileAsync(
    'pdftotext',
    ['-layout', '-f', String(pageNumber), '-l', String(pageNumber), pdfPath, '-'],
    { maxBuffer: 16 * 1024 * 1024, encoding: 'utf8' },
  );
  return stdout;
}

function pageText(page: PdfPage): string {
  return page.words.map((word) => word.text).join(' ');
}

function headerWords(page: PdfPage): PdfWord[] {
  return page.words.filter((word) => word.yMax < HEADER_LIMIT).sort((a, b) => a.xMin - b.xMin);
}

function footerWords(page: PdfPage): PdfWord[] {
  return page.words.filter((word) => word.yMin > FOOTER_LIMIT).sort((a, b) => a.xMin - b.xMin);
}

function headerText(page: PdfPage): string {
  return headerWords(page)
    .map((word) => word.text)
    .join(' ');
}

function footerText(page: PdfPage): string {
  return footerWords(page)
    .map((word) => word.text)
    .join(' ');
}

/** Número impresso no cabeçalho (o primeiro valor puramente numérico). */
function headerNumber(page: PdfPage): number | null {
  for (const word of headerWords(page)) {
    if (/^\d+$/.test(word.text)) return Number(word.text);
  }
  return null;
}

/**
 * Página indicada por uma entrada do sumário ou da lista de figuras.
 * O marcador é comparado palavra por palavra ("Figura 1", "INTRODUÇÃO").
 */
function entryPageNumber(page: PdfPage, marker: string): number | null {
  const words = page.words.map((word) => word.text);
  const needle = marker.split(' ');
  const start = words.findIndex((_, index) =>
    needle.every((part, offset) => words[index + offset] === part),
  );
  if (start < 0) return null;

  for (const word of words.slice(start + needle.length)) {
    if (/^\d+$/.test(word)) return Number(word);
  }
  return null;
}

function pageIndex(pages: PdfPage[], needle: string): number {
  return pages.findIndex((page) => pageText(page).includes(needle));
}

/** Posição do comando LaTeX (linha própria), ignorando os comentários do template. */
function commandAt(tex: string, command: string): number {
  const match = new RegExp(`^\\\\${command}$`, 'm').exec(tex);
  return match ? match.index : -1;
}

// ---------------------------------------------------------------------------
// Ferramentas locais
// ---------------------------------------------------------------------------

function resolveBinary(envName: string, fallback: string): string {
  const configured = process.env[envName];
  const candidates = [configured, fallback, path.basename(fallback)];

  for (const candidate of candidates) {
    if (candidate && binaryAvailable(candidate)) return candidate;
  }

  return fallback;
}

function binaryAvailable(binary: string): boolean {
  if (path.isAbsolute(binary)) return existsSync(binary);
  return spawnSync(binary, ['--version']).error === undefined;
}
