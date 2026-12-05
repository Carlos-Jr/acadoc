import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import type { Comment, CommentReply, TextAnchor } from '@editmytex/shared';

interface CommentRow {
  id: string;
  project_id: string;
  chapter_id: string;
  author_id: string;
  author_name: string;
  anchor_quote: string;
  anchor_prefix: string;
  anchor_suffix: string;
  body: string;
  resolved: number;
  created_at: string;
}

interface ReplyRow {
  id: string;
  comment_id: string;
  author_id: string;
  author_name: string;
  body: string;
  created_at: string;
}

const COMMENT_COLUMNS = `
  c.id, c.project_id, c.chapter_id, c.author_id, u.display_name AS author_name,
  c.anchor_quote, c.anchor_prefix, c.anchor_suffix, c.body, c.resolved, c.created_at`;

function toReply(row: ReplyRow): CommentReply {
  return {
    id: row.id,
    authorId: row.author_id,
    authorName: row.author_name,
    body: row.body,
    createdAt: row.created_at,
  };
}

function toComment(row: CommentRow, replies: CommentReply[]): Comment {
  const anchor: TextAnchor = {
    quote: row.anchor_quote,
    prefix: row.anchor_prefix,
    suffix: row.anchor_suffix,
  };
  return {
    id: row.id,
    projectId: row.project_id,
    chapterId: row.chapter_id,
    authorId: row.author_id,
    authorName: row.author_name,
    anchor,
    body: row.body,
    resolved: Boolean(row.resolved),
    replies,
    createdAt: row.created_at,
  };
}

function repliesFor(db: DatabaseSync, commentIds: string[]): Map<string, CommentReply[]> {
  const grouped = new Map<string, CommentReply[]>();
  if (commentIds.length === 0) return grouped;

  const placeholders = commentIds.map(() => '?').join(', ');
  const rows = db
    .prepare(
      `SELECT r.id, r.comment_id, r.author_id, u.display_name AS author_name, r.body, r.created_at
         FROM comment_replies r
         JOIN users u ON u.id = r.author_id
        WHERE r.comment_id IN (${placeholders})
        ORDER BY r.created_at ASC, r.rowid ASC`,
    )
    .all(...commentIds) as unknown as ReplyRow[];

  for (const row of rows) {
    const list = grouped.get(row.comment_id) ?? [];
    list.push(toReply(row));
    grouped.set(row.comment_id, list);
  }
  return grouped;
}

export function listComments(
  db: DatabaseSync,
  projectId: string,
  chapterId?: string,
): Comment[] {
  const params: string[] = [projectId];
  let filter = '';
  if (chapterId) {
    filter = ' AND c.chapter_id = ?';
    params.push(chapterId);
  }

  const rows = db
    .prepare(
      `SELECT ${COMMENT_COLUMNS}
         FROM comments c
         JOIN users u ON u.id = c.author_id
        WHERE c.project_id = ?${filter}
        ORDER BY c.created_at ASC, c.rowid ASC`,
    )
    .all(...params) as unknown as CommentRow[];

  const grouped = repliesFor(
    db,
    rows.map((row) => row.id),
  );
  return rows.map((row) => toComment(row, grouped.get(row.id) ?? []));
}

export function findComment(
  db: DatabaseSync,
  projectId: string,
  id: string,
): Comment | null {
  const row = db
    .prepare(
      `SELECT ${COMMENT_COLUMNS}
         FROM comments c
         JOIN users u ON u.id = c.author_id
        WHERE c.project_id = ? AND c.id = ?`,
    )
    .get(projectId, id) as CommentRow | undefined;
  if (!row) return null;

  const grouped = repliesFor(db, [row.id]);
  return toComment(row, grouped.get(row.id) ?? []);
}

export interface InsertCommentInput {
  projectId: string;
  chapterId: string;
  authorId: string;
  anchor: TextAnchor;
  body: string;
}

export function insertComment(db: DatabaseSync, input: InsertCommentInput): Comment | null {
  const id = randomUUID();
  db.prepare(
    `INSERT INTO comments
       (id, project_id, chapter_id, author_id, anchor_quote, anchor_prefix, anchor_suffix,
        body, resolved, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`,
  ).run(
    id,
    input.projectId,
    input.chapterId,
    input.authorId,
    input.anchor.quote,
    input.anchor.prefix,
    input.anchor.suffix,
    input.body,
    new Date().toISOString(),
  );

  return findComment(db, input.projectId, id);
}

export interface UpdateCommentInput {
  body?: string;
  resolved?: boolean;
}

export function updateComment(
  db: DatabaseSync,
  projectId: string,
  id: string,
  patch: UpdateCommentInput,
): Comment | null {
  const assignments: string[] = [];
  const values: Array<string | number> = [];

  if (patch.body !== undefined) {
    assignments.push('body = ?');
    values.push(patch.body);
  }
  if (patch.resolved !== undefined) {
    assignments.push('resolved = ?');
    values.push(patch.resolved ? 1 : 0);
  }

  if (assignments.length > 0) {
    db.prepare(
      `UPDATE comments SET ${assignments.join(', ')} WHERE project_id = ? AND id = ?`,
    ).run(...values, projectId, id);
  }
  return findComment(db, projectId, id);
}

export function deleteComment(db: DatabaseSync, projectId: string, id: string): boolean {
  const result = db
    .prepare('DELETE FROM comments WHERE project_id = ? AND id = ?')
    .run(projectId, id);
  return Number(result.changes) > 0;
}

export interface InsertReplyInput {
  projectId: string;
  commentId: string;
  authorId: string;
  body: string;
}

export function insertReply(
  db: DatabaseSync,
  input: InsertReplyInput,
): Comment | null {
  db.prepare(
    `INSERT INTO comment_replies (id, comment_id, author_id, body, created_at)
     VALUES (?, ?, ?, ?, ?)`,
  ).run(randomUUID(), input.commentId, input.authorId, input.body, new Date().toISOString());

  return findComment(db, input.projectId, input.commentId);
}
