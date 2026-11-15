/**
 * Configuração do Assistente de escrita.
 *
 * Os valores desta função são os padrões vindos do ambiente; o administrador
 * pode sobrepô-los em `app_settings` (ver `settings.ts`). A chave da API
 * DeepSeek nunca vai ao navegador.
 */

export const DEFAULT_DEEPSEEK_BASE_URL = 'https://api.deepseek.com';
export const DEFAULT_DEEPSEEK_MODEL = 'deepseek-flash';
export const DEFAULT_DEEPSEEK_VISION_MODEL = 'deepseek-flash';
export const DEFAULT_ASSISTANT_RATE_PER_HOUR = 60;

/** Tempo máximo de uma chamada à API do Assistente (ms). */
export const ASSISTANT_TIMEOUT_MS = 60_000;

export interface AssistantConfig {
  /** Interruptor geral; o Assistente só funciona com chave e ativado. */
  enabled: boolean;
  apiKey: string | null;
  /** URL base sem barra final; o endpoint é `${baseUrl}/chat/completions`. */
  baseUrl: string;
  model: string;
  /** Modelo de visão, usado na legenda de figura com imagem. */
  visionModel: string;
  /** Solicitações permitidas por usuário em uma janela de uma hora. */
  ratePerHour: number;
  timeoutMs: number;
}

function positiveInteger(value: string | undefined, fallback: number): number {
  if (value === undefined || value.trim() === '') return fallback;
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

/** Configuração efetiva do Assistente; `env` é injetável nos testes. */
export function getAssistantConfig(env: NodeJS.ProcessEnv = process.env): AssistantConfig {
  const apiKey = env.DEEPSEEK_API_KEY?.trim() || null;
  const baseUrl = (env.DEEPSEEK_BASE_URL?.trim() || DEFAULT_DEEPSEEK_BASE_URL).replace(/\/+$/, '');
  const model = env.DEEPSEEK_MODEL?.trim() || DEFAULT_DEEPSEEK_MODEL;
  const visionModel = env.DEEPSEEK_VISION_MODEL?.trim() || DEFAULT_DEEPSEEK_VISION_MODEL;

  return {
    enabled: true,
    apiKey,
    baseUrl,
    model,
    visionModel,
    ratePerHour: positiveInteger(env.ASSISTANT_RATE_PER_HOUR, DEFAULT_ASSISTANT_RATE_PER_HOUR),
    timeoutMs: ASSISTANT_TIMEOUT_MS,
  };
}

/** O Assistente responde apenas quando está ativado e há uma chave configurada. */
export function assistantAvailable(config: AssistantConfig): boolean {
  return config.enabled && config.apiKey !== null;
}
