/**
 * "PDF rápido (rascunho)": template próprio, conteúdo e compilação real.
 *
 * Os testes de compilação usam o Pandoc e o Tectonic locais (PANDOC_BIN e
 * TECTONIC_BIN) e são pulados quando as ferramentas não estão disponíveis.
 */
import { execFile, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import {
  defaultSettings,
  type BibEntry,
  type Chapter,
  type ChapterContent,
  type DocNode,
  type ImageAsset,
  type Project,
} from '@editmytex/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { compileProject, templateFile } from '../src/compiler/index.js';
import type { CompilerConfig } from '../src/compiler/types.js';

const execFileAsync = promisify(execFile);

const repoRoot = fileURLToPath(new URL('../../..', import.meta.url));
const templatesDir = path.join(repoRoot, 'templates');
const pandocBin = resolveBinary('PANDOC_BIN', path.join(repoRoot, '.tools', 'bin', 'pandoc'));
const tectonicBin = resolveBinary('TECTONIC_BIN', path.join(repoRoot, '.tools', 'bin', 'tectonic'));
const hasTools = binaryAvailable(pandocBin) && binaryAvailable(tectonicBin);
const hasPdftotext = spawnSync('pdftotext', ['-v']).error === undefined;
const compileTimeout = 300_000;

/** PNG 16x16 válido (o Tectonic recusa um PNG truncado). */
const PNG_1X1 = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAABAAAAAQAQAAAAA3iMLMAAAAIGNIUk0AAHomAACAhAAA+gAAAIDoAAB1MAAA6mAAADqYAAAXcJy6UTwAAAACYktHRAAB3YoTpAAAAAd0SU1FB+oLDwIxNyncxdAAAAAldEVYdGRhdGU6Y3JlYXRlADIwMjYtMTEtMTVUMDI6NDk6NTUrMDA6MDAHX135AAAAJXRFWHRkYXRlOm1vZGlmeQAyMDI2LTExLTE1VDAyOjQ5OjU1KzAwOjAwdgLlRQAAACh0RVh0ZGF0ZTp0aW1lc3RhbXAAMjAyNi0xMS0xNVQwMjo0OTo1NSswMDowMCEXxJoAAAAVSURBVAjXY/j/n+H/f4YDzIQRWCUAn00RHdn6w4YAAAAASUVORK5CYII=',
  'base64',
);

let tempRoot = '';
let imagePath = '';
let chapterCounter = 0;

beforeAll(async () => {
  tempRoot = await mkdtemp(
    path.join(tmpdir(), 'editmytex-rascunho-'),
  );
  imagePath = path.join(tempRoot, 'origem.png');
  await writeFile(imagePath, PNG_1X1);
});

afterAll(async () => {
  if (!tempRoot) return;
  if (process.env.EDITMYTEX_KEEP_TEST_BUILD) return;
  await rm(tempRoot, { recursive: true, force: true });
});

function text(value: string): DocNode {
  return { type: 'text', text: value };
}

function paragraph(...content: DocNode[]): DocNode {
  return { type: 'paragraph', content };
}

/** Um capítulo com citação, figura, equação, tabela e blocos de código. */
function draftChapter(): Chapter {
  const content: ChapterContent = {
    type: 'doc',
    content: [
      { type: 'heading', attrs: { level: 1, label: 'sec-introducao' }, content: [text('Introdução')] },
      paragraph(
        text('Texto com citação '),
        { type: 'citation', attrs: { keys: ['vaswani2017'], mode: 'parenthetical', locator: 'p. 10' } },
        text(' e referências à '),
        { type: 'crossRef', attrs: { target: 'fig-arquitetura' } },
        text(', à '),
        { type: 'crossRef', attrs: { target: 'tab-resultados' } },
        text(' e à '),
        { type: 'crossRef', attrs: { target: 'eq-energia' } },
        text('.'),
      ),
      {
        type: 'figure',
        attrs: {
          imageId: 'img-1',
          caption: 'Arquitetura do sistema',
          label: 'fig-arquitetura',
          width: 60,
          source: 'Elaborado pelo autor',
        },
      },
      { type: 'mathBlock', attrs: { latex: 'E = mc^2', label: 'eq-energia' } },
      {
        type: 'table',
        attrs: { caption: 'Resultados', label: 'tab-resultados', source: '' },
        content: [
          { type: 'tableRow', content: [{ type: 'tableHeader', content: [paragraph(text('Etapa'))] }] },
          { type: 'tableRow', content: [{ type: 'tableCell', content: [paragraph(text('Coleta'))] }] },
        ],
      },
      {
        type: 'codeBlock',
        attrs: { language: 'python', lineNumbers: true },
        content: [text('import re\nx = 1')],
      },
      paragraph(text('Saída do programa, sem linguagem:')),
      {
        type: 'codeBlock',
        attrs: { language: null, lineNumbers: false },
        content: [text('saída do programa: "concluído"')],
      },
    ],
  };

  chapterCounter += 1;
  return {
    id: `rascunho-${chapterCounter}`,
    projectId: 'proj-1',
    title: 'Introdução',
    kind: 'chapter',
    position: chapterCounter,
    included: true,
    wordGoal: null,
    notes: '',
    content,
    updatedAt: '2026-01-01T00:00:00.000Z',
  };
}

function makeProject(): Project {
  const base = defaultSettings('dissertacao', 'Rascunho de teste');
  return {
    id: 'proj-1',
    title: 'Rascunho de teste',
    template: 'dissertacao',
    role: 'owner',
    ownerName: 'Ana Silva',
    updatedAt: '2026-01-01T00:00:00.000Z',
    createdAt: '2026-01-01T00:00:00.000Z',
    settings: {
      ...base,
      info: {
        ...base.info,
        title: 'Documento em rascunho',
        authors: ['Ana Silva', 'Bruno Souza'],
        institution: 'Universidade Federal',
        city: 'São Paulo',
        year: '2026',
        abstractPt: 'Resumo que não aparece no rascunho.',
        keywordsPt: ['Pandoc'],
      },
      elements: {
        ...base.elements,
        cover: true,
        titlePage: true,
        abstract: true,
        toc: true,
        listOfFigures: true,
        listOfTables: true,
        bibliography: true,
      },
    },
  };
}

function makeImage(): ImageAsset & { path: string } {
  return {
    id: 'img-1',
    projectId: 'proj-1',
    filename: 'arquitetura.png',
    mimeType: 'image/png',
    defaultLabel: 'fig-arquitetura',
    defaultCaption: 'Arquitetura',
    size: PNG_1X1.length,
    createdAt: '2026-01-01T00:00:00.000Z',
    path: imagePath,
  };
}

function makeBib(): BibEntry {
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
    timeoutMs: compileTimeout,
  };
}

async function extractText(pdfPath: string): Promise<string> {
  const { stdout } = await execFileAsync('pdftotext', ['-layout', pdfPath, '-'], {
    maxBuffer: 32 * 1024 * 1024,
    encoding: 'utf8',
  });
  return stdout;
}

describe('template do rascunho', () => {
  it('é um documento `article` simples, com margens de 2,5 cm e rodapé discreto', async () => {
    const template = await readFile(path.join(templatesDir, 'rascunho.latex'), 'utf8');

    expect(template).toContain(']{article}');
    expect(template).toContain('top=2.5cm,bottom=2.5cm,left=2.5cm,right=2.5cm');
    // Fonte do projeto (10/11/12 pt).
    expect(template).toContain('$if(fontsize)$$fontsize$pt');
    // Sem capa, folha de rosto, resumo, sumário ou listas.
    expect(template).not.toContain('titlingpage');
    expect(template).not.toContain('\\tableofcontents');
    expect(template).not.toContain('\\listoffigures');
    expect(template).not.toContain('\\listoftables');
    expect(template).not.toContain('abstractPrimary');
    // Título, autores e data no topo; rodapé com página e a marca de rascunho.
    expect(template).toContain('$title$');
    expect(template).toContain('$for(authors)$');
    expect(template).toContain('\\today');
    expect(template).toContain('$draftLabel$');
    expect(template).toContain('\\thepage');
    // Figuras, tabelas e equações com numeração e referências cruzadas.
    expect(template).toContain('\\providecommand{\\fonte}');
    expect(template).toContain('\\newfloat{quadro}');
    expect(template).toContain('\\usepackage{amsmath,amssymb}');
    // Blocos de código com o mesmo esquema do PDF completo.
    expect(template).toContain('$highlighting-macros$');
    expect(template).toContain('\\definecolor{shadecolor}{RGB}{248,248,248}');
    expect(template).toContain('\\RecustomVerbatimEnvironment{Highlighting}');
    // Citações pelo CSL do projeto.
    expect(template).toContain('\\newenvironment{CSLReferences}');
  });

  it('escolhe o template do rascunho independentemente do modelo', () => {
    for (const template of ['artigo', 'tcc', 'dissertacao', 'tese'] as const) {
      const settings = defaultSettings(template, 'Documento');
      expect(templateFile(settings, 'draft')).toBe('rascunho.latex');
    }
  });
});

describe('compilação do rascunho', () => {
  it.skipIf(!hasTools)('gera um PDF direto do Markdown, sem pré-textuais', async () => {
    const workDir = path.join(tempRoot, 'rascunho');
    const result = await compileProject({
      project: makeProject(),
      chapters: [draftChapter()],
      images: [makeImage()],
      bib: [makeBib()],
      mode: 'draft',
      workDir,
      config: makeConfig(),
    });

    if (!result.ok) throw new Error(result.message);
    expect(result.ok).toBe(true);

    const pdf = await readFile(result.pdfPath);
    expect(pdf.subarray(0, 5).toString('latin1')).toBe('%PDF-');

    // O caminho rápido não gera o `.tex` intermediário: vai direto ao PDF.
    await expect(stat(path.join(workDir, 'build.tex'))).rejects.toMatchObject({
      code: 'ENOENT',
    });

    const markdown = await readFile(path.join(workDir, 'chapters.md'), 'utf8');
    expect(markdown).toContain('{#fig-arquitetura');
    expect(markdown).toContain('source="Elaborado pelo autor."');
    expect(markdown).toContain(': Resultados {#tab-resultados}');
    expect(markdown).toContain('\\begin{equation}\\label{eq-energia}');
    expect(markdown).toContain('\\ref{fig-arquitetura}');
    expect(markdown).toContain('\\ref{tab-resultados}');
    expect(markdown).toContain('\\ref{eq-energia}');
    expect(markdown).toContain('images/arquitetura.png');
    // Bloco sem linguagem usa a classe neutra dos demais blocos.
    expect(markdown).toContain('.editmytex-plain');

    const log = await readFile(path.join(workDir, 'build.log'), 'utf8');
    expect(log).toContain(path.join(templatesDir, 'rascunho.latex'));
    expect(log).toContain('--top-level-division section');
    expect(log).toContain('--highlight-style=');
    expect(log).toContain('--pdf-engine=');
    // Uma única passagem pelo Pandoc no caminho de sucesso.
    expect(log).not.toContain('--to latex');

    if (hasPdftotext) {
      const extracted = await extractText(result.pdfPath);
      const flat = extracted.replace(/\s+/g, ' ');

      // Título, autores e data no topo; nada de capa, resumo ou sumário.
      expect(flat).toContain('Documento em rascunho');
      expect(flat).toContain('Ana Silva');
      expect(flat).toContain('Bruno Souza');
      expect(flat).not.toContain('Universidade Federal');
      expect(flat).not.toContain('Resumo que não aparece');
      expect(flat).not.toContain('Sumário');

      // Referência formatada pelo CSL do projeto.
      expect(flat).toContain('Vaswani');
      expect(flat).toContain('2017');
      expect(flat).toContain('Referências');

      // Numeração e referências cruzadas resolvidas.
      expect(flat).toContain('Figura 1');
      expect(flat).toContain('Tabela 1');
      expect(flat).toContain('Equação (1)');
      expect(flat).toContain('Figura 1, à Tabela 1 e à Equação (1)');

      // Marca discreta no rodapé e número da página.
      expect(flat).toContain('Rascunho');
      expect(extracted).toMatch(/\s1\s*$/m);
    }
  }, compileTimeout);
});

describe('compilação do rascunho — erros', () => {
  it.skipIf(!hasTools)('traduz o erro do LaTeX em mensagem amigável com o capítulo', async () => {
    const workDir = path.join(tempRoot, 'rascunho-erro');
    const chapter: Chapter = {
      id: 'rascunho-erro',
      projectId: 'proj-1',
      title: 'Introdução',
      kind: 'chapter',
      position: 1,
      included: true,
      wordGoal: null,
      notes: '',
      content: {
        type: 'doc',
        content: [
          {
            type: 'heading',
            attrs: { level: 1 },
            content: [text('Introdução')],
          },
          paragraph(text('Antes da equação.')),
          { type: 'mathBlock', attrs: { latex: '\\comandoinvalido{x}', label: 'eq-invalida' } },
        ],
      },
      updatedAt: '2026-01-01T00:00:00.000Z',
    };

    const result = await compileProject({
      project: makeProject(),
      chapters: [chapter],
      images: [],
      bib: [],
      mode: 'draft',
      workDir,
      config: makeConfig(),
    });

    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('A compilação deveria ter falhado.');

    expect(result.message).toContain('equação');
    expect(result.message).toContain('Introdução');
    expect(result.logPath).toBeTruthy();

    // O `.tex` é gerado na hora, só para localizar o erro.
    const tex = await readFile(path.join(workDir, 'build.tex'), 'utf8');
    expect(tex).toContain('\\begin{equation}');
    const log = await readFile(result.logPath!, 'utf8');
    expect(log).toContain('Undefined control sequence');
  }, compileTimeout);
});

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
