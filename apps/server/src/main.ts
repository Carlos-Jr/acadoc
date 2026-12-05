import { existsSync } from 'node:fs';
import type { FastifyInstance } from 'fastify';

import { buildApp, type NotFoundHandler } from './app.js';
import { ensureAdmin } from './auth/admin.js';
import { databaseFile, loadConfig, type Config } from './config.js';
import { migrate, openDatabase } from './db/index.js';
import { failInterruptedCompileJobs } from './db/compile-jobs.js';
import { pruneHistory } from './history/retention.js';
import { HTML_CACHE, readWebVersion, registerWebStatic } from './web-static.js';
import { t } from '@editmytex/shared';

function notFoundJson(): Record<string, string> {
  return { error: 'not_found', message: t('Recurso não encontrado.') };
}

/** Handler que entrega o index.html do SPA fora das rotas /api. */
function spaNotFoundHandler(): NotFoundHandler {
  return (request, reply) => {
    const pathname = request.url.split('?')[0] ?? request.url;
    if (pathname === '/api' || pathname.startsWith('/api/')) {
      reply.status(404).send(notFoundJson());
      return;
    }
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      reply.status(404).send(notFoundJson());
      return;
    }
    reply.header('Cache-Control', HTML_CACHE).sendFile('index.html');
  };
}

/** Registra os arquivos estáticos do frontend quando o diretório existe. */
async function registerWeb(app: FastifyInstance, config: Config): Promise<void> {
  if (!config.webDist || !existsSync(config.webDist)) return;

  await registerWebStatic(app, config.webDist);
}

async function main(): Promise<void> {
  const config = loadConfig();
  const db = openDatabase(databaseFile(config));
  migrate(db);
  // Poda do histórico na inicialização: pontos antigos, blobs e imagens órfãs.
  pruneHistory(db, { config });
  const interrupted = failInterruptedCompileJobs(db);
  if (interrupted > 0) {
    console.info(
      `[editmytex] ${interrupted} compilação(ões) pendente(s) marcada(s) como interrompida(s).`,
    );
  }
  await ensureAdmin(db, config);

  const hasWebDist = Boolean(config.webDist && existsSync(config.webDist));
  if (config.webDist && !hasWebDist) {
    console.warn(
      `[editmytex] Diretório do frontend não encontrado (${config.webDist}); ` +
        'apenas a API será servida.',
    );
  }

  const app = await buildApp({
    config,
    db,
    notFoundHandler: hasWebDist ? spaNotFoundHandler() : undefined,
    appVersion: hasWebDist && config.webDist ? readWebVersion(config.webDist) : null,
  });
  await registerWeb(app, config);

  const shutdown = async (): Promise<void> => {
    await app.close();
    db.close();
  };
  process.once('SIGINT', () => {
    void shutdown().finally(() => process.exit(0));
  });
  process.once('SIGTERM', () => {
    void shutdown().finally(() => process.exit(0));
  });

  await app.listen({ host: config.host, port: config.port });
}

main().catch((error) => {
  console.error('[editmytex] Não foi possível iniciar o servidor.', error);
  process.exitCode = 1;
});
