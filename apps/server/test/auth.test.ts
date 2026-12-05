import { createHash } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { createTestContext, login, sessionCookie, type TestContext } from './helpers.js';

describe('autenticação', () => {
  let context: TestContext;

  beforeEach(async () => {
    context = await createTestContext();
  });

  afterEach(async () => {
    await context.close();
  });

  it('faz login, consulta /me e encerra a sessão no logout', async () => {
    const { response, cookie } = await login(context.app);

    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({
      user: { username: 'admin', role: 'admin', displayName: 'Administrador' },
    });
    expect(cookie).toMatch(/^editmytex_session=/);

    const setCookie = response.headers['set-cookie'];
    const cookieHeader = Array.isArray(setCookie) ? setCookie[0] : setCookie;
    expect(cookieHeader).toContain('HttpOnly');
    expect(cookieHeader).toContain('SameSite=Lax');
    expect(cookieHeader).toContain('Path=/');

    const me = await context.app.inject({
      method: 'GET',
      url: '/api/auth/me',
      headers: { cookie },
    });
    expect(me.statusCode).toBe(200);
    expect(me.json()).toMatchObject({ user: { username: 'admin' } });

    const logout = await context.app.inject({
      method: 'POST',
      url: '/api/auth/logout',
      headers: { cookie },
    });
    expect(logout.statusCode).toBe(204);

    const meAfter = await context.app.inject({
      method: 'GET',
      url: '/api/auth/me',
      headers: { cookie },
    });
    expect(meAfter.statusCode).toBe(401);
    expect(meAfter.json()).toMatchObject({ error: 'unauthorized' });
  });

  it('guarda apenas o hash do token de sessão no banco', async () => {
    const { response } = await login(context.app);
    const setCookie = response.headers['set-cookie'];
    const header = Array.isArray(setCookie) ? setCookie[0] : setCookie;
    const token = String(header).split(';')[0]?.split('=')[1] ?? '';
    expect(token).not.toBe('');

    const rows = context.db
      .prepare('SELECT token_hash, expires_at FROM sessions')
      .all() as unknown as { token_hash: string; expires_at: string }[];
    expect(rows).toHaveLength(1);
    expect(rows[0]?.token_hash).not.toBe(token);
    expect(rows[0]?.token_hash).toBe(createHash('sha256').update(token).digest('hex'));

    const expiresIn = Date.parse(rows[0]?.expires_at ?? '') - Date.now();
    const thirtyDays = 30 * 24 * 60 * 60 * 1000;
    expect(expiresIn).toBeGreaterThan(thirtyDays - 60_000);
    expect(expiresIn).toBeLessThanOrEqual(thirtyDays);
  });

  it('rejeita senha errada e usuário inexistente com o mesmo erro', async () => {
    const wrongPassword = await context.app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { username: 'admin', password: 'senha-errada' },
    });
    expect(wrongPassword.statusCode).toBe(401);
    expect(wrongPassword.json()).toMatchObject({ error: 'invalid_credentials' });

    const wrongUser = await context.app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { username: 'ninguem', password: 'admin1234' },
    });
    expect(wrongUser.statusCode).toBe(401);
    expect(wrongUser.json()).toMatchObject({ error: 'invalid_credentials' });
  });

  it('bloqueia após cinco tentativas erradas no mesmo minuto', async () => {
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const response = await context.app.inject({
        method: 'POST',
        url: '/api/auth/login',
        payload: { username: 'admin', password: 'errada' },
      });
      expect(response.statusCode).toBe(401);
    }

    const blocked = await context.app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { username: 'admin', password: 'admin1234' },
    });
    expect(blocked.statusCode).toBe(429);
    expect(blocked.json()).toMatchObject({ error: 'rate_limited' });
  });

  it('exige sessão nas rotas protegidas', async () => {
    const response = await context.app.inject({ method: 'GET', url: '/api/projects' });
    expect(response.statusCode).toBe(401);
    expect(response.json()).toMatchObject({ error: 'unauthorized' });
  });

  it('não expõe rota de auto-registro', async () => {
    const response = await context.app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: {
        username: 'intruso',
        displayName: 'Intruso',
        password: 'senha1234',
        role: 'user',
      },
    });
    expect(response.statusCode).toBe(404);
    expect(response.json()).toMatchObject({ error: 'not_found' });
  });

  it('permite alterar a própria senha e invalida a senha anterior', async () => {
    const first = await login(context.app);
    expect(first.response.statusCode).toBe(200);
    const firstCookie = sessionCookie(first.response);

    const changed = await context.app.inject({
      method: 'POST',
      url: '/api/auth/password',
      headers: { cookie: firstCookie },
      payload: { currentPassword: 'admin1234', newPassword: 'novaSenha123' },
    });
    expect(changed.statusCode).toBe(204);

    const oldPassword = await context.app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { username: 'admin', password: 'admin1234' },
    });
    expect(oldPassword.statusCode).toBe(401);

    const newPassword = await login(context.app, { password: 'novaSenha123' });
    expect(newPassword.response.statusCode).toBe(200);
  });

  it('recusa a troca de senha quando a senha atual está errada', async () => {
    const { cookie } = await login(context.app);

    const response = await context.app.inject({
      method: 'POST',
      url: '/api/auth/password',
      headers: { cookie },
      payload: { currentPassword: 'errada', newPassword: 'outraSenha123' },
    });
    expect(response.statusCode).toBe(400);
    expect(response.json()).toMatchObject({ error: 'invalid_password' });
  });
});
