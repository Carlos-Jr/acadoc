import { createHash, randomBytes } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import type { FastifyReply } from 'fastify';
import type { User } from '@editmytex/shared';

import type { Config } from '../config.js';
import {
  deleteExpiredSessions,
  deleteSession,
  deleteUserSessions,
  findSessionUser,
  insertSession,
} from '../db/sessions.js';

export const SESSION_COOKIE = 'editmytex_session';
/** Cookie usado antes da troca do nome do projeto; continua aceito. */
export const LEGACY_SESSION_COOKIE = 'acadoc_session';

/** Token da sessão no pedido, no cookie atual ou no anterior. */
export function sessionTokenFrom(cookies: Record<string, string | undefined>): string | undefined {
  return cookies[SESSION_COOKIE] || cookies[LEGACY_SESSION_COOKIE] || undefined;
}
export const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;

export interface CreatedSession {
  token: string;
  expiresAt: string;
}

export function hashSessionToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

/** Cria uma sessão no banco e devolve o token em claro (só o hash é guardado). */
export function createSession(db: DatabaseSync, userId: string): CreatedSession {
  const token = randomBytes(32).toString('base64url');
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS).toISOString();
  insertSession(db, { tokenHash: hashSessionToken(token), userId, expiresAt });
  deleteExpiredSessions(db);
  return { token, expiresAt };
}

/** Devolve o usuário da sessão, removendo-a se estiver expirada. */
export function resolveSession(db: DatabaseSync, token: string): User | null {
  const tokenHash = hashSessionToken(token);
  const session = findSessionUser(db, tokenHash);
  if (!session) return null;

  if (Date.parse(session.expiresAt) <= Date.now()) {
    deleteSession(db, tokenHash);
    return null;
  }
  return session.user;
}

export function destroySession(db: DatabaseSync, token: string): void {
  deleteSession(db, hashSessionToken(token));
}

/** Encerra as sessões do usuário, mantendo a atual quando informada. */
export function destroyOtherSessions(
  db: DatabaseSync,
  userId: string,
  currentToken: string | null,
): void {
  deleteUserSessions(db, userId, currentToken ? hashSessionToken(currentToken) : undefined);
}

export function setSessionCookie(
  reply: FastifyReply,
  config: Config,
  session: CreatedSession,
): void {
  reply.setCookie(SESSION_COOKIE, session.token, {
    path: '/',
    httpOnly: true,
    sameSite: 'lax',
    secure: config.cookieSecure,
    expires: new Date(session.expiresAt),
    maxAge: Math.floor(SESSION_TTL_MS / 1000),
  });
}

export function clearSessionCookie(reply: FastifyReply): void {
  reply.clearCookie(SESSION_COOKIE, { path: '/' });
  reply.clearCookie(LEGACY_SESSION_COOKIE, { path: '/' });
}
