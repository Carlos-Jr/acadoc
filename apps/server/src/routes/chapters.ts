import { t, contentHash } from '@editmytex/shared';
import type { DatabaseSync } from 'node:sqlite';
import type { FastifyInstance } from 'fastify';
import type { ChapterContent } from '@editmytex/shared';

import type { Guards } from '../auth/guard.js';
import type { Config } from '../config.js';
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
import { withTransaction } from '../db/index.js';
import { touchProject } from '../db/projects.js';
import { addWritingDelta } from '../db/stats.js';
import { createCommit, latestCommit } from '../history/commits.js';
import { lockedError, notFoundError, validationError } from '../http/errors.js';
import {
  chapterOrderSchema,
  createChapterSchema,
  updateChapterSchema,
} from '../http/schemas.js';
import { parseInput } from '../http/validation.js';
import { isoDate } from '../utils/dates.js';
import { countDocumentWords } from '../utils/words.js';
import type { PresenceRegistry } from '../presence/index.js';
import { currentUser, initialChapterContent, loadProjectForUser } from './helpers.js';
import { presenceSessionKey } from './presence.js';

/** Intervalo mínimo entre dois pontos automáticos do projeto. */
const AUTO_COMMIT_INTERVAL_MS = 10 * 60 * 1000;

/**
 * Compara duas versões ISO do capítulo.
 *
 * Datas equivalentes em fusos diferentes não são conflito; valores que não são
 * datas são comparados como texto.
 */
function sameVersion(base: string, current: string): boolean {
  if (base === current) return true;
  const baseTime = Date.parse(base);
  const currentTime = Date.parse(current);
  if (!Number.isFinite(baseTime) || !Number.isFinite(currentTime)) return false;
  return baseTime === currentTime;
}

export interface ChaptersRoutesDeps {
  db: DatabaseSync;
  config: Config;
  guards: Guards;
  /** Bloqueios de escrita por capítulo (423 para quem não os detém). */
  presence: PresenceRegistry;
}

export function registerChaptersRoutes(
  app: FastifyInstance,
  deps: ChaptersRoutesDeps,
): void {
  const { db, config, guards, presence } = deps;
  const authenticated = { preHandler: guards.requireUser };

  app.get('/api/projects/:id/chapters', authenticated, async (request) => {
    const user = currentUser(request);
    const { id } = request.params as { id: string };
    const { project } = loadProjectForUser(db, id, user);
    return { chapters: listChapterSummaries(db, project.id) };
  });

  app.post('/api/projects/:id/chapters', authenticated, async (request, reply) => {
    const user = currentUser(request);
    const { id } = request.params as { id: string };
    const { project } = loadProjectForUser(db, id, user, 'editor');
    const body = parseInput(createChapterSchema, request.body, t('Dados do capítulo inválidos.'));

    const chapter = insertChapter(db, {
      projectId: project.id,
      title: body.title,
      position: nextChapterPosition(db, project.id),
      kind: body.kind ?? 'chapter',
      content: initialChapterContent(body.title),
      included: true,
    });
    touchProject(db, project.id);

    return reply.status(201).send({ chapter });
  });

  app.get('/api/projects/:id/chapters/:cid', authenticated, async (request) => {
    const user = currentUser(request);
    const { id, cid } = request.params as { id: string; cid: string };
    const { project } = loadProjectForUser(db, id, user);
    const chapter = findChapter(db, project.id, cid);
    if (!chapter) throw notFoundError(t('Capítulo não encontrado.'));
    return { chapter };
  });

  app.patch('/api/projects/:id/chapters/:cid', authenticated, async (request, reply) => {
    const user = currentUser(request);
    const { id, cid } = request.params as { id: string; cid: string };
    const { project } = loadProjectForUser(db, id, user, 'editor');
    const body = parseInput(updateChapterSchema, request.body, t('Dados do capítulo inválidos.'));

    const existing = findChapter(db, project.id, cid);
    if (!existing) throw notFoundError(t('Capítulo não encontrado.'));

    // Bloqueio de escrita: só o TEXTO é protegido. Título, notas, meta,
    // inclusão no PDF e tipo continuam livres. A sessão que pediu o bloqueio
    // (cabeçalho X-Presence-Session) pode gravar; outra sessão — inclusive do
    // mesmo usuário em outra aba — recebe 423 enquanto o dono estiver ativo.
    if (body.content !== undefined) {
      const lock = presence.lockForChapter(project.id, cid);
      if (lock && lock.sessionKey !== presenceSessionKey(request)) {
        throw lockedError(t('{displayName} está editando este capítulo.', { displayName: lock.displayName }));
      }
    }

    // Controle otimista: um texto mais novo de outra fonte nunca é sobrescrito em
    // silêncio. Só o TEXTO conta: alterar título, notas, meta ou inclusão no PDF
    // não gera conflito. O cliente envia o hash do texto em que se baseou; a data
    // (baseUpdatedAt) fica como reserva para clientes antigos.
    const textConflict =
      body.content !== undefined &&
      (body.baseContentHash
        ? body.baseContentHash !== contentHash(existing.content)
        : Boolean(body.baseUpdatedAt) && !sameVersion(body.baseUpdatedAt!, existing.updatedAt));
    if (textConflict) {
      return reply.status(409).send({
        error: 'conflict',
        message:
          t('Este capítulo foi alterado em outro lugar. Carregamos a versão mais recente; ') +
          t('suas últimas alterações continuam no histórico.'),
        chapter: existing,
      });
    }

    const content = body.content as ChapterContent | undefined;
    const contentChanged =
      content !== undefined && JSON.stringify(content) !== JSON.stringify(existing.content);

    const chapter = withTransaction(db, () => {
      const updated = updateChapter(db, project.id, cid, {
        title: body.title,
        content,
        included: body.included,
        kind: body.kind,
        wordGoal: body.wordGoal,
        notes: body.notes,
      });
      if (!updated) throw notFoundError(t('Capítulo não encontrado.'));

      if (contentChanged) {
        addWritingDelta(db, {
          projectId: project.id,
          userId: user.id,
          date: isoDate(),
          delta:
            countDocumentWords(updated.content) - countDocumentWords(existing.content),
        });

        // O ponto automático só é criado depois de salvar o texto e quando o
        // último ponto do projeto já tem mais de 10 minutos.
        const last = latestCommit(db, project.id);
        const stale =
          !last || Date.now() - Date.parse(last.createdAt) > AUTO_COMMIT_INTERVAL_MS;
        if (stale) {
          createCommit(
            db,
            { projectId: project.id, userId: user.id, trigger: 'auto' },
            { config },
          );
        }
      }

      return updated;
    });

    touchProject(db, project.id);
    return { chapter };
  });

  app.delete('/api/projects/:id/chapters/:cid', authenticated, async (request, reply) => {
    const user = currentUser(request);
    const { id, cid } = request.params as { id: string; cid: string };
    const { project } = loadProjectForUser(db, id, user, 'editor');

    const existing = findChapter(db, project.id, cid);
    if (!existing) throw notFoundError(t('Capítulo não encontrado.'));

    deleteChapter(db, project.id, cid);
    normalizeChapterPositions(db, project.id);
    touchProject(db, project.id);

    return reply.status(204).send();
  });

  app.put('/api/projects/:id/chapters/order', authenticated, async (request) => {
    const user = currentUser(request);
    const { id } = request.params as { id: string };
    const { project } = loadProjectForUser(db, id, user, 'editor');
    const body = parseInput(chapterOrderSchema, request.body, t('Ordem de capítulos inválida.'));

    const existingIds = chapterIds(db, project.id);
    const sameLength = body.ids.length === existingIds.length;
    const sameItems = sameLength && body.ids.every((chapterId) => existingIds.includes(chapterId));
    if (!sameItems) {
      throw validationError(
        t('A lista de capítulos não corresponde a todos os capítulos do projeto.'),
      );
    }

    reorderChapters(db, project.id, body.ids);
    touchProject(db, project.id);

    return { chapters: listChapterSummaries(db, project.id) };
  });
}
