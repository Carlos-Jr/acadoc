/**
 * Cliente mínimo da API OpenAI-compatível da DeepSeek.
 *
 * Usa o `fetch` nativo, responde em streaming (SSE) e propaga o cancelamento
 * do cliente HTTP: quando o navegador fecha a conexão, a requisição ao modelo
 * também é abortada.
 */
import type { AssistantConfig } from './config.js';
import {
  AssistantError,
  assistantAbortedError,
  assistantApiError,
  assistantNetworkError,
  assistantTimeoutError,
} from './errors.js';

/**
 * Parte de conteúdo no formato Chat Completions OpenAI-compatível: texto ou
 * imagem embutida como data URL (usada pelo modelo de visão na legenda).
 */
export type ChatContentPart =
  | { type: 'text'; text: string }
  | { type: 'image_url'; image_url: { url: string } };

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string | ChatContentPart[];
}

export type FetchLike = (input: string | URL | Request, init?: RequestInit) => Promise<Response>;

export interface StreamCompletionParams {
  config: AssistantConfig;
  messages: ChatMessage[];
  temperature: number;
  maxTokens: number;
  /** Sobrepõe o modelo padrão (ex.: modelo de visão). */
  model?: string;
  /** Sinal do cliente HTTP; aborta a chamada ao modelo. */
  signal: AbortSignal;
  fetchImpl?: FetchLike;
}

interface StreamChoiceDelta {
  content?: unknown;
}

interface StreamChunk {
  choices?: Array<{ delta?: StreamChoiceDelta }>;
}

interface ParsedSseLine {
  done: boolean;
  content: string;
}

function parseSseLine(line: string): ParsedSseLine | null {
  if (!line.startsWith('data:')) return null;

  const payload = line.slice('data:'.length).trim();
  if (payload === '') return null;
  if (payload === '[DONE]') return { done: true, content: '' };

  let chunk: StreamChunk;
  try {
    chunk = JSON.parse(payload) as StreamChunk;
  } catch {
    // Linhas de keep-alive e eventos desconhecidos não são fatais.
    return null;
  }

  const content = chunk.choices?.[0]?.delta?.content;
  return { done: false, content: typeof content === 'string' ? content : '' };
}

/**
 * Executa uma conclusão em streaming e devolve os pedaços de texto à medida
 * que chegam. O corpo completo (JSON do modelo) é montado pelo chamador.
 */
export async function* streamChatCompletion(
  params: StreamCompletionParams,
): AsyncGenerator<string, void, void> {
  const { config, messages, temperature, maxTokens, signal } = params;
  const fetchImpl = params.fetchImpl ?? globalThis.fetch;

  if (signal.aborted) throw assistantAbortedError();

  const controller = new AbortController();
  let timedOut = false;
  const forwardAbort = (): void => controller.abort();
  signal.addEventListener('abort', forwardAbort, { once: true });
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, config.timeoutMs);

  const translateFailure = (error?: unknown): AssistantError => {
    if (signal.aborted) return assistantAbortedError();
    if (timedOut || controller.signal.aborted) return assistantTimeoutError();
    if (error instanceof Error && error.name === 'AbortError') return assistantTimeoutError();
    return assistantNetworkError();
  };

  try {
    let response: Response;
    try {
      response = await fetchImpl(`${config.baseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${config.apiKey ?? ''}`,
          'Content-Type': 'application/json',
          Accept: 'text/event-stream',
        },
        body: JSON.stringify({
          model: params.model ?? config.model,
          messages,
          stream: true,
          temperature,
          max_tokens: maxTokens,
        }),
        signal: controller.signal,
      });
    } catch (error) {
      throw translateFailure(error);
    }

    if (!response.ok) {
      try {
        await response.body?.cancel();
      } catch {
        // O corpo do erro não é necessário; a mensagem amigável vem do status.
      }
      throw assistantApiError(response.status);
    }

    if (!response.body) {
      throw new AssistantError(
        'api',
        'O Assistente devolveu uma resposta vazia. Tente novamente.',
        { upstreamStatus: response.status },
      );
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';

    try {
      while (true) {
        let result: ReadableStreamReadResult<Uint8Array>;
        try {
          result = await reader.read();
        } catch (error) {
          throw translateFailure(error);
        }

        if (result.done) break;

        buffer += decoder.decode(result.value, { stream: true });
        const lines = buffer.split(/\r?\n/);
        buffer = lines.pop() ?? '';

        for (const line of lines) {
          const parsed = parseSseLine(line);
          if (!parsed) continue;
          if (parsed.done) return;
          if (parsed.content !== '') yield parsed.content;
        }
      }

      buffer += decoder.decode();
      for (const line of buffer.split(/\r?\n/)) {
        const parsed = parseSseLine(line);
        if (!parsed) continue;
        if (parsed.done) return;
        if (parsed.content !== '') yield parsed.content;
      }
    } finally {
      try {
        await reader.cancel();
      } catch {
        // O leitor já pode estar fechado.
      }
    }
  } finally {
    clearTimeout(timer);
    signal.removeEventListener('abort', forwardAbort);
  }
}
