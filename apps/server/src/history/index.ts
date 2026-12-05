import type { DatabaseSync } from 'node:sqlite';
import type {
  Project,
  ProjectCommit,
  ProjectSnapshot,
  SnapshotChapter,
} from '@editmytex/shared';

import {
  createCommit,
  findCommit,
  findCommitTree,
  latestCommit,
  listCommits,
  renameCommit,
  type CreateCommitInput,
  type ListCommitsQuery,
} from './commits.js';
import type { HistoryOptions } from './options.js';
import { pruneHistory } from './retention.js';
import {
  forkCommit,
  restoreCommit,
  type ForkCommitInput,
  type RestoreCommitInput,
} from './restore.js';
import { buildSnapshot, readChapterContent } from './tree.js';

export * from './blobs.js';
export * from './commits.js';
export * from './options.js';
export * from './retention.js';
export * from './restore.js';
export * from './tree.js';
export * from './words.js';

/** Operações do histórico do projeto usadas pelas rotas. */
export interface HistoryService {
  create(input: CreateCommitInput): ProjectCommit | null;
  list(projectId: string, query?: ListCommitsQuery): ProjectCommit[];
  find(projectId: string, commitId: string): ProjectCommit | null;
  latest(projectId: string): ProjectCommit | null;
  snapshot(projectId: string, commitId: string): ProjectSnapshot | null;
  chapter(projectId: string, commitId: string, chapterId: string): SnapshotChapter | null;
  rename(projectId: string, commitId: string, label: string | null): ProjectCommit | null;
  restore(input: RestoreCommitInput): ProjectCommit | null;
  fork(input: ForkCommitInput): Promise<Project | null>;
  prune(): void;
}

export function createHistoryService(
  db: DatabaseSync,
  options: HistoryOptions = {},
): HistoryService {
  return {
    create: (input) => createCommit(db, input, options),
    list: (projectId, query) => listCommits(db, projectId, query),
    find: (projectId, commitId) => findCommit(db, projectId, commitId),
    latest: (projectId) => latestCommit(db, projectId),
    snapshot(projectId, commitId) {
      const commit = findCommit(db, projectId, commitId);
      if (!commit) return null;
      const tree = findCommitTree(db, projectId, commitId);
      if (!tree) return null;
      return buildSnapshot(db, commit, tree);
    },
    chapter(projectId, commitId, chapterId) {
      if (!findCommit(db, projectId, commitId)) return null;
      const tree = findCommitTree(db, projectId, commitId);
      if (!tree) return null;
      const entry = tree.chapters.find((chapter) => chapter.id === chapterId);
      if (!entry) return null;
      const content = readChapterContent(db, entry.contentHash);
      if (!content) return null;
      return {
        id: entry.id,
        title: entry.title,
        kind: entry.kind,
        position: entry.position,
        included: entry.included,
        content,
      };
    },
    rename: (projectId, commitId, label) => renameCommit(db, projectId, commitId, label),
    restore: (input) => restoreCommit(db, input, options),
    fork: (input) =>
      options.config
        ? forkCommit(db, options.config, input, options)
        : Promise.resolve(null),
    prune: () => pruneHistory(db, options),
  };
}
