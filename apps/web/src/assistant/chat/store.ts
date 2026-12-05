/**
 * Conversa do chat do Assistente por projeto.
 *
 * Fica em memória durante a sessão: fechar e reabrir o painel ou trocar de
 * capítulo não perde as mensagens. Não há persistência no servidor — o
 * protocolo é sem estado e o navegador é quem guarda a conversa.
 */
import type {
  AssistantAttachmentScope,
  AssistantChatMessage,
  AssistantToolName,
} from '@editmytex/shared';
import { create } from 'zustand';

import type { ChatProposal } from './clientTools';

export type ProposalDecision = 'pending' | 'applied' | 'refused' | 'failed';

export type ChatItem =
  | { id: string; kind: 'user'; text: string }
  | { id: string; kind: 'assistant'; text: string; streaming?: boolean }
  | {
      id: string;
      kind: 'tool';
      toolCallId: string;
      name: AssistantToolName;
      status: 'running' | 'ok' | 'error';
      summary: string;
    }
  | {
      id: string;
      kind: 'proposal';
      proposal: ChatProposal;
      decision: ProposalDecision;
      error?: string;
    }
  | { id: string; kind: 'error'; message: string }
  | { id: string; kind: 'notice'; text: string };

export interface ChatSession {
  /** Conversa no contrato do servidor (user, assistant, tool). */
  conversation: AssistantChatMessage[];
  /** Mensagens como aparecem no painel. */
  items: ChatItem[];
  running: boolean;
  /** Parte do documento que vai junto de cada pedido (nenhuma por padrão). */
  attach: AssistantAttachmentScope | null;
  /** Cada pedido leva também o último erro de geração do PDF. */
  attachCompileError: boolean;
  /** Texto a colocar na caixa de mensagem quando o painel abrir. */
  pendingDraft: string | null;
}

export const EMPTY_CHAT_SESSION: ChatSession = {
  conversation: [],
  items: [],
  running: false,
  attach: null,
  attachCompileError: false,
  pendingDraft: null,
};

interface AssistantChatStore {
  sessions: Record<string, ChatSession>;
  update: (projectId: string, updater: (session: ChatSession) => ChatSession) => void;
}

export const useAssistantChatStore = create<AssistantChatStore>((set) => ({
  sessions: {},
  update: (projectId, updater) =>
    set((state) => {
      const current = state.sessions[projectId] ?? EMPTY_CHAT_SESSION;
      const next = updater(current);
      if (next === current) return state;
      return { sessions: { ...state.sessions, [projectId]: next } };
    }),
}));

/** Conversa fora do React (usada nos callbacks assíncronos). */
export function getChatSession(projectId: string): ChatSession {
  return useAssistantChatStore.getState().sessions[projectId] ?? EMPTY_CHAT_SESSION;
}

/** Esquece todas as conversas (ao sair da conta). */
export function clearAssistantChats(): void {
  useAssistantChatStore.setState({ sessions: {} });
}

export function updateChatSession(
  projectId: string,
  updater: (session: ChatSession) => ChatSession,
): void {
  useAssistantChatStore.getState().update(projectId, updater);
}

let itemCounter = 0;

/** Identificador local de item do painel. */
export function nextChatItemId(prefix = 'item'): string {
  itemCounter += 1;
  return `${prefix}-${itemCounter}`;
}

/** Escolhe a parte do documento enviada junto dos pedidos do projeto. */
export function setChatAttachment(
  projectId: string,
  attach: AssistantAttachmentScope | null,
): void {
  updateChatSession(projectId, (current) => ({ ...current, attach }));
}

/** Liga ou desliga o envio do último erro do PDF junto dos pedidos. */
export function setChatAttachCompileError(projectId: string, attachCompileError: boolean): void {
  updateChatSession(projectId, (current) =>
    current.attachCompileError === attachCompileError ? current : { ...current, attachCompileError },
  );
}

/**
 * Prepara o chat para ajudar com um erro: escolhe o que vai junto (por
 * exemplo, o capítulo do erro e o próprio erro do PDF) e deixa uma mensagem
 * pronta na caixa de texto, para o usuário completar e enviar.
 */
export function prepareChatDraft(
  projectId: string,
  draft: string,
  options: { attach?: AssistantAttachmentScope | null; attachCompileError?: boolean } = {},
): void {
  updateChatSession(projectId, (current) => ({
    ...current,
    pendingDraft: draft,
    attach: options.attach !== undefined ? options.attach : current.attach,
    attachCompileError: options.attachCompileError ?? current.attachCompileError,
  }));
}

/** Retira a mensagem pronta (o painel a coloca na caixa de texto). */
export function takePendingDraft(projectId: string): string | null {
  const draft = getChatSession(projectId).pendingDraft;
  if (draft === null) return null;
  updateChatSession(projectId, (current) => ({ ...current, pendingDraft: null }));
  return draft;
}
