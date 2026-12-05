import { randomUUID } from 'node:crypto';
import { execFile, spawnSync } from 'node:child_process';
import { mkdtemp, mkdir, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import type { DatabaseSync } from 'node:sqlite';
import Fastify, { type FastifyInstance } from 'fastify';
import cookie from '@fastify/cookie';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defaultSettings, type ChapterContent } from '@editmytex/shared';

import { ensureAdmin } from '../src/auth/admin.js';
import { createGuards } from '../src/auth/guard.js';
import { hashPassword } from '../src/auth/password.js';
import { LoginRateLimiter } from '../src/auth/rate-limit.js';
import { loadConfig, type Config } from '../src/config.js';
import { insertAcronym } from '../src/db/acronyms.js';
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
import { imageFilePath } from '../src/storage/image-files.js';
import { login, loginAs } from './helpers.js';

const execFileAsync = promisify(execFile);

const repoRoot = fileURLToPath(new URL('../../..', import.meta.url));
const pandocBin = process.env.PANDOC_BIN?.trim() || path.join(repoRoot, '.tools', 'bin', 'pandoc');
const hasPandoc = spawnSync(pandocBin, ['--version']).status === 0;
const hasUnzip = spawnSync('unzip', ['-v']).error === undefined;
const exportTimeout = 120_000;

/** PNG 1x1 válido. */
const PNG_1X1 = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9ZQmcAAAAASUVORK5CYII=',
  'base64',
);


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

async function createContext(
  exporters?: ExportRoutesDeps['exporters'],
  env: Record<string, string> = {},
): Promise<Context> {
  const dataDir = await mkdtemp(path.join(tmpdir(), 'editmytex-export-'));
  const config = loadConfig({
    NODE_ENV: 'test',
    DATA_DIR: dataDir,
    ADMIN_USERNAME: 'admin',
    ADMIN_PASSWORD: 'admin1234',
    PORT: '0',
    ...env,
  } as NodeJS.ProcessEnv);

  const db = openDatabase(path.join(dataDir, 'editmytex.db'));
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

  it('exporta Markdown UTF-8 com o nome do projeto', async () => {
    const inputs: ExportInput[] = [];
    const exportMarkdown = vi.fn(async (input: ExportInput) => {
      inputs.push(input);
      return Buffer.from('# Dissertação\n\nConteúdo.');
    });
    context = await createContext({
      exportDocx: vi.fn(),
      exportZip: vi.fn(),
      exportMarkdown,
    });

    const { cookie } = await login(context.app);
    const { project } = seedProject(context);

    const response = await context.app.inject({
      method: 'GET',
      url: `/api/projects/${project.id}/export?format=md`,
      headers: { cookie },
    });

    expect(response.statusCode).toBe(200);
    expect(response.headers['content-type']).toBe('text/markdown; charset=utf-8');
    expect(response.headers['content-disposition']).toBe(
      'attachment; filename="dissertacao-de-mestrado-teste.md"',
    );
    expect(response.rawPayload.toString('utf8')).toContain('Conteúdo.');
    expect(inputs).toHaveLength(1);
    expect(inputs[0]?.chapters.map((chapter) => chapter.title)).toEqual(['Introdução']);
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

describe('exportação real (Pandoc)', () => {
  let context: Context;

  afterEach(async () => {
    await context?.close();
  });

  /** Projeto com figura, tabela, equação, seções e sigla. */
  async function seedProjectWithReferences() {
    const admin = findUserByUsername(context.db, 'admin');
    if (!admin) throw new Error('Administrador de teste não encontrado.');

    const title = 'Exportação real';
    const project = insertProject(context.db, {
      userId: admin.id,
      title,
      template: 'artigo',
      settings: defaultSettings('artigo', title),
    });

    const imageId = randomUUID();
    insertImage(context.db, {
      id: imageId,
      projectId: project.id,
      filename: 'arquitetura.png',
      storedName: 'arquitetura.png',
      mimeType: 'image/png',
      defaultLabel: 'fig-arquitetura',
      defaultCaption: 'Arquitetura',
      size: PNG_1X1.length,
    });
    const imageFile = imageFilePath(context.config, project.id, 'arquitetura.png');
    await mkdir(path.dirname(imageFile), { recursive: true });
    await writeFile(imageFile, PNG_1X1);

    const content: ChapterContent = {
      type: 'doc',
      content: [
        {
          type: 'heading',
          attrs: { level: 1, label: 'sec-introducao' },
          content: [{ type: 'text', text: 'Introdução' }],
        },
        {
          type: 'heading',
          attrs: { level: 2, label: 'sec-metodo' },
          content: [{ type: 'text', text: 'Metodologia' }],
        },
        {
          type: 'paragraph',
          content: [
            { type: 'text', text: 'A ' },
            { type: 'crossRef', attrs: { target: 'fig-arquitetura' } },
            { type: 'text', text: ' e a ' },
            { type: 'crossRef', attrs: { target: 'tab-resultados' } },
            { type: 'text', text: ' confirmam a ' },
            { type: 'crossRef', attrs: { target: 'eq-energia' } },
            { type: 'text', text: ' da ' },
            { type: 'crossRef', attrs: { target: 'sec-metodo', format: 'number-title' } },
            { type: 'text', text: '. Usamos ' },
            { type: 'acronym', attrs: { key: 'LLM' } },
            { type: 'text', text: ' conforme ' },
            { type: 'citation', attrs: { keys: ['vaswani2017'], mode: 'parenthetical', locator: null } },
            { type: 'text', text: '.' },
          ],
        },
        {
          type: 'figure',
          attrs: {
            imageId,
            caption: 'Arquitetura do sistema',
            label: 'fig-arquitetura',
            width: 80,
            source: 'Elaborado pelo autor',
          },
        },
        {
          type: 'table',
          attrs: { caption: 'Resultados', label: 'tab-resultados', source: '' },
          content: [
            { type: 'tableRow', content: [{ type: 'tableHeader', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Etapa' }] }] }] },
            { type: 'tableRow', content: [{ type: 'tableCell', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Coleta' }] }] }] },
          ],
        },
        { type: 'mathBlock', attrs: { latex: 'E = mc^2', label: 'eq-energia' } },
      ],
    };

    insertChapter(context.db, {
      projectId: project.id,
      title: 'Introdução',
      position: 0,
      content,
      included: true,
    });
    insertBibEntry(context.db, {
      projectId: project.id,
      key: 'vaswani2017',
      type: 'inproceedings',
      fields: {
        author: 'Vaswani, Ashish',
        title: 'Attention is all you need',
        booktitle: 'Advances in Neural Information Processing Systems',
        year: '2017',
        pages: '5998--6008',
      },
    });
    insertAcronym(context.db, { projectId: project.id, key: 'LLM', long: 'Large Language Model' });

    return { project, title };
  }

  it.skipIf(!hasPandoc || !hasUnzip)(
    'gera o DOCX com as referências cruzadas numeradas como no editor',
    async () => {
      context = await createContext(undefined, { PANDOC_BIN: pandocBin });
      const { cookie } = await login(context.app);
      const { project } = await seedProjectWithReferences();

      const response = await context.app.inject({
        method: 'GET',
        url: `/api/projects/${project.id}/export?format=docx`,
        headers: { cookie },
      });

      expect(response.statusCode, response.body.slice(0, 200)).toBe(200);
      expect(response.headers['content-type']).toBe(
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      );
      const buffer = response.rawPayload;
      expect(buffer.subarray(0, 2).toString('latin1')).toBe('PK');

      const file = path.join(context.dataDir, 'exportacao.docx');
      await writeFile(file, buffer);

      const listing = await execFileAsync('unzip', ['-Z1', file]);
      expect(listing.stdout).toContain('word/document.xml');
      expect(listing.stdout).toContain('word/media/');

      const xml = (await execFileAsync('unzip', ['-p', file, 'word/document.xml'])).stdout;
      const text = xml.replace(/<[^>]+>/g, '');

      expect(text).toContain('Figura 1');
      expect(text).toContain('Tabela 1');
      expect(text).toContain('Equação (1)');
      expect(text).toContain('Seção 1.1 – Metodologia');
      expect(text).toContain('Large Language Model (LLM)');
      expect(text).not.toContain('\\ref{');
      expect(text).toContain('Arquitetura do sistema');
    },
    exportTimeout,
  );

  it.skipIf(!hasPandoc)(
    'gera um único .md com citações formatadas, referências e nenhum LaTeX cru',
    async () => {
      context = await createContext(undefined, { PANDOC_BIN: pandocBin });
      const { cookie } = await login(context.app);
      const { project } = await seedProjectWithReferences();

      const response = await context.app.inject({
        method: 'GET',
        url: `/api/projects/${project.id}/export?format=md`,
        headers: { cookie },
      });

      expect(response.statusCode, response.body.slice(0, 300)).toBe(200);
      expect(response.headers['content-type']).toBe('text/markdown; charset=utf-8');
      expect(response.headers['content-disposition']).toBe(
        'attachment; filename="exportacao-real.md"',
      );

      const markdown = response.rawPayload.toString('utf8');

      // Título no topo e capítulos na ordem.
      expect(markdown.trimStart().startsWith('# Exportação real')).toBe(true);
      expect(markdown).toContain('# Introdução');

      // Citação já formatada pelo CSL do projeto, sem a sintaxe @chave.
      expect(markdown).toContain('(Vaswani, 2017)');
      expect(markdown).not.toContain('@vaswani2017');

      // Referências no fim.
      expect(markdown).toMatch(/#+\s*Referências/);
      expect(markdown).toContain('VASWANI, Ashish');

      // Referências cruzadas com o número já resolvido, sem \ref/\label.
      expect(markdown).toContain('Figura 1');
      expect(markdown).toContain('Tabela 1');
      expect(markdown).toContain('Equação (1)');
      expect(markdown).toContain('Seção 1.1');
      expect(markdown).toContain('Metodologia');
      expect(markdown).not.toContain('\\ref{');
      expect(markdown).not.toContain('\\label{');
      expect(markdown).not.toContain('\\begin{');

      // Imagens com o caminho relativo e equações em $…$.
      expect(markdown).toContain('images/arquitetura.png');
      expect(markdown).toContain('E = mc^2');

      // Texto acentuado preservado (UTF-8).
      expect(markdown).toContain('Large Language Model (LLM)');
    },
    exportTimeout,
  );

  it.skipIf(!hasPandoc || !hasUnzip)(
    'gera o ZIP com capítulos, bibliografia, metadados e imagens',
    async () => {
      context = await createContext(undefined, { PANDOC_BIN: pandocBin });
      const { cookie } = await login(context.app);
      const { project } = await seedProjectWithReferences();

      const response = await context.app.inject({
        method: 'GET',
        url: `/api/projects/${project.id}/export?format=zip`,
        headers: { cookie },
      });

      expect(response.statusCode, response.body.slice(0, 200)).toBe(200);
      expect(response.headers['content-type']).toBe('application/zip');

      const file = path.join(context.dataDir, 'exportacao.zip');
      await writeFile(file, response.rawPayload);

      const listing = (await execFileAsync('unzip', ['-Z1', file])).stdout
        .trim()
        .split('\n');
      expect(listing).toContain('refs.bib');
      expect(listing).toContain('metadata.yaml');
      expect(listing.some((entry) => entry.startsWith('images/'))).toBe(true);

      const chapterFile = listing.find((entry) => entry.startsWith('chapters/01-'));
      expect(chapterFile, 'o capítulo exportado não foi encontrado').toBeTruthy();

      const markdown = (await execFileAsync('unzip', ['-p', file, chapterFile!])).stdout;
      expect(markdown).toContain('Figura 1');
      expect(markdown).toContain('Tabela 1');
      expect(markdown).toContain('Equação (1)');
      expect(markdown).toContain('Seção 1.1 – Metodologia');
      expect(markdown).toContain('Large Language Model (LLM)');
      expect(markdown).not.toContain('\\ref{');

      const bib = (await execFileAsync('unzip', ['-p', file, 'refs.bib'])).stdout;
      expect(bib).toContain('vaswani2017');
    },
    exportTimeout,
  );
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
