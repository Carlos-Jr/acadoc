import type { DatabaseSync } from 'node:sqlite';
import type { FastifyInstance } from 'fastify';
import { t, parseBibtex, toBibtex, type BibEntry, type BibEntryType } from '@editmytex/shared';

import type { Guards } from '../auth/guard.js';
import {
  deleteBibEntry,
  findBibEntry,
  findBibEntryByKey,
  insertBibEntry,
  listBibEntries,
  updateBibEntry,
} from '../db/bib.js';
import { withTransaction } from '../db/index.js';
import { HttpError, conflictError, notFoundError } from '../http/errors.js';
import {
  bibEntryInputSchema,
  bibEntryUpdateSchema,
  bibImportSchema,
} from '../http/schemas.js';
import { parseInput } from '../http/validation.js';
import { currentUser, loadProjectForUser } from './helpers.js';

function isUniqueViolation(error: unknown): boolean {
  return error instanceof Error && error.message.includes('UNIQUE constraint failed');
}

export interface BibRoutesDeps {
  db: DatabaseSync;
  guards: Guards;
}

export function registerBibRoutes(app: FastifyInstance, deps: BibRoutesDeps): void {
  const { db, guards } = deps;
  const authenticated = { preHandler: guards.requireUser };

  app.get('/api/projects/:id/bib', authenticated, async (request) => {
    const user = currentUser(request);
    const { id } = request.params as { id: string };
    const { project } = loadProjectForUser(db, id, user);
    return { entries: listBibEntries(db, project.id) };
  });

  app.post('/api/projects/:id/bib', authenticated, async (request, reply) => {
    const user = currentUser(request);
    const { id } = request.params as { id: string };
    const { project } = loadProjectForUser(db, id, user, 'editor');
    const body = parseInput(bibEntryInputSchema, request.body, t('Dados da referência inválidos.'));

    if (findBibEntryByKey(db, project.id, body.key)) {
      throw conflictError('duplicate_key', t('Já existe uma referência com essa chave.'));
    }

    try {
      const entry = insertBibEntry(db, {
        projectId: project.id,
        key: body.key,
        type: body.type as BibEntryType,
        fields: body.fields,
      });
      return reply.status(201).send({ entry });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw conflictError('duplicate_key', t('Já existe uma referência com essa chave.'));
      }
      throw error;
    }
  });

  app.patch('/api/projects/:id/bib/:bid', authenticated, async (request) => {
    const user = currentUser(request);
    const { id, bid } = request.params as { id: string; bid: string };
    const { project } = loadProjectForUser(db, id, user, 'editor');
    const body = parseInput(
      bibEntryUpdateSchema,
      request.body,
      t('Dados da referência inválidos.'),
    );

    const existing = findBibEntry(db, project.id, bid);
    if (!existing) throw notFoundError(t('Referência não encontrada.'));

    if (body.key !== undefined && body.key !== existing.key) {
      const duplicate = findBibEntryByKey(db, project.id, body.key);
      if (duplicate && duplicate.id !== bid) {
        throw conflictError('duplicate_key', t('Já existe uma referência com essa chave.'));
      }
    }

    try {
      const entry = updateBibEntry(db, project.id, bid, {
        key: body.key,
        type: body.type as BibEntryType | undefined,
        fields: body.fields,
      });
      if (!entry) throw notFoundError(t('Referência não encontrada.'));
      return { entry };
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw conflictError('duplicate_key', t('Já existe uma referência com essa chave.'));
      }
      throw error;
    }
  });

  app.delete('/api/projects/:id/bib/:bid', authenticated, async (request, reply) => {
    const user = currentUser(request);
    const { id, bid } = request.params as { id: string; bid: string };
    const { project } = loadProjectForUser(db, id, user, 'editor');

    const existing = findBibEntry(db, project.id, bid);
    if (!existing) throw notFoundError(t('Referência não encontrada.'));

    deleteBibEntry(db, project.id, bid);
    return reply.status(204).send();
  });

  app.post('/api/projects/:id/bib/import', authenticated, async (request) => {
    const user = currentUser(request);
    const { id } = request.params as { id: string };
    const { project } = loadProjectForUser(db, id, user, 'editor');
    const body = parseInput(bibImportSchema, request.body, t('Conteúdo BibTeX inválido.'));

    let outcome: ReturnType<typeof parseBibtex>;
    try {
      outcome = parseBibtex(body.bibtex);
    } catch {
      throw new HttpError(
        400,
        'invalid_bibtex',
        t('Não foi possível interpretar o conteúdo BibTeX.'),
      );
    }

    const imported: BibEntry[] = [];
    const skipped: { key: string; reason: string }[] = outcome.errors.map((error) => ({
      key: error.key ?? '',
      reason: error.message,
    }));

    withTransaction(db, () => {
      for (const entry of outcome.entries) {
        if (findBibEntryByKey(db, project.id, entry.key)) {
          skipped.push({ key: entry.key, reason: t('Chave já existente no projeto.') });
          continue;
        }
        const inserted = insertBibEntry(db, {
          projectId: project.id,
          key: entry.key,
          type: entry.type,
          fields: entry.fields,
        });
        imported.push(inserted);
      }
    });

    return { imported, skipped };
  });

  app.get('/api/projects/:id/bib/export', authenticated, async (request, reply) => {
    const user = currentUser(request);
    const { id } = request.params as { id: string };
    const { project } = loadProjectForUser(db, id, user);

    const entries = listBibEntries(db, project.id);

    reply
      .header('Content-Type', 'text/x-bibtex')
      .header('Content-Disposition', 'attachment; filename="referencias.bib"');

    return reply.send(toBibtex(entries));
  });
}
