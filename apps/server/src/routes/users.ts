import { rm } from 'node:fs/promises';
import type { DatabaseSync } from 'node:sqlite';
import type { FastifyInstance } from 'fastify';

import { projectDataDir, type Config } from '../config.js';
import type { Guards } from '../auth/guard.js';
import { hashPassword } from '../auth/password.js';
import {
  countAdmins,
  deleteUser,
  findUserById,
  findUserByUsername,
  insertUser,
  listUsers,
  toPublicUser,
  updateUser,
  type UserRecord,
} from '../db/users.js';
import { listOwnedProjects } from '../db/projects.js';
import { conflictError, notFoundError } from '../http/errors.js';
import { createUserSchema, updateUserSchema } from '../http/schemas.js';
import { parseInput } from '../http/validation.js';
import { currentUser } from './helpers.js';
import { t } from '@editmytex/shared';

export interface UsersRoutesDeps {
  db: DatabaseSync;
  config: Config;
  guards: Guards;
}

export function registerUsersRoutes(app: FastifyInstance, deps: UsersRoutesDeps): void {
  const { db, config, guards } = deps;
  const onlyAdmin = { preHandler: guards.requireAdmin };

  app.get('/api/users', onlyAdmin, async () => {
    return { users: listUsers(db) };
  });

  app.post('/api/users', onlyAdmin, async (request, reply) => {
    const body = parseInput(createUserSchema, request.body, t('Dados do usuário inválidos.'));

    if (findUserByUsername(db, body.username)) {
      throw conflictError('duplicate', t('Nome de usuário já está em uso.'));
    }

    const { hash, salt } = await hashPassword(body.password);
    let user: UserRecord;
    try {
      user = insertUser(db, {
        username: body.username,
        displayName: body.displayName,
        role: body.role,
        passwordHash: hash,
        passwordSalt: salt,
      });
    } catch (error) {
      if (error instanceof Error && error.message.includes('UNIQUE constraint failed')) {
        throw conflictError('duplicate', t('Nome de usuário já está em uso.'));
      }
      throw error;
    }

    return reply.status(201).send({ user: toPublicUser(user) });
  });

  app.patch('/api/users/:id', onlyAdmin, async (request) => {
    const { id } = request.params as { id: string };
    const body = parseInput(updateUserSchema, request.body, t('Dados do usuário inválidos.'));

    const target = findUserById(db, id);
    if (!target) throw notFoundError(t('Usuário não encontrado.'));

    if (body.role !== undefined && body.role !== target.role) {
      if (target.role === 'admin' && countAdmins(db) <= 1) {
        throw conflictError(
          'last_admin',
          t('Não é possível rebaixar o último administrador.'),
        );
      }
    }

    let passwordPatch: { passwordHash: string; passwordSalt: string } | undefined;
    if (body.password !== undefined) {
      const { hash, salt } = await hashPassword(body.password);
      passwordPatch = { passwordHash: hash, passwordSalt: salt };
    }

    const updated = updateUser(db, id, {
      displayName: body.displayName,
      role: body.role,
      ...passwordPatch,
    });
    if (!updated) throw notFoundError(t('Usuário não encontrado.'));

    return { user: toPublicUser(updated) };
  });

  app.delete('/api/users/:id', onlyAdmin, async (request, reply) => {
    const { id } = request.params as { id: string };
    const actor = currentUser(request);

    const target = findUserById(db, id);
    if (!target) throw notFoundError(t('Usuário não encontrado.'));

    if (actor.id === target.id) {
      throw conflictError(
        'cannot_delete_self',
        t('O administrador não pode remover a própria conta.'),
      );
    }

    if (target.role === 'admin' && countAdmins(db) <= 1) {
      throw conflictError('last_admin', t('Não é possível remover o último administrador.'));
    }

    const projects = listOwnedProjects(db, target.id);
    deleteUser(db, id);
    await Promise.all(
      projects.map((project) =>
        rm(projectDataDir(config, project.id), { recursive: true, force: true }).catch(
          () => undefined,
        ),
      ),
    );

    return reply.status(204).send();
  });
}
