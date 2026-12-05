import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import type { BibAttachment, BibEntry, BibEntryType } from '@editmytex/shared';

interface BibEntryRow {
  id: string;
  project_id: string;
  key: string;
  type: string;
  fields: string;
  created_at: string;
  attachment_filename: string | null;
  attachment_size: number | null;
  attachment_uploaded_at: string | null;
}

const BIB_COLUMNS =
  'id, project_id, key, type, fields, created_at, ' +
  'attachment_filename, attachment_size, attachment_uploaded_at';

function toAttachment(row: BibEntryRow): BibAttachment | null {
  if (!row.attachment_filename || row.attachment_size === null || !row.attachment_uploaded_at) {
    return null;
  }
  return {
    filename: row.attachment_filename,
    size: Number(row.attachment_size),
    uploadedAt: row.attachment_uploaded_at,
  };
}

function toEntry(row: BibEntryRow): BibEntry {
  return {
    id: row.id,
    projectId: row.project_id,
    attachment: toAttachment(row),
    key: row.key,
    type: row.type as BibEntryType,
    fields: JSON.parse(row.fields) as Record<string, string>,
    createdAt: row.created_at,
  };
}

export function listBibEntries(db: DatabaseSync, projectId: string): BibEntry[] {
  const rows = db
    .prepare(
      `SELECT ${BIB_COLUMNS} FROM bib_entries WHERE project_id = ? ORDER BY created_at ASC, key ASC`,
    )
    .all(projectId) as unknown as BibEntryRow[];
  return rows.map(toEntry);
}

export function findBibEntry(
  db: DatabaseSync,
  projectId: string,
  id: string,
): BibEntry | null {
  const row = db
    .prepare(`SELECT ${BIB_COLUMNS} FROM bib_entries WHERE project_id = ? AND id = ?`)
    .get(projectId, id) as BibEntryRow | undefined;
  return row ? toEntry(row) : null;
}

export function findBibEntryByKey(
  db: DatabaseSync,
  projectId: string,
  key: string,
): BibEntry | null {
  const row = db
    .prepare(`SELECT ${BIB_COLUMNS} FROM bib_entries WHERE project_id = ? AND key = ?`)
    .get(projectId, key) as BibEntryRow | undefined;
  return row ? toEntry(row) : null;
}

export interface InsertBibEntryInput {
  projectId: string;
  key: string;
  type: BibEntryType;
  fields: Record<string, string>;
  attachment?: BibAttachment | null;
  /** Identificador fixo (usado ao duplicar um projeto, para reaproveitar o anexo). */
  id?: string;
}

export function insertBibEntry(db: DatabaseSync, input: InsertBibEntryInput): BibEntry {
  const id = input.id ?? randomUUID();
  const createdAt = new Date().toISOString();
  const attachment = input.attachment ?? null;
  db.prepare(
    `INSERT INTO bib_entries
       (id, project_id, key, type, fields, created_at,
        attachment_filename, attachment_size, attachment_uploaded_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    id,
    input.projectId,
    input.key,
    input.type,
    JSON.stringify(input.fields),
    createdAt,
    attachment?.filename ?? null,
    attachment?.size ?? null,
    attachment?.uploadedAt ?? null,
  );

  return {
    id,
    projectId: input.projectId,
    attachment,
    key: input.key,
    type: input.type,
    fields: input.fields,
    createdAt,
  };
}

export interface UpdateBibEntryInput {
  key?: string;
  type?: BibEntryType;
  fields?: Record<string, string>;
}

export function updateBibEntry(
  db: DatabaseSync,
  projectId: string,
  id: string,
  patch: UpdateBibEntryInput,
): BibEntry | null {
  const assignments: string[] = [];
  const values: string[] = [];

  if (patch.key !== undefined) {
    assignments.push('key = ?');
    values.push(patch.key);
  }
  if (patch.type !== undefined) {
    assignments.push('type = ?');
    values.push(patch.type);
  }
  if (patch.fields !== undefined) {
    assignments.push('fields = ?');
    values.push(JSON.stringify(patch.fields));
  }

  if (assignments.length > 0) {
    db.prepare(
      `UPDATE bib_entries SET ${assignments.join(', ')} WHERE project_id = ? AND id = ?`,
    ).run(...values, projectId, id);
  }
  return findBibEntry(db, projectId, id);
}

/**
 * Registra (ou remove, com `null`) o PDF anexado à referência. O arquivo em si
 * é gravado pelo módulo de anexos; aqui fica apenas o metadado.
 */
export function setBibAttachment(
  db: DatabaseSync,
  projectId: string,
  id: string,
  attachment: BibAttachment | null,
): BibEntry | null {
  db.prepare(
    `UPDATE bib_entries
        SET attachment_filename = ?, attachment_size = ?, attachment_uploaded_at = ?
      WHERE project_id = ? AND id = ?`,
  ).run(
    attachment?.filename ?? null,
    attachment?.size ?? null,
    attachment?.uploadedAt ?? null,
    projectId,
    id,
  );
  return findBibEntry(db, projectId, id);
}

export function deleteBibEntry(db: DatabaseSync, projectId: string, id: string): boolean {
  const result = db
    .prepare('DELETE FROM bib_entries WHERE project_id = ? AND id = ?')
    .run(projectId, id);
  return Number(result.changes) > 0;
}
