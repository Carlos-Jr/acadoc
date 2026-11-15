/**
 * Exportação do projeto em DOCX ou ZIP.
 *
 * A geração fica em `compiler/export.ts` (`exportDocx`/`exportZip`). As funções
 * podem ser injetadas em `deps.exporters` (usado pelos testes); sem injeção,
 * o módulo do compilador é carregado sob demanda.
 */
import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rm } from 'node:fs/promises';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import type { FastifyInstance } from 'fastify';
import type { BibEntry, Chapter, ImageAsset, Project } from '@acadoc/shared';

import { projectDataDir, type Config } from '../config.js';
import type { Guards } from '../auth/guard.js';
import type { CompilerConfig } from '../compiler/types.js';
import { listBibEntries } from '../db/bib.js';
import { listChapters } from '../db/chapters.js';
import { listImages, toImageAsset } from '../db/images.js';
import { HttpError, validationError } from '../http/errors.js';
import { imageFilePath } from '../storage/image-files.js';
import { currentUser, loadProjectForUser } from './helpers.js';

export type ExportFormat = 'docx' | 'zip';

/** Dados entregues ao exportador (mesmo conjunto usado na compilação do PDF). */
export interface ExportInput {
  project: Project;
  chapters: Chapter[];
  images: (ImageAsset & { path: string })[];
  bib: BibEntry[];
  config: CompilerConfig;
  /** Diretório de trabalho exclusivo desta exportação */
  workDir: string;
}

/**
 * Resultado aceito do exportador:
 * - `{ ok: true, path }` grava o arquivo no disco;
 * - `{ ok: true, buffer }` devolve os bytes diretamente;
 * - `Buffer`/`Uint8Array`/`string` (caminho) também são aceitos.
 */
export type ExportResult =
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
  exporters?: { exportDocx?: Exporter; exportZip?: Exporter };
}

const CONTENT_TYPES: Record<ExportFormat, string> = {
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  zip: 'application/zip',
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

async function resolveExporter(
  format: ExportFormat,
  deps: ExportRoutesDeps,
): Promise<Exporter> {
  const injected = format === 'docx' ? deps.exporters?.exportDocx : deps.exporters?.exportZip;
  if (injected) return injected;

  let loaded: { exportDocx?: Exporter; exportZip?: Exporter };
  try {
    // O módulo é carregado em tempo de execução para que a rota continue
    // funcionando quando apenas um dos formatos estiver disponível.
    const modulePath = '../compiler/export.js';
    loaded = (await import(modulePath)) as { exportDocx?: Exporter; exportZip?: Exporter };
  } catch {
    throw new HttpError(
      500,
      'export_failed',
      'A exportação não está disponível neste servidor.',
    );
  }

  const exporter = format === 'docx' ? loaded.exportDocx : loaded.exportZip;
  if (typeof exporter !== 'function') {
    throw new HttpError(500, 'export_failed', 'A exportação não está disponível neste servidor.');
  }
  return exporter;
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
      buffer?: unknown;
      data?: unknown;
    };

    if (result.ok === false) {
      throw new HttpError(
        500,
        'export_failed',
        typeof result.message === 'string' && result.message
          ? result.message
          : 'Não foi possível gerar o arquivo de exportação.',
      );
    }
    if (Buffer.isBuffer(result.buffer)) return result.buffer;
    if (result.buffer instanceof Uint8Array) return Buffer.from(result.buffer);
    if (Buffer.isBuffer(result.data)) return result.data;
    if (result.data instanceof Uint8Array) return Buffer.from(result.data);
    if (typeof result.path === 'string') return readFile(result.path);
  }

  throw new HttpError(
    500,
    'export_failed',
    'Não foi possível gerar o arquivo de exportação.',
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
    if (format !== 'docx' && format !== 'zip') {
      throw validationError('Formato de exportação inválido. Use "docx" ou "zip".');
    }

    const chapters = listChapters(db, project.id).filter((chapter) => chapter.included);
    const images = listImages(db, project.id).map((image) => ({
      ...toImageAsset(image),
      path: imageFilePath(config, project.id, image.storedName),
    }));
    const bib = listBibEntries(db, project.id);
    const workDir = path.join(projectDataDir(config, project.id), 'exports', randomUUID());

    await mkdir(workDir, { recursive: true });

    try {
      const exporter = await resolveExporter(format, deps);
      let output: unknown;
      try {
        output = await exporter({
          project,
          chapters,
          images,
          bib,
          config: compilerConfig(config),
          workDir,
        });
      } catch (error) {
        if (error instanceof HttpError) throw error;
        throw new HttpError(
          500,
          'export_failed',
          'Não foi possível gerar o arquivo de exportação.',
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
          'Não foi possível gerar o arquivo de exportação.',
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
