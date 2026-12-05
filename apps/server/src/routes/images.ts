import { randomUUID } from 'node:crypto';
import { access, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import type { FastifyInstance } from 'fastify';

import { projectImagesDir, type Config } from '../config.js';
import type { Guards } from '../auth/guard.js';
import {
  deleteImage,
  findImage,
  insertImage,
  listImages,
  toImageAsset,
  updateImage,
} from '../db/images.js';
import { pruneDeletedImageFiles } from '../history/retention.js';
import { HttpError, notFoundError, validationError } from '../http/errors.js';
import { imageUpdateSchema } from '../http/schemas.js';
import { parseInput } from '../http/validation.js';
import {
  captionFromFilename,
  detectImageType,
  imageFilePath,
  labelFromFilename,
  sanitizeFilename,
} from '../storage/image-files.js';
import { needsRasterPreview, pdfPreview } from '../storage/image-preview.js';
import { currentUser, loadProjectForUser } from './helpers.js';
import { t } from '@editmytex/shared';

export const MAX_IMAGE_BYTES = 15 * 1024 * 1024;

export interface ImagesRoutesDeps {
  db: DatabaseSync;
  config: Config;
  guards: Guards;
}

export function registerImagesRoutes(app: FastifyInstance, deps: ImagesRoutesDeps): void {
  const { db, config, guards } = deps;
  const authenticated = { preHandler: guards.requireUser };

  app.get('/api/projects/:id/images', authenticated, async (request) => {
    const user = currentUser(request);
    const { id } = request.params as { id: string };
    const { project } = loadProjectForUser(db, id, user);
    return { images: listImages(db, project.id).map(toImageAsset) };
  });

  app.post('/api/projects/:id/images', authenticated, async (request, reply) => {
    const user = currentUser(request);
    const { id } = request.params as { id: string };
    const { project } = loadProjectForUser(db, id, user, 'editor');

    const upload = await request.file();
    if (!upload) {
      throw validationError(t('Envie um arquivo no campo "file".'));
    }
    if (upload.fieldname !== 'file') {
      throw validationError(t('Envie o arquivo no campo "file".'));
    }

    const buffer = await upload.toBuffer();
    if (buffer.length === 0) {
      throw validationError(t('O arquivo enviado está vazio.'));
    }
    if (buffer.length > MAX_IMAGE_BYTES) {
      throw new HttpError(413, 'file_too_large', t('O arquivo excede o limite de 15 MB.'));
    }

    const detected = detectImageType(buffer);
    if (!detected) {
      throw new HttpError(
        400,
        'invalid_file_type',
        t('Envie um arquivo PNG, JPEG, SVG ou PDF.'),
      );
    }

    const filename = sanitizeFilename(upload.filename || 'arquivo');
    const imageId = randomUUID();
    const storedName = `${imageId}${detected.extension}`;
    const imagesDir = projectImagesDir(config, project.id);
    const filePath = path.join(imagesDir, storedName);

    await mkdir(imagesDir, { recursive: true });
    await writeFile(filePath, buffer);

    try {
      const image = insertImage(db, {
        id: imageId,
        projectId: project.id,
        filename,
        storedName,
        mimeType: detected.mimeType,
        defaultLabel: labelFromFilename(filename),
        defaultCaption: captionFromFilename(filename),
        size: buffer.length,
      });
      return reply.status(201).send({ image: toImageAsset(image) });
    } catch (error) {
      await rm(filePath, { force: true }).catch(() => undefined);
      throw error;
    }
  });

  app.patch('/api/projects/:id/images/:iid', authenticated, async (request) => {
    const user = currentUser(request);
    const { id, iid } = request.params as { id: string; iid: string };
    const { project } = loadProjectForUser(db, id, user, 'editor');
    const body = parseInput(imageUpdateSchema, request.body, t('Dados da imagem inválidos.'));

    const existing = findImage(db, project.id, iid);
    if (!existing) throw notFoundError(t('Imagem não encontrada.'));

    const image = updateImage(db, project.id, iid, body);
    return { image: toImageAsset(image ?? existing) };
  });

  app.delete('/api/projects/:id/images/:iid', authenticated, async (request, reply) => {
    const user = currentUser(request);
    const { id, iid } = request.params as { id: string; iid: string };
    const { project } = loadProjectForUser(db, id, user, 'editor');

    const existing = findImage(db, project.id, iid);
    if (!existing) throw notFoundError(t('Imagem não encontrada.'));

    // Exclusão lógica: o arquivo só sai do disco se nenhum ponto do histórico
    // retido (nem o conteúdo atual) o referenciar.
    deleteImage(db, project.id, iid);
    pruneDeletedImageFiles(db, config);

    return reply.status(204).send();
  });

  /**
   * Versão da imagem para exibir no navegador: PNG/JPEG/SVG saem como estão; PDF
   * sai como PNG da primeira página (o `<img>` não exibe PDF).
   */
  app.get('/api/projects/:id/images/:iid/preview', authenticated, async (request, reply) => {
    const user = currentUser(request);
    const { id, iid } = request.params as { id: string; iid: string };
    const { project } = loadProjectForUser(db, id, user);

    const image = findImage(db, project.id, iid);
    if (!image) throw notFoundError(t('Imagem não encontrada.'));

    const sourcePath = imageFilePath(config, project.id, image.storedName);
    let buffer: Buffer | null;
    let mimeType = image.mimeType;
    try {
      if (needsRasterPreview(image.mimeType)) {
        await access(sourcePath);
        buffer = await pdfPreview(config, project.id, image.id, sourcePath);
        mimeType = 'image/png';
      } else {
        buffer = await readFile(sourcePath);
      }
    } catch {
      throw notFoundError(t('Arquivo da imagem não encontrado.'));
    }
    if (!buffer) {
      throw new HttpError(
        422,
        'preview_failed',
        t('Não foi possível gerar a pré-visualização desta imagem.'),
      );
    }

    reply
      .header('Content-Type', mimeType)
      .header('Content-Length', buffer.length)
      .header('Cache-Control', 'private, max-age=3600');
    return reply.send(buffer);
  });

  app.get('/api/projects/:id/images/:iid/file', authenticated, async (request, reply) => {
    const user = currentUser(request);
    const { id, iid } = request.params as { id: string; iid: string };
    const { project } = loadProjectForUser(db, id, user);

    const image = findImage(db, project.id, iid);
    if (!image) throw notFoundError(t('Imagem não encontrada.'));

    let buffer: Buffer;
    try {
      buffer = await readFile(imageFilePath(config, project.id, image.storedName));
    } catch {
      throw notFoundError(t('Arquivo da imagem não encontrado.'));
    }

    const asciiName = image.filename.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_');
    reply
      .header('Content-Type', image.mimeType)
      .header(
        'Content-Disposition',
        `inline; filename="${asciiName}"; filename*=UTF-8''${encodeURIComponent(image.filename)}`,
      )
      .header('Content-Length', buffer.length)
      .header('Cache-Control', 'private, max-age=3600');

    return reply.send(buffer);
  });
}
