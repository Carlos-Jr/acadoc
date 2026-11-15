import { rm } from 'node:fs/promises';
import type { DatabaseSync } from 'node:sqlite';
import type { FastifyInstance } from 'fastify';
import { DEFAULT_CHAPTERS, defaultSettings, type TemplateId } from '@acadoc/shared';

import { projectDataDir, type Config } from '../config.js';
import type { Guards } from '../auth/guard.js';
import { insertChapter } from '../db/chapters.js';
import { withTransaction } from '../db/index.js';
import {
  deleteProject,
  insertProject,
  listProjects,
  updateProjectSettings,
  updateProjectTitle,
} from '../db/projects.js';
import {
  createProjectSchema,
  documentSettingsSchema,
  updateProjectSchema,
} from '../http/schemas.js';
import { parseInput } from '../http/validation.js';
import { currentUser, initialChapterContent, requireOwnedProject } from './helpers.js';

export interface ProjectsRoutesDeps {
  db: DatabaseSync;
  config: Config;
  guards: Guards;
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
    const body = parseInput(createProjectSchema, request.body, 'Dados do projeto inválidos.');
    const template: TemplateId = body.template;
    const settings = defaultSettings(template, body.title);

    const project = withTransaction(db, () => {
      const created = insertProject(db, {
        userId: user.id,
        title: body.title,
        template,
        settings,
      });

      const chapterTitles = DEFAULT_CHAPTERS[template];
      chapterTitles.forEach((title, index) => {
        insertChapter(db, {
          projectId: created.id,
          title,
          position: index,
          content: initialChapterContent(title),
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
    const project = requireOwnedProject(db, id, user.id);
    return { project };
  });

  app.patch('/api/projects/:id', authenticated, async (request) => {
    const user = currentUser(request);
    const { id } = request.params as { id: string };
    const project = requireOwnedProject(db, id, user.id);
    const body = parseInput(updateProjectSchema, request.body, 'Dados do projeto inválidos.');

    if (body.title === undefined) return { project };
    const updated = updateProjectTitle(db, project.id, body.title);
    return { project: updated ?? project };
  });

  app.put('/api/projects/:id/settings', authenticated, async (request) => {
    const user = currentUser(request);
    const { id } = request.params as { id: string };
    const project = requireOwnedProject(db, id, user.id);
    const settings = parseInput(
      documentSettingsSchema,
      request.body,
      'Configurações do documento inválidas.',
    );

    const updated = updateProjectSettings(db, project.id, settings);
    return { project: updated ?? project };
  });

  app.delete('/api/projects/:id', authenticated, async (request, reply) => {
    const user = currentUser(request);
    const { id } = request.params as { id: string };
    const project = requireOwnedProject(db, id, user.id);

    deleteProject(db, project.id);
    await rm(projectDataDir(config, project.id), { recursive: true, force: true }).catch(
      () => undefined,
    );

    return reply.status(204).send();
  });
}
