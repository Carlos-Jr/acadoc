import { z } from 'zod';
import type { AssistantChatRequest, AssistantRequest } from '@editmytex/shared';

import { ASSISTANT_TOOL_NAMES } from './tool-names.js';
import { t } from '@editmytex/shared';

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
  enabled: z.boolean({ message: t('Valor inválido para "ativado".') }).optional(),
  baseUrl: z
    .string()
    .trim()
    .min(1, t('Informe o endereço da API.'))
    .max(2_000, t('O endereço da API é longo demais.'))
    .refine(isAllowedBaseUrl, t('Use https no endereço da API (http apenas para localhost).'))
    .optional(),
  model: z
    .string()
    .trim()
    .min(1, t('Informe o modelo de texto.'))
    .max(200, t('O nome do modelo é longo demais.'))
    .optional(),
  visionModel: z
    .string()
    .trim()
    .min(1, t('Informe o modelo de visão.'))
    .max(200, t('O nome do modelo é longo demais.'))
    .optional(),
  ratePerHour: z
    .number({ message: t('Informe um limite de solicitações por hora válido.') })
    .int(t('O limite deve ser um número inteiro.'))
    .min(1, t('O limite deve ser de pelo menos 1 solicitação por hora.'))
    .max(1_000, t('O limite deve ser de no máximo 1000 solicitações por hora.'))
    .optional(),
  apiKey: z
    .string()
    .trim()
    .min(1, t('Informe a chave da API.'))
    .max(MAX_API_KEY, t('A chave da API é longa demais.'))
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
    .min(1, t('Informe a chave da API.'))
    .max(MAX_API_KEY, t('A chave da API é longa demais.'))
    .optional(),
});

export const assistantRequestSchema = z.object({
  mode: z.enum(['edit', 'continue', 'caption', 'equation'], {
    message: t('Modo do Assistente inválido.'),
  }),
  instruction: z
    .string()
    .max(MAX_INSTRUCTION, t('A instrução deve ter no máximo {MAX_INSTRUCTION} caracteres.', { MAX_INSTRUCTION })),
  chapterId: z.string().trim().min(1, t('Informe o capítulo.')),
  text: z.string().max(MAX_TEXT, t('O trecho deve ter no máximo {MAX_TEXT} caracteres.', { MAX_TEXT })),
  before: z
    .string()
    .max(MAX_CONTEXT, t('O contexto anterior deve ter no máximo {MAX_CONTEXT} caracteres.', { MAX_CONTEXT })),
  after: z
    .string()
    .max(MAX_CONTEXT, t('O contexto seguinte deve ter no máximo {MAX_CONTEXT} caracteres.', { MAX_CONTEXT })),
  placeholders: z
    .record(z.string().max(20), z.string().max(500))
    .refine(
      (value) => Object.keys(value).length <= 100,
      t('Há marcadores demais no trecho selecionado.'),
    ),
  figure: z
    .object({
      imageId: z.string().trim().min(1, t('Informe a figura.')),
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
  .string({ message: t('O conteúdo da mensagem deve ser um texto.') })
  .max(CHAT_MAX_CHARS, t('A mensagem deve ter no máximo {CHAT_MAX_CHARS} caracteres.', { CHAT_MAX_CHARS }));

export const assistantChatToolCallSchema = z.object({
  id: z
    .string({ message: t('Identificador da chamada de ferramenta inválido.') })
    .trim()
    .min(1, t('Identificador da chamada de ferramenta inválido.'))
    .max(200, t('Identificador da chamada de ferramenta inválido.')),
  name: z.enum(ASSISTANT_TOOL_NAMES, { message: t('Ferramenta do Assistente inválida.') }),
  args: z.record(z.string(), z.unknown(), {
    message: t('Os argumentos da chamada de ferramenta devem ser um objeto.'),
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
    .array(assistantChatToolCallSchema, { message: t('Chamadas de ferramenta inválidas.') })
    .max(CHAT_MAX_TOOL_CALLS, t('Uma mensagem pode pedir no máximo {CHAT_MAX_TOOL_CALLS} ferramentas.', { CHAT_MAX_TOOL_CALLS }))
    .optional(),
});

const chatToolMessageSchema = z.object({
  role: z.literal('tool'),
  toolCallId: z
    .string({ message: t('Identificador da chamada de ferramenta inválido.') })
    .trim()
    .min(1, t('Identificador da chamada de ferramenta inválido.'))
    .max(200, t('Identificador da chamada de ferramenta inválido.')),
  name: z.enum(ASSISTANT_TOOL_NAMES, { message: t('Ferramenta do Assistente inválida.') }),
  content: chatContentSchema,
  summary: z
    .string({ message: t('O resumo do resultado deve ser um texto.') })
    .max(2_000, t('O resumo do resultado deve ter no máximo 2000 caracteres.')),
  ok: z.boolean({ message: t('O resultado da ferramenta deve informar ok (verdadeiro ou falso).') }),
});

const chatMessageSchema = z.discriminatedUnion(
  'role',
  [chatUserMessageSchema, chatAssistantMessageSchema, chatToolMessageSchema],
  { message: t('Tipo de mensagem inválido na conversa do Assistente.') },
);

export const assistantChatContextSchema = z.object({
  chapterId: z
    .string({ message: t('O capítulo do contexto deve ser um texto.') })
    .trim()
    .max(200, t('O identificador do capítulo é inválido.'))
    .nullable(),
  selection: z
    .string({ message: t('A seleção deve ser um texto.') })
    .max(CHAT_MAX_SELECTION, t('A seleção deve ter no máximo {CHAT_MAX_SELECTION} caracteres.', { CHAT_MAX_SELECTION })),
  placeholders: z
    .record(z.string().max(20), z.string().max(500), {
      message: t('Os marcadores do contexto são inválidos.'),
    })
    .refine(
      (value) => Object.keys(value).length <= 100,
      t('Há marcadores demais no contexto do Assistente.'),
    ),
  before: z
    .string({ message: t('O contexto anterior deve ser um texto.') })
    .max(CHAT_MAX_CONTEXT, t('O contexto anterior deve ter no máximo {CHAT_MAX_CONTEXT} caracteres.', { CHAT_MAX_CONTEXT })),
  after: z
    .string({ message: t('O contexto seguinte deve ser um texto.') })
    .max(CHAT_MAX_CONTEXT, t('O contexto seguinte deve ter no máximo {CHAT_MAX_CONTEXT} caracteres.', { CHAT_MAX_CONTEXT })),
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
      { message: t('A parte do documento anexada é inválida.') },
    )
    .nullable()
    .optional(),
  attachCompileError: z
    .boolean({ message: t('A opção de anexar o erro do PDF é inválida.') })
    .optional(),
});

export const assistantChatRequestSchema = z
  .object({
    messages: z
      .array(chatMessageSchema, { message: t('A conversa do Assistente é inválida.') })
      .min(1, t('Envie ao menos uma mensagem para o Assistente.'))
      .max(CHAT_MAX_MESSAGES, t('A conversa deve ter no máximo {CHAT_MAX_MESSAGES} mensagens.', { CHAT_MAX_MESSAGES })),
    context: assistantChatContextSchema,
  })
  .superRefine((value, ctx) => {
    const total = value.messages.reduce((sum, message) => sum + message.content.length, 0);
    if (total > CHAT_MAX_CHARS) {
      ctx.addIssue({
        code: 'custom',
        message: t('A conversa deve ter no máximo {CHAT_MAX_CHARS} caracteres somados.', { CHAT_MAX_CHARS }),
        path: ['messages'],
      });
    }
  }) satisfies z.ZodType<AssistantChatRequest>;
