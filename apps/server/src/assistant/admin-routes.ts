/**
 * Rotas de administração do Assistente (`/api/admin/settings`).
 *
 * Somente administradores leem e alteram a configuração. A chave da API é
 * recebida em texto puro, guardada criptografada e nunca devolvida: a resposta
 * traz apenas `hasApiKey` e `apiKeyHint`.
 */
import type { FastifyInstance } from 'fastify';
import type { UpdateAdminSettingsRequest } from '@editmytex/shared';

import type { Guards } from '../auth/guard.js';
import { parseInput } from '../http/validation.js';
import { testAssistantConnection, type ConnectionTestResult } from './connection-test.js';
import type { FetchLike } from './client.js';
import {
  assistantConnectionTestSchema,
  updateAdminSettingsSchema,
} from './schemas.js';
import type { AssistantSettingsStore } from './settings.js';
import { t } from '@editmytex/shared';

export interface AssistantAdminRoutesDeps {
  guards: Guards;
  store: AssistantSettingsStore;
  /** Injetável nos testes; por padrão usa o `fetch` global. */
  fetchImpl?: FetchLike;
}

export function registerAssistantAdminRoutes(
  app: FastifyInstance,
  deps: AssistantAdminRoutesDeps,
): void {
  const { guards, store } = deps;
  const onlyAdmin = { preHandler: guards.requireAdmin };

  app.get('/api/admin/settings', onlyAdmin, async () => ({
    settings: store.getAdminSettings(),
  }));

  app.put('/api/admin/settings', onlyAdmin, async (request) => {
    const body = parseInput(
      updateAdminSettingsSchema,
      request.body ?? {},
      t('Configurações do Assistente inválidas.'),
    );
    const patch = (body as UpdateAdminSettingsRequest).assistant ?? {};
    return { settings: store.update(patch) };
  });

  app.post('/api/admin/settings/assistant/test', onlyAdmin, async (request) => {
    const body = parseInput(
      assistantConnectionTestSchema,
      request.body ?? {},
      t('Dados do teste de conexão inválidos.'),
    );

    const effective = store.getEffective();
    const result: ConnectionTestResult = await testAssistantConnection({
      apiKey: body.apiKey?.trim() || effective.apiKey,
      baseUrl: effective.baseUrl,
      model: effective.model,
      fetchImpl: deps.fetchImpl,
    });
    return result;
  });
}
