/**
 * Limites do contrato do chat do Assistente.
 *
 * O protocolo é sem estado: o navegador guarda a conversa inteira e a reenvia
 * a cada pedido. O servidor aceita até 60 mensagens e 60 000 caracteres
 * somados; passando disso o pedido é recusado. Como a conversa do painel nunca
 * é reiniciada, o cliente envia apenas a parte final que cabe, sem cortar um
 * par de chamada de ferramenta (mensagem `assistant` com toolCalls + as
 * mensagens `tool` correspondentes) e sem começar por uma mensagem `tool`.
 */
import type { AssistantChatMessage } from '@editmytex/shared';

export const CHAT_MAX_MESSAGES = 60;
export const CHAT_MAX_CHARS = 60_000;

interface MessageUnit {
  /** Primeira mensagem do grupo (índice inclusivo). */
  start: number;
  /** Fim do grupo (índice exclusivo). */
  end: number;
  messages: number;
  chars: number;
}

function contentLength(message: AssistantChatMessage): number {
  return message.content.length;
}

/** Agrupa uma chamada de ferramenta do assistente com os resultados que a seguem. */
function groupMessages(messages: AssistantChatMessage[]): MessageUnit[] {
  const units: MessageUnit[] = [];
  let index = 0;

  while (index < messages.length) {
    const start = index;
    const message = messages[index];
    index += 1;

    if (message?.role === 'assistant' && (message.toolCalls?.length ?? 0) > 0) {
      while (index < messages.length && messages[index]?.role === 'tool') index += 1;
    }

    let chars = 0;
    for (let position = start; position < index; position += 1) {
      const current = messages[position];
      if (current) chars += contentLength(current);
    }

    units.push({ start, end: index, messages: index - start, chars });
  }

  return units;
}

/**
 * Devolve a maior parte final da conversa que cabe nos limites do contrato.
 * A conversa guardada (e exibida) não muda: só o pedido ao servidor é cortado.
 */
export function limitChatMessages(messages: AssistantChatMessage[]): AssistantChatMessage[] {
  if (messages.length === 0) return messages;

  const units = groupMessages(messages);
  let count = 0;
  let chars = 0;
  let firstUnit = units.length;

  for (let index = units.length - 1; index >= 0; index -= 1) {
    const unit = units[index];
    if (!unit) break;
    if (count + unit.messages > CHAT_MAX_MESSAGES || chars + unit.chars > CHAT_MAX_CHARS) break;
    count += unit.messages;
    chars += unit.chars;
    firstUnit = index;
  }

  // Nada cabe (mensagem maior que o limite): mantém a última unidade, para o
  // servidor responder com o erro de validação em vez de receber uma conversa vazia.
  if (firstUnit === units.length) firstUnit = units.length - 1;

  const start = units[firstUnit]?.start ?? messages.length;
  const limited = messages.slice(start);

  // Conversa antiga/inconsistente pode começar por uma mensagem `tool` solta.
  let skip = 0;
  while (limited[skip]?.role === 'tool') skip += 1;
  return skip > 0 ? limited.slice(skip) : limited;
}
