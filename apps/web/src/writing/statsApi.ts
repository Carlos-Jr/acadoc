import type { WritingStats } from '@editmytex/shared';
import { t } from '@editmytex/shared';

/**
 * Cliente das rotas de estatísticas (`GET /stats` e `PUT /stats/goal`).
 * Mantido no módulo de escrita para não acoplar o painel aos hooks de projeto.
 */

const API_BASE = '/api';

interface StatsResponse {
  stats: WritingStats;
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      credentials: 'include',
      headers: {
        Accept: 'application/json',
        ...(init.body ? { 'Content-Type': 'application/json' } : {}),
      },
      ...init,
    });
  } catch {
    throw new Error(
      t('Não foi possível conectar ao servidor. Verifique sua conexão e tente novamente.'),
    );
  }

  if (!response.ok) {
    let message = t('Não foi possível carregar as estatísticas. Tente novamente.');
    try {
      const body = (await response.json()) as { message?: string };
      if (body.message?.trim()) message = body.message;
    } catch {
      // Resposta sem JSON: mantém a mensagem padrão.
    }
    throw new Error(message);
  }

  return (await response.json()) as T;
}

const encode = encodeURIComponent;

export const statsApi = {
  get: (projectId: string) =>
    request<StatsResponse>(`/projects/${encode(projectId)}/stats`).then(
      (result) => result.stats,
    ),
  setGoal: (projectId: string, dailyGoal: number | null) =>
    request<StatsResponse>(`/projects/${encode(projectId)}/stats/goal`, {
      method: 'PUT',
      body: JSON.stringify({ dailyGoal }),
    }).then((result) => result.stats),
};
