import { randomUUID } from 'node:crypto';
import { copyFile, mkdir, rm } from 'node:fs/promises';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import type { FastifyInstance } from 'fastify';
import {
  t,
  defaultChapters,
  defaultSettings,
  type BibAttachment,
  type DocumentLanguage,
  type TemplateId,
} from '@editmytex/shared';

import { projectDataDir, projectImagesDir, type Config } from '../config.js';
import type { Guards } from '../auth/guard.js';
import { listAcronyms, insertAcronym } from '../db/acronyms.js';
import { insertBibEntry, listBibEntries } from '../db/bib.js';
import { insertChapter, listChapters } from '../db/chapters.js';
import { withTransaction } from '../db/index.js';
import { listImages } from '../db/images.js';
import {
  deleteProject,
  findProjectAccess,
  insertProject,
  listProjects,
  updateProjectSettings,
  updateProjectTitle,
} from '../db/projects.js';
import { applyDocumentSettings } from '../db/settings.js';
import {
  createProjectSchema,
  documentSettingsSchema,
  updateProjectSchema,
} from '../http/schemas.js';
import { parseInput } from '../http/validation.js';
import { imageFilePath } from '../storage/image-files.js';
import { attachmentFilePath } from '../storage/attachments.js';
import { remapImageIds } from '../utils/words.js';
import {
  chapterOutlineContent,
  currentUser,
  loadProjectForUser,
} from './helpers.js';

export interface ProjectsRoutesDeps {
  db: DatabaseSync;
  config: Config;
  guards: Guards;
}

function copyTitle(title: string): string {
  return `${title} (cópia)`;
}

export function registerProjectsRoutes(app: FastifyInstance, deps: ProjectsRoutesDeps): void {
  const { db, config, guards } = deps;
  const authenticated = { preHandler: guards.requireUser };

  app.get('/api/projects', authenticated, async (request) => {
    const user = currentUser(request);
    return { projects: listProjects(db, user.id) };
  });

  app.post('/api/projects', authenticated, async (request, reply) => {
    const user = currentUser(request);
    const body = parseInput(createProjectSchema, request.body, t('Dados do projeto inválidos.'));
    const template: TemplateId = body.template;
    const language: DocumentLanguage = body.language ?? 'pt-BR';
    const settings = defaultSettings(template, body.title, language);

    const project = withTransaction(db, () => {
      const created = insertProject(db, {
        userId: user.id,
        title: body.title,
        template,
        settings,
      });

      defaultChapters(template, language).forEach((title, index) => {
        insertChapter(db, {
          projectId: created.id,
          title,
          position: index,
          kind: 'chapter',
          content: chapterOutlineContent(template, title, language),
          included: true,
        });
      });

      return created;
    });

    return reply.status(201).send({ project });
  });

  app.get('/api/projects/:id', authenticated, async (request) => {
    const user = currentUser(request);
    const { id } = request.params as { id: string };
    const { project } = loadProjectForUser(db, id, user);
    return { project };
  });

  app.patch('/api/projects/:id', authenticated, async (request) => {
    const user = currentUser(request);
    const { id } = request.params as { id: string };
    const { project } = loadProjectForUser(db, id, user, 'editor');
    const body = parseInput(updateProjectSchema, request.body, t('Dados do projeto inválidos.'));

    if (body.title === undefined) return { project };
    updateProjectTitle(db, project.id, body.title);
    return { project: findProjectAccess(db, project.id, user.id)?.project ?? project };
  });

  app.put('/api/projects/:id/settings', authenticated, async (request) => {
    const user = currentUser(request);
    const { id } = request.params as { id: string };
    const { project } = loadProjectForUser(db, id, user, 'editor');
    const body = parseInput(
      documentSettingsSchema,
      request.body,
      t('Configurações do documento inválidas.'),
    );

    const settings = applyDocumentSettings(project.settings, body);
    updateProjectSettings(db, project.id, settings);
    return { project: findProjectAccess(db, project.id, user.id)?.project ?? project };
  });

  app.delete('/api/projects/:id', authenticated, async (request, reply) => {
    const user = currentUser(request);
    const { id } = request.params as { id: string };
    const { project } = loadProjectForUser(db, id, user, 'owner');

    deleteProject(db, project.id);
    await rm(projectDataDir(config, project.id), { recursive: true, force: true }).catch(
      () => undefined,
    );

    return reply.status(204).send();
  });

  app.post('/api/projects/:id/duplicate', authenticated, async (request, reply) => {
    const user = currentUser(request);
    const { id } = request.params as { id: string };
    const { project: source } = loadProjectForUser(db, id, user, 'editor');

    const chapters = listChapters(db, source.id);
    const images = listImages(db, source.id);
    const bib = listBibEntries(db, source.id);
    const acronyms = listAcronyms(db, source.id);
    const title = copyTitle(source.title);

    const newId = randomUUID();
    const imagesDir = projectImagesDir(config, newId);

    interface ImageCopy {
      id: string;
      storedName: string;
    }
    const imageCopies = new Map<string, ImageCopy>();
    const bibCopies: Array<{
      id: string;
      entry: (typeof bib)[number];
      attachment: BibAttachment | null;
    }> = [];

    // Arquivos primeiro: se algo falhar, o projeto novo nem chega ao banco.
    try {
      await mkdir(imagesDir, { recursive: true });
      for (const image of images) {
        const newImageId = randomUUID();
        const storedName = `${newImageId}${path.extname(image.storedName)}`;
        await copyFile(
          imageFilePath(config, source.id, image.storedName),
          path.join(imagesDir, storedName),
        );
        imageCopies.set(image.id, { id: newImageId, storedName });
      }

      for (const entry of bib) {
        const newEntryId = randomUUID();
        let attachment: BibAttachment | null = null;
        if (entry.attachment) {
          try {
            await mkdir(path.dirname(attachmentFilePath(config, newId, newEntryId)), {
              recursive: true,
            });
            await copyFile(
              attachmentFilePath(config, source.id, entry.id),
              attachmentFilePath(config, newId, newEntryId),
            );
            attachment = entry.attachment;
          } catch {
            // Sem o arquivo de origem, a cópia fica sem o anexo.
            attachment = null;
          }
        }
        bibCopies.push({ id: newEntryId, entry, attachment });
      }
    } catch (error) {
      await rm(projectDataDir(config, newId), { recursive: true, force: true }).catch(
        () => undefined,
      );
      throw error;
    }

    const settings = JSON.parse(JSON.stringify(source.settings)) as typeof source.settings;
    if (settings.info.title === source.title) settings.info.title = title;

    try {
      const created = withTransaction(db, () => {
        const project = insertProject(db, {
          id: newId,
          userId: user.id,
          title,
          template: source.template,
          settings,
        });

        const mapping = new Map<string, string>();
        for (const [oldId, copy] of imageCopies) mapping.set(oldId, copy.id);

        chapters.forEach((chapter, index) => {
          insertChapter(db, {
            projectId: newId,
            title: chapter.title,
            position: index,
            included: chapter.included,
            kind: chapter.kind,
            wordGoal: chapter.wordGoal,
            notes: chapter.notes,
            content: remapImageIds(chapter.content, mapping),
          });
        });

        const insertImage = db.prepare(
          `INSERT INTO images
             (id, project_id, filename, stored_name, mime_type, default_label,
              default_caption, size, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        );
        for (const image of images) {
          const copy = imageCopies.get(image.id);
          if (!copy) continue;
          insertImage.run(
            copy.id,
            newId,
            image.filename,
            copy.storedName,
            image.mimeType,
            image.defaultLabel,
            image.defaultCaption,
            image.size,
            new Date().toISOString(),
          );
        }

        for (const { id: entryId, entry, attachment } of bibCopies) {
          insertBibEntry(db, {
            id: entryId,
            projectId: newId,
            key: entry.key,
            type: entry.type,
            fields: entry.fields,
            attachment,
          });
        }

        for (const acronym of acronyms) {
          insertAcronym(db, {
            projectId: newId,
            key: acronym.key,
            long: acronym.long,
          });
        }

        return project;
      });

      return reply.status(201).send({ project: created });
    } catch (error) {
      await rm(projectDataDir(config, newId), { recursive: true, force: true }).catch(
        () => undefined,
      );
      throw error;
    }
  });
}
