import { createReadStream, existsSync, statSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import type { DatabaseSync } from 'node:sqlite';
import type { FastifyInstance } from 'fastify';
import type { CompileMode } from '@editmytex/shared';

import { projectBuildDir, type Config } from '../config.js';
import type { Guards } from '../auth/guard.js';
import { listAcronyms } from '../db/acronyms.js';
import { listBibEntries } from '../db/bib.js';
import { listChapters } from '../db/chapters.js';
import {
  findActiveCompileJob,
  findCompileJob,
  insertCompileJob,
  isCompileMode,
  toCompileJob,
  updateCompileJob,
} from '../db/compile-jobs.js';
import { listImages } from '../db/images.js';
import { withTransaction } from '../db/index.js';
import { findProject } from '../db/projects.js';
import { createCommit } from '../history/commits.js';
import { HttpError, notFoundError, validationError } from '../http/errors.js';
import { imageFilePath } from '../storage/image-files.js';
import { slugify } from '../utils/slug.js';
import { compileProject } from '../compiler/index.js';
import { readCompileLog } from '../compiler/log.js';
import type { CompileInput, CompilerConfig } from '../compiler/types.js';
import { currentUser, loadProjectForUser } from './helpers.js';
import { t } from '@editmytex/shared';

const GENERIC_COMPILE_ERROR =
  'Não foi possível gerar o PDF. Revise o documento e tente novamente.';

/**
 * Lê o corpo opcional do POST /compile.
 *
 * Sem corpo (ou sem `mode`) a compilação é a completa. Um valor desconhecido é
 * recusado com 400 em vez de virar outra coisa em silêncio.
 */
export function readCompileMode(body: unknown): CompileMode {
  if (body === undefined || body === null) return 'full';
  if (typeof body !== 'object' || Array.isArray(body)) {
    throw validationError(t('Corpo de compilação inválido. Envie { "mode": "full" } ou { "mode": "draft" }.'));
  }

  const raw = (body as { mode?: unknown }).mode;
  if (raw === undefined || raw === null) return 'full';
  if (!isCompileMode(raw)) {
    throw validationError(t('Modo de compilação inválido. Use "full" (PDF completo) ou "draft" (PDF rápido).'));
  }
  return raw;
}

export interface CompileRoutesDeps {
  db: DatabaseSync;
  config: Config;
  guards: Guards;
}

export function registerCompileRoutes(app: FastifyInstance, deps: CompileRoutesDeps): void {
  const { db, config, guards } = deps;
  const authenticated = { preHandler: guards.requireUser };

  const compilerConfig: CompilerConfig = {
    pandocBin: config.pandocBin,
    pdfEngine: config.pdfEngine,
    tectonicBin: config.tectonicBin,
    templatesDir: config.templatesDir,
    timeoutMs: config.compileTimeoutMs,
  };

  async function runCompile(
    jobId: string,
    projectId: string,
    mode: CompileMode,
  ): Promise<void> {
    updateCompileJob(db, jobId, { status: 'running' });

    try {
      const project = findProject(db, projectId);
      if (!project) {
        updateCompileJob(db, jobId, {
          status: 'error',
          message: t('Projeto não encontrado.'),
          finishedAt: new Date().toISOString(),
        });
        return;
      }

      const chapters = listChapters(db, projectId).filter((chapter) => chapter.included);
      const images = listImages(db, projectId).map((image) => ({
        ...image,
        path: imageFilePath(config, projectId, image.storedName),
      }));
      const bib = listBibEntries(db, projectId);
      // As siglas do projeto alimentam a expansão da primeira ocorrência no PDF.
      const acronyms = listAcronyms(db, projectId);
      const workDir = projectBuildDir(config, projectId, jobId);

      await mkdir(workDir, { recursive: true });

      const input: CompileInput = {
        project,
        chapters,
        images,
        bib,
        acronyms,
        mode,
        workDir,
        config: compilerConfig,
      };

      const result = await compileProject(input);
      if (result.ok) {
        updateCompileJob(db, jobId, {
          status: 'success',
          message: null,
          pdfPath: result.pdfPath,
          logPath: null,
          finishedAt: new Date().toISOString(),
        });
      } else {
        updateCompileJob(db, jobId, {
          status: 'error',
          message: result.message || GENERIC_COMPILE_ERROR,
          logPath: result.logPath,
          details: result.details ?? null,
          finishedAt: new Date().toISOString(),
        });
      }
    } catch (error) {
      console.error(`[editmytex] Falha inesperada na compilação do job ${jobId}.`, error);
      updateCompileJob(db, jobId, {
        status: 'error',
        message: GENERIC_COMPILE_ERROR,
        finishedAt: new Date().toISOString(),
      });
    }
  }

  app.post('/api/projects/:id/compile', authenticated, async (request, reply) => {
    const user = currentUser(request);
    const { id } = request.params as { id: string };
    const { project } = loadProjectForUser(db, id, user);
    const mode = readCompileMode(request.body);

    // No máximo um job ativo por projeto: devolve o job em andamento (a fila é
    // a mesma para o PDF completo e para o rascunho).
    const active = findActiveCompileJob(db, project.id);
    if (active) {
      return reply.status(202).send({ job: toCompileJob(active) });
    }

    // Antes de gerar o PDF, o estado atual vira um ponto do histórico.
    withTransaction(db, () => {
      createCommit(
        db,
        { projectId: project.id, userId: user.id, trigger: 'compile' },
        { config },
      );
    });

    const job = insertCompileJob(db, { projectId: project.id, mode });
    setImmediate(() => {
      void runCompile(job.id, project.id, mode);
    });

    return reply.status(202).send({ job: toCompileJob(job) });
  });

  app.get('/api/projects/:id/compile/:jobId', authenticated, async (request) => {
    const user = currentUser(request);
    const { id, jobId } = request.params as { id: string; jobId: string };
    const { project } = loadProjectForUser(db, id, user);

    const job = findCompileJob(db, project.id, jobId);
    if (!job) throw notFoundError(t('Compilação não encontrada.'));
    return { job: toCompileJob(job) };
  });

  // Registro completo da compilação (comandos e saída do Pandoc/LaTeX), para
  // quem precisa ver o erro inteiro ou entregá-lo a alguém que ajude.
  app.get('/api/projects/:id/compile/:jobId/log', authenticated, async (request, reply) => {
    const user = currentUser(request);
    const { id, jobId } = request.params as { id: string; jobId: string };
    const { project } = loadProjectForUser(db, id, user);

    const job = findCompileJob(db, project.id, jobId);
    if (!job) throw notFoundError(t('Compilação não encontrada.'));
    const log = job.logPath
      ? await readCompileLog(job.logPath, { templatesDir: config.templatesDir })
      : null;
    if (log === null) throw notFoundError(t('O registro desta compilação não está disponível.'));

    reply
      .header('Content-Type', 'text/plain; charset=utf-8')
      .header('Cache-Control', 'private, no-store');
    return reply.send(log);
  });

  app.get('/api/projects/:id/compile/:jobId/pdf', authenticated, async (request, reply) => {
    const user = currentUser(request);
    const { id, jobId } = request.params as { id: string; jobId: string };
    const { project } = loadProjectForUser(db, id, user);

    const job = findCompileJob(db, project.id, jobId);
    if (!job) throw notFoundError(t('Compilação não encontrada.'));
    if (job.status !== 'success') {
      throw new HttpError(409, 'not_ready', t('O PDF ainda não está pronto.'));
    }
    if (!job.pdfPath || !existsSync(job.pdfPath)) {
      throw notFoundError(t('Arquivo PDF não encontrado.'));
    }

    const query = request.query as { download?: string };
    const download = query.download === '1' || query.download === 'true';
    const filename = `${slugify(project.title)}.pdf`;
    const size = statSync(job.pdfPath).size;

    reply
      .header('Content-Type', 'application/pdf')
      .header('Content-Length', size)
      .header(
        'Content-Disposition',
        `${download ? 'attachment' : 'inline'}; filename="${filename}"`,
      )
      .header('Cache-Control', 'private, no-store');

    return reply.send(createReadStream(job.pdfPath));
  });
}
