/**
 * Cliente do Assistente de escrita via SSE.
 *
 * A rota é um POST, então não é possível usar `EventSource`: o corpo é lido
 * com `fetch` + `ReadableStream`, com `AbortController` para o botão "Parar".
 * Mensagens de erro do servidor são repassadas como vieram (já em português).
 */
import type { AssistantRequest, AssistantSuggestion } from '@editmytex/shared';
import { t } from '@editmytex/shared';

export type AssistantStreamOutcome =
  | { status: 'done'; suggestion: AssistantSuggestion }
  | { status: 'error'; message: string }
  | { status: 'aborted' };

export interface StreamAssistantOptions {
  signal?: AbortSignal;
  /** Recebe o texto do campo principal conforme chega. */
  onDelta?: (delta: string) => void;
  /** Injetável nos testes. */
  fetchImpl?: typeof fetch;
}

const RATE_LIMIT_MESSAGE =
  t('Você atingiu o limite de solicitações do Assistente por hora. Tente novamente mais tarde.');

const NETWORK_MESSAGE =
  t('Não foi possível conectar ao Assistente. Verifique sua conexão e tente novamente.');

const INTERRUPTED_MESSAGE =
  t('A conexão com o Assistente foi interrompida antes do fim. Tente novamente.');

function assistantUrl(projectId: string): string {
  return `/api/projects/${encodeURIComponent(projectId)}/assistant`;
}

function isAbortError(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'AbortError';
}

async function readErrorMessage(response: Response): Promise<string> {
  try {
    const body = (await response.json()) as { message?: unknown; error?: unknown };
    if (typeof body.message === 'string' && body.message.trim()) return body.message.trim();
    if (response.status === 429) return RATE_LIMIT_MESSAGE;
    if (typeof body.error === 'string' && body.error.trim()) return body.error.trim();
  } catch {
    // Resposta sem JSON: usa a mensagem padrão pelo status.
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

interface EventPayload {
  delta?: unknown;
  done?: unknown;
  suggestion?: unknown;
  error?: unknown;
}

function parseSuggestion(value: unknown): AssistantSuggestion | null {
  if (!value || typeof value !== 'object') return null;
  const suggestion = value as Record<string, unknown>;
  const explanation =
    typeof suggestion.explanation === 'string' ? suggestion.explanation : null;
  if (suggestion.kind === 'text' && typeof suggestion.text === 'string') {
    return { kind: 'text', text: suggestion.text, explanation };
  }
  if (suggestion.kind === 'caption' && typeof suggestion.caption === 'string') {
    return { kind: 'caption', caption: suggestion.caption, explanation };
  }
  if (suggestion.kind === 'latex' && typeof suggestion.latex === 'string') {
    return { kind: 'latex', latex: suggestion.latex, explanation };
  }
  return null;
}

/** Processa um quadro SSE (`data: {...}`) e devolve o que ele informa. */
function handleFrame(
  frame: string,
  onDelta: ((delta: string) => void) | undefined,
): { suggestion?: AssistantSuggestion; error?: string } | null {
  const dataLines: string[] = [];
  for (const line of frame.split('\n')) {
    if (line.startsWith('data:')) {
      dataLines.push(line.slice(5).replace(/^ /, ''));
    }
  }
  if (dataLines.length === 0) return null;
  const payload = dataLines.join('\n').trim();
  if (!payload || payload === '[DONE]') return null;

  let parsed: EventPayload;
  try {
    parsed = JSON.parse(payload) as EventPayload;
  } catch {
    return null;
  }

  if (typeof parsed.delta === 'string') {
    if (parsed.delta) onDelta?.(parsed.delta);
    return null;
  }
  if (parsed.done === true) {
    const suggestion = parseSuggestion(parsed.suggestion);
    if (!suggestion) return { error: INTERRUPTED_MESSAGE };
    return { suggestion };
  }
  if (typeof parsed.error === 'string' && parsed.error.trim()) {
    return { error: parsed.error.trim() };
  }
  return null;
}

export async function streamAssistant(
  projectId: string,
  request: AssistantRequest,
  options: StreamAssistantOptions = {},
): Promise<AssistantStreamOutcome> {
  const fetchImpl = options.fetchImpl ?? fetch;
  let response: Response;

  try {
    response = await fetchImpl(assistantUrl(projectId), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream' },
      body: JSON.stringify(request),
      credentials: 'include',
      signal: options.signal,
    });
  } catch (error) {
    if (isAbortError(error) || options.signal?.aborted) return { status: 'aborted' };
    return { status: 'error', message: NETWORK_MESSAGE };
  }

  if (!response.ok) {
    return { status: 'error', message: await readErrorMessage(response) };
  }
  if (!response.body) {
    return { status: 'error', message: INTERRUPTED_MESSAGE };
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let suggestion: AssistantSuggestion | null = null;
  let failure: string | null = null;

  const cancelReading = (): void => {
    void reader.cancel().catch(() => undefined);
  };
  options.signal?.addEventListener('abort', cancelReading);

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true }).replace(/\r\n/g, '\n');

      let separator = buffer.indexOf('\n\n');
      while (separator >= 0) {
        const frame = buffer.slice(0, separator);
        buffer = buffer.slice(separator + 2);
        const result = handleFrame(frame, options.onDelta);
        if (result?.suggestion) suggestion = result.suggestion;
        if (result?.error) failure = result.error;
        if (suggestion || failure) break;
        separator = buffer.indexOf('\n\n');
      }
      if (suggestion || failure) break;
    }

    if (!suggestion && !failure && buffer.trim()) {
      const result = handleFrame(buffer, options.onDelta);
      if (result?.suggestion) suggestion = result.suggestion;
      if (result?.error) failure = result.error;
    }
  } catch (error) {
    if (isAbortError(error) || options.signal?.aborted) return { status: 'aborted' };
    return { status: 'error', message: NETWORK_MESSAGE };
  } finally {
    options.signal?.removeEventListener('abort', cancelReading);
    // Encerra a leitura mesmo quando o `done` chegou antes do fim do corpo.
    void reader.cancel().catch(() => undefined);
  }

  if (suggestion) return { status: 'done', suggestion };
  if (failure) return { status: 'error', message: failure };
  if (options.signal?.aborted) return { status: 'aborted' };
  return { status: 'error', message: INTERRUPTED_MESSAGE };
}
