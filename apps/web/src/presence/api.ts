/** Chamadas HTTP de presença (estado em memória no servidor). */
import type { PresenceHeartbeat, PresenceState } from '@editmytex/shared';
import { request } from '../api/client';

const encode = encodeURIComponent;

export const presenceApi = {
  /** Envia o heartbeat e recebe o estado do projeto (outros, bloqueios, concessão). */
  heartbeat: (projectId: string, body: PresenceHeartbeat) =>
    request<PresenceState>(`/projects/${encode(projectId)}/presence`, {
      method: 'POST',
      json: body,
    }),

  /** Saída explícita ao desmontar a página do projeto. */
  leave: (projectId: string, sessionKey: string) =>
    request<void>(
      `/projects/${encode(projectId)}/presence?sessionKey=${encode(sessionKey)}`,
      { method: 'DELETE' },
    ),

  /**
   * Saída ao fechar/recarregar a aba. `sendBeacon` entrega o corpo como Blob
   * (`text/plain`); o servidor aceita esse formato na rota /presence/leave.
   */
  leaveBeacon: (projectId: string, sessionKey: string): void => {
    if (typeof navigator === 'undefined' || typeof navigator.sendBeacon !== 'function') return;
    const url = `/api/projects/${encode(projectId)}/presence/leave`;
    const body = JSON.stringify({ sessionKey });
    try {
      navigator.sendBeacon(url, new Blob([body], { type: 'text/plain' }));
    } catch {
      // Sem beacon, a presença expira sozinha em 30 s.
    }
  },
};
