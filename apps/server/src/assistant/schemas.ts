import { z } from 'zod';
import type { AssistantChatRequest, AssistantRequest } from '@editmytex/shared';

import { ASSISTANT_TOOL_NAMES } from './tool-names.js';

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

// --- Chat com ferramentas --------------------------------------------------

export const CHAT_MAX_MESSAGES = 60;
export const CHAT_MAX_CHARS = 60_000;
export const CHAT_MAX_SELECTION = 20_000;
export const CHAT_MAX_CONTEXT = 4_000;
export const CHAT_MAX_TOOL_CALLS = 20;

const chatContentSchema = z
  .string({ message: 'O conteúdo da mensagem deve ser um texto.' })
  .max(CHAT_MAX_CHARS, `A mensagem deve ter no máximo ${CHAT_MAX_CHARS} caracteres.`);

export const assistantChatToolCallSchema = z.object({
  id: z
    .string({ message: 'Identificador da chamada de ferramenta inválido.' })
    .trim()
    .min(1, 'Identificador da chamada de ferramenta inválido.')
    .max(200, 'Identificador da chamada de ferramenta inválido.'),
  name: z.enum(ASSISTANT_TOOL_NAMES, { message: 'Ferramenta do Assistente inválida.' }),
  args: z.record(z.string(), z.unknown(), {
    message: 'Os argumentos da chamada de ferramenta devem ser um objeto.',
  }),
});

const chatUserMessageSchema = z.object({
  role: z.literal('user'),
  content: chatContentSchema,
});

const chatAssistantMessageSchema = z.object({
  role: z.literal('assistant'),
  content: chatContentSchema,
  toolCalls: z
    .array(assistantChatToolCallSchema, { message: 'Chamadas de ferramenta inválidas.' })
    .max(CHAT_MAX_TOOL_CALLS, `Uma mensagem pode pedir no máximo ${CHAT_MAX_TOOL_CALLS} ferramentas.`)
    .optional(),
});

const chatToolMessageSchema = z.object({
  role: z.literal('tool'),
  toolCallId: z
    .string({ message: 'Identificador da chamada de ferramenta inválido.' })
    .trim()
    .min(1, 'Identificador da chamada de ferramenta inválido.')
    .max(200, 'Identificador da chamada de ferramenta inválido.'),
  name: z.enum(ASSISTANT_TOOL_NAMES, { message: 'Ferramenta do Assistente inválida.' }),
  content: chatContentSchema,
  summary: z
    .string({ message: 'O resumo do resultado deve ser um texto.' })
    .max(2_000, 'O resumo do resultado deve ter no máximo 2000 caracteres.'),
  ok: z.boolean({ message: 'O resultado da ferramenta deve informar ok (verdadeiro ou falso).' }),
});

const chatMessageSchema = z.discriminatedUnion(
  'role',
  [chatUserMessageSchema, chatAssistantMessageSchema, chatToolMessageSchema],
  { message: 'Tipo de mensagem inválido na conversa do Assistente.' },
);

export const assistantChatContextSchema = z.object({
  chapterId: z
    .string({ message: 'O capítulo do contexto deve ser um texto.' })
    .trim()
    .max(200, 'O identificador do capítulo é inválido.')
    .nullable(),
  selection: z
    .string({ message: 'A seleção deve ser um texto.' })
    .max(CHAT_MAX_SELECTION, `A seleção deve ter no máximo ${CHAT_MAX_SELECTION} caracteres.`),
  placeholders: z
    .record(z.string().max(20), z.string().max(500), {
      message: 'Os marcadores do contexto são inválidos.',
    })
    .refine(
      (value) => Object.keys(value).length <= 100,
      'Há marcadores demais no contexto do Assistente.',
    ),
  before: z
    .string({ message: 'O contexto anterior deve ser um texto.' })
    .max(CHAT_MAX_CONTEXT, `O contexto anterior deve ter no máximo ${CHAT_MAX_CONTEXT} caracteres.`),
  after: z
    .string({ message: 'O contexto seguinte deve ser um texto.' })
    .max(CHAT_MAX_CONTEXT, `O contexto seguinte deve ter no máximo ${CHAT_MAX_CONTEXT} caracteres.`),
  attach: z
    .discriminatedUnion(
      'kind',
      [
        z.object({ kind: z.literal('document') }),
        z.object({ kind: z.literal('chapter'), chapterId: z.string().trim().min(1).max(200) }),
        z.object({
          kind: z.literal('section'),
          chapterId: z.string().trim().min(1).max(200),
          index: z.number().int().min(0).max(10_000),
          title: z.string().max(500),
        }),
      ],
      { message: 'A parte do documento anexada é inválida.' },
    )
    .nullable()
    .optional(),
  attachCompileError: z
    .boolean({ message: 'A opção de anexar o erro do PDF é inválida.' })
    .optional(),
});

export const assistantChatRequestSchema = z
  .object({
    messages: z
      .array(chatMessageSchema, { message: 'A conversa do Assistente é inválida.' })
      .min(1, 'Envie ao menos uma mensagem para o Assistente.')
      .max(CHAT_MAX_MESSAGES, `A conversa deve ter no máximo ${CHAT_MAX_MESSAGES} mensagens.`),
    context: assistantChatContextSchema,
  })
  .superRefine((value, ctx) => {
    const total = value.messages.reduce((sum, message) => sum + message.content.length, 0);
    if (total > CHAT_MAX_CHARS) {
      ctx.addIssue({
        code: 'custom',
        message: `A conversa deve ter no máximo ${CHAT_MAX_CHARS} caracteres somados.`,
        path: ['messages'],
      });
    }
  }) satisfies z.ZodType<AssistantChatRequest>;
