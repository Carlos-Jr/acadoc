import type { AddressInfo } from 'node:net';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  AssistantChatMessage,
  AssistantChatRequest,
  AssistantToolCall,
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
import { ASSISTANT_TOOL_NAMES } from '../src/assistant/tool-names.js';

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
  for (const context of contexts) await context.close();
  contexts = [];
  for (const key of ENV_KEYS) {
    const value = savedEnv.get(key);
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

interface BasicSetup {
  ctx: TestContext;
  cookie: string;
}

async function setupChat(
  options: { apiKey?: string | null; ratePerHour?: number } = {},
): Promise<BasicSetup> {
  if (options.apiKey === null) delete process.env.DEEPSEEK_API_KEY;
  else process.env.DEEPSEEK_API_KEY = options.apiKey ?? 'chave-de-teste';
  process.env.DEEPSEEK_BASE_URL = 'https://assistente.test/v1';
  delete process.env.DEEPSEEK_MODEL;
  delete process.env.DEEPSEEK_VISION_MODEL;
  if (options.ratePerHour === undefined) delete process.env.ASSISTANT_RATE_PER_HOUR;
  else process.env.ASSISTANT_RATE_PER_HOUR = String(options.ratePerHour);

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
): Promise<ProjectFixture> {
  const response = await ctx.app.inject({
    method: 'POST',
    url: '/api/projects',
    headers: { cookie },
    payload: {
      title: 'Aprendizagem profunda',
      template: 'dissertacao',
      language: 'pt-BR',
    },
  });
  expect(response.statusCode).toBe(201);
  const { project } = response.json<{ project: Project }>();

  const chaptersResponse = await ctx.app.inject({
    method: 'GET',
    url: `/api/projects/${project.id}/chapters`,
    headers: { cookie },
  });
  const chapters = chaptersResponse.json<{ chapters: ChapterSummary[] }>().chapters;
  const chapter = chapters[0];
  if (!chapter) throw new Error('Projeto de teste sem capítulos.');
  return { project, chapter };
}

function chatBody(
  chapterId: string | null,
  messages: AssistantChatMessage[],
  context: Partial<AssistantChatRequest['context']> = {},
): AssistantChatRequest {
  return {
    messages,
    context: {
      chapterId,
      selection: '',
      placeholders: {},
      before: '',
      after: '',
      ...context,
    },
  };
}

function userMessage(content = 'Revise este capítulo.'): AssistantChatMessage {
  return { role: 'user', content };
}

// ---------------------------------------------------------------------------
// SSE do modelo
// ---------------------------------------------------------------------------

function splitEvery(value: string, size: number): string[] {
  const characters = [...value];
  const parts: string[] = [];
  for (let index = 0; index < characters.length; index += size) {
    parts.push(characters.slice(index, index + size).join(''));
  }
  return parts;
}

function sseResponse(chunks: unknown[], partSize = 13): Response {
  const encoder = new TextEncoder();
  const payload =
    chunks.map((chunk) => `data: ${JSON.stringify(chunk)}\n\n`).join('') +
    'data: [DONE]\n\n';
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const part of splitEvery(payload, partSize)) {
        controller.enqueue(encoder.encode(part));
      }
      controller.close();
    },
  });
  return new Response(stream, {
    status: 200,
    headers: { 'content-type': 'text/event-stream' },
  });
}

function textResponse(text: string): Response {
  return sseResponse(
    splitEvery(text, 9).map((part) => ({
      id: 'chatcmpl-teste',
      choices: [{ delta: { content: part } }],
    })),
  );
}

interface FakeToolCall {
  id: string;
  name: string;
  args: string;
}

/** Chama ferramentas com nome e argumentos divididos em pedaços. */
function toolCallResponse(calls: FakeToolCall[]): Response {
  const chunks: unknown[] = [];

  calls.forEach((call, index) => {
    chunks.push({
      id: 'chatcmpl-teste',
      choices: [
        {
          delta: {
            tool_calls: [
              {
                index,
                id: call.id,
                type: 'function',
                function: { name: call.name, arguments: '' },
              },
            ],
          },
        },
      ],
    });
  });

  calls.forEach((call, index) => {
    const middle = Math.ceil(call.args.length / 2);
    chunks.push({
      id: 'chatcmpl-teste',
      choices: [
        { delta: { tool_calls: [{ index, function: { arguments: call.args.slice(0, middle) } }] } },
      ],
    });
    chunks.push({
      id: 'chatcmpl-teste',
      choices: [
        { delta: { tool_calls: [{ index, function: { arguments: call.args.slice(middle) } }] } },
      ],
    });
  });

  return sseResponse(chunks);
}

interface RecordedCall {
  url: string;
  body: Record<string, unknown>;
}

interface Network {
  model?: Response[];
  crossref?: (url: URL) => Response;
}

/** Stub de rede: fila do modelo + Crossref opcional; nada sai para a rede. */
function stubNetwork(network: Network): RecordedCall[] {
  const calls: RecordedCall[] = [];
  const mock = async (
    input: string | URL | Request,
    init?: RequestInit,
  ): Promise<Response> => {
    const url = new URL(String(input));
    if (url.hostname === 'api.crossref.org') {
      calls.push({ url: url.toString(), body: {} });
      if (!network.crossref) throw new Error('Crossref inesperado no teste.');
      return network.crossref(url);
    }

    const next = network.model?.shift();
    if (!next) throw new Error(`Chamada inesperada ao modelo: ${url.toString()}`);
    calls.push({
      url: url.toString(),
      body: JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>,
    });
    return next;
  };
  vi.stubGlobal('fetch', mock);
  return calls;
}

interface ChatEvent {
  delta?: string;
  toolStart?: AssistantToolCall;
  toolResult?: { id: string; name: string; ok: boolean; summary: string };
  clientTools?: AssistantToolCall[];
  done?: boolean;
  messages?: AssistantChatMessage[];
  error?: string;
}

function parseEvents(body: string): ChatEvent[] {
  return body
    .split('\n\n')
    .map((part) => part.trim())
    .filter((part) => part.startsWith('data:'))
    .map((part) => JSON.parse(part.slice('data:'.length).trim()) as ChatEvent);
}

function deltasOf(events: ChatEvent[]): string {
  return events
    .map((event) => event.delta)
    .filter((delta): delta is string => typeof delta === 'string')
    .join('');
}

async function postChat(
  ctx: TestContext,
  cookie: string,
  projectId: string,
  body: AssistantChatRequest,
): Promise<Awaited<ReturnType<TestContext['app']['inject']>>> {
  return ctx.app.inject({
    method: 'POST',
    url: `/api/projects/${projectId}/assistant/chat`,
    headers: { cookie },
    payload: body,
  });
}

const CROSSREF_ITEM = {
  DOI: '10.1234/atencao',
  type: 'proceedings-article',
  title: ['Attention is all you need'],
  author: [{ given: 'Ashish', family: 'Vaswani' }],
  issued: { 'date-parts': [[2017]] },
  'container-title': ['Advances in Neural Information Processing Systems'],
};

function crossrefSearch(items: unknown[] = [CROSSREF_ITEM]): Response {
  return new Response(JSON.stringify({ message: { items } }), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  });
}

function crossrefWork(): Response {
  return new Response(
    JSON.stringify({
      message: {
        DOI: '10.1038/nature14539',
        type: 'journal-article',
        title: ['Deep learning'],
        author: [{ given: 'Yann', family: 'LeCun' }],
        issued: { 'date-parts': [[2015]] },
        'container-title': ['Nature'],
      },
    }),
    { status: 200, headers: { 'content-type': 'application/json' } },
  );
}

// ---------------------------------------------------------------------------

describe('POST /api/projects/:id/assistant/chat', () => {
  it('executa ferramenta de servidor, devolve o resultado ao modelo e conclui', async () => {
    const { ctx, cookie } = await setupChat();
    const { project, chapter } = await createProjectWithChapter(ctx, cookie);
    const calls = stubNetwork({
      model: [
        toolCallResponse([{ id: 'call_1', name: 'listar_capitulos', args: '{}' }]),
        textResponse('O projeto tem capítulos.'),
      ],
    });

    const response = await postChat(
      ctx,
      cookie,
      project.id,
      chatBody(chapter.id, [userMessage('Quais capítulos existem?')]),
    );

    expect(response.statusCode).toBe(200);
    expect(response.headers['content-type']).toContain('text/event-stream');

    const events = parseEvents(response.body);
    const start = events.find((event) => event.toolStart);
    expect(start?.toolStart).toMatchObject({
      id: 'call_1',
      name: 'listar_capitulos',
      args: {},
    });

    const result = events.find((event) => event.toolResult);
    expect(result?.toolResult).toMatchObject({
      id: 'call_1',
      name: 'listar_capitulos',
      ok: true,
    });
    expect(result?.toolResult?.summary).toContain('capítulo');

    expect(events.at(-1)?.done).toBe(true);
    expect(deltasOf(events)).toBe('O projeto tem capítulos.');

    expect(calls).toHaveLength(2);
    expect(calls[0]!.url).toBe('https://assistente.test/v1/chat/completions');
    const tools = calls[0]!.body.tools as Array<{ function: { name: string } }>;
    expect(tools.map((tool) => tool.function.name).sort()).toEqual(
      [...ASSISTANT_TOOL_NAMES].sort(),
    );
    expect(calls[0]!.body.tool_choice).toBe('auto');

    const secondMessages = calls[1]!.body.messages as Array<Record<string, unknown>>;
    const toolMessage = secondMessages.find((message) => message.role === 'tool');
    expect(toolMessage).toMatchObject({ tool_call_id: 'call_1', name: 'listar_capitulos' });
    expect(JSON.parse(String(toolMessage?.content))).toMatchObject({ ok: true });

    const finalMessages = events.at(-1)?.messages ?? [];
    expect(finalMessages.map((message) => message.role)).toEqual([
      'user',
      'assistant',
      'tool',
      'assistant',
    ]);
    const assistantWithCalls = finalMessages[1];
    expect(assistantWithCalls?.role === 'assistant' ? assistantWithCalls.toolCalls : undefined)
      .toMatchObject([{ id: 'call_1', name: 'listar_capitulos', args: {} }]);
  });

  it('declara as 11 ferramentas do contrato com JSON Schema, inclusive as de cliente', async () => {
    const { ctx, cookie } = await setupChat();
    const { project, chapter } = await createProjectWithChapter(ctx, cookie);
    const calls = stubNetwork({ model: [textResponse('Tudo certo.')] });

    const response = await postChat(
      ctx,
      cookie,
      project.id,
      chatBody(chapter.id, [userMessage('Oi.')]),
    );
    expect(response.statusCode).toBe(200);

    interface SentTool {
      type: string;
      function: {
        name: string;
        description: string;
        parameters: {
          type?: string;
          properties?: Record<string, unknown>;
          required?: string[];
          additionalProperties?: unknown;
        };
      };
    }

    const tools = calls[0]!.body.tools as SentTool[];
    expect(tools.map((tool) => tool.function.name).sort()).toEqual(
      [...ASSISTANT_TOOL_NAMES].sort(),
    );
    for (const tool of tools) {
      expect(tool.type).toBe('function');
      expect(tool.function.description.length).toBeGreaterThan(10);
      expect(tool.function.parameters.type).toBe('object');
    }

    const byName = new Map(tools.map((tool) => [tool.function.name, tool]));
    expect(byName.get('inserir_citacao')?.function.parameters).toMatchObject({
      type: 'object',
      properties: {
        chaves: { type: 'array', items: { type: 'string' }, minItems: 1 },
        modo: { type: 'string', enum: ['parentetica', 'narrativa'] },
        pagina: { type: 'string' },
      },
      required: ['chaves'],
      additionalProperties: false,
    });
    expect(byName.get('marcar_sigla')?.function.parameters).toMatchObject({
      type: 'object',
      properties: { sigla: { type: 'string' } },
      required: ['sigla'],
      additionalProperties: false,
    });
    expect(byName.get('propor_texto')?.function.parameters).toMatchObject({
      type: 'object',
      properties: {
        texto: { type: 'string' },
        explicacao: { type: 'string' },
        onde: { type: 'string', enum: ['substituir_selecao', 'inserir_no_cursor'] },
      },
      required: ['texto', 'onde'],
      additionalProperties: false,
    });
    expect(byName.get('verificar_documento')?.function.parameters).toEqual({
      type: 'object',
      properties: {},
      additionalProperties: false,
    });
  });

  it('valida no servidor os argumentos das ferramentas de cliente antes do navegador', async () => {
    const { ctx, cookie } = await setupChat();
    const { project, chapter } = await createProjectWithChapter(ctx, cookie);
    const calls = stubNetwork({
      model: [
        toolCallResponse([
          {
            id: 'call_proposta',
            name: 'propor_texto',
            args: '{"texto":"Novo texto.","onde":"substituir_selecao"}',
          },
          { id: 'call_citacao', name: 'inserir_citacao', args: '{"chaves":[]}' },
        ]),
        textResponse('Preciso que você selecione o trecho e informe uma chave.'),
      ],
    });

    const response = await postChat(
      ctx,
      cookie,
      project.id,
      chatBody(chapter.id, [userMessage('Reescreva este trecho.')]),
    );

    expect(response.statusCode).toBe(200);
    const events = parseEvents(response.body);

    // Nada vai ao navegador: as duas chamadas inválidas voltam ao modelo.
    expect(events.some((event) => event.clientTools)).toBe(false);
    expect(events.at(-1)?.done).toBe(true);
    expect(deltasOf(events)).toBe(
      'Preciso que você selecione o trecho e informe uma chave.',
    );

    const secondMessages = calls[1]!.body.messages as Array<Record<string, unknown>>;
    const toolMessages = secondMessages.filter((message) => message.role === 'tool');
    expect(toolMessages).toHaveLength(2);

    const proposal = JSON.parse(String(toolMessages[0]?.content)) as {
      ok: boolean;
      erro: string;
    };
    expect(proposal.ok).toBe(false);
    expect(proposal.erro).toContain('seleção');

    const citation = JSON.parse(String(toolMessages[1]?.content)) as {
      ok: boolean;
      erro: string;
    };
    expect(citation.ok).toBe(false);
    expect(citation.erro).toContain('ao menos uma chave');
  });

  it('encerra com clientTools quando o modelo pede uma ferramenta de cliente', async () => {
    const { ctx, cookie } = await setupChat();
    const { project, chapter } = await createProjectWithChapter(ctx, cookie);
    const calls = stubNetwork({
      model: [
        toolCallResponse([
          {
            id: 'call_cliente',
            name: 'inserir_citacao',
            args: '{"chaves":["vaswani2017"],"modo":"parentetica"}',
          },
        ]),
      ],
    });

    const response = await postChat(
      ctx,
      cookie,
      project.id,
      chatBody(chapter.id, [userMessage('Cite Vaswani no texto.')]),
    );

    const events = parseEvents(response.body);
    const last = events.at(-1);
    expect(last?.clientTools).toEqual([
      {
        id: 'call_cliente',
        name: 'inserir_citacao',
        args: { chaves: ['vaswani2017'], modo: 'parentetica' },
      },
    ]);
    expect(last?.messages?.some((message) => message.role === 'tool')).toBe(false);
    expect(events.some((event) => event.done)).toBe(false);
    expect(calls).toHaveLength(1);
  });

  it('envia ao modelo só a seção escolhida em "Enviar junto"', async () => {
    const { ctx, cookie } = await setupChat();
    const { project, chapter } = await createProjectWithChapter(ctx, cookie);
    const saved = await ctx.app.inject({
      method: 'PATCH',
      url: `/api/projects/${project.id}/chapters/${chapter.id}`,
      headers: { cookie },
      payload: {
        content: {
          type: 'doc',
          content: [
            { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Materiais' }] },
            { type: 'paragraph', content: [{ type: 'text', text: 'Texto de materiais.' }] },
            { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Métodos' }] },
            { type: 'paragraph', content: [{ type: 'text', text: 'Taxa de 1,0 min^-1.' }] },
          ],
        },
      },
    });
    expect(saved.statusCode).toBe(200);

    const calls = stubNetwork({ model: [textResponse('Vamos corrigir.')] });
    const response = await postChat(
      ctx,
      cookie,
      project.id,
      chatBody(chapter.id, [userMessage('Como escrevo esse expoente?')], {
        attach: { kind: 'section', chapterId: chapter.id, index: 1, title: 'Métodos' },
      }),
    );
    expect(response.statusCode).toBe(200);

    const system = String((calls[0]!.body.messages as Array<{ content: string }>)[0]!.content);
    expect(system).toContain('anexou a este pedido a seção "Métodos"');
    expect(system).toContain('Taxa de 1,0 min^-1.');
    expect(system).not.toContain('Texto de materiais.');
    expect(system).not.toContain('<ultimo_erro_de_compilacao>\n');
  });

  it('recusa uma seção anexada que não existe mais', async () => {
    const { ctx, cookie } = await setupChat();
    const { project, chapter } = await createProjectWithChapter(ctx, cookie);
    stubNetwork({ model: [textResponse('Não deveria chegar aqui.')] });
    const response = await postChat(
      ctx,
      cookie,
      project.id,
      chatBody(chapter.id, [userMessage('Oi.')], {
        attach: { kind: 'section', chapterId: chapter.id, index: 40, title: 'Inexistente' },
      }),
    );
    expect(response.statusCode).toBe(404);
    expect(response.json().message).toContain('A seção anexada não existe mais');
  });

  it('aceita a conversa devolvida com o resultado da ferramenta de cliente', async () => {
    const { ctx, cookie } = await setupChat();
    const { project, chapter } = await createProjectWithChapter(ctx, cookie);
    stubNetwork({
      model: [
        toolCallResponse([
          {
            id: 'call_cliente',
            name: 'inserir_citacao',
            args: '{"chaves":["vaswani2017"]}',
          },
        ]),
      ],
    });

    const first = await postChat(
      ctx,
      cookie,
      project.id,
      chatBody(chapter.id, [userMessage('Cite Vaswani.')]),
    );
    const firstEvent = parseEvents(first.body).at(-1);
    const messages = firstEvent?.messages ?? [];
    expect(firstEvent?.clientTools).toHaveLength(1);

    // O navegador executa e acrescenta uma mensagem `tool` por chamada.
    const continued = [
      ...messages,
      {
        role: 'tool' as const,
        toolCallId: 'call_cliente',
        name: 'inserir_citacao' as const,
        content: JSON.stringify({ ok: true }),
        summary: 'Citação inserida no capítulo.',
        ok: true,
      },
    ];

    const calls = stubNetwork({ model: [textResponse('Citação inserida.')] });
    const second = await postChat(
      ctx,
      cookie,
      project.id,
      chatBody(chapter.id, continued),
    );

    const last = parseEvents(second.body).at(-1);
    expect(last?.done).toBe(true);
    expect(last?.messages?.map((message) => message.role)).toEqual([
      'user',
      'assistant',
      'tool',
      'assistant',
    ]);

    const sentMessages = calls[0]!.body.messages as Array<Record<string, unknown>>;
    expect(sentMessages[0]).toMatchObject({ role: 'system' });
    expect(sentMessages.some((message) => message.role === 'tool')).toBe(true);
    const forwardedAssistant = sentMessages.find((message) => message.role === 'assistant');
    expect(forwardedAssistant).toMatchObject({
      role: 'assistant',
      tool_calls: [{ id: 'call_cliente', function: { name: 'inserir_citacao' } }],
    });
  });

  it('executa as ferramentas de servidor do lote e encerra nas de cliente', async () => {
    const { ctx, cookie } = await setupChat();
    const { project, chapter } = await createProjectWithChapter(ctx, cookie);
    stubNetwork({
      model: [
        toolCallResponse([
          { id: 'call_srv', name: 'listar_siglas', args: '{}' },
          {
            id: 'call_cli',
            name: 'propor_texto',
            args: '{"texto":"Nova introdução.","onde":"inserir_no_cursor"}',
          },
        ]),
      ],
    });

    const response = await postChat(
      ctx,
      cookie,
      project.id,
      chatBody(chapter.id, [userMessage('Escreva uma introdução.')]),
    );

    const events = parseEvents(response.body);
    expect(events.find((event) => event.toolStart)?.toolStart?.name).toBe('listar_siglas');
    expect(events.find((event) => event.toolResult)?.toolResult?.ok).toBe(true);

    const last = events.at(-1);
    expect(last?.clientTools).toMatchObject([{ id: 'call_cli', name: 'propor_texto' }]);
    const toolMessages = (last?.messages ?? []).filter((message) => message.role === 'tool');
    expect(toolMessages).toHaveLength(1);
    expect(toolMessages[0]?.role === 'tool' ? toolMessages[0].toolCallId : null).toBe('call_srv');
  });

  it('para depois de 8 rodadas e explica em uma mensagem final', async () => {
    const { ctx, cookie } = await setupChat();
    const { project, chapter } = await createProjectWithChapter(ctx, cookie);
    const model = Array.from({ length: 8 }, (_value, index) =>
      toolCallResponse([{ id: `call_${index}`, name: 'listar_siglas', args: '{}' }]),
    );
    const calls = stubNetwork({ model });

    const response = await postChat(
      ctx,
      cookie,
      project.id,
      chatBody(chapter.id, [userMessage('Repita para sempre.')]),
    );

    const events = parseEvents(response.body);
    expect(calls).toHaveLength(8);
    expect(events.at(-1)?.done).toBe(true);
    expect(deltasOf(events)).toContain('8 etapas');

    const messages = events.at(-1)?.messages ?? [];
    const lastMessage = messages.at(-1);
    expect(lastMessage?.role).toBe('assistant');
    expect(lastMessage?.role === 'assistant' ? lastMessage.content : '').toContain('8 etapas');
  });

  it('converte JSON quebrado e schema inválido em resultados ok:false sem 500', async () => {
    const { ctx, cookie } = await setupChat();
    const { project, chapter } = await createProjectWithChapter(ctx, cookie);
    const calls = stubNetwork({
      model: [
        toolCallResponse([
          { id: 'call_quebrada', name: 'adicionar_sigla', args: '{"sigla":' },
          { id: 'call_incompleta', name: 'adicionar_sigla', args: '{}' },
        ]),
        textResponse('Vou pedir os dados de novo.'),
      ],
    });

    const response = await postChat(
      ctx,
      cookie,
      project.id,
      chatBody(chapter.id, [userMessage('Adicione a sigla.')]),
    );

    expect(response.statusCode).toBe(200);
    const events = parseEvents(response.body);
    const results = events
      .map((event) => event.toolResult)
      .filter((result): result is NonNullable<typeof result> => Boolean(result));

    expect(results).toHaveLength(2);
    expect(results[0]).toMatchObject({ id: 'call_quebrada', ok: false });
    expect(results[0]?.summary).toContain('JSON válido');
    expect(results[1]).toMatchObject({ id: 'call_incompleta', ok: false });
    expect(results[1]?.summary).toContain('Informe a sigla');

    expect(events.at(-1)?.done).toBe(true);

    const secondMessages = calls[1]!.body.messages as Array<Record<string, unknown>>;
    const toolMessages = secondMessages.filter((message) => message.role === 'tool');
    expect(toolMessages).toHaveLength(2);
    expect(JSON.parse(String(toolMessages[0]?.content))).toMatchObject({ ok: false });
  });

  it('busca referências no Crossref sem enviar dados do usuário', async () => {
    const { ctx, cookie } = await setupChat();
    const { project, chapter } = await createProjectWithChapter(ctx, cookie);
    const calls = stubNetwork({
      model: [
        toolCallResponse([
          {
            id: 'call_busca',
            name: 'buscar_referencias',
            args: '{"consulta":"attention is all you need"}',
          },
        ]),
        textResponse('Encontrei um artigo.'),
      ],
      crossref: () => crossrefSearch(),
    });

    const response = await postChat(
      ctx,
      cookie,
      project.id,
      chatBody(chapter.id, [userMessage('Ache o artigo do Transformer.')]),
    );

    const events = parseEvents(response.body);
    const result = events.find((event) => event.toolResult)?.toolResult;
    expect(result?.ok).toBe(true);
    expect(result?.summary).toBe('1 referência encontrada para "attention is all you need".');

    const crossrefCall = calls.find((call) => call.url.includes('api.crossref.org'));
    expect(crossrefCall).toBeDefined();
    const url = new URL(crossrefCall!.url);
    expect(url.searchParams.get('query.bibliographic')).toBe('attention is all you need');
    expect(url.searchParams.has('mailto')).toBe(false);

    const modelCalls = calls.filter((call) => Array.isArray(call.body.messages));
    const secondMessages = modelCalls[1]!.body.messages as Array<Record<string, unknown>>;
    const toolMessage = secondMessages.find((message) => message.role === 'tool');
    expect(String(toolMessage?.content)).toContain('10.1234/atencao');
  });

  it('falha de rede na ferramenta vira resultado ok:false', async () => {
    const { ctx, cookie } = await setupChat();
    const { project, chapter } = await createProjectWithChapter(ctx, cookie);
    vi.stubGlobal('fetch', async (
      input: string | URL | Request,
      init?: RequestInit,
    ): Promise<Response> => {
      const url = new URL(String(input));
      if (url.hostname === 'api.crossref.org') throw new TypeError('fetch failed');
      const body = JSON.parse(String(init?.body ?? '{}')) as { messages: Array<{ role: string }> };
      const hasToolResult = body.messages.some((message) => message.role === 'tool');
      return hasToolResult
        ? textResponse('Não consegui buscar agora.')
        : toolCallResponse([
            { id: 'call_busca', name: 'buscar_referencias', args: '{"consulta":"x"}' },
          ]);
    });

    const response = await postChat(
      ctx,
      cookie,
      project.id,
      chatBody(chapter.id, [userMessage('Busque.')]),
    );

    expect(response.statusCode).toBe(200);
    const events = parseEvents(response.body);
    expect(events.find((event) => event.toolResult)?.toolResult).toMatchObject({ ok: false });
    expect(events.at(-1)?.done).toBe(true);
  });

  it('adiciona por DOI uma única vez, mesmo com dois pedidos do modelo', async () => {
    const { ctx, cookie } = await setupChat();
    const { project, chapter } = await createProjectWithChapter(ctx, cookie);
    stubNetwork({
      model: [
        toolCallResponse([
          { id: 'call_doi_1', name: 'adicionar_referencia', args: '{"doi":"10.1038/nature14539"}' },
        ]),
        toolCallResponse([
          { id: 'call_doi_2', name: 'adicionar_referencia', args: '{"doi":"10.1038/nature14539"}' },
        ]),
        textResponse('Referência garantida.'),
      ],
      crossref: (url) => (url.pathname === '/works' ? crossrefSearch() : crossrefWork()),
    });

    const response = await postChat(
      ctx,
      cookie,
      project.id,
      chatBody(chapter.id, [userMessage('Inclua o artigo Deep Learning.')]),
    );

    const events = parseEvents(response.body);
    const results = events
      .map((event) => event.toolResult)
      .filter((result): result is NonNullable<typeof result> => Boolean(result));
    expect(results).toHaveLength(2);
    expect(results[0]?.summary).toContain('Referência adicionada');
    expect(results[1]?.summary).toContain('já estava na bibliografia');

    const bib = await ctx.app.inject({
      method: 'GET',
      url: `/api/projects/${project.id}/bib`,
      headers: { cookie },
    });
    expect(bib.json<{ entries: unknown[] }>().entries).toHaveLength(1);
  });

  it('recusa reviewer, projeto de outro usuário e usuário sem sessão', async () => {
    const { ctx, cookie } = await setupChat();
    const { project, chapter } = await createProjectWithChapter(ctx, cookie);
    const calls = stubNetwork({ model: [] });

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

    const forbidden = await postChat(
      ctx,
      reviewerCookie,
      project.id,
      chatBody(chapter.id, [userMessage()]),
    );
    expect(forbidden.statusCode).toBe(403);

    await createUserViaAdmin(ctx.app, cookie, {
      username: 'estranho',
      password: 'senha123',
      displayName: 'Estranho',
    });
    const strangerCookie = await loginAs(ctx.app, 'estranho', 'senha123');
    const missing = await postChat(
      ctx,
      strangerCookie,
      project.id,
      chatBody(chapter.id, [userMessage()]),
    );
    expect(missing.statusCode).toBe(404);
    expect(missing.json()).toMatchObject({ error: 'not_found' });

    const anonymous = await ctx.app.inject({
      method: 'POST',
      url: `/api/projects/${project.id}/assistant/chat`,
      payload: chatBody(chapter.id, [userMessage()]),
    });
    expect(anonymous.statusCode).toBe(401);

    expect(calls).toHaveLength(0);
  });

  it('responde 503 quando o Assistente está desativado', async () => {
    const { ctx, cookie } = await setupChat({ apiKey: null });
    const { project, chapter } = await createProjectWithChapter(ctx, cookie);
    const calls = stubNetwork({ model: [] });

    const response = await postChat(
      ctx,
      cookie,
      project.id,
      chatBody(chapter.id, [userMessage()]),
    );

    expect(response.statusCode).toBe(503);
    expect(response.json()).toMatchObject({ error: 'assistant_disabled' });
    expect(calls).toHaveLength(0);
  });

  it('devolve 404 quando o capítulo do contexto é de outro projeto', async () => {
    const { ctx, cookie } = await setupChat();
    const { project } = await createProjectWithChapter(ctx, cookie);
    const other = await createProjectWithChapter(ctx, cookie);
    stubNetwork({ model: [] });

    const response = await postChat(
      ctx,
      cookie,
      project.id,
      chatBody(other.chapter.id, [userMessage()]),
    );

    expect(response.statusCode).toBe(404);
    expect(response.json()).toMatchObject({ error: 'not_found' });
  });

  it('aplica o limite por usuário e responde 429', async () => {
    const { ctx, cookie } = await setupChat({ ratePerHour: 1 });
    const { project, chapter } = await createProjectWithChapter(ctx, cookie);
    stubNetwork({ model: [textResponse('Tudo certo.')] });

    const first = await postChat(ctx, cookie, project.id, chatBody(chapter.id, [userMessage()]));
    expect(parseEvents(first.body).at(-1)?.done).toBe(true);

    const second = await postChat(ctx, cookie, project.id, chatBody(chapter.id, [userMessage()]));
    expect(second.statusCode).toBe(429);
    expect(second.json()).toMatchObject({ error: 'rate_limited' });
  });

  describe('limites do corpo', () => {
    it('recusa mais de 60 mensagens', async () => {
      const { ctx, cookie } = await setupChat();
      const { project, chapter } = await createProjectWithChapter(ctx, cookie);
      const calls = stubNetwork({ model: [] });

      const messages = Array.from({ length: 61 }, () => userMessage('oi'));
      const response = await postChat(ctx, cookie, project.id, chatBody(chapter.id, messages));

      expect(response.statusCode).toBe(400);
      expect(response.json()).toMatchObject({ error: 'validation' });
      expect(response.json().message).toContain('60 mensagens');
      expect(calls).toHaveLength(0);
    });

    it('recusa mais de 60 000 caracteres somados', async () => {
      const { ctx, cookie } = await setupChat();
      const { project, chapter } = await createProjectWithChapter(ctx, cookie);
      stubNetwork({ model: [] });

      const messages = [userMessage('a'.repeat(30_001)), userMessage('b'.repeat(30_001))];
      const response = await postChat(ctx, cookie, project.id, chatBody(chapter.id, messages));

      expect(response.statusCode).toBe(400);
      expect(response.json().message).toContain('60000 caracteres somados');
    });

    it('recusa mensagem de papel desconhecido e seleção grande demais', async () => {
      const { ctx, cookie } = await setupChat();
      const { project, chapter } = await createProjectWithChapter(ctx, cookie);
      stubNetwork({ model: [] });

      const invalidRole = await postChat(
        ctx,
        cookie,
        project.id,
        chatBody(chapter.id, [
          { role: 'system', content: 'x' } as unknown as AssistantChatMessage,
        ]),
      );
      expect(invalidRole.statusCode).toBe(400);
      expect(invalidRole.json().message).toContain('Tipo de mensagem inválido');

      const largeSelection = await postChat(
        ctx,
        cookie,
        project.id,
        chatBody(chapter.id, [userMessage()], { selection: 'a'.repeat(20_001) }),
      );
      expect(largeSelection.statusCode).toBe(400);
      expect(largeSelection.json().message).toContain('20000 caracteres');
    });
  });

  it('aborta a chamada ao modelo quando o cliente desconecta', async () => {
    const { ctx, cookie } = await setupChat();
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
              `data: ${JSON.stringify({ choices: [{ delta: { content: 'Estou vendo ' } }] })}\n\n`,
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
          if (upstreamSignal?.aborted) onAbort();
          else upstreamSignal?.addEventListener('abort', onAbort, { once: true });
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
        `http://127.0.0.1:${address.port}/api/projects/${project.id}/assistant/chat`,
        {
          method: 'POST',
          headers: { cookie, 'content-type': 'application/json' },
          body: JSON.stringify(chatBody(chapter.id, [userMessage()])),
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
