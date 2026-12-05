/**
 * Idioma da interface por pedido.
 *
 * O navegador informa o idioma escolhido no cookie `editmytex_lang` (ou no
 * cabeçalho `X-Editmytex-Lang`). Cada pedido roda num contexto assíncrono com
 * esse idioma, e `t()` (de @editmytex/shared) traduz as mensagens criadas
 * durante o pedido. Sem indicação, o idioma é o português.
 */
import { AsyncLocalStorage } from 'node:async_hooks';

import {
  DEFAULT_UI_LOCALE,
  matchUiLocale,
  setLocaleResolver,
  type UiLocale,
} from '@editmytex/shared';
import type { FastifyInstance, FastifyRequest } from 'fastify';

export const LOCALE_COOKIE = 'editmytex_lang';
export const LOCALE_HEADER = 'x-editmytex-lang';

const storage = new AsyncLocalStorage<UiLocale>();

setLocaleResolver(() => storage.getStore() ?? DEFAULT_UI_LOCALE);

export function requestLocale(request: FastifyRequest): UiLocale {
  const header = request.headers[LOCALE_HEADER];
  const fromHeader = matchUiLocale(Array.isArray(header) ? header[0] : header);
  if (fromHeader) return fromHeader;
  return matchUiLocale(request.cookies?.[LOCALE_COOKIE]) ?? DEFAULT_UI_LOCALE;
}

/** Roda cada pedido no idioma escolhido pelo usuário. */
export function registerRequestLocale(app: FastifyInstance): void {
  app.addHook('onRequest', (request, _reply, done) => {
    storage.run(requestLocale(request), done);
  });
}

/** Executa `fn` num idioma (tarefas fora de um pedido, testes). */
export function withLocale<T>(locale: UiLocale, fn: () => T): T {
  return storage.run(locale, fn);
}
