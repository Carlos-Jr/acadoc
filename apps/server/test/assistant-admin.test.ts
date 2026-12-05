import { readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AdminSettings } from '@editmytex/shared';

import {
  createTestContext,
  createUserViaAdmin,
  login,
  loginAs,
  type TestContext,
} from './helpers.js';

const ENV_KEYS = [
  'DEEPSEEK_API_KEY',
  'DEEPSEEK_BASE_URL',
  'DEEPSEEK_MODEL',
  'DEEPSEEK_VISION_MODEL',
  'ASSISTANT_RATE_PER_HOUR',
  'APP_SECRET',
] as const;

const savedEnv = new Map<string, string | undefined>();
let contexts: TestContext[] = [];

beforeEach(() => {
  savedEnv.clear();
  for (const key of ENV_KEYS) {
    savedEnv.set(key, process.env[key]);
    delete process.env[key];
  }
});

afterEach(async () => {
  vi.unstubAllGlobals();
  for (const context of contexts) await context.close();
  contexts = [];

  for (const key of ENV_KEYS) {
    const value = savedEnv.get(key);
    if (value === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = value;
    }
  }
});

async function setup(
  env: Record<string, string> = {},
): Promise<{ ctx: TestContext; cookie: string }> {
  const ctx = await createTestContext(env);
  contexts.push(ctx);
  const { cookie } = await login(ctx.app);
  return { ctx, cookie };
}

async function getSettings(ctx: TestContext, cookie: string) {
  return ctx.app.inject({
    method: 'GET',
    url: '/api/admin/settings',
    headers: { cookie },
  });
}

async function putSettings(
  ctx: TestContext,
  cookie: string,
  payload: unknown,
) {
  return ctx.app.inject({
    method: 'PUT',
    url: '/api/admin/settings',
    headers: { cookie },
    payload: payload as Record<string, unknown>,
  });
}

async function assistantStatus(ctx: TestContext, cookie: string) {
  const response = await ctx.app.inject({
    method: 'GET',
    url: '/api/assistant/status',
    headers: { cookie },
  });
  return response.json<{ enabled: boolean }>();
}

interface RecordedCall {
  url: string;
  authorization: string | null;
  body: Record<string, unknown>;
}

function useFetchMock(responses: Array<Response | Error>): RecordedCall[] {
  const calls: RecordedCall[] = [];
  const mock = async (
    input: string | URL | Request,
    init?: RequestInit,
  ): Promise<Response> => {
    const next = responses.shift();
    if (!next) throw new Error('Chamada inesperada ao fetch no teste.');
    if (next instanceof Error) throw next;

    const headers = (init?.headers ?? {}) as Record<string, string>;
    calls.push({
      url: String(input),
      authorization: headers['Authorization'] ?? headers['authorization'] ?? null,
      body: JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>,
    });
    return next;
  };
  vi.stubGlobal('fetch', mock);
  return calls;
}

describe('rotas de configuração do Assistente (somente admin)', () => {
  it('recusa usuário comum com 403', async () => {
    const { ctx, cookie } = await setup();
    await createUserViaAdmin(ctx.app, cookie, {
      username: 'comum',
      password: 'senha123',
      displayName: 'Usuário Comum',
    });
    const userCookie = await loginAs(ctx.app, 'comum', 'senha123');

    const get = await getSettings(ctx, userCookie);
    expect(get.statusCode).toBe(403);
    expect(get.json()).toMatchObject({ error: 'forbidden' });

    const put = await putSettings(ctx, userCookie, { assistant: { enabled: true } });
    expect(put.statusCode).toBe(403);

    const test = await ctx.app.inject({
      method: 'POST',
      url: '/api/admin/settings/assistant/test',
      headers: { cookie: userCookie },
      payload: {},
    });
    expect(test.statusCode).toBe(403);
  });

  it('devolve os padrões quando nada foi configurado', async () => {
    const { ctx, cookie } = await setup();
    const response = await getSettings(ctx, cookie);

    expect(response.statusCode).toBe(200);
    expect(response.json<{ settings: AdminSettings }>().settings).toEqual({
      assistant: {
        enabled: true,
        hasApiKey: false,
        apiKeyHint: null,
        baseUrl: 'https://api.deepseek.com',
        model: 'deepseek-flash',
        visionModel: 'deepseek-flash',
        ratePerHour: 60,
      },
    });
  });

  it('salva a chave criptografada e nunca a devolve', async () => {
    const { ctx, cookie } = await setup();
    const response = await putSettings(ctx, cookie, {
      assistant: {
        enabled: true,
        baseUrl: 'https://exemplo.test/v1/',
        model: 'deepseek-chat',
        visionModel: 'deepseek-vision',
        ratePerHour: 30,
        apiKey: 'sk-segredo-a1b2',
      },
    });

    expect(response.statusCode).toBe(200);
    expect(response.body).not.toContain('sk-segredo-a1b2');
    const settings = response.json<{ settings: AdminSettings }>().settings;
    expect(settings.assistant).toMatchObject({
      enabled: true,
      hasApiKey: true,
      apiKeyHint: 'sk-…a1b2',
      baseUrl: 'https://exemplo.test/v1',
      model: 'deepseek-chat',
      visionModel: 'deepseek-vision',
      ratePerHour: 30,
    });
    expect('apiKey' in settings.assistant).toBe(false);

    const again = await getSettings(ctx, cookie);
    expect(again.body).not.toContain('sk-segredo-a1b2');
    expect(again.json<{ settings: AdminSettings }>().settings.assistant.apiKeyHint).toBe(
      'sk-…a1b2',
    );

    // Nada em texto puro no banco.
    const rows = ctx.db
      .prepare('SELECT key, value FROM app_settings')
      .all() as unknown as { key: string; value: string | null }[];
    const storedText = rows.map((row) => row.value ?? '').join('\n');
    expect(storedText).not.toContain('sk-segredo-a1b2');
    expect(rows.find((row) => row.key === 'assistant.api_key')?.value).toMatch(/^v1\./);

    // Segredo gerado com 32 bytes e permissão 0600.
    const secretFile = path.join(ctx.dataDir, 'secret.key');
    const stats = statSync(secretFile);
    expect(stats.size).toBe(32);
    expect(stats.mode & 0o777).toBe(0o600);
    expect(readFileSync(secretFile).length).toBe(32);
  });

  it('troca e remove a chave, mudando o status do Assistente', async () => {
    const { ctx, cookie } = await setup();
    expect((await assistantStatus(ctx, cookie)).enabled).toBe(false);

    const first = await putSettings(ctx, cookie, {
      assistant: { enabled: true, apiKey: 'sk-primeira-1111' },
    });
    expect(first.json<{ settings: AdminSettings }>().settings.assistant.apiKeyHint).toBe(
      'sk-…1111',
    );
    expect((await assistantStatus(ctx, cookie)).enabled).toBe(true);

    const second = await putSettings(ctx, cookie, {
      assistant: { apiKey: 'sk-segunda-2222' },
    });
    expect(second.json<{ settings: AdminSettings }>().settings.assistant.apiKeyHint).toBe(
      'sk-…2222',
    );
    expect((await assistantStatus(ctx, cookie)).enabled).toBe(true);

    const removed = await putSettings(ctx, cookie, { assistant: { apiKey: null } });
    expect(removed.json<{ settings: AdminSettings }>().settings.assistant).toMatchObject({
      hasApiKey: false,
      apiKeyHint: null,
    });
    expect((await assistantStatus(ctx, cookie)).enabled).toBe(false);

    const keyRow = ctx.db
      .prepare('SELECT value FROM app_settings WHERE key = ?')
      .get('assistant.api_key');
    expect(keyRow).toBeUndefined();
  });

  it('desativa o Assistente sem remover a chave', async () => {
    const { ctx, cookie } = await setup();
    await putSettings(ctx, cookie, {
      assistant: { enabled: true, apiKey: 'sk-ativa-1234' },
    });
    expect((await assistantStatus(ctx, cookie)).enabled).toBe(true);

    await putSettings(ctx, cookie, { assistant: { enabled: false } });
    expect((await assistantStatus(ctx, cookie)).enabled).toBe(false);

    const settings = (await getSettings(ctx, cookie)).json<{ settings: AdminSettings }>();
    expect(settings.settings.assistant).toMatchObject({ enabled: false, hasApiKey: true });
  });

  it('valida URL, limite por hora e modelos', async () => {
    const { ctx, cookie } = await setup();

    const badUrl = await putSettings(ctx, cookie, {
      assistant: { baseUrl: 'http://exemplo.test/v1' },
    });
    expect(badUrl.statusCode).toBe(400);

    const badProtocol = await putSettings(ctx, cookie, {
      assistant: { baseUrl: 'ftp://exemplo.test' },
    });
    expect(badProtocol.statusCode).toBe(400);

    const localOk = await putSettings(ctx, cookie, {
      assistant: { baseUrl: 'http://localhost:11434/v1' },
    });
    expect(localOk.statusCode).toBe(200);
    expect(
      localOk.json<{ settings: AdminSettings }>().settings.assistant.baseUrl,
    ).toBe('http://localhost:11434/v1');

    for (const ratePerHour of [0, 1001]) {
      const response = await putSettings(ctx, cookie, { assistant: { ratePerHour } });
      expect(response.statusCode).toBe(400);
      expect(response.json()).toMatchObject({ error: 'validation' });
    }

    const okRate = await putSettings(ctx, cookie, { assistant: { ratePerHour: 1000 } });
    expect(okRate.statusCode).toBe(200);

    const emptyModel = await putSettings(ctx, cookie, { assistant: { model: '   ' } });
    expect(emptyModel.statusCode).toBe(400);
    expect(emptyModel.json()).toMatchObject({ message: 'Informe o modelo de texto.' });

    const emptyVision = await putSettings(ctx, cookie, {
      assistant: { visionModel: '' },
    });
    expect(emptyVision.statusCode).toBe(400);
    expect(emptyVision.json()).toMatchObject({ message: 'Informe o modelo de visão.' });
  });

  it('usa APP_SECRET do ambiente e não cria o arquivo de segredo', async () => {
    const { ctx, cookie } = await setup({ APP_SECRET: 'segredo-fixo-do-teste' });
    const response = await putSettings(ctx, cookie, {
      assistant: { apiKey: 'sk-com-segredo-fixo-9' },
    });
    expect(response.statusCode).toBe(200);
    expect(
      response.json<{ settings: AdminSettings }>().settings.assistant.apiKeyHint,
    ).toBe('sk-…xo-9');

    expect(() => statSync(path.join(ctx.dataDir, 'secret.key'))).toThrow();
  });

  it('usa a chave do ambiente quando nada foi salvo', async () => {
    process.env.DEEPSEEK_API_KEY = 'chave-do-ambiente';
    const { ctx, cookie } = await setup();

    const settings = (await getSettings(ctx, cookie)).json<{ settings: AdminSettings }>();
    expect(settings.settings.assistant.hasApiKey).toBe(true);
    expect(settings.settings.assistant.apiKeyHint).not.toBeNull();
    expect(settings.settings.assistant.apiKeyHint).not.toContain('ambiente');
    expect((await assistantStatus(ctx, cookie)).enabled).toBe(true);
  });
});

describe('teste de conexão do Assistente', () => {
  async function setupWithKey(): Promise<{ ctx: TestContext; cookie: string }> {
    const setupResult = await setup();
    await putSettings(setupResult.ctx, setupResult.cookie, {
      assistant: { apiKey: 'sk-salva-1234' },
    });
    return setupResult;
  }

  async function testConnection(ctx: TestContext, cookie: string, payload: unknown = {}) {
    return ctx.app.inject({
      method: 'POST',
      url: '/api/admin/settings/assistant/test',
      headers: { cookie },
      payload: payload as Record<string, unknown>,
    });
  }

  it('confirma a chave salva com uma chamada mínima', async () => {
    const { ctx, cookie } = await setupWithKey();
    const calls = useFetchMock([new Response('{}', { status: 200 })]);

    const response = await testConnection(ctx, cookie);
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ ok: true, message: 'Chave válida' });

    expect(calls).toHaveLength(1);
    expect(calls[0]?.url).toBe('https://api.deepseek.com/chat/completions');
    expect(calls[0]?.authorization).toBe('Bearer sk-salva-1234');
    expect(calls[0]?.body).toMatchObject({ max_tokens: 1, stream: false });
  });

  it('testa a chave informada sem salvá-la', async () => {
    const { ctx, cookie } = await setupWithKey();
    const calls = useFetchMock([new Response('{}', { status: 200 })]);

    const response = await testConnection(ctx, cookie, { apiKey: 'sk-outra-9999' });
    expect(response.json()).toEqual({ ok: true, message: 'Chave válida' });
    expect(calls[0]?.authorization).toBe('Bearer sk-outra-9999');

    const settings = (await getSettings(ctx, cookie)).json<{ settings: AdminSettings }>();
    expect(settings.settings.assistant.apiKeyHint).toBe('sk-…1234');
  });

  it.each([
    [401, false, 'Chave inválida'],
    [402, false, 'Sem saldo na conta DeepSeek'],
    [429, true, 'Chave válida'],
    [500, false, 'Não foi possível conectar'],
  ])('traduz o status %i', async (status, ok, message) => {
    const { ctx, cookie } = await setupWithKey();
    useFetchMock([new Response('{}', { status })]);

    const response = await testConnection(ctx, cookie);
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ ok, message });
  });

  it('traduz falha de rede', async () => {
    const { ctx, cookie } = await setupWithKey();
    useFetchMock([new Error('rede indisponível')]);

    const response = await testConnection(ctx, cookie);
    expect(response.json()).toEqual({ ok: false, message: 'Não foi possível conectar' });
  });

  it('informa quando não há chave configurada', async () => {
    const { ctx, cookie } = await setup();
    const calls = useFetchMock([]);

    const response = await testConnection(ctx, cookie);
    expect(response.json()).toEqual({
      ok: false,
      message: 'Nenhuma chave da API foi configurada.',
    });
    expect(calls).toHaveLength(0);
  });
});
