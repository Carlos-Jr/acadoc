import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import type {
  Chapter,
  ChapterContent,
  ChapterKind,
  ChapterSummary,
} from '@editmytex/shared';

import { withTransaction } from './index.js';
import { countDocumentWords } from '../utils/words.js';

interface ChapterRow {
  id: string;
  project_id: string;
  title: string;
  kind: string;
  position: number;
  included: number;
  word_goal: number | null;
  notes: string;
  content: string;
  updated_at: string;
}

type ChapterSummaryRow = Omit<ChapterRow, 'content'>;

const SUMMARY_COLUMNS =
  'id, project_id, title, kind, position, included, word_goal, notes, updated_at';
const CHAPTER_COLUMNS = `${SUMMARY_COLUMNS}, content`;

const CHAPTER_KINDS: ChapterKind[] = ['chapter', 'appendix', 'annex'];

function toKind(value: string): ChapterKind {
  return CHAPTER_KINDS.includes(value as ChapterKind)
    ? (value as ChapterKind)
    : 'chapter';
}

function toSummary(row: ChapterSummaryRow): ChapterSummary {
  return {
    id: row.id,
    projectId: row.project_id,
    title: row.title,
    kind: toKind(row.kind),
    position: Number(row.position),
    included: Boolean(row.included),
    wordGoal: row.word_goal === null ? null : Number(row.word_goal),
    notes: row.notes,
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
  /** Identificador fixo (usado ao restaurar um ponto do histórico). */
  id?: string;
  projectId: string;
  title: string;
  position: number;
  content: ChapterContent;
  included?: boolean;
  kind?: ChapterKind;
  wordGoal?: number | null;
  notes?: string;
}

export function insertChapter(db: DatabaseSync, input: InsertChapterInput): Chapter {
  const id = input.id ?? randomUUID();
  const updatedAt = new Date().toISOString();
  const included = input.included === false ? 0 : 1;
  const kind = input.kind ?? 'chapter';
  const wordGoal = input.wordGoal ?? null;
  const notes = input.notes ?? '';
  db.prepare(
    `INSERT INTO chapters
       (id, project_id, title, kind, position, included, word_goal, notes, content, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    id,
    input.projectId,
    input.title,
    kind,
    input.position,
    included,
    wordGoal,
    notes,
    JSON.stringify(input.content),
    updatedAt,
  );

  return {
    id,
    projectId: input.projectId,
    title: input.title,
    kind,
    position: input.position,
    included: included === 1,
    wordGoal,
    notes,
    content: input.content,
    updatedAt,
  };
}

export interface UpdateChapterInput {
  title?: string;
  content?: ChapterContent;
  included?: boolean;
  kind?: ChapterKind;
  wordGoal?: number | null;
  notes?: string;
}

export function updateChapter(
  db: DatabaseSync,
  projectId: string,
  id: string,
  patch: UpdateChapterInput,
): Chapter | null {
  const assignments: string[] = [];
  const values: Array<string | number | null> = [];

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
  if (patch.kind !== undefined) {
    assignments.push('kind = ?');
    values.push(patch.kind);
  }
  if (patch.wordGoal !== undefined) {
    assignments.push('word_goal = ?');
    values.push(patch.wordGoal);
  }
  if (patch.notes !== undefined) {
    assignments.push('notes = ?');
    values.push(patch.notes);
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

/** Total de palavras dos capítulos incluídos do projeto. */
export function projectWordCount(db: DatabaseSync, projectId: string): number {
  const rows = db
    .prepare('SELECT content FROM chapters WHERE project_id = ? AND included = 1')
    .all(projectId) as unknown as { content: string }[];
  return rows.reduce(
    (total, row) => total + countDocumentWords(JSON.parse(row.content) as ChapterContent),
    0,
  );
}
