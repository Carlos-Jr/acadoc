/**
 * Cliente mínimo da API OpenAI-compatível da DeepSeek.
 *
 * Usa o `fetch` nativo, responde em streaming (SSE) e propaga o cancelamento
 * do cliente HTTP: quando o navegador fecha a conexão, a requisição ao modelo
 * também é abortada. Suporta function calling: `tools`, `tool_choice: auto`,
 * mensagens `assistant` com `tool_calls` e mensagens `tool`.
 */
import type { AssistantConfig } from './config.js';
import {
  AssistantError,
  assistantAbortedError,
  assistantApiError,
  assistantNetworkError,
  assistantTimeoutError,
} from './errors.js';
import { t } from '@editmytex/shared';

/**
 * Parte de conteúdo no formato Chat Completions OpenAI-compatível: texto ou
 * imagem embutida como data URL (usada pelo modelo de visão na legenda).
 */
export type ChatContentPart =
  | { type: 'text'; text: string }
  | { type: 'image_url'; image_url: { url: string } };

/** Chamada de ferramenta no formato aceito pela API (nome e argumentos JSON em texto). */
export interface ChatToolCall {
  id: string;
  type: 'function';
  function: { name: string; arguments: string };
}

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string | ChatContentPart[] | null;
  /** Mensagens `assistant` que pediram ferramentas. */
  tool_calls?: ChatToolCall[];
  /** Mensagens `tool`: a chamada respondida. */
  tool_call_id?: string;
  /** Opcional no protocolo; a API aceita o nome da ferramenta na mensagem `tool`. */
  name?: string;
}

/** Definição de ferramenta enviada à API. */
export interface ChatTool {
  type: 'function';
  function: {
    name: string;
    description: string;
    /** JSON Schema dos argumentos. */
    parameters: Record<string, unknown>;
  };
}

export type ToolChoice = 'auto' | 'none';

export type FetchLike = (input: string | URL | Request, init?: RequestInit) => Promise<Response>;

export interface StreamCompletionParams {
  config: AssistantConfig;
  messages: ChatMessage[];
  temperature: number;
  maxTokens: number;
  /** Sobrepõe o modelo padrão (ex.: modelo de visão). */
  model?: string;
  /** Ferramentas disponíveis para o modelo (function calling). */
  tools?: ChatTool[];
  /** Padrão: `auto` quando há ferramentas. */
  toolChoice?: ToolChoice;
  /** Sinal do cliente HTTP; aborta a chamada ao modelo. */
  signal: AbortSignal;
  fetchImpl?: FetchLike;
}

/** Pedaço de uma chamada de ferramenta recebido no stream, por índice. */
export interface ToolCallDelta {
  index: number;
  id?: string;
  name?: string;
  /** Pedaço do JSON de argumentos (a API pode dividir em vários pedaços). */
  arguments?: string;
}

/** Um item do stream: texto do assistente e/ou pedaço de chamada de ferramenta. */
export interface ChatStreamChunk {
  content: string;
  toolCall: ToolCallDelta | null;
}

interface StreamChoiceDelta {
  content?: unknown;
  tool_calls?: unknown;
}

interface StreamChunk {
  choices?: Array<{ delta?: StreamChoiceDelta }>;
}

interface ParsedSseLine {
  done: boolean;
  content: string;
  toolCalls: ToolCallDelta[];
}

function asString(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined;
}

function parseToolCallDeltas(value: unknown): ToolCallDelta[] {
  if (!Array.isArray(value)) return [];

  const deltas: ToolCallDelta[] = [];
  value.forEach((raw, position) => {
    if (typeof raw !== 'object' || raw === null) return;
    const item = raw as Record<string, unknown>;
    const fn =
      typeof item.function === 'object' && item.function !== null
        ? (item.function as Record<string, unknown>)
        : {};

    const index =
      typeof item.index === 'number' && Number.isFinite(item.index) ? item.index : position;
    const id = asString(item.id);
    const name = asString(fn.name);
    const args = asString(fn.arguments);

    if (id === undefined && name === undefined && args === undefined) return;
    deltas.push({
      index,
      ...(id ? { id } : {}),
      ...(name ? { name } : {}),
      ...(args ? { arguments: args } : {}),
    });
  });
  return deltas;
}

function parseSseLine(line: string): ParsedSseLine | null {
  if (!line.startsWith('data:')) return null;

  const payload = line.slice('data:'.length).trim();
  if (payload === '') return null;
  if (payload === '[DONE]') return { done: true, content: '', toolCalls: [] };

  let chunk: StreamChunk;
  try {
    chunk = JSON.parse(payload) as StreamChunk;
  } catch {
    // Linhas de keep-alive e eventos desconhecidos não são fatais.
    return null;
  }

  const delta = chunk.choices?.[0]?.delta;
  const content = delta?.content;
  return {
    done: false,
    content: typeof content === 'string' ? content : '',
    toolCalls: parseToolCallDeltas(delta?.tool_calls),
  };
}

/** Estado acumulado de uma chamada de ferramenta. */
export interface ToolCallDraft {
  id: string;
  name: string;
  /** JSON de argumentos ainda em texto (pode estar inválido). */
  arguments: string;
}

/**
 * Junta os pedaços de `delta.tool_calls` por índice.
 *
 * A API envia o `id` e o nome na primeira parte de cada chamada e o JSON de
 * argumentos em pedaços nas seguintes; chamadas sem nome ao final são
 * descartadas.
 */
export class ToolCallAccumulator {
  private readonly drafts = new Map<number, { id: string; name: string; arguments: string }>();

  ingest(delta: ToolCallDelta): void {
    const current = this.drafts.get(delta.index) ?? { id: '', name: '', arguments: '' };
    if (delta.id) current.id = delta.id;
    if (delta.name) current.name += delta.name;
    if (delta.arguments) current.arguments += delta.arguments;
    this.drafts.set(delta.index, current);
  }

  /** Chamadas completas, na ordem em que o modelo as pediu. */
  finish(): ToolCallDraft[] {
    return [...this.drafts.entries()]
      .sort(([left], [right]) => left - right)
      .map(([index, draft]) => ({ index, ...draft }))
      .filter((draft) => draft.name !== '')
      .map((draft) => ({
        id: draft.id || `call_${draft.index}`,
        name: draft.name,
        arguments: draft.arguments,
      }));
  }

  get size(): number {
    return this.drafts.size;
  }
}

/**
 * Executa uma conclusão em streaming e devolve os pedaços à medida que chegam,
 * separando texto do assistente e chamadas de ferramenta. O corpo completo é
 * montado pelo chamador.
 */
export async function* streamChatCompletionEvents(
  params: StreamCompletionParams,
): AsyncGenerator<ChatStreamChunk, void, void> {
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

  const tools = params.tools && params.tools.length > 0 ? params.tools : undefined;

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
          ...(tools
            ? { tools, tool_choice: params.toolChoice ?? 'auto' }
            : {}),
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
        t('O Assistente devolveu uma resposta vazia. Tente novamente.'),
        { upstreamStatus: response.status },
      );
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';

    const collectLines = (
      lines: string[],
    ): { done: boolean; chunks: ChatStreamChunk[] } => {
      const chunks: ChatStreamChunk[] = [];
      for (const line of lines) {
        const parsed = parseSseLine(line);
        if (!parsed) continue;
        if (parsed.done) return { done: true, chunks };
        for (const toolCall of parsed.toolCalls) {
          chunks.push({ content: '', toolCall });
        }
        if (parsed.content !== '') chunks.push({ content: parsed.content, toolCall: null });
      }
      return { done: false, chunks };
    };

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

        const batch = collectLines(lines);
        for (const chunk of batch.chunks) yield chunk;
        if (batch.done) return;
      }

      buffer += decoder.decode();
      const rest = collectLines(buffer.split(/\r?\n/));
      for (const chunk of rest.chunks) yield chunk;
      if (rest.done) return;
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

/**
 * Executa uma conclusão em streaming e devolve apenas os pedaços de texto.
 * Usado pelo Assistente de escrita (sem ferramentas).
 */
export async function* streamChatCompletion(
  params: StreamCompletionParams,
): AsyncGenerator<string, void, void> {
  for await (const chunk of streamChatCompletionEvents(params)) {
    if (chunk.content !== '') yield chunk.content;
  }
}
