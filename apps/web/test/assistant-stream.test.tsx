import { describe, expect, it, vi } from 'vitest';
import type { AssistantRequest } from '@editmytex/shared';
import { streamAssistant } from '../src/assistant/stream';

const REQUEST: AssistantRequest = {
  mode: 'edit',
  instruction: 'Melhorar clareza',
  chapterId: 'cap-1',
  text: 'Texto ⟦1⟧ original',
  before: 'Antes',
  after: 'Depois',
  placeholders: { '1': 'citação (Silva, 2024)' },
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

describe('streamAssistant', () => {
  it('envia a solicitação em POST e entrega os deltas até o done', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(
      sseResponse([
        'data: {"delta":"Texto "}\n\n',
        'data: {"delta":"novo ⟦1⟧"}\n\n',
        'data: {"done":true,"suggestion":{"kind":"text","text":"Texto novo ⟦1⟧","explanation":"Mais claro."}}\n\n',
      ]),
    );
    const deltas: string[] = [];

    const outcome = await streamAssistant('proj-1', REQUEST, {
      fetchImpl: fetchImpl as unknown as typeof fetch,
      onDelta: (delta) => deltas.push(delta),
    });

    expect(outcome).toEqual({
      status: 'done',
      suggestion: { kind: 'text', text: 'Texto novo ⟦1⟧', explanation: 'Mais claro.' },
    });
    expect(deltas).toEqual(['Texto ', 'novo ⟦1⟧']);
    expect(fetchImpl).toHaveBeenCalledTimes(1);

    const [url, init] = fetchImpl.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('/api/projects/proj-1/assistant');
    expect(init.method).toBe('POST');
    expect(init.credentials).toBe('include');
    expect(JSON.parse(String(init.body))).toMatchObject({ mode: 'edit', chapterId: 'cap-1' });
  });

  it('recompõe eventos partidos entre pedaços do stream', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(
      sseResponse([
        'data: {"delta":"Pri',
        'meira parte"}\n\ndata: {"done":true,"suggestion"',
        ':{"kind":"caption","caption":"Figura do sistema","explanation":null}}\n\n',
      ]),
    );
    const deltas: string[] = [];

    const outcome = await streamAssistant('proj-1', REQUEST, {
      fetchImpl: fetchImpl as unknown as typeof fetch,
      onDelta: (delta) => deltas.push(delta),
    });

    expect(deltas).toEqual(['Primeira parte']);
    expect(outcome).toEqual({
      status: 'done',
      suggestion: { kind: 'caption', caption: 'Figura do sistema', explanation: null },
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

    const outcome = await streamAssistant('proj-1', REQUEST, {
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });

    expect(outcome).toEqual({
      status: 'error',
      message: 'Você atingiu o limite de 60 solicitações por hora do Assistente.',
    });
  });

  it('usa mensagem padrão quando o 429 vem sem corpo JSON', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(new Response('', { status: 429 }));

    const outcome = await streamAssistant('proj-1', REQUEST, {
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });

    expect(outcome.status).toBe('error');
    if (outcome.status === 'error') {
      expect(outcome.message).toContain('limite de solicitações');
    }
  });

  it('explica que o Assistente está desabilitado em 503', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          error: 'assistant_disabled',
          message: 'O Assistente de escrita não está configurado. Avise o administrador.',
        }),
        { status: 503, headers: { 'content-type': 'application/json' } },
      ),
    );

    const outcome = await streamAssistant('proj-1', REQUEST, {
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });

    expect(outcome).toEqual({
      status: 'error',
      message: 'O Assistente de escrita não está configurado. Avise o administrador.',
    });
  });

  it('repassa o evento de erro enviado pelo servidor', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(
      sseResponse(['data: {"error":"O Assistente devolveu uma resposta inválida."}\n\n']),
    );

    const outcome = await streamAssistant('proj-1', REQUEST, {
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });

    expect(outcome).toEqual({
      status: 'error',
      message: 'O Assistente devolveu uma resposta inválida.',
    });
  });

  it('avisa quando a conexão termina sem o done', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(
      sseResponse(['data: {"delta":"Só o começo"}\n\n']),
    );

    const outcome = await streamAssistant('proj-1', REQUEST, {
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });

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

    const promise = streamAssistant('proj-1', REQUEST, {
      fetchImpl: fetchImpl as unknown as typeof fetch,
      signal: controller.signal,
    });
    controller.abort();
    const outcome = await promise;

    expect(outcome).toEqual({ status: 'aborted' });
  });

  it('trata falha de rede com mensagem amigável', async () => {
    const fetchImpl = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'));

    const outcome = await streamAssistant('proj-1', REQUEST, {
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });

    expect(outcome.status).toBe('error');
    if (outcome.status === 'error') {
      expect(outcome.message).toContain('Não foi possível conectar ao Assistente');
    }
  });
});
