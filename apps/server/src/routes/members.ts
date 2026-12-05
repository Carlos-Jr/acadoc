import type { DatabaseSync } from 'node:sqlite';
import type { FastifyInstance } from 'fastify';

import type { Guards } from '../auth/guard.js';
import {
  deleteMember,
  insertMember,
  listMembers,
  updateMemberRole,
} from '../db/members.js';
import { findUserByUsername } from '../db/users.js';
import { conflictError, notFoundError } from '../http/errors.js';
import { addMemberSchema, updateMemberSchema } from '../http/schemas.js';
import { parseInput } from '../http/validation.js';
import { currentUser, loadProjectForUser } from './helpers.js';
import { t } from '@editmytex/shared';

export interface MembersRoutesDeps {
  db: DatabaseSync;
  guards: Guards;
}

export function registerMembersRoutes(app: FastifyInstance, deps: MembersRoutesDeps): void {
  const { db, guards } = deps;
  const authenticated = { preHandler: guards.requireUser };

  app.get('/api/projects/:id/members', authenticated, async (request) => {
    const user = currentUser(request);
    const { id } = request.params as { id: string };
    const { project } = loadProjectForUser(db, id, user);
    return { members: listMembers(db, project.id) };
  });

  app.post('/api/projects/:id/members', authenticated, async (request, reply) => {
    const user = currentUser(request);
    const { id } = request.params as { id: string };
    const { project } = loadProjectForUser(db, id, user, 'owner');
    const body = parseInput(addMemberSchema, request.body, t('Dados do membro inválidos.'));

    const target = findUserByUsername(db, body.username);
    if (!target) throw notFoundError(t('Usuário não encontrado.'));

    if (target.id === user.id) {
      throw conflictError('already_member', t('Você já é o dono deste projeto.'));
    }

    const existing = listMembers(db, project.id).find(
      (member) => member.userId === target.id,
    );
    if (existing) {
      throw conflictError('already_member', t('Este usuário já participa do projeto.'));
    }

    const member = insertMember(db, {
      projectId: project.id,
      user: { id: target.id, username: target.username, displayName: target.displayName },
      role: body.role,
    });

    return reply.status(201).send({ member });
  });

  app.patch('/api/projects/:id/members/:userId', authenticated, async (request) => {
    const user = currentUser(request);
    const { id, userId } = request.params as { id: string; userId: string };
    const { project } = loadProjectForUser(db, id, user, 'owner');
    const body = parseInput(updateMemberSchema, request.body, t('Dados do membro inválidos.'));

    const members = listMembers(db, project.id);
    const target = members.find((member) => member.userId === userId);
    if (!target) throw notFoundError(t('Membro não encontrado.'));
    if (target.role === 'owner') {
      throw conflictError(
        'owner_role',
        t('O papel do dono do projeto não pode ser alterado.'),
      );
    }

    updateMemberRole(db, project.id, userId, body.role);
    const updated = listMembers(db, project.id).find((member) => member.userId === userId);
    if (!updated) throw notFoundError(t('Membro não encontrado.'));
    return { member: updated };
  });

  app.delete('/api/projects/:id/members/:userId', authenticated, async (request, reply) => {
    const user = currentUser(request);
    const { id, userId } = request.params as { id: string; userId: string };
    const { project } = loadProjectForUser(db, id, user, 'owner');

    const members = listMembers(db, project.id);
    const target = members.find((member) => member.userId === userId);
    if (!target) throw notFoundError(t('Membro não encontrado.'));
    if (target.role === 'owner') {
      throw conflictError('owner_role', t('O dono do projeto não pode ser removido.'));
    }

    deleteMember(db, project.id, userId);
    return reply.status(204).send();
  });
}
