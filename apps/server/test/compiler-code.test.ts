/**
 * Blocos de código: tema do realce, templates e compilação real.
 *
 * Os testes de compilação usam o Pandoc e o Tectonic locais (PANDOC_BIN e
 * TECTONIC_BIN) e são pulados quando as ferramentas não estão disponíveis. O
 * pdflatex não existe fora da imagem Docker: o que os templates precisam para
 * ele (pacotes, macros de realce e caracteres Unicode) é verificado no
 * conteúdo dos arquivos e no `.tex` gerado.
 */
import { execFile, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import {
  CODE_THEMES,
  defaultSettings,
  type BibEntry,
  type Chapter,
  type ChapterContent,
  type DocNode,
  type DocumentSettings,
  type ImageAsset,
  type Project,
  type TemplateId,
} from '@editmytex/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import {
  GRAY_THEME_FILE,
  highlightStyleArgument,
  highlightStyleValue,
  themeNeedsFile,
} from '../src/compiler/highlight.js';
import { compileProject } from '../src/compiler/index.js';
import { exportDocx, exportZip } from '../src/compiler/export.js';
import type { CompilerConfig } from '../src/compiler/types.js';

const execFileAsync = promisify(execFile);

const repoRoot = fileURLToPath(new URL('../../..', import.meta.url));
const templatesDir = path.join(repoRoot, 'templates');
const pandocBin = resolveBinary('PANDOC_BIN', path.join(repoRoot, '.tools', 'bin', 'pandoc'));
const tectonicBin = resolveBinary('TECTONIC_BIN', path.join(repoRoot, '.tools', 'bin', 'tectonic'));
const hasTools = binaryAvailable(pandocBin) && binaryAvailable(tectonicBin);
const hasPdftotext = spawnSync('pdftotext', ['-v']).error === undefined;
const hasUnzip = spawnSync('unzip', ['-v']).error === undefined;
const compileTimeout = 300_000;

let tempRoot = '';
let chapterCounter = 0;

beforeAll(async () => {
  tempRoot = await mkdtemp(
    path.join(tmpdir(), 'editmytex-codigo-'),
  );
});

afterAll(async () => {
  if (!tempRoot) return;
  if (process.env.EDITMYTEX_KEEP_TEST_BUILD) return;
  await rm(tempRoot, { recursive: true, force: true });
});

// ---------------------------------------------------------------------------
// Conteúdo de teste
// ---------------------------------------------------------------------------

/** Linha mais longa que a coluna, para conferir a quebra de linha. */
const LONG_LINE =
  'resultado = processar(entrada_com_um_nome_bem_longo, parametro_adicional, opcao_de_configuracao, limite_superior, 2026)';

const PYTHON_LINES = [
  'import re',
  '# acentos: ação, coração, “aspas” — travessão',
  'padrao = re.compile(r"\\d{2,}\\s+")  # C:\\pasta\\arquivo',
  'texto = "```"',
  LONG_LINE,
];

const SQL_LINES = [
  'SELECT autor, COUNT(*) AS total',
  'FROM referencia',
  'WHERE ano >= 2020',
  'ORDER BY total DESC;',
];

const PLAIN_LINES = [
  'saída do programa: "concluído" — tempo total de 12,4 s',
  'resultado = processar(entrada_com_um_nome_bem_longo, parametro_adicional, opcao_de_configuracao, limite_superior)',
];

function codeDoc(): ChapterContent {
  return {
    type: 'doc',
    content: [
      codeBlock('python', PYTHON_LINES, true),
      {
        type: 'paragraph',
        content: [{ type: 'text', text: 'Consulta SQL:' }],
      },
      codeBlock('sql', SQL_LINES, false),
      {
        type: 'paragraph',
        content: [{ type: 'text', text: 'Saída do programa, sem linguagem:' }],
      },
      codeBlock(null, PLAIN_LINES, false),
    ],
  };
}

function codeBlock(
  language: string | null,
  lines: string[],
  lineNumbers: boolean,
): DocNode {
  return {
    type: 'codeBlock',
    attrs: { language, lineNumbers },
    content: [{ type: 'text', text: lines.join('\n') }],
  };
}

function makeChapter(title: string, content: ChapterContent): Chapter {
  chapterCounter += 1;
  return {
    id: `codigo-${chapterCounter}`,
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

function makeProject(template: TemplateId, overrides: Partial<DocumentSettings> = {}): Project {
  const base = defaultSettings(template, 'Documento com código');
  return {
    id: 'proj-1',
    title: base.info.title,
    template,
    role: 'owner',
    ownerName: 'Ana Silva',
    updatedAt: '2026-01-01T00:00:00.000Z',
    createdAt: '2026-01-01T00:00:00.000Z',
    settings: { ...base, ...overrides },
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

async function compile(
  project: Project,
  name: string,
): Promise<{ workDir: string; pdfPath: string }> {
  const workDir = path.join(tempRoot, name);
  const result = await compileProject({
    project,
    chapters: [makeChapter('Blocos de código', codeDoc())],
    images: [] as (ImageAsset & { path: string })[],
    bib: [] as BibEntry[],
    workDir,
    config: makeConfig(),
  });

  if (!result.ok) throw new Error(result.message);
  return { workDir, pdfPath: result.pdfPath };
}

async function extractText(pdfPath: string): Promise<string> {
  const { stdout } = await execFileAsync('pdftotext', ['-layout', pdfPath, '-'], {
    maxBuffer: 32 * 1024 * 1024,
    encoding: 'utf8',
  });
  return stdout;
}

// ---------------------------------------------------------------------------
// Argumento do Pandoc e tema próprio
// ---------------------------------------------------------------------------

describe('tema dos blocos de código — argumento do Pandoc', () => {
  it('usa os estilos do Pandoc pelo nome', () => {
    for (const theme of ['monochrome', 'pygments', 'tango', 'kate', 'haddock'] as const) {
      expect(highlightStyleArgument(theme, templatesDir)).toBe(`--highlight-style=${theme}`);
    }
  });

  it('aponta para o arquivo do tema de tons de cinza', () => {
    const expected = path.join(templatesDir, GRAY_THEME_FILE);
    expect(highlightStyleValue('gray', templatesDir)).toBe(expected);
    expect(highlightStyleArgument('gray', templatesDir)).toBe(`--highlight-style=${expected}`);
    expect(themeNeedsFile('gray')).toBe(true);
    expect(themeNeedsFile('tango')).toBe(false);
    expect(existsSync(expected)).toBe(true);
  });

  it('cai em preto e branco quando o campo falta ou é inválido (projetos antigos)', () => {
    expect(highlightStyleArgument(undefined, templatesDir)).toBe('--highlight-style=monochrome');
    expect(highlightStyleArgument(null, templatesDir)).toBe('--highlight-style=monochrome');
    expect(highlightStyleArgument('preto', templatesDir)).toBe('--highlight-style=monochrome');
  });
});

describe('tema dos blocos de código — tema de tons de cinza', () => {
  it('é um tema válido do Pandoc, todo em tons de cinza', async () => {
    const raw = await readFile(path.join(templatesDir, GRAY_THEME_FILE), 'utf8');
    const theme = JSON.parse(raw) as {
      'background-color': string | null;
      'text-styles': Record<string, { 'text-color': string | null }>;
    };

    expect(Object.keys(theme['text-styles']).length).toBeGreaterThanOrEqual(20);
    expect(theme['text-styles'].Keyword?.['text-color']).toBe('#000000');
    expect(theme['text-styles'].Comment?.['text-color']).toBe('#7a7a7a');

    const colors = [
      theme['background-color'],
      ...Object.values(theme['text-styles']).map((style) => style['text-color']),
    ].filter((color): color is string => typeof color === 'string');

    expect(colors.length).toBeGreaterThan(10);
    for (const color of colors) {
      const match = /^#([0-9a-f]{6})$/i.exec(color);
      expect(match, color).not.toBeNull();
      const hex = match![1]!;
      const channels = [hex.slice(0, 2), hex.slice(2, 4), hex.slice(4, 6)];
      // Cinza puro: os três canais iguais.
      expect(new Set(channels).size, color).toBe(1);
    }

    // Fundo cinza bem claro: o bloco não fica branco no PDF.
    const background = theme['background-color']!;
    expect(background).toBe('#f8f8f8');
  });
});

// ---------------------------------------------------------------------------
// Templates
// ---------------------------------------------------------------------------

describe('templates — macros do realce', () => {
  const files = ['academic.latex', 'artigo-sbc.latex', 'artigo-ieee.latex', 'rascunho.latex'];

  for (const file of files) {
    it(`${file} inclui as macros e os ajustes dos blocos de código`, async () => {
      const template = await readFile(path.join(templatesDir, file), 'utf8');

      expect(template).toContain('$if(highlighting-macros)$');
      expect(template).toContain('$highlighting-macros$');
      // Pacotes exigidos pelo Pandoc e pela quebra de linha.
      expect(template).toContain('\\usepackage{fancyvrb}');
      expect(template).toContain('\\usepackage{framed}');
      expect(template).toContain('fvextra.sty');
      // Fundo cinza bem claro, fonte menor e linhas longas dentro da margem.
      expect(template).toContain('\\definecolor{shadecolor}{RGB}{248,248,248}');
      expect(template).toContain('fontsize=\\small');
      expect(template).toContain('breaklines=true');
      // Números de linha pequenos à esquerda.
      expect(template).toContain('\\renewcommand{\\theFancyVerbLine}');
      // Blocos sem linguagem (verbatim) com a mesma fonte e a mesma quebra.
      expect(template).toContain('\\RecustomVerbatimEnvironment{verbatim}');
      // Código sempre em espaço simples, qualquer que seja o espaçamento do
      // documento: no Verbatim (com e sem fvextra), no Highlighting e no fvset.
      // O comentário do template também cita a chave; a contagem ignora
      // comentários para não aceitar só a documentação.
      const code = template
        .split('\n')
        .filter((line) => !line.trimStart().startsWith('%'))
        .join('\n');
      expect((code.match(/baselinestretch=1/g) ?? []).length).toBe(5);
      expect(code).toContain('\\fvset{numbersep=5pt,baselinestretch=1}');
      expect(code).toContain('\\RecustomVerbatimEnvironment{verbatim}{Verbatim}{fontsize=\\small,baselinestretch=1');
      expect(code).toContain('fontsize=\\small,baselinestretch=1,breaklines=true');
      // O grupo em volta de Shaded isola o espaçamento do bloco.
      expect(code).toContain('\\begingroup\\linespread{1}\\selectfont');
      expect(code).toContain('\\end{snugshade}\\endgroup');
      // Caracteres Unicode comuns em código sob pdflatex.
      expect(template).toContain('\\DeclareUnicodeCharacter{00A0}');
      expect(template).toContain('\\DeclareUnicodeCharacter{2010}');
    });
  }
});

// ---------------------------------------------------------------------------
// Compilação real, um PDF por tema
// ---------------------------------------------------------------------------

describe('compilação — bloco de código em cada tema', () => {
  for (const theme of CODE_THEMES) {
    it.skipIf(!hasTools || !hasPdftotext)(`gera o PDF com o tema ${theme}`, async () => {
      const project = makeProject('dissertacao', { codeTheme: theme });
      const { workDir, pdfPath } = await compile(project, `tema-${theme}`);
      const text = await extractText(pdfPath);
      // O Pandoc separa os tokens do realce com espaços; o texto corrido é a
      // forma confiável de conferir o conteúdo.
      const flat = text.replace(/\s+/g, ' ');

      // O código sai no PDF, com acentos e sem os caracteres de controle do Markdown.
      expect(flat).toContain('import re');
      expect(flat).toContain('ação, coração');
      expect(flat).toContain('padrao');
      expect(flat).toContain('texto');
      expect(flat).toContain('SELECT autor');
      expect(flat).toContain('ORDER BY total DESC;');
      expect(flat).toContain('saída do programa');

      // A linha longa quebrou em vez de estourar a margem.
      expect(flat).toContain('entrada_com_um_nome_bem_longo');
      expect(flat).toContain('limite_superior');

      // Linhas enumeradas à esquerda do bloco Python.
      expect(text).toMatch(/^\s*1\s+import\s+re/m);
      expect(text).toMatch(/^\s*2\s+#\s+acentos/m);
      expect(text).toMatch(/^\s*5\s+resultado/m);
      // O bloco SQL não é numerado.
      expect(text).not.toMatch(/^\s*1\s+SELECT autor/m);

      // O tema escolhido chegou ao Pandoc e ao .tex gerado.
      const log = await readFile(path.join(workDir, 'build.log'), 'utf8');
      const expectedStyle = highlightStyleValue(theme, templatesDir);
      expect(log).toContain(`--highlight-style=${expectedStyle}`);

      const tex = await readFile(path.join(workDir, 'build.tex'), 'utf8');
      expect(tex).toContain('\\begin{Highlighting}[numbers=left,,]');
      expect(tex).toContain('\\begin{Shaded}');

      const keyword = /\\newcommand\{\\KeywordTok\}\[1\]\{([^\n]*)\}/.exec(tex)?.[1] ?? '';
      const comment = /\\newcommand\{\\CommentTok\}\[1\]\{([^\n]*)\}/.exec(tex)?.[1] ?? '';

      if (theme === 'monochrome') {
        // Preto e branco: negrito e itálico, sem cor nenhuma.
        expect(keyword).toContain('\\textbf{#1}');
        expect(keyword).not.toContain('textcolor');
        expect(comment).toContain('\\textit{#1}');
        expect(comment).not.toContain('textcolor');
      } else if (theme === 'gray') {
        // Cinza puro: canais iguais em todas as cores do realce.
        expect(keyword).toContain('\\textbf{#1}');
        expect(comment).toContain('\\textit{#1}');
        for (const snippet of [keyword, comment]) {
          const colors = [...snippet.matchAll(/rgb\]\{([0-9.,]+)\}/g)].map((match) => match[1]!);
          expect(colors.length).toBeGreaterThan(0);
          for (const color of colors) {
            expect(new Set(color.split(',')).size, color).toBe(1);
          }
        }
      } else {
        // Temas coloridos: pelo menos uma cor com canais diferentes.
        const colored = [...tex.matchAll(/rgb\]\{([0-9.,]+)\}/g)]
          .map((match) => match[1]!)
          .some((color) => new Set(color.split(',')).size > 1);
        expect(colored).toBe(true);
      }
    }, compileTimeout);
  }
});

describe('compilação — bloco sem linguagem', () => {
  it.skipIf(!hasTools || !hasPdftotext)(
    'sai no mesmo ambiente e com o mesmo fundo dos demais blocos',
    async () => {
      const project = makeProject('dissertacao', { codeTheme: 'gray' });
      const { workDir, pdfPath } = await compile(project, 'sem-linguagem');
      const tex = await readFile(path.join(workDir, 'build.tex'), 'utf8');

      // Nada de `verbatim` para o texto simples: o bloco entra em Shaded/
      // Highlighting, como os blocos com linguagem.
      expect(tex).not.toContain('\\begin{verbatim}');
      expect((tex.match(/\\begin\{Shaded\}/g) ?? []).length).toBe(3);
      expect((tex.match(/\\begin\{Highlighting\}/g) ?? []).length).toBe(3);

      // O texto do bloco simples é um NormalTok, sem cor de sintaxe, e está
      // dentro dos dois ambientes (fundo cinza, fonte menor, quebra de linha).
      const position = tex.indexOf('saída do programa');
      expect(position).toBeGreaterThan(-1);
      expect(tex.indexOf('\\begin{Highlighting}', position)).toBe(-1);
      expect(tex.lastIndexOf('\\begin{Highlighting}', position)).toBeGreaterThan(-1);
      expect(tex.lastIndexOf('\\begin{Shaded}', position)).toBeGreaterThan(-1);
      expect(tex).toContain('\\NormalTok{saída do programa');

      // O fundo vem do template e o código chega ao PDF.
      expect(tex).toContain('\\definecolor{shadecolor}{RGB}{248,248,248}');
      const text = (await extractText(pdfPath)).replace(/\s+/g, ' ');
      expect(text).toContain('saída do programa');
      expect(text).toContain('import re');
    },
    compileTimeout,
  );
});

describe('compilação — tema gray sem o arquivo instalado', () => {
  it.skipIf(!hasTools || !hasPdftotext)('cai em preto e branco em vez de falhar', async () => {
    const partialDir = path.join(tempRoot, 'templates-parcial');
    await cp(templatesDir, partialDir, { recursive: true });
    await rm(path.join(partialDir, GRAY_THEME_FILE), { force: true });

    const project = makeProject('dissertacao', { codeTheme: 'gray' });
    const workDir = path.join(tempRoot, 'tema-gray-ausente');
    const result = await compileProject({
      project,
      chapters: [makeChapter('Blocos de código', codeDoc())],
      images: [],
      bib: [],
      workDir,
      config: { ...makeConfig(), templatesDir: partialDir },
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;

    const log = await readFile(path.join(workDir, 'build.log'), 'utf8');
    expect(log).toContain('usando monochrome');
    expect(log).toContain('--highlight-style=monochrome');

    // O PDF sai (em preto e branco) com o código e as linhas numeradas.
    const text = await extractText(result.pdfPath);
    expect(text.replace(/\s+/g, ' ')).toContain('import re');
    expect(text).toMatch(/^\s*1\s+import\s+re/m);
  }, compileTimeout);
});

describe('compilação — blocos de código nos leiautes SBC e IEEE', () => {  for (const layout of ['sbc', 'ieee'] as const) {
    it.skipIf(!hasTools || !hasPdftotext)(`gera o PDF do artigo ${layout} com o bloco`, async () => {
      const project = makeProject('artigo', { articleLayout: layout, codeTheme: 'gray' });
      const { pdfPath } = await compile(project, `layout-${layout}`);
      const text = await extractText(pdfPath);
      const flat = text.replace(/\s+/g, ' ');

      expect(flat).toContain('import re');
      expect(flat).toContain('SELECT autor');
      expect(flat).toContain('saída do programa');
      expect(text).toMatch(/^\s*1\s+import\s+re/m);
    }, compileTimeout);
  }
});

// ---------------------------------------------------------------------------
// Espaçamento das linhas do código
// ---------------------------------------------------------------------------

/**
 * Documento de medição: três linhas de texto comum seguidas (quebras
 * explícitas, para o espaçamento do parágrafo não entrar na conta), o bloco
 * com realce e números de linha, o bloco sem linguagem e mais duas linhas de
 * texto no fim (para conferir que o espaçamento do documento volta). Cada linha
 * começa por uma palavra única, localizada no PDF.
 */
function spacingDoc(): ChapterContent {
  return {
    type: 'doc',
    content: [
      {
        type: 'paragraph',
        content: [
          { type: 'text', text: 'AlfaLinha de medição' },
          { type: 'hardBreak' },
          { type: 'text', text: 'BetaLinha de medição' },
          { type: 'hardBreak' },
          { type: 'text', text: 'GamaLinha de medição' },
        ],
      },
      codeBlock('python', ['import re', 'padrao = 1', 'texto = 2'], true),
      codeBlock(null, ['DeltaLinha da saída', 'EpsilonLinha da saída'], false),
      {
        type: 'paragraph',
        content: [
          { type: 'text', text: 'OmegaLinha depois do bloco' },
          { type: 'hardBreak' },
          { type: 'text', text: 'SigmaLinha depois do bloco' },
        ],
      },
    ],
  };
}

const SPACING_TEXT_LINES = ['AlfaLinha', 'BetaLinha', 'GamaLinha'];
const SPACING_CODE_LINES = ['import', 'padrao', 'texto'];
const SPACING_PLAIN_LINES = ['DeltaLinha', 'EpsilonLinha'];
const SPACING_AFTER_LINES = ['OmegaLinha', 'SigmaLinha'];

describe('compilação — espaçamento do código no template acadêmico', () => {
  // Referência de espaço simples: o mesmo documento com o texto em 1,0.
  let single: LineSpacingMetrics | null = null;

  beforeAll(async () => {
    if (!hasTools || !hasPdftotext) return;
    single = await compileSpacing('espaco-1', makeProject('dissertacao', { lineSpacing: 1 }), 'full');
  }, compileTimeout);

  for (const lineSpacing of [1.5, 2] as const) {
    it.skipIf(!hasTools || !hasPdftotext)(
      `mantém o código em espaço simples com o documento em ${String(lineSpacing).replace('.', ',')}`,
      async () => {
        expect(single).not.toBeNull();
        const reference = single!;
        const metrics = await compileSpacing(
          `espaco-${lineSpacing}`,
          makeProject('dissertacao', { lineSpacing }),
          'full',
        );

        // O texto comum está mesmo no espaçamento pedido...
        expect(metrics.textGap).toBeGreaterThan(reference.textGap + 4);
        // ...e o código não o acompanha: fica bem abaixo do texto e no mesmo
        // passo do espaço simples.
        expect(metrics.codeGap).toBeLessThan(metrics.textGap * 0.75);
        expect(Math.abs(metrics.codeGap - reference.codeGap)).toBeLessThanOrEqual(0.5);
        // O bloco sem linguagem (.editmytex-plain) segue a mesma regra.
        expect(metrics.plainGap).toBeLessThan(metrics.textGap * 0.75);
        expect(Math.abs(metrics.plainGap - reference.plainGap)).toBeLessThanOrEqual(0.5);
        // Os números continuam na mesma linha do código e no mesmo passo.
        for (const offset of metrics.numberOffsets) expect(offset).toBeLessThan(1.5);
        expect(Math.abs(metrics.numberGap - metrics.codeGap)).toBeLessThanOrEqual(0.3);
        // O espaçamento do documento volta depois do bloco de código.
        expect(Math.abs(metrics.afterGap - metrics.textGap)).toBeLessThanOrEqual(0.3);
      },
      compileTimeout,
    );
  }
});

describe('compilação — espaçamento do código nos demais leiautes', () => {
  const cases = [
    {
      label: 'artigo SBC',
      name: 'sbc',
      mode: 'full' as const,
      project: () => makeProject('artigo', { articleLayout: 'sbc' as const, lineSpacing: 2 }),
    },
    {
      label: 'artigo IEEE',
      name: 'ieee',
      mode: 'full' as const,
      project: () => makeProject('artigo', { articleLayout: 'ieee' as const, lineSpacing: 2 }),
    },
    {
      label: 'rascunho',
      name: 'rascunho',
      mode: 'draft' as const,
      project: () => makeProject('dissertacao', { lineSpacing: 2 }),
    },
  ];

  for (const item of cases) {
    it.skipIf(!hasTools || !hasPdftotext)(
      `mantém o código em espaço simples no ${item.label} com o documento em 2,0`,
      async () => {
        const project = item.project();
        const single = await compileSpacing(`espaco-${item.name}`, project, item.mode);
        // SBC, IEEE e rascunho seguem o espaço simples do modelo. Para provar
        // que o bloco de código não acompanha o espaçamento do documento, o
        // teste injeta \linespread{2} numa cópia do template.
        const spreadDir = await spreadTemplatesDir(2, `templates-espaco-${item.name}`);
        const spread = await compileSpacing(
          `espaco-${item.name}-2`,
          project,
          item.mode,
          spreadDir,
        );

        // O texto comum ficou mesmo em 2,0...
        expect(spread.textGap).toBeGreaterThan(single.textGap + 4);
        // ...e o código não o acompanha: fica em espaço simples, no mesmo passo
        // do documento sem a injeção.
        expect(spread.codeGap).toBeLessThan(spread.textGap * 0.75);
        expect(Math.abs(spread.codeGap - single.codeGap)).toBeLessThanOrEqual(0.5);
        expect(spread.plainGap).toBeLessThan(spread.textGap * 0.75);
        expect(Math.abs(spread.plainGap - single.plainGap)).toBeLessThanOrEqual(0.5);
        // Os números continuam na mesma linha do código.
        for (const offset of spread.numberOffsets) expect(offset).toBeLessThan(1.5);
        // O espaçamento injetado volta depois do bloco de código.
        expect(Math.abs(spread.afterGap - spread.textGap)).toBeLessThanOrEqual(0.3);
      },
      compileTimeout * 2,
    );
  }
});

// ---------------------------------------------------------------------------
// Leitura do PDF: palavras com a caixa (xMin, yMin, xMax, yMax)
// ---------------------------------------------------------------------------

interface WordBox {
  text: string;
  xMin: number;
  yMin: number;
  xMax: number;
  yMax: number;
}

interface LineSpacingMetrics {
  /** Distância vertical entre duas linhas consecutivas do texto comum. */
  textGap: number;
  /** Distância entre duas linhas consecutivas do bloco com realce e números. */
  codeGap: number;
  /** Distância entre duas linhas consecutivas do bloco sem linguagem. */
  plainGap: number;
  /** Distância entre linhas do texto comum depois do bloco (o espaçamento volta). */
  afterGap: number;
  /** Diferença entre a base do número e a base da linha de código. */
  numberOffsets: number[];
  /** Distância entre os números de duas linhas consecutivas. */
  numberGap: number;
}

const BBOX_WORD_PATTERN =
  /<word xMin="([\d.-]+)" yMin="([\d.-]+)" xMax="([\d.-]+)" yMax="([\d.-]+)">([\s\S]*?)<\/word>/g;

async function readWordBoxes(pdfPath: string): Promise<WordBox[]> {
  const { stdout } = await execFileAsync('pdftotext', ['-bbox', pdfPath, '-'], {
    maxBuffer: 64 * 1024 * 1024,
    encoding: 'utf8',
  });

  return [...stdout.matchAll(BBOX_WORD_PATTERN)].map((match) => ({
    text: decodeBbox(match[5] ?? ''),
    xMin: Number(match[1]),
    yMin: Number(match[2]),
    xMax: Number(match[3]),
    yMax: Number(match[4]),
  }));
}

function decodeBbox(value: string): string {
  return value
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&');
}

/** A única palavra com esse texto no PDF (o documento de medição garante isso). */
function findWordBox(words: WordBox[], text: string): WordBox {
  const found = words.filter((word) => word.text === text);
  if (found.length !== 1) {
    throw new Error(`Palavra "${text}" encontrada ${found.length} vez(es) no PDF; esperava uma.`);
  }
  return found[0]!;
}

/** Distância média entre as linhas cujo primeiro termo é cada um dos nomes. */
function lineGap(words: WordBox[], names: string[]): number {
  const tops = names.map((name) => findWordBox(words, name).yMin).sort((a, b) => a - b);
  return (tops[tops.length - 1]! - tops[0]!) / (tops.length - 1);
}

/** Números de linha do bloco: à esquerda do código e na altura da linha. */
function lineNumbers(words: WordBox[], codeLines: WordBox[]): WordBox[] {
  return codeLines.map((line) => {
    const number = words
      .filter((word) => /^\d+$/.test(word.text))
      .filter((word) => word.xMax < line.xMin && Math.abs(word.yMin - line.yMin) < 4)
      .sort((a, b) => Math.abs(a.yMin - line.yMin) - Math.abs(b.yMin - line.yMin))[0];
    if (!number) throw new Error(`Número da linha "${line.text}" não encontrado no PDF.`);
    return number;
  });
}

async function spacingMetrics(pdfPath: string): Promise<LineSpacingMetrics> {
  const words = await readWordBoxes(pdfPath);
  const codeLines = SPACING_CODE_LINES.map((name) => findWordBox(words, name));
  const numbers = lineNumbers(words, codeLines);
  const numberTops = numbers.map((number) => number.yMin).sort((a, b) => a - b);

  return {
    textGap: lineGap(words, SPACING_TEXT_LINES),
    codeGap: lineGap(words, SPACING_CODE_LINES),
    plainGap: lineGap(words, SPACING_PLAIN_LINES),
    afterGap: lineGap(words, SPACING_AFTER_LINES),
    numberOffsets: numbers.map((number, index) => Math.abs(number.yMax - codeLines[index]!.yMax)),
    numberGap: (numberTops[numberTops.length - 1]! - numberTops[0]!) / (numberTops.length - 1),
  };
}

async function compileSpacing(
  name: string,
  project: Project,
  mode: 'full' | 'draft',
  templatesDirOverride?: string,
): Promise<LineSpacingMetrics> {
  const workDir = path.join(tempRoot, name);
  const config: CompilerConfig = templatesDirOverride
    ? { ...makeConfig(), templatesDir: templatesDirOverride }
    : makeConfig();
  const result = await compileProject({
    project,
    chapters: [makeChapter('Espaçamento', spacingDoc())],
    images: [],
    bib: [],
    workDir,
    config,
    mode,
  });

  if (!result.ok) throw new Error(result.message);
  return spacingMetrics(result.pdfPath);
}

/**
 * Cópia dos templates com `\linespread{...}` logo depois de `\begin{document}`.
 *
 * Os leiautes SBC, IEEE e rascunho não aplicam o espaçamento configurado no
 * documento; a injeção reproduz um documento espaçado neles para conferir que
 * o bloco de código continua em espaço simples.
 */
async function spreadTemplatesDir(lineSpacing: number, name: string): Promise<string> {
  const dir = path.join(tempRoot, name);
  await cp(templatesDir, dir, { recursive: true });

  for (const file of ['artigo-sbc.latex', 'artigo-ieee.latex', 'rascunho.latex']) {
    const filePath = path.join(dir, file);
    const template = await readFile(filePath, 'utf8');
    const marker = '\\begin{document}';
    if (!template.includes(marker)) throw new Error(`${file} não tem ${marker}.`);
    await writeFile(
      filePath,
      template.replace(marker, `${marker}\n\\linespread{${lineSpacing}}\\selectfont`),
      'utf8',
    );
  }

  return dir;
}

describe('exportação — bloco de código', () => {
  it.skipIf(!hasTools)('mantém a cerca e a classe no Markdown do .zip', async () => {
    const project = makeProject('dissertacao', { codeTheme: 'tango' });
    const workDir = path.join(tempRoot, 'zip');
    const result = await exportZip({
      project,
      chapters: [makeChapter('Blocos de código', codeDoc())],
      images: [],
      bib: [],
      workDir,
      config: makeConfig(),
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;

    const { stdout } = await execFileAsync('unzip', ['-p', result.filePath, 'chapters/01-blocos-de-codigo.md'], {
      encoding: 'utf8',
      maxBuffer: 16 * 1024 * 1024,
    });
    expect(stdout).toContain('```{.python .numberLines}');
    expect(stdout).toContain('```{.sql}');
    expect(stdout).toContain('texto = "```"');
  });

  it.skipIf(!hasTools || !hasUnzip)('leva o código para o .docx', async () => {
    const project = makeProject('dissertacao', { codeTheme: 'tango' });
    const workDir = path.join(tempRoot, 'docx');
    const result = await exportDocx({
      project,
      chapters: [makeChapter('Blocos de código', codeDoc())],
      images: [],
      bib: [],
      workDir,
      config: makeConfig(),
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;

    const { stdout } = await execFileAsync('unzip', ['-p', result.filePath, 'word/document.xml'], {
      encoding: 'utf8',
      maxBuffer: 16 * 1024 * 1024,
    });
    // No .docx cada token do realce vira um trecho próprio; o texto corrido é
    // o que se compara.
    const flat = stdout.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ');
    expect(flat).toContain('import re');
    expect(flat).toContain('SELECT autor');
    expect(flat).toContain('saída do programa');
  });
});

// ---------------------------------------------------------------------------
// Auxiliares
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
