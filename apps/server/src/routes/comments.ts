import type { DatabaseSync } from 'node:sqlite';
import type { FastifyInstance } from 'fastify';

import type { Guards } from '../auth/guard.js';
import { findChapter } from '../db/chapters.js';
import {
  deleteComment,
  findComment,
  insertComment,
  insertReply,
  listComments,
  updateComment,
} from '../db/comments.js';
import {
  forbiddenError,
  notFoundError,
} from '../http/errors.js';
import {
  createCommentSchema,
  createReplySchema,
  updateCommentSchema,
} from '../http/schemas.js';
import { parseInput } from '../http/validation.js';
import { currentUser, loadProjectForUser } from './helpers.js';
import { t } from '@editmytex/shared';

export interface CommentsRoutesDeps {
  db: DatabaseSync;
  guards: Guards;
}

export function registerCommentsRoutes(
  app: FastifyInstance,
  deps: CommentsRoutesDeps,
): void {
  const { db, guards } = deps;
  const authenticated = { preHandler: guards.requireUser };

  app.get('/api/projects/:id/comments', authenticated, async (request) => {
    const user = currentUser(request);
    const { id } = request.params as { id: string };
    const { project } = loadProjectForUser(db, id, user);
    const query = request.query as { chapterId?: string };

    return {
      comments: listComments(db, project.id, query.chapterId || undefined),
    };
  });

  app.post('/api/projects/:id/comments', authenticated, async (request, reply) => {
    const user = currentUser(request);
    const { id } = request.params as { id: string };
    const { project } = loadProjectForUser(db, id, user);
    const body = parseInput(createCommentSchema, request.body, t('Dados do comentário inválidos.'));

    const chapter = findChapter(db, project.id, body.chapterId);
    if (!chapter) throw notFoundError(t('Capítulo não encontrado.'));

    const comment = insertComment(db, {
      projectId: project.id,
      chapterId: chapter.id,
      authorId: user.id,
      anchor: body.anchor,
      body: body.body,
    });
    if (!comment) throw notFoundError(t('Comentário não encontrado.'));

    return reply.status(201).send({ comment });
  });

  app.post(
    '/api/projects/:id/comments/:cid/replies',
    authenticated,
    async (request, reply) => {
      const user = currentUser(request);
      const { id, cid } = request.params as { id: string; cid: string };
      const { project } = loadProjectForUser(db, id, user);
      const body = parseInput(createReplySchema, request.body, t('Dados da resposta inválidos.'));

      const existing = findComment(db, project.id, cid);
      if (!existing) throw notFoundError(t('Comentário não encontrado.'));

      const comment = insertReply(db, {
        projectId: project.id,
        commentId: cid,
        authorId: user.id,
        body: body.body,
      });
      if (!comment) throw notFoundError(t('Comentário não encontrado.'));

      return reply.status(201).send({ comment });
    },
  );

  app.patch('/api/projects/:id/comments/:cid', authenticated, async (request) => {
    const user = currentUser(request);
    const { id, cid } = request.params as { id: string; cid: string };
    const { project } = loadProjectForUser(db, id, user);
    const body = parseInput(updateCommentSchema, request.body, t('Dados do comentário inválidos.'));

    const existing = findComment(db, project.id, cid);
    if (!existing) throw notFoundError(t('Comentário não encontrado.'));

    if (body.body !== undefined && existing.authorId !== user.id) {
      throw forbiddenError(t('Apenas o autor pode editar o texto do comentário.'));
    }

    const comment = updateComment(db, project.id, cid, {
      body: body.body,
      resolved: body.resolved,
    });
    if (!comment) throw notFoundError(t('Comentário não encontrado.'));
    return { comment };
  });

  app.delete('/api/projects/:id/comments/:cid', authenticated, async (request, reply) => {
    const user = currentUser(request);
    const { id, cid } = request.params as { id: string; cid: string };
    const { project, role } = loadProjectForUser(db, id, user);

    const existing = findComment(db, project.id, cid);
    if (!existing) throw notFoundError(t('Comentário não encontrado.'));

    if (existing.authorId !== user.id && role !== 'owner') {
      throw forbiddenError(t('Apenas o autor ou o dono do projeto pode excluir o comentário.'));
    }

    deleteComment(db, project.id, cid);
    return reply.status(204).send();
  });
}
