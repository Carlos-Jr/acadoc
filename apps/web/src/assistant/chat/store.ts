/**
 * Conversa do chat do Assistente por projeto.
 *
 * Fica em memória durante a sessão: fechar e reabrir o painel ou trocar de
 * capítulo não perde as mensagens. Não há persistência no servidor — o
 * protocolo é sem estado e o navegador é quem guarda a conversa.
 */
import type { AssistantChatMessage, AssistantToolName } from '@acadoc/shared';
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
}

export const EMPTY_CHAT_SESSION: ChatSession = {
  conversation: [],
  items: [],
  running: false,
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
