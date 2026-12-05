import type { DatabaseSync } from 'node:sqlite';
import type { FastifyInstance } from 'fastify';

import type { Guards } from '../auth/guard.js';
import {
  deleteAcronym,
  findAcronym,
  findAcronymByKey,
  insertAcronym,
  listAcronyms,
  updateAcronym,
} from '../db/acronyms.js';
import { conflictError, notFoundError } from '../http/errors.js';
import { acronymInputSchema, acronymUpdateSchema } from '../http/schemas.js';
import { parseInput } from '../http/validation.js';
import { currentUser, loadProjectForUser } from './helpers.js';
import { t } from '@editmytex/shared';

export interface AcronymsRoutesDeps {
  db: DatabaseSync;
  guards: Guards;
}

function isUniqueViolation(error: unknown): boolean {
  return error instanceof Error && error.message.includes('UNIQUE constraint failed');
}

export function registerAcronymsRoutes(
  app: FastifyInstance,
  deps: AcronymsRoutesDeps,
): void {
  const { db, guards } = deps;
  const authenticated = { preHandler: guards.requireUser };

  app.get('/api/projects/:id/acronyms', authenticated, async (request) => {
    const user = currentUser(request);
    const { id } = request.params as { id: string };
    const { project } = loadProjectForUser(db, id, user);
    return { acronyms: listAcronyms(db, project.id) };
  });

  app.post('/api/projects/:id/acronyms', authenticated, async (request, reply) => {
    const user = currentUser(request);
    const { id } = request.params as { id: string };
    const { project } = loadProjectForUser(db, id, user, 'editor');
    const body = parseInput(acronymInputSchema, request.body, t('Dados da sigla inválidos.'));

    if (findAcronymByKey(db, project.id, body.key)) {
      throw conflictError('duplicate_key', t('Já existe uma sigla com essa chave.'));
    }

    try {
      const acronym = insertAcronym(db, {
        projectId: project.id,
        key: body.key,
        long: body.long,
      });
      return reply.status(201).send({ acronym });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw conflictError('duplicate_key', t('Já existe uma sigla com essa chave.'));
      }
      throw error;
    }
  });

  app.patch('/api/projects/:id/acronyms/:aid', authenticated, async (request) => {
    const user = currentUser(request);
    const { id, aid } = request.params as { id: string; aid: string };
    const { project } = loadProjectForUser(db, id, user, 'editor');
    const body = parseInput(acronymUpdateSchema, request.body, t('Dados da sigla inválidos.'));

    const existing = findAcronym(db, project.id, aid);
    if (!existing) throw notFoundError(t('Sigla não encontrada.'));

    if (body.key !== undefined && body.key !== existing.key) {
      const duplicate = findAcronymByKey(db, project.id, body.key);
      if (duplicate && duplicate.id !== aid) {
        throw conflictError('duplicate_key', t('Já existe uma sigla com essa chave.'));
      }
    }

    try {
      const acronym = updateAcronym(db, project.id, aid, body);
      if (!acronym) throw notFoundError(t('Sigla não encontrada.'));
      return { acronym };
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw conflictError('duplicate_key', t('Já existe uma sigla com essa chave.'));
      }
      throw error;
    }
  });

  app.delete('/api/projects/:id/acronyms/:aid', authenticated, async (request, reply) => {
    const user = currentUser(request);
    const { id, aid } = request.params as { id: string; aid: string };
    const { project } = loadProjectForUser(db, id, user, 'editor');

    const existing = findAcronym(db, project.id, aid);
    if (!existing) throw notFoundError(t('Sigla não encontrada.'));

    deleteAcronym(db, project.id, aid);
    return reply.status(204).send();
  });
}
