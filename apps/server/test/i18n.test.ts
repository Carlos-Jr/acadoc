import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { createTestContext, login, type TestContext } from './helpers.js';

describe('idioma da interface no servidor', () => {
  let context: TestContext;

  beforeEach(async () => {
    context = await createTestContext();
  });

  afterEach(async () => {
    await context.close();
  });

  function wrongLogin(headers: Record<string, string> = {}) {
    return context.app.inject({
      method: 'POST',
      url: '/api/auth/login',
      headers,
      payload: { username: 'admin', password: 'senha-errada-123' },
    });
  }

  it('responde em português por padrão', async () => {
    const response = await wrongLogin();
    expect(response.statusCode).toBe(401);
    expect(response.json().message).toBe('Usuário ou senha incorretos.');
  });

  it('responde em inglês com o cookie do idioma', async () => {
    const response = await wrongLogin({ cookie: 'editmytex_lang=en' });
    expect(response.json().message).toBe('Incorrect username or password.');
  });

  it('o cabeçalho do pedido tem prioridade sobre o cookie', async () => {
    const response = await wrongLogin({
      cookie: 'editmytex_lang=en',
      'x-editmytex-lang': 'pt-BR',
    });
    expect(response.json().message).toBe('Usuário ou senha incorretos.');
  });

  it('pedidos simultâneos em idiomas diferentes não se misturam', async () => {
    const [pt, en] = await Promise.all([wrongLogin(), wrongLogin({ cookie: 'editmytex_lang=en' })]);
    expect(pt.json().message).toBe('Usuário ou senha incorretos.');
    expect(en.json().message).toBe('Incorrect username or password.');
  });

  it('aceita a sessão no cookie antigo (antes da mudança de nome)', async () => {
    const { cookie } = await login(context.app);
    const legacy = cookie.replace(/^editmytex_session=/, 'acadoc_session=');
    const me = await context.app.inject({
      method: 'GET',
      url: '/api/auth/me',
      headers: { cookie: legacy },
    });
    expect(me.statusCode).toBe(200);
    expect(me.json()).toMatchObject({ user: { username: 'admin' } });
  });
});
