/**
 * Cliente das configurações do sistema (somente administrador).
 *
 * A chave da API nunca é devolvida pelo servidor: a resposta traz apenas
 * `hasApiKey` e `apiKeyHint` (ex.: "sk-…a1b2").
 */
import type { AdminSettings, UpdateAdminSettingsRequest } from '@editmytex/shared';
import { t } from '@editmytex/shared';

const API_BASE = '/api';

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (options.body !== undefined) headers['Content-Type'] = 'application/json';

  let response: Response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      credentials: 'include',
      headers,
      ...options,
    });
  } catch {
    throw new Error(t('Não foi possível conectar ao servidor. Verifique sua conexão e tente novamente.'));
  }

  if (!response.ok) {
    let message = '';
    try {
      const body = (await response.json()) as { message?: unknown };
      if (typeof body.message === 'string') message = body.message.trim();
    } catch {
      // Resposta sem JSON.
    }
    if (!message) {
      message =
        response.status === 401
          ? t('Sua sessão expirou. Entre novamente.')
          : response.status === 403
            ? t('Apenas administradores podem alterar estas configurações.')
            : t('Não foi possível concluir a operação. Tente novamente.');
    }
    throw new Error(message);
  }

  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

export interface ConnectionTestResult {
  ok: boolean;
  message: string;
}

export async function fetchAdminSettings(): Promise<AdminSettings> {
  const result = await request<{ settings: AdminSettings }>('/admin/settings');
  return result.settings;
}

export async function saveAdminSettings(body: UpdateAdminSettingsRequest): Promise<AdminSettings> {
  const result = await request<{ settings: AdminSettings }>('/admin/settings', {
    method: 'PUT',
    body: JSON.stringify(body),
  });
  return result.settings;
}

export async function testAssistantConnection(apiKey?: string): Promise<ConnectionTestResult> {
  return request<ConnectionTestResult>('/admin/settings/assistant/test', {
    method: 'POST',
    body: JSON.stringify(apiKey ? { apiKey } : {}),
  });
}
