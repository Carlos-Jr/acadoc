/** Erros do Assistente sempre carregam uma mensagem amigável em português. */

import { t } from '@editmytex/shared';
export type AssistantErrorKind =
  | 'api'
  | 'timeout'
  | 'network'
  | 'aborted'
  | 'invalid_suggestion';

export class AssistantError extends Error {
  readonly kind: AssistantErrorKind;
  readonly userMessage: string;
  /** Status devolvido pela API do Assistente, quando houver. */
  readonly upstreamStatus: number | null;
  /** Detalhe interno do problema de validação (não vai para o navegador). */
  readonly problem: string | null;

  constructor(
    kind: AssistantErrorKind,
    userMessage: string,
    options: { upstreamStatus?: number; problem?: string } = {},
  ) {
    super(userMessage);
    this.name = 'AssistantError';
    this.kind = kind;
    this.userMessage = userMessage;
    this.upstreamStatus = options.upstreamStatus ?? null;
    this.problem = options.problem ?? null;
  }
}

/** Traduz um status HTTP da API do Assistente em erro amigável. */
export function assistantApiError(status: number): AssistantError {
  if (status === 401 || status === 403) {
    return new AssistantError(
      'api',
      t('A chave da API do Assistente é inválida. Avise o administrador.'),
      { upstreamStatus: status },
    );
  }
  if (status === 402) {
    return new AssistantError(
      'api',
      t('A conta do Assistente está sem saldo. Avise o administrador.'),
      { upstreamStatus: status },
    );
  }
  if (status === 429) {
    return new AssistantError(
      'api',
      t('Muitas solicitações ao Assistente. Aguarde alguns instantes e tente novamente.'),
      { upstreamStatus: status },
    );
  }
  if (status >= 500) {
    return new AssistantError(
      'api',
      t('O Assistente está indisponível no momento. Tente novamente em instantes.'),
      { upstreamStatus: status },
    );
  }
  return new AssistantError(
    'api',
    t('Não foi possível concluir a solicitação ao Assistente. Tente novamente.'),
    { upstreamStatus: status },
  );
}

export function assistantTimeoutError(): AssistantError {
  return new AssistantError(
    'timeout',
    t('O Assistente demorou demais para responder. Tente novamente.'),
  );
}

export function assistantNetworkError(): AssistantError {
  return new AssistantError(
    'network',
    t('Não foi possível falar com o Assistente. Verifique a conexão e tente novamente.'),
  );
}

export function assistantAbortedError(): AssistantError {
  return new AssistantError('aborted', t('Solicitação cancelada.'));
}
