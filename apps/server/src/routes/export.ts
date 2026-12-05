/**
 * Exportação do projeto em DOCX, ZIP ou Markdown.
 *
 * A geração fica em `compiler/export.ts` (`exportDocx`/`exportZip`/`exportMarkdown`),
 * que recebe o mesmo `CompileInput` da compilação do PDF. As funções podem ser
 * injetadas em `deps.exporters` (usado pelos testes); sem injeção, o compilador
 * é usado.
 */
import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rm } from 'node:fs/promises';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import type { FastifyInstance } from 'fastify';

import { projectDataDir, type Config } from '../config.js';
import type { Guards } from '../auth/guard.js';
import { exportDocx, exportMarkdown, exportZip } from '../compiler/export.js';
import type { CompileInput, CompilerConfig } from '../compiler/types.js';
import { listAcronyms } from '../db/acronyms.js';
import { listBibEntries } from '../db/bib.js';
import { listChapters } from '../db/chapters.js';
import { listImages, toImageAsset } from '../db/images.js';
import { HttpError, validationError } from '../http/errors.js';
import { imageFilePath } from '../storage/image-files.js';
import { currentUser, loadProjectForUser } from './helpers.js';
import { t } from '@editmytex/shared';

export type ExportFormat = 'docx' | 'zip' | 'md';

/** Dados entregues ao exportador: o mesmo `CompileInput` da compilação. */
export type ExportInput = CompileInput;

/**
 * Resultado aceito do exportador:
 * - `{ ok: true, filePath }` (formato de `compiler/export.ts`) ou `{ ok: true, path }`;
 * - `{ ok: true, buffer }` devolve os bytes diretamente;
 * - `Buffer`/`Uint8Array`/`string` (caminho) também são aceitos.
 */
export type ExportResult =
  | { ok: true; filePath: string; filename?: string }
  | { ok: true; path: string }
  | { ok: true; buffer: Buffer }
  | { ok: false; message: string }
  | Buffer
  | Uint8Array
  | string;

export type Exporter = (input: ExportInput) => Promise<unknown>;

export interface ExportRoutesDeps {
  db: DatabaseSync;
  config: Config;
  guards: Guards;
  /** Substitui as funções de `compiler/export.ts` (testes e integrações). */
  exporters?: { exportDocx?: Exporter; exportZip?: Exporter; exportMarkdown?: Exporter };
}

const CONTENT_TYPES: Record<ExportFormat, string> = {
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  zip: 'application/zip',
  md: 'text/markdown; charset=utf-8',
};

/** Nome de download derivado do título do projeto, sem acentos. */
export function exportFilename(title: string, format: ExportFormat): string {
  const base = title
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
  return `${base || 'projeto'}.${format}`;
}

function compilerConfig(config: Config): CompilerConfig {
  return {
    pandocBin: config.pandocBin,
    pdfEngine: config.pdfEngine,
    tectonicBin: config.tectonicBin,
    templatesDir: config.templatesDir,
    timeoutMs: config.compileTimeoutMs,
  };
}

function resolveExporter(format: ExportFormat, deps: ExportRoutesDeps): Exporter {
  if (format === 'docx') return deps.exporters?.exportDocx ?? exportDocx;
  if (format === 'md') return deps.exporters?.exportMarkdown ?? exportMarkdown;
  return deps.exporters?.exportZip ?? exportZip;
}

/** Normaliza o retorno do exportador (buffer, caminho ou objeto de status). */
async function readExportOutput(output: unknown): Promise<Buffer> {
  if (Buffer.isBuffer(output)) return output;
  if (output instanceof Uint8Array) return Buffer.from(output);
  if (typeof output === 'string') return readFile(output);

  if (typeof output === 'object' && output !== null) {
    const result = output as {
      ok?: unknown;
      message?: unknown;
      path?: unknown;
      filePath?: unknown;
      buffer?: unknown;
      data?: unknown;
    };

    if (result.ok === false) {
      throw new HttpError(
        500,
        'export_failed',
        typeof result.message === 'string' && result.message
          ? result.message
          : t('Não foi possível gerar o arquivo de exportação.'),
      );
    }
    if (Buffer.isBuffer(result.buffer)) return result.buffer;
    if (result.buffer instanceof Uint8Array) return Buffer.from(result.buffer);
    if (Buffer.isBuffer(result.data)) return result.data;
    if (result.data instanceof Uint8Array) return Buffer.from(result.data);
    // `compiler/export.ts` devolve `filePath`; versões anteriores usavam `path`.
    if (typeof result.filePath === 'string') return readFile(result.filePath);
    if (typeof result.path === 'string') return readFile(result.path);
  }

  throw new HttpError(
    500,
    'export_failed',
    t('Não foi possível gerar o arquivo de exportação.'),
  );
}

export function registerExportRoutes(app: FastifyInstance, deps: ExportRoutesDeps): void {
  const { db, config, guards } = deps;
  const authenticated = { preHandler: guards.requireUser };

  app.get('/api/projects/:id/export', authenticated, async (request, reply) => {
    const user = currentUser(request);
    const { id } = request.params as { id: string };
    // Qualquer membro (inclusive revisor) pode exportar o projeto.
    const { project } = loadProjectForUser(db, id, user, 'reviewer');

    const query = (request.query ?? {}) as { format?: unknown };
    const format = query.format;
    if (format !== 'docx' && format !== 'zip' && format !== 'md') {
      throw validationError(t('Formato de exportação inválido. Use "docx", "zip" ou "md".'));
    }

    const chapters = listChapters(db, project.id).filter((chapter) => chapter.included);
    const images = listImages(db, project.id).map((image) => ({
      ...toImageAsset(image),
      path: imageFilePath(config, project.id, image.storedName),
    }));
    const bib = listBibEntries(db, project.id);
    const acronyms = listAcronyms(db, project.id);
    const workDir = path.join(projectDataDir(config, project.id), 'exports', randomUUID());

    await mkdir(workDir, { recursive: true });

    try {
      const exporter = resolveExporter(format, deps);
      let output: unknown;
      try {
        output = await exporter({
          project,
          chapters,
          images,
          bib,
          acronyms,
          config: compilerConfig(config),
          workDir,
        });
      } catch (error) {
        if (error instanceof HttpError) throw error;
        throw new HttpError(
          500,
          'export_failed',
          t('Não foi possível gerar o arquivo de exportação.'),
        );
      }

      let buffer: Buffer;
      try {
        buffer = await readExportOutput(output);
      } catch (error) {
        if (error instanceof HttpError) throw error;
        throw new HttpError(
          500,
          'export_failed',
          t('Não foi possível gerar o arquivo de exportação.'),
        );
      }

      const filename = exportFilename(project.title, format);

      reply
        .header('Content-Type', CONTENT_TYPES[format])
        .header('Content-Disposition', `attachment; filename="${filename}"`)
        .header('Content-Length', String(buffer.length))
        .header('Cache-Control', 'no-store');

      return reply.send(buffer);
    } finally {
      await rm(workDir, { recursive: true, force: true }).catch(() => undefined);
    }
  });
}
