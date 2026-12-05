/**
 * Cliente do chat do Assistente (tool-calling) via SSE.
 *
 * A rota é um POST, então não é possível usar `EventSource`: o corpo é lido com
 * `fetch` + `ReadableStream`, com `AbortController` para o botão "Parar". O
 * parser separa os quadros `data: {...}` do contrato `AssistantChatEvent` e
 * ignora qualquer coisa fora do contrato, para uma resposta inesperada nunca
 * derrubar o painel.
 */
import type {
  AssistantChatEvent,
  AssistantChatMessage,
  AssistantChatRequest,
  AssistantServerToolName,
  AssistantToolCall,
  AssistantToolName,
} from '@editmytex/shared';

import { limitChatMessages } from './limits.js';
import { isAssistantToolName } from './tools.js';
import { t } from '@editmytex/shared';

export type ChatStreamOutcome =
  | { status: 'done'; messages: AssistantChatMessage[] }
  | { status: 'clientTools'; calls: AssistantToolCall[]; messages: AssistantChatMessage[] }
  | { status: 'error'; message: string }
  | { status: 'aborted' };

export interface StreamChatOptions {
  signal?: AbortSignal;
  /** Recebe cada evento conforme chega (delta, cartões de ferramenta…). */
  onEvent?: (event: AssistantChatEvent) => void;
  /** Injetável nos testes. */
  fetchImpl?: typeof fetch;
}

const RATE_LIMIT_MESSAGE =
  t('Você atingiu o limite de solicitações do Assistente por hora. Tente novamente mais tarde.');

const NETWORK_MESSAGE =
  t('Não foi possível conectar ao Assistente. Verifique sua conexão e tente novamente.');

const INTERRUPTED_MESSAGE =
  t('A conexão com o Assistente foi interrompida antes do fim. Tente novamente.');

const INVALID_MESSAGE = t('O Assistente devolveu uma resposta inesperada. Tente novamente.');

function chatUrl(projectId: string): string {
  return `/api/projects/${encodeURIComponent(projectId)}/assistant/chat`;
}

function isAbortError(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'AbortError';
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseToolCall(value: unknown): AssistantToolCall | null {
  if (!isRecord(value)) return null;
  if (typeof value.id !== 'string' || value.id === '') return null;
  if (typeof value.name !== 'string' || !isAssistantToolName(value.name)) return null;
  const args = isRecord(value.args) ? value.args : {};
  return { id: value.id, name: value.name, args };
}

/** Converte o campo `messages` do fim do stream; `null` quando fora do contrato. */
export function parseChatMessages(value: unknown): AssistantChatMessage[] | null {
  if (!Array.isArray(value)) return null;
  const messages: AssistantChatMessage[] = [];

  for (const entry of value) {
    if (!isRecord(entry)) return null;
    const role = entry.role;

    if (role === 'user') {
      if (typeof entry.content !== 'string') return null;
      messages.push({ role: 'user', content: entry.content });
      continue;
    }

    if (role === 'assistant') {
      if (typeof entry.content !== 'string') return null;
      if (entry.toolCalls === undefined) {
        messages.push({ role: 'assistant', content: entry.content });
        continue;
      }
      if (!Array.isArray(entry.toolCalls)) return null;
      const toolCalls: AssistantToolCall[] = [];
      for (const call of entry.toolCalls) {
        const parsed = parseToolCall(call);
        if (!parsed) return null;
        toolCalls.push(parsed);
      }
      messages.push({ role: 'assistant', content: entry.content, toolCalls });
      continue;
    }

    if (role === 'tool') {
      if (
        typeof entry.toolCallId !== 'string' ||
        typeof entry.name !== 'string' ||
        !isAssistantToolName(entry.name) ||
        typeof entry.content !== 'string' ||
        typeof entry.summary !== 'string' ||
        typeof entry.ok !== 'boolean'
      ) {
        return null;
      }
      messages.push({
        role: 'tool',
        toolCallId: entry.toolCallId,
        name: entry.name as AssistantToolName,
        content: entry.content,
        summary: entry.summary,
        ok: entry.ok,
      });
      continue;
    }

    return null;
  }

  return messages;
}

/**
 * Interpreta o JSON de um evento do chat. Devolve `null` quando o quadro não
 * pertence ao contrato (comentário, `[DONE]`, campo desconhecido…).
 */
export function parseChatEventPayload(payload: unknown): AssistantChatEvent | null {
  if (!isRecord(payload)) return null;

  if (typeof payload.delta === 'string' && payload.delta !== '') {
    return { delta: payload.delta };
  }

  if (payload.toolStart !== undefined) {
    const call = parseToolCall(payload.toolStart);
    return call ? { toolStart: call } : null;
  }

  if (payload.toolResult !== undefined) {
    const result = payload.toolResult;
    if (!isRecord(result)) return null;
    if (typeof result.id !== 'string' || result.id === '') return null;
    if (typeof result.name !== 'string' || !isAssistantToolName(result.name)) return null;
    if (typeof result.ok !== 'boolean' || typeof result.summary !== 'string') return null;
    return {
      toolResult: {
        id: result.id,
        name: result.name as AssistantServerToolName,
        ok: result.ok,
        summary: result.summary,
      },
    };
  }

  if (payload.clientTools !== undefined) {
    const messages = parseChatMessages(payload.messages);
    if (!messages || !Array.isArray(payload.clientTools)) return null;
    const calls: AssistantToolCall[] = [];
    for (const call of payload.clientTools) {
      const parsed = parseToolCall(call);
      if (!parsed) return null;
      calls.push(parsed);
    }
    return { clientTools: calls, messages };
  }

  if (payload.done === true) {
    const messages = parseChatMessages(payload.messages);
    if (!messages) return null;
    return { done: true, messages };
  }

  if (typeof payload.error === 'string' && payload.error.trim() !== '') {
    return { error: payload.error.trim() };
  }

  return null;
}

/** Interpreta um quadro SSE completo (as linhas `data:` podem ser várias). */
export function parseChatFrame(frame: string): AssistantChatEvent[] {
  const dataLines: string[] = [];
  for (const line of frame.split('\n')) {
    if (line.startsWith('data:')) dataLines.push(line.slice(5).replace(/^ /, ''));
  }
  if (dataLines.length === 0) return [];

  const payload = dataLines.join('\n').trim();
  if (payload === '' || payload === '[DONE]') return [];

  let parsed: unknown;
  try {
    parsed = JSON.parse(payload);
  } catch {
    return [];
  }

  const event = parseChatEventPayload(parsed);
  return event ? [event] : [];
}

/** Mensagem amigável para uma resposta HTTP de erro da rota do chat. */
export async function readChatErrorMessage(response: Response): Promise<string> {
  try {
    const body = (await response.json()) as { message?: unknown };
    if (typeof body.message === 'string' && body.message.trim()) return body.message.trim();
  } catch {
    // Sem JSON: usa a mensagem padrão pelo status.
  }
  if (response.status === 429) return RATE_LIMIT_MESSAGE;
  if (response.status === 503) {
    return t('O Assistente de escrita não está configurado. Avise o administrador.');
  }
  if (response.status === 403) {
    return t('Seu acesso a este projeto não permite usar o Assistente.');
  }
  if (response.status === 401) return t('Sua sessão expirou. Entre novamente.');
  return t('Não foi possível concluir a solicitação do Assistente. Tente novamente.');
}

/** Envia a conversa e acompanha o stream até o fim. */
export async function streamAssistantChat(
  projectId: string,
  request: AssistantChatRequest,
  options: StreamChatOptions = {},
): Promise<ChatStreamOutcome> {
  const fetchImpl = options.fetchImpl ?? fetch;
  let response: Response;

  try {
    response = await fetchImpl(chatUrl(projectId), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream' },
      body: JSON.stringify({
        ...request,
        messages: limitChatMessages(request.messages),
      } satisfies AssistantChatRequest),
      credentials: 'include',
      signal: options.signal,
    });
  } catch (error) {
    if (isAbortError(error) || options.signal?.aborted) return { status: 'aborted' };
    return { status: 'error', message: NETWORK_MESSAGE };
  }

  if (!response.ok) {
    return { status: 'error', message: await readChatErrorMessage(response) };
  }
  if (!response.body) {
    return { status: 'error', message: INTERRUPTED_MESSAGE };
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  const terminals: ChatStreamOutcome[] = [];

  const cancelReading = (): void => {
    void reader.cancel().catch(() => undefined);
  };
  options.signal?.addEventListener('abort', cancelReading);

  const applyEvents = (events: AssistantChatEvent[]): boolean => {
    for (const event of events) {
      options.onEvent?.(event);
      if ('error' in event) {
        terminals.push({ status: 'error', message: event.error });
        return true;
      }
      if ('done' in event) {
        terminals.push({ status: 'done', messages: event.messages });
        return true;
      }
      if ('clientTools' in event) {
        terminals.push({
          status: 'clientTools',
          calls: event.clientTools,
          messages: event.messages,
        });
        return true;
      }
    }
    return false;
  };

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true }).replace(/\r\n/g, '\n');

      let separator = buffer.indexOf('\n\n');
      while (separator >= 0) {
        const frame = buffer.slice(0, separator);
        buffer = buffer.slice(separator + 2);
        const finished = applyEvents(parseChatFrame(frame));
        if (finished) break;
        separator = buffer.indexOf('\n\n');
      }
      if (terminals.length > 0) break;
    }

    if (terminals.length === 0 && buffer.trim() !== '') {
      applyEvents(parseChatFrame(buffer));
    }
  } catch (error) {
    if (isAbortError(error) || options.signal?.aborted) return { status: 'aborted' };
    return { status: 'error', message: NETWORK_MESSAGE };
  } finally {
    options.signal?.removeEventListener('abort', cancelReading);
    // Encerra a leitura mesmo quando o último evento chegou antes do fim do corpo.
    void reader.cancel().catch(() => undefined);
  }

  const terminal = terminals[0];
  if (terminal) return terminal;
  if (options.signal?.aborted) return { status: 'aborted' };
  return { status: 'error', message: INTERRUPTED_MESSAGE };
}
