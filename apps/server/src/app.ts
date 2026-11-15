import type { DatabaseSync } from 'node:sqlite';
import Fastify, {
  type FastifyInstance,
  type FastifyReply,
  type FastifyRequest,
} from 'fastify';
import cookie from '@fastify/cookie';
import multipart from '@fastify/multipart';

import type { Config } from './config.js';
import { createGuards } from './auth/guard.js';
import { LoginRateLimiter } from './auth/rate-limit.js';
import { HttpError, toApiError } from './http/errors.js';
import { MAX_IMAGE_BYTES, registerImagesRoutes } from './routes/images.js';
import { registerAuthRoutes } from './routes/auth.js';
import { registerUsersRoutes } from './routes/users.js';
import { registerProjectsRoutes } from './routes/projects.js';
import { registerChaptersRoutes } from './routes/chapters.js';
import { registerBibRoutes } from './routes/bib.js';
import { registerCompileRoutes } from './routes/compile.js';

export type NotFoundHandler = (request: FastifyRequest, reply: FastifyReply) => void;

export interface BuildAppOptions {
  config: Config;
  db: DatabaseSync;
  /** Tratamento de rotas não encontradas; padrão: JSON 404 da API. */
  notFoundHandler?: NotFoundHandler;
}

/** Monta a instância do Fastify (usada pelo servidor e pelos testes). */
export async function buildApp({
  config,
  db,
  notFoundHandler,
}: BuildAppOptions): Promise<FastifyInstance> {
  const app = Fastify({
    logger: config.nodeEnv === 'test' ? false : { level: 'info' },
    bodyLimit: 10 * 1024 * 1024,
    trustProxy: true,
  });

  await app.register(cookie);
  await app.register(multipart, {
    limits: {
      fileSize: MAX_IMAGE_BYTES,
      files: 1,
      fields: 10,
    },
  });

  app.decorateRequest('user', null);
  app.decorateRequest('sessionToken', null);

  const guards = createGuards(db, config);
  const limiter = new LoginRateLimiter(5, 60_000);

  app.setErrorHandler((error, request, reply) => {
    if (error instanceof HttpError) {
      return reply.status(error.statusCode).send(toApiError(error));
    }

    const cause = error as { code?: string; statusCode?: number };
    if (cause.code === 'FST_REQ_FILE_TOO_LARGE') {
      return reply.status(413).send({
        error: 'file_too_large',
        message: 'O arquivo excede o limite de 15 MB.',
      } satisfies { error: string; message: string });
    }

    const statusCode = typeof cause.statusCode === 'number' ? cause.statusCode : 500;
    if (statusCode >= 400 && statusCode < 500) {
      return reply.status(statusCode).send({
        error: 'bad_request',
        message: 'Requisição inválida.',
      });
    }

    request.log.error(error);
    return reply.status(500).send({
      error: 'internal',
      message: 'Erro interno do servidor.',
    });
  });

  app.setNotFoundHandler((request, reply) => {
    if (notFoundHandler) {
      notFoundHandler(request, reply);
      return;
    }
    reply.status(404).send({
      error: 'not_found',
      message: 'Recurso não encontrado.',
    });
  });

  app.get('/api/health', async () => ({ ok: true }));

  registerAuthRoutes(app, { db, config, limiter, guards });
  registerUsersRoutes(app, { db, config, guards });
  registerProjectsRoutes(app, { db, config, guards });
  registerChaptersRoutes(app, { db, guards });
  registerBibRoutes(app, { db, guards });
  registerImagesRoutes(app, { db, config, guards });
  registerCompileRoutes(app, { db, config, guards });

  return app;
}
