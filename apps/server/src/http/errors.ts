import type { ApiError } from '@editmytex/shared';

/** Erro de domínio traduzido para o formato `ApiError` na borda HTTP. */
export class HttpError extends Error {
  readonly statusCode: number;
  readonly code: string;

  constructor(statusCode: number, code: string, message: string) {
    super(message);
    this.name = 'HttpError';
    this.statusCode = statusCode;
    this.code = code;
  }
}

export function toApiError(error: HttpError): ApiError {
  return { error: error.code, message: error.message };
}

export function validationError(message: string): HttpError {
  return new HttpError(400, 'validation', message);
}

export function unauthorizedError(message = 'Sessão não iniciada ou expirada.'): HttpError {
  return new HttpError(401, 'unauthorized', message);
}

export function forbiddenError(message = 'Você não tem permissão para esta ação.'): HttpError {
  return new HttpError(403, 'forbidden', message);
}

export function notFoundError(message = 'Recurso não encontrado.'): HttpError {
  return new HttpError(404, 'not_found', message);
}

export function conflictError(code: string, message: string): HttpError {
  return new HttpError(409, code, message);
}

/** 423: o capítulo está bloqueado por outra sessão de edição. */
export function lockedError(message: string): HttpError {
  return new HttpError(423, 'locked', message);
}

export function tooManyRequestsError(message: string): HttpError {
  return new HttpError(429, 'rate_limited', message);
}
