import type { DatabaseSync } from 'node:sqlite';
import type { ImageAsset } from '@editmytex/shared';

interface ImageRow {
  id: string;
  project_id: string;
  filename: string;
  stored_name: string;
  mime_type: string;
  default_label: string;
  default_caption: string;
  size: number;
  created_at: string;
  deleted_at: string | null;
}

/** Imagem com o nome do arquivo no disco (não exposto pela API). */
export interface ImageRecord extends ImageAsset {
  storedName: string;
  /** Exclusão lógica: some da API, mas o arquivo pode ser usado pelo histórico. */
  deletedAt: string | null;
}

const IMAGE_COLUMNS =
  'id, project_id, filename, stored_name, mime_type, default_label, default_caption, size, created_at, deleted_at';

function toRecord(row: ImageRow): ImageRecord {
  return {
    id: row.id,
    projectId: row.project_id,
    filename: row.filename,
    storedName: row.stored_name,
    mimeType: row.mime_type,
    defaultLabel: row.default_label,
    defaultCaption: row.default_caption,
    size: Number(row.size),
    createdAt: row.created_at,
    deletedAt: row.deleted_at,
  };
}

/** Converte para o formato público do contrato (sem o nome armazenado). */
export function toImageAsset(image: ImageRecord): ImageAsset {
  return {
    id: image.id,
    projectId: image.projectId,
    filename: image.filename,
    mimeType: image.mimeType,
    defaultLabel: image.defaultLabel,
    defaultCaption: image.defaultCaption,
    size: image.size,
    createdAt: image.createdAt,
  };
}

export function listImages(db: DatabaseSync, projectId: string): ImageRecord[] {
  const rows = db
    .prepare(
      `SELECT ${IMAGE_COLUMNS} FROM images
        WHERE project_id = ? AND deleted_at IS NULL
        ORDER BY created_at ASC, filename ASC`,
    )
    .all(projectId) as unknown as ImageRow[];
  return rows.map(toRecord);
}

/** Imagem visível na API (excluídas logicamente não são encontradas). */
export function findImage(
  db: DatabaseSync,
  projectId: string,
  id: string,
): ImageRecord | null {
  const row = db
    .prepare(
      `SELECT ${IMAGE_COLUMNS} FROM images
        WHERE project_id = ? AND id = ? AND deleted_at IS NULL`,
    )
    .get(projectId, id) as ImageRow | undefined;
  return row ? toRecord(row) : null;
}

/**
 * Imagem pelo identificador, inclusive excluída logicamente. Usada pelo fork,
 * que precisa dos arquivos referenciados por um ponto do histórico.
 */
export function findImageRecord(
  db: DatabaseSync,
  projectId: string,
  id: string,
): ImageRecord | null {
  const row = db
    .prepare(`SELECT ${IMAGE_COLUMNS} FROM images WHERE project_id = ? AND id = ?`)
    .get(projectId, id) as ImageRow | undefined;
  return row ? toRecord(row) : null;
}

export interface InsertImageInput {
  id: string;
  projectId: string;
  filename: string;
  storedName: string;
  mimeType: string;
  defaultLabel: string;
  defaultCaption: string;
  size: number;
}

export function insertImage(db: DatabaseSync, input: InsertImageInput): ImageRecord {
  const createdAt = new Date().toISOString();
  db.prepare(
    `INSERT INTO images
       (id, project_id, filename, stored_name, mime_type, default_label, default_caption, size, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    input.id,
    input.projectId,
    input.filename,
    input.storedName,
    input.mimeType,
    input.defaultLabel,
    input.defaultCaption,
    input.size,
    createdAt,
  );

  return {
    id: input.id,
    projectId: input.projectId,
    filename: input.filename,
    storedName: input.storedName,
    mimeType: input.mimeType,
    defaultLabel: input.defaultLabel,
    defaultCaption: input.defaultCaption,
    size: input.size,
    createdAt,
    deletedAt: null,
  };
}

export interface UpdateImageInput {
  filename?: string;
  defaultLabel?: string;
  defaultCaption?: string;
}

export function updateImage(
  db: DatabaseSync,
  projectId: string,
  id: string,
  patch: UpdateImageInput,
): ImageRecord | null {
  const assignments: string[] = [];
  const values: Array<string | number> = [];

  if (patch.filename !== undefined) {
    assignments.push('filename = ?');
    values.push(patch.filename);
  }
  if (patch.defaultLabel !== undefined) {
    assignments.push('default_label = ?');
    values.push(patch.defaultLabel);
  }
  if (patch.defaultCaption !== undefined) {
    assignments.push('default_caption = ?');
    values.push(patch.defaultCaption);
  }

  if (assignments.length > 0) {
    db.prepare(
      `UPDATE images SET ${assignments.join(', ')} WHERE project_id = ? AND id = ?`,
    ).run(...values, projectId, id);
  }
  return findImage(db, projectId, id);
}

/**
 * Exclusão lógica: a imagem some da API, mas o arquivo continua disponível
 * enquanto algum ponto retido do histórico a referenciar. A poda remove os
 * arquivos e registros órfãos.
 */
export function deleteImage(db: DatabaseSync, projectId: string, id: string): boolean {
  const result = db
    .prepare(
      `UPDATE images SET deleted_at = ?
        WHERE project_id = ? AND id = ? AND deleted_at IS NULL`,
    )
    .run(new Date().toISOString(), projectId, id);
  return Number(result.changes) > 0;
}
