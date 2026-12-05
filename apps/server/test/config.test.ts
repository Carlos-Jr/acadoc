import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ensureAdmin } from '../src/auth/admin.js';
import { verifyPassword } from '../src/auth/password.js';
import { databaseFile, loadConfig, REPO_ROOT } from '../src/config.js';
import { migrate, openDatabase } from '../src/db/index.js';
import { findUserByUsername } from '../src/db/users.js';

describe('configuração e administrador inicial', () => {
  const open = (): ReturnType<typeof openDatabase> => {
    const db = openDatabase(':memory:');
    migrate(db);
    return db;
  };

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('aplica os padrões de desenvolvimento', () => {
    const config = loadConfig({} as NodeJS.ProcessEnv);
    expect(config.nodeEnv).toBe('development');
    expect(config.port).toBe(3000);
    expect(config.host).toBe('0.0.0.0');
    expect(config.dataDir.endsWith('data')).toBe(true);
    expect(config.templatesDir).toBe(path.join(REPO_ROOT, 'templates'));
    expect(config.webDist).toBeNull();
    expect(config.cookieSecure).toBe(false);
    expect(config.adminUsername).toBe('admin');
    expect(config.adminPassword).toBeNull();
  });

  it('em produção exige ADMIN_PASSWORD e ativa cookie seguro por padrão', async () => {
    const config = loadConfig({
      NODE_ENV: 'production',
      ADMIN_USERNAME: 'admin',
      DATA_DIR: '/tmp/acadoc-producao',
    } as NodeJS.ProcessEnv);
    expect(config.cookieSecure).toBe(true);
    expect(config.webDist).not.toBeNull();

    const db = open();
    await expect(ensureAdmin(db, config)).rejects.toThrow(/ADMIN_PASSWORD/);
    db.close();
  });

  it('permite desativar o cookie seguro explicitamente', () => {
    const config = loadConfig({
      NODE_ENV: 'production',
      COOKIE_SECURE: 'false',
    } as NodeJS.ProcessEnv);
    expect(config.cookieSecure).toBe(false);
  });

  it('cria admin/admin em desenvolvimento quando a senha não é informada', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    vi.spyOn(console, 'info').mockImplementation(() => undefined);

    const config = loadConfig({ NODE_ENV: 'development' } as NodeJS.ProcessEnv);
    const db = open();
    const created = await ensureAdmin(db, config);

    expect(created).toMatchObject({ username: 'admin', role: 'admin' });
    const record = findUserByUsername(db, 'admin');
    expect(record).not.toBeNull();
    expect(await verifyPassword('admin', record!.passwordHash, record!.passwordSalt)).toBe(
      true,
    );

    const secondRun = await ensureAdmin(db, config);
    expect(secondRun).toBeNull();
    db.close();
  });

  it('aplica as migrações de forma idempotente', () => {
    const db = open();
    expect(() => migrate(db)).not.toThrow();
    const version = db.prepare('SELECT MAX(version) AS version FROM schema_version').get() as {
      version: number;
    };
    expect(version.version).toBeGreaterThanOrEqual(1);
    db.close();
  });
});

describe('arquivo do banco', () => {
  it('usa editmytex.db e mantém o acadoc.db de instalações anteriores', () => {
    const dataDir = mkdtempSync(path.join(tmpdir(), 'editmytex-db-'));
    try {
      const config = { ...loadConfig({ NODE_ENV: 'test' }), dataDir };
      expect(databaseFile(config)).toBe(path.join(dataDir, 'editmytex.db'));

      writeFileSync(path.join(dataDir, 'acadoc.db'), '');
      expect(databaseFile(config)).toBe(path.join(dataDir, 'acadoc.db'));

      writeFileSync(path.join(dataDir, 'editmytex.db'), '');
      expect(databaseFile(config)).toBe(path.join(dataDir, 'editmytex.db'));
    } finally {
      rmSync(dataDir, { recursive: true, force: true });
    }
  });
});
