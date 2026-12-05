import type { DatabaseSync } from 'node:sqlite';
import type { User } from '@editmytex/shared';

import type { Config } from '../config.js';
import { countUsers, insertUser, toPublicUser } from '../db/users.js';
import { hashPassword } from './password.js';

/**
 * Cria o administrador inicial quando o banco ainda não tem usuários.
 * Em produção é obrigatório definir ADMIN_PASSWORD; em desenvolvimento,
 * usa-se admin/admin com um aviso no log.
 */
export async function ensureAdmin(db: DatabaseSync, config: Config): Promise<User | null> {
  if (countUsers(db) > 0) return null;

  let password = config.adminPassword;
  if (!password) {
    if (config.isProduction) {
      throw new Error(
        'ADMIN_PASSWORD não foi definida. Na primeira inicialização é obrigatório informar ' +
          'ADMIN_USERNAME e ADMIN_PASSWORD para criar o administrador.',
      );
    }
    password = 'admin';
    console.warn(
      '[editmytex] ADMIN_PASSWORD não definida; criando o usuário administrador com a senha padrão "admin". ' +
        'Defina ADMIN_PASSWORD antes de usar em produção.',
    );
  }

  const { hash, salt } = await hashPassword(password);
  const user = insertUser(db, {
    username: config.adminUsername,
    displayName: 'Administrador',
    role: 'admin',
    passwordHash: hash,
    passwordSalt: salt,
  });

  console.info(`[editmytex] Administrador inicial criado: ${user.username}.`);
  return toPublicUser(user);
}
