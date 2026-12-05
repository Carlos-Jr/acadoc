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
  type Acronym,
  type ArticleLayout,
  type BibEntry,
  type Chapter,
  type ChapterContent,
  type ChapterKind,
  type DocumentElements,
  type DocumentLanguage,
  type DocumentSettings,
  type DocNode,
  type ImageAsset,
  type PretextualElements,
  type Project,
  type TemplateId,
} from '@editmytex/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { compileProject } from '../src/compiler/index.js';
import { exportDocx, exportZip } from '../src/compiler/export.js';
import type { CompilerConfig } from '../src/compiler/types.js';

const execFileAsync = promisify(execFile);

const repoRoot = fileURLToPath(new URL('../../..', import.meta.url));
const pandocBin = resolveBinary('PANDOC_BIN', path.join(repoRoot, '.tools', 'bin', 'pandoc'));
const tectonicBin = resolveBinary('TECTONIC_BIN', path.join(repoRoot, '.tools', 'bin', 'tectonic'));
const templatesDir = path.join(repoRoot, 'templates');
const hasTools = binaryAvailable(pandocBin) && binaryAvailable(tectonicBin);
const hasPdftotext = spawnSync('pdftotext', ['-v']).error === undefined;
const hasUnzip = spawnSync('unzip', ['-v']).error === undefined;
const hasMutool = spawnSync('mutool', ['-v']).error === undefined;
const genericTimeout = 300_000;

const tinyPng = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAABAAAAAQAQAAAAA3iMLMAAAAIGNIUk0AAHomAACAhAAA+gAAAIDoAAB1MAAA6mAAADqYAAAXcJy6UTwAAAACYktHRAAB3YoTpAAAAAd0SU1FB+oLDwIxNyncxdAAAAAldEVYdGRhdGU6Y3JlYXRlADIwMjYtMTEtMTVUMDI6NDk6NTUrMDA6MDAHX135AAAAJXRFWHRkYXRlOm1vZGlmeQAyMDI2LTExLTE1VDAyOjQ5OjU1KzAwOjAwdgLlRQAAACh0RVh0ZGF0ZTp0aW1lc3RhbXAAMjAyNi0xMS0xNVQwMjo0OTo1NSswMDowMCEXxJoAAAAVSURBVAjXY/j/n+H/f4YDzIQRWCUAn00RHdn6w4YAAAAASUVORK5CYII=',
  'base64',
);

let tempRoot = '';
let sourceImagePath = '';
let chapterCounter = 0;

beforeAll(async () => {
  tempRoot = await mkdtemp(path.join(tmpdir(), 'editmytex-features-'));
  sourceImagePath = path.join(tempRoot, 'origem.png');
  await writeFile(sourceImagePath, tinyPng);
});

afterAll(async () => {
  if (!tempRoot) return;
  if (process.env.EDITMYTEX_KEEP_TEST_BUILD) return;
  await rm(tempRoot, { recursive: true, force: true });
});

describe('compilação — capítulos, pré-textuais, notas, siglas e fontes', () => {
  it.skipIf(!hasTools || !hasPdftotext)('monta a dissertação completa na ordem da ABNT', async () => {
    const project = makeProject('dissertacao', {
      info: {
        title: 'Dissertação de teste',
        authors: ['Ana Silva'],
        advisor: 'Carlos Pereira',
        coAdvisor: 'Diana Lima',
        institution: 'Universidade Federal',
        faculty: 'Instituto de Computação',
        program: 'Computação',
        city: 'São Paulo',
        year: '2026',
        abstractPt: 'Resumo do documento em português.',
        keywordsPt: ['Teste', 'Documento'],
        abstractEn: 'English abstract of the document.',
        keywordsEn: ['Test'],
      },
      pretextual: {
        dedication: 'À minha família, pelo apoio.',
        acknowledgments: 'Agradeço aos orientadores pela leitura cuidadosa.',
        epigraph: 'A simplicidade é o último grau de sofisticação.',
        epigraphAuthor: 'Leonardo da Vinci',
      },
    });

    const acronyms: Acronym[] = [
      acronym('API', 'Application Programming Interface'),
      acronym('LLM', 'Large Language Model'),
    ];

    const chapters: Chapter[] = [
      makeChapter('Introdução', {
        type: 'doc',
        content: [
          paragraph(
            text('Modelos de '),
            acronymNode('LLM'),
            text(' são usados. O segundo modelo '),
            acronymNode('LLM'),
            text(' também. A '),
            acronymNode('API'),
            text(' integra o sistema. Padrão '),
            acronymNode('XML'),
            text(' ausente'),
            footnoteNode('Nota de rodapé do teste.'),
            text('. '),
            text('Trecho pendente', [{ type: 'pending' }]),
            text('.'),
          ),
          hintNode('SEGREDO DA ESTRUTURA GUIADA'),
          paragraph(
            text('Ver a '),
            crossRef('sec-segunda', 'number-title'),
            text(', o '),
            crossRef('sec-apendice'),
            text(' e o '),
            crossRef('sec-anexo'),
            text('.'),
          ),
          {
            type: 'citation',
            attrs: { keys: ['vaswani2017'], mode: 'parenthetical', locator: null },
          },
          figureNode('img-1', 'Dados coletados', 'fig-dados', 'Dados da pesquisa'),
          tableNode('Resultados', 'tab-resultados', '', 'Coleta'),
        ],
      }),
      makeChapter('Metodologia', {
        type: 'doc',
        content: [paragraph(text('Método utilizado.'))],
      }),
      makeChapter('Resultados', {
        type: 'doc',
        content: [
          paragraph(text('Análise dos resultados.')),
          headingNode(2, 'Primeira análise'),
          headingNode(2, 'Metodologia e Ação', 'sec-segunda'),
          paragraph(text('Detalhes da segunda seção.')),
        ],
      }),
      makeChapter(
        'Apêndice de teste',
        {
          type: 'doc',
          content: [
            headingNode(1, 'Apêndice de teste', 'sec-apendice'),
            paragraph(text('Conteúdo do apêndice.')),
          ],
        },
        'appendix',
      ),
      makeChapter(
        'Anexo de teste',
        {
          type: 'doc',
          content: [
            headingNode(1, 'Anexo de teste', 'sec-anexo'),
            paragraph(text('Conteúdo do anexo.')),
          ],
        },
        'annex',
      ),
    ];

    const { pdfPath } = await compile(project, chapters, [makeImage('img-1', 'dados.png')], [makeBibEntry()], 'dissertacao-completa', acronyms);
    const pdfText = await extractText(pdfPath);
    const pages = pdfPages(pdfText);
    const flat = normalizeSpace(pdfText);

    // Folha de rosto: natureza do trabalho e orientação.
    // (O hífen de "Pós-Graduação" pode ser consumido pela quebra de linha do PDF.)
    expect(flat).toContain('Dissertação apresentada ao Programa de Pós');
    expect(flat).toContain(
      'Graduação em Computação da Universidade Federal como requisito parcial para a obtenção do título de Mestre em Computação.',
    );
    expect(flat).toContain('Orientador: Carlos Pereira');
    expect(flat).toContain('Coorientador: Diana Lima');

    // Pré-textuais na ordem da ABNT e fora do sumário.
    const dedicationPage = pageIndex(pages, 'Dedicatória');
    const acknowledgmentsPage = pageIndex(pages, 'Agradecimentos');
    const epigraphPage = pageIndex(pages, 'A simplicidade é o último grau de sofisticação');
    const abstractPage = pageIndex(pages, 'Resumo');
    const abstractEnPage = pageIndex(pages, 'English abstract');
    expect(dedicationPage).toBeGreaterThan(-1);
    expect(acknowledgmentsPage).toBeGreaterThan(dedicationPage);
    expect(epigraphPage).toBeGreaterThan(acknowledgmentsPage);
    expect(abstractPage).toBeGreaterThan(epigraphPage);
    expect(abstractEnPage).toBeGreaterThan(abstractPage);

    const summary = summaryPage(pages, 'Sumário');
    expect(summary).toBeTruthy();
    for (const hidden of ['Dedicatória', 'Agradecimentos', 'Epígrafe', 'Resumo', 'Abstract', 'Lista de figuras', 'Lista de tabelas', 'Lista de abreviaturas']) {
      expect(summary!, `"${hidden}" não deve aparecer no sumário`).not.toContain(hidden);
    }
    expect(summary!).toContain('INTRODUÇÃO');
    expect(summary!).toContain('Referências');
    expect(summary!).toContain('APÊNDICE A');
    expect(summary!).toContain('ANEXO A');

    // Siglas: primeira ocorrência expandida, demais abreviadas, chave inexistente preservada.
    expect(flat).toContain('Large Language Model (LLM)');
    expect(flat).toContain('modelo LLM também');
    expect(flat).toContain('Application Programming Interface (API)');
    expect(flat).toContain('Padrão XML ausente');

    const acronymPage = pages.find((page) => page.includes('Lista de abreviaturas e siglas'));
    expect(acronymPage, 'a lista de siglas não foi encontrada').toBeTruthy();
    expect(acronymPage!).toContain('API');
    expect(acronymPage!).toContain('Application Programming Interface');
    expect(acronymPage!).toContain('LLM');
    expect(acronymPage!.indexOf('API')).toBeLessThan(acronymPage!.indexOf('LLM'));

    // Nota, dica (nunca no PDF) e marca pending (texto normal).
    expect(flat).toContain('Nota de rodapé do teste.');
    expect(flat).not.toContain('SEGREDO');
    expect(flat).toContain('Trecho pendente');

    // Referências cruzadas de seção, apêndice e anexo.
    expect(flat).toContain('Seção 3.2 – Metodologia e Ação');
    expect(flat).toContain('o Apêndice A e o Anexo A');

    // Figuras, tabelas e fontes.
    expect(flat).toContain('Figura 1 – Dados coletados');
    expect(flat).toContain('Fonte: Dados da pesquisa.');
    expect(flat).toContain('Tabela 1 – Resultados');
    expect(flat).toContain('Fonte: Elaborado pelo autor.');
    const tablePage = pages.find((page) => page.includes('Tabela 1 – Resultados') && page.includes('Coleta'));
    expect(tablePage).toBeTruthy();
    expect(tablePage!.indexOf('Tabela 1 – Resultados')).toBeLessThan(tablePage!.indexOf('Coleta'));

    // Referências antes de apêndices e anexos.
    const referencesPage = pageIndex(pages, 'VASWANI');
    const appendixPage = pageIndex(pages, 'APÊNDICE A – Apêndice de teste');
    const annexPage = pageIndex(pages, 'ANEXO A – Anexo de teste');
    expect(referencesPage).toBeGreaterThan(-1);
    expect(appendixPage).toBeGreaterThan(referencesPage);
    expect(annexPage).toBeGreaterThan(appendixPage);
  }, genericTimeout);

  it.skipIf(!hasTools || !hasPdftotext)('numera as seções conforme a ordem final dos capítulos', async () => {
    const project = makeProject('dissertacao', {
      elements: { cover: false, titlePage: false, abstract: false, toc: false, listOfFigures: false, listOfTables: false, listOfAcronyms: false, bibliography: false },
    });

    const referenceChapter = makeChapter('Introdução', {
      type: 'doc',
      content: [
        paragraph(text('Ver a '), crossRef('sec-alvo', 'number-title'), text('.')),
      ],
    });
    const filler = makeChapter('Metodologia', {
      type: 'doc',
      content: [paragraph(text('Preenchimento.'))],
    });
    const target = makeChapter('Resultados', {
      type: 'doc',
      content: [
        paragraph(text('Resultados.')),
        headingNode(2, 'Primeira seção'),
        headingNode(2, 'Metodologia e Ação', 'sec-alvo'),
      ],
    });

    const first = await compile(project, [referenceChapter, filler, target], [], [], 'ordem-1');
    expect(normalizeSpace(await extractText(first.pdfPath))).toContain('Seção 3.2 – Metodologia e Ação');

    const second = await compile(project, [target, filler, referenceChapter], [], [], 'ordem-2');
    expect(normalizeSpace(await extractText(second.pdfPath))).toContain('Seção 1.2 – Metodologia e Ação');
  }, genericTimeout);

  it.skipIf(!hasTools || !hasPdftotext)('usa os termos do documento em inglês', async () => {
    const project = makeProject('dissertacao', {
      language: 'en',
      info: {
        title: 'Test dissertation',
        authors: ['Ana Silva'],
        advisor: 'Carlos Pereira',
        institution: 'Federal University',
        faculty: 'Institute of Computing',
        program: 'Computer Science',
        city: 'Sao Paulo',
        year: '2026',
        abstractEn: 'This is the English abstract.',
        keywordsEn: ['Test'],
        abstractPt: 'Este é o resumo em português.',
        keywordsPt: ['Teste'],
      },
      elements: { listOfAcronyms: false },
    });

    const chapters: Chapter[] = [
      makeChapter('Introduction', {
        type: 'doc',
        content: [
          paragraph(
            text('Text with a note'),
            footnoteNode('English footnote.'),
            text('. See the '),
            crossRef('sec-method', 'number-title'),
            text('. A citation '),
            { type: 'citation', attrs: { keys: ['vaswani2017'], mode: 'parenthetical', locator: null } },
            text('. The '),
            acronymNode('LLM'),
            text(' model.'),
          ),
          headingNode(2, 'Method', 'sec-method'),
          figureNode('img-1', 'Research data', 'fig-research', ''),
          tableNode('Results table', 'tab-results', 'Research data', 'Sample'),
        ],
      }),
      makeChapter(
        'Test appendix',
        {
          type: 'doc',
          content: [
            headingNode(1, 'Test appendix', 'sec-appendix'),
            paragraph(text('Appendix content.')),
          ],
        },
        'appendix',
      ),
    ];

    const { pdfPath } = await compile(
      project,
      chapters,
      [makeImage('img-1', 'research.png')],
      [makeBibEntry()],
      'dissertacao-en',
      [acronym('LLM', 'Large Language Model')],
    );
    const pdfText = await extractText(pdfPath);
    const pages = pdfPages(pdfText);
    const flat = normalizeSpace(pdfText);

    expect(flat).toContain(
      'Dissertation submitted to the Graduate Program in Computer Science of Federal University as a partial requirement for the degree of Master of Computer Science.',
    );
    expect(pageIndex(pages, 'Abstract')).toBeLessThan(pageIndex(pages, 'Resumo'));

    const contents = summaryPage(pages, 'Contents');
    expect(contents).toBeTruthy();
    expect(contents!).not.toContain('Resumo');
    expect(contents!).not.toContain('Abstract');

    expect(flat).toContain('Source: Prepared by the author.');
    expect(flat).toContain('Source: Research data.');
    expect(flat).toContain('Figure 1 – Research data');
    expect(flat).toContain('Table 1 – Results table');
    expect(flat).toContain('References');
    expect(flat).toContain('Section 1.1 – Method');
    expect(flat).toContain('APPENDIX A – Test appendix');
    expect(flat).toContain('English footnote.');
    expect(flat).toContain('Large Language Model (LLM)');
    expect(flat).not.toContain('List of abbreviations and acronyms');

    // Em inglês, o resumo em português só aparece quando preenchido.
    const withoutResumo = makeProject('dissertacao', {
      language: 'en',
      info: {
        title: 'Only abstract',
        authors: ['Ana Silva'],
        year: '2026',
        abstractEn: 'Only the English abstract.',
        keywordsEn: ['Test'],
        abstractPt: '',
      },
      elements: {
        cover: false,
        titlePage: false,
        toc: false,
        listOfFigures: false,
        listOfTables: false,
        listOfAcronyms: false,
        bibliography: false,
      },
    });

    const second = await compile(
      withoutResumo,
      [makeChapter('Introduction', { type: 'doc', content: [paragraph(text('Text.'))] })],
      [],
      [],
      'dissertacao-en-sem-resumo',
    );
    const secondText = normalizeSpace(await extractText(second.pdfPath));
    expect(secondText).toContain('Abstract');
    expect(secondText).not.toContain('Resumo');
  }, genericTimeout);

  it.skipIf(!hasTools || !hasPdftotext)('aplica o leiaute IEEE (IEEEtran, duas colunas)', async () => {
    const project = makeProject('artigo', {
      articleLayout: 'ieee',
      citationStyle: 'ieee',
      info: {
        title: 'Automatic compilation',
        subtitle: 'A case study',
        authors: ['Ana Silva', 'Bruno Souza'],
        authorDetails: [
          { name: 'Ana Silva', affiliation: 'Instituto de Computação – Universidade Federal', email: 'ana@exemplo.com' },
          { name: 'Bruno Souza', affiliation: 'Instituto de Computação – Universidade Federal', email: 'bruno@exemplo.com' },
        ],
        institution: 'Universidade Federal',
        program: 'Computação',
        year: '2026',
        abstractPt: 'Este artigo apresenta um teste.',
        keywordsPt: ['Pandoc', 'LaTeX'],
      },
    });

    const chapter = makeChapter('Introdução', {
      type: 'doc',
      content: [
        paragraph(text('Texto com uma citação '), { type: 'citation', attrs: { keys: ['vaswani2017'], mode: 'parenthetical', locator: null } }, text('.')),
        figureNode('img-1', 'Arquitetura', 'fig-arquitetura', 'Dados da pesquisa'),
        tableNode('Resultados', 'tab-resultados', '', 'Coleta'),
      ],
    });

    const { workDir, pdfPath } = await compile(project, [chapter], [makeImage('img-1', 'arquitetura.png')], [makeBibEntry()], 'artigo-ieee');
    const tex = await readFile(path.join(workDir, 'build.tex'), 'utf8');
    const flat = normalizeSpace(await extractText(pdfPath));

    expect(tex).toContain('\\documentclass[conference]{IEEEtran}');
    expect(tex).toContain('\\IEEEauthorblockN{Ana Silva}');
    expect(tex).toContain('\\IEEEauthorblockA{Instituto de');
    expect(tex).toContain('\\texttt{ana@exemplo.com}');
    expect(tex).toContain('\\begin{abstract}');
    expect(tex).toContain('\\begin{IEEEkeywords}');
    expect(tex).toContain('\\@twocolumnfalse');
    expect(tex).toContain('\\fonte{Dados da pesquisa.}');

    expect(flat).toContain('Ana Silva');
    expect(flat).toContain('ana@exemplo.com');
    expect(flat).toContain('Este artigo apresenta um teste.');
    expect(flat).toContain('Index Terms');
    expect(flat).toContain('Vaswani');
    expect(flat).toContain('Fonte: Dados da pesquisa.');
    expect(flat).toContain('Fonte: Elaborado pelo autor.');
    expect(flat).toContain('Tabela I');
  }, genericTimeout);

  it.skipIf(!hasTools || !hasPdftotext)('aplica o leiaute SBC no próprio template', async () => {
    const project = makeProject('artigo', {
      articleLayout: 'sbc',
      citationStyle: 'abnt',
      info: {
        title: 'Compilação automática',
        subtitle: 'Um estudo de caso',
        authors: ['Ana Silva', 'Bruno Souza'],
        authorDetails: [
          { name: 'Ana Silva', affiliation: 'Instituto de Computação – Universidade Federal', email: 'ana@exemplo.com' },
          { name: 'Bruno Souza', affiliation: 'Instituto de Computação – Universidade Federal', email: 'bruno@exemplo.com' },
        ],
        institution: 'Universidade Federal',
        program: 'Computação',
        year: '2026',
        abstractPt: 'Este artigo apresenta um teste.',
        keywordsPt: ['Pandoc', 'LaTeX'],
        abstractEn: 'This paper presents a test.',
        keywordsEn: ['Pandoc', 'LaTeX'],
      },
    });

    const chapter = makeChapter('Introdução', {
      type: 'doc',
      content: [
        paragraph(text('Texto introdutório.')),
        headingNode(2, 'Metodologia', 'sec-metodologia'),
        paragraph(text('Método.')),
        figureNode('img-1', 'Arquitetura', 'fig-arquitetura', 'Dados da pesquisa'),
        tableNode('Resultados', 'tab-resultados', '', 'Coleta'),
      ],
    });

    const { workDir, pdfPath } = await compile(project, [chapter], [makeImage('img-1', 'arquitetura.png')], [], 'artigo-sbc');
    const tex = await readFile(path.join(workDir, 'build.tex'), 'utf8');
    const flat = normalizeSpace(await extractText(pdfPath));

    expect(tex).toContain('\\documentclass[12pt,a4paper,oneside]{article}');
    expect(tex).toContain('\\usepackage[top=3cm,right=2cm,bottom=3cm,left=3cm]{geometry}');
    expect(tex).toContain('\\usepackage{mathptmx}');
    expect(tex).toContain('{\\fontsize{16}{19.2}\\selectfont\\bfseries');
    expect(tex).toContain('\\titleformat{\\section}{\\normalfont\\bfseries\\fontsize{13}{15.6}\\selectfont}');

    expect(flat).toContain('Compilação automática');
    expect(flat).toContain('Ana Silva');
    expect(flat).toContain('ana@exemplo.com');
    expect(flat).toContain('Resumo');
    expect(flat).toContain('Abstract');
    expect(flat).toContain('Palavras-chave');
    expect(flat).toContain('Keywords');
    expect(flat).toContain('1 Introdução');
    expect(flat).toContain('1.1 Metodologia');
    expect(flat).toContain('Fonte: Dados da pesquisa.');
    expect(flat).toContain('Fonte: Elaborado pelo autor.');
  }, genericTimeout);
});

describe('exportação', () => {
  it.skipIf(!hasTools)('exporta .docx com Pandoc, citeproc e imagens', async () => {
    const project = makeProject('dissertacao', {
      info: {
        title: 'Exportação de teste',
        authors: ['Ana Silva'],
        institution: 'Universidade Federal',
        program: 'Computação',
        year: '2026',
        abstractPt: 'Resumo.',
        keywordsPt: ['Teste'],
      },
    });

    const chapter = makeChapter('Introdução', {
      type: 'doc',
      content: [
        paragraph(
          text('Texto visível com '),
          acronymNode('LLM'),
          text(' e '),
          { type: 'citation', attrs: { keys: ['vaswani2017'], mode: 'parenthetical', locator: null } },
          text('. Trecho pendente.'),
        ),
        hintNode('SEGREDO DO DOCX'),
        figureNode('img-1', 'Figura exportada', 'fig-exportada', ''),
      ],
    });

    const workDir = path.join(tempRoot, 'export-docx');
    const result = await exportDocx({
      project,
      chapters: [chapter],
      images: [makeImage('img-1', 'figura.png')],
      bib: [makeBibEntry()],
      acronyms: [acronym('LLM', 'Large Language Model')],
      workDir,
      config: makeConfig(),
    });

    if (!result.ok) throw new Error(result.message);
    expect(result.filename).toMatch(/\.docx$/);
    expect(existsSync(result.filePath)).toBe(true);

    if (!hasUnzip) return;
    const listing = await execFileAsync('unzip', ['-l', result.filePath]);
    expect(listing.stdout).toContain('word/document.xml');
    expect(listing.stdout).toContain('word/media/');

    const xml = (await execFileAsync('unzip', ['-p', result.filePath, 'word/document.xml'])).stdout;
    expect(xml).toContain('Trecho pendente');
    expect(xml).toContain('Figura exportada');
    expect(xml).toContain('Large Language Model');
    expect(xml).not.toContain('SEGREDO');

    const chapterDir = path.join(workDir, 'document.md');
    const markdown = await readFile(chapterDir, 'utf8');
    expect(markdown).not.toContain('SEGREDO');
  }, genericTimeout);

  it.skipIf(!hasUnzip)('exporta .zip com capítulos, refs.bib, metadata.yaml e imagens', async () => {
    const project = makeProject('dissertacao', {
      info: {
        title: 'Exportação de teste',
        authors: ['Ana Silva'],
        institution: 'Universidade Federal',
        program: 'Computação',
        year: '2026',
        abstractPt: 'Resumo.',
        keywordsPt: ['Teste'],
      },
    });

    const chapter = makeChapter('Introdução', {
      type: 'doc',
      content: [
        paragraph(
          text('Texto visível com '),
          acronymNode('LLM'),
          text('. Trecho pendente.'),
        ),
        hintNode('SEGREDO DO ZIP'),
        figureNode('img-1', 'Figura exportada', 'fig-exportada', 'Dados da pesquisa'),
      ],
    });

    const workDir = path.join(tempRoot, 'export-zip');
    const result = await exportZip({
      project,
      chapters: [chapter],
      images: [makeImage('img-1', 'figura.png')],
      bib: [makeBibEntry()],
      acronyms: [acronym('LLM', 'Large Language Model')],
      workDir,
      config: makeConfig(),
    });

    if (!result.ok) throw new Error(result.message);
    expect(result.filename).toMatch(/\.zip$/);
    expect(existsSync(result.filePath)).toBe(true);

    const listing = (await execFileAsync('unzip', ['-Z1', result.filePath])).stdout.trim().split('\n');
    const chapterFile = listing.find((entry) => entry.startsWith('chapters/01-'));
    expect(chapterFile, 'o capítulo não foi encontrado no zip').toBeTruthy();
    expect(listing).toContain('refs.bib');
    expect(listing).toContain('metadata.yaml');
    expect(listing.some((entry) => entry.startsWith('images/'))).toBe(true);

    const metadata = (await execFileAsync('unzip', ['-p', result.filePath, 'metadata.yaml'])).stdout;
    expect(metadata).toContain('lang: "pt-BR"');
    expect(metadata).toContain('citationStyle: "abnt"');

    const bib = (await execFileAsync('unzip', ['-p', result.filePath, 'refs.bib'])).stdout;
    expect(bib).toContain('vaswani2017');

    const markdown = (await execFileAsync('unzip', ['-p', result.filePath, chapterFile!])).stdout;
    expect(markdown).toContain('Trecho pendente');
    expect(markdown).toContain('Large Language Model (LLM)');
    expect(markdown).toContain('Fonte: Dados da pesquisa.');
    expect(markdown).not.toContain('SEGREDO');
  }, genericTimeout);
});

// ---------------------------------------------------------------------------
// Dados de teste
// ---------------------------------------------------------------------------

type SettingsOverrides = Partial<Omit<DocumentSettings, 'info' | 'elements' | 'pretextual'>> & {
  info?: Partial<AcademicInfo>;
  elements?: Partial<DocumentElements>;
  pretextual?: Partial<PretextualElements>;
};

async function compile(
  project: Project,
  chapters: Chapter[],
  images: (ImageAsset & { path: string })[],
  bib: BibEntry[],
  name: string,
  acronyms?: Acronym[],
): Promise<{ workDir: string; pdfPath: string }> {
  const workDir = path.join(tempRoot, name);
  const result = await compileProject({
    project,
    chapters,
    images,
    bib,
    acronyms,
    workDir,
    config: makeConfig(),
  });

  if (!result.ok) throw new Error(result.message);
  return { workDir, pdfPath: result.pdfPath };
}

function makeProject(
  template: TemplateId,
  overrides: SettingsOverrides & { language?: DocumentLanguage; articleLayout?: ArticleLayout } = {},
): Project {
  const base = defaultSettings(template, 'Documento de teste', overrides.language ?? 'pt-BR');
  const settings: DocumentSettings = {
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

function acronym(key: string, long: string): Acronym {
  return {
    id: `acr-${key}`,
    projectId: 'proj-1',
    key,
    long,
    createdAt: '2026-01-01T00:00:00.000Z',
  };
}

function text(value: string, marks?: DocNode['marks']): DocNode {
  return marks ? { type: 'text', text: value, marks } : { type: 'text', text: value };
}

function paragraph(...content: DocNode[]): DocNode {
  return { type: 'paragraph', content };
}

function headingNode(level: number, title: string, label?: string): DocNode {
  return {
    type: 'heading',
    attrs: label ? { level, label } : { level },
    content: [text(title)],
  };
}

function figureNode(imageId: string, caption: string, label: string, source: string): DocNode {
  return { type: 'figure', attrs: { imageId, caption, label, width: 60, source } };
}

function tableNode(caption: string, label: string, source: string, value: string): DocNode {
  return {
    type: 'table',
    attrs: { caption, label, source },
    content: [
      {
        type: 'tableRow',
        content: [
          { type: 'tableHeader', content: [paragraph(text('Etapa'))] },
          { type: 'tableHeader', content: [paragraph(text('Valor'))] },
        ],
      },
      {
        type: 'tableRow',
        content: [
          { type: 'tableCell', content: [paragraph(text(value))] },
          { type: 'tableCell', content: [paragraph(text('1'))] },
        ],
      },
    ],
  };
}

function crossRef(target: string, format: 'number' | 'number-title' = 'number'): DocNode {
  return { type: 'crossRef', attrs: { target, format } };
}

function acronymNode(key: string): DocNode {
  return { type: 'acronym', attrs: { key } };
}

function footnoteNode(value: string): DocNode {
  return { type: 'footnote', attrs: { text: value } };
}

function hintNode(value: string): DocNode {
  return { type: 'hint', attrs: { text: value } };
}

async function extractText(pdfPath: string): Promise<string> {
  const { stdout } = await execFileAsync('pdftotext', [pdfPath, '-'], {
    maxBuffer: 32 * 1024 * 1024,
    encoding: 'utf8',
  });
  return stdout;
}

function normalizeSpace(value: string): string {
  return value.replace(/\s+/g, ' ').trim();
}

function pdfPages(value: string): string[] {
  return value.split('\f').map((page) => page.trim()).filter(Boolean);
}

function pageIndex(pages: string[], needle: string): number {
  return pages.findIndex((page) => page.includes(needle));
}

function summaryPage(pages: string[], title: string): string | undefined {
  return pages.find((page) => page.startsWith(title));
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

// ---------------------------------------------------------------------------
// Rodapé configurável
// ---------------------------------------------------------------------------

describe('compilação — rodapé configurável', () => {
  const allFooter = {
    pageNumber: { enabled: true, position: 'right' as const },
    documentTitle: { enabled: true, position: 'left' as const },
    sectionName: { enabled: true, position: 'center' as const },
  };

  it.skipIf(!hasTools || !hasPdftotext)(
    'imprime os três itens nas páginas textuais da dissertação, sem rodapé na capa',
    async () => {
      const project = makeProject('dissertacao', {
        info: {
          title: 'Ação & Cia: 100%_teste',
          authors: ['Ana Silva'],
          institution: 'Universidade Federal',
          program: 'Computação',
          city: 'Recife',
          year: '2026',
          abstractPt: 'Resumo do documento.',
          keywordsPt: ['Teste'],
        },
        footer: allFooter,
      });

      const chapters: Chapter[] = [
        makeChapter('Introdução', {
          type: 'doc',
          content: [paragraph(text('Texto do primeiro capítulo.'))],
        }),
        makeChapter('Metodologia', {
          type: 'doc',
          content: [paragraph(text('Texto do segundo capítulo.'))],
        }),
      ];

      const { pdfPath, workDir } = await compile(project, chapters, [], [], 'rodape-dissertacao');
      const tex = await readFile(path.join(workDir, 'build.tex'), 'utf8');

      // Estilo de página próprio, aplicado às páginas textuais e à abertura de capítulo.
      expect(tex).toContain('\\makepagestyle{editmytexfooter}');
      expect(tex).toContain('\\makeevenfoot{editmytexfooter}');
      expect(tex).toContain('\\makeoddfoot{editmytexfooter}');
      expect(tex).toContain('\\pagestyle{editmytexfooter}');
      expect(tex).toContain('\\aliaspagestyle{chapter}{editmytexfooter}');
      // Número no rodapé: o cabeçalho fica sem ele.
      expect(tex).toMatch(/\\makeoddhead\{editmytexfooter\}\{\}\{\}\{\}/);
      expect(tex).toMatch(/\\makeevenhead\{editmytexfooter\}\{\}\{\}\{\}/);
      // Título longo em fonte pequena e escape correto de &, % e _.
      expect(tex).toContain('\\footnotesize');
      expect(tex).toContain('Ação \\& Cia:');
      expect(tex).toContain('100\\%\\_teste');
      // Marca do capítulo sem "Capítulo" em caixa alta.
      expect(tex).toContain('\\def\\chaptermark');

      const pages = pdfPages(await extractText(pdfPath));
      const cover = pages[0]!;
      const firstChapter = pages.find((page) => page.includes('Texto do primeiro capítulo'));
      const secondChapter = pages.find((page) => page.includes('Texto do segundo capítulo'));
      expect(firstChapter).toBeTruthy();
      expect(secondChapter).toBeTruthy();

      // Capa (e folha de rosto, resumo e sumário): sem rodapé.
      expect(cover).toContain('Ação & Cia: 100%_teste');
      expect(cover).not.toContain('1 Introdução');

      // Páginas textuais: título, capítulo atual e número da página.
      expect(normalizeSpace(firstChapter!)).toMatch(
        /Ação & Cia: 100%_teste\s+1 Introdução\s+\d+/,
      );
      expect(normalizeSpace(secondChapter!)).toMatch(
        /Ação & Cia: 100%_teste\s+2 Metodologia\s+\d+/,
      );

      // Cada capítulo tem a sua própria marca (o rodapé acompanha a página).
      expect(normalizeSpace(firstChapter!)).not.toContain('2 Metodologia');
      expect(normalizeSpace(secondChapter!)).not.toContain('1 Introdução');
    },
    genericTimeout,
  );

  it.skipIf(!hasTools || !hasPdftotext)(
    'aplica o rodapé no artigo genérico, depois dos pré-textuais',
    async () => {
      const project = makeProject('artigo', {
        articleLayout: 'abnt',
        info: {
          title: 'Artigo com rodapé',
          authors: ['Ana Silva'],
          abstractPt: 'Resumo do artigo.',
          keywordsPt: ['Teste'],
        },
        footer: {
          pageNumber: { enabled: true, position: 'center' },
          documentTitle: { enabled: true, position: 'left' },
          sectionName: { enabled: true, position: 'right' },
        },
      });

      const chapters: Chapter[] = [
        makeChapter('Introdução', {
          type: 'doc',
          content: [paragraph(text('Texto do artigo.'))],
        }),
      ];

      const { pdfPath, workDir } = await compile(project, chapters, [], [], 'rodape-artigo');
      const tex = await readFile(path.join(workDir, 'build.tex'), 'utf8');
      expect(tex).toContain('\\makepagestyle{editmytexfooter}');
      expect(tex).toContain('\\def\\sectionmark');

      const pages = pdfPages(await extractText(pdfPath));
      // Primeira página: título e resumo (pré-textual) sem rodapé.
      expect(normalizeSpace(pages[0]!)).toContain('Artigo com rodapé');
      expect(pages[0]).not.toContain('1 Introdução');
      // Páginas do texto: título, número e seção.
      const textPage = pages.find((page) => page.includes('Texto do artigo'));
      expect(textPage).toBeTruthy();
      expect(normalizeSpace(textPage!)).toMatch(
        /Artigo com rodapé\s+\d+\s+1 Introdução/,
      );
    },
    genericTimeout,
  );

  it.skipIf(!hasTools)(
    'não altera o PDF quando o rodapé está desligado',
    async () => {
      const project = makeProject('artigo', {
        articleLayout: 'abnt',
        info: { title: 'Artigo sem rodapé', authors: ['Ana Silva'] },
      });
      const chapters: Chapter[] = [
        makeChapter('Introdução', {
          type: 'doc',
          content: [paragraph(text('Texto simples.'))],
        }),
      ];

      const { workDir } = await compile(project, chapters, [], [], 'rodape-desligado');
      const tex = await readFile(path.join(workDir, 'build.tex'), 'utf8');

      expect(tex).not.toContain('editmytexfooter');
      expect(tex).not.toContain('footerEnabled');
    },
    genericTimeout,
  );
});
describe('compilação — opções institucionais (capa, logotipo, quadro, ABNT numérico)', () => {
  it.skipIf(!hasTools || !hasPdftotext)(
    'imprime orientação e logotipo na capa, separa quadro de tabela e usa ABNT numérico',
    async () => {
      const project = makeProject('dissertacao', {
        citationStyle: 'abnt-numeric',
        info: {
          title: 'Estudo de flotação',
          authors: ['Ana Silva'],
          advisor: 'Prof. Dr. Carlos Lima',
          advisorInstitution: 'CEFET-MG',
          coAdvisor: 'Profa. Dra. Maria Souza',
          coAdvisorInstitution: 'UFMG',
          institution: 'Centro Federal de Educação Tecnológica de Minas Gerais',
          city: 'Belo Horizonte',
          year: '2026',
          logoImageId: 'logo-1',
        },
        elements: { advisorsOnCover: true, listOfCharts: true, listOfTables: true, listOfFigures: false },
      });

      const chart: DocNode = {
        type: 'table',
        attrs: { caption: 'Comparativo entre métodos', label: 'qua-metodos', source: 'Elaborado pela autora', variant: 'chart' },
        content: [
          { type: 'tableRow', content: [
            { type: 'tableHeader', content: [paragraph(text('Método'))] },
            { type: 'tableHeader', content: [paragraph(text('Característica'))] },
          ] },
          { type: 'tableRow', content: [
            { type: 'tableCell', content: [paragraph(text('Flotação'))] },
            { type: 'tableCell', content: [paragraph(text('Separação por hidrofobicidade'))] },
          ] },
        ],
      };

      const chapter = makeChapter('Introdução', {
        type: 'doc',
        content: [
          headingNode(1, 'Introdução', 'sec-introducao'),
          paragraph(
            text('Conforme a literatura '),
            { type: 'citation', attrs: { keys: ['vaswani2017'], mode: 'parenthetical', locator: null } },
            text(', e segundo '),
            { type: 'citation', attrs: { keys: ['vaswani2017'], mode: 'narrative', locator: 'p. 10' } },
            text(', ver o '),
            { type: 'crossRef', attrs: { target: 'qua-metodos', format: 'number' } },
            text(' e a '),
            { type: 'crossRef', attrs: { target: 'tab-dados', format: 'number' } },
            text('.'),
          ),
          chart,
          tableNode('Dados coletados', 'tab-dados', 'IBGE', '42'),
        ],
      });

      const { pdfPath, workDir } = await compile(
        project,
        [chapter],
        [makeImage('logo-1', 'logo-cefet.png')],
        [makeBibEntry()],
        'opcoes-institucionais',
      );
      const raw = await extractText(pdfPath);
      const flat = normalizeSpace(raw ?? '');

      // Capa com orientação e instituições
      const cover = flat.slice(0, flat.indexOf('Estudo de flotação', flat.indexOf('Ana Silva')));
      expect(flat).toContain('Prof. Dr. Carlos Lima');
      expect(flat).toContain('UFMG');
      expect(cover.length).toBeGreaterThan(0);
      // logotipo incluído na capa
      const tex = await readFile(path.join(workDir, 'build.tex'), 'utf8');
      expect(tex).toMatch(/\\includegraphics\[height=2\.2cm,keepaspectratio\]\{images\/logo-cefet\.png\}/);

      // Quadro com numeração e lista próprias, separado da tabela
      expect(flat).toContain('Lista de quadros');
      expect(flat).toMatch(/Quadro 1 – Comparativo entre métodos/);
      expect(flat).toMatch(/Tabela 1 – Dados coletados/);
      expect(flat).toContain('ver o Quadro 1 e a Tabela 1');
      expect(tex).toContain('\\begin{quadro}');
      expect(tex).toMatch(/\\begin\{tabular\}\{\|/);

      // ABNT numérico: (1) no texto, narrativa com página e lista numerada
      expect(flat).toContain('Conforme a literatura (1)');
      expect(flat).toMatch(/segundo Vaswani[^()]{0,40}\(1, p\. 10\)/);
      expect(flat).toMatch(/\[1\]\s*VASWANI/);
    },
    genericTimeout,
  );
});

describe('compilação — links nas referências', () => {
  it.skipIf(!hasTools || !hasMutool)(
    'gera links clicáveis para URL e DOI na lista de referências',
    async () => {
      const project = makeProject('dissertacao', { citationStyle: 'abnt' });
      const web: BibEntry = {
        ...makeBibEntry(),
        id: 'bib-web',
        key: 'pagina2024',
        type: 'online',
        fields: {
          author: 'Souza, Maria',
          title: 'Guia de flotação',
          year: '2024',
          url: 'https://exemplo.org/guia_flotacao',
          urldate: '2024-05-01',
        },
      };
      const doi: BibEntry = {
        ...makeBibEntry(),
        fields: { ...makeBibEntry().fields, doi: '10.48550/arXiv.1706.03762' },
      };
      const chapter = makeChapter('Introdução', {
        type: 'doc',
        content: [
          headingNode(1, 'Introdução', 'sec-introducao'),
          paragraph(
            text('Ver '),
            { type: 'citation', attrs: { keys: ['pagina2024'], mode: 'parenthetical', locator: null } },
            text(' e '),
            { type: 'citation', attrs: { keys: ['vaswani2017'], mode: 'parenthetical', locator: null } },
            text('.'),
          ),
        ],
      });

      const { pdfPath, workDir } = await compile(project, [chapter], [], [web, doi], 'links-referencias');
      const tex = await readFile(path.join(workDir, 'build.tex'), 'utf8');
      expect(tex).toContain('\\url{https://exemplo.org/guia_flotacao}');
      expect(tex).toContain('https://doi.org/10.48550/arXiv.1706.03762');

      // Links em preto (sem moldura) e citações ligadas às entradas.
      expect(tex).not.toContain('hidelinks');
      expect(tex).toContain('urlcolor=black');
      expect(tex).toMatch(/\\citeproc\{ref-pagina2024\}/);
      expect(tex).toContain('\\bibitem[\\citeproctext]{ref-pagina2024}');

      // O PDF traz as anotações de link para a URL e para o DOI.
      const uris = await pdfLinkUris(pdfPath);
      expect(uris).toContain('https://exemplo.org/guia_flotacao');
      expect(uris).toContain('https://doi.org/10.48550/arXiv.1706.03762');
    },
    genericTimeout,
  );

  it.skipIf(!hasTools || !hasPdftotext)(
    'imprime citações numéricas em sequência sem colchetes',
    async () => {
      const project = makeProject('dissertacao', { citationStyle: 'abnt-numeric' });
      const entries = ['alfa', 'beta', 'gama'].map((key, index): BibEntry => ({
        ...makeBibEntry(),
        id: `bib-${key}`,
        key,
        type: 'book',
        fields: { author: `Autor${index + 1}, Ana`, title: `Livro ${key}`, year: '2020', publisher: 'Editora' },
      }));
      const cite = (key: string): DocNode => ({
        type: 'citation',
        attrs: { keys: [key], mode: 'parenthetical', locator: null },
      });
      const chapter = makeChapter('Introdução', {
        type: 'doc',
        content: [
          headingNode(1, 'Introdução', 'sec-introducao'),
          paragraph(text('Vários estudos '), cite('alfa'), cite('beta'), cite('gama'), text(' confirmam.')),
        ],
      });

      const { pdfPath } = await compile(project, [chapter], [], entries, 'citacoes-em-sequencia');
      const flat = normalizeSpace((await extractText(pdfPath)) ?? '');
      expect(flat).toContain('Vários estudos (1)(2)(3) confirmam.');
      expect(flat).not.toMatch(/\[\(1\)\]/);
    },
    genericTimeout,
  );
});

/** URIs das anotações de link do PDF (o PDF descompactado pelo mutool). */
async function pdfLinkUris(pdfPath: string): Promise<string[]> {
  const cleanPath = `${pdfPath}.links.pdf`;
  await execFileAsync('mutool', ['clean', '-d', pdfPath, cleanPath]);
  const raw = await readFile(cleanPath, 'latin1');
  return [...raw.matchAll(/\/URI\s*\(([^)]*)\)/g)].map((match) => match[1] ?? '');
}
