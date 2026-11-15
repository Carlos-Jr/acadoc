/**
 * Teste de conexão da chave da API do Assistente.
 *
 * Faz a chamada mínima (`chat/completions` com `max_tokens: 1`) e traduz o
 * status em uma mensagem curta para a tela do administrador.
 */
import type { FetchLike } from './client.js';

export const CONNECTION_TEST_TIMEOUT_MS = 10_000;

export const CONNECTION_MESSAGES = {
  ok: 'Chave válida',
  invalid: 'Chave inválida',
  noBalance: 'Sem saldo na conta DeepSeek',
  unreachable: 'Não foi possível conectar',
  missing: 'Nenhuma chave da API foi configurada.',
} as const;

export interface ConnectionTestResult {
  ok: boolean;
  message: string;
}

export interface ConnectionTestParams {
  apiKey: string | null;
  baseUrl: string;
  model: string;
  fetchImpl?: FetchLike;
  timeoutMs?: number;
}

/** Executa o teste de conexão sem lançar: qualquer falha vira `ok: false`. */
export async function testAssistantConnection(
  params: ConnectionTestParams,
): Promise<ConnectionTestResult> {
  if (!params.apiKey) {
    return { ok: false, message: CONNECTION_MESSAGES.missing };
  }

  const fetchImpl = params.fetchImpl ?? globalThis.fetch;
  const controller = new AbortController();
  const timer = setTimeout(
    () => controller.abort(),
    params.timeoutMs ?? CONNECTION_TEST_TIMEOUT_MS,
  );

  try {
    const response = await fetchImpl(
      `${params.baseUrl.replace(/\/+$/, '')}/chat/completions`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${params.apiKey}`,
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          model: params.model,
          messages: [{ role: 'user', content: 'Teste de conexão.' }],
          max_tokens: 1,
          stream: false,
        }),
        signal: controller.signal,
      },
    );

    try {
      await response.body?.cancel();
    } catch {
      // O corpo do teste não é usado.
    }

    if (response.status === 401 || response.status === 403) {
      return { ok: false, message: CONNECTION_MESSAGES.invalid };
    }
    if (response.status === 402) {
      return { ok: false, message: CONNECTION_MESSAGES.noBalance };
    }
    if (response.status === 429) {
      // O limite de solicitações só é aplicado depois de aceitar a chave.
      return { ok: true, message: CONNECTION_MESSAGES.ok };
    }
    if (!response.ok) {
      return { ok: false, message: CONNECTION_MESSAGES.unreachable };
    }
    return { ok: true, message: CONNECTION_MESSAGES.ok };
  } catch {
    return { ok: false, message: CONNECTION_MESSAGES.unreachable };
  } finally {
    clearTimeout(timer);
  }
}
