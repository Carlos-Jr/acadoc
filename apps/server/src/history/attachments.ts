/**
 * Retenção dos PDFs anexados às referências.
 *
 * O arquivo de cada anexo é `DATA_DIR/projects/<projeto>/attachments/<bid>.pdf`.
 * Como nos pontos do histórico a bibliografia guarda os metadados do anexo, o
 * arquivo precisa continuar no disco enquanto algum ponto retido referenciar a
 * entrada — só assim restaurar um ponto ou derivar um projeto devolve o PDF.
 */
import { existsSync, readdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';

import type { Config } from '../config.js';
import { projectAttachmentsDir } from '../storage/attachments.js';
import { readBib, readTree } from './tree.js';

interface TreeRefRow {
  tree_hash: string;
}

function commitTreeHashes(db: DatabaseSync, projectId: string): string[] {
  const rows = db
    .prepare('SELECT tree_hash FROM commits WHERE project_id = ?')
    .all(projectId) as unknown as TreeRefRow[];
  return rows.map((row) => row.tree_hash);
}

/**
 * Identificadores de referências cujo PDF ainda é necessário: as que têm anexo
 * no estado atual e as que têm anexo em algum ponto do histórico.
 */
export function referencedBibAttachments(
  db: DatabaseSync,
  projectId: string,
): Set<string> {
  const ids = new Set<string>();

  const current = db
    .prepare(
      `SELECT id FROM bib_entries
        WHERE project_id = ? AND attachment_filename IS NOT NULL`,
    )
    .all(projectId) as unknown as { id: string }[];
  for (const row of current) ids.add(row.id);

  for (const hash of commitTreeHashes(db, projectId)) {
    const tree = readTree(db, hash);
    if (!tree) continue;
    const bib = readBib(db, tree.bibHash);
    if (!bib) continue;
    for (const entry of bib) {
      if (entry.attachment && entry.id) ids.add(entry.id);
    }
  }

  return ids;
}

/** Caminho do anexo (sem criar diretórios). */
function attachmentPath(config: Config, projectId: string, bibId: string): string {
  return path.join(projectAttachmentsDir(config, projectId), `${bibId}.pdf`);
}

/** O PDF ainda é necessário para algum ponto do histórico? */
export function isBibAttachmentReferenced(
  db: DatabaseSync,
  projectId: string,
  bibId: string,
): boolean {
  if (!bibId) return false;

  for (const hash of commitTreeHashes(db, projectId)) {
    const tree = readTree(db, hash);
    if (!tree) continue;
    const bib = readBib(db, tree.bibHash);
    if (!bib) continue;
    if (bib.some((entry) => entry.id === bibId && entry.attachment)) return true;
  }
  return false;
}

/**
 * Descarta o PDF de uma referência excluída, a menos que um ponto do histórico
 * ainda o referencie. Idempotente.
 */
export function discardBibAttachmentIfUnreferenced(
  db: DatabaseSync,
  config: Config,
  projectId: string,
  bibId: string,
): boolean {
  if (isBibAttachmentReferenced(db, projectId, bibId)) return false;

  const file = attachmentPath(config, projectId, bibId);
  if (!existsSync(file)) return false;
  try {
    rmSync(file, { force: true });
    return true;
  } catch {
    return false;
  }
}

/**
 * Remove os PDFs que nenhum estado atual nem ponto retido referencia (por
 * exemplo, o anexo de uma referência excluída cujo ponto já foi podado).
 */
export function pruneOrphanAttachments(db: DatabaseSync, config: Config): number {
  const projects = db.prepare('SELECT id FROM projects').all() as unknown as { id: string }[];
  let removed = 0;

  for (const project of projects) {
    const directory = projectAttachmentsDir(config, project.id);
    let files: string[];
    try {
      files = readdirSync(directory);
    } catch {
      continue;
    }

    const keep = referencedBibAttachments(db, project.id);
    for (const file of files) {
      if (!file.endsWith('.pdf')) continue;
      const bibId = file.slice(0, -'.pdf'.length);
      if (keep.has(bibId)) continue;
      try {
        rmSync(path.join(directory, file), { force: true });
        removed += 1;
      } catch {
        // Se o arquivo não puder ser removido, a próxima poda tenta de novo.
      }
    }
  }

  return removed;
}
