import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import type { Chapter, ChapterContent, ChapterSummary } from '@acadoc/shared';

import { withTransaction } from './index.js';

interface ChapterRow {
  id: string;
  project_id: string;
  title: string;
  position: number;
  included: number;
  content: string;
  updated_at: string;
}

interface ChapterSummaryRow {
  id: string;
  project_id: string;
  title: string;
  position: number;
  included: number;
  updated_at: string;
}

const SUMMARY_COLUMNS = 'id, project_id, title, position, included, updated_at';
const CHAPTER_COLUMNS = `${SUMMARY_COLUMNS}, content`;

function toSummary(row: ChapterSummaryRow): ChapterSummary {
  return {
    id: row.id,
    projectId: row.project_id,
    title: row.title,
    position: Number(row.position),
    included: Boolean(row.included),
    updatedAt: row.updated_at,
  };
}

function toChapter(row: ChapterRow): Chapter {
  return {
    ...toSummary(row),
    content: JSON.parse(row.content) as ChapterContent,
  };
}

export function listChapterSummaries(db: DatabaseSync, projectId: string): ChapterSummary[] {
  const rows = db
    .prepare(
      `SELECT ${SUMMARY_COLUMNS} FROM chapters WHERE project_id = ? ORDER BY position ASC, title ASC`,
    )
    .all(projectId) as unknown as ChapterSummaryRow[];
  return rows.map(toSummary);
}

export function listChapters(db: DatabaseSync, projectId: string): Chapter[] {
  const rows = db
    .prepare(`SELECT ${CHAPTER_COLUMNS} FROM chapters WHERE project_id = ? ORDER BY position ASC`)
    .all(projectId) as unknown as ChapterRow[];
  return rows.map(toChapter);
}

export function findChapter(
  db: DatabaseSync,
  projectId: string,
  id: string,
): Chapter | null {
  const row = db
    .prepare(`SELECT ${CHAPTER_COLUMNS} FROM chapters WHERE project_id = ? AND id = ?`)
    .get(projectId, id) as ChapterRow | undefined;
  return row ? toChapter(row) : null;
}

export function chapterIds(db: DatabaseSync, projectId: string): string[] {
  const rows = db
    .prepare('SELECT id FROM chapters WHERE project_id = ? ORDER BY position ASC')
    .all(projectId) as unknown as { id: string }[];
  return rows.map((row) => row.id);
}

export function nextChapterPosition(db: DatabaseSync, projectId: string): number {
  const row = db
    .prepare(
      'SELECT COALESCE(MAX(position), -1) + 1 AS position FROM chapters WHERE project_id = ?',
    )
    .get(projectId) as { position: number };
  return Number(row.position);
}

export interface InsertChapterInput {
  projectId: string;
  title: string;
  position: number;
  content: ChapterContent;
  included?: boolean;
}

export function insertChapter(db: DatabaseSync, input: InsertChapterInput): Chapter {
  const id = randomUUID();
  const updatedAt = new Date().toISOString();
  const included = input.included === false ? 0 : 1;
  db.prepare(
    `INSERT INTO chapters (id, project_id, title, position, included, content, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    id,
    input.projectId,
    input.title,
    input.position,
    included,
    JSON.stringify(input.content),
    updatedAt,
  );

  return {
    id,
    projectId: input.projectId,
    title: input.title,
    position: input.position,
    included: included === 1,
    content: input.content,
    updatedAt,
  };
}

export interface UpdateChapterInput {
  title?: string;
  content?: ChapterContent;
  included?: boolean;
}

export function updateChapter(
  db: DatabaseSync,
  projectId: string,
  id: string,
  patch: UpdateChapterInput,
): Chapter | null {
  const assignments: string[] = [];
  const values: Array<string | number> = [];

  if (patch.title !== undefined) {
    assignments.push('title = ?');
    values.push(patch.title);
  }
  if (patch.content !== undefined) {
    assignments.push('content = ?');
    values.push(JSON.stringify(patch.content));
  }
  if (patch.included !== undefined) {
    assignments.push('included = ?');
    values.push(patch.included ? 1 : 0);
  }

  if (assignments.length > 0) {
    assignments.push('updated_at = ?');
    values.push(new Date().toISOString());
    db.prepare(
      `UPDATE chapters SET ${assignments.join(', ')} WHERE project_id = ? AND id = ?`,
    ).run(...values, projectId, id);
  }

  return findChapter(db, projectId, id);
}

export function deleteChapter(db: DatabaseSync, projectId: string, id: string): boolean {
  const result = db
    .prepare('DELETE FROM chapters WHERE project_id = ? AND id = ?')
    .run(projectId, id);
  return Number(result.changes) > 0;
}

/** Reordena os capítulos conforme `ids` e normaliza as posições. */
export function reorderChapters(db: DatabaseSync, projectId: string, ids: string[]): void {
  withTransaction(db, () => {
    const statement = db.prepare(
      'UPDATE chapters SET position = ? WHERE project_id = ? AND id = ?',
    );
    ids.forEach((id, index) => {
      statement.run(index, projectId, id);
    });
  });
}

/** Compacta as posições (0..n-1) preservando a ordem atual. */
export function normalizeChapterPositions(db: DatabaseSync, projectId: string): void {
  const ids = chapterIds(db, projectId);
  const statement = db.prepare(
    'UPDATE chapters SET position = ? WHERE project_id = ? AND id = ?',
  );
  withTransaction(db, () => {
    ids.forEach((id, index) => {
      statement.run(index, projectId, id);
    });
  });
}
