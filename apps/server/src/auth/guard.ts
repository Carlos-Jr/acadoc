import type { DatabaseSync } from 'node:sqlite';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { User } from '@editmytex/shared';

import type { Config } from '../config.js';
import { forbiddenError, unauthorizedError } from '../http/errors.js';
import { SESSION_COOKIE, resolveSession } from './sessions.js';

declare module 'fastify' {
  interface FastifyRequest {
    /** Usuário autenticado; preenchido pelos guards. */
    user: User | null;
    /** Token da sessão atual; preenchido pelos guards. */
    sessionToken: string | null;
  }
}

export type Guard = (request: FastifyRequest, _reply: FastifyReply) => Promise<void>;

export interface Guards {
  requireUser: Guard;
  requireAdmin: Guard;
}

export function createGuards(db: DatabaseSync, _config: Config): Guards {
  const requireUser: Guard = async (request) => {
    const token = request.cookies[SESSION_COOKIE];
    if (!token) throw unauthorizedError();

    const user = resolveSession(db, token);
    if (!user) throw unauthorizedError();

    request.user = user;
    request.sessionToken = token;
  };

  const requireAdmin: Guard = async (request, reply) => {
    await requireUser(request, reply);
    if (request.user?.role !== 'admin') {
      throw forbiddenError('Esta ação é restrita a administradores.');
    }
  };

  return { requireUser, requireAdmin };
}
