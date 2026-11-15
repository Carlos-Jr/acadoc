import { z } from 'zod';
import type { AssistantRequest } from '@acadoc/shared';

const MAX_TEXT = 8_000;
const MAX_CONTEXT = 2_000;
const MAX_INSTRUCTION = 1_000;

/** https em qualquer host; http apenas para desenvolvimento local. */
function isAllowedBaseUrl(value: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    return false;
  }

  if (parsed.protocol === 'https:') return true;
  if (parsed.protocol !== 'http:') return false;

  const host = parsed.hostname.toLowerCase();
  return host === 'localhost' || host === '127.0.0.1' || host === '[::1]' || host === '::1';
}

const MAX_API_KEY = 500;

export const assistantSettingsPatchSchema = z.object({
  enabled: z.boolean({ message: 'Valor inválido para "ativado".' }).optional(),
  baseUrl: z
    .string()
    .trim()
    .min(1, 'Informe o endereço da API.')
    .max(2_000, 'O endereço da API é longo demais.')
    .refine(isAllowedBaseUrl, 'Use https no endereço da API (http apenas para localhost).')
    .optional(),
  model: z
    .string()
    .trim()
    .min(1, 'Informe o modelo de texto.')
    .max(200, 'O nome do modelo é longo demais.')
    .optional(),
  visionModel: z
    .string()
    .trim()
    .min(1, 'Informe o modelo de visão.')
    .max(200, 'O nome do modelo é longo demais.')
    .optional(),
  ratePerHour: z
    .number({ message: 'Informe um limite de solicitações por hora válido.' })
    .int('O limite deve ser um número inteiro.')
    .min(1, 'O limite deve ser de pelo menos 1 solicitação por hora.')
    .max(1_000, 'O limite deve ser de no máximo 1000 solicitações por hora.')
    .optional(),
  apiKey: z
    .string()
    .trim()
    .min(1, 'Informe a chave da API.')
    .max(MAX_API_KEY, 'A chave da API é longa demais.')
    .nullable()
    .optional(),
});

export const updateAdminSettingsSchema = z.object({
  assistant: assistantSettingsPatchSchema.optional(),
});

export const assistantConnectionTestSchema = z.object({
  apiKey: z
    .string()
    .trim()
    .min(1, 'Informe a chave da API.')
    .max(MAX_API_KEY, 'A chave da API é longa demais.')
    .optional(),
});

export const assistantRequestSchema = z.object({
  mode: z.enum(['edit', 'continue', 'caption', 'equation'], {
    message: 'Modo do Assistente inválido.',
  }),
  instruction: z
    .string()
    .max(MAX_INSTRUCTION, `A instrução deve ter no máximo ${MAX_INSTRUCTION} caracteres.`),
  chapterId: z.string().trim().min(1, 'Informe o capítulo.'),
  text: z.string().max(MAX_TEXT, `O trecho deve ter no máximo ${MAX_TEXT} caracteres.`),
  before: z
    .string()
    .max(MAX_CONTEXT, `O contexto anterior deve ter no máximo ${MAX_CONTEXT} caracteres.`),
  after: z
    .string()
    .max(MAX_CONTEXT, `O contexto seguinte deve ter no máximo ${MAX_CONTEXT} caracteres.`),
  placeholders: z
    .record(z.string().max(20), z.string().max(500))
    .refine(
      (value) => Object.keys(value).length <= 100,
      'Há marcadores demais no trecho selecionado.',
    ),
  figure: z
    .object({
      imageId: z.string().trim().min(1, 'Informe a figura.'),
      filename: z.string().max(300),
      label: z.string().max(200),
    })
    .optional(),
}) satisfies z.ZodType<AssistantRequest>;
