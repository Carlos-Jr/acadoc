import { describe, expect, it, vi } from 'vitest';

import {
  ToolCallAccumulator,
  streamChatCompletion,
  streamChatCompletionEvents,
  type ChatMessage,
  type ChatStreamChunk,
  type ChatTool,
  type FetchLike,
} from '../src/assistant/client.js';
import { getAssistantConfig } from '../src/assistant/config.js';

const config = getAssistantConfig({
  DEEPSEEK_API_KEY: 'chave-de-teste',
  DEEPSEEK_BASE_URL: 'https://assistente.test/v1',
} as NodeJS.ProcessEnv);

const TOOLS: ChatTool[] = [
  {
    type: 'function',
    function: {
      name: 'buscar_referencias',
      description: 'Busca referências.',
      parameters: { type: 'object', properties: {}, additionalProperties: false },
    },
  },
];

function splitEvery(value: string, size: number): string[] {
  const characters = [...value];
  const parts: string[] = [];
  for (let index = 0; index < characters.length; index += size) {
    parts.push(characters.slice(index, index + size).join(''));
  }
  return parts;
}

/** Simula o SSE da DeepSeek quebrando o corpo em pedaços pequenos. */
function sseResponse(chunks: unknown[], partSize = 11): Response {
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

function textChunk(content: string): unknown {
  return { id: 'chatcmpl', choices: [{ delta: { content } }] };
}

function toolDelta(delta: Record<string, unknown>): unknown {
  return { id: 'chatcmpl', choices: [{ delta: { tool_calls: [delta] } }] };
}

interface Recorded {
  url: string;
  body: Record<string, unknown>;
}

function stubFetch(responses: Response[]): Recorded[] {
  const calls: Recorded[] = [];
  const mock: FetchLike = async (input, init) => {
    const next = responses.shift();
    if (!next) throw new Error('Chamada inesperada ao fetch.');
    calls.push({
      url: String(input),
      body: JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>,
    });
    return next;
  };
  vi.stubGlobal('fetch', mock);
  return calls;
}

async function collect(
  params: Parameters<typeof streamChatCompletionEvents>[0],
): Promise<ChatStreamChunk[]> {
  const chunks: ChatStreamChunk[] = [];
  for await (const chunk of streamChatCompletionEvents(params)) chunks.push(chunk);
  return chunks;
}

describe('cliente com function calling', () => {
  it('acumula delta.tool_calls por índice mesmo com pedaços intercalados', async () => {
    stubFetch([
      sseResponse([
        toolDelta({
          index: 0,
          id: 'call_a',
          type: 'function',
          function: { name: 'buscar_referencias', arguments: '' },
        }),
        toolDelta({
          index: 1,
          id: 'call_b',
          type: 'function',
          function: { name: 'listar_siglas', arguments: '' },
        }),
        toolDelta({ index: 0, function: { arguments: '{"consulta":' } }),
        toolDelta({ index: 1, function: { arguments: '{}' } }),
        toolDelta({ index: 0, function: { arguments: '"redes neurais"}' } }),
        textChunk('Vou buscar.'),
      ]),
    ]);

    const accumulator = new ToolCallAccumulator();
    let text = '';
    for await (const chunk of streamChatCompletionEvents({
      config,
      messages: [{ role: 'user', content: 'Busque referências.' }],
      temperature: 0.3,
      maxTokens: 100,
      tools: TOOLS,
      signal: new AbortController().signal,
    })) {
      if (chunk.toolCall) accumulator.ingest(chunk.toolCall);
      text += chunk.content;
    }

    expect(text).toBe('Vou buscar.');
    expect(accumulator.finish()).toEqual([
      { id: 'call_a', name: 'buscar_referencias', arguments: '{"consulta":"redes neurais"}' },
      { id: 'call_b', name: 'listar_siglas', arguments: '{}' },
    ]);
  });

  it('descarta chamadas sem nome e gera id quando a API não envia', async () => {
    const accumulator = new ToolCallAccumulator();
    accumulator.ingest({ index: 0, arguments: '{}' });
    accumulator.ingest({ index: 1, id: 'call_x', name: 'ler_capitulo', arguments: '{"capituloId":"c1"}' });

    expect(accumulator.finish()).toEqual([
      { id: 'call_x', name: 'ler_capitulo', arguments: '{"capituloId":"c1"}' },
    ]);
  });

  it('envia tools, tool_choice auto e mensagens de ferramenta no formato da API', async () => {
    const calls = stubFetch([
      sseResponse([textChunk('Pronto.')]),
    ]);

    const messages: ChatMessage[] = [
      { role: 'system', content: 'Sistema' },
      { role: 'user', content: 'Quantas referências?' },
      {
        role: 'assistant',
        content: '',
        tool_calls: [
          {
            id: 'call_1',
            type: 'function',
            function: { name: 'listar_referencias', arguments: '{}' },
          },
        ],
      },
      {
        role: 'tool',
        content: '{"ok":true}',
        tool_call_id: 'call_1',
        name: 'listar_referencias',
      },
    ];

    for await (const _chunk of streamChatCompletionEvents({
      config,
      messages,
      temperature: 0.3,
      maxTokens: 100,
      tools: TOOLS,
      signal: new AbortController().signal,
    })) {
      // Consome o stream.
    }

    const body = calls[0]!.body;
    expect(body.tools).toEqual(TOOLS);
    expect(body.tool_choice).toBe('auto');
    expect(body.messages).toEqual(messages);
    expect(calls[0]!.url).toBe('https://assistente.test/v1/chat/completions');
  });

  it('não envia tools quando o chamador não as define (Assistente de escrita)', async () => {
    const calls = stubFetch([sseResponse([textChunk('{"text":"ok"}')])]);

    for await (const _chunk of streamChatCompletion({
      config,
      messages: [{ role: 'user', content: 'Corrija.' }],
      temperature: 0.3,
      maxTokens: 100,
      signal: new AbortController().signal,
    })) {
      // Consome o stream.
    }

    expect(calls[0]!.body.tools).toBeUndefined();
    expect(calls[0]!.body.tool_choice).toBeUndefined();
  });

  it('mantém o texto do Assistente de escrita funcionando com o stream genérico', async () => {
    stubFetch([
      sseResponse([
        toolDelta({ index: 0, id: 'call_1', function: { name: 'listar_siglas', arguments: '{}' } }),
        textChunk('a'),
        textChunk('b'),
      ]),
    ]);

    const parts: string[] = [];
    for await (const part of streamChatCompletion({
      config,
      messages: [{ role: 'user', content: 'x' }],
      temperature: 0.3,
      maxTokens: 100,
      signal: new AbortController().signal,
    })) {
      parts.push(part);
    }

    expect(parts.join('')).toBe('ab');
  });

  it('propaga o cancelamento do cliente', async () => {
    const controller = new AbortController();
    controller.abort();
    stubFetch([]);

    await expect(async () => {
      for await (const _chunk of streamChatCompletionEvents({
        config,
        messages: [{ role: 'user', content: 'x' }],
        temperature: 0.3,
        maxTokens: 100,
        signal: controller.signal,
      })) {
        // Nada: o stream é abortado antes de começar.
      }
    }).rejects.toMatchObject({ kind: 'aborted' });
  });
});
