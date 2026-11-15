import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import {
  createTestContext,
  createUserViaAdmin,
  login,
  loginAs,
  type TestContext,
} from './helpers.js';

describe('gestão de usuários', () => {
  let context: TestContext;

  beforeEach(async () => {
    context = await createTestContext();
  });

  afterEach(async () => {
    await context.close();
  });

  it('admin cria, lista e atualiza usuários', async () => {
    const { cookie } = await login(context.app);

    const created = await context.app.inject({
      method: 'POST',
      url: '/api/users',
      headers: { cookie },
      payload: {
        username: 'maria',
        displayName: 'Maria Silva',
        password: 'senha1234',
        role: 'user',
      },
    });
    expect(created.statusCode).toBe(201);
    const user = created.json<{ user: Record<string, unknown> }>().user;
    expect(user).toMatchObject({ username: 'maria', displayName: 'Maria Silva', role: 'user' });
    expect(user).not.toHaveProperty('password');
    expect(user).not.toHaveProperty('passwordHash');

    const list = await context.app.inject({
      method: 'GET',
      url: '/api/users',
      headers: { cookie },
    });
    expect(list.statusCode).toBe(200);
    expect(list.json<{ users: unknown[] }>().users).toHaveLength(2);

    const updated = await context.app.inject({
      method: 'PATCH',
      url: `/api/users/${String(user.id)}`,
      headers: { cookie },
      payload: { displayName: 'Maria Souza', password: 'outraSenha123' },
    });
    expect(updated.statusCode).toBe(200);
    expect(updated.json()).toMatchObject({ user: { displayName: 'Maria Souza' } });

    const loginWithNewPassword = await login(context.app, {
      username: 'maria',
      password: 'outraSenha123',
    });
    expect(loginWithNewPassword.response.statusCode).toBe(200);
  });

  it('recusa nome de usuário duplicado e dados inválidos', async () => {
    const { cookie } = await login(context.app);
    await createUserViaAdmin(context.app, cookie, {
      username: 'joao',
      password: 'senha1234',
    });

    const duplicate = await context.app.inject({
      method: 'POST',
      url: '/api/users',
      headers: { cookie },
      payload: {
        username: 'JOAO',
        displayName: 'João',
        password: 'senha1234',
        role: 'user',
      },
    });
    expect(duplicate.statusCode).toBe(409);
    expect(duplicate.json()).toMatchObject({ error: 'duplicate' });

    const invalid = await context.app.inject({
      method: 'POST',
      url: '/api/users',
      headers: { cookie },
      payload: {
        username: 'ab',
        displayName: '',
        password: '123',
        role: 'user',
      },
    });
    expect(invalid.statusCode).toBe(400);
    expect(invalid.json()).toMatchObject({ error: 'validation' });
  });

  it('nega as rotas de administração para usuários comuns', async () => {
    const { cookie: adminCookie } = await login(context.app);
    await createUserViaAdmin(context.app, adminCookie, {
      username: 'comum',
      password: 'senha1234',
    });
    const userCookie = await loginAs(context.app, 'comum', 'senha1234');

    const list = await context.app.inject({
      method: 'GET',
      url: '/api/users',
      headers: { cookie: userCookie },
    });
    expect(list.statusCode).toBe(403);
    expect(list.json()).toMatchObject({ error: 'forbidden' });

    const create = await context.app.inject({
      method: 'POST',
      url: '/api/users',
      headers: { cookie: userCookie },
      payload: {
        username: 'outro',
        displayName: 'Outro',
        password: 'senha1234',
        role: 'user',
      },
    });
    expect(create.statusCode).toBe(403);
  });

  it('impede que o admin remova a própria conta', async () => {
    const { cookie, response } = await login(context.app);
    const admin = response.json<{ user: { id: string } }>().user;

    const removeSelf = await context.app.inject({
      method: 'DELETE',
      url: `/api/users/${admin.id}`,
      headers: { cookie },
    });
    expect(removeSelf.statusCode).toBe(409);
    expect(removeSelf.json()).toMatchObject({ error: 'cannot_delete_self' });
  });

  it('impede rebaixar o último administrador', async () => {
    const { cookie, response } = await login(context.app);
    const admin = response.json<{ user: { id: string } }>().user;

    const demote = await context.app.inject({
      method: 'PATCH',
      url: `/api/users/${admin.id}`,
      headers: { cookie },
      payload: { role: 'user' },
    });
    expect(demote.statusCode).toBe(409);
    expect(demote.json()).toMatchObject({ error: 'last_admin' });
  });

  it('permite remover outro usuário', async () => {
    const { cookie } = await login(context.app);
    const user = await createUserViaAdmin(context.app, cookie, {
      username: 'remover',
      password: 'senha1234',
    });

    const removed = await context.app.inject({
      method: 'DELETE',
      url: `/api/users/${user.id}`,
      headers: { cookie },
    });
    expect(removed.statusCode).toBe(204);

    const list = await context.app.inject({
      method: 'GET',
      url: '/api/users',
      headers: { cookie },
    });
    const usernames = list.json<{ users: { username: string }[] }>().users.map((u) => u.username);
    expect(usernames).not.toContain('remover');
  });
});
