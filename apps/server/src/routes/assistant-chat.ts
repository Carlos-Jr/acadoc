/**
 * Rota do chat do Assistente com ferramentas (tool-calling).
 *
 * Mesmas regras do Assistente de escrita: apenas editores, 503 quando
 * desativado, limite por usuário e cancelamento quando o navegador desconecta.
 * O texto do documento e da conversa nunca é registrado em log.
 */
import type { DatabaseSync } from 'node:sqlite';
import type { FastifyInstance } from 'fastify';
import type { AssistantChatRequest } from '@editmytex/shared';

import type { Guards } from '../auth/guard.js';
import { findChapter } from '../db/chapters.js';
import { HttpError, notFoundError, tooManyRequestsError } from '../http/errors.js';
import { parseInput } from '../http/validation.js';
import { assistantAvailable } from '../assistant/config.js';
import { AssistantChatService, type ChatDocumentState } from '../assistant/chat.js';
import { buildDocumentAttachment } from '../assistant/document-attachment.js';
import { AssistantError } from '../assistant/errors.js';
import { AssistantRateLimiter } from '../assistant/rate-limit.js';
import { assistantChatRequestSchema } from '../assistant/schemas.js';
import type { AssistantSettingsStore } from '../assistant/settings.js';
import { openEventStream, writeEvent } from '../assistant/sse.js';
import { currentUser, loadProjectForUser } from './helpers.js';
import { t } from '@editmytex/shared';

export interface AssistantChatRoutesDeps {
  db: DatabaseSync;
  guards: Guards;
  settings: AssistantSettingsStore;
  /** Limite compartilhado com o Assistente de escrita (cada pedido conta 1). */
  limiter: AssistantRateLimiter;
  service?: AssistantChatService;
}

export function registerAssistantChatRoutes(
  app: FastifyInstance,
  deps: AssistantChatRoutesDeps,
): void {
  const { db, guards, settings, limiter } = deps;
  const authenticated = { preHandler: guards.requireUser };
  const service = deps.service ?? new AssistantChatService();

  app.post('/api/projects/:id/assistant/chat', authenticated, async (request, reply) => {
    const user = currentUser(request);
    const { id } = request.params as { id: string };

    // Reviewer lê e comenta, mas não altera o documento nem usa o Assistente.
    const { project } = loadProjectForUser(db, id, user, 'editor');

    const body: AssistantChatRequest = parseInput(
      assistantChatRequestSchema,
      request.body,
      t('Dados do chat do Assistente inválidos.'),
    );

    // O capítulo aberto pode não existir (tela de configurações); quando o
    // cliente informa um id, ele precisa ser do projeto.
    let chapterTitle: string | null = null;
    if (body.context.chapterId) {
      const chapter = findChapter(db, project.id, body.context.chapterId);
      if (!chapter) throw notFoundError(t('Capítulo não encontrado.'));
      chapterTitle = chapter.title;
    }

    // A parte anexada é conferida antes de contar no limite: uma seção que
    // não existe mais responde 404 sem gastar a cota.
    const attachment =
      body.context.attach || body.context.attachCompileError
        ? await buildDocumentAttachment(db, project.id, {
            scope: body.context.attach ?? null,
            compileError: body.context.attachCompileError,
          })
        : null;

    const config = settings.getEffective();
    if (!assistantAvailable(config)) {
      throw new HttpError(
        503,
        'assistant_disabled',
        t('O Assistente de escrita não está configurado. Avise o administrador.'),
      );
    }

    limiter.setLimit(config.ratePerHour);
    const rate = limiter.consume(user.id);
    if (!rate.allowed) {
      throw tooManyRequestsError(
        t('Você atingiu o limite de {ratePerHour} solicitações por hora do Assistente. Tente novamente mais tarde.', { ratePerHour: config.ratePerHour }),
      );
    }

    const document: ChatDocumentState = {
      language: project.settings.language,
      template: project.settings.template,
      documentTitle: project.title,
      chapterTitle,
      attachment,
    };

    const stream = openEventStream(reply, request);

    try {
      await service.run(body, document, config, {
        signal: stream.signal,
        onEvent: (event) => writeEvent(reply, event),
        toolContext: { db, projectId: project.id, userId: user.id },
      });
    } catch (error) {
      if (!(error instanceof AssistantError) || error.kind !== 'aborted') {
        // Com o documento anexado, um 400 da API quase sempre é o texto
        // passando do limite do modelo.
        const tooLong =
          Boolean(body.context.attach) &&
          error instanceof AssistantError &&
          (error.upstreamStatus === 400 || error.upstreamStatus === 413);
        const message = tooLong
          ? 'O texto anexado é grande demais para o Assistente de uma vez. Escolha uma parte menor em "Enviar junto" (um capítulo ou uma seção) e tente de novo.'
          : error instanceof AssistantError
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
