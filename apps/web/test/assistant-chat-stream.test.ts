import { describe, expect, it, vi } from 'vitest';
import type { AssistantChatMessage } from '@editmytex/shared';
import {
  parseChatEventPayload,
  parseChatFrame,
  parseChatMessages,
  streamAssistantChat,
} from '../src/assistant/chat/stream';

const user: AssistantChatMessage = { role: 'user', content: 'Busque uma referência' };

const assistantWithCall: AssistantChatMessage = {
  role: 'assistant',
  content: '',
  toolCalls: [{ id: 'call-1', name: 'inserir_citacao', args: { chaves: ['silva2024'] } }],
};

const toolMessage: AssistantChatMessage = {
  role: 'tool',
  toolCallId: 'call-1',
  name: 'inserir_citacao',
  content: '{"ok":true}',
  summary: 'Citação inserida.',
  ok: true,
};

function sseResponse(frames: string[]): Response {
  const encoder = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const frame of frames) controller.enqueue(encoder.encode(frame));
      controller.close();
    },
  });
  return new Response(body, {
    status: 200,
    headers: { 'content-type': 'text/event-stream' },
  });
}

describe('parser dos eventos do chat', () => {
  it('lê o texto em streaming', () => {
    expect(parseChatFrame('data: {"delta":"Olá "}\n\n')).toEqual([{ delta: 'Olá ' }]);
    expect(parseChatFrame('data: {"delta":""}')).toEqual([]);
  });

  it('lê o início e o resultado de uma ferramenta de servidor', () => {
    expect(
      parseChatFrame(
        'data: {"toolStart":{"id":"t1","name":"buscar_referencias","args":{"consulta":"redes"}}}\n\n',
      ),
    ).toEqual([
      {
        toolStart: { id: 't1', name: 'buscar_referencias', args: { consulta: 'redes' } },
      },
    ]);

    expect(
      parseChatFrame(
        'data: {"toolResult":{"id":"t1","name":"buscar_referencias","ok":true,"summary":"2 referências encontradas."}}\n\n',
      ),
    ).toEqual([
      {
        toolResult: {
          id: 't1',
          name: 'buscar_referencias',
          ok: true,
          summary: '2 referências encontradas.',
        },
      },
    ]);
  });

  it('devolve a conversa no done', () => {
    const messages = [user, { role: 'assistant', content: 'Tudo certo.' }];
    const payload = JSON.stringify({ done: true, messages });
    expect(parseChatFrame(`data: ${payload}\n\n`)).toEqual([{ done: true, messages }]);
  });

  it('devolve as ferramentas de cliente e a conversa', () => {
    const messages = [user, assistantWithCall];
    const payload = JSON.stringify({
      clientTools: [{ id: 'call-1', name: 'inserir_citacao', args: { chaves: ['silva2024'] } }],
      messages,
    });
    expect(parseChatFrame(`data: ${payload}\n\n`)).toEqual([
      {
        clientTools: [{ id: 'call-1', name: 'inserir_citacao', args: { chaves: ['silva2024'] } }],
        messages,
      },
    ]);
  });

  it('repassa a mensagem de erro do servidor', () => {
    expect(parseChatFrame('data: {"error":"Limite atingido."}\n\n')).toEqual([
      { error: 'Limite atingido.' },
    ]);
  });

  it('aceita quadro com várias linhas data e ignora fora do contrato', () => {
    const event = parseChatFrame('data: {"delta":\ndata: "quebrado em duas linhas"}\n\n');
    expect(event).toEqual([{ delta: 'quebrado em duas linhas' }]);

    expect(parseChatFrame('data: [DONE]\n\n')).toEqual([]);
    expect(parseChatFrame('data: {quebrado\n\n')).toEqual([]);
    expect(parseChatFrame('evento: ping\n\n')).toEqual([]);
    expect(parseChatEventPayload({ toolStart: { id: 'x', name: 'inexistente' } })).toBeNull();
    expect(parseChatEventPayload({ nada: true })).toBeNull();
  });

  it('recusa uma conversa com forma inválida', () => {
    expect(parseChatMessages('nada')).toBeNull();
    expect(parseChatMessages([{ role: 'user' }])).toBeNull();
    expect(parseChatMessages([{ role: 'tool', toolCallId: 't1' }])).toBeNull();
    expect(
      parseChatMessages([{ role: 'assistant', content: 'ok', toolCalls: [{ id: 'x' }] }]),
    ).toBeNull();
    expect(parseChatMessages([user, toolMessage])).toEqual([user, toolMessage]);
  });
});

describe('streamAssistantChat', () => {
  it('envia a conversa em POST e entrega deltas até o done', async () => {
    const doneMessages: AssistantChatMessage[] = [
      user,
      { role: 'assistant', content: 'Pronto, posso ajudar.' },
    ];
    const fetchImpl = vi.fn().mockResolvedValue(
      sseResponse([
        'data: {"delta":"Pronto, "}\n\n',
        'data: {"delta":"posso ajudar."}\n\n',
        `data: ${JSON.stringify({ done: true, messages: doneMessages })}\n\n`,
      ]),
    );
    const events: string[] = [];

    const outcome = await streamAssistantChat(
      'proj-1',
      { messages: [user], context: { chapterId: null, selection: '', placeholders: {}, before: '', after: '' } },
      {
        fetchImpl: fetchImpl as unknown as typeof fetch,
        onEvent: (event) => events.push('delta' in event ? `delta:${event.delta}` : Object.keys(event)[0]!),
      },
    );

    expect(events).toEqual(['delta:Pronto, ', 'delta:posso ajudar.', 'done']);
    expect(outcome).toEqual({ status: 'done', messages: doneMessages });

    const [url, init] = fetchImpl.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('/api/projects/proj-1/assistant/chat');
    expect(init.method).toBe('POST');
    expect(init.credentials).toBe('include');
    expect(JSON.parse(String(init.body))).toMatchObject({ messages: [user] });
  });

  it('envia apenas a parte final da conversa que cabe no contrato', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(
      sseResponse(['data: {"done":true,"messages":[]}\n\n']),
    );
    const messages = Array.from(
      { length: 70 },
      (_value, index): AssistantChatMessage => ({ role: 'user', content: `m${index}` }),
    );

    await streamAssistantChat(
      'proj-1',
      {
        messages,
        context: { chapterId: null, selection: '', placeholders: {}, before: '', after: '' },
      },
      { fetchImpl: fetchImpl as unknown as typeof fetch },
    );

    const [, init] = fetchImpl.mock.calls[0] as [string, RequestInit];
    const body = JSON.parse(String(init.body)) as { messages: AssistantChatMessage[] };
    expect(body.messages).toHaveLength(60);
    expect(body.messages[0]).toEqual({ role: 'user', content: 'm10' });
    expect(body.messages.at(-1)).toEqual({ role: 'user', content: 'm69' });
  });

  it('recompõe eventos partidos entre pedaços do stream', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(
      sseResponse([
        'data: {"delta":"Pri',
        'meira parte"}\n\ndata: {"done":true,"messages":[{"role":"assistant","content":"Pri',
        'meira parte"}]}\n\n',
      ]),
    );

    const outcome = await streamAssistantChat(
      'proj-1',
      { messages: [user], context: { chapterId: 'cap-1', selection: '', placeholders: {}, before: '', after: '' } },
      { fetchImpl: fetchImpl as unknown as typeof fetch },
    );

    expect(outcome).toEqual({
      status: 'done',
      messages: [{ role: 'assistant', content: 'Primeira parte' }],
    });
  });

  it('termina com clientTools quando o navegador precisa agir', async () => {
    const messages = [user, assistantWithCall];
    const fetchImpl = vi.fn().mockResolvedValue(
      sseResponse([
        `data: ${JSON.stringify({
          clientTools: [{ id: 'call-1', name: 'inserir_citacao', args: { chaves: ['silva2024'] } }],
          messages,
        })}\n\n`,
      ]),
    );

    const outcome = await streamAssistantChat(
      'proj-1',
      { messages: [user], context: { chapterId: 'cap-1', selection: '', placeholders: {}, before: '', after: '' } },
      { fetchImpl: fetchImpl as unknown as typeof fetch },
    );

    expect(outcome).toEqual({
      status: 'clientTools',
      calls: [{ id: 'call-1', name: 'inserir_citacao', args: { chaves: ['silva2024'] } }],
      messages,
    });
  });

  it('mostra a mensagem amigável do servidor em 429', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          error: 'rate_limited',
          message: 'Você atingiu o limite de 60 solicitações por hora do Assistente.',
        }),
        { status: 429, headers: { 'content-type': 'application/json' } },
      ),
    );

    const outcome = await streamAssistantChat(
      'proj-1',
      { messages: [user], context: { chapterId: null, selection: '', placeholders: {}, before: '', after: '' } },
      { fetchImpl: fetchImpl as unknown as typeof fetch },
    );

    expect(outcome).toEqual({
      status: 'error',
      message: 'Você atingiu o limite de 60 solicitações por hora do Assistente.',
    });
  });

  it('usa mensagem padrão em 503 sem corpo JSON', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(new Response('', { status: 503 }));

    const outcome = await streamAssistantChat(
      'proj-1',
      { messages: [user], context: { chapterId: null, selection: '', placeholders: {}, before: '', after: '' } },
      { fetchImpl: fetchImpl as unknown as typeof fetch },
    );

    expect(outcome.status).toBe('error');
    if (outcome.status === 'error') {
      expect(outcome.message).toContain('não está configurado');
    }
  });

  it('repassa o erro enviado no stream', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(
      sseResponse(['data: {"error":"O Assistente devolveu uma resposta inválida."}\n\n']),
    );

    const outcome = await streamAssistantChat(
      'proj-1',
      { messages: [user], context: { chapterId: null, selection: '', placeholders: {}, before: '', after: '' } },
      { fetchImpl: fetchImpl as unknown as typeof fetch },
    );

    expect(outcome).toEqual({
      status: 'error',
      message: 'O Assistente devolveu uma resposta inválida.',
    });
  });

  it('avisa quando a conexão termina sem done', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(sseResponse(['data: {"delta":"Só o começo"}\n\n']));

    const outcome = await streamAssistantChat(
      'proj-1',
      { messages: [user], context: { chapterId: null, selection: '', placeholders: {}, before: '', after: '' } },
      { fetchImpl: fetchImpl as unknown as typeof fetch },
    );

    expect(outcome.status).toBe('error');
    if (outcome.status === 'error') {
      expect(outcome.message).toContain('interrompida');
    }
  });

  it('devolve aborted quando o usuário para a geração', async () => {
    const controller = new AbortController();
    const fetchImpl = vi.fn().mockImplementation((_url: string, init: RequestInit) => {
      return new Promise((_resolve, reject) => {
        init.signal?.addEventListener('abort', () => {
          reject(new DOMException('The operation was aborted.', 'AbortError'));
        });
      });
    });

    const promise = streamAssistantChat(
      'proj-1',
      { messages: [user], context: { chapterId: null, selection: '', placeholders: {}, before: '', after: '' } },
      { fetchImpl: fetchImpl as unknown as typeof fetch, signal: controller.signal },
    );
    controller.abort();

    expect(await promise).toEqual({ status: 'aborted' });
  });

  it('trata falha de rede com mensagem amigável', async () => {
    const fetchImpl = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'));

    const outcome = await streamAssistantChat(
      'proj-1',
      { messages: [user], context: { chapterId: null, selection: '', placeholders: {}, before: '', after: '' } },
      { fetchImpl: fetchImpl as unknown as typeof fetch },
    );

    expect(outcome.status).toBe('error');
    if (outcome.status === 'error') {
      expect(outcome.message).toContain('Não foi possível conectar ao Assistente');
    }
  });
});
