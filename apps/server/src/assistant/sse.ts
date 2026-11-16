/**
 * Escrita de eventos SSE das rotas do Assistente.
 *
 * O corpo do documento e da conversa nunca é registrado em log; aqui só
 * escrevemos os eventos JSON e tratamos a desconexão do navegador (que aborta
 * a chamada ao modelo).
 */
import type { FastifyReply, FastifyRequest } from 'fastify';

/** Envia um evento `data: {...}`; silencioso quando o cliente já saiu. */
export function writeEvent(reply: FastifyReply, payload: unknown): void {
  if (reply.raw.writableEnded || reply.raw.destroyed) return;
  try {
    reply.raw.write(`data: ${JSON.stringify(payload)}\n\n`);
  } catch {
    // O cliente pode ter desconectado entre a verificação e a escrita.
  }
}

export interface EventStream {
  /** Aborta quando o navegador fecha a conexão. */
  signal: AbortSignal;
  /** Remove os ouvintes de desconexão (chamar ao terminar). */
  dispose(): void;
  /** Encerra o corpo se ainda estiver aberto. */
  end(): void;
}

/**
 * Abre o stream SSE (200, sem cache) e liga o cancelamento à desconexão do
 * navegador.
 */
export function openEventStream(reply: FastifyReply, request: FastifyRequest): EventStream {
  reply.hijack();
  reply.raw.writeHead(200, {
    'content-type': 'text/event-stream; charset=utf-8',
    'cache-control': 'no-cache, no-transform',
    connection: 'keep-alive',
    'x-accel-buffering': 'no',
  });
  try {
    // Envia os cabeçalhos imediatamente para o navegador abrir o stream
    // enquanto o modelo ainda está gerando a primeira parte do texto.
    reply.raw.flushHeaders();
  } catch {
    // Alguns ambientes de teste não implementam flushHeaders.
  }

  const controller = new AbortController();
  let finished = false;

  const handleDisconnect = (): void => {
    if (finished) return;
    finished = true;
    controller.abort();
  };
  reply.raw.on('close', handleDisconnect);
  request.raw.socket?.once('close', handleDisconnect);

  return {
    signal: controller.signal,
    dispose: () => {
      finished = true;
      reply.raw.off('close', handleDisconnect);
      request.raw.socket?.off('close', handleDisconnect);
    },
    end: () => {
      if (!reply.raw.writableEnded && !reply.raw.destroyed) reply.raw.end();
    },
  };
}
