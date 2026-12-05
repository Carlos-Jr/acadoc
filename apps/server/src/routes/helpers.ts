import type { DatabaseSync } from 'node:sqlite';
import type { FastifyRequest } from 'fastify';
import {
  t,
  chapterOutline,
  type ChapterContent,
  type DocumentLanguage,
  type ProjectRole,
  type TemplateId,
  type User,
} from '@editmytex/shared';

import {
  findProjectAccess,
  roleAtLeast,
  type ProjectAccess,
} from '../db/projects.js';
import { forbiddenError, notFoundError, unauthorizedError } from '../http/errors.js';

/** Usuário autenticado da requisição (os guards já validaram a sessão). */
export function currentUser(request: FastifyRequest): User {
  if (!request.user) throw unauthorizedError();
  return request.user;
}

/**
 * Autorização centralizada por projeto.
 *
 * Projeto inexistente, projeto de outro usuário e usuário sem vínculo geram o
 * mesmo 404 (não revelamos a existência de projetos alheios). Quando o vínculo
 * existe mas o papel é insuficiente, responde 403.
 */
export function loadProjectForUser(
  db: DatabaseSync,
  projectId: string,
  user: User,
  minRole: ProjectRole = 'reviewer',
): ProjectAccess {
  const access = findProjectAccess(db, projectId, user.id);
  if (!access) throw notFoundError(t('Projeto não encontrado.'));
  if (!roleAtLeast(access.role, minRole)) {
    throw forbiddenError(
      minRole === 'owner'
        ? t('Apenas o dono do projeto pode realizar esta ação.')
        : t('Seu acesso a este projeto não permite esta ação.'),
    );
  }
  return access;
}

/** Conteúdo inicial de um capítulo: título de nível 1 e um parágrafo vazio. */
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

/**
 * Estrutura guiada de um capítulo novo (seções sugeridas e dicas de escrita).
 * A implementação é a de `@editmytex/shared`, fonte única para editor e servidor.
 */
export function chapterOutlineContent(
  template: TemplateId,
  title: string,
  language: DocumentLanguage = 'pt-BR',
): ChapterContent {
  const build: (
    template: TemplateId,
    title: string,
    language?: DocumentLanguage,
  ) => ChapterContent = chapterOutline;
  return build(template, title, language);
}
