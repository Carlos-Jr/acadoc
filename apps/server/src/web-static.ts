import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import fastifyStatic from '@fastify/static';

/**
 * Arquivos do build com hash no nome (`/assets/index-AbC123.js`) nunca mudam:
 * o navegador pode guardá-los por um ano. O index.html, ao contrário, precisa
 * ser conferido a cada abertura, senão uma aba continua com a versão antiga
 * do app depois de uma atualização.
 */
export const ASSET_CACHE = 'public, max-age=31536000, immutable';
export const HTML_CACHE = 'no-cache';

function cacheControlFor(filePath: string): string {
  const normalized = filePath.replace(/\\/g, '/');
  if (normalized.includes('/assets/')) return ASSET_CACHE;
  if (normalized.endsWith('.html') || normalized.endsWith('/version.json')) return HTML_CACHE;
  return 'public, max-age=3600';
}

/** Registra o frontend: versões .br/.gz pré-compactadas e cache por tipo. */
export async function registerWebStatic(app: FastifyInstance, root: string): Promise<void> {
  await app.register(fastifyStatic, {
    root,
    wildcard: false,
    index: ['index.html'],
    preCompressed: true,
    cacheControl: false,
    setHeaders: (reply, filePath) => {
      reply.header('Cache-Control', cacheControlFor(filePath));
    },
  });
}

/** Lê a versão do build do frontend (`version.json`); `null` se não houver. */
export function readWebVersion(root: string): string | null {
  try {
    const data = JSON.parse(readFileSync(path.join(root, 'version.json'), 'utf8')) as { version?: unknown };
    return typeof data.version === 'string' && data.version.trim() ? data.version.trim() : null;
  } catch {
    return null;
  }
}
