import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import type { DatabaseSync } from 'node:sqlite';
import type { CompileErrorDetails, CompileJob, CompileMode, CompileStatus } from '@editmytex/shared';

/** Modo dos jobs gravados antes da coluna `mode` existir. */
export const DEFAULT_COMPILE_MODE: CompileMode = 'full';

export function isCompileMode(value: unknown): value is CompileMode {
  return value === 'full' || value === 'draft';
}

interface CompileJobRow {
  id: string;
  project_id: string;
  status: string;
  mode: string | null;
  message: string | null;
  created_at: string;
  finished_at: string | null;
  pdf_path: string | null;
  log_path: string | null;
  details: string | null;
}

/** Tarefa de compilação com os caminhos internos do build. */
export interface CompileJobRecord extends CompileJob {
  pdfPath: string | null;
  logPath: string | null;
  details: CompileErrorDetails | null;
}

const JOB_COLUMNS =
  'id, project_id, status, mode, message, created_at, finished_at, pdf_path, log_path, details';

function toRecord(row: CompileJobRow): CompileJobRecord {
  return {
    id: row.id,
    projectId: row.project_id,
    status: row.status as CompileStatus,
    mode: isCompileMode(row.mode) ? row.mode : DEFAULT_COMPILE_MODE,
    message: row.message,
    createdAt: row.created_at,
    finishedAt: row.finished_at,
    pdfPath: row.pdf_path,
    logPath: row.log_path,
    details: parseDetails(row.details),
  };
}

/** Detalhes gravados como JSON; um valor ilegível vira `null`. */
function parseDetails(raw: string | null): CompileErrorDetails | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as unknown;
    return value && typeof value === 'object' ? (value as CompileErrorDetails) : null;
  } catch {
    return null;
  }
}

/** Remove os caminhos internos antes de devolver o job pela API. */
export function toCompileJob(job: CompileJobRecord): CompileJob {
  return {
    id: job.id,
    projectId: job.projectId,
    status: job.status,
    mode: job.mode,
    message: job.message,
    createdAt: job.createdAt,
    finishedAt: job.finishedAt,
    details: job.status === 'error' ? job.details ?? null : null,
    logAvailable: job.status === 'error' && Boolean(job.logPath && existsSync(job.logPath)),
  };
}

export function insertCompileJob(
  db: DatabaseSync,
  input: { projectId: string; status?: CompileStatus; mode?: CompileMode },
): CompileJobRecord {
  const id = randomUUID();
  const status = input.status ?? 'queued';
  const mode = input.mode ?? DEFAULT_COMPILE_MODE;
  const createdAt = new Date().toISOString();
  db.prepare(
    `INSERT INTO compile_jobs (id, project_id, status, mode, message, created_at, finished_at)
     VALUES (?, ?, ?, ?, NULL, ?, NULL)`,
  ).run(id, input.projectId, status, mode, createdAt);

  return {
    id,
    projectId: input.projectId,
    status,
    mode,
    message: null,
    createdAt,
    finishedAt: null,
    pdfPath: null,
    logPath: null,
    details: null,
  };
}

export function findCompileJob(
  db: DatabaseSync,
  projectId: string,
  id: string,
): CompileJobRecord | null {
  const row = db
    .prepare(`SELECT ${JOB_COLUMNS} FROM compile_jobs WHERE project_id = ? AND id = ?`)
    .get(projectId, id) as CompileJobRow | undefined;
  return row ? toRecord(row) : null;
}

/** Job queued/running do projeto, se houver (garante 1 compilação por vez). */
export function findActiveCompileJob(
  db: DatabaseSync,
  projectId: string,
): CompileJobRecord | null {
  const row = db
    .prepare(
      `SELECT ${JOB_COLUMNS} FROM compile_jobs
        WHERE project_id = ? AND status IN ('queued', 'running')
        ORDER BY created_at ASC
        LIMIT 1`,
    )
    .get(projectId) as CompileJobRow | undefined;
  return row ? toRecord(row) : null;
}

export interface UpdateCompileJobInput {
  status?: CompileStatus;
  message?: string | null;
  finishedAt?: string | null;
  pdfPath?: string | null;
  logPath?: string | null;
  details?: CompileErrorDetails | null;
}

/** Mensagem exibida quando o servidor é reiniciado com compilações pendentes. */
export const INTERRUPTED_JOB_MESSAGE = 'A geração foi interrompida. Tente novamente.';

/**
 * Na inicialização, jobs `queued`/`running` não têm mais processo dono:
 * viram `error` para que o usuário possa gerar o PDF novamente.
 */
export function failInterruptedCompileJobs(db: DatabaseSync): number {
  const result = db
    .prepare(
      `UPDATE compile_jobs
          SET status = 'error', message = ?, finished_at = ?
        WHERE status IN ('queued', 'running')`,
    )
    .run(INTERRUPTED_JOB_MESSAGE, new Date().toISOString());
  return Number(result.changes);
}


export function updateCompileJob(
  db: DatabaseSync,
  id: string,
  patch: UpdateCompileJobInput,
): CompileJobRecord | null {
  const assignments: string[] = [];
  const values: Array<string | null> = [];

  if (patch.status !== undefined) {
    assignments.push('status = ?');
    values.push(patch.status);
  }
  if (patch.message !== undefined) {
    assignments.push('message = ?');
    values.push(patch.message);
  }
  if (patch.finishedAt !== undefined) {
    assignments.push('finished_at = ?');
    values.push(patch.finishedAt);
  }
  if (patch.pdfPath !== undefined) {
    assignments.push('pdf_path = ?');
    values.push(patch.pdfPath);
  }
  if (patch.logPath !== undefined) {
    assignments.push('log_path = ?');
    values.push(patch.logPath);
  }
  if (patch.details !== undefined) {
    assignments.push('details = ?');
    values.push(patch.details ? JSON.stringify(patch.details) : null);
  }

  if (assignments.length > 0) {
    db.prepare(`UPDATE compile_jobs SET ${assignments.join(', ')} WHERE id = ?`).run(
      ...values,
      id,
    );
  }

  const row = db
    .prepare(`SELECT ${JOB_COLUMNS} FROM compile_jobs WHERE id = ?`)
    .get(id) as CompileJobRow | undefined;
  return row ? toRecord(row) : null;
}

/** Compilação mais recente do projeto (qualquer situação). */
export function findLatestCompileJob(
  db: DatabaseSync,
  projectId: string,
): CompileJobRecord | null {
  const row = db
    .prepare(
      `SELECT ${JOB_COLUMNS} FROM compile_jobs
        WHERE project_id = ?
        ORDER BY created_at DESC
        LIMIT 1`,
    )
    .get(projectId) as CompileJobRow | undefined;
  return row ? toRecord(row) : null;
}
