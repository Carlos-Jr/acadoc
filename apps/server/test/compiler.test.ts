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
    expect(markdown).toContain('{#fig-arquitetura width=60%}');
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
    expect(tex).toContain('Orientador:');
    expect(tex).toContain('Coorientador:');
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
    position: chapterCounter,
    included: true,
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
