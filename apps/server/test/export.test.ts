import { randomUUID } from 'node:crypto';
import { mkdtemp, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import Fastify, { type FastifyInstance } from 'fastify';
import cookie from '@fastify/cookie';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defaultSettings } from '@acadoc/shared';

import { ensureAdmin } from '../src/auth/admin.js';
import { createGuards } from '../src/auth/guard.js';
import { hashPassword } from '../src/auth/password.js';
import { LoginRateLimiter } from '../src/auth/rate-limit.js';
import { loadConfig, type Config } from '../src/config.js';
import { insertBibEntry } from '../src/db/bib.js';
import { insertChapter } from '../src/db/chapters.js';
import { insertImage } from '../src/db/images.js';
import { migrate, openDatabase } from '../src/db/index.js';
import { insertProject } from '../src/db/projects.js';
import { findUserByUsername, insertUser } from '../src/db/users.js';
import { HttpError, toApiError } from '../src/http/errors.js';
import { registerAuthRoutes } from '../src/routes/auth.js';
import {
  exportFilename,
  registerExportRoutes,
  type ExportInput,
  type ExportRoutesDeps,
} from '../src/routes/export.js';
import { login, loginAs } from './helpers.js';

interface Context {
  app: FastifyInstance;
  db: DatabaseSync;
  config: Config;
  dataDir: string;
  close: () => Promise<void>;
}

function emptyDoc() {
  return { type: 'doc', content: [{ type: 'paragraph' }] };
}

async function createContext(exporters?: ExportRoutesDeps['exporters']): Promise<Context> {
  const dataDir = await mkdtemp(path.join(tmpdir(), 'acadoc-export-'));
  const config = loadConfig({
    NODE_ENV: 'test',
    DATA_DIR: dataDir,
    ADMIN_USERNAME: 'admin',
    ADMIN_PASSWORD: 'admin1234',
    PORT: '0',
  } as NodeJS.ProcessEnv);

  const db = openDatabase(path.join(dataDir, 'acadoc.db'));
  migrate(db);
  await ensureAdmin(db, config);

  const app = Fastify({ logger: false });
  await app.register(cookie);
  app.decorateRequest('user', null);
  app.decorateRequest('sessionToken', null);

  const guards = createGuards(db, config);
  const limiter = new LoginRateLimiter(5, 60_000);
  registerAuthRoutes(app, { db, config, limiter, guards });
  registerExportRoutes(app, { db, config, guards, ...(exporters ? { exporters } : {}) });

  app.setErrorHandler((error, request, reply) => {
    if (error instanceof HttpError) {
      return reply.status(error.statusCode).send(toApiError(error));
    }
    request.log.error(error);
    return reply.status(500).send({ error: 'internal', message: 'Erro interno do servidor.' });
  });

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

interface SeedOptions {
  title?: string;
}

function seedProject(context: Context, options: SeedOptions = {}) {
  const admin = findUserByUsername(context.db, 'admin');
  if (!admin) throw new Error('Administrador de teste não encontrado.');

  const title = options.title ?? 'Dissertação de Mestrado – Teste';
  const project = insertProject(context.db, {
    userId: admin.id,
    title,
    template: 'tcc',
    settings: defaultSettings('tcc', title),
  });

  insertChapter(context.db, {
    projectId: project.id,
    title: 'Introdução',
    position: 0,
    content: emptyDoc(),
    included: true,
  });
  insertChapter(context.db, {
    projectId: project.id,
    title: 'Apêndice omitido',
    position: 1,
    content: emptyDoc(),
    included: false,
  });
  insertBibEntry(context.db, {
    projectId: project.id,
    key: 'silva2024',
    type: 'article',
    fields: { author: 'Silva, Ana', title: 'Estudo', year: '2024' },
  });
  insertImage(context.db, {
    id: randomUUID(),
    projectId: project.id,
    filename: 'figura.png',
    storedName: 'figura.png',
    mimeType: 'image/png',
    defaultLabel: 'fig-figura',
    defaultCaption: 'Figura',
    size: 10,
  });

  return { project, admin };
}

async function createMember(
  context: Context,
  username: string,
  projectId: string,
  role: 'editor' | 'reviewer',
): Promise<string> {
  const password = `${username}1234`;
  const { hash, salt } = await hashPassword(password);
  const user = insertUser(context.db, {
    username,
    displayName: username,
    role: 'user',
    passwordHash: hash,
    passwordSalt: salt,
  });
  context.db
    .prepare(
      'INSERT INTO project_members (project_id, user_id, role, created_at) VALUES (?, ?, ?, ?)',
    )
    .run(projectId, user.id, role, new Date().toISOString());
  return loginAs(context.app, username, password);
}

describe('exportação do projeto', () => {
  let context!: Context;

  afterEach(async () => {
    await context.close();
  });

  it('exporta DOCX com o nome do projeto sanitizado', async () => {
    const inputs: ExportInput[] = [];
    const exportDocx = vi.fn(async (input: ExportInput) => {
      inputs.push(input);
      return Buffer.from('DOCX-BYTES');
    });
    const exportZip = vi.fn();
    context = await createContext({ exportDocx, exportZip });

    const { cookie } = await login(context.app);
    const { project } = seedProject(context);

    const response = await context.app.inject({
      method: 'GET',
      url: `/api/projects/${project.id}/export?format=docx`,
      headers: { cookie },
    });

    expect(response.statusCode).toBe(200);
    expect(response.rawPayload.toString()).toBe('DOCX-BYTES');
    expect(response.headers['content-type']).toBe(
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    );
    expect(response.headers['content-disposition']).toBe(
      'attachment; filename="dissertacao-de-mestrado-teste.docx"',
    );
    expect(exportZip).not.toHaveBeenCalled();

    expect(inputs).toHaveLength(1);
    const input = inputs[0]!;
    expect(input.project.title).toBe('Dissertação de Mestrado – Teste');
    expect(input.chapters.map((chapter) => chapter.title)).toEqual(['Introdução']);
    expect(input.bib).toHaveLength(1);
    expect(input.images[0]?.path).toBe(
      path.join(context.dataDir, 'projects', project.id, 'images', 'figura.png'),
    );
    expect(input.config.pandocBin).toBe('pandoc');
    expect(input.workDir.startsWith(context.dataDir)).toBe(true);
  });

  it('exporta ZIP a partir do arquivo gerado pelo compilador e limpa o diretório', async () => {
    let captured: ExportInput | null = null;
    const exportZip = vi.fn(async (input: ExportInput) => {
      captured = input;
      const target = path.join(input.workDir, 'projeto.zip');
      await writeFile(target, 'ZIP-BYTES');
      return { ok: true, path: target };
    });
    context = await createContext({ exportDocx: vi.fn(), exportZip });

    const { cookie } = await login(context.app);
    const { project } = seedProject(context);

    const response = await context.app.inject({
      method: 'GET',
      url: `/api/projects/${project.id}/export?format=zip`,
      headers: { cookie },
    });

    expect(response.statusCode).toBe(200);
    expect(response.rawPayload.toString()).toBe('ZIP-BYTES');
    expect(response.headers['content-type']).toBe('application/zip');
    expect(response.headers['content-disposition']).toBe(
      'attachment; filename="dissertacao-de-mestrado-teste.zip"',
    );
    expect(captured).not.toBeNull();
    await vi.waitFor(async () => {
      await expect(stat(captured!.workDir)).rejects.toMatchObject({ code: 'ENOENT' });
    });
  });

  it('rejeita formato desconhecido', async () => {
    const exportDocx = vi.fn();
    context = await createContext({ exportDocx, exportZip: vi.fn() });

    const { cookie } = await login(context.app);
    const { project } = seedProject(context);

    for (const query of ['format=pdf', '', 'format=']) {
      const response = await context.app.inject({
        method: 'GET',
        url: `/api/projects/${project.id}/export${query ? `?${query}` : ''}`,
        headers: { cookie },
      });
      expect(response.statusCode).toBe(400);
      expect(response.json()).toMatchObject({ error: 'validation' });
    }
    expect(exportDocx).not.toHaveBeenCalled();
  });

  it('devolve erro amigável quando o exportador falha', async () => {
    context = await createContext({
      exportDocx: vi.fn(async () => ({ ok: false, message: 'O Pandoc não foi encontrado.' })),
      exportZip: vi.fn(),
    });

    const { cookie } = await login(context.app);
    const { project } = seedProject(context);

    const response = await context.app.inject({
      method: 'GET',
      url: `/api/projects/${project.id}/export?format=docx`,
      headers: { cookie },
    });

    expect(response.statusCode).toBe(500);
    expect(response.json()).toMatchObject({
      error: 'export_failed',
      message: 'O Pandoc não foi encontrado.',
    });
  });

  it('devolve erro amigável quando o exportador lança uma exceção', async () => {
    context = await createContext({
      exportDocx: vi.fn(async () => {
        throw new Error('falha interna do Pandoc');
      }),
      exportZip: vi.fn(),
    });

    const { cookie } = await login(context.app);
    const { project } = seedProject(context);

    const response = await context.app.inject({
      method: 'GET',
      url: `/api/projects/${project.id}/export?format=docx`,
      headers: { cookie },
    });

    expect(response.statusCode).toBe(500);
    expect(response.json()).toMatchObject({ error: 'export_failed' });
  });

  it('permite que o revisor exporte, mas não quem não participa', async () => {
    context = await createContext({
      exportDocx: vi.fn(async () => Buffer.from('DOCX')),
      exportZip: vi.fn(),
    });

    const { cookie } = await login(context.app);
    const { project } = seedProject(context);
    const reviewerCookie = await createMember(context, 'revisor', project.id, 'reviewer');

    const allowed = await context.app.inject({
      method: 'GET',
      url: `/api/projects/${project.id}/export?format=docx`,
      headers: { cookie: reviewerCookie },
    });
    expect(allowed.statusCode).toBe(200);

    const { hash, salt } = await hashPassword('estranho1234');
    insertUser(context.db, {
      username: 'estranho',
      displayName: 'Estranho',
      role: 'user',
      passwordHash: hash,
      passwordSalt: salt,
    });
    const outsiderCookie = await loginAs(context.app, 'estranho', 'estranho1234');

    const forbidden = await context.app.inject({
      method: 'GET',
      url: `/api/projects/${project.id}/export?format=docx`,
      headers: { cookie: outsiderCookie },
    });
    expect(forbidden.statusCode).toBe(404);
  });
});

describe('nome do arquivo de exportação', () => {
  it('é derivado do título, sem acentos nem caracteres inválidos', () => {
    expect(exportFilename('Dissertação de Mestrado – Teste', 'docx')).toBe(
      'dissertacao-de-mestrado-teste.docx',
    );
    expect(exportFilename('  ***  ', 'zip')).toBe('projeto.zip');
    expect(exportFilename('A/B: C?', 'docx')).toBe('a-b-c.docx');
  });
});
