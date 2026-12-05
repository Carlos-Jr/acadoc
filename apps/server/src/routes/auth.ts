import type { DatabaseSync } from 'node:sqlite';
import type { FastifyInstance } from 'fastify';

import type { Config } from '../config.js';
import {
  DUMMY_PASSWORD_HASH,
  DUMMY_PASSWORD_SALT,
  hashPassword,
  verifyPassword,
} from '../auth/password.js';
import type { LoginRateLimiter } from '../auth/rate-limit.js';
import type { Guards } from '../auth/guard.js';
import {
  clearSessionCookie,
  createSession,
  destroyOtherSessions,
  destroySession,
  sessionTokenFrom,
  setSessionCookie,
} from '../auth/sessions.js';
import { findUserById, findUserByUsername, toPublicUser, updateUser } from '../db/users.js';
import { HttpError, unauthorizedError, tooManyRequestsError } from '../http/errors.js';
import { changePasswordSchema, loginSchema } from '../http/schemas.js';
import { parseInput } from '../http/validation.js';
import { currentUser } from './helpers.js';
import { t } from '@editmytex/shared';

export interface AuthRoutesDeps {
  db: DatabaseSync;
  config: Config;
  limiter: LoginRateLimiter;
  guards: Guards;
}

export function registerAuthRoutes(app: FastifyInstance, deps: AuthRoutesDeps): void {
  const { db, config, limiter, guards } = deps;

  app.post('/api/auth/login', async (request, reply) => {
    const body = parseInput(loginSchema, request.body, t('Dados de login inválidos.'));
    const rateKey = `${body.username.toLowerCase()}|${request.ip}`;

    limiter.cleanup();
    if (limiter.isBlocked(rateKey)) {
      throw tooManyRequestsError(
        t('Muitas tentativas de login. Aguarde um minuto e tente novamente.'),
      );
    }

    const record = findUserByUsername(db, body.username);
    const valid = record
      ? await verifyPassword(body.password, record.passwordHash, record.passwordSalt)
      : await verifyPassword(body.password, DUMMY_PASSWORD_HASH, DUMMY_PASSWORD_SALT);

    if (!record || !valid) {
      limiter.recordFailure(rateKey);
      throw new HttpError(401, 'invalid_credentials', t('Usuário ou senha incorretos.'));
    }

    limiter.reset(rateKey);
    const session = createSession(db, record.id);
    setSessionCookie(reply, config, session);
    return { user: toPublicUser(record) };
  });

  app.post('/api/auth/logout', async (request, reply) => {
    const token = sessionTokenFrom(request.cookies);
    if (token) destroySession(db, token);
    clearSessionCookie(reply);
    return reply.status(204).send();
  });

  app.get('/api/auth/me', { preHandler: guards.requireUser }, async (request) => {
    return { user: currentUser(request) };
  });

  app.post(
    '/api/auth/password',
    { preHandler: guards.requireUser },
    async (request, reply) => {
      const user = currentUser(request);
      const body = parseInput(
        changePasswordSchema,
        request.body,
        t('Dados de alteração de senha inválidos.'),
      );

      const record = findUserById(db, user.id);
      if (!record) throw unauthorizedError();

      const valid = await verifyPassword(
        body.currentPassword,
        record.passwordHash,
        record.passwordSalt,
      );
      if (!valid) {
        throw new HttpError(400, 'invalid_password', t('A senha atual está incorreta.'));
      }

      const { hash, salt } = await hashPassword(body.newPassword);
      updateUser(db, record.id, { passwordHash: hash, passwordSalt: salt });
      destroyOtherSessions(db, record.id, request.sessionToken);

      return reply.status(204).send();
    },
  );
}
