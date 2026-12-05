import type { AddressInfo } from 'node:net';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  AssistantRequest,
  AssistantSuggestion,
  ChapterSummary,
  Project,
} from '@editmytex/shared';

import {
  createTestContext,
  createUserViaAdmin,
  delay,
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
] as const;

const savedEnv = new Map<string, string | undefined>();
let contexts: TestContext[] = [];

beforeEach(() => {
  savedEnv.clear();
  for (const key of ENV_KEYS) savedEnv.set(key, process.env[key]);
});

afterEach(async () => {
  vi.unstubAllGlobals();
  for (const context of contexts) {
    await context.close();
  }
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

interface BasicSetup {
  ctx: TestContext;
  cookie: string;
}

async function setupAssistant(
  options: { apiKey?: string | null; ratePerHour?: number } = {},
): Promise<BasicSetup> {
  if (options.apiKey === null) {
    delete process.env.DEEPSEEK_API_KEY;
  } else {
    process.env.DEEPSEEK_API_KEY = options.apiKey ?? 'chave-de-teste';
  }
  process.env.DEEPSEEK_BASE_URL = 'https://assistente.test/v1';
  delete process.env.DEEPSEEK_MODEL;
  delete process.env.DEEPSEEK_VISION_MODEL;
  if (options.ratePerHour === undefined) {
    delete process.env.ASSISTANT_RATE_PER_HOUR;
  } else {
    process.env.ASSISTANT_RATE_PER_HOUR = String(options.ratePerHour);
  }

  const ctx = await createTestContext();
  contexts.push(ctx);
  const { cookie } = await login(ctx.app);
  return { ctx, cookie };
}

interface ProjectFixture {
  project: Project;
  chapter: ChapterSummary;
}

async function createProjectWithChapter(
  ctx: TestContext,
  cookie: string,
  options: { language?: 'pt-BR' | 'en'; template?: Project['template'] } = {},
): Promise<ProjectFixture> {
  const response = await ctx.app.inject({
    method: 'POST',
    url: '/api/projects',
    headers: { cookie },
    payload: {
      title: 'Pesquisa sobre aprendizagem de máquina',
      template: options.template ?? 'dissertacao',
      language: options.language ?? 'pt-BR',
    },
  });
  expect(response.statusCode).toBe(201);
  const { project } = response.json<{ project: Project }>();

  const chaptersResponse = await ctx.app.inject({
    method: 'GET',
    url: `/api/projects/${project.id}/chapters`,
    headers: { cookie },
  });
  expect(chaptersResponse.statusCode).toBe(200);
  const chapters = chaptersResponse.json<{ chapters: ChapterSummary[] }>().chapters;
  const chapter = chapters[0];
  if (!chapter) throw new Error('Projeto de teste sem capítulos.');
  return { project, chapter };
}

function buildRequest(
  chapterId: string,
  overrides: Partial<AssistantRequest> = {},
): AssistantRequest {
  return {
    mode: 'edit',
    instruction: 'Corrija a gramática e mantenha o sentido.',
    chapterId,
    text: 'como mostra ⟦1⟧ e ⟦2⟧',
    before: 'Estudos anteriores indicam que',
    after: 'os resultados são promissores.',
    placeholders: {
      '1': 'citação (Silva, 2024)',
      '2': 'referência à Figura 2',
    },
    ...overrides,
  };
}

interface RecordedCall {
  url: string;
  body: Record<string, unknown>;
}

function useFetchMock(responses: Response[]): RecordedCall[] {
  const calls: RecordedCall[] = [];
  const mock = async (
    input: string | URL | Request,
    init?: RequestInit,
  ): Promise<Response> => {
    const next = responses.shift();
    if (!next) throw new Error('Chamada inesperada ao fetch no teste.');
    calls.push({
      url: String(input),
      body: JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>,
    });
    return next;
  };
  vi.stubGlobal('fetch', mock);
  return calls;
}

function splitEvery(value: string, size: number): string[] {
  const characters = [...value];
  const parts: string[] = [];
  for (let index = 0; index < characters.length; index += size) {
    parts.push(characters.slice(index, index + size).join(''));
  }
  return parts;
}

/** Simula o SSE da DeepSeek, quebrando o corpo em pedaços pequenos. */
function modelResponse(content: string, chunkSize = 7): Response {
  const encoder = new TextEncoder();
  const events = splitEvery(content, chunkSize)
    .map(
      (chunk) =>
        `data: ${JSON.stringify({ id: 'chatcmpl-teste', choices: [{ delta: { content: chunk } }] })}\n\n`,
    )
    .join('');
  const payload = `${events}data: [DONE]\n\n`;
  const parts = splitEvery(payload, 13);

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const part of parts) controller.enqueue(encoder.encode(part));
      controller.close();
    },
  });

  return new Response(stream, {
    status: 200,
    headers: { 'content-type': 'text/event-stream' },
  });
}

function modelJson(value: Record<string, unknown>, chunkSize = 7): Response {
  return modelResponse(JSON.stringify(value), chunkSize);
}

interface StreamEvent {
  delta?: string;
  done?: boolean;
  suggestion?: AssistantSuggestion;
  error?: string;
}

function parseEvents(body: string): StreamEvent[] {
  return body
    .split('\n\n')
    .map((part) => part.trim())
    .filter((part) => part.startsWith('data:'))
    .map((part) => JSON.parse(part.slice('data:'.length).trim()) as StreamEvent);
}

function deltasOf(events: StreamEvent[]): string {
  return events
    .map((event) => event.delta)
    .filter((delta): delta is string => typeof delta === 'string')
    .join('');
}

async function postAssistant(
  ctx: TestContext,
  cookie: string,
  projectId: string,
  body: AssistantRequest,
): Promise<Awaited<ReturnType<TestContext['app']['inject']>>> {
  return ctx.app.inject({
    method: 'POST',
    url: `/api/projects/${projectId}/assistant`,
    headers: { cookie },
    payload: body,
  });
}

describe('GET /api/assistant/status', () => {
  it('exige sessão autenticada', async () => {
    const { ctx } = await setupAssistant({ apiKey: null });
    const response = await ctx.app.inject({ method: 'GET', url: '/api/assistant/status' });
    expect(response.statusCode).toBe(401);
  });

  it('informa desativado quando não há chave', async () => {
    const { ctx, cookie } = await setupAssistant({ apiKey: null });
    const response = await ctx.app.inject({
      method: 'GET',
      url: '/api/assistant/status',
      headers: { cookie },
    });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ enabled: false });
  });

  it('informa ativado quando há chave', async () => {
    const { ctx, cookie } = await setupAssistant();
    const response = await ctx.app.inject({
      method: 'GET',
      url: '/api/assistant/status',
      headers: { cookie },
    });
    expect(response.json()).toEqual({ enabled: true });
  });
});

describe('POST /api/projects/:id/assistant', () => {
  it('recusa a solicitação com 503 quando o Assistente está desativado', async () => {
    const { ctx, cookie } = await setupAssistant({ apiKey: null });
    const { project, chapter } = await createProjectWithChapter(ctx, cookie);
    const calls = useFetchMock([]);

    const response = await postAssistant(
      ctx,
      cookie,
      project.id,
      buildRequest(chapter.id),
    );

    expect(response.statusCode).toBe(503);
    expect(response.json()).toMatchObject({ error: 'assistant_disabled' });
    expect(calls).toHaveLength(0);
  });

  const modeCases: Array<{
    mode: AssistantRequest['mode'];
    content: Record<string, unknown>;
    request: Partial<AssistantRequest>;
    expected: AssistantSuggestion;
    temperature: number;
    maxTokens: number;
  }> = [
    {
      mode: 'edit',
      content: { text: 'Como mostra ⟦1⟧ e ⟦2⟧.', explanation: 'Ajuste de clareza.' },
      request: { text: 'como mostra ⟦1⟧ e ⟦2⟧' },
      expected: {
        kind: 'text',
        text: 'Como mostra ⟦1⟧ e ⟦2⟧.',
        explanation: 'Ajuste de clareza.',
      },
      temperature: 0.3,
      maxTokens: 2400,
    },
    {
      mode: 'continue',
      content: {
        text: 'Os resultados obtidos confirmam a hipótese inicial.',
        explanation: 'Continuação do raciocínio.',
      },
      request: { text: 'A análise dos dados revelou que ' },
      expected: {
        kind: 'text',
        text: 'Os resultados obtidos confirmam a hipótese inicial.',
        explanation: 'Continuação do raciocínio.',
      },
      temperature: 0.7,
      maxTokens: 512,
    },
    {
      mode: 'caption',
      content: {
        caption: 'Arquitetura em camadas do sistema proposto',
        explanation: 'Legenda gerada a partir do contexto.',
      },
      request: { text: 'Arquitetura do sistema.' },
      expected: {
        kind: 'caption',
        caption: 'Arquitetura em camadas do sistema proposto',
        explanation: 'Legenda gerada a partir do contexto.',
      },
      temperature: 0.3,
      maxTokens: 320,
    },
    {
      mode: 'equation',
      content: { latex: '\\frac{a}{b} + \\sum_{i=1}^{n} x_i', explanation: 'Fórmula solicitada.' },
      request: { text: '' },
      expected: {
        kind: 'latex',
        latex: '\\frac{a}{b} + \\sum_{i=1}^{n} x_i',
        explanation: 'Fórmula solicitada.',
      },
      temperature: 0.3,
      maxTokens: 800,
    },
  ];

  it.each(modeCases)(
    'gera sugestão no modo $mode com streaming e parâmetros corretos',
    async ({ mode, content, request, expected, temperature, maxTokens }) => {
      const { ctx, cookie } = await setupAssistant();
      const { project, chapter } = await createProjectWithChapter(ctx, cookie);
      const calls = useFetchMock([modelJson(content)]);

      const response = await postAssistant(
        ctx,
        cookie,
        project.id,
        buildRequest(chapter.id, { mode, ...request }),
      );

      expect(response.statusCode).toBe(200);
      expect(response.headers['content-type']).toContain('text/event-stream');

      const events = parseEvents(response.body);
      expect(events.at(-1)).toEqual({ done: true, suggestion: expected });
      expect(calls).toHaveLength(1);
      expect(calls[0]?.url).toBe('https://assistente.test/v1/chat/completions');
      expect(calls[0]?.body).toMatchObject({
        model: 'deepseek-flash',
        stream: true,
        temperature,
        max_tokens: maxTokens,
      });

      if (mode === 'edit' || mode === 'continue') {
        expect(deltasOf(events)).toBe((content.text as string));
      }
      if (mode === 'equation') {
        expect(deltasOf(events)).toBe(content.latex);
      }
    },
  );

  it('monta o prompt no idioma e no modelo do documento', async () => {
    const { ctx, cookie } = await setupAssistant();
    const { project, chapter } = await createProjectWithChapter(ctx, cookie, {
      language: 'en',
      template: 'dissertacao',
    });
    const calls = useFetchMock([
      modelJson({ text: 'As shown by ⟦1⟧ and ⟦2⟧.', explanation: 'Clareza.' }),
    ]);

    await postAssistant(
      ctx,
      cookie,
      project.id,
      buildRequest(chapter.id, { text: 'as shown by ⟦1⟧ and ⟦2⟧' }),
    );

    const messages = calls[0]?.body.messages as Array<{ role: string; content: string }>;
    expect(messages[0]?.content).toContain("master's dissertation");
    expect(messages[0]?.content).toContain('English');
    expect(messages[0]?.content).toContain('Brazilian Portuguese');
    expect(messages[1]?.content).toContain('⟦1⟧ = citação (Silva, 2024)');

    expect(messages[1]?.content).toContain('as shown by ⟦1⟧ and ⟦2⟧');
  });

  it('faz uma nova tentativa quando falta um marcador e falha com mensagem amigável', async () => {
    const { ctx, cookie } = await setupAssistant();
    const { project, chapter } = await createProjectWithChapter(ctx, cookie);
    const calls = useFetchMock([
      modelJson({ text: 'Como mostra ⟦1⟧.', explanation: 'Ajuste.' }),
      modelJson({ text: 'Como mostra ⟦2⟧.', explanation: 'Ajuste.' }),
    ]);

    const response = await postAssistant(
      ctx,
      cookie,
      project.id,
      buildRequest(chapter.id),
    );
    const events = parseEvents(response.body);

    expect(events.at(-1)).toEqual({
      error: 'Não foi possível manter as citações e referências do trecho. Tente um trecho menor.',
    });
    expect(calls).toHaveLength(2);

    const retryMessages = calls[1]?.body.messages as Array<{ role: string; content: string }>;
    expect(retryMessages.at(-1)?.content).toContain('marcadores ⟦n⟧');
    expect(retryMessages.at(-1)?.content).toContain('Responda novamente');
    expect(retryMessages.some((message) => message.role === 'assistant')).toBe(true);
  });

  it('aceita a sugestão corrigida na nova tentativa', async () => {
    const { ctx, cookie } = await setupAssistant();
    const { project, chapter } = await createProjectWithChapter(ctx, cookie);
    useFetchMock([
      modelJson({ text: 'Como mostra ⟦1⟧.', explanation: 'Ajuste.' }),
      modelJson({ text: 'Como mostra ⟦1⟧ e ⟦2⟧.', explanation: 'Ajuste.' }),
    ]);

    const response = await postAssistant(
      ctx,
      cookie,
      project.id,
      buildRequest(chapter.id),
    );
    const events = parseEvents(response.body);

    expect(events.at(-1)).toEqual({
      done: true,
      suggestion: {
        kind: 'text',
        text: 'Como mostra ⟦1⟧ e ⟦2⟧.',
        explanation: 'Ajuste.',
      },
    });
  });

  it('repete uma vez quando o LaTeX é inválido', async () => {
    const { ctx, cookie } = await setupAssistant();
    const { project, chapter } = await createProjectWithChapter(ctx, cookie);
    const calls = useFetchMock([
      modelJson({ latex: '\\frac{1}{', explanation: 'Fórmula.' }),
      modelJson({ latex: '\\frac{1}{2}', explanation: 'Fórmula corrigida.' }),
    ]);

    const response = await postAssistant(
      ctx,
      cookie,
      project.id,
      buildRequest(chapter.id, { mode: 'equation', text: '', instruction: 'Metade de um.' }),
    );
    const events = parseEvents(response.body);

    expect(calls).toHaveLength(2);
    expect(events.at(-1)).toEqual({
      done: true,
      suggestion: { kind: 'latex', latex: '\\frac{1}{2}', explanation: 'Fórmula corrigida.' },
    });
  });

  it('falha com mensagem amigável quando o LaTeX continua inválido', async () => {
    const { ctx, cookie } = await setupAssistant();
    const { project, chapter } = await createProjectWithChapter(ctx, cookie);
    useFetchMock([
      modelJson({ latex: '\\frac{1}{', explanation: 'Fórmula.' }),
      modelJson({ latex: '\\sum_{', explanation: 'Fórmula.' }),
    ]);

    const response = await postAssistant(
      ctx,
      cookie,
      project.id,
      buildRequest(chapter.id, { mode: 'equation', text: '' }),
    );
    expect(parseEvents(response.body).at(-1)).toEqual({
      error: 'Não foi possível gerar uma fórmula válida. Tente novamente com uma descrição mais simples.',
    });
  });

  it.each([
    [401, 'A chave da API do Assistente é inválida. Avise o administrador.'],
    [402, 'A conta do Assistente está sem saldo. Avise o administrador.'],
    [429, 'Muitas solicitações ao Assistente. Aguarde alguns instantes e tente novamente.'],
    [500, 'O Assistente está indisponível no momento. Tente novamente em instantes.'],
  ])('traduz o erro %i da API em mensagem amigável', async (status, message) => {
    const { ctx, cookie } = await setupAssistant();
    const { project, chapter } = await createProjectWithChapter(ctx, cookie);
    useFetchMock([new Response('{"error":"falha"}', { status })]);

    const response = await postAssistant(
      ctx,
      cookie,
      project.id,
      buildRequest(chapter.id),
    );

    expect(response.statusCode).toBe(200);
    expect(parseEvents(response.body).at(-1)).toEqual({ error: message });
  });

  it('aplica o limite por usuário e responde 429', async () => {
    const { ctx, cookie } = await setupAssistant({ ratePerHour: 1 });
    const { project, chapter } = await createProjectWithChapter(ctx, cookie);
    const calls = useFetchMock([
      modelJson({ text: 'Como mostra ⟦1⟧ e ⟦2⟧.', explanation: 'Ajuste.' }),
    ]);

    const first = await postAssistant(
      ctx,
      cookie,
      project.id,
      buildRequest(chapter.id),
    );
    expect(parseEvents(first.body).at(-1)).toMatchObject({ done: true });

    const second = await postAssistant(
      ctx,
      cookie,
      project.id,
      buildRequest(chapter.id),
    );
    expect(second.statusCode).toBe(429);
    expect(second.json()).toMatchObject({ error: 'rate_limited' });
    expect(calls).toHaveLength(1);
  });

  it('impede reviewer de usar o Assistente', async () => {
    const { ctx, cookie } = await setupAssistant();
    const { project, chapter } = await createProjectWithChapter(ctx, cookie);
    const reviewer = await createUserViaAdmin(ctx.app, cookie, {
      username: 'revisor',
      password: 'senha123',
      displayName: 'Revisor',
    });
    ctx.db
      .prepare(
        'INSERT INTO project_members (project_id, user_id, role, created_at) VALUES (?, ?, ?, ?)',
      )
      .run(project.id, reviewer.id, 'reviewer', new Date().toISOString());
    const reviewerCookie = await loginAs(ctx.app, 'revisor', 'senha123');
    const calls = useFetchMock([]);

    const response = await postAssistant(
      ctx,
      reviewerCookie,
      project.id,
      buildRequest(chapter.id),
    );

    expect(response.statusCode).toBe(403);
    expect(response.json()).toMatchObject({ error: 'forbidden' });
    expect(calls).toHaveLength(0);
  });

  it('permite editor compartilhado usar o Assistente', async () => {
    const { ctx, cookie } = await setupAssistant();
    const { project, chapter } = await createProjectWithChapter(ctx, cookie);
    const editor = await createUserViaAdmin(ctx.app, cookie, {
      username: 'editor',
      password: 'senha123',
      displayName: 'Editor',
    });
    ctx.db
      .prepare(
        'INSERT INTO project_members (project_id, user_id, role, created_at) VALUES (?, ?, ?, ?)',
      )
      .run(project.id, editor.id, 'editor', new Date().toISOString());
    const editorCookie = await loginAs(ctx.app, 'editor', 'senha123');
    useFetchMock([
      modelJson({ text: 'Como mostra ⟦1⟧ e ⟦2⟧.', explanation: 'Ajuste.' }),
    ]);

    const response = await postAssistant(
      ctx,
      editorCookie,
      project.id,
      buildRequest(chapter.id),
    );

    expect(parseEvents(response.body).at(-1)).toMatchObject({ done: true });
  });

  it('valida o tamanho máximo do trecho antes de chamar a API', async () => {
    const { ctx, cookie } = await setupAssistant();
    const { project, chapter } = await createProjectWithChapter(ctx, cookie);
    const calls = useFetchMock([]);

    const response = await postAssistant(
      ctx,
      cookie,
      project.id,
      buildRequest(chapter.id, { text: 'a'.repeat(8_001) }),
    );

    expect(response.statusCode).toBe(400);
    expect(response.json()).toMatchObject({ error: 'validation' });
    expect(response.json()).toMatchObject({
      message: 'O trecho deve ter no máximo 8000 caracteres.',
    });
    expect(calls).toHaveLength(0);
  });

  it('aborta a chamada ao modelo quando o cliente desconecta', async () => {
    const { ctx, cookie } = await setupAssistant();
    const { project, chapter } = await createProjectWithChapter(ctx, cookie);

    await ctx.app.listen({ host: '127.0.0.1', port: 0 });
    const address = ctx.app.server.address() as AddressInfo | null;
    if (!address || typeof address === 'string') throw new Error('Servidor de teste sem porta.');

    let upstreamSignal: AbortSignal | undefined;
    let notifyAbort: (() => void) | undefined;
    const upstreamAborted = new Promise<void>((resolve) => {
      notifyAbort = resolve;
    });

    const fetchMock = async (
      _input: string | URL | Request,
      init?: RequestInit,
    ): Promise<Response> => {
      upstreamSignal = init?.signal ?? undefined;
      const encoder = new TextEncoder();
      const stream = new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(
            encoder.encode(
              `data: ${JSON.stringify({ choices: [{ delta: { content: '{"text":"In' } }] })}\n\n`,
            ),
          );
          const onAbort = (): void => {
            try {
              controller.error(new DOMException('Aborted', 'AbortError'));
            } catch {
              // O stream já pode ter sido encerrado.
            }
            notifyAbort?.();
          };
          if (upstreamSignal?.aborted) {
            onAbort();
          } else {
            upstreamSignal?.addEventListener('abort', onAbort, { once: true });
          }
        },
      });
      return new Response(stream, {
        status: 200,
        headers: { 'content-type': 'text/event-stream' },
      });
    };
    vi.stubGlobal('fetch', fetchMock);

    try {
      const clientAbort = new AbortController();
      const response = await fetch(
        `http://127.0.0.1:${address.port}/api/projects/${project.id}/assistant`,
        {
          method: 'POST',
          headers: { cookie, 'content-type': 'application/json' },
          body: JSON.stringify(buildRequest(chapter.id)),
          signal: clientAbort.signal,
        },
      );
      expect(response.status).toBe(200);

      const reader = response.body?.getReader();
      if (!reader) throw new Error('Resposta sem corpo.');
      const firstChunk = await reader.read();
      expect(firstChunk.done).toBe(false);

      clientAbort.abort();
      await reader.cancel().catch(() => undefined);

      await Promise.race([
        upstreamAborted,
        delay(3_000).then(() => {
          throw new Error('A requisição ao modelo não foi abortada.');
        }),
      ]);
      expect(upstreamSignal?.aborted).toBe(true);
    } finally {
      ctx.app.server.closeAllConnections();
    }
  });
});
