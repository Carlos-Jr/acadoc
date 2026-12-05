import { randomUUID } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import type { FastifyInstance } from 'fastify';
import type { Project, TemplateId, User, UserRole } from '@editmytex/shared';

import { buildApp } from '../src/app.js';
import { ensureAdmin } from '../src/auth/admin.js';
import { loadConfig, type Config } from '../src/config.js';
import { migrate, openDatabase } from '../src/db/index.js';
import type { PresenceRegistry } from '../src/presence/index.js';

export interface TestContext {
  app: FastifyInstance;
  db: DatabaseSync;
  config: Config;
  dataDir: string;
  close: () => Promise<void>;
}

export interface TestContextOptions {
  /** Registro de presença com relógio simulado (os testes de bloqueio usam). */
  presence?: PresenceRegistry;
  /** Versão do frontend anunciada no cabeçalho X-App-Version. */
  appVersion?: string;
}

export async function createTestContext(
  env: Record<string, string> = {},
  options: TestContextOptions = {},
): Promise<TestContext> {
  const dataDir = await mkdtemp(path.join(tmpdir(), 'editmytex-test-'));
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

  const app = await buildApp({
    config,
    db,
    ...(options.presence ? { presence: options.presence } : {}),
    ...(options.appVersion ? { appVersion: options.appVersion } : {}),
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

interface ResponseLike {
  headers: Record<string, string | string[] | number | undefined>;
}

export function sessionCookie(response: ResponseLike): string {
  const raw = response.headers['set-cookie'];
  const value = Array.isArray(raw) ? raw[0] : raw;
  if (typeof value !== 'string') throw new Error('A resposta não definiu o cookie de sessão.');
  return value.split(';')[0] ?? '';
}

export interface LoginOptions {
  username?: string;
  password?: string;
}

export async function login(
  app: FastifyInstance,
  options: LoginOptions = {},
): Promise<{ cookie: string; response: Awaited<ReturnType<FastifyInstance['inject']>> }> {
  const response = await app.inject({
    method: 'POST',
    url: '/api/auth/login',
    payload: {
      username: options.username ?? 'admin',
      password: options.password ?? 'admin1234',
    },
  });
  return { cookie: sessionCookie(response), response };
}

export async function loginAs(
  app: FastifyInstance,
  username: string,
  password: string,
): Promise<string> {
  const { cookie } = await login(app, { username, password });
  return cookie;
}

export interface CreateUserOptions {
  username: string;
  password: string;
  displayName?: string;
  role?: UserRole;
}

export async function createUserViaAdmin(
  app: FastifyInstance,
  adminCookie: string,
  options: CreateUserOptions,
): Promise<User> {
  const response = await app.inject({
    method: 'POST',
    url: '/api/users',
    headers: { cookie: adminCookie },
    payload: {
      username: options.username,
      displayName: options.displayName ?? options.username,
      password: options.password,
      role: options.role ?? 'user',
    },
  });
  if (response.statusCode !== 201) {
    throw new Error(`Falha ao criar usuário de teste: ${response.statusCode} ${response.body}`);
  }
  return response.json<{ user: User }>().user;
}

export interface CreateProjectOptions {
  title?: string;
  template?: TemplateId;
  language?: 'pt-BR' | 'en';
}

export async function createProject(
  app: FastifyInstance,
  cookie: string,
  options: CreateProjectOptions = {},
): Promise<Project> {
  const response = await app.inject({
    method: 'POST',
    url: '/api/projects',
    headers: { cookie },
    payload: {
      title: options.title ?? 'Projeto de teste',
      template: options.template ?? 'tcc',
      ...(options.language ? { language: options.language } : {}),
    },
  });
  if (response.statusCode !== 201) {
    throw new Error(`Falha ao criar projeto de teste: ${response.statusCode} ${response.body}`);
  }
  return response.json<{ project: Project }>().project;
}

export interface MultipartFile {
  filename: string;
  contentType: string;
  data: Buffer;
  fieldName?: string;
}

/** Monta um corpo multipart/form-data para usar com app.inject. */
export function buildMultipart(
  file: MultipartFile,
  fields: Record<string, string> = {},
): { payload: Buffer; headers: Record<string, string> } {
  const boundary = `----editmytex${randomUUID()}`;
  const parts: Buffer[] = [];

  for (const [name, value] of Object.entries(fields)) {
    parts.push(
      Buffer.from(
        `--${boundary}\r\nContent-Disposition: form-data; name="${name}"\r\n\r\n${value}\r\n`,
      ),
    );
  }

  const fieldName = file.fieldName ?? 'file';
  parts.push(
    Buffer.from(
      `--${boundary}\r\n` +
        `Content-Disposition: form-data; name="${fieldName}"; filename="${file.filename}"\r\n` +
        `Content-Type: ${file.contentType}\r\n\r\n`,
    ),
    file.data,
    Buffer.from('\r\n'),
  );
  parts.push(Buffer.from(`--${boundary}--\r\n`));

  return {
    payload: Buffer.concat(parts),
    headers: { 'content-type': `multipart/form-data; boundary=${boundary}` },
  };
}

/** PNG 1x1 válido (transparente). */
export const PNG_1X1 = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9ZQmcAAAAASUVORK5CYII=',
  'base64',
);

export async function delay(ms: number): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, ms));
}
