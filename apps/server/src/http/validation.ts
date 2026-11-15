import type { z } from 'zod';

import { validationError } from './errors.js';

/** Valida um valor com Zod e lança `HttpError` 400 com a primeira mensagem. */
export function parseInput<T>(schema: z.ZodType<T>, value: unknown, fallback: string): T {
  const result = schema.safeParse(value);
  if (!result.success) {
    const first = result.error.issues[0];
    throw validationError(first?.message || fallback);
  }
  return result.data;
}
