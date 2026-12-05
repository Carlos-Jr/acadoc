/**
 * Laço do chat do Assistente com function calling.
 *
 * Protocolo sem estado: o cliente reenvia a conversa inteira. A cada rodada o
 * servidor chama o modelo com as ferramentas, executa as ferramentas de
 * SERVIDOR e devolve os resultados ao modelo. Ao primeiro lote com ferramentas
 * de CLIENTE, encerra com `clientTools` + `messages` para o navegador executar
 * e reenviar. Máximo de 8 rodadas por pedido.
 */
import type {
  AssistantChatEvent,
  AssistantChatMessage,
  AssistantChatRequest,
  AssistantToolCall,
  AssistantToolName,
  DocumentLanguage,
  TemplateId,
} from '@editmytex/shared';

import {
  ToolCallAccumulator,
  streamChatCompletionEvents,
  type ChatMessage,
  type ChatTool,
  type FetchLike,
} from './client.js';
import { buildChatSystemPrompt, type ChatDocumentContext } from './chat-prompts.js';
import type { AssistantConfig } from './config.js';
import { assistantAbortedError } from './errors.js';
import {
  CLIENT_TOOL_DEFINITIONS,
  validateClientToolCall,
} from './tools/client-tools.js';
import {
  createServerToolExecutor,
  type ServerToolContext,
  type ServerToolExecutor,
  type ToolResult,
} from './tools/index.js';
import { isAssistantToolName, isClientToolName, isServerToolName } from './tool-names.js';

/** Rodadas máximas de ferramentas por pedido. */
export const MAX_CHAT_ROUNDS = 8;
export const CHAT_TEMPERATURE = 0.3;
export const CHAT_MAX_TOKENS = 3_000;
export const CHAT_ROUND_LIMIT_MESSAGE =
  `Não consegui concluir o pedido em ${MAX_CHAT_ROUNDS} etapas. ` +
  'Tente dividir a solicitação em partes menores ou dar uma instrução mais específica.';
export const INVALID_TOOL_ARGUMENTS_MESSAGE =
  'Os argumentos da ferramenta não são um JSON válido. Envie um objeto JSON.';

export interface ChatDocumentState extends ChatDocumentContext {
  language: DocumentLanguage;
  template: TemplateId;
  documentTitle: string;
  chapterTitle: string | null;
}

export interface ChatRunOptions {
  signal: AbortSignal;
  onEvent: (event: AssistantChatEvent) => void;
  /** Projeto do usuário onde as ferramentas de servidor atuam. */
  toolContext: ServerToolContext;
}

export interface AssistantChatServiceDeps {
  fetchImpl?: FetchLike;
  toolExecutor?: ServerToolExecutor;
  maxRounds?: number;
  temperature?: number;
  maxTokens?: number;
}

interface DecodedToolCall {
  id: string;
  name: string;
  rawArguments: string;
  args: Record<string, unknown>;
  invalid: boolean;
}

function decodeArguments(raw: string): { args: Record<string, unknown>; invalid: boolean } {
  const text = raw.trim();
  if (text === '') return { args: {}, invalid: false };
  try {
    const parsed: unknown = JSON.parse(text);
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
      return { args: {}, invalid: true };
    }
    return { args: parsed as Record<string, unknown>, invalid: false };
  } catch {
    return { args: {}, invalid: true };
  }
}

function decodeToolCall(draft: { id: string; name: string; arguments: string }): DecodedToolCall {
  const decoded = decodeArguments(draft.arguments);
  return {
    id: draft.id,
    name: draft.name,
    rawArguments: draft.arguments,
    args: decoded.args,
    invalid: decoded.invalid,
  };
}

function toApiMessage(message: AssistantChatMessage): ChatMessage {
  if (message.role === 'user') return { role: 'user', content: message.content };

  if (message.role === 'assistant') {
    const calls = message.toolCalls?.map((call) => ({
      id: call.id,
      type: 'function' as const,
      function: { name: call.name, arguments: JSON.stringify(call.args) },
    }));
    return {
      role: 'assistant',
      content: message.content === '' && calls && calls.length > 0 ? null : message.content,
      ...(calls && calls.length > 0 ? { tool_calls: calls } : {}),
    };
  }

  return {
    role: 'tool',
    content: message.content,
    tool_call_id: message.toolCallId,
    name: message.name,
  };
}

function cloneMessage(message: AssistantChatMessage): AssistantChatMessage {
  if (message.role === 'assistant') {
    return {
      role: 'assistant',
      content: message.content,
      ...(message.toolCalls
        ? { toolCalls: message.toolCalls.map((call) => ({ ...call, args: { ...call.args } })) }
        : {}),
    };
  }
  return { ...message };
}

function toolResultContent(result: ToolResult): string {
  return JSON.stringify(
    result.ok
      ? { ok: true, ...result.data }
      : { ok: false, erro: result.summary, ...result.data },
  );
}

export class AssistantChatService {
  private readonly fetchImpl: FetchLike | undefined;
  private readonly toolExecutor: ServerToolExecutor;
  private readonly maxRounds: number;
  private readonly temperature: number;
  private readonly maxTokens: number;

  constructor(deps: AssistantChatServiceDeps = {}) {
    this.fetchImpl = deps.fetchImpl;
    this.toolExecutor =
      deps.toolExecutor ??
      createServerToolExecutor({ fetchImpl: deps.fetchImpl, searchTimeoutMs: undefined });
    this.maxRounds = Math.max(1, deps.maxRounds ?? MAX_CHAT_ROUNDS);
    this.temperature = deps.temperature ?? CHAT_TEMPERATURE;
    this.maxTokens = deps.maxTokens ?? CHAT_MAX_TOKENS;
  }

  /** Definições enviadas à API no campo `tools`: ferramentas de servidor e de cliente. */
  get tools(): ChatTool[] {
    return [...this.toolExecutor.definitions, ...CLIENT_TOOL_DEFINITIONS];
  }

  /**
   * Roda o laço e emite os eventos do contrato. Erros da API/cancelamento
   * chegam como `AssistantError` e são traduzidos pela rota.
   */
  async run(
    request: AssistantChatRequest,
    document: ChatDocumentState,
    config: AssistantConfig,
    options: ChatRunOptions,
  ): Promise<void> {
    const { onEvent, signal } = options;

    const conversation: AssistantChatMessage[] = request.messages.map(cloneMessage);
    const apiMessages: ChatMessage[] = [
      { role: 'system', content: buildChatSystemPrompt(document, request.context) },
      ...request.messages.map(toApiMessage),
    ];

    const pushAssistant = (content: string, toolCalls?: AssistantToolCall[]): void => {
      conversation.push(
        toolCalls && toolCalls.length > 0
          ? { role: 'assistant', content, toolCalls }
          : { role: 'assistant', content },
      );

      const calls = toolCalls?.map((call) => ({
        id: call.id,
        type: 'function' as const,
        function: { name: call.name, arguments: JSON.stringify(call.args) },
      }));
      apiMessages.push({
        role: 'assistant',
        content: content === '' && calls && calls.length > 0 ? null : content,
        ...(calls && calls.length > 0 ? { tool_calls: calls } : {}),
      });
    };

    const pushToolMessage = (message: {
      toolCallId: string;
      name: AssistantToolName;
      content: string;
      summary: string;
      ok: boolean;
    }): void => {
      conversation.push({ role: 'tool', ...message });
      apiMessages.push({
        role: 'tool',
        content: message.content,
        tool_call_id: message.toolCallId,
        name: message.name,
      });
    };

    const finishWithExplanation = (text: string, explanation: string): void => {
      if (explanation !== '') onEvent({ delta: explanation });
      const content = text === '' ? explanation : `${text}\n\n${explanation}`;
      pushAssistant(content);
      onEvent({ done: true, messages: conversation });
    };

    for (let round = 0; round < this.maxRounds; round += 1) {
      if (signal.aborted) throw assistantAbortedError();

      const accumulator = new ToolCallAccumulator();
      let text = '';

      for await (const chunk of streamChatCompletionEvents({
        config,
        messages: apiMessages,
        tools: this.tools,
        toolChoice: 'auto',
        temperature: this.temperature,
        maxTokens: this.maxTokens,
        signal,
        fetchImpl: this.fetchImpl,
      })) {
        if (chunk.toolCall) accumulator.ingest(chunk.toolCall);
        if (chunk.content !== '') {
          text += chunk.content;
          onEvent({ delta: chunk.content });
        }
      }

      const drafts = accumulator.finish();
      if (drafts.length === 0) {
        pushAssistant(text);
        onEvent({ done: true, messages: conversation });
        return;
      }

      const calls = drafts.map(decodeToolCall);

      // Ferramenta fora do contrato: não dá para representar a chamada na
      // conversa nem executá-la; encerra explicando em vez de arriscar um
      // histórico inconsistente.
      if (calls.some((call) => !isAssistantToolName(call.name))) {
        finishWithExplanation(
          text,
          'Uma ferramenta pedida pelo modelo não está disponível. Tente reformular o pedido.',
        );
        return;
      }

      const assistantCalls: AssistantToolCall[] = calls.map((call) => ({
        id: call.id,
        name: call.name as AssistantToolName,
        args: call.args,
      }));

      // A mensagem do assistente precisa vir antes dos resultados das
      // ferramentas na conversa enviada ao modelo.
      pushAssistant(text, assistantCalls);

      const clientCalls: AssistantToolCall[] = [];

      for (const call of calls) {
        if (isServerToolName(call.name)) {
          const toolCall: AssistantToolCall = {
            id: call.id,
            name: call.name,
            args: call.args,
          };
          onEvent({ toolStart: toolCall });

          const result = await this.toolExecutor.execute(
            call.name,
            call.rawArguments,
            { ...options.toolContext, signal },
          );
          onEvent({
            toolResult: {
              id: call.id,
              name: call.name,
              ok: result.ok,
              summary: result.summary,
            },
          });
          pushToolMessage({
            toolCallId: call.id,
            name: call.name,
            content: toolResultContent(result),
            summary: result.summary,
            ok: result.ok,
          });
          continue;
        }

        // Ferramenta de cliente: o navegador executa. Argumentos quebrados
        // voltam ao modelo como falha, sem sair do servidor.
        if (call.invalid) {
          pushToolMessage({
            toolCallId: call.id,
            name: call.name as AssistantToolName,
            content: JSON.stringify({ ok: false, erro: INVALID_TOOL_ARGUMENTS_MESSAGE }),
            summary: INVALID_TOOL_ARGUMENTS_MESSAGE,
            ok: false,
          });
          continue;
        }

        if (isClientToolName(call.name)) {
          // O mesmo schema do JSON Schema enviado ao modelo é aplicado aqui:
          // argumentos fora do contrato (ou incompatíveis com o contexto do
          // editor) voltam ao modelo para ele corrigir a chamada.
          const validation = validateClientToolCall(call.name, call.args, request.context);
          if (!validation.ok) {
            pushToolMessage({
              toolCallId: call.id,
              name: call.name,
              content: JSON.stringify({ ok: false, erro: validation.message }),
              summary: validation.message,
              ok: false,
            });
            continue;
          }
          clientCalls.push({ id: call.id, name: call.name, args: validation.args });
        }
      }

      if (clientCalls.length > 0) {
        onEvent({ clientTools: clientCalls, messages: conversation });
        return;
      }
    }

    finishWithExplanation('', CHAT_ROUND_LIMIT_MESSAGE);
  }
}
