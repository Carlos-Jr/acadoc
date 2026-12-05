import { randomUUID } from 'node:crypto';
import { mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import type { FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BibEntry, Project } from '@editmytex/shared';

import { buildApp } from '../src/app.js';
import { ensureAdmin } from '../src/auth/admin.js';
import { createGuards } from '../src/auth/guard.js';
import { loadConfig, type Config } from '../src/config.js';
import { migrate, openDatabase } from '../src/db/index.js';
import { registerAttachmentRoutes } from '../src/routes/attachments.js';
import {
  buildMultipart,
  createProject,
  createUserViaAdmin,
  login,
  loginAs,
  sessionCookie,
} from './helpers.js';

interface Context {
  app: FastifyInstance;
  db: DatabaseSync;
  config: Config;
  dataDir: string;
  close: () => Promise<void>;
}

const PDF = Buffer.from(
  '%PDF-1.4\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n' +
    '2 0 obj\n<< /Type /Pages /Count 0 >>\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF\n',
  'latin1',
);

async function createContext(): Promise<Context> {
  const dataDir = await mkdtemp(path.join(tmpdir(), 'editmytex-attachments-'));
  const config = loadConfig({
    NODE_ENV: 'test',
    DATA_DIR: dataDir,
    ADMIN_USERNAME: 'admin',
    ADMIN_PASSWORD: 'admin1234',
    PORT: '0',
  } as NodeJS.ProcessEnv);

  const db = openDatabase(path.join(dataDir, 'editmytex.db'));
  migrate(db);
  await ensureAdmin(db, config);

  const app = await buildApp({ config, db });
  if (!app.hasRoute({ method: 'PUT', url: '/api/projects/:id/bib/:bid/attachment' })) {
    registerAttachmentRoutes(app, {
      db,
      config,
      guards: createGuards(db, config),
    });
  }
  await app.ready();

  return {
    app,
    db,
    config,
    dataDir,
    close: async () => {
      await app.close();
      db.close();
      await rm(dataDir, { recursive: true, force: true });
    },
  };
}

function addMember(db: DatabaseSync, projectId: string, userId: string, role: string): void {
  db.prepare(
    'INSERT INTO project_members (project_id, user_id, role, created_at) VALUES (?, ?, ?, ?)',
  ).run(projectId, userId, role, new Date().toISOString());
}

async function createBibEntry(
  app: FastifyInstance,
  cookie: string,
  projectId: string,
): Promise<BibEntry> {
  const response = await app.inject({
    method: 'POST',
    url: `/api/projects/${projectId}/bib`,
    headers: { cookie },
    payload: {
      key: 'estudo2024',
      type: 'article',
      fields: { author: 'Silva, Ana', title: 'Estudo', year: '2024' },
    },
  });
  if (response.statusCode !== 201) {
    throw new Error(`Falha ao criar referência: ${response.statusCode} ${response.body}`);
  }
  return response.json<{ entry: BibEntry }>().entry;
}

async function uploadPdf(
  app: FastifyInstance,
  cookie: string,
  projectId: string,
  bibId: string,
  data: Buffer,
  filename = 'estudo.pdf',
) {
  const multipart = buildMultipart({ filename, contentType: 'application/pdf', data });
  return app.inject({
    method: 'PUT',
    url: `/api/projects/${projectId}/bib/${bibId}/attachment`,
    headers: { cookie, ...multipart.headers },
    payload: multipart.payload,
  });
}

describe('anexos PDF da bibliografia', () => {
  let context: Context;

  beforeEach(async () => {
    context = await createContext();
  });

  afterEach(async () => {
    await context.close();
  });

  it('envia, serve inline e remove o PDF da referência', async () => {
    const { cookie } = await login(context.app);
    const project = await createProject(context.app, cookie);
    const entry = await createBibEntry(context.app, cookie, project.id);

    const upload = await uploadPdf(context.app, cookie, project.id, entry.id, PDF);
    expect(upload.statusCode).toBe(200);
    const updated = upload.json<{ entry: BibEntry }>().entry;
    expect(updated.attachment).toMatchObject({
      filename: 'estudo.pdf',
      size: PDF.length,
    });
    expect(updated.attachment?.uploadedAt).toBeTruthy();

    const stored = await readFile(
      path.join(context.dataDir, 'projects', project.id, 'attachments', `${entry.id}.pdf`),
    );
    expect(stored.equals(PDF)).toBe(true);

    const download = await context.app.inject({
      method: 'GET',
      url: `/api/projects/${project.id}/bib/${entry.id}/attachment`,
      headers: { cookie },
    });
    expect(download.statusCode).toBe(200);
    expect(download.headers['content-type']).toBe('application/pdf');
    expect(String(download.headers['content-disposition'])).toMatch(/^inline;/);
    expect(String(download.headers['content-disposition'])).toContain('filename="estudo.pdf"');
    expect(download.rawPayload.equals(PDF)).toBe(true);

    const removed = await context.app.inject({
      method: 'DELETE',
      url: `/api/projects/${project.id}/bib/${entry.id}/attachment`,
      headers: { cookie },
    });
    expect(removed.statusCode).toBe(200);
    expect(removed.json<{ entry: BibEntry }>().entry.attachment).toBeNull();

    const after = await context.app.inject({
      method: 'GET',
      url: `/api/projects/${project.id}/bib/${entry.id}/attachment`,
      headers: { cookie },
    });
    expect(after.statusCode).toBe(404);
    await expect(
      stat(path.join(context.dataDir, 'projects', project.id, 'attachments', `${entry.id}.pdf`)),
    ).rejects.toMatchObject({ code: 'ENOENT' });
  });

  it('remove o PDF quando a referência é excluída', async () => {
    const { cookie } = await login(context.app);
    const project = await createProject(context.app, cookie);
    const entry = await createBibEntry(context.app, cookie, project.id);
    await uploadPdf(context.app, cookie, project.id, entry.id, PDF);

    const removal = await context.app.inject({
      method: 'DELETE',
      url: `/api/projects/${project.id}/bib/${entry.id}`,
      headers: { cookie },
    });
    expect(removal.statusCode).toBe(204);

    await vi.waitFor(async () => {
      await expect(
        stat(path.join(context.dataDir, 'projects', project.id, 'attachments', `${entry.id}.pdf`)),
      ).rejects.toMatchObject({ code: 'ENOENT' });
    });
  });

  it('rejeita arquivo que não é PDF', async () => {
    const { cookie } = await login(context.app);
    const project = await createProject(context.app, cookie);
    const entry = await createBibEntry(context.app, cookie, project.id);

    const response = await uploadPdf(
      context.app,
      cookie,
      project.id,
      entry.id,
      Buffer.from('isto não é um pdf'),
      'texto.pdf',
    );
    expect(response.statusCode).toBe(400);
    expect(response.json()).toMatchObject({ error: 'invalid_file_type' });
  });

  it('respeita o limite de 50 MB', async () => {
    const { cookie } = await login(context.app);
    const project = await createProject(context.app, cookie);
    const entry = await createBibEntry(context.app, cookie, project.id);

    const oversized = Buffer.alloc(50 * 1024 * 1024 + 2, 0x20);
    PDF.copy(oversized, 0);

    const response = await uploadPdf(
      context.app,
      cookie,
      project.id,
      entry.id,
      oversized,
      'gigante.pdf',
    );
    expect(response.statusCode).toBe(413);
    expect(response.json()).toMatchObject({ error: 'file_too_large' });
  }, 60_000);

  it('permite leitura pelo revisor, mas não envio nem remoção', async () => {
    const { cookie } = await login(context.app);
    const project = await createProject(context.app, cookie);
    const entry = await createBibEntry(context.app, cookie, project.id);
    await uploadPdf(context.app, cookie, project.id, entry.id, PDF);

    const reviewer = await createUserViaAdmin(context.app, cookie, {
      username: 'revisor',
      password: 'revisor123',
      displayName: 'Revisor',
    });
    addMember(context.db, project.id, reviewer.id, 'reviewer');
    const reviewerCookie = await loginAs(context.app, 'revisor', 'revisor123');

    const download = await context.app.inject({
      method: 'GET',
      url: `/api/projects/${project.id}/bib/${entry.id}/attachment`,
      headers: { cookie: reviewerCookie },
    });
    expect(download.statusCode).toBe(200);
    expect(download.rawPayload.equals(PDF)).toBe(true);

    const forbiddenUpload = await uploadPdf(
      context.app,
      reviewerCookie,
      project.id,
      entry.id,
      PDF,
    );
    expect(forbiddenUpload.statusCode).toBe(403);

    const forbiddenDelete = await context.app.inject({
      method: 'DELETE',
      url: `/api/projects/${project.id}/bib/${entry.id}/attachment`,
      headers: { cookie: reviewerCookie },
    });
    expect(forbiddenDelete.statusCode).toBe(403);
  });

  it('permite envio pelo editor compartilhado', async () => {
    const { cookie } = await login(context.app);
    const project = await createProject(context.app, cookie);
    const entry = await createBibEntry(context.app, cookie, project.id);

    const editor = await createUserViaAdmin(context.app, cookie, {
      username: 'editor',
      password: 'editor123',
      displayName: 'Editor',
    });
    addMember(context.db, project.id, editor.id, 'editor');
    const editorCookie = await loginAs(context.app, 'editor', 'editor123');

    const response = await uploadPdf(context.app, editorCookie, project.id, entry.id, PDF);
    expect(response.statusCode).toBe(200);
  });

  it('devolve 404 para projeto de outro usuário', async () => {
    const { cookie } = await login(context.app);
    const project = await createProject(context.app, cookie);
    const entry = await createBibEntry(context.app, cookie, project.id);

    const outsider = await createUserViaAdmin(context.app, cookie, {
      username: 'estranho',
      password: 'estranho123',
      displayName: 'Estranho',
    });
    const outsiderCookie = await loginAs(context.app, 'estranho', 'estranho123');

    const response = await context.app.inject({
      method: 'GET',
      url: `/api/projects/${project.id}/bib/${entry.id}/attachment`,
      headers: { cookie: outsiderCookie },
    });
    expect(response.statusCode).toBe(404);
    expect(response.json()).toMatchObject({ error: 'not_found' });
    expect(outsider.id).toBeTruthy();
  });

  it('remove os anexos junto com o projeto', async () => {
    // Garante que o cookie de sessão também é lido quando o login é feito direto.
    const loginResponse = await context.app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { username: 'admin', password: 'admin1234' },
    });
    const cookie = sessionCookie(loginResponse);
    const project: Project = await createProject(context.app, cookie);
    const entry = await createBibEntry(context.app, cookie, project.id);
    await uploadPdf(context.app, cookie, project.id, entry.id, PDF);

    const deletion = await context.app.inject({
      method: 'DELETE',
      url: `/api/projects/${project.id}`,
      headers: { cookie },
    });
    expect(deletion.statusCode).toBe(204);

    await expect(
      stat(path.join(context.dataDir, 'projects', project.id, 'attachments')),
    ).rejects.toMatchObject({ code: 'ENOENT' });
  });

  it('devolve 404 quando a referência não existe', async () => {
    const { cookie } = await login(context.app);
    const project = await createProject(context.app, cookie);

    const response = await context.app.inject({
      method: 'GET',
      url: `/api/projects/${project.id}/bib/${randomUUID()}/attachment`,
      headers: { cookie },
    });
    expect(response.statusCode).toBe(404);
    expect(response.json()).toMatchObject({ error: 'not_found' });
  });

  it('ignora o nome do arquivo original ao montar o caminho no disco', async () => {
    const { cookie } = await login(context.app);
    const project = await createProject(context.app, cookie);
    const entry = await createBibEntry(context.app, cookie, project.id);

    const response = await uploadPdf(
      context.app,
      cookie,
      project.id,
      entry.id,
      PDF,
      '../../fora.pdf',
    );
    expect(response.statusCode).toBe(200);
    const attachment = response.json<{ entry: BibEntry }>().entry.attachment;
    expect(attachment?.filename).toBe('fora.pdf');
    await expect(
      readFile(path.join(context.dataDir, 'fora.pdf')),
    ).rejects.toMatchObject({ code: 'ENOENT' });
  });
});
