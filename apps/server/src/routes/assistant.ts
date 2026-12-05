import { readFile } from 'node:fs/promises';
import type { DatabaseSync } from 'node:sqlite';
import type { FastifyInstance } from 'fastify';

import type { Guards } from '../auth/guard.js';
import { findChapter } from '../db/chapters.js';
import { findImage, type ImageRecord } from '../db/images.js';
import { HttpError, notFoundError, tooManyRequestsError } from '../http/errors.js';
import { parseInput } from '../http/validation.js';
import type { Config as ServerConfig } from '../config.js';
import { assistantAvailable } from '../assistant/config.js';
import { AssistantError } from '../assistant/errors.js';
import { prepareVisionImage, type VisionImage } from '../assistant/image.js';
import { AssistantRateLimiter } from '../assistant/rate-limit.js';
import { assistantRequestSchema } from '../assistant/schemas.js';
import { AssistantService } from '../assistant/service.js';
import type { AssistantSettingsStore } from '../assistant/settings.js';
import { openEventStream, writeEvent } from '../assistant/sse.js';
import { imageFilePath } from '../storage/image-files.js';
import { currentUser, loadProjectForUser } from './helpers.js';
import { t } from '@editmytex/shared';

export interface AssistantRoutesDeps {
  db: DatabaseSync;
  config: ServerConfig;
  guards: Guards;
  settings: AssistantSettingsStore;
  service?: AssistantService;
  /** Limite compartilhado com o chat com ferramentas (1 solicitação = 1). */
  limiter?: AssistantRateLimiter;
}

/**
 * Rotas do Assistente de escrita: a chave da API fica apenas no servidor e o
 * texto do documento nunca é registrado em log.
 */
export function registerAssistantRoutes(
  app: FastifyInstance,
  deps: AssistantRoutesDeps,
): void {
  const { db, config: serverConfig, guards, settings } = deps;
  const authenticated = { preHandler: guards.requireUser };
  const limiter =
    deps.limiter ?? new AssistantRateLimiter(settings.getEffective().ratePerHour);
  const service = deps.service ?? new AssistantService();

  app.get('/api/assistant/status', authenticated, async () => ({
    enabled: assistantAvailable(settings.getEffective()),
  }));

  app.post('/api/projects/:id/assistant', authenticated, async (request, reply) => {
    const user = currentUser(request);
    const { id } = request.params as { id: string };

    // Reviewer tem acesso de leitura e comentários, mas não pode reescrever o texto.
    const access = loadProjectForUser(db, id, user, 'editor');
    const project = access.project;

    const body = parseInput(
      assistantRequestSchema,
      request.body,
      t('Dados da solicitação do Assistente inválidos.'),
    );

    const chapter = findChapter(db, project.id, body.chapterId);
    if (!chapter) throw notFoundError(t('Capítulo não encontrado.'));

    const config = settings.getEffective();
    if (!assistantAvailable(config)) {
      throw new HttpError(
        503,
        'assistant_disabled',
        t('O Assistente de escrita não está configurado. Avise o administrador.'),
      );
    }

    // A figura precisa existir no projeto antes de abrir o stream: imagem de
    // outro projeto responde 404 como qualquer recurso inexistente.
    let figure: ImageRecord | null = null;
    if (body.mode === 'caption' && body.figure) {
      figure = findImage(db, project.id, body.figure.imageId);
      if (!figure) throw notFoundError(t('Imagem não encontrada.'));
    }

    limiter.setLimit(config.ratePerHour);
    const rate = limiter.consume(user.id);
    if (!rate.allowed) {
      throw tooManyRequestsError(
        t('Você atingiu o limite de {ratePerHour} solicitações por hora do Assistente. Tente novamente mais tarde.', { ratePerHour: config.ratePerHour }),
      );
    }

    // A conversão (SVG/PDF) consome tempo: só acontece depois do limite de uso.
    let image: VisionImage | undefined;
    let imageUnavailable = false;
    if (figure) {
      try {
        const data = await readFile(
          imageFilePath(serverConfig, project.id, figure.storedName),
        );
        const prepared = await prepareVisionImage({
          data,
          mimeType: figure.mimeType,
        });
        if (prepared.ok) {
          image = prepared.image;
        } else {
          // Grande demais, formato não suportado ou ferramenta indisponível:
          // a legenda é gerada apenas com o texto ao redor.
          imageUnavailable = true;
        }
      } catch {
        imageUnavailable = true;
      }
    }

    const stream = openEventStream(reply, request);

    try {
      const suggestion = await service.suggest(
        body,
        {
          language: project.settings.language,
          template: project.settings.template,
          documentTitle: project.title,
          chapterTitle: chapter.title,
        },
        config,
        {
          signal: stream.signal,
          onDelta: (delta) => writeEvent(reply, { delta }),
          image,
          imageUnavailable,
        },
      );
      writeEvent(reply, { done: true, suggestion });
    } catch (error) {
      if (!(error instanceof AssistantError) || error.kind !== 'aborted') {
        const message =
          error instanceof AssistantError
            ? error.userMessage
            : 'Não foi possível concluir a solicitação do Assistente. Tente novamente.';
        writeEvent(reply, { error: message });
      }
    } finally {
      stream.dispose();
      stream.end();
    }
  });
}
