/**
 * Motor pdflatex: escolha do `--pdf-engine` e preâmbulo dos templates.
 *
 * Os testes que geram o `.tex` usam o Pandoc real; o pdflatex em si não é
 * necessário (a etapa do PDF pode falhar sem invalidar o arquivo gerado).
 */
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  defaultSettings,
  type Chapter,
  type ChapterContent,
  type DocumentSettings,
  type Project,
} from '@editmytex/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { loadConfig } from '../src/config.js';
import { friendlyCompileError } from '../src/compiler/errors.js';
import { compileProject, pdfEngineArgument } from '../src/compiler/index.js';
import type { CompilerConfig } from '../src/compiler/types.js';

const repoRoot = fileURLToPath(new URL('../../..', import.meta.url));
const templatesDir = path.join(repoRoot, 'templates');
const pandocBin = resolveBinary('PANDOC_BIN', path.join(repoRoot, '.tools', 'bin', 'pandoc'));
const tectonicBin = resolveBinary('TECTONIC_BIN', path.join(repoRoot, '.tools', 'bin', 'tectonic'));
const hasPandoc = binaryAvailable(pandocBin);
const timeout = 180_000;

let tempRoot = '';

beforeAll(async () => {
  tempRoot = await mkdtemp(
    path.join(tmpdir(), 'editmytex-pdflatex-'),
  );
});

afterAll(async () => {
  if (!tempRoot) return;
  if (process.env.EDITMYTEX_KEEP_TEST_BUILD) return;
  await rm(tempRoot, { recursive: true, force: true });
});

describe('motor pdflatex', () => {
  it('monta o argumento --pdf-engine de cada motor', () => {
    expect(pdfEngineArgument('pdflatex', '/usr/local/bin/tectonic')).toBe('--pdf-engine=pdflatex');
    expect(pdfEngineArgument('xelatex', '/usr/local/bin/tectonic')).toBe('--pdf-engine=xelatex');
    expect(pdfEngineArgument('tectonic', '/usr/local/bin/tectonic')).toBe(
      '--pdf-engine=/usr/local/bin/tectonic',
    );
    expect(pdfEngineArgument('tectonic', '')).toBe('--pdf-engine=tectonic');
  });

  it('aceita pdflatex, xelatex e tectonic em PDF_ENGINE', () => {
    expect(loadConfig({ PDF_ENGINE: 'pdflatex' } as NodeJS.ProcessEnv).pdfEngine).toBe('pdflatex');
    expect(loadConfig({ PDF_ENGINE: ' xelatex ' } as NodeJS.ProcessEnv).pdfEngine).toBe('xelatex');
    expect(loadConfig({ PDF_ENGINE: 'tectonic' } as NodeJS.ProcessEnv).pdfEngine).toBe('tectonic');
    // Padrão local e valor desconhecido continuam no motor do Tectonic.
    expect(loadConfig({} as NodeJS.ProcessEnv).pdfEngine).toBe('tectonic');
    expect(loadConfig({ PDF_ENGINE: 'latex' } as NodeJS.ProcessEnv).pdfEngine).toBe('tectonic');
    // Em produção (imagem Docker) o padrão é o pdflatex do TeX Live.
    expect(loadConfig({ NODE_ENV: 'production' } as NodeJS.ProcessEnv).pdfEngine).toBe('pdflatex');
  });

  it.skipIf(!hasPandoc)('no modelo ABNT o .tex separa pdflatex de XeTeX', async () => {
    const tex = await buildTex('dissertacao', makeProject('dissertacao'));
    const branches = preambleBranches(tex);

    expect(branches.pdftex).toContain('\\usepackage[T1]{fontenc}');
    expect(branches.pdftex).toContain('\\usepackage[utf8]{inputenc}');
    expect(branches.pdftex).toContain('\\usepackage{lmodern}');
    expect(branches.pdftex).toContain('\\usepackage{textcomp}');
    expect(branches.pdftex).not.toContain('\\usepackage{fontspec}');
    expect(branches.pdftex).not.toContain('\\usepackage{unicode-math}');

    expect(branches.other).toContain('\\usepackage{fontspec}');
    expect(branches.other).toContain('\\usepackage{unicode-math}');
    expect(branches.other).not.toContain('[T1]{fontenc}');
  }, timeout);

  it.skipIf(!hasPandoc)('no artigo SBC o pdflatex usa Times (mathptmx)', async () => {
    const project = makeProject('artigo', { stage: 'sbc' });
    const tex = await buildTex('artigo-sbc', project);
    const branches = preambleBranches(tex);

    expect(tex).toContain('\\usepackage{mathptmx}');
    expect(branches.pdftex).toContain('\\usepackage[T1]{fontenc}');
    expect(branches.pdftex).toContain('\\usepackage[utf8]{inputenc}');
    expect(branches.pdftex).toContain('\\usepackage{textcomp}');
    expect(branches.pdftex).not.toContain('\\usepackage{fontspec}');
  }, timeout);

  it.skipIf(!hasPandoc)('no artigo IEEE o pdflatex usa T1 e entrada UTF-8', async () => {
    const project = makeProject('artigo', { stage: 'ieee' });
    const tex = await buildTex('artigo-ieee', project);
    const branches = preambleBranches(tex);

    expect(tex).toContain('\\documentclass[conference]{IEEEtran}');
    expect(branches.pdftex).toContain('\\usepackage[T1]{fontenc}');
    expect(branches.pdftex).toContain('\\usepackage[utf8]{inputenc}');
    expect(branches.pdftex).toContain('\\usepackage{textcomp}');
    expect(branches.pdftex).not.toContain('\\usepackage{fontspec}');
  }, timeout);

  it.skipIf(!hasPandoc)('mapeia os caracteres Unicode acadêmicos no pdflatex', async () => {
    const tex = await buildTex('dissertacao-unicode', makeProject('dissertacao'));
    const { pdftex } = preambleBranches(tex);

    const esperados = [
      '00B0', // °
      '00B1', // ±
      '00B5', // µ
      '00D7', // ×
      '00F7', // ÷
      '2013', // –
      '2014', // —
      '2018', // ‘
      '2019', // ’
      '201C', // “
      '201D', // ”
      '2026', // …
      '2190', // ←
      '2192', // →
      '221E', // ∞
      '2260', // ≠
      '2264', // ≤
      '2265', // ≥
      '2208', // ∈
      '03B1', // α
      '03C9', // ω
      '0393', // Γ
      '03A9', // Ω
    ];

    for (const codigo of esperados) {
      expect(pdftex).toContain(`\\DeclareUnicodeCharacter{${codigo}}`);
    }

    // Nenhuma declaração pode cair no ramo do XeTeX (onde o comando não existe).
    expect(preambleBranches(tex).other).not.toContain('DeclareUnicodeCharacter');
  }, timeout);

  it.skipIf(!hasPandoc)('registra o motor pdflatex e falha de forma amigável quando ele falta', async () => {
    const config = makeConfig('pdflatex');
    const workDir = path.join(tempRoot, 'motor-pdflatex');
    const result = await compileProject({
      project: makeProject('artigo'),
      chapters: [makeChapter('Introdução')],
      images: [],
      bib: [],
      workDir,
      config,
    });

    const log = await readFile(path.join(workDir, 'build.log'), 'utf8');
    expect(log).toContain('--pdf-engine=pdflatex');

    if (!result.ok) {
      // Sem pdflatex instalado, a mensagem continua sendo a de motor ausente.
      expect(result.message).toContain('motor de PDF');
    }
  }, timeout);
});

describe('sobrescritos e subscritos Unicode no pdflatex', () => {
  it.each(['academic.latex', 'artigo-ieee.latex', 'artigo-sbc.latex', 'rascunho.latex'])(
    '%s mapeia min⁻¹, H₂O e afins no ramo do pdflatex',
    async (template) => {
      const source = await readFile(path.join(templatesDir, template), 'utf8');
      const pdftex = source.slice(source.indexOf('\\ifPDFTeX'), source.indexOf('\\else', source.indexOf('\\ifPDFTeX')));
      expect(pdftex).toContain('\\DeclareUnicodeCharacter{207B}{\\textsuperscript{\\ensuremath{-}}}');
      expect(pdftex).toContain('\\DeclareUnicodeCharacter{2082}{\\textsubscript{2}}');
      for (const code of ['2070', '2074', '2079', '207A', '207F', '2080', '2089', '208B']) {
        expect(pdftex).toContain(`\\DeclareUnicodeCharacter{${code}}`);
      }
    },
  );
});

describe('mensagens de erro do pdflatex', () => {
  it('explica um caractere sem representação no motor', () => {
    const message = friendlyCompileError({
      log: [
        '! Package inputenc Error: Unicode character 😀 (U+1F600)',
        '(inputenc)                not set up for use with LaTeX.',
      ].join('\n'),
      timedOut: false,
      spawnFailed: false,
      stage: 'pdf',
    });

    expect(message).toContain('não pôde ser representado');
    expect(message).toContain('caractere comum');
  });

  it('aponta o motor ausente citando o pdflatex', () => {
    const message = friendlyCompileError({
      log: "'pdflatex' not found. Please select a different --pdf-engine",
      timedOut: false,
      spawnFailed: true,
      tool: 'engine',
      stage: 'pdf',
    });

    expect(message).toContain('motor de PDF');
    expect(message).toContain('pdflatex');
  });
});

// ---------------------------------------------------------------------------
// Dados e utilidades
// ---------------------------------------------------------------------------

type SettingsOverrides = Partial<Omit<DocumentSettings, 'info' | 'elements'>> & {
  stage?: 'sbc' | 'ieee';
};

function makeProject(template: 'dissertacao' | 'artigo', overrides: SettingsOverrides = {}): Project {
  const settings = defaultSettings(template, 'Documento de verificação');
  const { stage, ...rest } = overrides;

  const next: DocumentSettings = {
    ...settings,
    ...rest,
    ...(stage === 'sbc' ? { articleLayout: 'sbc' as const, citationStyle: 'abnt' as const } : {}),
    ...(stage === 'ieee' ? { articleLayout: 'ieee' as const, citationStyle: 'ieee' as const } : {}),
    info: {
      ...settings.info,
      title: 'Documento de verificação',
      authors: ['Ana Silva'],
      year: '2026',
    },
    elements: {
      ...settings.elements,
      cover: false,
      titlePage: false,
      listOfFigures: false,
      listOfTables: false,
      toc: false,
      abstract: false,
    },
  };

  return {
    id: `proj-${stage ?? template}`,
    title: next.info.title,
    template,
    role: 'owner',
    ownerName: 'Ana Silva',
    updatedAt: '2026-01-01T00:00:00.000Z',
    createdAt: '2026-01-01T00:00:00.000Z',
    settings: next,
  };
}

function makeChapter(title: string): Chapter {
  const content: ChapterContent = {
    type: 'doc',
    content: [
      { type: 'heading', attrs: { level: 1 }, content: [{ type: 'text', text: title }] },
      {
        type: 'paragraph',
        content: [{ type: 'text', text: 'Texto com aspas “curvas” e símbolos ≤ ≥ α.' }],
      },
    ],
  };

  return {
    id: 'ch-1',
    projectId: 'proj-1',
    title,
    kind: 'chapter',
    position: 1,
    included: true,
    wordGoal: null,
    notes: '',
    content,
    updatedAt: '2026-01-01T00:00:00.000Z',
  };
}

function makeConfig(engine: CompilerConfig['pdfEngine']): CompilerConfig {
  return {
    pandocBin,
    pdfEngine: engine,
    tectonicBin,
    templatesDir,
    timeoutMs: timeout,
  };
}

/** Gera o `.tex` de um projeto com `PDF_ENGINE=pdflatex` e devolve o conteúdo. */
async function buildTex(name: string, project: Project): Promise<string> {
  const workDir = path.join(tempRoot, name);
  const result = await compileProject({
    project,
    chapters: [makeChapter('Introdução')],
    images: [],
    bib: [],
    workDir,
    config: makeConfig('pdflatex'),
  });

  // O `.tex` é gravado antes da etapa do PDF; a ausência do pdflatex não o apaga.
  if (result.ok === false && !existsSync(path.join(workDir, 'build.tex'))) {
    throw new Error(`O .tex não foi gerado: ${result.message}`);
  }

  return readFile(path.join(workDir, 'build.tex'), 'utf8');
}

/** Separa o preâmbulo nos ramos `\ifPDFTeX ... \else ... \fi`. */
function preambleBranches(tex: string): { pdftex: string; other: string } {
  const start = tex.indexOf('\\ifPDFTeX');
  if (start < 0) throw new Error('O template não usa \\ifPDFTeX.');

  const elseIndex = tex.indexOf('\\else', start);
  if (elseIndex < 0) throw new Error('O ramo do \\ifPDFTeX não tem \\else.');

  const fiIndex = tex.indexOf('\\fi', elseIndex);
  if (fiIndex < 0) throw new Error('O ramo do \\ifPDFTeX não foi fechado.');

  return {
    pdftex: tex.slice(start, elseIndex),
    other: tex.slice(elseIndex, fiIndex),
  };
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
