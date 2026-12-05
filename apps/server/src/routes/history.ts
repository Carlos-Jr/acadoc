import type { DatabaseSync } from 'node:sqlite';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';

import type { Config } from '../config.js';
import type { Guards } from '../auth/guard.js';
import { withTransaction } from '../db/index.js';
import { notFoundError, validationError } from '../http/errors.js';
import { parseInput } from '../http/validation.js';
import { createHistoryService, type HistoryService } from '../history/index.js';
import { currentUser, loadProjectForUser } from './helpers.js';
import { t } from '@editmytex/shared';

export const COMMIT_TRIGGERS = [
  'idle',
  'switch',
  'leave',
  'compile',
  'manual',
  'restore',
  'auto',
] as const;

const labelSchema = z
  .string()
  .trim()
  .max(120, t('O nome do ponto deve ter no máximo 120 caracteres.'));

const createCommitSchema = z.object({
  trigger: z.enum(COMMIT_TRIGGERS),
  label: labelSchema.optional(),
});

const renameCommitSchema = z.object({
  label: labelSchema.nullable(),
});

const restoreCommitSchema = z.object({
  chapterIds: z
    .array(z.string().min(1))
    .min(1, t('Informe ao menos um capítulo para restaurar.'))
    .optional(),
});

const forkCommitSchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, t('Informe o título do novo projeto.'))
    .max(300, t('O título deve ter no máximo 300 caracteres.')),
});

export interface HistoryRoutesDeps {
  db: DatabaseSync;
  config: Config;
  guards: Guards;
  /** Relógio injetável (os testes usam datas simuladas). */
  now?: () => Date;
}

interface CommitListQuery {
  before?: string;
  limit?: string;
}

function parseListQuery(query: CommitListQuery): { before?: string; limit?: number } {
  const result: { before?: string; limit?: number } = {};

  if (query.limit !== undefined && query.limit !== '') {
    const limit = Number(query.limit);
    if (!Number.isInteger(limit) || limit < 1) {
      throw validationError(t('O limite deve ser um número inteiro positivo.'));
    }
    result.limit = limit;
  }

  if (query.before !== undefined && query.before !== '') {
    if (Number.isNaN(Date.parse(query.before))) {
      throw validationError(t('A data de paginação é inválida.'));
    }
    result.before = query.before;
  }

  return result;
}

export function registerHistoryRoutes(
  app: FastifyInstance,
  deps: HistoryRoutesDeps,
): void {
  const { db, config, guards } = deps;
  const authenticated = { preHandler: guards.requireUser };
  const history: HistoryService = createHistoryService(db, {
    config,
    ...(deps.now ? { now: deps.now } : {}),
  });

  app.post('/api/projects/:id/commits', authenticated, async (request, reply) => {
    const user = currentUser(request);
    const { id } = request.params as { id: string };
    const { project } = loadProjectForUser(db, id, user, 'editor');
    const body = parseInput(createCommitSchema, request.body, t('Dados do ponto inválidos.'));

    const commit = withTransaction(db, () =>
      history.create({
        projectId: project.id,
        userId: user.id,
        trigger: body.trigger,
        label: body.label ?? null,
      }),
    );

    // Nada mudou desde o último ponto: o cliente recebe `commit: null`.
    return reply.status(commit ? 201 : 200).send({ commit });
  });

  app.get('/api/projects/:id/commits', authenticated, async (request) => {
    const user = currentUser(request);
    const { id } = request.params as { id: string };
    const { project } = loadProjectForUser(db, id, user);
    const query = parseListQuery(request.query as CommitListQuery);

    return { commits: history.list(project.id, query) };
  });

  app.get('/api/projects/:id/commits/:cid', authenticated, async (request) => {
    const user = currentUser(request);
    const { id, cid } = request.params as { id: string; cid: string };
    const { project } = loadProjectForUser(db, id, user);

    const snapshot = history.snapshot(project.id, cid);
    if (!snapshot) throw notFoundError(t('Ponto do histórico não encontrado.'));
    return { snapshot };
  });

  app.get(
    '/api/projects/:id/commits/:cid/chapters/:chapterId',
    authenticated,
    async (request) => {
      const user = currentUser(request);
      const { id, cid, chapterId } = request.params as {
        id: string;
        cid: string;
        chapterId: string;
      };
      const { project } = loadProjectForUser(db, id, user);

      if (!history.find(project.id, cid)) {
        throw notFoundError(t('Ponto do histórico não encontrado.'));
      }

      const chapter = history.chapter(project.id, cid, chapterId);
      if (!chapter) throw notFoundError(t('Este capítulo não faz parte do ponto escolhido.'));
      return { chapter };
    },
  );

  app.patch('/api/projects/:id/commits/:cid', authenticated, async (request) => {
    const user = currentUser(request);
    const { id, cid } = request.params as { id: string; cid: string };
    const { project } = loadProjectForUser(db, id, user, 'editor');
    const body = parseInput(renameCommitSchema, request.body, t('Dados do ponto inválidos.'));

    if (!history.find(project.id, cid)) {
      throw notFoundError(t('Ponto do histórico não encontrado.'));
    }

    const label = body.label && body.label.length > 0 ? body.label : null;
    const commit = history.rename(project.id, cid, label);
    if (!commit) throw notFoundError(t('Ponto do histórico não encontrado.'));
    return { commit };
  });

  app.post(
    '/api/projects/:id/commits/:cid/restore',
    authenticated,
    async (request) => {
      const user = currentUser(request);
      const { id, cid } = request.params as { id: string; cid: string };
      const { project } = loadProjectForUser(db, id, user, 'editor');
      const body = parseInput(
        restoreCommitSchema,
        request.body ?? {},
        t('Dados da restauração inválidos.'),
      );

      if (!history.find(project.id, cid)) {
        throw notFoundError(t('Ponto do histórico não encontrado.'));
      }

      if (body.chapterIds) {
        for (const chapterId of body.chapterIds) {
          if (!history.chapter(project.id, cid, chapterId)) {
            throw validationError(t('O capítulo escolhido não faz parte deste ponto do histórico.'));
          }
        }
      }

      // Restauração é uma ação explícita do usuário (não um salvamento
      // automático): o bloqueio de escrita do capítulo é ignorado aqui. Quem
      // estava editando recebe `editmytex:restored` no navegador, recarrega o
      // conteúdo restaurado e continua com o bloqueio; nada é sobrescrito em
      // silêncio (o hash de base do próximo PATCH gera 409 e o editor recarrega).

      const commit = withTransaction(db, () =>
        history.restore({
          projectId: project.id,
          userId: user.id,
          commitId: cid,
          ...(body.chapterIds ? { chapterIds: body.chapterIds } : {}),
        }),
      );

      if (!commit) throw notFoundError(t('Ponto do histórico não encontrado.'));
      return { commit };
    },
  );

  // Qualquer pessoa com acesso ao projeto pode criar o próprio projeto a partir
  // de um ponto — inclusive o revisor, que não altera o projeto original.
  app.post('/api/projects/:id/commits/:cid/fork', authenticated, async (request, reply) => {
    const user = currentUser(request);
    const { id, cid } = request.params as { id: string; cid: string };
    const { project } = loadProjectForUser(db, id, user);
    const body = parseInput(forkCommitSchema, request.body, t('Dados do novo projeto inválidos.'));

    const created = await history.fork({
      projectId: project.id,
      userId: user.id,
      commitId: cid,
      title: body.title,
    });
    if (!created) throw notFoundError(t('Ponto do histórico não encontrado.'));

    return reply.status(201).send({ project: created });
  });
}
