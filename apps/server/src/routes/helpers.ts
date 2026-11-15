import type { DatabaseSync } from 'node:sqlite';
import type { FastifyRequest } from 'fastify';
import type { ChapterContent, Project, User } from '@acadoc/shared';

import { findProjectForUser } from '../db/projects.js';
import { notFoundError, unauthorizedError } from '../http/errors.js';

/** Usuário autenticado da requisição (os guards já validaram a sessão). */
export function currentUser(request: FastifyRequest): User {
  if (!request.user) throw unauthorizedError();
  return request.user;
}

/**
 * Busca o projeto garantindo o isolamento por usuário: projeto inexistente e
 * projeto de outro usuário produzem o mesmo 404.
 */
export function requireOwnedProject(
  db: DatabaseSync,
  projectId: string,
  userId: string,
): Project {
  const project = findProjectForUser(db, projectId, userId);
  if (!project) throw notFoundError('Projeto não encontrado.');
  return project;
}

/** Conteúdo inicial de um capítulo: título de nível 1 e parágrafo vazio. */
export function initialChapterContent(title: string): ChapterContent {
  return {
    type: 'doc',
    content: [
      {
        type: 'heading',
        attrs: { level: 1 },
        content: [{ type: 'text', text: title }],
      },
      { type: 'paragraph' },
    ],
  };
}
