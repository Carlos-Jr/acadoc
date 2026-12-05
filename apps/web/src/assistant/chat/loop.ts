/**
 * Laço do chat do Assistente no navegador.
 *
 * Cada `POST /assistant/chat` termina em `done` ou em `clientTools`. Quando o
 * servidor pede ferramentas de cliente, o executor roda sobre o capítulo aberto,
 * acrescenta uma mensagem `tool` por chamada e a conversa é reenviada. Se alguma
 * ferramenta precisa da decisão do usuário (`propor_texto`), o laço para e
 * devolve a proposta; a próxima rodada começa quando ele decidir.
 */
import type {
  AssistantChatContext,
  AssistantChatMessage,
  AssistantToolCall,
} from '@editmytex/shared';

import type { ChatProposal } from './clientTools';
import {
  streamAssistantChat,
  type ChatStreamOutcome,
  type StreamChatOptions,
} from './stream';
import { t } from '@editmytex/shared';

/** Rodadas de ferramentas de cliente por pedido. */
export const MAX_CHAT_CLIENT_ROUNDS = 4;

export interface ClientToolBatch {
  /** Uma mensagem `tool` por chamada já executada. */
  messages: AssistantChatMessage[];
  /** Propostas que aguardam a decisão do usuário (não reenvia ainda). */
  proposals: ChatProposal[];
}

export interface ChatTurn {
  context: AssistantChatContext;
  executeClientTools: (calls: AssistantToolCall[]) => Promise<ClientToolBatch>;
}

export interface ChatLoopOptions {
  projectId: string;
  messages: AssistantChatMessage[];
  /** Captura o contexto e o executor do pedido seguinte (chamado a cada rodada). */
  getTurn: () => ChatTurn;
  signal: AbortSignal;
  onEvent?: StreamChatOptions['onEvent'];
  streamImpl?: typeof streamAssistantChat;
  maxRounds?: number;
}

export type ChatLoopResult =
  | { status: 'done'; messages: AssistantChatMessage[] }
  | { status: 'pending'; messages: AssistantChatMessage[]; proposals: ChatProposal[] }
  | { status: 'error'; messages: AssistantChatMessage[]; message: string }
  | { status: 'aborted'; messages: AssistantChatMessage[] };

export const ROUND_LIMIT_MESSAGE =
  t('Não consegui concluir o pedido em várias etapas. Divida a solicitação em partes menores.');

export async function runChatLoop(options: ChatLoopOptions): Promise<ChatLoopResult> {
  const stream = options.streamImpl ?? streamAssistantChat;
  const maxRounds = Math.max(1, options.maxRounds ?? MAX_CHAT_CLIENT_ROUNDS);
  let messages = options.messages;

  for (let round = 0; round < maxRounds; round += 1) {
    if (options.signal.aborted) return { status: 'aborted', messages };

    const turn = options.getTurn();
    const outcome: ChatStreamOutcome = await stream(
      options.projectId,
      { messages, context: turn.context },
      { signal: options.signal, onEvent: options.onEvent },
    );

    if (outcome.status === 'aborted') return { status: 'aborted', messages };
    if (outcome.status === 'error') {
      return { status: 'error', messages, message: outcome.message };
    }
    if (outcome.status === 'done') {
      return { status: 'done', messages: outcome.messages };
    }

    messages = outcome.messages;

    let batch: ClientToolBatch;
    try {
      batch = await turn.executeClientTools(outcome.calls);
    } catch {
      return {
        status: 'error',
        messages,
        message: t('Não foi possível executar as ferramentas no editor. Tente novamente.'),
      };
    }

    if (batch.messages.length > 0) {
      messages = [...messages, ...batch.messages];
    }

    if (batch.proposals.length > 0) {
      return { status: 'pending', messages, proposals: batch.proposals };
    }
  }

  return { status: 'error', messages, message: ROUND_LIMIT_MESSAGE };
}
