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
  type BibEntryType,
  type Chapter,
  type ChapterContent,
  type CitationStyle,
  type DocumentElements,
  type DocumentSettings,
  type DocNode,
  type ImageAsset,
  type Project,
  type TemplateId,
} from '@acadoc/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { compileProject } from '../src/compiler/index.js';
import type { CompilerConfig } from '../src/compiler/types.js';

const execFileAsync = promisify(execFile);

const repoRoot = fileURLToPath(new URL('../../..', import.meta.url));
const pandocBin = resolveBinary('PANDOC_BIN', path.join(repoRoot, '.tools', 'bin', 'pandoc'));
const tectonicBin = resolveBinary('TECTONIC_BIN', path.join(repoRoot, '.tools', 'bin', 'tectonic'));
const templatesDir = path.join(repoRoot, 'templates');
const hasTools = binaryAvailable(pandocBin) && binaryAvailable(tectonicBin);
const hasPdftotext = spawnSync('pdftotext', ['-v']).error === undefined;
const genericTimeout = 300_000;

const tinyPng = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAABAAAAAQAQAAAAA3iMLMAAAAIGNIUk0AAHomAACAhAAA+gAAAIDoAAB1MAAA6mAAADqYAAAXcJy6UTwAAAACYktHRAAB3YoTpAAAAAd0SU1FB+oLDwIxNyncxdAAAAAldEVYdGRhdGU6Y3JlYXRlADIwMjYtMTEtMTVUMDI6NDk6NTUrMDA6MDAHX135AAAAJXRFWHRkYXRlOm1vZGlmeQAyMDI2LTExLTE1VDAyOjQ5OjU1KzAwOjAwdgLlRQAAACh0RVh0ZGF0ZTp0aW1lc3RhbXAAMjAyNi0xMS0xNVQwMjo0OTo1NSswMDowMCEXxJoAAAAVSURBVAjXY/j/n+H/f4YDzIQRWCUAn00RHdn6w4YAAAAASUVORK5CYII=',
  'base64',
);

let tempRoot = '';
let sourceImagePath = '';
let chapterCounter = 0;

beforeAll(async () => {
  tempRoot = await mkdtemp(path.join(hasDirectory('/tmp/opencode') ? '/tmp/opencode' : tmpdir(), 'acadoc-compiler-'));
  sourceImagePath = path.join(tempRoot, 'origem.png');
  await writeFile(sourceImagePath, tinyPng);
});

afterAll(async () => {
  if (!tempRoot) return;
  if (process.env.ACADOC_KEEP_TEST_BUILD) return;
  await rm(tempRoot, { recursive: true, force: true });
});

describe('compileProject', () => {
  it.skipIf(!hasTools)('compila um artigo com figura, equação, tabela e citação', async () => {
    const workDir = await makeWorkDir('artigo');
    const project = makeProject('artigo', {
      info: {
        title: 'Compilação automática de documentos acadêmicos',
        subtitle: 'Um estudo de caso',
        authors: ['Ana Silva', 'Bruno Souza'],
        advisor: 'Carlos Pereira',
        coAdvisor: 'Diana Lima',
        institution: 'Universidade Federal',
        faculty: 'Instituto de Computação',
        program: 'Programa de Pós-Graduação em Computação',
        city: 'São Paulo',
        year: '2026',
        abstractPt: 'Este artigo apresenta um teste de compilação.',
        keywordsPt: ['Pandoc', 'LaTeX'],
        abstractEn: 'This article presents a compilation test.',
        keywordsEn: ['Pandoc', 'LaTeX'],
      },
      elements: {
        cover: false,
        titlePage: false,
        abstract: true,
        toc: true,
        listOfFigures: true,
        listOfTables: true,
        bibliography: true,
      },
    });

    const chapter = makeChapter('Introdução', {
      type: 'doc',
      content: [
        { type: 'heading', attrs: { level: 1 }, content: [text('Introdução')] },
        {
          type: 'paragraph',
          content: [
            text('Texto com '),
            text('sublinhado', [{ type: 'underline' }]),
            text(', '),
            text('realce', [{ type: 'highlight' }]),
            text(' e uma citação '),
            {
              type: 'citation',
              attrs: { keys: ['vaswani2017'], mode: 'parenthetical', locator: 'p. 10' },
            },
            text('.'),
          ],
        },
        {
          type: 'paragraph',
          content: [
            text('Veja a '),
            { type: 'crossRef', attrs: { target: 'fig-arquitetura' } },
            text(', a '),
            { type: 'crossRef', attrs: { target: 'tab-resultados' } },
            text(' e a '),
            { type: 'crossRef', attrs: { target: 'eq-energia' } },
            text('. Alvo inexistente: '),
            { type: 'crossRef', attrs: { target: 'fig-inexistente' } },
            text('.'),
          ],
        },
        {
          type: 'figure',
          attrs: {
            imageId: 'img-1',
            caption: 'Arquitetura do sistema',
            label: 'fig-arquitetura',
            width: 60,
          },
        },
        { type: 'mathBlock', attrs: { latex: 'E = mc^2', label: 'eq-energia' } },
        {
          type: 'table',
          attrs: { caption: 'Resultados coletados', label: 'tab-resultados' },
          content: [
            {
              type: 'tableRow',
              content: [
                { type: 'tableHeader', content: [paragraph(text('Métrica'))] },
                { type: 'tableHeader', content: [paragraph(text('Valor'))] },
              ],
            },
            {
              type: 'tableRow',
              content: [
                { type: 'tableCell', content: [paragraph(text('Tempo'))] },
                { type: 'tableCell', content: [paragraph(text('10 s'))] },
              ],
            },
          ],
        },
      ],
    });

    const result = await compileProject({
      project,
      chapters: [chapter],
      images: [makeImage('img-1', 'arquitetura.png')],
      bib: [makeBibEntry()],
      workDir,
      config: makeConfig(),
    });

    if (!result.ok) throw new Error(result.message);
    expect(result.ok).toBe(true);

    const pdf = await readFile(result.pdfPath);
    expect(pdf.subarray(0, 5).toString('latin1')).toBe('%PDF-');

    const tex = await readFile(path.join(workDir, 'build.tex'), 'utf8');
    expect(tex).toContain('article,%brazilian');
    expect(tex).toContain('\\label{fig-arquitetura}');
    expect(tex).toContain('\\label{eq-energia}');
    expect(tex).toContain('\\label{tab-resultados}');
    expect(tex).toContain('\\ref{fig-arquitetura}');
    expect(tex).toContain('\\ref{eq-energia}');
    expect(tex).toContain('\\ref{tab-resultados}');
    expect(tex).toContain('\\listoffigures');
    expect(tex).toContain('\\listoftables');
    expect(tex).toContain('\\tableofcontents');
    expect(tex).toContain('\\section*{Resumo}');
    expect(tex).toContain('\\section*{Abstract}');
    expect(tex).toContain('\\begin{CSLReferences}');
    expect(tex).toContain('\\ul{sublinhado}');
    expect(tex).toContain('\\hl{realce}');
    expect(tex).toContain('images/arquitetura.png');

    const markdown = await readFile(path.join(workDir, 'chapters.md'), 'utf8');
    expect(markdown).toContain('![Arquitetura do sistema](images/arquitetura.png)');
    expect(markdown).toContain('{#fig-arquitetura width=60% source="Elaborado pelo autor."}');
    expect(markdown).toContain('\\begin{equation}\\label{eq-energia}');
    expect(markdown).toContain(': Resultados coletados {#tab-resultados}');
    expect(markdown).toContain('[@vaswani2017, p. 10]');

    const metadata = await readFile(path.join(workDir, 'metadata.yaml'), 'utf8');
    expect(metadata).toContain('title: "Compilação automática de documentos acadêmicos"');
    expect(metadata).toContain('article: true');
    expect(metadata).toContain('lof: true');
    expect(metadata).toContain('bibliography: true');

    const log = await readFile(path.join(workDir, 'build.log'), 'utf8');
    expect(log).toContain('--pdf-engine=');
    expect(log).toContain('--template');

    const extracted = await extractText(result.pdfPath);
    if (extracted) {
      expect(extracted).toContain('Compilação automática de documentos acadêmicos');
      expect(extracted).toContain('Figura 1');
      expect(extracted).toContain('Tabela 1');
      expect(extracted).toContain('Vaswani');
      expect(extracted).toContain('??');
    }
  }, genericTimeout);

  it.skipIf(!hasTools)('compila uma tese com capa, folha de rosto, sumário e listas', async () => {
    const workDir = await makeWorkDir('tese');
    const project = makeProject('tese', {
      info: {
        title: 'Documentos acadêmicos automáticos',
        subtitle: 'Tese de teste',
        authors: ['Ana Silva'],
        advisor: 'Carlos Pereira',
        coAdvisor: 'Diana Lima',
        institution: 'Universidade Federal',
        faculty: 'Instituto de Computação',
        program: 'Programa de Pós-Graduação em Computação',
        city: 'São Paulo',
        year: '2026',
        abstractPt: 'Esta tese apresenta um teste de compilação.',
        keywordsPt: ['Pandoc'],
        abstractEn: 'This thesis presents a compilation test.',
        keywordsEn: ['Pandoc'],
      },
      elements: {
        cover: true,
        titlePage: true,
        abstract: true,
        toc: true,
        listOfFigures: true,
        listOfTables: true,
        bibliography: true,
      },
    });

    const chapter = makeChapter('Introdução', {
      type: 'doc',
      content: [
        paragraph(text('Texto introdutório com uma citação '), {
          type: 'citation',
          attrs: { keys: ['vaswani2017'], mode: 'narrative', locator: null },
        }),
        {
          type: 'figure',
          attrs: {
            imageId: 'img-1',
            caption: 'Arquitetura',
            label: 'fig-arquitetura',
            width: 50,
          },
        },
        {
          type: 'table',
          attrs: { caption: 'Etapas do processo', label: 'tab-processo' },
          content: [
            {
              type: 'tableRow',
              content: [
                { type: 'tableHeader', content: [paragraph(text('Etapa'))] },
              ],
            },
            {
              type: 'tableRow',
              content: [
                { type: 'tableCell', content: [paragraph(text('Coleta'))] },
              ],
            },
          ],
        },
        {
          type: 'paragraph',
          content: [
            text('A figura '),
            { type: 'crossRef', attrs: { target: 'fig-arquitetura' } },
            text(' ilustra o processo.'),
          ],
        },
      ],
    });

    const result = await compileProject({
      project,
      chapters: [chapter],
      images: [makeImage('img-1', 'arquitetura.png')],
      bib: [makeBibEntry()],
      workDir,
      config: makeConfig(),
    });

    if (!result.ok) throw new Error(result.message);
    expect(result.ok).toBe(true);

    const pdfHeader = (await readFile(result.pdfPath)).subarray(0, 5).toString('latin1');
    expect(pdfHeader).toBe('%PDF-');

    const tex = await readFile(path.join(workDir, 'build.tex'), 'utf8');
    expect((tex.match(/\\begin\{titlingpage\}/g) ?? []).length).toBeGreaterThanOrEqual(2);
    expect(tex).toContain('\\tableofcontents');
    expect(tex).toContain('\\listoffigures');
    expect(tex).toContain('\\listoftables');
    expect(tex).toContain('\\chapter*{Resumo}');
    expect(tex).toContain('\\chapter*{Abstract}');
    expect(tex).toContain('\\chapter{Introdução}');
    expect(tex).toContain('Tese apresentada ao Programa de Pós-Graduação em Computação');
    expect(tex).toContain('\\orientadorname');
    expect(tex).toContain('\\coorientadorname');
    expect(tex).toContain('\\label{fig-arquitetura}');
    expect(tex).toContain('\\ref{fig-arquitetura}');
    expect(tex).toContain('\\begin{CSLReferences}');

    const extracted = await extractText(result.pdfPath);
    if (extracted) {
      expect(extracted).toContain('Documentos acadêmicos automáticos');
      expect(extracted).toContain('Tese apresentada');
      expect(extracted).toContain('Orientador');
      expect(extracted).toContain('Referências');
    }
  }, genericTimeout);

  it.skipIf(!hasTools)('respeita os elementos desligados sem quebrar as citações', async () => {
    const workDir = await makeWorkDir('sem-elementos');
    const project = makeProject('tese', {
      info: {
        title: 'Documento mínimo',
        authors: ['Ana Silva'],
        year: '2026',
      },
      elements: {
        cover: false,
        titlePage: false,
        abstract: false,
        toc: false,
        listOfFigures: false,
        listOfTables: false,
        bibliography: false,
      },
    });

    const chapter = makeChapter('Introdução', {
      type: 'doc',
      content: [
        paragraph(text('Uma citação '), {
          type: 'citation',
          attrs: { keys: ['vaswani2017'], mode: 'parenthetical', locator: null },
        }),
      ],
    });

    const result = await compileProject({
      project,
      chapters: [chapter],
      images: [],
      bib: [makeBibEntry()],
      workDir,
      config: makeConfig(),
    });

    if (!result.ok) throw new Error(result.message);
    expect(result.ok).toBe(true);

    const tex = await readFile(path.join(workDir, 'build.tex'), 'utf8');
    expect(tex).not.toContain('\\begin{titlingpage}');
    expect(tex).not.toContain('\\tableofcontents');
    expect(tex).not.toContain('\\listoffigures');
    expect(tex).not.toContain('\\listoftables');
    expect(tex).not.toContain('\\chapter*{Resumo}');
    expect(tex).not.toContain('\\chapter*{Abstract}');
    expect(tex).not.toContain('\\begin{CSLReferences}');
    expect(tex).toContain('Vaswani');
  }, genericTimeout);
  it.skipIf(!hasTools || !hasPdftotext)('gera as referências dos dez tipos nos três estilos', async () => {
    const fixtures = referenceFixtures();

    for (const style of ['abnt', 'apa', 'ieee'] as const) {
      const workDir = await makeWorkDir(`referencias-${style}`);
      const project = makeProject('artigo', {
        info: { title: 'Referências bibliográficas', authors: ['Ana Silva'], year: '2026' },
        citationStyle: style,
        elements: {
          cover: false,
          titlePage: false,
          abstract: false,
          toc: false,
          listOfFigures: false,
          listOfTables: false,
          bibliography: true,
        },
      });

      const citationNodes: DocNode[] = fixtures.flatMap((fixture) => [
        { type: 'citation', attrs: { keys: [fixture.key], mode: 'parenthetical', locator: null } },
        text(' '),
      ]);

      const result = await compileProject({
        project,
        chapters: [makeChapter('Referências', { type: 'doc', content: [paragraph(...citationNodes)] })],
        images: [],
        bib: fixtures.map((fixture) => makeReference(fixture.key, fixture.type, fixture.fields)),
        workDir,
        config: makeConfig(),
      });

      if (!result.ok) throw new Error(result.message);

      const extracted = await extractText(result.pdfPath);
      if (!extracted) throw new Error('pdftotext não está disponível');
      const documentText = normalizeSpace(extracted);

      for (const fixture of fixtures) {
        for (const fragment of fixture.expected[style] ?? []) {
          expect(
            documentText,
            `referência ${fixture.type} em ${style}: trecho "${fragment}"`,
          ).toContain(fragment);
        }
      }

      expect(documentText).not.toContain('mathesis');
      if (style === 'abnt') expect(documentText).not.toContain('In: 2017');
    }
  }, genericTimeout * 3);

  it.skipIf(!hasTools || !hasPdftotext)(
    'ABNT: evento em caixa alta com acentos, uma única vez, e título do livro em negrito',
    async () => {
      const workDir = await makeWorkDir('abnt-evento');
      const project = makeProject('artigo', {
        info: { title: 'Referências de evento', authors: ['Ana Silva'], year: '2026' },
        citationStyle: 'abnt',
        elements: {
          cover: false,
          titlePage: false,
          abstract: false,
          toc: false,
          listOfFigures: false,
          listOfTables: false,
          bibliography: true,
        },
      });

      const bib = [
        makeReference('sbrn', 'inproceedings', {
          author: 'Lima, Carla',
          title: 'Redes neurais aplicadas',
          booktitle: "Simp{\\'o}sio Brasileiro de Redes Neurais e {IA}",
          year: '2021',
          pages: '10--20',
        }),
        makeReference('capitulo', 'inbook', {
          author: 'Souza, Bruno',
          title: 'Um capítulo de livro',
          booktitle: 'Livro maior',
          publisher: 'Editora Beta',
          address: 'Rio de Janeiro',
          year: '2018',
          pages: '5--20',
        }),
        makeReference('coletanea', 'incollection', {
          author: 'Costa, Diego',
          title: 'Uma contribuição',
          booktitle: 'Coletânea',
          publisher: 'Editora Gama',
          address: 'Brasília',
          year: '2017',
        }),
      ];

      const citations = bib.flatMap((reference) => [
        { type: 'citation', attrs: { keys: [reference.key], mode: 'parenthetical', locator: null } } as DocNode,
        text(' '),
      ]);

      const result = await compileProject({
        project,
        chapters: [makeChapter('Referências', { type: 'doc', content: [paragraph(...citations)] })],
        images: [],
        bib,
        workDir,
        config: makeConfig(),
      });

      if (!result.ok) throw new Error(result.message);

      const extracted = await extractText(result.pdfPath);
      if (!extracted) throw new Error('pdftotext não está disponível');
      const documentText = normalizeSpace(extracted);

      // NBR 6023: "In: NOME DO EVENTO, ano. Anais [...]. p. x-y", com o nome em
      // caixa alta e uma única vez.
      expect(documentText).toContain('In: SIMPÓSIO BRASILEIRO DE REDES NEURAIS E IA, 2021');
      expect(documentText).toContain('Anais [...]');
      expect(documentText).toContain('p. 10–20');
      expect(
        countOccurrences(documentText.toLowerCase(), 'simpósio brasileiro de redes neurais e ia'),
      ).toBe(1);

      // O título do livro aparece em negrito no LaTeX gerado; o do capítulo, não.
      const tex = await readFile(path.join(workDir, 'build.tex'), 'utf8');
      expect(tex).toContain('\\textbf{Livro maior}');
      expect(tex).toContain('\\textbf{Coletânea}');
      expect(tex).not.toContain('\\textbf{Um capítulo de livro}');
    },
    genericTimeout,
  );

  it.skipIf(!hasTools || !hasPdftotext)('não inclui elementos pré-textuais no sumário', async () => {
    const workDir = await makeWorkDir('sumario');
    const project = makeProject('tese', {
      info: {
        title: 'Documento com sumário',
        authors: ['Ana Silva'],
        year: '2026',
        abstractPt: 'Resumo do documento.',
        abstractEn: 'Document abstract.',
      },
      elements: {
        cover: false,
        titlePage: false,
        abstract: true,
        toc: true,
        listOfFigures: true,
        listOfTables: true,
        bibliography: false,
      },
    });

    const chapter = makeChapter('Introdução', {
      type: 'doc',
      content: [
        paragraph(text('Conteúdo com figura e tabela.')),
        {
          type: 'figure',
          attrs: { imageId: 'img-1', caption: 'Figura do sumário', label: 'fig-sumario', width: 50 },
        },
        {
          type: 'table',
          attrs: { caption: 'Tabela do sumário', label: 'tab-sumario' },
          content: [
            { type: 'tableRow', content: [{ type: 'tableHeader', content: [paragraph(text('A'))] }] },
            { type: 'tableRow', content: [{ type: 'tableCell', content: [paragraph(text('1'))] }] },
          ],
        },
      ],
    });

    const result = await compileProject({
      project,
      chapters: [chapter],
      images: [makeImage('img-1', 'sumario.png')],
      bib: [],
      workDir,
      config: makeConfig(),
    });

    if (!result.ok) throw new Error(result.message);

    const extracted = await extractText(result.pdfPath);
    if (!extracted) throw new Error('pdftotext não está disponível');

    const pages = pdfPages(extracted);
    const summary = pages.find((page) => page.startsWith('Sumário'));
    expect(summary, 'a página do sumário não foi encontrada').toBeTruthy();
    expect(countOccurrences(summary!, 'Sumário')).toBe(1);
    expect(summary!).not.toContain('Lista de figuras');
    expect(summary!).not.toContain('Lista de tabelas');
    expect(summary!).not.toContain('Resumo');
    expect(summary!).not.toContain('Abstract');
    expect(summary!).toContain('INTRODUÇÃO');
  }, genericTimeout);

  it.skipIf(!hasTools)('omite as listas de figuras e tabelas sem itens', async () => {
    const workDir = await makeWorkDir('listas-vazias');
    const project = makeProject('tese', {
      info: { title: 'Documento com listas', authors: ['Ana Silva'], year: '2026' },
      elements: {
        cover: false,
        titlePage: false,
        abstract: false,
        toc: false,
        listOfFigures: true,
        listOfTables: true,
        bibliography: false,
      },
    });

    const result = await compileProject({
      project,
      chapters: [
        makeChapter('Introdução', {
          type: 'doc',
          content: [
            {
              type: 'figure',
              attrs: { imageId: 'img-1', caption: 'Única figura', label: 'fig-unica', width: 50 },
            },
          ],
        }),
      ],
      images: [makeImage('img-1', 'unica.png')],
      bib: [],
      workDir,
      config: makeConfig(),
    });

    if (!result.ok) throw new Error(result.message);

    const tex = await readFile(path.join(workDir, 'build.tex'), 'utf8');
    expect(tex).toContain('\\listoffigures*');
    expect(tex).not.toContain('\\listoftables*');

    const metadata = await readFile(path.join(workDir, 'metadata.yaml'), 'utf8');
    expect(metadata).toContain('lof: true');
    expect(metadata).toContain('lot: false');

    const extracted = await extractText(result.pdfPath);
    if (extracted) {
      const documentText = normalizeSpace(extracted);
      expect(documentText).toContain('Lista de figuras');
      expect(documentText).not.toContain('Lista de tabelas');
      expect(documentText).not.toContain('Lista de ilustrações');
    }

    const emptyWorkDir = await makeWorkDir('listas-sem-conteudo');
    const emptyProject = makeProject('tese', {
      info: { title: 'Documento sem figuras', authors: ['Ana Silva'], year: '2026' },
      elements: {
        cover: false,
        titlePage: false,
        abstract: false,
        toc: false,
        listOfFigures: true,
        listOfTables: true,
        bibliography: false,
      },
    });

    const emptyResult = await compileProject({
      project: emptyProject,
      chapters: [makeChapter('Introdução', { type: 'doc', content: [paragraph(text('Somente texto.'))] })],
      images: [],
      bib: [],
      workDir: emptyWorkDir,
      config: makeConfig(),
    });

    if (!emptyResult.ok) throw new Error(emptyResult.message);

    const emptyTex = await readFile(path.join(emptyWorkDir, 'build.tex'), 'utf8');
    expect(emptyTex).not.toContain('\\listoffigures*');
    expect(emptyTex).not.toContain('\\listoftables*');

    const emptyExtracted = await extractText(emptyResult.pdfPath);
    if (emptyExtracted) {
      const emptyText = normalizeSpace(emptyExtracted);
      expect(emptyText).not.toContain('Lista de figuras');
      expect(emptyText).not.toContain('Lista de tabelas');
    }
  }, genericTimeout);

  it.skipIf(!hasTools)('numera figuras, tabelas e equações de forma contínua', async () => {
    const workDir = await makeWorkDir('numeracao');
    const project = makeProject('tese', {
      info: { title: 'Documento numerado', authors: ['Ana Silva'], year: '2026' },
      elements: {
        cover: false,
        titlePage: false,
        abstract: false,
        toc: false,
        listOfFigures: false,
        listOfTables: false,
        bibliography: false,
      },
    });

    const result = await compileProject({
      project,
      chapters: [
        numberedChapter('Primeiro capítulo', 'um', 'img-1'),
        numberedChapter('Segundo capítulo', 'dois', 'img-2'),
      ],
      images: [
        makeImage('img-1', 'primeira.png'),
        makeImage('img-2', 'segunda.png'),
      ],
      bib: [],
      workDir,
      config: makeConfig(),
    });

    if (!result.ok) throw new Error(result.message);

    const tex = await readFile(path.join(workDir, 'build.tex'), 'utf8');
    expect(tex).toContain('\\counterwithout{figure}{chapter}');
    expect(tex).toContain('\\counterwithout{table}{chapter}');
    expect(tex).toContain('\\counterwithout{equation}{chapter}');

    const extracted = await extractText(result.pdfPath);
    if (extracted) {
      const documentText = normalizeSpace(extracted);

      expect(documentText).toContain('Figura 1');
      expect(documentText).toContain('Figura 2');
      expect(documentText).toContain('Tabela 1');
      expect(documentText).toContain('Tabela 2');
      expect(documentText).toContain('Equação (1)');
      expect(documentText).toContain('Equação (2)');
      expect(documentText).not.toMatch(/Figura\s+1\.1/);
      expect(documentText).not.toMatch(/Figura\s+2\.1/);
      expect(documentText).not.toMatch(/Tabela\s+1\.1/);
      expect(documentText).not.toMatch(/Tabela\s+2\.1/);
      expect(documentText).not.toMatch(/\(1\.1\)/);
      expect(documentText).not.toMatch(/\(2\.1\)/);
    }
  }, genericTimeout);

  it.skipIf(!hasTools)('informa quando o motor de PDF não foi encontrado', async () => {
    const workDir = await makeWorkDir('sem-motor');
    const project = makeProject('artigo', {
      info: { title: 'Documento simples', authors: ['Ana Silva'], year: '2026' },
      elements: { abstract: false, toc: false, listOfFigures: false, listOfTables: false, bibliography: false },
    });

    const result = await compileProject({
      project,
      chapters: [makeChapter('Introdução', { type: 'doc', content: [paragraph(text('Texto.'))] })],
      images: [],
      bib: [],
      workDir,
      config: { ...makeConfig(), tectonicBin: path.join(tempRoot, 'motor-inexistente', 'tectonic') },
    });

    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('A compilação deveria ter falhado.');

    expect(result.message).toContain('motor de PDF');
  }, genericTimeout);

  it.skipIf(!hasTools)('traduz erros de LaTeX em mensagens amigáveis', async () => {
    const workDir = await makeWorkDir('erro-equacao');
    const project = makeProject('artigo', {
      info: { title: 'Documento com erro', authors: ['Ana Silva'], year: '2026' },
      elements: { abstract: false, toc: false, listOfFigures: false, listOfTables: false },
    });

    const chapter = makeChapter('Introdução', {
      type: 'doc',
      content: [
        paragraph(text('Antes da equação.')),
        { type: 'mathBlock', attrs: { latex: '\\comandoinvalido{x}', label: 'eq-invalida' } },
      ],
    });

    const result = await compileProject({
      project,
      chapters: [chapter],
      images: [],
      bib: [],
      workDir,
      config: makeConfig(),
    });

    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('A compilação deveria ter falhado.');

    expect(result.message).toContain('equação');
    expect(result.message).toContain('Introdução');
    expect(result.logPath).toBeTruthy();

    const log = await readFile(result.logPath!, 'utf8');
    expect(log).toContain('Undefined control sequence');
  }, genericTimeout);
});

// ---------------------------------------------------------------------------
// Dados de teste
// ---------------------------------------------------------------------------

type SettingsOverrides = Partial<Omit<DocumentSettings, 'info' | 'elements'>> & {
  info?: Partial<AcademicInfo>;
  elements?: Partial<DocumentElements>;
};

interface ReferenceFixture {
  key: string;
  type: BibEntryType;
  fields: Record<string, string>;
  expected: Partial<Record<CitationStyle, string[]>>;
}

/** Uma referência de cada tipo aceito, com os trechos que devem aparecer no PDF. */
function referenceFixtures(): ReferenceFixture[] {
  return [
    {
      key: 'artigo',
      type: 'article',
      fields: {
        author: 'Silva, Ana',
        title: 'Um artigo',
        journal: 'Revista Brasileira',
        year: '2020',
        volume: '10',
        number: '2',
        pages: '1--10',
      },
      expected: {
        abnt: ['SILVA, Ana', 'Um artigo', 'Revista Brasileira', 'v. 10', 'n. 2', '1–10', '2020'],
        apa: ['Silva, A.', 'Um artigo', 'Revista Brasileira, 10(2), 1–10', '2020'],
        ieee: ['A. Silva', 'Um artigo', 'Revista Brasileira', 'v. 10', 'n. 2', '2020'],
      },
    },
    {
      key: 'livro',
      type: 'book',
      fields: {
        author: 'Souza, Bruno',
        title: 'Um livro',
        publisher: 'Editora Alfa',
        address: 'São Paulo',
        year: '2019',
      },
      expected: {
        abnt: ['SOUZA, Bruno', 'Um livro', 'São Paulo: Editora Alfa', '2019'],
        apa: ['Souza, B.', 'Um livro', 'Editora Alfa', '2019'],
        ieee: ['B. Souza', 'Um livro', 'São Paulo: Editora Alfa', '2019'],
      },
    },
    {
      key: 'capitulo',
      type: 'inbook',
      fields: {
        author: 'Lima, Carla',
        title: 'Um capítulo de livro',
        booktitle: 'Livro maior',
        publisher: 'Editora Beta',
        address: 'Rio de Janeiro',
        year: '2018',
        pages: '5--20',
      },
      expected: {
        abnt: ['LIMA, Carla', 'Um capítulo de livro', 'In: Livro maior', 'Rio de Janeiro', '2018', '5–20'],
        apa: ['Lima, C.', 'Um capítulo de livro', 'Em Livro maior', '5–20', 'Editora Beta', '2018'],
        ieee: ['C. Lima', 'Um capítulo de livro', 'em Livro maior', '2018'],
      },
    },
    {
      key: 'contribuicao',
      type: 'incollection',
      fields: {
        author: 'Costa, Diego',
        title: 'Uma contribuição',
        booktitle: 'Coletânea',
        publisher: 'Editora Gama',
        address: 'Brasília',
        year: '2017',
      },
      expected: {
        abnt: ['COSTA, Diego', 'Uma contribuição', 'In: Coletânea', 'Brasília', '2017'],
        apa: ['Costa, D.', 'Uma contribuição', 'Em Coletânea', 'Editora Gama', '2017'],
        ieee: ['D. Costa', 'Uma contribuição', 'em Coletânea', '2017'],
      },
    },
    {
      key: 'congresso',
      type: 'inproceedings',
      fields: {
        author: 'Vaswani, Ashish and Shazeer, Noam and Parmar, Niki',
        title: 'Attention is all you need',
        booktitle: 'Advances in Neural Information Processing Systems',
        year: '2017',
        pages: '5998--6008',
      },
      expected: {
        abnt: [
          'VASWANI, Ashish; SHAZEER, Noam; PARMAR, Niki',
          'Attention is all you need',
          'In: ADVANCES IN NEURAL',
          'INFORMATION PROCESSING SYSTEMS, 2017',
          'Anais [...]',
          'p. 5998–6008',
        ],
        apa: [
          'Vaswani, A., Shazeer, N., & Parmar, N.',
          'Attention is all you need',
          'Advances in Neural',
          'Processing Systems',
          '2017',
        ],
        ieee: [
          'A. Vaswani, N. Shazeer, e N. Parmar',
          'Attention is all you need',
          'em Advances in Neural',
          '2017',
        ],
      },
    },
    {
      key: 'mestrado',
      type: 'mastersthesis',
      fields: {
        author: 'Alves, Elisa',
        title: 'Dissertação de teste',
        school: 'Universidade Federal',
        address: 'Campinas',
        year: '2016',
      },
      expected: {
        abnt: ['ALVES, Elisa', 'Dissertação de teste', 'Campinas: Universidade Federal', '2016'],
        apa: ['Alves, E.', 'Dissertação de teste', 'Universidade Federal', '2016'],
        ieee: ['E. Alves', 'Dissertação de teste', 'Universidade Federal', '2016'],
      },
    },
    {
      key: 'doutorado',
      type: 'phdthesis',
      fields: {
        author: 'Rocha, Fábio',
        title: 'Tese de teste',
        school: 'Universidade Estadual',
        address: 'Salvador',
        year: '2015',
      },
      expected: {
        abnt: ['ROCHA, Fábio', 'Tese de teste', 'Salvador: Universidade Estadual', '2015'],
        apa: ['Rocha, F.', 'Tese de teste', 'Universidade Estadual', '2015'],
        ieee: ['F. Rocha', 'Tese de teste', 'Universidade Estadual', '2015'],
      },
    },
    {
      key: 'relatorio',
      type: 'techreport',
      fields: {
        author: 'Melo, Gisele',
        title: 'Relatório técnico de teste',
        institution: 'Instituto Nacional',
        address: 'Recife',
        year: '2014',
      },
      expected: {
        abnt: ['MELO, Gisele', 'Relatório técnico de teste', 'Recife: Instituto Nacional', '2014'],
        apa: ['Melo, G.', 'Relatório técnico de teste', 'Instituto Nacional', '2014'],
        ieee: ['G. Melo', 'Relatório técnico de teste', 'Instituto Nacional', '2014'],
      },
    },
    {
      key: 'pagina',
      type: 'online',
      fields: {
        author: 'Prado, Hugo',
        title: 'Página de teste',
        url: 'https://exemplo.com/pagina',
        urldate: '2024-01-10',
        year: '2020',
      },
      expected: {
        abnt: ['PRADO, Hugo', 'Página de teste', 'Disponível em:', 'https://exemplo.com/pagina', 'Acesso em:'],
        apa: ['Prado, H.', 'Página de teste', 'https://exemplo.com/pagina', '2020'],
        ieee: ['H. Prado', 'Página de teste', 'https://exemplo.com/pagina'],
      },
    },
    {
      key: 'material',
      type: 'misc',
      fields: {
        author: 'Reis, Igor',
        title: 'Material avulso',
        year: '2013',
      },
      expected: {
        abnt: ['REIS, Igor', 'Material avulso', '2013'],
        apa: ['Reis, I.', 'Material avulso', '2013'],
        ieee: ['I. Reis', 'Material avulso', '2013'],
      },
    },
  ];
}

/** Um capítulo com figura, tabela, equação e referências cruzadas. */
function numberedChapter(title: string, suffix: string, imageId: string): Chapter {
  return makeChapter(title, {
    type: 'doc',
    content: [
      paragraph(
        text('A equação '),
        { type: 'crossRef', attrs: { target: `eq-${suffix}` } },
        text(' aparece na '),
        { type: 'crossRef', attrs: { target: `fig-${suffix}` } },
        text('.'),
      ),
      {
        type: 'figure',
        attrs: { imageId, caption: `Figura do ${title}`, label: `fig-${suffix}`, width: 50 },
      },
      { type: 'mathBlock', attrs: { latex: 'x^2 + y^2 = z^2', label: `eq-${suffix}` } },
      {
        type: 'table',
        attrs: { caption: `Tabela do ${title}`, label: `tab-${suffix}` },
        content: [
          { type: 'tableRow', content: [{ type: 'tableHeader', content: [paragraph(text('A'))] }] },
          { type: 'tableRow', content: [{ type: 'tableCell', content: [paragraph(text('1'))] }] },
        ],
      },
    ],
  });
}

function makeReference(
  key: string,
  type: BibEntryType,
  fields: Record<string, string>,
): BibEntry {
  return {
    id: `bib-${key}`,
    projectId: 'proj-1',
    attachment: null,
    key,
    type,
    fields,
    createdAt: '2026-01-01T00:00:00.000Z',
  };
}

function normalizeSpace(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

function pdfPages(text: string): string[] {
  return text.split('\f').map((page) => page.trim()).filter(Boolean);
}

function countOccurrences(text: string, needle: string): number {
  return text.split(needle).length - 1;
}

function makeProject(template: TemplateId, overrides: SettingsOverrides = {}): Project {
  const base = defaultSettings(template, 'Documento de teste');
  const settings: DocumentSettings = {
    ...base,
    ...overrides,
    info: { ...base.info, ...(overrides.info ?? {}) },
    elements: { ...base.elements, ...(overrides.elements ?? {}) },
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

function makeChapter(title: string, content: ChapterContent): Chapter {
  chapterCounter += 1;
  return {
    id: `ch-${chapterCounter}`,
    projectId: 'proj-1',
    title,
    kind: 'chapter',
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
      author: 'Vaswani, Ashish and Shazeer, Noam and Parmar, Niki',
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
    timeoutMs: genericTimeout,
  };
}

function text(value: string, marks?: DocNode['marks']): DocNode {
  return marks ? { type: 'text', text: value, marks } : { type: 'text', text: value };
}

function paragraph(...content: DocNode[]): DocNode {
  return { type: 'paragraph', content };
}

async function makeWorkDir(name: string): Promise<string> {
  const dir = path.join(tempRoot, name);
  await rm(dir, { recursive: true, force: true });
  return dir;
}

async function extractText(pdfPath: string): Promise<string | null> {
  if (!hasPdftotext) return null;

  try {
    const { stdout } = await execFileAsync('pdftotext', [pdfPath, '-'], {
      maxBuffer: 32 * 1024 * 1024,
      encoding: 'utf8',
    });
    return stdout;
  } catch {
    return null;
  }
}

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

function hasDirectory(directory: string): boolean {
  try {
    return existsSync(directory);
  } catch {
    return false;
  }
}
