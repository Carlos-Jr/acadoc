import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { type Chapter, type ChapterContent, type DocumentSettings, type ImageAsset } from '@acadoc/shared';
import type { PdfEngine } from '../config.js';
import { bibToCslJson } from './bibliography.js';
import { buildDocumentMarkdown, countContentKinds } from './chapters.js';
import { friendlyCompileError } from './errors.js';
import { prepareImages } from './images.js';
import { buildMetadata, metadataToYaml } from './metadata.js';
import {
  combinedOutput,
  exists,
  formatCommand,
  formatOutcome,
  readTextIfExists,
  runProcess,
} from './process.js';
import type { CompileInput, CompileResult } from './types.js';
import { CSL_FILES } from './csl.js';

export type * from './types.js';

/** Template do PDF conforme o modelo e o leiaute do artigo. */
function templateFile(settings: DocumentSettings): string {
  if (settings.template === 'artigo') {
    if (settings.articleLayout === 'ieee') return 'artigo-ieee.latex';
    if (settings.articleLayout === 'sbc') return 'artigo-sbc.latex';
  }
  return 'academic.latex';
}

/**
 * Argumento `--pdf-engine` conforme o motor configurado.
 *
 * O Tectonic é um executável próprio (compila via XeTeX); `pdflatex` e
 * `xelatex` são os nomes dos binários do TeX Live, resolvidos pelo Pandoc no
 * PATH da imagem.
 */
export function pdfEngineArgument(engine: PdfEngine, tectonicBin: string): string {
  if (engine === 'tectonic') return `--pdf-engine=${tectonicBin || 'tectonic'}`;
  return `--pdf-engine=${engine}`;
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

    const templatePath = path.join(config.templatesDir, templateFile(project.settings));
    if (!(await exists(templatePath))) {
      return await fail('O modelo do documento não foi encontrado. Verifique a instalação do Acadoc.');
    }

    const cslFile = CSL_FILES[project.settings.citationStyle] ?? CSL_FILES.abnt;
    const cslPath = path.join(config.templatesDir, 'csl', cslFile);
    const cslAvailable = await exists(cslPath);

    const markdownPath = path.join(workDir, 'chapters.md');
    const bibPath = path.join(workDir, 'refs.json');
    const metadataPath = path.join(workDir, 'metadata.yaml');
    const texPath = path.join(workDir, 'build.tex');
    const pdfPath = path.join(workDir, 'build.pdf');

    const isArticle = project.settings.template === 'artigo';
    const language = project.settings.language ?? 'pt-BR';
    const cslLocale = language === 'en' ? 'en-US' : 'pt-BR';
    const twoColumn = isArticle && project.settings.articleLayout === 'ieee';
    const processEnv = { ...process.env, ACADOC_TWO_COLUMN: twoColumn ? '1' : '0' };

    const document = buildDocumentMarkdown(chapters, prepared.images, {
      citationStyle: project.settings.citationStyle,
      bib,
      acronyms: input.acronyms ?? [],
      language,
      bibliography: project.settings.elements.bibliography,
      article: isArticle,
      target: 'latex',
    });
    const bibliography = bibToCslJson(bib, project.settings.citationStyle);
    const metadataYaml = metadataToYaml(
      buildMetadata(project, countContentKinds(chapters), {
        acronyms: document.usedAcronyms,
        logoPath: logoPathFor(project.settings.info.logoImageId, prepared.images),
      }),
    );

    await Promise.all([
      writeFile(markdownPath, document.markdown, 'utf8'),
      writeFile(bibPath, bibliography, 'utf8'),
      writeFile(metadataPath, metadataYaml, 'utf8'),
    ]);

    await Promise.all([
      rm(texPath, { force: true }),
      rm(pdfPath, { force: true }),
    ]);

    const commonArgs = [
      markdownPath,
      '--standalone',
      '--template', templatePath,
      '--metadata-file', metadataPath,
      '--metadata', `lang=${cslLocale}`,
      '--citeproc',
      '--bibliography', bibPath,
      '--resource-path', `${workDir}${path.delimiter}${path.join(workDir, 'images')}`,
      '--top-level-division', isArticle ? 'section' : 'chapter',
    ];

    // Fonte de figuras/tabelas e ajuste de longtable no leiaute de duas colunas.
    const sourceFilter = path.join(config.templatesDir, 'latex-source.lua');
    if (await exists(sourceFilter)) commonArgs.push('--lua-filter', sourceFilter);

    if (cslAvailable) commonArgs.push('--csl', cslPath);

    if (!project.settings.elements.bibliography) {
      commonArgs.push('--metadata', 'suppress-bibliography=true');
    }

    log += formatCommand(config.pandocBin, [...commonArgs, '--to', 'latex', '--output', texPath]);
    const texOutcome = await runProcess(
      config.pandocBin,
      [...commonArgs, '--to', 'latex', '--output', texPath],
      { cwd: workDir, timeoutMs: config.timeoutMs, env: processEnv },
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
      pdfEngineArgument(config.pdfEngine, config.tectonicBin),
    ];

    log += formatCommand(config.pandocBin, engineArgs);
    const pdfOutcome = await runProcess(config.pandocBin, engineArgs, {
      cwd: workDir,
      timeoutMs: config.timeoutMs,
      env: processEnv,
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
// Utilidades
// ---------------------------------------------------------------------------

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
    // Dicas de escrita nunca são renderizadas; imagens dentro delas não contam.
    if (node.type === 'hint') continue;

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

/** Caminho do logotipo da instituição entre as imagens copiadas para o build. */
function logoPathFor(logoImageId: string | null | undefined, images: { id: string; filename: string }[]): string | null {
  if (!logoImageId) return null;
  const image = images.find((candidate) => candidate.id === logoImageId);
  return image ? `images/${image.filename}` : null;
}
