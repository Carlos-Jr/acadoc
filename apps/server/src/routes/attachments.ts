/**
 * Anexos PDF das referências (PUT/GET/DELETE /bib/:bid/attachment).
 *
 * Permissões: revisor e acima podem abrir o PDF; enviar ou remover exige
 * editor ou dono. A autorização vem do helper compartilhado das rotas.
 */
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import type { FastifyInstance } from 'fastify';

import type { Config } from '../config.js';
import type { Guards } from '../auth/guard.js';
import { findBibEntry, setBibAttachment } from '../db/bib.js';
import { discardBibAttachmentIfUnreferenced } from '../history/attachments.js';
import { HttpError, notFoundError, validationError } from '../http/errors.js';
import { sanitizeFilename } from '../storage/image-files.js';
import {
  MAX_ATTACHMENT_BYTES,
  attachmentFilePath,
  deleteBibAttachment,
  isPdfBuffer,
  readAttachmentPdf,
  saveAttachmentPdf,
  removeAttachmentPdf,
} from '../storage/attachments.js';
import { currentUser, loadProjectForUser } from './helpers.js';
import { t } from '@editmytex/shared';

function isFileTooLarge(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    (error as { code?: string }).code === 'FST_REQ_FILE_TOO_LARGE'
  );
}

function tooLargeError(): HttpError {
  return new HttpError(413, 'file_too_large', t('O arquivo excede o limite de 50 MB.'));
}

/** Nome exibido no anexo: sempre com extensão .pdf. */
function attachmentName(original: string | undefined, fallbackKey: string): string {
  const sanitized = sanitizeFilename(original?.trim() || `${fallbackKey}.pdf`);
  const base = path.parse(sanitized).name.trim() || fallbackKey;
  return `${base}.pdf`;
}

function asciiHeaderName(filename: string): string {
  return filename.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_');
}

export interface AttachmentRoutesDeps {
  db: DatabaseSync;
  config: Config;
  guards: Guards;
}

export function registerAttachmentRoutes(app: FastifyInstance, deps: AttachmentRoutesDeps): void {
  const { db, config, guards } = deps;
  const authenticated = { preHandler: guards.requireUser };

  app.put('/api/projects/:id/bib/:bid/attachment', authenticated, async (request) => {
    const user = currentUser(request);
    const { id, bid } = request.params as { id: string; bid: string };
    const { project } = loadProjectForUser(db, id, user, 'editor');

    const entry = findBibEntry(db, project.id, bid);
    if (!entry) throw notFoundError(t('Referência não encontrada.'));

    let upload;
    try {
      upload = await request.file({
        limits: { fileSize: MAX_ATTACHMENT_BYTES, files: 1, fields: 10 },
      });
    } catch (error) {
      if (isFileTooLarge(error)) throw tooLargeError();
      throw error;
    }

    if (!upload || upload.fieldname !== 'file') {
      throw validationError(t('Envie um arquivo PDF no campo "file".'));
    }

    let buffer: Buffer;
    try {
      buffer = await upload.toBuffer();
    } catch (error) {
      if (isFileTooLarge(error)) throw tooLargeError();
      throw error;
    }

    if (buffer.length === 0) throw validationError(t('O arquivo enviado está vazio.'));
    if (buffer.length > MAX_ATTACHMENT_BYTES) throw tooLargeError();
    if (!isPdfBuffer(buffer)) {
      throw new HttpError(400, 'invalid_file_type', t('Envie um arquivo PDF válido.'));
    }

    const attachment = {
      filename: attachmentName(upload.filename, entry.key),
      size: buffer.length,
      uploadedAt: new Date().toISOString(),
    };
    const filePath = attachmentFilePath(config, project.id, entry.id);

    await saveAttachmentPdf(filePath, buffer);
    try {
      const updated = setBibAttachment(db, project.id, entry.id, attachment);
      return { entry: updated ?? entry };
    } catch (error) {
      await removeAttachmentPdf(filePath).catch(() => undefined);
      throw error;
    }
  });

  app.get('/api/projects/:id/bib/:bid/attachment', authenticated, async (request, reply) => {
    const user = currentUser(request);
    const { id, bid } = request.params as { id: string; bid: string };
    const { project } = loadProjectForUser(db, id, user, 'reviewer');

    const entry = findBibEntry(db, project.id, bid);
    if (!entry) throw notFoundError(t('Referência não encontrada.'));

    const attachment = entry.attachment;
    if (!attachment) throw notFoundError(t('Esta referência não tem arquivo PDF anexado.'));

    const buffer = await readAttachmentPdf(attachmentFilePath(config, project.id, entry.id));
    if (!buffer) throw notFoundError(t('O arquivo anexado não foi encontrado.'));

    reply
      .header('Content-Type', 'application/pdf')
      .header(
        'Content-Disposition',
        `inline; filename="${asciiHeaderName(attachment.filename)}"; ` +
          `filename*=UTF-8''${encodeURIComponent(attachment.filename)}`,
      )
      .header('Content-Length', String(buffer.length))
      .header('X-Content-Type-Options', 'nosniff')
      .header('Cache-Control', 'private, max-age=3600');

    return reply.send(buffer);
  });

  app.delete('/api/projects/:id/bib/:bid/attachment', authenticated, async (request) => {
    const user = currentUser(request);
    const { id, bid } = request.params as { id: string; bid: string };
    const { project } = loadProjectForUser(db, id, user, 'editor');

    const entry = findBibEntry(db, project.id, bid);
    if (!entry) throw notFoundError(t('Referência não encontrada.'));

    await deleteBibAttachment(db, config, project.id, entry.id);
    return { entry: findBibEntry(db, project.id, entry.id) ?? { ...entry, attachment: null } };
  });

  // Excluir a referência apaga o PDF anexado — a menos que um ponto do
  // histórico ainda o referencie (aí o arquivo é mantido para a restauração).
  // O hook observa a rota de exclusão da bibliografia (registrada em outro
  // módulo) sem acoplá-la a esta.
  app.addHook('onResponse', async (request, reply) => {
    if (request.method !== 'DELETE') return;
    if (request.routeOptions?.url !== '/api/projects/:id/bib/:bid') return;
    if (reply.statusCode >= 400) return;

    const { id, bid } = request.params as { id?: string; bid?: string };
    if (!id || !bid) return;
    discardBibAttachmentIfUnreferenced(db, config, id, bid);
  });
}
