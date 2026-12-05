/**
 * Cliente HTTP tipado do editMytex.
 *
 * Todas as chamadas usam o cookie de sessão (`credentials: 'include'`) e o
 * prefixo `/api`. Erros da API chegam como `ApiError` e são convertidos em uma
 * `ApiError` local com status, código e mensagem amigável.
 */
import { reportServerVersion } from '../app/appVersion';
import type {
  BibEntry,
  BibEntryInput,
  BibImportResult,
  ChangePasswordRequest,
  Chapter,
  ChapterContent,
  ChapterKind,
  ChapterSummary,
  CompileJob,
  CompileMode,
  CreateProjectRequest,
  CreateUserRequest,
  DocumentSettings,
  ImageAsset,
  LoginRequest,
  Project,
  ProjectSummary,
  UpdateChapterRequest,
  UpdateUserRequest,
  User,
} from '@editmytex/shared';
import { presenceSessionKey } from '../presence/session';
import { t } from '@editmytex/shared';

const API_BASE = '/api';

/**
 * Evento disparado quando a API responde 401 fora da tela de login.
 * A camada de autenticação escuta, limpa o estado e leva ao login guardando a
 * rota de retorno. O próprio login fica de fora para não criar um laço.
 */
export const UNAUTHORIZED_EVENT = 'editmytex:unauthorized';

function notifyUnauthorized(path: string): void {
  if (typeof window === 'undefined') return;
  if (path === '/auth/login') return;
  window.dispatchEvent(new CustomEvent(UNAUTHORIZED_EVENT, { detail: { path } }));
}

/** Corpo de erro devolvido pela API. */
interface ApiErrorBody {
  error?: string;
  message?: string;
}

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

export interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  json?: unknown;
  form?: FormData;
  signal?: AbortSignal;
  keepalive?: boolean;
  /** Cabeçalhos adicionais (ex.: identifica a sessão de presença). */
  headers?: Record<string, string>;
}

/** Requisição JSON tipada (reaproveitada pelos módulos de API novos). */
export async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const headers: Record<string, string> = { Accept: 'application/json', ...options.headers };
  let body: BodyInit | undefined;

  if (options.form) {
    body = options.form;
  } else if (options.json !== undefined) {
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

  // Mocks de teste nem sempre trazem cabeçalhos.
  reportServerVersion(response.headers?.get?.('x-app-version'));

  if (!response.ok) {
    if (response.status === 401) notifyUnauthorized(path);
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
        : t('Não foi possível concluir a operação. Tente novamente.'));
    throw new ApiError(response.status, bodyError.error ?? 'error', message);
  }

  if (response.status === 204) return undefined as T;

  const contentType = response.headers.get('content-type') ?? '';
  if (!contentType.includes('application/json')) {
    return (await response.text()) as T;
  }
  return (await response.json()) as T;
}

/** Mensagem pronta para exibir ao usuário. */
export function errorMessage(error: unknown, fallback = t('Não foi possível concluir a operação. Tente novamente.')): string {
  if (error instanceof ApiError) return error.message;
  if (error instanceof Error && error.message) {
    if (error.message === 'Failed to fetch') {
      return t('Não foi possível conectar ao servidor. Verifique sua conexão e tente novamente.');
    }
    return error.message;
  }
  return fallback;
}

const encode = encodeURIComponent;

// --- Autenticação ---------------------------------------------------------

export const authApi = {
  login: (body: LoginRequest) =>
    request<{ user: User }>('/auth/login', { method: 'POST', json: body }),
  logout: () => request<void>('/auth/logout', { method: 'POST' }),
  me: () => request<{ user: User }>('/auth/me'),
  changePassword: (body: ChangePasswordRequest) =>
    request<void>('/auth/password', { method: 'POST', json: body }),
};

// --- Usuários -------------------------------------------------------------

export const usersApi = {
  list: () => request<{ users: User[] }>('/users'),
  create: (body: CreateUserRequest) =>
    request<{ user: User }>('/users', { method: 'POST', json: body }),
  update: (id: string, body: UpdateUserRequest) =>
    request<{ user: User }>(`/users/${encode(id)}`, { method: 'PATCH', json: body }),
  remove: (id: string) => request<void>(`/users/${encode(id)}`, { method: 'DELETE' }),
};

// --- Projetos -------------------------------------------------------------

export const projectsApi = {
  list: () => request<{ projects: ProjectSummary[] }>('/projects'),
  create: (body: CreateProjectRequest) =>
    request<{ project: Project }>('/projects', { method: 'POST', json: body }),
  get: (id: string) => request<{ project: Project }>(`/projects/${encode(id)}`),
  update: (id: string, body: { title: string }) =>
    request<{ project: Project }>(`/projects/${encode(id)}`, { method: 'PATCH', json: body }),
  remove: (id: string) => request<void>(`/projects/${encode(id)}`, { method: 'DELETE' }),
  updateSettings: (id: string, body: DocumentSettings) =>
    request<{ project: Project }>(`/projects/${encode(id)}/settings`, {
      method: 'PUT',
      json: body,
    }),
  duplicate: (id: string) =>
    request<{ project: Project }>(`/projects/${encode(id)}/duplicate`, { method: 'POST' }),
};

/**
 * Endereço de exportação do projeto.
 * `docx`: documento do Word gerado pelo Pandoc; `zip`: capítulos em Markdown,
 * referências, imagens e metadados; `md`: um único Markdown com as citações já
 * formatadas e as referências no fim.
 */
export function exportUrl(projectId: string, format: 'docx' | 'zip' | 'md'): string {
  return `${API_BASE}/projects/${encode(projectId)}/export?format=${format}`;
}

/** Endereço do arquivo BibTeX com todas as referências do projeto. */
export function bibExportUrl(projectId: string): string {
  return `${API_BASE}/projects/${encode(projectId)}/bib/export`;
}

// --- Capítulos ------------------------------------------------------------

/**
 * Corpo de atualização do capítulo com controle otimista: `baseContentHash` é o
 * hash do texto em que o editor se baseou; o servidor recusa (409) apenas se o
 * texto guardado for outro.
 */
export type UpdateChapterBody = UpdateChapterRequest;

export const chaptersApi = {
  list: (projectId: string) =>
    request<{ chapters: ChapterSummary[] }>(`/projects/${encode(projectId)}/chapters`),
  create: (projectId: string, body: { title: string; kind?: ChapterKind }) =>
    request<{ chapter: Chapter }>(`/projects/${encode(projectId)}/chapters`, {
      method: 'POST',
      json: body,
    }),
  get: (projectId: string, chapterId: string) =>
    request<{ chapter: Chapter }>(
      `/projects/${encode(projectId)}/chapters/${encode(chapterId)}`,
    ),
  update: (projectId: string, chapterId: string, body: UpdateChapterBody) =>
    request<{ chapter: Chapter }>(
      `/projects/${encode(projectId)}/chapters/${encode(chapterId)}`,
      {
        method: 'PATCH',
        json: body,
        // Identifica a aba que pediu o bloqueio; outra sessão recebe 423.
        headers: { 'X-Presence-Session': presenceSessionKey() },
      },
    ),
  remove: (projectId: string, chapterId: string) =>
    request<void>(`/projects/${encode(projectId)}/chapters/${encode(chapterId)}`, {
      method: 'DELETE',
    }),
  reorder: (projectId: string, ids: string[]) =>
    request<{ chapters: ChapterSummary[] }>(
      `/projects/${encode(projectId)}/chapters/order`,
      { method: 'PUT', json: { ids } },
    ),
  /** Salvamento de emergência ao fechar a aba (não espera resposta). */
  saveKeepalive: (
    projectId: string,
    chapterId: string,
    content: ChapterContent,
    baseContentHash?: string,
  ) => {
    void fetch(`${API_BASE}/projects/${encode(projectId)}/chapters/${encode(chapterId)}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        'X-Presence-Session': presenceSessionKey(),
      },
      body: JSON.stringify({
        content,
        ...(baseContentHash ? { baseContentHash } : {}),
      }),
      credentials: 'include',
      keepalive: true,
    }).catch(() => undefined);
  },
};

// --- Imagens --------------------------------------------------------------

export const imagesApi = {
  list: (projectId: string) =>
    request<{ images: ImageAsset[] }>(`/projects/${encode(projectId)}/images`),
  upload: (projectId: string, file: File) => {
    const form = new FormData();
    form.append('file', file);
    return request<{ image: ImageAsset }>(`/projects/${encode(projectId)}/images`, {
      method: 'POST',
      form,
    });
  },
  update: (
    projectId: string,
    imageId: string,
    body: { filename?: string; defaultLabel?: string; defaultCaption?: string },
  ) =>
    request<{ image: ImageAsset }>(
      `/projects/${encode(projectId)}/images/${encode(imageId)}`,
      { method: 'PATCH', json: body },
    ),
  remove: (projectId: string, imageId: string) =>
    request<void>(`/projects/${encode(projectId)}/images/${encode(imageId)}`, {
      method: 'DELETE',
    }),
};

export function imageFileUrl(projectId: string, imageId: string): string {
  return `${API_BASE}/projects/${encode(projectId)}/images/${encode(imageId)}/file`;
}

/**
 * Endereço para EXIBIR a imagem em `<img>`: igual ao arquivo para PNG/JPEG/SVG;
 * para PDF, o servidor devolve um PNG da primeira página (o navegador não exibe
 * PDF dentro de `<img>`).
 */
export function imagePreviewUrl(projectId: string, imageId: string): string {
  return `${API_BASE}/projects/${encode(projectId)}/images/${encode(imageId)}/preview`;
}

// --- Bibliografia ---------------------------------------------------------

export const bibApi = {
  list: (projectId: string) =>
    request<{ entries: BibEntry[] }>(`/projects/${encode(projectId)}/bib`),
  create: (projectId: string, body: BibEntryInput) =>
    request<{ entry: BibEntry }>(`/projects/${encode(projectId)}/bib`, {
      method: 'POST',
      json: body,
    }),
  update: (projectId: string, entryId: string, body: Partial<BibEntryInput>) =>
    request<{ entry: BibEntry }>(
      `/projects/${encode(projectId)}/bib/${encode(entryId)}`,
      { method: 'PATCH', json: body },
    ),
  remove: (projectId: string, entryId: string) =>
    request<void>(`/projects/${encode(projectId)}/bib/${encode(entryId)}`, {
      method: 'DELETE',
    }),
  importBibtex: (projectId: string, bibtex: string) =>
    request<BibImportResult>(`/projects/${encode(projectId)}/bib/import`, {
      method: 'POST',
      json: { bibtex },
    }),
  exportBibtex: (projectId: string) =>
    request<string>(`/projects/${encode(projectId)}/bib/export`),
};

// --- Compilação -----------------------------------------------------------

export const compileApi = {
  start: (projectId: string, mode: CompileMode = 'full') =>
    request<{ job: CompileJob }>(`/projects/${encode(projectId)}/compile`, {
      method: 'POST',
      json: { mode },
    }),
  get: (projectId: string, jobId: string) =>
    request<{ job: CompileJob }>(
      `/projects/${encode(projectId)}/compile/${encode(jobId)}`,
    ),
  /** Registro completo da compilação (texto). */
  log: async (projectId: string, jobId: string): Promise<string> => {
    let response: Response;
    try {
      response = await fetch(
        `${API_BASE}/projects/${encode(projectId)}/compile/${encode(jobId)}/log`,
        { credentials: 'include', headers: { Accept: 'text/plain' } },
      );
    } catch {
      throw new ApiError(0, 'network_error', t('Sem conexão com o servidor.'));
    }
    if (!response.ok) {
      throw new ApiError(
        response.status,
        'log_unavailable',
        t('O registro desta compilação não está disponível.'),
      );
    }
    return response.text();
  },
};

export function pdfUrl(projectId: string, jobId: string, download = false): string {
  const suffix = download ? '?download=1' : '';
  return `${API_BASE}/projects/${encode(projectId)}/compile/${encode(jobId)}/pdf${suffix}`;
}
