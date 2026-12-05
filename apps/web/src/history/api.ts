/**
 * Cliente HTTP do histórico do projeto.
 *
 * As rotas de histórico vivem em `/api/projects/:id/commits` e são usadas apenas
 * por este módulo, por isso ficam aqui em vez do cliente geral.
 */
import type {
  Chapter,
  CommitTrigger,
  Project,
  ProjectCommit,
  ProjectSnapshot,
  SnapshotChapter,
} from '@editmytex/shared';
import { ApiError } from '../api/client';
import { t } from '@editmytex/shared';

const API_BASE = '/api';
const encode = encodeURIComponent;

interface ApiErrorBody {
  error?: string;
  message?: string;
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH';
  json?: unknown;
  keepalive?: boolean;
  signal?: AbortSignal;
}

async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  let body: BodyInit | undefined;

  if (options.json !== undefined) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(options.json);
  }

  let response: Response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      method: options.method ?? 'GET',
      headers,
      body,
      credentials: 'include',
      signal: options.signal,
      keepalive: options.keepalive,
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error;
    throw new ApiError(
      0,
      'network_error',
      t('Não foi possível conectar ao servidor. Verifique sua conexão e tente novamente.'),
    );
  }

  if (!response.ok) {
    let bodyError: ApiErrorBody = {};
    try {
      bodyError = (await response.json()) as ApiErrorBody;
    } catch {
      // Resposta sem JSON: mantém a mensagem padrão.
    }
    const message =
      bodyError.message?.trim() ||
      (response.status === 401
        ? t('Sua sessão expirou. Entre novamente.')
        : t('Não foi possível acessar o histórico do projeto. Tente novamente.'));
    throw new ApiError(response.status, bodyError.error ?? 'history_error', message);
  }

  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

export interface CommitListQuery {
  /** Só os pontos anteriores a esta data (ISO 8601), usado na rolagem infinita. */
  before?: string;
  limit?: number;
}

export interface CreateCommitBody {
  trigger: CommitTrigger;
  label?: string;
}

export const commitsApi = {
  create: (
    projectId: string,
    body: CreateCommitBody,
    options: { keepalive?: boolean } = {},
  ) =>
    request<{ commit: ProjectCommit | null }>(`/projects/${encode(projectId)}/commits`, {
      method: 'POST',
      json: body,
      keepalive: options.keepalive,
    }),

  list: (projectId: string, query: CommitListQuery = {}) => {
    const params = new URLSearchParams();
    params.set('limit', String(query.limit ?? 50));
    if (query.before) params.set('before', query.before);
    return request<{ commits: ProjectCommit[] }>(
      `/projects/${encode(projectId)}/commits?${params.toString()}`,
    );
  },

  snapshot: (projectId: string, commitId: string) =>
    request<{ snapshot: ProjectSnapshot }>(
      `/projects/${encode(projectId)}/commits/${encode(commitId)}`,
    ),

  chapter: (projectId: string, commitId: string, chapterId: string) =>
    request<{ chapter: SnapshotChapter }>(
      `/projects/${encode(projectId)}/commits/${encode(commitId)}/chapters/${encode(chapterId)}`,
    ),

  rename: (projectId: string, commitId: string, label: string | null) =>
    request<{ commit: ProjectCommit }>(
      `/projects/${encode(projectId)}/commits/${encode(commitId)}`,
      { method: 'PATCH', json: { label } },
    ),

  restore: (projectId: string, commitId: string, chapterIds?: string[]) =>
    request<{ commit: ProjectCommit }>(
      `/projects/${encode(projectId)}/commits/${encode(commitId)}/restore`,
      { method: 'POST', json: chapterIds ? { chapterIds } : {} },
    ),

  fork: (projectId: string, commitId: string, title: string) =>
    request<{ project: Project }>(
      `/projects/${encode(projectId)}/commits/${encode(commitId)}/fork`,
      { method: 'POST', json: { title } },
    ),
};

/** Busca o capítulo atual pelo mesmo formato, devolvendo `null` quando ele não existe mais. */
export async function fetchCurrentChapter(
  projectId: string,
  chapterId: string,
): Promise<Chapter | null> {
  try {
    return (await request<{ chapter: Chapter }>(
      `/projects/${encode(projectId)}/chapters/${encode(chapterId)}`,
    )).chapter;
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return null;
    throw error;
  }
}

/** Chaves de consulta do histórico, agrupadas para invalidação em bloco. */
export const historyKeys = {
  all: (projectId: string) => ['history', projectId] as const,
  commits: (projectId: string) => ['history', projectId, 'commits'] as const,
  snapshot: (projectId: string, commitId: string) =>
    ['history', projectId, 'snapshot', commitId] as const,
  snapshotChapter: (projectId: string, commitId: string, chapterId: string) =>
    ['history', projectId, 'snapshot', commitId, 'chapter', chapterId] as const,
  currentChapter: (projectId: string, chapterId: string) =>
    ['history', projectId, 'current-chapter', chapterId] as const,
};
