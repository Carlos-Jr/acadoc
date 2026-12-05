import { describe, expect, it, vi } from 'vitest';
import type {
  AssistantChatContext,
  AssistantChatMessage,
  AssistantToolCall,
} from '@editmytex/shared';
import type { ChatProposal } from '../src/assistant/chat/clientTools';
import { ROUND_LIMIT_MESSAGE, runChatLoop } from '../src/assistant/chat/loop';
import { streamAssistantChat } from '../src/assistant/chat/stream';

const CONTEXT: AssistantChatContext = {
  chapterId: 'cap-1',
  selection: 'trecho',
  placeholders: {},
  before: 'Antes',
  after: 'Depois',
};

const user: AssistantChatMessage = { role: 'user', content: 'Cite o Silva aqui' };

const citationCall: AssistantToolCall = {
  id: 'call-1',
  name: 'inserir_citacao',
  args: { chaves: ['silva2024'] },
};

const assistantWithCall: AssistantChatMessage = {
  role: 'assistant',
  content: '',
  toolCalls: [citationCall],
};

const citationToolMessage: AssistantChatMessage = {
  role: 'tool',
  toolCallId: 'call-1',
  name: 'inserir_citacao',
  content: '{"ok":true}',
  summary: 'Citação inserida: silva2024.',
  ok: true,
};

function turn(execute: (calls: AssistantToolCall[]) => Promise<{ messages: AssistantChatMessage[]; proposals: ChatProposal[] }>) {
  return { context: CONTEXT, executeClientTools: execute };
}

describe('laço do chat', () => {
  it('executa as ferramentas de cliente e reenvia a conversa', async () => {
    const finalMessages: AssistantChatMessage[] = [
      user,
      assistantWithCall,
      citationToolMessage,
      { role: 'assistant', content: 'Citação inserida no capítulo.' },
    ];

    const streamImpl = vi.fn(async (_projectId: string, request: { messages: AssistantChatMessage[] }) => {
      if (streamImpl.mock.calls.length === 1) {
        return {
          status: 'clientTools' as const,
          calls: [citationCall],
          messages: [user, assistantWithCall],
        };
      }
      expect(request.messages).toEqual([user, assistantWithCall, citationToolMessage]);
      return { status: 'done' as const, messages: finalMessages };
    });

    const execute = vi.fn(async () => ({
      messages: [citationToolMessage],
      proposals: [],
    }));
    const getTurn = vi.fn(() => turn(execute));

    const result = await runChatLoop({
      projectId: 'proj-1',
      messages: [user],
      getTurn,
      signal: new AbortController().signal,
      streamImpl: streamImpl as unknown as typeof streamAssistantChat,
    });

    expect(result).toEqual({ status: 'done', messages: finalMessages });
    expect(streamImpl).toHaveBeenCalledTimes(2);
    expect(execute).toHaveBeenCalledWith([citationCall]);
    expect(getTurn).toHaveBeenCalledTimes(2);
  });

  it('para e devolve a proposta quando o usuário precisa decidir', async () => {
    const proposal = {
      toolCallId: 'call-2',
      placement: 'substituir_selecao',
      text: 'texto novo',
      explanation: '',
      chapterId: 'cap-1',
      serialized: {},
      diff: [],
    } as unknown as ChatProposal;

    const streamImpl = vi.fn(async () => ({
      status: 'clientTools' as const,
      calls: [{ id: 'call-2', name: 'propor_texto' as const, args: { texto: 'texto novo' } }],
      messages: [user, assistantWithCall],
    }));

    const result = await runChatLoop({
      projectId: 'proj-1',
      messages: [user],
      getTurn: () => turn(async () => ({ messages: [], proposals: [proposal] })),
      signal: new AbortController().signal,
      streamImpl: streamImpl as unknown as typeof streamAssistantChat,
    });

    expect(result).toEqual({
      status: 'pending',
      messages: [user, assistantWithCall],
      proposals: [proposal],
    });
    expect(streamImpl).toHaveBeenCalledTimes(1);
  });

  it('encerra com mensagem quando as rodadas de cliente se esgotam', async () => {
    const streamImpl = vi.fn(async () => ({
      status: 'clientTools' as const,
      calls: [citationCall],
      messages: [user, assistantWithCall],
    }));

    const result = await runChatLoop({
      projectId: 'proj-1',
      messages: [user],
      getTurn: () =>
        turn(async () => ({
          messages: [
            {
              ...citationToolMessage,
              content: '{"ok":false}',
              summary: 'Não deu.',
              ok: false,
            },
          ],
          proposals: [],
        })),
      signal: new AbortController().signal,
      streamImpl: streamImpl as unknown as typeof streamAssistantChat,
      maxRounds: 2,
    });

    expect(result).toEqual({
      status: 'error',
      messages: [
        user,
        assistantWithCall,
        { ...citationToolMessage, content: '{"ok":false}', summary: 'Não deu.', ok: false },
      ],
      message: ROUND_LIMIT_MESSAGE,
    });
    expect(streamImpl).toHaveBeenCalledTimes(2);
  });

  it('devolve o erro do stream sem reenviar', async () => {
    const streamImpl = vi.fn(async () => ({
      status: 'error' as const,
      message: 'Você atingiu o limite de solicitações do Assistente por hora.',
    }));

    const result = await runChatLoop({
      projectId: 'proj-1',
      messages: [user],
      getTurn: () => turn(async () => ({ messages: [], proposals: [] })),
      signal: new AbortController().signal,
      streamImpl: streamImpl as unknown as typeof streamAssistantChat,
    });

    expect(result).toEqual({
      status: 'error',
      messages: [user],
      message: 'Você atingiu o limite de solicitações do Assistente por hora.',
    });
    expect(streamImpl).toHaveBeenCalledTimes(1);
  });

  it('não envia nada quando o pedido já foi cancelado', async () => {
    const controller = new AbortController();
    controller.abort();
    const streamImpl = vi.fn();

    const result = await runChatLoop({
      projectId: 'proj-1',
      messages: [user],
      getTurn: () => turn(async () => ({ messages: [], proposals: [] })),
      signal: controller.signal,
      streamImpl: streamImpl as unknown as typeof streamAssistantChat,
    });

    expect(result).toEqual({ status: 'aborted', messages: [user] });
    expect(streamImpl).not.toHaveBeenCalled();
  });

  it('transforma falha do executor em erro amigável', async () => {
    const streamImpl = vi.fn(async () => ({
      status: 'clientTools' as const,
      calls: [citationCall],
      messages: [user, assistantWithCall],
    }));

    const result = await runChatLoop({
      projectId: 'proj-1',
      messages: [user],
      getTurn: () =>
        turn(async () => {
          throw new Error('falhou');
        }),
      signal: new AbortController().signal,
      streamImpl: streamImpl as unknown as typeof streamAssistantChat,
    });

    expect(result.status).toBe('error');
    if (result.status === 'error') {
      expect(result.message).toContain('ferramentas no editor');
    }
  });
});
