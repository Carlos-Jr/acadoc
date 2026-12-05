/**
 * Disponibilidade do Assistente no navegador.
 *
 * O estado fica em uma store externa (e não em uma consulta React Query) para
 * que o botão do editor e o diálogo de equação funcionem em qualquer árvore de
 * componentes. A página de administração chama `refreshAssistantStatus()` ao
 * salvar, assim os botões aparecem/somem sem recarregar a página.
 */
import { useEffect, useSyncExternalStore } from 'react';
import type { DocumentLanguage, ProjectRole } from '@editmytex/shared';

/** Chave usada pela página de administração para invalidar consultas do Assistente. */
export const assistantStatusKey = ['assistant', 'status'] as const;

export interface AssistantStatusSnapshot {
  /** null enquanto a primeira consulta não termina. */
  enabled: boolean | null;
  loading: boolean;
}

let snapshot: AssistantStatusSnapshot = { enabled: null, loading: false };
const listeners = new Set<() => void>();
let inflight: Promise<boolean> | null = null;

function emit(): void {
  for (const listener of [...listeners]) listener();
}

async function loadAssistantStatus(fetchImpl: typeof fetch = fetch): Promise<boolean> {
  try {
    const response = await fetchImpl('/api/assistant/status', {
      credentials: 'include',
      headers: { Accept: 'application/json' },
    });
    if (!response.ok) return false;
    const body = (await response.json()) as { enabled?: unknown };
    return body?.enabled === true;
  } catch {
    return false;
  }
}

/** Consulta o servidor novamente e atualiza todos os consumidores. */
export function refreshAssistantStatus(): Promise<boolean> {
  if (inflight) return inflight;
  snapshot = { enabled: snapshot.enabled, loading: true };
  emit();
  inflight = loadAssistantStatus()
    .then((enabled) => {
      snapshot = { enabled, loading: false };
      inflight = null;
      emit();
      return enabled;
    })
    .catch(() => {
      snapshot = { enabled: false, loading: false };
      inflight = null;
      emit();
      return false;
    });
  return inflight;
}

export function getAssistantStatus(): AssistantStatusSnapshot {
  return snapshot;
}

/** Zera o estado (usado pelos testes). */
export function resetAssistantStatus(): void {
  snapshot = { enabled: null, loading: false };
  inflight = null;
  emit();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export interface AssistantAvailability {
  enabled: boolean;
  loading: boolean;
}

export function useAssistantStatus(): AssistantAvailability {
  const current = useSyncExternalStore(subscribe, getAssistantStatus, getAssistantStatus);

  useEffect(() => {
    if (current.enabled === null && !inflight) void refreshAssistantStatus();
  }, [current.enabled]);

  return { enabled: current.enabled === true, loading: current.loading };
}

const roleCache = new Map<string, ProjectAccess>();

export interface ProjectAccess {
  role: ProjectRole | null;
  language: DocumentLanguage | null;
}

/** Papel e idioma do projeto; o botão só aparece depois de conhecer o papel. */
export function useProjectAccess(projectId: string | undefined): ProjectAccess {
  const value = useSyncExternalStore(
    subscribeRole,
    () => (projectId ? roleCache.get(projectId) ?? EMPTY_ACCESS : EMPTY_ACCESS),
    () => EMPTY_ACCESS,
  );

  useEffect(() => {
    if (!projectId || roleCache.has(projectId)) return;
    let cancelled = false;
    void fetch(`/api/projects/${encodeURIComponent(projectId)}`, {
      credentials: 'include',
      headers: { Accept: 'application/json' },
    })
      .then((response) => (response.ok ? response.json() : null))
      .then((body: unknown) => {
        if (cancelled) return;
        const project = (body as { project?: { role?: ProjectRole; settings?: { language?: DocumentLanguage } } } | null)
          ?.project;
        roleCache.set(projectId, {
          role: project?.role ?? null,
          language: project?.settings?.language ?? null,
        });
        emitRole();
      })
      .catch(() => {
        // Sem o papel, o botão continua oculto por segurança.
      });
    return () => {
      cancelled = true;
    };
  }, [projectId]);

  return value;
}

const EMPTY_ACCESS: ProjectAccess = { role: null, language: null };

/** Papel do usuário no projeto; `null` enquanto não se sabe. */
export function useProjectRole(projectId: string | undefined): ProjectRole | null {
  return useProjectAccess(projectId).role;
}

const roleListeners = new Set<() => void>();

function subscribeRole(listener: () => void): () => void {
  roleListeners.add(listener);
  return () => {
    roleListeners.delete(listener);
  };
}

function emitRole(): void {
  for (const listener of [...roleListeners]) listener();
}

/** Limpa o cache de papéis (usado pelos testes). */
export function resetProjectRoles(): void {
  roleCache.clear();
  emitRole();
}
