import { vi } from 'vitest';
import type {
  Chapter,
  ChapterSummary,
  CommitTrigger,
  Project,
  ProjectCommit,
  ProjectSnapshot,
  SnapshotChapter,
} from '@editmytex/shared';
import { jsonResponse, makeCommit, makeProject, PROJECT_ID } from './history-fixtures';

export interface RecordedRequest {
  url: string;
  method: string;
  body: unknown;
  keepalive: boolean | undefined;
}

export interface HistoryApiMockOptions {
  project?: Project;
  /** Lista devolvida quando `pages` não é informado. */
  commits?: ProjectCommit[];
  /** Páginas de 50 itens na ordem em que forem pedidas (rolagem infinita). */
  pages?: ProjectCommit[][];
  currentChapters?: ChapterSummary[];
  currentChapter?: Chapter | null;
  snapshotFor?: (commitId: string) => ProjectSnapshot | undefined;
  snapshotChapterFor?: (commitId: string, chapterId: string) => SnapshotChapter | undefined;
  onCreateCommit?: (body: { trigger: CommitTrigger; label?: string }) => ProjectCommit | null;
  onRestore?: (commitId: string, body: { chapterIds?: string[] }) => ProjectCommit;
  onRename?: (commitId: string, label: string | null) => ProjectCommit;
  onFork?: (commitId: string, title: string) => Project;
}

export interface HistoryApiMock {
  requests: RecordedRequest[];
  options: HistoryApiMockOptions;
  posts: () => RecordedRequest[];
  find: (method: string, predicate: (request: RecordedRequest) => boolean) => RecordedRequest[];
}

const COMMITS_PATH = `/api/projects/${PROJECT_ID}/commits`;

export function installHistoryApiMock(options: HistoryApiMockOptions = {}): HistoryApiMock {
  const requests: RecordedRequest[] = [];
  let listCalls = 0;
  const fetchMock = vi.fn<typeof fetch>();

  fetchMock.mockImplementation(async (input, init) => {
    const url = String(input);
    const method = (init?.method ?? 'GET').toUpperCase();
    const body =
      typeof init?.body === 'string' ? (JSON.parse(init.body) as unknown) : undefined;
    requests.push({ url, method, body, keepalive: (init as RequestInit | undefined)?.keepalive });

    const parsed = new URL(url, 'http://localhost');
    const path = parsed.pathname;

    if (method === 'GET' && path === `/api/projects/${PROJECT_ID}`) {
      return jsonResponse({ project: options.project ?? makeProject() });
    }
    if (method === 'GET' && path === `/api/projects/${PROJECT_ID}/chapters`) {
      return jsonResponse({ chapters: options.currentChapters ?? [] });
    }
    if (method === 'GET' && path.startsWith(`/api/projects/${PROJECT_ID}/chapters/`)) {
      const chapterId = decodeURIComponent(path.slice(path.lastIndexOf('/') + 1));
      const chapter = options.currentChapter;
      if (chapter && chapter.id === chapterId) return jsonResponse({ chapter });
      return jsonResponse(
        { error: 'not_found', message: 'Capítulo não encontrado.' },
        404,
      );
    }
    if (method === 'GET' && path === `/api/projects/${PROJECT_ID}/images`) {
      return jsonResponse({ images: [] });
    }
    if (method === 'GET' && path === `/api/projects/${PROJECT_ID}/bib`) {
      return jsonResponse({ entries: [] });
    }

    if (method === 'GET' && path === COMMITS_PATH) {
      const pageIndex = listCalls;
      listCalls += 1;
      if (options.pages) {
        const page = options.pages[Math.min(pageIndex, options.pages.length - 1)] ?? [];
        return jsonResponse({ commits: page });
      }
      return jsonResponse({ commits: options.commits ?? [] });
    }

    if (method === 'POST' && path === COMMITS_PATH) {
      const createBody = (body ?? {}) as { trigger: CommitTrigger; label?: string };
      const commit = options.onCreateCommit
        ? options.onCreateCommit(createBody)
        : makeCommit({ id: 'novo', trigger: createBody.trigger, label: createBody.label ?? null });
      return jsonResponse({ commit }, commit ? 201 : 200);
    }

    const chapterMatch = path.match(
      new RegExp(`^${COMMITS_PATH}/([^/]+)/chapters/([^/]+)$`),
    );
    if (method === 'GET' && chapterMatch) {
      const commitId = decodeURIComponent(chapterMatch[1] ?? '');
      const chapterId = decodeURIComponent(chapterMatch[2] ?? '');
      const chapter = options.snapshotChapterFor?.(commitId, chapterId);
      if (!chapter) {
        return jsonResponse({ error: 'not_found', message: 'Capítulo não encontrado.' }, 404);
      }
      return jsonResponse({ chapter });
    }

    const restoreMatch = path.match(new RegExp(`^${COMMITS_PATH}/([^/]+)/restore$`));
    if (method === 'POST' && restoreMatch) {
      const commitId = decodeURIComponent(restoreMatch[1] ?? '');
      const restoreBody = (body ?? {}) as { chapterIds?: string[] };
      const commit = options.onRestore
        ? options.onRestore(commitId, restoreBody)
        : makeCommit({ id: 'restauracao', trigger: 'restore', label: null });
      return jsonResponse({ commit });
    }

    const forkMatch = path.match(new RegExp(`^${COMMITS_PATH}/([^/]+)/fork$`));
    if (method === 'POST' && forkMatch) {
      const commitId = decodeURIComponent(forkMatch[1] ?? '');
      const forkBody = (body ?? {}) as { title: string };
      const project = options.onFork
        ? options.onFork(commitId, forkBody.title)
        : { ...makeProject('owner', forkBody.title), id: 'p2' };
      return jsonResponse({ project }, 201);
    }

    const commitMatch = path.match(new RegExp(`^${COMMITS_PATH}/([^/]+)$`));
    if (commitMatch) {
      const commitId = decodeURIComponent(commitMatch[1] ?? '');
      if (method === 'GET') {
        const snapshot = options.snapshotFor?.(commitId);
        if (!snapshot) {
          return jsonResponse({ error: 'not_found', message: 'Ponto não encontrado.' }, 404);
        }
        return jsonResponse({ snapshot });
      }
      if (method === 'PATCH') {
        const label = ((body ?? {}) as { label?: string | null }).label ?? null;
        const commit = options.onRename
          ? options.onRename(commitId, label)
          : makeCommit({ id: commitId, trigger: 'manual', label });
        return jsonResponse({ commit });
      }
    }

    return jsonResponse({});
  });

  vi.stubGlobal('fetch', fetchMock);

  return {
    requests,
    options,
    posts: () => requests.filter((request) => request.method === 'POST'),
    find: (method, predicate) =>
      requests.filter((request) => request.method === method && predicate(request)),
  };
}
