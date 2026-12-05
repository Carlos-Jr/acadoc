/**
 * Rotas de presença e bloqueio de escrita por capítulo.
 *
 * Estado em memória (ver `src/presence`), sem banco: ler a presença exige o
 * mesmo acesso do projeto (dono, editor ou revisor); quem não participa recebe
 * 404, como em qualquer recurso de projeto alheio.
 */
import type { DatabaseSync } from 'node:sqlite';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';

import type { Guards } from '../auth/guard.js';
import { validationError } from '../http/errors.js';
import { parseInput } from '../http/validation.js';
import type { PresenceRegistry } from '../presence/index.js';
import { currentUser, loadProjectForUser } from './helpers.js';
import { t } from '@editmytex/shared';

export const presenceHeartbeatSchema = z.object({
  sessionKey: z
    .string()
    .trim()
    .min(1, t('O identificador da sessão é inválido.'))
    .max(200, t('O identificador da sessão é inválido.')),
  chapterId: z.string().max(200).nullable(),
  blockIndex: z.number().int().min(0).max(1_000_000).nullable(),
  typing: z.boolean(),
  wantsLock: z.boolean(),
  takeOver: z.boolean().optional(),
});

const leaveSchema = z.object({
  sessionKey: z
    .string()
    .trim()
    .min(1, t('O identificador da sessão é inválido.'))
    .max(200, t('O identificador da sessão é inválido.')),
});

/**
 * `sendBeacon` envia um Blob; dependendo do tipo declarado o Fastify entrega o
 * corpo já como objeto (application/json) ou como texto (text/plain). As duas
 * formas são aceitas.
 */
function parseSessionKey(body: unknown): string {
  if (typeof body === 'string') {
    const trimmed = body.trim();
    if (!trimmed) throw validationError(t('Informe a sessão que está saindo.'));
    try {
      return parseInput(leaveSchema, JSON.parse(trimmed), t('Dados da saída inválidos.')).sessionKey;
    } catch (error) {
      if (error instanceof SyntaxError) {
        throw validationError(t('Dados da saída inválidos.'));
      }
      throw error;
    }
  }
  return parseInput(leaveSchema, body, t('Dados da saída inválidos.')).sessionKey;
}

/**
 * Cabeçalho que identifica a sessão do editor nas escritas no conteúdo.
 * Cliente sem presença (testes, integrações) pode omiti-lo.
 */
export function presenceSessionKey(request: FastifyRequest): string | null {
  const raw = request.headers['x-presence-session'];
  const value = Array.isArray(raw) ? raw[0] : raw;
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export interface PresenceRoutesDeps {
  db: DatabaseSync;
  guards: Guards;
  presence: PresenceRegistry;
}

export function registerPresenceRoutes(
  app: FastifyInstance,
  deps: PresenceRoutesDeps,
): void {
  const { db, guards, presence } = deps;
  const authenticated = { preHandler: guards.requireUser };

  app.post('/api/projects/:id/presence', authenticated, async (request) => {
    const user = currentUser(request);
    const { id } = request.params as { id: string };
    const { project, role } = loadProjectForUser(db, id, user);
    const body = parseInput(
      presenceHeartbeatSchema,
      request.body,
      t('Dados de presença inválidos.'),
    );

    return presence.heartbeat({
      projectId: project.id,
      userId: user.id,
      displayName: user.displayName,
      sessionKey: body.sessionKey,
      chapterId: body.chapterId,
      blockIndex: body.blockIndex,
      typing: body.typing,
      wantsLock: body.wantsLock,
      takeOver: body.takeOver === true,
      // Revisor aparece na presença, mas nunca recebe o bloqueio de escrita.
      canWrite: role !== 'reviewer',
    });
  });

  app.post('/api/projects/:id/presence/leave', authenticated, async (request, reply) => {
    const user = currentUser(request);
    const { id } = request.params as { id: string };
    const { project } = loadProjectForUser(db, id, user);

    presence.leave(project.id, parseSessionKey(request.body));
    return reply.status(204).send();
  });

  app.delete('/api/projects/:id/presence', authenticated, async (request, reply) => {
    const user = currentUser(request);
    const { id } = request.params as { id: string };
    const { project } = loadProjectForUser(db, id, user);
    const query = request.query as { sessionKey?: string };

    if (typeof query.sessionKey !== 'string' || query.sessionKey.trim() === '') {
      throw validationError(t('Informe a sessão que está saindo.'));
    }

    presence.leave(project.id, query.sessionKey.trim());
    return reply.status(204).send();
  });
}
