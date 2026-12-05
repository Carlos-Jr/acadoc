import { execFileSync } from 'node:child_process';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  AssistantRequest,
  AssistantSuggestion,
  ChapterSummary,
  ImageAsset,
  Project,
} from '@editmytex/shared';

import { TEXT_ONLY_FALLBACK_NOTE } from '../src/assistant/service.js';
import {
  buildMultipart,
  createProject,
  createTestContext,
  login,
  PNG_1X1,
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
  for (const key of ENV_KEYS) savedEnv.set(key, process.env[key]);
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

const SVG_RECT = Buffer.from(
  '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10">' +
    '<rect width="10" height="10" fill="#5b4bdb"/></svg>',
);

function hasRsvgConvert(): boolean {
  try {
    execFileSync('rsvg-convert', ['--version'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

async function setup(
  options: { visionModel?: string; model?: string } = {},
): Promise<{ ctx: TestContext; cookie: string; project: Project; chapter: ChapterSummary }> {
  process.env.DEEPSEEK_API_KEY = 'chave-de-teste';
  process.env.DEEPSEEK_BASE_URL = 'https://assistente.test/v1';
  if (options.model) {
    process.env.DEEPSEEK_MODEL = options.model;
  } else {
    delete process.env.DEEPSEEK_MODEL;
  }
  if (options.visionModel) {
    process.env.DEEPSEEK_VISION_MODEL = options.visionModel;
  } else {
    delete process.env.DEEPSEEK_VISION_MODEL;
  }

  const ctx = await createTestContext();
  contexts.push(ctx);
  const { cookie } = await login(ctx.app);
  const project = await createProject(ctx.app, cookie, {
    title: 'Pesquisa com figuras',
    template: 'dissertacao',
  });

  const chaptersResponse = await ctx.app.inject({
    method: 'GET',
    url: `/api/projects/${project.id}/chapters`,
    headers: { cookie },
  });
  const chapter = chaptersResponse.json<{ chapters: ChapterSummary[] }>().chapters[0];
  if (!chapter) throw new Error('Projeto de teste sem capítulos.');
  return { ctx, cookie, project, chapter };
}

async function uploadImage(
  ctx: TestContext,
  cookie: string,
  projectId: string,
  file: { filename: string; contentType: string; data: Buffer },
): Promise<ImageAsset> {
  const multipart = buildMultipart(file);
  const response = await ctx.app.inject({
    method: 'POST',
    url: `/api/projects/${projectId}/images`,
    headers: { cookie, ...multipart.headers },
    payload: multipart.payload,
  });
  expect(response.statusCode).toBe(201);
  return response.json<{ image: ImageAsset }>().image;
}

function buildCaptionRequest(
  chapterId: string,
  figure: AssistantRequest['figure'],
): AssistantRequest {
  return {
    mode: 'caption',
    instruction: 'Descreva a figura.',
    chapterId,
    text: 'Arquitetura do sistema.',
    before: 'A Figura 1 apresenta a organização do sistema.',
    after: 'Cada camada tem uma responsabilidade definida.',
    placeholders: {},
    figure,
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
function modelJson(value: Record<string, unknown>, chunkSize = 7): Response {
  const encoder = new TextEncoder();
  const content = JSON.stringify(value);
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

interface StreamEvent {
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

interface MessagePart {
  type: string;
  text?: string;
  image_url?: { url: string };
}

function userContent(call: RecordedCall): string | MessagePart[] {
  const messages = call.body.messages as Array<{ role: string; content: string | MessagePart[] }>;
  return messages[1]?.content ?? '';
}

describe('legenda de figura com imagem', () => {
  it('envia a imagem como data URL ao modelo de visão', async () => {
    const { ctx, cookie, project, chapter } = await setup({ visionModel: 'modelo-de-visao' });
    const image = await uploadImage(ctx, cookie, project.id, {
      filename: 'arquitetura.png',
      contentType: 'image/png',
      data: PNG_1X1,
    });
    const calls = useFetchMock([
      modelJson({
        caption: 'Arquitetura em camadas do sistema proposto',
        explanation: 'A figura mostra três camadas.',
      }),
    ]);

    const response = await ctx.app.inject({
      method: 'POST',
      url: `/api/projects/${project.id}/assistant`,
      headers: { cookie },
      payload: buildCaptionRequest(chapter.id, {
        imageId: image.id,
        filename: image.filename,
        label: image.defaultLabel,
      }),
    });

    const events = parseEvents(response.body);
    expect(events.at(-1)).toMatchObject({
      done: true,
      suggestion: {
        kind: 'caption',
        caption: 'Arquitetura em camadas do sistema proposto',
      },
    });

    expect(calls).toHaveLength(1);
    expect(calls[0]?.body.model).toBe('modelo-de-visao');

    const content = userContent(calls[0]!);
    expect(Array.isArray(content)).toBe(true);
    if (!Array.isArray(content)) return;

    const textPart = content.find((part) => part.type === 'text');
    expect(textPart?.text).toContain('Imagem: anexada para análise');

    const imagePart = content.find((part) => part.type === 'image_url');
    expect(imagePart?.image_url?.url).toBe(
      `data:image/png;base64,${PNG_1X1.toString('base64')}`,
    );

    const system = (calls[0]?.body.messages as Array<{ role: string; content: string }>)[0];
    expect(system?.content).toContain('imagem anexada');
  });

  it('usa o modelo de visão padrão (deepseek-flash)', async () => {
    const { ctx, cookie, project, chapter } = await setup();
    const image = await uploadImage(ctx, cookie, project.id, {
      filename: 'grafico.png',
      contentType: 'image/png',
      data: PNG_1X1,
    });
    const calls = useFetchMock([modelJson({ caption: 'Gráfico de barras', explanation: 'Ok.' })]);

    await ctx.app.inject({
      method: 'POST',
      url: `/api/projects/${project.id}/assistant`,
      headers: { cookie },
      payload: buildCaptionRequest(chapter.id, {
        imageId: image.id,
        filename: image.filename,
        label: image.defaultLabel,
      }),
    });

    expect(calls[0]?.body.model).toBe('deepseek-flash');
  });

  it.skipIf(!hasRsvgConvert())('converte SVG em PNG antes de enviar', async () => {
    const { ctx, cookie, project, chapter } = await setup();
    const image = await uploadImage(ctx, cookie, project.id, {
      filename: 'diagrama.svg',
      contentType: 'image/svg+xml',
      data: SVG_RECT,
    });
    const calls = useFetchMock([
      modelJson({ caption: 'Diagrama esquemático', explanation: 'Convertido.' }),
    ]);

    await ctx.app.inject({
      method: 'POST',
      url: `/api/projects/${project.id}/assistant`,
      headers: { cookie },
      payload: buildCaptionRequest(chapter.id, {
        imageId: image.id,
        filename: image.filename,
        label: image.defaultLabel,
      }),
    });

    const content = userContent(calls[0]!);
    expect(Array.isArray(content)).toBe(true);
    if (!Array.isArray(content)) return;
    const imagePart = content.find((part) => part.type === 'image_url');
    expect(imagePart?.image_url?.url.startsWith('data:image/png;base64,')).toBe(true);
  });

  it('responde 404 para imagem de outro projeto', async () => {
    const { ctx, cookie, project, chapter } = await setup();
    const other = await createProject(ctx.app, cookie, {
      title: 'Outro projeto',
      template: 'artigo',
    });
    const image = await uploadImage(ctx, cookie, other.id, {
      filename: 'alheia.png',
      contentType: 'image/png',
      data: PNG_1X1,
    });
    const calls = useFetchMock([]);

    const response = await ctx.app.inject({
      method: 'POST',
      url: `/api/projects/${project.id}/assistant`,
      headers: { cookie },
      payload: buildCaptionRequest(chapter.id, {
        imageId: image.id,
        filename: image.filename,
        label: image.defaultLabel,
      }),
    });

    expect(response.statusCode).toBe(404);
    expect(response.json()).toMatchObject({ error: 'not_found' });
    expect(calls).toHaveLength(0);
  });

  it('cai no modo só-texto quando a API recusa a imagem', async () => {
    const { ctx, cookie, project, chapter } = await setup();
    const image = await uploadImage(ctx, cookie, project.id, {
      filename: 'captura.png',
      contentType: 'image/png',
      data: PNG_1X1,
    });
    const calls = useFetchMock([
      new Response('{"error":"invalid content"}', { status: 400 }),
      modelJson({
        caption: 'Interface da aplicação proposta',
        explanation: 'Legenda provisória.',
      }),
    ]);

    const response = await ctx.app.inject({
      method: 'POST',
      url: `/api/projects/${project.id}/assistant`,
      headers: { cookie },
      payload: buildCaptionRequest(chapter.id, {
        imageId: image.id,
        filename: image.filename,
        label: image.defaultLabel,
      }),
    });

    const suggestion = parseEvents(response.body).at(-1)?.suggestion;
    expect(suggestion).toMatchObject({
      kind: 'caption',
      caption: 'Interface da aplicação proposta',
    });
    expect(suggestion?.explanation).toContain(TEXT_ONLY_FALLBACK_NOTE);

    expect(calls).toHaveLength(2);
    // A primeira tentativa levou a imagem; a segunda, apenas texto.
    expect(Array.isArray(userContent(calls[0]!))).toBe(true);
    const retryContent = userContent(calls[1]!);
    expect(typeof retryContent).toBe('string');
    if (typeof retryContent !== 'string') return;
    expect(retryContent).toContain('Imagem: indisponível para análise');
    expect(calls[1]?.body.model).toBe('deepseek-flash');
  });

  it('não envia imagens acima de 8 MB e avisa na explicação', async () => {
    const { ctx, cookie, project, chapter } = await setup();
    const hugePng = Buffer.concat([PNG_1X1, Buffer.alloc(8 * 1024 * 1024)]);
    const image = await uploadImage(ctx, cookie, project.id, {
      filename: 'mapa-grande.png',
      contentType: 'image/png',
      data: hugePng,
    });
    const calls = useFetchMock([
      modelJson({ caption: 'Mapa da região estudada', explanation: 'Pelo contexto.' }),
    ]);

    const response = await ctx.app.inject({
      method: 'POST',
      url: `/api/projects/${project.id}/assistant`,
      headers: { cookie },
      payload: buildCaptionRequest(chapter.id, {
        imageId: image.id,
        filename: image.filename,
        label: image.defaultLabel,
      }),
    });

    const suggestion = parseEvents(response.body).at(-1)?.suggestion;
    expect(suggestion?.explanation).toContain(TEXT_ONLY_FALLBACK_NOTE);
    expect(calls).toHaveLength(1);
    expect(typeof userContent(calls[0]!)).toBe('string');
  });
});
