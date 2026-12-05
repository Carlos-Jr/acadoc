import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import type { Acronym } from '@editmytex/shared';

interface AcronymRow {
  id: string;
  project_id: string;
  key: string;
  long: string;
  created_at: string;
}

const ACRONYM_COLUMNS = 'id, project_id, key, long, created_at';

function toAcronym(row: AcronymRow): Acronym {
  return {
    id: row.id,
    projectId: row.project_id,
    key: row.key,
    long: row.long,
    createdAt: row.created_at,
  };
}

export function listAcronyms(db: DatabaseSync, projectId: string): Acronym[] {
  const rows = db
    .prepare(
      `SELECT ${ACRONYM_COLUMNS} FROM acronyms
        WHERE project_id = ?
        ORDER BY key COLLATE NOCASE ASC`,
    )
    .all(projectId) as unknown as AcronymRow[];
  return rows.map(toAcronym);
}

export function findAcronym(
  db: DatabaseSync,
  projectId: string,
  id: string,
): Acronym | null {
  const row = db
    .prepare(`SELECT ${ACRONYM_COLUMNS} FROM acronyms WHERE project_id = ? AND id = ?`)
    .get(projectId, id) as AcronymRow | undefined;
  return row ? toAcronym(row) : null;
}

/** Busca a sigla pela chave, sem diferenciar maiúsculas de minúsculas. */
export function findAcronymByKey(
  db: DatabaseSync,
  projectId: string,
  key: string,
): Acronym | null {
  const row = db
    .prepare(
      `SELECT ${ACRONYM_COLUMNS} FROM acronyms
        WHERE project_id = ? AND key = ? COLLATE NOCASE`,
    )
    .get(projectId, key) as AcronymRow | undefined;
  return row ? toAcronym(row) : null;
}

export interface InsertAcronymInput {
  projectId: string;
  key: string;
  long: string;
}

export function insertAcronym(db: DatabaseSync, input: InsertAcronymInput): Acronym {
  const id = randomUUID();
  const createdAt = new Date().toISOString();
  db.prepare(
    `INSERT INTO acronyms (id, project_id, key, long, created_at) VALUES (?, ?, ?, ?, ?)`,
  ).run(id, input.projectId, input.key, input.long, createdAt);

  return {
    id,
    projectId: input.projectId,
    key: input.key,
    long: input.long,
    createdAt,
  };
}

export interface UpdateAcronymInput {
  key?: string;
  long?: string;
}

export function updateAcronym(
  db: DatabaseSync,
  projectId: string,
  id: string,
  patch: UpdateAcronymInput,
): Acronym | null {
  const assignments: string[] = [];
  const values: string[] = [];

  if (patch.key !== undefined) {
    assignments.push('key = ?');
    values.push(patch.key);
  }
  if (patch.long !== undefined) {
    assignments.push('long = ?');
    values.push(patch.long);
  }

  if (assignments.length > 0) {
    db.prepare(
      `UPDATE acronyms SET ${assignments.join(', ')} WHERE project_id = ? AND id = ?`,
    ).run(...values, projectId, id);
  }
  return findAcronym(db, projectId, id);
}

export function deleteAcronym(db: DatabaseSync, projectId: string, id: string): boolean {
  const result = db
    .prepare('DELETE FROM acronyms WHERE project_id = ? AND id = ?')
    .run(projectId, id);
  return Number(result.changes) > 0;
}
