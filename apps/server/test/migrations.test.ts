import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { BibEntry, Project } from '@editmytex/shared';

import { setBibAttachment } from '../src/db/bib.js';
import {
  insertCompileJob,
  failInterruptedCompileJobs,
  INTERRUPTED_JOB_MESSAGE,
} from '../src/db/compile-jobs.js';
import { migrate, openDatabase } from '../src/db/index.js';
import { findProjectAccess } from '../src/db/projects.js';
import { readDocumentSettings } from '../src/db/settings.js';
import { createProject, createTestContext, login, type TestContext } from './helpers.js';

/** Estrutura da primeira versão do banco (antes de capítulos/versões etc.). */
const V1_SCHEMA = `
  CREATE TABLE users (
    id TEXT PRIMARY KEY,
    username TEXT NOT NULL UNIQUE,
    display_name TEXT NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('admin', 'user')),
    password_hash TEXT NOT NULL,
    password_salt TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
  CREATE TABLE projects (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    template TEXT NOT NULL,
    settings TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE TABLE chapters (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    position INTEGER NOT NULL,
    included INTEGER NOT NULL DEFAULT 1 CHECK (included IN (0, 1)),
    content TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE TABLE images (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    filename TEXT NOT NULL,
    stored_name TEXT NOT NULL,
    mime_type TEXT NOT NULL,
    default_label TEXT NOT NULL,
    default_caption TEXT NOT NULL,
    size INTEGER NOT NULL,
    created_at TEXT NOT NULL
  );
  CREATE TABLE bib_entries (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    key TEXT NOT NULL,
    type TEXT NOT NULL,
    fields TEXT NOT NULL,
    created_at TEXT NOT NULL,
    UNIQUE (project_id, key)
  );
  CREATE TABLE compile_jobs (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    status TEXT NOT NULL CHECK (status IN ('queued', 'running', 'success', 'error')),
    message TEXT,
    created_at TEXT NOT NULL,
    finished_at TEXT,
    pdf_path TEXT,
    log_path TEXT
  );
`;

describe('migrações e compatibilidade dos dados', () => {
  let context: TestContext;
  let cookie: string;

  beforeEach(async () => {
    context = await createTestContext();
    ({ cookie } = await login(context.app));
  });

  afterEach(async () => {
    await context.close();
  });

  it('completa configurações antigas com os padrões do modelo', async () => {
    const project = await createProject(context.app, cookie, {
      title: 'Projeto antigo',
      template: 'dissertacao',
    });

    // Estado anterior ao acréscimo de language/authorDetails/pretextual...
    const oldSettings = {
      template: 'dissertacao',
      info: {
        title: 'Projeto antigo',
        subtitle: 'Um subtítulo',
        authors: ['Maria'],
        advisor: 'Orientador',
        coAdvisor: '',
        institution: 'Universidade Antiga',
        faculty: '',
        program: 'Computação',
        city: 'Recife',
        year: '2020',
        preamble: '',
        abstractPt: 'Resumo',
        keywordsPt: ['teste'],
        abstractEn: '',
        keywordsEn: [],
      },
      elements: {
        cover: true,
        titlePage: true,
        abstract: true,
        toc: true,
        listOfFigures: true,
        listOfTables: true,
        bibliography: true,
      },
      citationStyle: 'apa',
      fontSize: 11,
      lineSpacing: 2,
      paper: 'a4',
      campoRemovido: 'ignorado',
    };
    context.db
      .prepare('UPDATE projects SET settings = ? WHERE id = ?')
      .run(JSON.stringify(oldSettings), project.id);

    const response = await context.app.inject({
      method: 'GET',
      url: `/api/projects/${project.id}`,
      headers: { cookie },
    });
    expect(response.statusCode).toBe(200);
    const settings = response.json<{ project: Project }>().project.settings;

    expect(settings.template).toBe('dissertacao');
    expect(settings.info.institution).toBe('Universidade Antiga');
    expect(settings.citationStyle).toBe('apa');
    expect(settings.fontSize).toBe(11);
    expect(settings.lineSpacing).toBe(2);
    // Campos novos recebem os padrões.
    expect(settings.language).toBe('pt-BR');
    expect(settings.articleLayout).toBe('abnt');
    expect(settings.info.authorDetails).toEqual([]);
    expect(settings.pretextual).toEqual({
      dedication: '',
      acknowledgments: '',
      epigraph: '',
      epigraphAuthor: '',
    });
    expect(settings.elements.listOfAcronyms).toBe(true);
    // Rodapé (campo novo) também chega desligado.
    expect(settings.footer).toEqual({
      pageNumber: { enabled: false, position: 'right' },
      documentTitle: { enabled: false, position: 'left' },
      sectionName: { enabled: false, position: 'center' },
    });
    // Tema dos blocos de código (campo novo) chega em preto e branco.
    expect(settings.codeTheme).toBe('monochrome');
  });

  it('normaliza um rodapé parcial ou inválido de versões antigas', () => {
    const settings = readDocumentSettings(
      JSON.stringify({
        template: 'dissertacao',
        footer: {
          pageNumber: { enabled: true, position: 'center' },
          documentTitle: { enabled: true, position: 'fora' },
          sectionName: 'ligado',
        },
      }),
      'dissertacao',
      'Título',
    );

    expect(settings.footer).toEqual({
      pageNumber: { enabled: true, position: 'center' },
      documentTitle: { enabled: true, position: 'left' },
      sectionName: { enabled: false, position: 'center' },
    });
  });

  it('ignora valores inválidos de enumerações antigas', () => {
    const settings = readDocumentSettings(
      JSON.stringify({
        template: 'dissertacao',
        language: 'pt',
        articleLayout: 'desconhecido',
        citationStyle: 'mla',
        fontSize: 14,
        lineSpacing: 3,
        paper: 'carta',
        codeTheme: 'neon',
      }),
      'dissertacao',
      'Título',
    );

    expect(settings.language).toBe('pt-BR');
    expect(settings.articleLayout).toBe('abnt');
    expect(settings.citationStyle).toBe('abnt');
    expect(settings.fontSize).toBe(12);
    expect(settings.lineSpacing).toBe(1.5);
    expect(settings.paper).toBe('a4');
    expect(settings.codeTheme).toBe('monochrome');
  });

  it('mantém o tema de código escolhido em versões anteriores', () => {
    const settings = readDocumentSettings(
      JSON.stringify({ template: 'tese', codeTheme: 'haddock' }),
      'tese',
      'Título',
    );

    expect(settings.codeTheme).toBe('haddock');
  });

  it('não quebra com JSON inválido nas configurações', () => {
    const settings = readDocumentSettings('{ nao e json', 'artigo', 'Artigo');
    expect(settings.template).toBe('artigo');
    expect(settings.info.title).toBe('Artigo');
  });

  it('atualiza um banco da versão 1 preservando os dados', async () => {
    const dataDir = await mkdtemp(path.join(tmpdir(), 'editmytex-migracao-'));
    const legacy = openDatabase(path.join(dataDir, 'legado.db'));
    try {
      legacy.exec(V1_SCHEMA);
      legacy.exec(`
        CREATE TABLE schema_version (version INTEGER PRIMARY KEY, applied_at TEXT NOT NULL);
        INSERT INTO schema_version (version, applied_at) VALUES (1, '2024-01-01T00:00:00.000Z');
      `);
      legacy
        .prepare(
          `INSERT INTO users (id, username, display_name, role, password_hash, password_salt, created_at)
           VALUES ('u1', 'antiga', 'Usuária Antiga', 'user', 'hash', 'salt', '2024-01-01T00:00:00.000Z')`,
        )
        .run();
      legacy
        .prepare(
          `INSERT INTO projects (id, user_id, title, template, settings, created_at, updated_at)
           VALUES ('p1', 'u1', 'Projeto legado', 'tcc', '{"template":"tcc","citationStyle":"apa"}',
                   '2024-01-01T00:00:00.000Z', '2024-01-01T00:00:00.000Z')`,
        )
        .run();
      legacy
        .prepare(
          `INSERT INTO chapters (id, project_id, title, position, included, content, updated_at)
           VALUES ('c1', 'p1', 'Introdução', 0, 1, '{"type":"doc","content":[]}',
                   '2024-01-01T00:00:00.000Z')`,
        )
        .run();

      expect(() => migrate(legacy)).not.toThrow();

      const chapter = legacy
        .prepare('SELECT title, kind, word_goal, notes FROM chapters WHERE id = ?')
        .get('c1') as {
        title: string;
        kind: string;
        word_goal: number | null;
        notes: string;
      };
      expect(chapter).toEqual({
        title: 'Introdução',
        kind: 'chapter',
        word_goal: null,
        notes: '',
      });

      // Jobs antigos passam a ter o modo, e o valor padrão é o PDF completo.
      const jobColumns = legacy
        .prepare('PRAGMA table_info(compile_jobs)')
        .all() as unknown as { name: string }[];
      expect(jobColumns.map((column) => column.name)).toContain('mode');
      legacy
        .prepare(
          `INSERT INTO compile_jobs (id, project_id, status, message, created_at, finished_at)
           VALUES ('job-antigo', 'p1', 'success', NULL, '2024-01-01T00:00:00.000Z', NULL)`,
        )
        .run();
      const oldJob = legacy
        .prepare('SELECT mode FROM compile_jobs WHERE id = ?')
        .get('job-antigo') as { mode: string };
      expect(oldJob.mode).toBe('full');

      const access = findProjectAccess(legacy, 'p1', 'u1');
      expect(access?.role).toBe('owner');
      expect(access?.project.title).toBe('Projeto legado');
      // Configurações antigas são completadas ao ler.
      expect(access?.project.settings.citationStyle).toBe('apa');
      expect(access?.project.settings.pretextual.epigraph).toBe('');
      expect(access?.project.settings.elements.listOfAcronyms).toBe(true);
    } finally {
      legacy.close();
      await rm(dataDir, { recursive: true, force: true });
    }
  });

  it('aplica as migrações de forma idempotente', () => {
    expect(() => migrate(context.db)).not.toThrow();

    const version = context.db
      .prepare('SELECT MAX(version) AS version FROM schema_version')
      .get() as { version: number };
    expect(version.version).toBeGreaterThanOrEqual(5);

    for (const table of [
      'blobs',
      'commits',
      'acronyms',
      'project_members',
      'comments',
      'comment_replies',
      'writing_days',
      'writing_goals',
    ]) {
      const exists = context.db
        .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?")
        .get(table);
      expect(exists, table).toBeTruthy();
    }

    // O histórico por capítulo foi substituído pelo histórico do projeto.
    const removed = context.db
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?")
      .get('chapter_versions');
    expect(removed).toBeUndefined();

    const chapterColumns = context.db
      .prepare('PRAGMA table_info(chapters)')
      .all() as unknown as { name: string }[];
    expect(chapterColumns.map((column) => column.name)).toEqual(
      expect.arrayContaining(['kind', 'word_goal', 'notes']),
    );

    const bibColumns = context.db
      .prepare('PRAGMA table_info(bib_entries)')
      .all() as unknown as { name: string }[];
    expect(bibColumns.map((column) => column.name)).toEqual(
      expect.arrayContaining([
        'attachment_filename',
        'attachment_size',
        'attachment_uploaded_at',
      ]),
    );

    const imageColumns = context.db
      .prepare('PRAGMA table_info(images)')
      .all() as unknown as { name: string }[];
    expect(imageColumns.map((column) => column.name)).toContain('deleted_at');

    const jobColumns = context.db
      .prepare('PRAGMA table_info(compile_jobs)')
      .all() as unknown as { name: string }[];
    expect(jobColumns.map((column) => column.name)).toContain('mode');
  });

  it('marca compilações órfãs como erro na inicialização', async () => {
    const project = await createProject(context.app, cookie);
    const queued = insertCompileJob(context.db, { projectId: project.id, status: 'queued' });
    const running = insertCompileJob(context.db, { projectId: project.id, status: 'running' });
    const done = insertCompileJob(context.db, { projectId: project.id, status: 'success' });

    expect(failInterruptedCompileJobs(context.db)).toBe(2);

    const rows = context.db
      .prepare('SELECT id, status, message, finished_at FROM compile_jobs WHERE project_id = ?')
      .all(project.id) as unknown as {
      id: string;
      status: string;
      message: string | null;
      finished_at: string | null;
    }[];
    const byId = new Map(rows.map((row) => [row.id, row]));

    expect(byId.get(queued.id)).toMatchObject({
      status: 'error',
      message: INTERRUPTED_JOB_MESSAGE,
    });
    expect(byId.get(running.id)).toMatchObject({
      status: 'error',
      message: INTERRUPTED_JOB_MESSAGE,
    });
    expect(byId.get(queued.id)?.finished_at).not.toBeNull();
    expect(byId.get(done.id)?.status).toBe('success');
  });

  it('mantém o acesso ao projeto após a migração dos membros', async () => {
    const project = await createProject(context.app, cookie);
    const admin = context.db
      .prepare("SELECT id FROM users WHERE username = 'admin'")
      .get() as { id: string };

    const access = findProjectAccess(context.db, project.id, admin.id);
    expect(access?.role).toBe('owner');
    expect(access?.project.ownerName).toBe('Administrador');
  });

  it('a bibliografia expõe e limpa o anexo', async () => {
    const project = await createProject(context.app, cookie);
    const created = await context.app.inject({
      method: 'POST',
      url: `/api/projects/${project.id}/bib`,
      headers: { cookie },
      payload: { key: 'silva2021', type: 'article', fields: { title: 'Artigo' } },
    });
    const entry = created.json<{ entry: BibEntry }>().entry;
    expect(entry.attachment).toBeNull();

    const uploadedAt = '2026-02-03T10:00:00.000Z';
    setBibAttachment(context.db, project.id, entry.id, {
      filename: 'silva2021.pdf',
      size: 1024,
      uploadedAt,
    });

    const list = await context.app.inject({
      method: 'GET',
      url: `/api/projects/${project.id}/bib`,
      headers: { cookie },
    });
    const entries = list.json<{ entries: BibEntry[] }>().entries;
    expect(entries[0]?.attachment).toEqual({
      filename: 'silva2021.pdf',
      size: 1024,
      uploadedAt,
    });

    setBibAttachment(context.db, project.id, entry.id, null);
    const cleared = await context.app.inject({
      method: 'GET',
      url: `/api/projects/${project.id}/bib`,
      headers: { cookie },
    });
    expect(cleared.json<{ entries: BibEntry[] }>().entries[0]?.attachment).toBeNull();
  });
});
