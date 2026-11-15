import type { DatabaseSync } from 'node:sqlite';

interface Migration {
  version: number;
  name: string;
  sql: string;
}

/**
 * Migrações versionadas. Cada entrada é aplicada uma única vez e registrada
 * em `schema_version`; nunca altere uma migração já publicada.
 */
const MIGRATIONS: Migration[] = [
  {
    version: 1,
    name: 'estrutura_inicial',
    sql: `
      CREATE TABLE users (
        id TEXT PRIMARY KEY,
        username TEXT NOT NULL UNIQUE,
        display_name TEXT NOT NULL,
        role TEXT NOT NULL CHECK (role IN ('admin', 'user')),
        password_hash TEXT NOT NULL,
        password_salt TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE sessions (
        token_hash TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        created_at TEXT NOT NULL,
        expires_at TEXT NOT NULL
      );
      CREATE INDEX idx_sessions_user_id ON sessions(user_id);

      CREATE TABLE projects (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        title TEXT NOT NULL,
        template TEXT NOT NULL,
        settings TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX idx_projects_user_id ON projects(user_id);

      CREATE TABLE chapters (
        id TEXT PRIMARY KEY,
        project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
        title TEXT NOT NULL,
        position INTEGER NOT NULL,
        included INTEGER NOT NULL DEFAULT 1 CHECK (included IN (0, 1)),
        content TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX idx_chapters_project_position ON chapters(project_id, position);

      CREATE TABLE images (
        id TEXT PRIMARY KEY,
        project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
        filename TEXT NOT NULL,
        stored_name TEXT NOT NULL,
        mime_type TEXT NOT NULL,
        default_label TEXT NOT NULL,
        default_caption TEXT NOT NULL,
        size INTEGER NOT NULL,
        created_at TEXT NOT NULL
      );
      CREATE INDEX idx_images_project_id ON images(project_id);

      CREATE TABLE bib_entries (
        id TEXT PRIMARY KEY,
        project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
        key TEXT NOT NULL,
        type TEXT NOT NULL,
        fields TEXT NOT NULL,
        created_at TEXT NOT NULL,
        UNIQUE (project_id, key)
      );
      CREATE INDEX idx_bib_entries_project_id ON bib_entries(project_id);

      CREATE TABLE compile_jobs (
        id TEXT PRIMARY KEY,
        project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
        status TEXT NOT NULL CHECK (status IN ('queued', 'running', 'success', 'error')),
        message TEXT,
        created_at TEXT NOT NULL,
        finished_at TEXT,
        pdf_path TEXT,
        log_path TEXT
      );
      CREATE INDEX idx_compile_jobs_project_status ON compile_jobs(project_id, status);
    `,
  },
];

/** Versão mais recente conhecida pelo código. */
export const LATEST_SCHEMA_VERSION = MIGRATIONS[MIGRATIONS.length - 1]?.version ?? 0;

function currentVersion(db: DatabaseSync): number {
  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_version (
      version INTEGER PRIMARY KEY,
      applied_at TEXT NOT NULL
    );
  `);
  const row = db.prepare('SELECT MAX(version) AS version FROM schema_version').get() as
    | { version: number | null }
    | undefined;
  return row?.version ?? 0;
}

/** Aplica as migrações pendentes, uma transação por versão. */
export function migrate(db: DatabaseSync): void {
  db.exec('PRAGMA foreign_keys = ON;');
  const applied = currentVersion(db);

  for (const migration of MIGRATIONS) {
    if (migration.version <= applied) continue;

    db.exec('BEGIN IMMEDIATE;');
    try {
      db.exec(migration.sql);
      db.prepare('INSERT INTO schema_version (version, applied_at) VALUES (?, ?)').run(
        migration.version,
        new Date().toISOString(),
      );
      db.exec('COMMIT;');
    } catch (error) {
      try {
        db.exec('ROLLBACK;');
      } catch {
        // Ignora erro de rollback; o erro da migração é o relevante.
      }
      throw new Error(`Falha ao aplicar a migração ${migration.version} (${migration.name}).`, {
        cause: error,
      });
    }
  }
}
