/**
 * PDFs de referência anexados às entradas da bibliografia.
 *
 * Cada anexo é gravado em `DATA_DIR/projects/<id>/attachments/<bid>.pdf`.
 * Os metadados (nome original, tamanho e data) ficam nas colunas
 * `attachment_*` de `bib_entries`, gerenciadas pelo repositório de bibliografia.
 */
import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';

import { projectDataDir, type Config } from '../config.js';
import { setBibAttachment } from '../db/bib.js';

/** Limite máximo do PDF anexado (50 MB). */
export const MAX_ATTACHMENT_BYTES = 50 * 1024 * 1024;

const PDF_MAGIC = Buffer.from('%PDF', 'latin1');

/**
 * Valida a assinatura do PDF. A especificação permite que o cabeçalho
 * apareça nos primeiros 1024 bytes (alguns geradores incluem bytes iniciais).
 */
export function isPdfBuffer(buffer: Buffer): boolean {
  return buffer.subarray(0, 1024).includes(PDF_MAGIC);
}

/** Diretório de anexos de um projeto. */
export function projectAttachmentsDir(config: Config, projectId: string): string {
  return path.join(projectDataDir(config, projectId), 'attachments');
}

/**
 * Caminho absoluto do PDF de uma referência. O diretório é criado de forma
 * síncrona para que chamadores possam gravar no caminho imediatamente.
 */
export function attachmentFilePath(config: Config, projectId: string, bibId: string): string {
  const directory = projectAttachmentsDir(config, projectId);
  mkdirSync(directory, { recursive: true });
  return attachmentPath(config, projectId, bibId);
}

/** Caminho do PDF sem criar diretórios (leitura e remoção). */
function attachmentPath(config: Config, projectId: string, bibId: string): string {
  return path.join(projectAttachmentsDir(config, projectId), `${bibId}.pdf`);
}

/** Grava o PDF de forma atômica (arquivo temporário + rename). */
export async function saveAttachmentPdf(filePath: string, buffer: Buffer): Promise<void> {
  await mkdir(path.dirname(filePath), { recursive: true });
  const temporary = `${filePath}.${randomUUID()}.tmp`;
  try {
    await writeFile(temporary, buffer);
    await rename(temporary, filePath);
  } catch (error) {
    await rm(temporary, { force: true }).catch(() => undefined);
    throw error;
  }
}

/** Lê o PDF; devolve null quando o arquivo não existe mais. */
export async function readAttachmentPdf(filePath: string): Promise<Buffer | null> {
  try {
    return await readFile(filePath);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw error;
  }
}

/** Remove o PDF (idempotente). */
export async function removeAttachmentPdf(filePath: string): Promise<void> {
  await rm(filePath, { force: true });
}

/**
 * Remove o PDF e limpa os metadados. Usado pelo módulo de bibliografia ao
 * excluir uma referência (a remoção do projeto apaga o diretório inteiro).
 */
export async function deleteBibAttachment(
  db: DatabaseSync,
  config: Config,
  projectId: string,
  bibId: string,
): Promise<void> {
  await removeAttachmentPdf(attachmentPath(config, projectId, bibId)).catch(() => undefined);
  setBibAttachment(db, projectId, bibId, null);
}
