/**
 * Estado e ações do painel de chat do Assistente.
 *
 * A conversa vive em uma store por projeto (memória da sessão). Cada pedido
 * monta o contexto a partir do editor ativo, acompanha o stream, executa as
 * ferramentas de cliente e reenvia a conversa quando o servidor pede.
 */
import { useCallback, useEffect, useRef } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type {
  Acronym,
  AssistantChatContext,
  AssistantChatEvent,
  AssistantChatMessage,
  AssistantToolCall,
  BibEntry,
} from '@editmytex/shared';
import type { Editor } from '@tiptap/core';

import { bibApi } from '../../api/client';
import { acronymsApi } from '../../api/acronyms';
import type { ReviewData } from '../../review/checks';
import { applyChatProposal, runClientTool, type ChatProposal } from './clientTools';
import { captureChatContext } from './context';
import { invalidateAfterAssistantTool } from './invalidate';
import { runChatLoop } from './loop';
import { streamAssistantChat } from './stream';
import {
  EMPTY_CHAT_SESSION,
  getChatSession,
  nextChatItemId,
  updateChatSession,
  useAssistantChatStore,
  type ChatItem,
  type ChatSession,
} from './store';
import { TOOL_RUNNING_LABEL } from './tools';
import { t } from '@editmytex/shared';

export interface UseAssistantChatOptions {
  projectId: string;
  editor: Editor | null;
  chapterId: string | null;
  bibliography: BibEntry[];
  acronyms: Acronym[];
  /** Injetáveis nos testes. */
  loadReview?: (projectId: string) => Promise<ReviewData>;
  streamImpl?: typeof streamAssistantChat;
}

export interface UseAssistantChatResult {
  items: ChatItem[];
  running: boolean;
  send: (text: string) => Promise<void>;
  stop: () => void;
  retry: () => Promise<void>;
  decideProposal: (itemId: string, decision: 'apply' | 'discard') => Promise<void>;
}

function withAttachment(
  context: AssistantChatContext,
  session: Pick<ChatSession, 'attach' | 'attachCompileError'>,
): AssistantChatContext {
  return {
    ...context,
    ...(session.attach ? { attach: session.attach } : {}),
    ...(session.attachCompileError ? { attachCompileError: true } : {}),
  };
}

export function useAssistantChat(options: UseAssistantChatOptions): UseAssistantChatResult {
  const { projectId } = options;
  const session = useAssistantChatStore(
    (state) => state.sessions[projectId] ?? EMPTY_CHAT_SESSION,
  );
  const queryClient = useQueryClient();

  const optionsRef = useRef(options);
  optionsRef.current = options;

  const controllerRef = useRef<AbortController | null>(null);
  const runningRef = useRef(false);
  const runIdRef = useRef(0);
  const assistantItemRef = useRef<string | null>(null);

  useEffect(
    () => () => {
      // Fechar o painel cancela a requisição em andamento; a conversa fica.
      controllerRef.current?.abort();
    },
    [],
  );

  const start = useCallback(
    async (messages: AssistantChatMessage[], userText?: string): Promise<void> => {
      if (runningRef.current) return;
      runningRef.current = true;
      runIdRef.current += 1;
      const runId = runIdRef.current;
      assistantItemRef.current = null;

      const controller = new AbortController();
      controllerRef.current = controller;

      updateChatSession(projectId, (current) => ({
        ...current,
        running: true,
        conversation: messages,
        items: userText
          ? [...current.items, { id: nextChatItemId('user'), kind: 'user', text: userText }]
          : current.items,
      }));

      const stillCurrent = (): boolean => runIdRef.current === runId;

      const handleEvent = (event: AssistantChatEvent): void => {
        if (!stillCurrent()) return;

        if ('delta' in event) {
          const text = event.delta;
          updateChatSession(projectId, (current) => {
            const id = assistantItemRef.current;
            if (id) {
              return {
                ...current,
                items: current.items.map((item) =>
                  item.id === id && item.kind === 'assistant'
                    ? { ...item, text: item.text + text }
                    : item,
                ),
              };
            }
            const newId = nextChatItemId('assistant');
            assistantItemRef.current = newId;
            return {
              ...current,
              items: [...current.items, { id: newId, kind: 'assistant', text, streaming: true }],
            };
          });
          return;
        }

        if ('toolStart' in event) {
          const call = event.toolStart;
          updateChatSession(projectId, (current) => ({
            ...current,
            items: [
              ...current.items,
              {
                id: nextChatItemId('tool'),
                kind: 'tool',
                toolCallId: call.id,
                name: call.name,
                status: 'running',
                summary: TOOL_RUNNING_LABEL[call.name],
              },
            ],
          }));
          return;
        }

        if ('toolResult' in event) {
          const result = event.toolResult;
          updateChatSession(projectId, (current) => ({
            ...current,
            items: current.items.map((item) =>
              item.kind === 'tool' && item.toolCallId === result.id
                ? { ...item, status: result.ok ? 'ok' : 'error', summary: result.summary }
                : item,
            ),
          }));
          invalidateAfterAssistantTool(queryClient, projectId, result.name, result.ok);
        }
      };

      const getTurn = () => {
        const snapshot = optionsRef.current;
        const captured = captureChatContext(snapshot.editor, snapshot.chapterId);
        assistantItemRef.current = null;

        const environment = {
          projectId,
          editor: snapshot.editor,
          chapterId: snapshot.chapterId,
          requestChapterId: captured.context.chapterId,
          bibliographyKeys: new Set(snapshot.bibliography.map((entry) => entry.key)),
          acronymKeys: new Set(snapshot.acronyms.map((acronym) => acronym.key)),
          // A lista em memória pode estar atrasada logo depois de adicionar
          // uma referência ou uma sigla: consulta as chaves atuais.
          resolveBibliographyKeys: async () =>
            new Set((await bibApi.list(projectId)).entries.map((entry) => entry.key)),
          resolveAcronymKeys: async () =>
            new Set((await acronymsApi.list(projectId)).acronyms.map((acronym) => acronym.key)),
          loadReview: snapshot.loadReview,
        };

        return {
          // O servidor junta ao pedido a parte do documento escolhida pelo
          // usuário e, se pedido, o último erro de geração do PDF.
          context: withAttachment(captured.context, getChatSession(projectId)),
          executeClientTools: async (calls: AssistantToolCall[]) => {
            const toolMessages: AssistantChatMessage[] = [];
            const proposals: ChatProposal[] = [];

            for (const call of calls) {
              const outcome = await runClientTool(call, environment, captured.serialized);
              if (outcome.kind === 'message') toolMessages.push(outcome.message);
              else proposals.push(outcome.proposal);
            }

            if (proposals.length > 0 && stillCurrent()) {
              updateChatSession(projectId, (current) => ({
                ...current,
                items: [
                  ...current.items,
                  ...proposals.map(
                    (proposal): ChatItem => ({
                      id: nextChatItemId('proposal'),
                      kind: 'proposal',
                      proposal,
                      decision: 'pending',
                    }),
                  ),
                ],
              }));
            }

            return { messages: toolMessages, proposals };
          },
        };
      };

      const result = await runChatLoop({
        projectId,
        messages,
        getTurn,
        signal: controller.signal,
        onEvent: handleEvent,
        streamImpl: optionsRef.current.streamImpl,
      });

      if (controllerRef.current === controller) controllerRef.current = null;
      if (!stillCurrent()) return;
      runningRef.current = false;

      const lastAssistant = [...result.messages]
        .reverse()
        .find((message): message is Extract<AssistantChatMessage, { role: 'assistant' }> =>
          message.role === 'assistant',
        );

      if (result.status === 'done' || result.status === 'pending') {
        const content = lastAssistant?.content ?? '';
        const itemId = assistantItemRef.current;
        assistantItemRef.current = null;
        updateChatSession(projectId, (current) => {
          const items = itemId
            ? current.items.map((item) =>
                item.id === itemId && item.kind === 'assistant'
                  ? { ...item, text: content || item.text, streaming: false }
                  : item,
              )
            : content
              ? [
                  ...current.items,
                  { id: nextChatItemId('assistant'), kind: 'assistant' as const, text: content },
                ]
              : current.items;
          return {
            ...current,
            running: false,
            conversation: result.messages,
            items: result.status === 'pending' ? items : items.map((item) => (
              item.kind === 'assistant' ? { ...item, streaming: false } : item
            )),
          };
        });
        return;
      }

      if (result.status === 'error') {
        finalizeStopped(projectId, assistantItemRef);
        updateChatSession(projectId, (current) => ({
          ...current,
          running: false,
          conversation: result.messages,
          items: [
            ...current.items,
            { id: nextChatItemId('error'), kind: 'error', message: result.message },
          ],
        }));
        return;
      }

      finalizeStopped(projectId, assistantItemRef);
      updateChatSession(projectId, (current) => ({
        ...current,
        running: false,
        conversation: result.messages,
        items: [
          ...current.items,
          { id: nextChatItemId('notice'), kind: 'notice', text: t('Geração interrompida.') },
        ],
      }));
    },
    [projectId, queryClient],
  );

  const send = useCallback(
    async (raw: string): Promise<void> => {
      const text = raw.trim();
      if (text === '' || runningRef.current) return;
      const current = getChatSession(projectId);
      await start([...current.conversation, { role: 'user', content: text }], text);
    },
    [projectId, start],
  );

  const stop = useCallback(() => {
    controllerRef.current?.abort();
  }, []);

  const retry = useCallback(async (): Promise<void> => {
    if (runningRef.current) return;
    const current = getChatSession(projectId);
    if (current.conversation.length === 0) return;
    updateChatSession(projectId, (sessionState) => ({
      ...sessionState,
      items: sessionState.items.filter((item) => item.kind !== 'error'),
    }));
    await start(current.conversation);
  }, [projectId, start]);

  const decideProposal = useCallback(
    async (itemId: string, decision: 'apply' | 'discard'): Promise<void> => {
      if (runningRef.current) return;
      const current = getChatSession(projectId);
      const item = current.items.find((entry) => entry.id === itemId);
      if (!item || item.kind !== 'proposal' || item.decision !== 'pending') return;

      let applied = false;
      let reason = '';
      if (decision === 'apply') {
        const outcome = applyChatProposal(
          optionsRef.current.editor,
          item.proposal,
          optionsRef.current.chapterId,
        );
        applied = outcome.ok;
        if (!outcome.ok) reason = outcome.reason;
      } else {
        reason = t('proposta descartada pelo usuário');
      }

      const toolMessage: AssistantChatMessage = {
        role: 'tool',
        toolCallId: item.proposal.toolCallId,
        name: 'propor_texto',
        content: JSON.stringify({
          ok: applied,
          aplicado: applied,
          ...(applied ? {} : { motivo: reason }),
        }),
        summary: applied ? t('Texto aplicado no capítulo.') : t('Proposta não aplicada: {reason}', { reason }),
        ok: applied,
      };

      updateChatSession(projectId, (sessionState) => ({
        ...sessionState,
        conversation: [...sessionState.conversation, toolMessage],
        items: sessionState.items.map((entry) => {
          if (entry.id !== itemId || entry.kind !== 'proposal') return entry;
          if (applied) return { ...entry, decision: 'applied' };
          if (decision === 'discard') return { ...entry, decision: 'refused' };
          return { ...entry, decision: 'failed', error: reason };
        }),
      }));

      const pendingLeft = getChatSession(projectId).items.some(
        (entry) => entry.kind === 'proposal' && entry.decision === 'pending',
      );
      if (!pendingLeft) {
        await start(getChatSession(projectId).conversation);
      }
    },
    [projectId, start],
  );

  return {
    items: session.items,
    running: session.running,
    send,
    stop,
    retry,
    decideProposal,
  };
}

function finalizeStopped(
  projectId: string,
  assistantItemRef: { current: string | null },
): void {
  const itemId = assistantItemRef.current;
  assistantItemRef.current = null;
  if (!itemId) return;
  updateChatSession(projectId, (current) => ({
    ...current,
    items: current.items.map((item) =>
      item.id === itemId && item.kind === 'assistant' ? { ...item, streaming: false } : item,
    ),
  }));
}
