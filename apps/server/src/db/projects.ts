import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import type {
  DocumentSettings,
  Project,
  ProjectSummary,
  TemplateId,
} from '@acadoc/shared';

interface ProjectRow {
  id: string;
  user_id: string;
  title: string;
  template: string;
  settings: string;
  created_at: string;
  updated_at: string;
}

const PROJECT_COLUMNS = 'id, user_id, title, template, settings, created_at, updated_at';

function parseSettings(raw: string): DocumentSettings {
  return JSON.parse(raw) as DocumentSettings;
}

function toProject(row: ProjectRow): Project {
  return {
    id: row.id,
    title: row.title,
    template: row.template as TemplateId,
    settings: parseSettings(row.settings),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function toSummary(row: ProjectRow): ProjectSummary {
  return {
    id: row.id,
    title: row.title,
    template: row.template as TemplateId,
    updatedAt: row.updated_at,
  };
}

export interface InsertProjectInput {
  userId: string;
  title: string;
  template: TemplateId;
  settings: DocumentSettings;
}

export function insertProject(db: DatabaseSync, input: InsertProjectInput): Project {
  const id = randomUUID();
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO projects (id, user_id, title, template, settings, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  ).run(id, input.userId, input.title, input.template, JSON.stringify(input.settings), now, now);

  return {
    id,
    title: input.title,
    template: input.template,
    settings: input.settings,
    createdAt: now,
    updatedAt: now,
  };
}

export function listProjects(db: DatabaseSync, userId: string): ProjectSummary[] {
  const rows = db
    .prepare(
      `SELECT ${PROJECT_COLUMNS} FROM projects WHERE user_id = ? ORDER BY updated_at DESC, title ASC`,
    )
    .all(userId) as unknown as ProjectRow[];
  return rows.map(toSummary);
}

export function findProject(db: DatabaseSync, id: string): Project | null {
  const row = db
    .prepare(`SELECT ${PROJECT_COLUMNS} FROM projects WHERE id = ?`)
    .get(id) as ProjectRow | undefined;
  return row ? toProject(row) : null;
}

/** Busca o projeto somente se ele pertencer ao usuário. */
export function findProjectForUser(
  db: DatabaseSync,
  id: string,
  userId: string,
): Project | null {
  const row = db
    .prepare(`SELECT ${PROJECT_COLUMNS} FROM projects WHERE id = ? AND user_id = ?`)
    .get(id, userId) as ProjectRow | undefined;
  return row ? toProject(row) : null;
}

export function updateProjectTitle(
  db: DatabaseSync,
  id: string,
  title: string,
): Project | null {
  db.prepare('UPDATE projects SET title = ?, updated_at = ? WHERE id = ?').run(
    title,
    new Date().toISOString(),
    id,
  );
  return findProject(db, id);
}

export function updateProjectSettings(
  db: DatabaseSync,
  id: string,
  settings: DocumentSettings,
): Project | null {
  db.prepare('UPDATE projects SET settings = ?, template = ?, updated_at = ? WHERE id = ?').run(
    JSON.stringify(settings),
    settings.template,
    new Date().toISOString(),
    id,
  );
  return findProject(db, id);
}

/** Atualiza a data de modificação do projeto (edições em capítulos etc.). */
export function touchProject(db: DatabaseSync, id: string): void {
  db.prepare('UPDATE projects SET updated_at = ? WHERE id = ?').run(
    new Date().toISOString(),
    id,
  );
}

export function deleteProject(db: DatabaseSync, id: string): boolean {
  const result = db.prepare('DELETE FROM projects WHERE id = ?').run(id);
  return Number(result.changes) > 0;
}
