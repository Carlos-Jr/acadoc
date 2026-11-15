import type { DatabaseSync } from 'node:sqlite';
import type { FastifyInstance } from 'fastify';
import type { ChapterContent } from '@acadoc/shared';

import type { Guards } from '../auth/guard.js';
import {
  chapterIds,
  deleteChapter,
  findChapter,
  insertChapter,
  listChapterSummaries,
  nextChapterPosition,
  normalizeChapterPositions,
  reorderChapters,
  updateChapter,
} from '../db/chapters.js';
import { touchProject } from '../db/projects.js';
import { notFoundError, validationError } from '../http/errors.js';
import {
  chapterOrderSchema,
  createChapterSchema,
  updateChapterSchema,
} from '../http/schemas.js';
import { parseInput } from '../http/validation.js';
import { currentUser, initialChapterContent, requireOwnedProject } from './helpers.js';

export interface ChaptersRoutesDeps {
  db: DatabaseSync;
  guards: Guards;
}

export function registerChaptersRoutes(
  app: FastifyInstance,
  deps: ChaptersRoutesDeps,
): void {
  const { db, guards } = deps;
  const authenticated = { preHandler: guards.requireUser };

  app.get('/api/projects/:id/chapters', authenticated, async (request) => {
    const user = currentUser(request);
    const { id } = request.params as { id: string };
    const project = requireOwnedProject(db, id, user.id);
    return { chapters: listChapterSummaries(db, project.id) };
  });

  app.post('/api/projects/:id/chapters', authenticated, async (request, reply) => {
    const user = currentUser(request);
    const { id } = request.params as { id: string };
    const project = requireOwnedProject(db, id, user.id);
    const body = parseInput(createChapterSchema, request.body, 'Dados do capítulo inválidos.');

    const chapter = insertChapter(db, {
      projectId: project.id,
      title: body.title,
      position: nextChapterPosition(db, project.id),
      content: initialChapterContent(body.title),
      included: true,
    });
    touchProject(db, project.id);

    return reply.status(201).send({ chapter });
  });

  app.get('/api/projects/:id/chapters/:cid', authenticated, async (request) => {
    const user = currentUser(request);
    const { id, cid } = request.params as { id: string; cid: string };
    const project = requireOwnedProject(db, id, user.id);
    const chapter = findChapter(db, project.id, cid);
    if (!chapter) throw notFoundError('Capítulo não encontrado.');
    return { chapter };
  });

  app.patch('/api/projects/:id/chapters/:cid', authenticated, async (request) => {
    const user = currentUser(request);
    const { id, cid } = request.params as { id: string; cid: string };
    const project = requireOwnedProject(db, id, user.id);
    const body = parseInput(updateChapterSchema, request.body, 'Dados do capítulo inválidos.');

    const existing = findChapter(db, project.id, cid);
    if (!existing) throw notFoundError('Capítulo não encontrado.');

    const chapter = updateChapter(db, project.id, cid, {
      title: body.title,
      content: body.content as ChapterContent | undefined,
      included: body.included,
    });
    if (!chapter) throw notFoundError('Capítulo não encontrado.');
    touchProject(db, project.id);

    return { chapter };
  });

  app.delete('/api/projects/:id/chapters/:cid', authenticated, async (request, reply) => {
    const user = currentUser(request);
    const { id, cid } = request.params as { id: string; cid: string };
    const project = requireOwnedProject(db, id, user.id);

    const existing = findChapter(db, project.id, cid);
    if (!existing) throw notFoundError('Capítulo não encontrado.');

    deleteChapter(db, project.id, cid);
    normalizeChapterPositions(db, project.id);
    touchProject(db, project.id);

    return reply.status(204).send();
  });

  app.put('/api/projects/:id/chapters/order', authenticated, async (request) => {
    const user = currentUser(request);
    const { id } = request.params as { id: string };
    const project = requireOwnedProject(db, id, user.id);
    const body = parseInput(chapterOrderSchema, request.body, 'Ordem de capítulos inválida.');

    const existingIds = chapterIds(db, project.id);
    const sameLength = body.ids.length === existingIds.length;
    const sameItems = sameLength && body.ids.every((chapterId) => existingIds.includes(chapterId));
    if (!sameItems) {
      throw validationError(
        'A lista de capítulos não corresponde a todos os capítulos do projeto.',
      );
    }

    reorderChapters(db, project.id, body.ids);
    touchProject(db, project.id);

    return { chapters: listChapterSummaries(db, project.id) };
  });
}
