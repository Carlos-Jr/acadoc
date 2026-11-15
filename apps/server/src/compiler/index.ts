import { execFile } from 'node:child_process';
import { mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import { toBibtex, type Chapter, type ChapterContent, type ImageAsset } from '@acadoc/shared';
import { buildChaptersMarkdown } from './chapters.js';
import { friendlyCompileError } from './errors.js';
import { prepareImages } from './images.js';
import { buildMetadata, metadataToYaml } from './metadata.js';
import type { CompileInput, CompileResult } from './types.js';

export type * from './types.js';

const execFileAsync = promisify(execFile);

const CSL_FILES = {
  abnt: 'associacao-brasileira-de-normas-tecnicas.csl',
  apa: 'apa.csl',
  ieee: 'ieee.csl',
} as const;

interface ExecOutcome {
  ok: boolean;
  stdout: string;
  stderr: string;
  timedOut: boolean;
  spawnFailed: boolean;
}

interface ExecOptions {
  cwd: string;
  timeoutMs: number;
}

interface ExecError extends Error {
  code?: string | number;
  killed?: boolean;
  signal?: string;
  stdout?: string;
  stderr?: string;
}

export async function compileProject(input: CompileInput): Promise<CompileResult> {
  const { project, chapters, images, bib, config } = input;
  const workDir = path.resolve(input.workDir);
  const logPath = path.join(workDir, 'build.log');
  let log = '';

  try {
    await mkdir(workDir, { recursive: true });
  } catch {
    return {
      ok: false,
      message: 'Não foi possível preparar o diretório de compilação. Tente novamente.',
      logPath: null,
    };
  }

  const flushLog = async (): Promise<void> => {
    try {
      await writeFile(logPath, log, 'utf8');
    } catch {
      // O log é auxiliar; uma falha ao gravá-lo não deve esconder o erro real.
    }
  };

  const fail = async (message: string): Promise<CompileResult> => {
    log += `\n${message}\n`;
    await flushLog();
    return { ok: false, message, logPath };
  };

  try {
    const missingFigure = findMissingFigure(chapters, images);
    if (missingFigure) {
      return await fail(
        `Imagem não encontrada no capítulo "${missingFigure.chapter}". Verifique o vínculo da figura e tente novamente.`,
      );
    }

    const prepared = await prepareImages(images, workDir);
    if (!prepared.ok) return await fail(prepared.message);

    const templatePath = path.join(config.templatesDir, 'academic.latex');
    if (!(await exists(templatePath))) {
      return await fail('O modelo do documento não foi encontrado. Verifique a instalação do Acadoc.');
    }

    const cslFile = CSL_FILES[project.settings.citationStyle] ?? CSL_FILES.abnt;
    const cslPath = path.join(config.templatesDir, 'csl', cslFile);
    const cslAvailable = await exists(cslPath);

    const markdownPath = path.join(workDir, 'chapters.md');
    const bibPath = path.join(workDir, 'refs.bib');
    const metadataPath = path.join(workDir, 'metadata.yaml');
    const texPath = path.join(workDir, 'build.tex');
    const pdfPath = path.join(workDir, 'build.pdf');

    const markdown = buildChaptersMarkdown(chapters, prepared.images);
    const bibtex = toBibtex(
      bib.map((entry) => ({ key: entry.key, type: entry.type, fields: entry.fields })),
    );
    const metadataYaml = metadataToYaml(buildMetadata(project));

    await Promise.all([
      writeFile(markdownPath, markdown, 'utf8'),
      writeFile(bibPath, bibtex, 'utf8'),
      writeFile(metadataPath, metadataYaml, 'utf8'),
    ]);

    await Promise.all([
      rm(texPath, { force: true }),
      rm(pdfPath, { force: true }),
    ]);

    const isArticle = project.settings.template === 'artigo';
    const commonArgs = [
      markdownPath,
      '--standalone',
      '--template', templatePath,
      '--metadata-file', metadataPath,
      '--citeproc',
      '--bibliography', bibPath,
      '--resource-path', `${workDir}${path.delimiter}${path.join(workDir, 'images')}`,
      '--top-level-division', isArticle ? 'section' : 'chapter',
    ];

    if (cslAvailable) commonArgs.push('--csl', cslPath);

    if (project.settings.elements.bibliography) {
      commonArgs.push('--metadata', 'reference-section-title=Referências');
    } else {
      commonArgs.push('--metadata', 'suppress-bibliography=true');
    }

    log += formatCommand(config.pandocBin, [...commonArgs, '--to', 'latex', '--output', texPath]);
    const texOutcome = await runProcess(
      config.pandocBin,
      [...commonArgs, '--to', 'latex', '--output', texPath],
      { cwd: workDir, timeoutMs: config.timeoutMs },
    );
    log += formatOutcome(texOutcome);
    await flushLog();

    if (!texOutcome.ok) {
      return await fail(friendlyCompileError({
        log: combinedOutput(texOutcome),
        timedOut: texOutcome.timedOut,
        spawnFailed: texOutcome.spawnFailed,
        tool: 'pandoc',
        stage: 'tex',
      }));
    }

    const engineArgs = [
      ...commonArgs,
      '--output', pdfPath,
      config.pdfEngine === 'tectonic'
        ? `--pdf-engine=${config.tectonicBin || 'tectonic'}`
        : '--pdf-engine=xelatex',
    ];

    log += formatCommand(config.pandocBin, engineArgs);
    const pdfOutcome = await runProcess(config.pandocBin, engineArgs, {
      cwd: workDir,
      timeoutMs: config.timeoutMs,
    });
    log += formatOutcome(pdfOutcome);
    await flushLog();

    if (!pdfOutcome.ok) {
      return await fail(friendlyCompileError({
        log: combinedOutput(pdfOutcome),
        timedOut: pdfOutcome.timedOut,
        spawnFailed: pdfOutcome.spawnFailed,
        tool: 'pandoc',
        stage: 'pdf',
        tex: await readTextIfExists(texPath),
      }));
    }

    if (!(await exists(pdfPath))) {
      return await fail('O PDF não foi gerado. Tente gerar novamente.');
    }

    const pdf = await readFile(pdfPath);
    if (pdf.subarray(0, 5).toString('latin1') !== '%PDF-') {
      return await fail('O arquivo gerado não é um PDF válido. Tente gerar novamente.');
    }

    log += `\nPDF gerado em ${pdfPath}\n`;
    await flushLog();
    return { ok: true, pdfPath };
  } catch (error) {
    log += `\n${error instanceof Error ? error.stack ?? error.message : String(error)}\n`;
    await flushLog();
    return {
      ok: false,
      message: 'Não foi possível preparar a compilação do documento. Tente novamente.',
      logPath,
    };
  }
}

// ---------------------------------------------------------------------------
// Processos externos
// ---------------------------------------------------------------------------

async function runProcess(binary: string, args: string[], options: ExecOptions): Promise<ExecOutcome> {
  try {
    const { stdout, stderr } = await execFileAsync(binary, args, {
      cwd: options.cwd,
      timeout: options.timeoutMs,
      maxBuffer: 64 * 1024 * 1024,
      encoding: 'utf8',
    });

    return {
      ok: true,
      stdout: String(stdout ?? ''),
      stderr: String(stderr ?? ''),
      timedOut: false,
      spawnFailed: false,
    };
  } catch (error) {
    const failure = error as ExecError;
    const code = failure.code;
    const signal = failure.signal;
    const spawnFailed = typeof code === 'string'
      && ['ENOENT', 'EACCES', 'ENOTDIR', 'EPERM'].includes(code);
    const timedOut = failure.killed === true || signal === 'SIGTERM' || signal === 'SIGKILL';

    return {
      ok: false,
      stdout: typeof failure.stdout === 'string' ? failure.stdout : '',
      stderr: typeof failure.stderr === 'string' ? failure.stderr : '',
      timedOut,
      spawnFailed,
    };
  }
}

function combinedOutput(outcome: ExecOutcome): string {
  return `${outcome.stdout}\n${outcome.stderr}`.trim();
}

function formatCommand(binary: string, args: string[]): string {
  return `\n$ ${[binary, ...args].map((part) => (/\s/.test(part) ? JSON.stringify(part) : part)).join(' ')}\n`;
}

function formatOutcome(outcome: ExecOutcome): string {
  const parts: string[] = [];
  if (outcome.stdout.trim()) parts.push(outcome.stdout.trim());
  if (outcome.stderr.trim()) parts.push(outcome.stderr.trim());
  if (!outcome.ok) parts.push(`[falhou${outcome.timedOut ? ' por tempo limite' : ''}]`);
  return `${parts.join('\n')}\n`;
}

// ---------------------------------------------------------------------------
// Utilidades
// ---------------------------------------------------------------------------

async function exists(filename: string): Promise<boolean> {
  try {
    await stat(filename);
    return true;
  } catch {
    return false;
  }
}

async function readTextIfExists(filename: string): Promise<string | undefined> {
  try {
    return await readFile(filename, 'utf8');
  } catch {
    return undefined;
  }
}

interface MissingFigure {
  chapter: string;
  imageId: string;
}

function findMissingFigure(
  chapters: Chapter[],
  images: ImageAsset[],
): MissingFigure | null {
  const ids = new Set(images.map((image) => image.id));

  for (const chapter of chapters) {
    const missing = findFigureInContent(chapter.content, ids);
    if (missing) return { chapter: chapter.title, imageId: missing };
  }

  return null;
}

function findFigureInContent(content: ChapterContent, ids: Set<string>): string | null {
  for (const node of content.content ?? []) {
    if (node.type === 'figure') {
      const imageId = typeof node.attrs?.imageId === 'string' ? node.attrs.imageId : '';
      if (!imageId || !ids.has(imageId)) return imageId || '(sem imagem)';
    }

    if (node.content?.length) {
      const missing = findFigureInContent({ type: 'doc', content: node.content }, ids);
      if (missing) return missing;
    }
  }

  return null;
}
