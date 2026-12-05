/**
 * Painel "Assistente" da barra lateral.
 *
 * Um chat com ferramentas: a conversa fica na sessão do navegador, o texto do
 * assistente aparece em parágrafos/listas simples e cada ferramenta de servidor
 * vira um cartão compacto. As ferramentas de cliente agem no capítulo aberto;
 * quando propõem texto, o cartão mostra as diferenças e espera Aplicar ou
 * Descartar.
 */
import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from 'react';
import type { Acronym, BibEntry } from '@editmytex/shared';
import type { Editor } from '@tiptap/core';
import {
  AlertCircle,
  BookOpen,
  Check,
  FileText,
  FileWarning,
  Highlighter,
  Info,
  ListChecks,
  ListTree,
  PenLine,
  Plus,
  Quote,
  Search,
  Send,
  Sparkles,
  Square,
  Tags,
  X,
} from 'lucide-react';

import { useCommandContext } from '../../commands/registry';
import type { ReviewData } from '../../review/checks';
import { Button, Spinner } from '../../ui';
import type { AssistantDiffPart } from '../diff';
import type { ChatProposal } from './clientTools';
import { AssistantText } from './format';
import { AttachmentPicker } from './AttachmentPicker';
import {
  EMPTY_CHAT_SESSION,
  takePendingDraft,
  useAssistantChatStore,
  type ChatItem,
} from './store';
import { TOOL_LABEL } from './tools';
import type { UseAssistantChatOptions } from './useAssistantChat';
import { useAssistantChat } from './useAssistantChat';
import '../../styles/assistant.css';
import './chat.css';
import { t } from '@editmytex/shared';

export interface AssistantChatPanelProps {
  projectId: string;
  bibliography: BibEntry[];
  acronyms: Acronym[];
  /** Fora do `CommandContextProvider` (testes), informe o editor e o capítulo. */
  editor?: Editor | null;
  chapterId?: string | null;
  loadReview?: (projectId: string) => Promise<ReviewData>;
  streamImpl?: UseAssistantChatOptions['streamImpl'];
}

/** Sugestões iniciais: atalhos para o que o Assistente faz de melhor. */
export const INITIAL_SUGGESTIONS = [
  t('Encontrar uma referência para o trecho selecionado'),
  t('Adicionar referência pelo DOI…'),
  t('Cadastrar as siglas deste capítulo'),
  t('Verificar o documento'),
] as const;

const TOOL_ICON = {
  buscar_referencias: Search,
  listar_referencias: BookOpen,
  adicionar_referencia: Plus,
  listar_siglas: Tags,
  adicionar_sigla: Plus,
  listar_capitulos: ListTree,
  ler_capitulo: FileText,
  ver_erro_compilacao: FileWarning,
  inserir_citacao: Quote,
  marcar_sigla: Highlighter,
  propor_texto: PenLine,
  verificar_documento: ListChecks,
} as const;

function ProposalDiff({ parts }: { parts: AssistantDiffPart[] }) {
  return (
    <div className="assistant-diff assistant-chat__diff" aria-label={t('Diferenças da proposta')}>
      {parts.map((part, index) => {
        if (part.kind === 'marker') {
          return (
            <span
              key={`marker-${part.id}-${index}`}
              className={[
                'assistant-chip',
                'assistant-chip--protected',
                part.change === 'added' ? 'assistant-chip--added' : '',
                part.change === 'removed' ? 'assistant-chip--removed' : '',
              ]
                .filter(Boolean)
                .join(' ')}
              title={part.description}
            >
              {part.description}
            </span>
          );
        }
        if (part.change === 'added') {
          return (
            <ins key={`added-${index}`} className="assistant-diff__added">
              {part.text}
            </ins>
          );
        }
        if (part.change === 'removed') {
          return (
            <del key={`removed-${index}`} className="assistant-diff__removed">
              {part.text}
            </del>
          );
        }
        return <span key={`equal-${index}`}>{part.text}</span>;
      })}
    </div>
  );
}

function ProposalCard({
  item,
  running,
  onDecide,
}: {
  item: Extract<ChatItem, { kind: 'proposal' }>;
  running: boolean;
  onDecide: (decision: 'apply' | 'discard') => void;
}) {
  const { proposal, decision, error } = item;
  let status: string | null = null;
  if (decision === 'applied') status = t('Texto aplicado no capítulo.');
  if (decision === 'refused') status = t('Proposta descartada.');
  if (decision === 'failed') status = t('A proposta não foi aplicada.');

  return (
    <div
      className={[
        'assistant-chat__proposal',
        decision === 'applied' ? 'assistant-chat__proposal--applied' : '',
      ]
        .filter(Boolean)
        .join(' ')}
    >
      <div className="assistant-chat__proposal-head">
        <PenLine size={14} aria-hidden="true" />
        <span>
          {proposal.placement === 'inserir_no_cursor'
            ? t('Proposta para o cursor')
            : t('Proposta para a seleção')}
        </span>
      </div>

      <ProposalDiff parts={proposal.diff} />

      {proposal.explanation ? (
        <p className="assistant-explanation">
          <Info size={14} aria-hidden="true" /> {proposal.explanation}
        </p>
      ) : null}

      {decision === 'pending' ? (
        <div className="assistant-actions">
          <Button
            variant="primary"
            size="sm"
            iconLeft={<Check size={14} aria-hidden="true" />}
            disabled={running}
            onClick={() => onDecide('apply')}
          >
            {t('Aplicar')}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            iconLeft={<X size={14} aria-hidden="true" />}
            disabled={running}
            onClick={() => onDecide('discard')}
          >
            {t('Descartar')}
          </Button>
        </div>
      ) : (
        <p className="assistant-chat__proposal-status" role="status">
          {status}
        </p>
      )}

      {error ? (
        <p className="field__error" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}

function ToolCard({ item }: { item: Extract<ChatItem, { kind: 'tool' }> }) {
  const Icon = TOOL_ICON[item.name] ?? Sparkles;
  return (
    <div
      className={['assistant-chat__tool', `assistant-chat__tool--${item.status}`]
        .filter(Boolean)
        .join(' ')}
      role="status"
    >
      <span className="assistant-chat__tool-icon">
        <Icon size={15} aria-hidden="true" />
      </span>
      <span className="assistant-chat__tool-body">
        <span className="assistant-chat__tool-name">{TOOL_LABEL[item.name]}</span>
        <span className="assistant-chat__tool-summary">{item.summary}</span>
      </span>
      <span className="assistant-chat__tool-state" aria-hidden="true">
        {item.status === 'running' ? (
          <Spinner size="sm" label={t('Ferramenta em andamento')} />
        ) : item.status === 'ok' ? (
          <Check size={15} />
        ) : (
          <AlertCircle size={15} />
        )}
      </span>
    </div>
  );
}

export function AssistantChatPanel({
  projectId,
  bibliography,
  acronyms,
  editor,
  chapterId,
  loadReview,
  streamImpl,
}: AssistantChatPanelProps) {
  const commandContext = useCommandContext();
  const activeEditor = editor !== undefined ? editor : commandContext?.editor ?? null;
  const activeChapterId =
    chapterId !== undefined ? chapterId : commandContext?.chapterId ?? null;

  const chat = useAssistantChat({
    projectId,
    editor: activeEditor,
    chapterId: activeChapterId,
    bibliography,
    acronyms,
    loadReview,
    streamImpl,
  });

  const [draft, setDraft] = useState('');
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const pendingDraft = useAssistantChatStore(
    (state) => (state.sessions[projectId] ?? EMPTY_CHAT_SESSION).pendingDraft,
  );

  // Mensagem pronta vinda de fora (ex.: "Pedir ajuda ao Assistente" no erro do
  // PDF): vai para a caixa de texto, para o usuário completar e enviar.
  useEffect(() => {
    if (pendingDraft === null) return;
    const text = takePendingDraft(projectId);
    if (text === null) return;
    setDraft(text);
    window.setTimeout(() => {
      const element = textareaRef.current;
      if (!element) return;
      element.focus();
      element.setSelectionRange(element.value.length, element.value.length);
    }, 0);
  }, [pendingDraft, projectId]);
  const pendingProposal = chat.items.some(
    (item) => item.kind === 'proposal' && item.decision === 'pending',
  );
  const lastItem = chat.items[chat.items.length - 1];
  const showTyping =
    chat.running && !(lastItem?.kind === 'assistant' && lastItem.text.trim() !== '');

  useEffect(() => {
    const element = scrollRef.current;
    if (!element) return;
    element.scrollTop = element.scrollHeight;
  }, [chat.items, chat.running]);

  const submit = useCallback(() => {
    const text = draft.trim();
    if (text === '' || chat.running) return;
    setDraft('');
    void chat.send(text);
    textareaRef.current?.focus();
  }, [chat, draft]);

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key !== 'Enter' || event.shiftKey) return;
    if (event.nativeEvent.isComposing) return;
    event.preventDefault();
    submit();
  };

  const handleSuggestion = (suggestion: string) => {
    if (chat.running) return;
    void chat.send(suggestion);
  };

  return (
    <div className="assistant-chat" role="group" aria-label={t('Chat do Assistente')}>
      <div className="assistant-chat__scroll" ref={scrollRef}>
        {chat.items.length === 0 ? null : (
          <ul className="assistant-chat__list">
            {chat.items.map((item) => (
              <li key={item.id} className="assistant-chat__item">
                {item.kind === 'user' ? (
                  <div className="assistant-chat__message assistant-chat__message--user">
                    <span className="assistant-chat__author">{t('Você')}</span>
                    <p>{item.text}</p>
                  </div>
                ) : null}

                {item.kind === 'assistant' ? (
                  <div className="assistant-chat__message assistant-chat__message--assistant">
                    <span className="assistant-chat__author">
                      <Sparkles size={13} aria-hidden="true" /> {t('Assistente')}
                    </span>
                    <div className="assistant-chat__text">
                      <AssistantText text={item.text} />
                    </div>
                  </div>
                ) : null}

                {item.kind === 'tool' ? <ToolCard item={item} /> : null}

                {item.kind === 'proposal' ? (
                  <ProposalCard
                    item={item}
                    running={chat.running}
                    onDecide={(decision) => void chat.decideProposal(item.id, decision)}
                  />
                ) : null}

                {item.kind === 'error' ? (
                  <div className="assistant-chat__error" role="alert">
                    <span className="assistant-chat__error-text">
                      <AlertCircle size={15} aria-hidden="true" /> {item.message}
                    </span>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => void chat.retry()}
                      disabled={chat.running}
                    >
                      {t('Tentar de novo')}
                    </Button>
                  </div>
                ) : null}

                {item.kind === 'notice' ? (
                  <p className="assistant-chat__notice" role="status">
                    {item.text}
                  </p>
                ) : null}
              </li>
            ))}
            {showTyping ? (
              <li className="assistant-chat__item">
                <p className="assistant-chat__typing" role="status">
                  <span className="assistant-chat__typing-dot" aria-hidden="true" />
                  {t('Pensando…')}
                </p>
              </li>
            ) : null}
          </ul>
        )}
      </div>

      {chat.items.length === 0 ? (
        <div className="assistant-chat__suggestions" role="group" aria-label={t('Sugestões')}>
          {INITIAL_SUGGESTIONS.map((suggestion) => (
            <button
              key={suggestion}
              type="button"
              className="assistant-chip assistant-chip--action"
              onClick={() => handleSuggestion(suggestion)}
            >
              {suggestion}
            </button>
          ))}
        </div>
      ) : null}

      <form
        className="assistant-chat__composer"
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
      >
        <textarea
          ref={textareaRef}
          rows={2}
          className="assistant-chat__input"
          aria-label={t('Mensagem para o Assistente')}
          placeholder={
            pendingProposal
              ? t('Decida a proposta acima para continuar…')
              : t('Pergunte ou peça uma ação no capítulo…')
          }
          value={draft}
          disabled={pendingProposal}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={handleKeyDown}
        />
        <AttachmentPicker projectId={projectId} />
        <div className="assistant-chat__composer-actions">
          <span className="assistant-chat__shortcut">
            {pendingProposal
              ? t('Aplique ou descarte a proposta')
              : t('Enter envia · Shift+Enter quebra linha')}
          </span>
          {chat.running ? (
            <Button
              variant="outline"
              size="sm"
              iconLeft={<Square size={13} aria-hidden="true" />}
              onClick={chat.stop}
            >
              {t('Parar')}
            </Button>
          ) : (
            <Button
              variant="primary"
              size="sm"
              type="submit"
              disabled={draft.trim() === '' || pendingProposal}
              iconRight={<Send size={14} aria-hidden="true" />}
            >
              {t('Enviar')}
            </Button>
          )}
        </div>
      </form>
    </div>
  );
}
