import { describe, expect, it } from 'vitest';
import type { AssistantChatMessage } from '@editmytex/shared';
import {
  CHAT_MAX_CHARS,
  CHAT_MAX_MESSAGES,
  limitChatMessages,
} from '../src/assistant/chat/limits';

function user(content: string): AssistantChatMessage {
  return { role: 'user', content };
}

function tool(toolCallId: string, content = 'resultado'): AssistantChatMessage {
  return {
    role: 'tool',
    toolCallId,
    name: 'listar_capitulos',
    content,
    summary: 'Capítulos listados.',
    ok: true,
  };
}

describe('parte final da conversa enviada ao servidor', () => {
  it('mantém a conversa inteira quando ela cabe nos limites', () => {
    const messages = [user('Oi'), { role: 'assistant' as const, content: 'Olá!' }, user('Tudo bem?')];
    expect(limitChatMessages(messages)).toEqual(messages);
  });

  it('corta pelo início ao passar do limite de mensagens', () => {
    const messages = Array.from({ length: CHAT_MAX_MESSAGES + 10 }, (_value, index) =>
      user(`mensagem ${index}`),
    );

    const limited = limitChatMessages(messages);
    expect(limited).toHaveLength(CHAT_MAX_MESSAGES);
    expect(limited[0]).toEqual(user('mensagem 10'));
    expect(limited.at(-1)).toEqual(user('mensagem 69'));
  });

  it('corta pelo início ao passar do limite de caracteres', () => {
    const messages = [user('a'.repeat(30_000)), user('b'.repeat(30_000)), user('c'.repeat(30_000))];

    const limited = limitChatMessages(messages);
    expect(limited).toHaveLength(2);
    expect(limited[0]).toEqual(user('b'.repeat(30_000)));
    expect(
      limited.reduce((total, message) => total + message.content.length, 0),
    ).toBe(CHAT_MAX_CHARS);
  });

  it('nunca começa por uma mensagem tool', () => {
    const messages = [tool('chamada-antiga'), user('Oi')];
    expect(limitChatMessages(messages)).toEqual([user('Oi')]);
  });

  it('não separa a chamada de ferramenta das mensagens tool correspondentes', () => {
    const call: AssistantChatMessage = {
      role: 'assistant',
      content: '',
      toolCalls: [{ id: 'c1', name: 'listar_capitulos', args: {} }],
    };
    const messages = [
      user('antes'),
      call,
      tool('c1'),
      ...Array.from({ length: CHAT_MAX_MESSAGES - 2 }, (_value, index) => user(`depois ${index}`)),
    ];

    const limited = limitChatMessages(messages);
    expect(limited).toHaveLength(CHAT_MAX_MESSAGES);
    expect(limited[0]).toEqual(call);
    expect(limited[1]).toEqual(tool('c1'));
    expect(limited.some((message) => message.role === 'tool' && message.toolCallId === 'c1')).toBe(
      true,
    );
  });

  it('descarta o grupo inteiro quando a chamada não cabe com as mensagens tool', () => {
    const call: AssistantChatMessage = {
      role: 'assistant',
      content: '',
      toolCalls: [{ id: 'c1', name: 'listar_capitulos', args: {} }],
    };
    const messages = [
      call,
      tool('c1'),
      ...Array.from({ length: CHAT_MAX_MESSAGES }, (_value, index) => user(`depois ${index}`)),
    ];

    const limited = limitChatMessages(messages);
    expect(limited).toHaveLength(CHAT_MAX_MESSAGES);
    expect(limited.every((message) => message.role === 'user')).toBe(true);
    expect(limited[0]).toEqual(user('depois 0'));
  });
});
