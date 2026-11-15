import { rmSync } from 'node:fs';
import type { DatabaseSync } from 'node:sqlite';

import type { Config } from '../config.js';
import { listChapters } from '../db/chapters.js';
import { imageFilePath } from '../storage/image-files.js';
import { pruneOrphanAttachments } from './attachments.js';
import { listBlobHashes } from './blobs.js';
import { readChapterContent, readTree } from './tree.js';
import { collectImageIds } from './words.js';

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

/** Tudo é mantido por 7 dias. */
export const KEEP_ALL_MS = 7 * DAY_MS;
/** Entre 7 e 30 dias, guarda o último ponto de cada hora. */
export const KEEP_HOURLY_MS = 30 * DAY_MS;

export interface CommitMeta {
  id: string;
  label: string | null;
  createdAt: string;
}

function hourKey(iso: string): string {
  return iso.slice(0, 13); // AAAA-MM-DDTHH
}

function dayKey(iso: string): string {
  return iso.slice(0, 10); // AAAA-MM-DD
}

/**
 * Decide quais pontos sobrevivem à poda.
 *
 * Regras: mantém tudo dos últimos 7 dias; entre 7 e 30 dias, o último ponto de
 * cada hora; mais antigos, o último de cada dia; pontos nomeados sempre ficam;
 * o mais recente nunca é podado. `commits` deve vir do mais recente para o mais
 * antigo.
 */
export function selectRetainedCommits(commits: CommitMeta[], now: Date): string[] {
  const keep = new Set<string>();
  const hours = new Set<string>();
  const days = new Set<string>();
  const limit = now.getTime();

  commits.forEach((commit, index) => {
    const isNewest = index === 0;
    const isNamed = Boolean(commit.label);
    const created = Date.parse(commit.createdAt);
    const age = Number.isFinite(created) ? limit - created : Number.NEGATIVE_INFINITY;

    const hour = hourKey(commit.createdAt);
    const day = dayKey(commit.createdAt);
    const firstOfHour = !hours.has(hour);
    const firstOfDay = !days.has(day);
    hours.add(hour);
    days.add(day);

    if (isNewest || isNamed || age < KEEP_ALL_MS) {
      keep.add(commit.id);
      return;
    }

    if (age < KEEP_HOURLY_MS) {
      if (firstOfHour) keep.add(commit.id);
      return;
    }

    if (firstOfDay) keep.add(commit.id);
  });

  return [...keep];
}

interface CommitRow {
  id: string;
  label: string | null;
  created_at: string;
}

/** Remove os pontos fora da política de retenção. Devolve quantos saíram. */
export function pruneCommits(db: DatabaseSync, now: Date): number {
  const rows = db
    .prepare(
      `SELECT id, label, created_at FROM commits
        ORDER BY created_at DESC, rowid DESC`,
    )
    .all() as unknown as CommitRow[];

  if (rows.length === 0) return 0;

  const keep = new Set(
    selectRetainedCommits(
      rows.map((row) => ({ id: row.id, label: row.label, createdAt: row.created_at })),
      now,
    ),
  );

  const remove = db.prepare('DELETE FROM commits WHERE id = ?');
  let removed = 0;
  for (const row of rows) {
    if (keep.has(row.id)) continue;
    remove.run(row.id);
    removed += 1;
  }
  return removed;
}

/** Remove blobs que nenhum ponto retido referencia mais. */
export function pruneBlobs(db: DatabaseSync): number {
  const rows = db.prepare('SELECT tree_hash FROM commits').all() as unknown as {
    tree_hash: string;
  }[];

  const keep = new Set<string>();
  for (const row of rows) {
    keep.add(row.tree_hash);
    const tree = readTree(db, row.tree_hash);
    if (!tree) continue;
    keep.add(tree.settingsHash);
    keep.add(tree.bibHash);
    keep.add(tree.acronymsHash);
    for (const chapter of tree.chapters) keep.add(chapter.contentHash);
  }

  const remove = db.prepare('DELETE FROM blobs WHERE hash = ?');
  let removed = 0;
  for (const hash of listBlobHashes(db)) {
    if (keep.has(hash)) continue;
    remove.run(hash);
    removed += 1;
  }
  return removed;
}

function collectProjectImageIds(
  db: DatabaseSync,
  projectId: string,
  cache: Map<string, Set<string>>,
): Set<string> {
  const ids = new Set<string>();

  for (const chapter of listChapters(db, projectId)) {
    collectImageIds(chapter.content, ids);
  }

  const commits = db
    .prepare('SELECT tree_hash FROM commits WHERE project_id = ?')
    .all(projectId) as unknown as { tree_hash: string }[];

  for (const commit of commits) {
    const tree = readTree(db, commit.tree_hash);
    if (!tree) continue;
    for (const chapter of tree.chapters) {
      let chapterIds = cache.get(chapter.contentHash);
      if (!chapterIds) {
        chapterIds = new Set<string>();
        const content = readChapterContent(db, chapter.contentHash);
        if (content) collectImageIds(content, chapterIds);
        cache.set(chapter.contentHash, chapterIds);
      }
      for (const id of chapterIds) ids.add(id);
    }
  }

  return ids;
}

/**
 * Remove os arquivos das imagens excluídas que nenhum ponto retido (nem o
 * conteúdo atual) referencia. Enquanto um ponto do histórico usar a imagem, o
 * arquivo e o registro continuam existindo para os snapshots e o fork.
 */
export function pruneDeletedImageFiles(db: DatabaseSync, config: Config): number {
  const rows = db
    .prepare('SELECT id, project_id, stored_name FROM images WHERE deleted_at IS NOT NULL')
    .all() as unknown as { id: string; project_id: string; stored_name: string }[];

  if (rows.length === 0) return 0;

  const cache = new Map<string, Set<string>>();
  const referenced = new Map<string, Set<string>>();
  for (const projectId of new Set(rows.map((row) => row.project_id))) {
    referenced.set(projectId, collectProjectImageIds(db, projectId, cache));
  }

  const removeRow = db.prepare('DELETE FROM images WHERE id = ?');
  let removed = 0;
  for (const row of rows) {
    if (referenced.get(row.project_id)?.has(row.id)) continue;

    try {
      rmSync(imageFilePath(config, row.project_id, row.stored_name), { force: true });
    } catch {
      // Se o arquivo não puder ser removido, o registro fica para a próxima poda.
      continue;
    }
    removeRow.run(row.id);
    removed += 1;
  }
  return removed;
}

export interface PruneOptions {
  now?: () => Date;
  config?: Config;
}

/**
 * Poda do histórico: pontos antigos, blobs sem referência e arquivos de
 * imagens excluídas. Roda depois de cada ponto e na inicialização do servidor.
 */
export function pruneHistory(db: DatabaseSync, options: PruneOptions = {}): void {
  const now = options.now?.() ?? new Date();
  pruneCommits(db, now);
  pruneBlobs(db);
  if (options.config) {
    pruneDeletedImageFiles(db, options.config);
    pruneOrphanAttachments(db, options.config);
  }
}
