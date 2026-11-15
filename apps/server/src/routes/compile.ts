import { createReadStream, existsSync, statSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import type { DatabaseSync } from 'node:sqlite';
import type { FastifyInstance } from 'fastify';

import { projectBuildDir, type Config } from '../config.js';
import type { Guards } from '../auth/guard.js';
import { listAcronyms } from '../db/acronyms.js';
import { listBibEntries } from '../db/bib.js';
import { listChapters } from '../db/chapters.js';
import {
  findActiveCompileJob,
  findCompileJob,
  insertCompileJob,
  toCompileJob,
  updateCompileJob,
} from '../db/compile-jobs.js';
import { listImages } from '../db/images.js';
import { withTransaction } from '../db/index.js';
import { findProject } from '../db/projects.js';
import { createCommit } from '../history/commits.js';
import { HttpError, notFoundError } from '../http/errors.js';
import { imageFilePath } from '../storage/image-files.js';
import { slugify } from '../utils/slug.js';
import { compileProject } from '../compiler/index.js';
import type { CompileInput, CompilerConfig } from '../compiler/types.js';
import { currentUser, loadProjectForUser } from './helpers.js';

const GENERIC_COMPILE_ERROR =
  'Não foi possível gerar o PDF. Revise o documento e tente novamente.';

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

  async function runCompile(jobId: string, projectId: string): Promise<void> {
    updateCompileJob(db, jobId, { status: 'running' });

    try {
      const project = findProject(db, projectId);
      if (!project) {
        updateCompileJob(db, jobId, {
          status: 'error',
          message: 'Projeto não encontrado.',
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
          finishedAt: new Date().toISOString(),
        });
      }
    } catch (error) {
      console.error(`[acadoc] Falha inesperada na compilação do job ${jobId}.`, error);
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

    // No máximo um job ativo por projeto: devolve o job em andamento.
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

    const job = insertCompileJob(db, { projectId: project.id });
    setImmediate(() => {
      void runCompile(job.id, project.id);
    });

    return reply.status(202).send({ job: toCompileJob(job) });  });

  app.get('/api/projects/:id/compile/:jobId', authenticated, async (request) => {
    const user = currentUser(request);
    const { id, jobId } = request.params as { id: string; jobId: string };
    const { project } = loadProjectForUser(db, id, user);

    const job = findCompileJob(db, project.id, jobId);
    if (!job) throw notFoundError('Compilação não encontrada.');
    return { job: toCompileJob(job) };
  });

  app.get('/api/projects/:id/compile/:jobId/pdf', authenticated, async (request, reply) => {
    const user = currentUser(request);
    const { id, jobId } = request.params as { id: string; jobId: string };
    const { project } = loadProjectForUser(db, id, user);

    const job = findCompileJob(db, project.id, jobId);
    if (!job) throw notFoundError('Compilação não encontrada.');
    if (job.status !== 'success') {
      throw new HttpError(409, 'not_ready', 'O PDF ainda não está pronto.');
    }
    if (!job.pdfPath || !existsSync(job.pdfPath)) {
      throw notFoundError('Arquivo PDF não encontrado.');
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
