import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { gzipSync } from 'node:zlib';
import Fastify, { type FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ASSET_CACHE, HTML_CACHE, readWebVersion, registerWebStatic } from '../src/web-static.js';
import { createTestContext } from './helpers.js';

describe('arquivos do frontend', () => {
  let dir: string;
  let app: FastifyInstance;
  const js = 'console.log("editmytex");\n'.repeat(200);

  beforeAll(async () => {
    dir = await mkdtemp(path.join(tmpdir(), 'editmytex-web-'));
    await mkdir(path.join(dir, 'assets'));
    await writeFile(path.join(dir, 'index.html'), '<!doctype html><title>editMytex</title>');
    await writeFile(path.join(dir, 'assets', 'index-abc123.js'), js);
    await writeFile(path.join(dir, 'assets', 'index-abc123.js.gz'), gzipSync(js));
    app = Fastify();
    await registerWebStatic(app, dir);
    await app.ready();
  });

  afterAll(async () => {
    await app.close();
    await rm(dir, { recursive: true, force: true });
  });

  it('entrega o JS com hash compactado e com cache longo', async () => {
    const res = await app.inject({ url: '/assets/index-abc123.js', headers: { 'accept-encoding': 'gzip' } });
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-encoding']).toBe('gzip');
    expect(res.headers['cache-control']).toBe(ASSET_CACHE);
    expect(res.rawPayload.length).toBeLessThan(js.length / 5);
  });

  it('sem suporte a compressão, entrega o arquivo original', async () => {
    const res = await app.inject({ url: '/assets/index-abc123.js', headers: { 'accept-encoding': 'identity' } });
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-encoding']).toBeUndefined();
    expect(res.body).toBe(js);
  });

  it('o index.html é sempre conferido com o servidor', async () => {
    const res = await app.inject({ url: '/' });
    expect(res.statusCode).toBe(200);
    expect(res.headers['cache-control']).toBe(HTML_CACHE);
  });
});

describe('versão do app', () => {
  it('lê a versão do version.json do build', async () => {
    const dir = await mkdtemp(path.join(tmpdir(), 'editmytex-ver-'));
    try {
      expect(readWebVersion(dir)).toBeNull();
      await writeFile(path.join(dir, 'version.json'), JSON.stringify({ version: 'v123' }));
      expect(readWebVersion(dir)).toBe('v123');
      await writeFile(path.join(dir, 'version.json'), '{quebrado');
      expect(readWebVersion(dir)).toBeNull();
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('anuncia a versão em toda resposta da API, inclusive erros', async () => {
    const ctx = await createTestContext({}, { appVersion: 'v123' });
    try {
      const ok = await ctx.app.inject({ url: '/api/health' });
      expect(ok.headers['x-app-version']).toBe('v123');
      const denied = await ctx.app.inject({ url: '/api/projects' });
      expect(denied.statusCode).toBe(401);
      expect(denied.headers['x-app-version']).toBe('v123');
    } finally {
      await ctx.close();
    }
  });

  it('sem versão conhecida, não envia o cabeçalho', async () => {
    const ctx = await createTestContext();
    try {
      const res = await ctx.app.inject({ url: '/api/health' });
      expect(res.headers['x-app-version']).toBeUndefined();
    } finally {
      await ctx.close();
    }
  });
});
