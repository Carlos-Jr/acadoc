import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import type {
  DocumentSettings,
  Project,
  ProjectRole,
  ProjectSummary,
  TemplateId,
} from '@editmytex/shared';

import { readDocumentSettings } from './settings.js';

interface ProjectRow {
  id: string;
  user_id: string;
  title: string;
  template: string;
  settings: string;
  created_at: string;
  updated_at: string;
  owner_name: string;
  role: string;
}

/** Projeto com o papel do usuário consultado (`role`). */
export interface ProjectAccess {
  project: Project;
  role: ProjectRole;
}

/** Hierarquia de papéis: owner > editor > reviewer. */
const ROLE_RANK: Record<ProjectRole, number> = { reviewer: 1, editor: 2, owner: 3 };

export function roleAtLeast(role: ProjectRole, minimum: ProjectRole): boolean {
  return ROLE_RANK[role] >= ROLE_RANK[minimum];
}

export function isProjectRole(value: unknown): value is ProjectRole {
  return value === 'owner' || value === 'editor' || value === 'reviewer';
}

function roleFromRow(row: { role: string }): ProjectRole {
  return isProjectRole(row.role) ? row.role : 'reviewer';
}

/**
 * Colunas do projeto com o nome do dono. `roleExpression` calcula o papel do
 * usuário consultado; os parâmetros posicionais dela vêm antes dos demais.
 */
function projectSelect(roleExpression: string): string {
  return `
    SELECT p.id, p.user_id, p.title, p.template, p.settings, p.created_at, p.updated_at,
           u.display_name AS owner_name,
           ${roleExpression} AS role
      FROM projects p
      JOIN users u ON u.id = p.user_id`;
}

function toProject(row: ProjectRow): Project {
  const template = row.template as TemplateId;
  return {
    id: row.id,
    title: row.title,
    template,
    settings: readDocumentSettings(row.settings, template, row.title),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    role: roleFromRow(row),
    ownerName: row.owner_name,
  };
}

function toSummary(row: ProjectRow): ProjectSummary {
  return {
    id: row.id,
    title: row.title,
    template: row.template as TemplateId,
    updatedAt: row.updated_at,
    role: roleFromRow(row),
    ownerName: row.owner_name,
  };
}

export interface InsertProjectInput {
  /** Identificador fixo (usado ao duplicar um projeto). */
  id?: string;
  userId: string;
  title: string;
  template: TemplateId;
  settings: DocumentSettings;
}

export function insertProject(db: DatabaseSync, input: InsertProjectInput): Project {
  const id = input.id ?? randomUUID();
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO projects (id, user_id, title, template, settings, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    id,
    input.userId,
    input.title,
    input.template,
    JSON.stringify(input.settings),
    now,
    now,
  );

  const owner = db
    .prepare('SELECT display_name FROM users WHERE id = ?')
    .get(input.userId) as { display_name: string } | undefined;

  return {
    id,
    title: input.title,
    template: input.template,
    settings: input.settings,
    createdAt: now,
    updatedAt: now,
    role: 'owner',
    ownerName: owner?.display_name ?? '',
  };
}

/**
 * Projetos do usuário: os próprios e os compartilhados com ele, com o papel
 * correspondente (`owner` ou o papel de membro).
 */
export function listProjects(db: DatabaseSync, userId: string): ProjectSummary[] {
  const rows = db
    .prepare(
      `${projectSelect(`CASE WHEN p.user_id = ? THEN 'owner' ELSE m.role END`)}
         LEFT JOIN project_members m ON m.project_id = p.id AND m.user_id = ?
        WHERE p.user_id = ? OR m.user_id IS NOT NULL
        ORDER BY p.updated_at DESC, p.title ASC`,
    )
    .all(userId, userId, userId) as unknown as ProjectRow[];

  return rows.map(toSummary);
}

/** Projetos de que o usuário é dono (usado ao remover a conta). */
export function listOwnedProjects(db: DatabaseSync, userId: string): ProjectSummary[] {
  const rows = db
    .prepare(
      `${projectSelect(`'owner'`)}
        WHERE p.user_id = ?
        ORDER BY p.updated_at DESC, p.title ASC`,
    )
    .all(userId) as unknown as ProjectRow[];
  return rows.map(toSummary);
}

/** Acesso do usuário ao projeto; `null` quando não é dono nem membro. */
export function findProjectAccess(
  db: DatabaseSync,
  id: string,
  userId: string,
): ProjectAccess | null {
  const rows = db
    .prepare(
      `${projectSelect(`CASE WHEN p.user_id = ? THEN 'owner' ELSE m.role END`)}
         LEFT JOIN project_members m ON m.project_id = p.id AND m.user_id = ?
        WHERE p.id = ? AND (p.user_id = ? OR m.user_id IS NOT NULL)`,
    )
    .all(userId, userId, id, userId) as unknown as ProjectRow[];

  const row = rows[0];
  if (!row) return null;
  return { project: toProject(row), role: roleFromRow(row) };
}

/**
 * Projeto sem contexto de usuário, para uso interno (compilação). O papel
 * retornado é o do dono.
 */
export function findProject(db: DatabaseSync, id: string): Project | null {
  const row = db
    .prepare(`${projectSelect(`'owner'`)} WHERE p.id = ?`)
    .get(id) as ProjectRow | undefined;
  return row ? toProject(row) : null;
}

export function updateProjectTitle(db: DatabaseSync, id: string, title: string): void {
  db.prepare('UPDATE projects SET title = ?, updated_at = ? WHERE id = ?').run(
    title,
    new Date().toISOString(),
    id,
  );
}

export function updateProjectSettings(
  db: DatabaseSync,
  id: string,
  settings: DocumentSettings,
): void {
  db.prepare('UPDATE projects SET settings = ?, template = ?, updated_at = ? WHERE id = ?').run(
    JSON.stringify(settings),
    settings.template,
    new Date().toISOString(),
    id,
  );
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
