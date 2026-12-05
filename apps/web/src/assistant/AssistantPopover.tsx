/**
 * Popover flutuante do Assistente de escrita.
 *
 * Abre ancorado à seleção, à figura ou ao cursor e conduz a conversa:
 * instrução (com chips e histórico), streaming, resultado com diferenças por
 * palavra e aceitação. Aceitar aplica a alteração em uma única transação do
 * editor; se o trecho mudou nesse meio-tempo, avisa e não altera nada.
 */
import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from 'react';
import { createPortal } from 'react-dom';
import type { Editor } from '@tiptap/core';
import type { DocumentLanguage } from '@editmytex/shared';
import { Check, CornerDownLeft, Info, RotateCcw, Sparkles, Square, X } from 'lucide-react';
import { imagePreviewUrl } from '../api/client';
import { Button, IconButton } from '../ui';
import { quickActions } from './actions';
import {
  applyAssistantText,
  applyCaptionSuggestion,
  applyContinuationSuggestion,
} from './apply';
import { diffAssistantText } from './diff';
import { loadInstructionHistory, rememberInstruction } from './history';
import {
  buildCaptionRequest,
  buildContinueRequest,
  buildEditRequest,
} from './request';
import type { SerializedSelection } from './serialize';
import { useAssistant } from './useAssistant';
import type { AssistantAnchor } from './positioning';
import { useAssistantPosition } from './positioning';
import '../styles/assistant.css';
import { t } from '@editmytex/shared';

export type AssistantPopoverMode = 'edit' | 'continue' | 'caption';

export interface AssistantFigure {
  imageId: string;
  filename: string;
  label: string;
}

export interface AssistantPopoverProps {
  editor: Editor;
  projectId: string;
  chapterId: string;
  mode: AssistantPopoverMode;
  anchor: AssistantAnchor | null;
  /** Trecho serializado (modo editar). */
  serialized?: SerializedSelection;
  /** Posição do cursor (continuar) ou da figura (legenda). */
  position?: number;
  /** Legenda atual da figura (modo legenda). */
  caption?: string;
  figure?: AssistantFigure;
  language?: DocumentLanguage;
  onClose: () => void;
  onApplied?: () => void;
}

const DEFAULT_INSTRUCTIONS: Record<AssistantPopoverMode, string> = {
  edit: t('Melhorar o texto, mantendo o sentido original.'),
  continue: t('Continuar o texto a partir daqui.'),
  caption: t('Sugerir uma legenda objetiva para a figura.'),
};

export function AssistantPopover({
  editor,
  projectId,
  chapterId,
  mode,
  anchor,
  serialized,
  position,
  caption,
  figure,
  language = 'pt-BR',
  onClose,
  onApplied,
}: AssistantPopoverProps) {
  const assistant = useAssistant(projectId);
  const instructionId = useId();
  const panelRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const style = useAssistantPosition(anchor, panelRef, true, editor.view.dom);

  const [instruction, setInstruction] = useState('');
  const [history, setHistory] = useState<string[]>(() => loadInstructionHistory());
  const [applyError, setApplyError] = useState('');
  const [refinement, setRefinement] = useState('');
  const [showRefinement, setShowRefinement] = useState(false);
  const autoStarted = useRef(false);

  useEffect(() => {
    textareaRef.current?.focus();
  }, []);

  useEffect(() => {
    const onKeyDown = (event: globalThis.KeyboardEvent): void => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const record = useCallback((value: string) => {
    if (!value.trim()) return;
    setHistory(rememberInstruction(value));
  }, []);

  const submit = useCallback(
    (rawInstruction: string) => {
      const effective = rawInstruction.trim() || DEFAULT_INSTRUCTIONS[mode];
      if (rawInstruction.trim()) record(rawInstruction);
      setApplyError('');

      if (mode === 'edit') {
        if (!serialized) return;
        void assistant.send(buildEditRequest(editor, serialized, effective, chapterId));
        return;
      }
      if (mode === 'continue') {
        const at = position ?? editor.state.selection.from;
        void assistant.send(buildContinueRequest(editor, at, effective, chapterId));
        return;
      }
      if (!figure) return;
      void assistant.send(
        buildCaptionRequest({
          caption: caption ?? '',
          figure,
          instruction: effective,
          chapterId,
        }),
      );
    },
    [assistant, caption, chapterId, editor, figure, mode, position, record, serialized],
  );

  // Legenda: a sugestão é gerada assim que o popover abre. A instrução é
  // opcional e serve para refinar depois; exigir texto antes do primeiro
  // resultado atrapalharia o fluxo de quem só quer uma legenda pronta.
  useEffect(() => {
    if (mode !== 'caption' || !figure || autoStarted.current) return;
    autoStarted.current = true;
    submit(DEFAULT_INSTRUCTIONS.caption);
  }, [figure, mode, submit]);

  const accept = useCallback(() => {
    const current = assistant.suggestion;
    if (!current) return;
    setApplyError('');

    if (mode === 'edit') {
      if (!serialized || current.kind !== 'text') return;
      const outcome = applyAssistantText(editor, serialized, current.text);
      if (!outcome.ok) {
        setApplyError(
          outcome.reason === 'changed'
            ? t('O trecho mudou desde que o Assistente foi aberto. Selecione o texto novamente.')
            : t('Não foi possível aplicar a sugestão. Tente novamente.'),
        );
        return;
      }
    } else if (mode === 'caption') {
      if (current.kind !== 'caption') return;
      const applied =
        figure !== undefined &&
        position !== undefined &&
        applyCaptionSuggestion(editor, {
          pos: position,
          imageId: figure.imageId,
          caption: current.caption,
        });
      if (!applied) {
        setApplyError(t('A figura não está mais disponível. Feche o Assistente e tente novamente.'));
        return;
      }
    } else if (current.kind === 'text') {
      const applied = applyContinuationSuggestion(
        editor,
        position ?? editor.state.selection.from,
        current.text,
      );
      if (!applied) {
        setApplyError(t('Não foi possível inserir a continuação neste ponto. Feche o Assistente e tente novamente.'));
        return;
      }
    }

    onApplied?.();
    onClose();
  }, [assistant.suggestion, editor, figure, mode, onApplied, onClose, position, serialized]);

  useEffect(() => {
    if (assistant.phase !== 'done' || !assistant.suggestion) return;
    const onKeyDown = (event: globalThis.KeyboardEvent): void => {
      if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
        event.preventDefault();
        accept();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [accept, assistant.phase, assistant.suggestion]);

  const handleTextareaKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>): void => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      submit(instruction);
    }
  };

  const handleRefineSubmit = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault();
    const value = refinement.trim();
    if (!value) return;
    record(value);
    setRefinement('');
    setShowRefinement(false);
    void assistant.refine(value);
  };

  const suggestion = assistant.suggestion;
  const running = assistant.phase === 'running';
  const idle = assistant.phase === 'idle';

  const content = (
    <div
      ref={panelRef}
      className="assistant-popover"
      style={style}
      role="dialog"
      aria-modal="false"
      aria-label={t('Assistente de escrita')}
    >
      <header className="assistant-popover__header">
        <span className="assistant-popover__title">
          <Sparkles size={15} aria-hidden="true" /> {t('Assistente')}
        </span>
        <IconButton label={t('Fechar')} size="sm" onClick={onClose}>
          <X size={16} aria-hidden="true" />
        </IconButton>
      </header>

      <div className="assistant-popover__body">
        {mode === 'caption' && figure ? (
          <div className="assistant-figure">
            <img
              className="assistant-figure__thumb"
              src={imagePreviewUrl(projectId, figure.imageId)}
              alt={t('Miniatura de {0}', { 0: figure.filename || figure.label || 'figura' })}
            />
            <div className="assistant-figure__text">
              <span className="assistant-figure__label">{figure.label || 'figura'}</span>
              <span className="assistant-figure__caption">{caption || t('Figura sem legenda')}</span>
            </div>
          </div>
        ) : null}

        {idle ? (
          <>
            <form
              className="assistant-form"
              onSubmit={(event) => {
                event.preventDefault();
                submit(instruction);
              }}
            >
              <label className="field__label" htmlFor={instructionId}>
                {t('O que você quer fazer?')}
              </label>
              <textarea
                id={instructionId}
                ref={textareaRef}
                className="field__input field__textarea assistant-form__input"
                aria-label={t('O que você quer fazer?')}
                placeholder={
                  mode === 'continue'
                    ? t('Instrução opcional (o texto continua a partir do cursor)')
                    : mode === 'caption'
                      ? t('Ex.: descreva a arquitetura em uma frase objetiva')
                      : t('Ex.: deixe mais claro e objetivo')
                }
                rows={3}
                value={instruction}
                onChange={(event) => setInstruction(event.target.value)}
                onKeyDown={handleTextareaKeyDown}
              />
              <div className="assistant-form__actions">
                <Button
                  variant="primary"
                  size="sm"
                  type="submit"
                  iconRight={<CornerDownLeft size={14} aria-hidden="true" />}
                >
                  {mode === 'caption' ? t('Sugerir legenda') : mode === 'continue' ? t('Continuar') : t('Enviar')}
                </Button>
              </div>
            </form>

            {mode !== 'continue' ? (
              <div className="assistant-chips" role="group" aria-label={t('Ações rápidas')}>
                {quickActions(language).map((action) => (
                  <button
                    key={action.id}
                    type="button"
                    className="assistant-chip assistant-chip--action"
                    onClick={() => {
                      setInstruction(action.label);
                      submit(action.instruction);
                    }}
                  >
                    {action.label}
                  </button>
                ))}
              </div>
            ) : null}

            {history.length > 0 ? (
              <div className="assistant-history" role="group" aria-label={t('Últimas instruções')}>
                <span className="assistant-history__title">{t('Últimas instruções')}</span>
                {history.map((item) => (
                  <button
                    key={item}
                    type="button"
                    className="assistant-history__item"
                    onClick={() => {
                      setInstruction(item);
                      submit(item);
                    }}
                  >
                    {item}
                  </button>
                ))}
              </div>
            ) : null}
          </>
        ) : null}

        {running || assistant.phase === 'stopped' ? (
          <div className="assistant-stream">
            <p className="assistant-stream__status" role="status">
              {running ? t('Gerando sugestão…') : t('Geração interrompida.')}
            </p>
            <div className="assistant-stream__text" aria-live="polite">
              {assistant.streamedText || '…'}
            </div>
            <div className="assistant-actions">
              {running ? (
                <Button
                  variant="outline"
                  size="sm"
                  iconLeft={<Square size={13} aria-hidden="true" />}
                  onClick={assistant.stop}
                >
                  {t('Parar')}
                </Button>
              ) : (
                <>
                  <Button
                    variant="primary"
                    size="sm"
                    iconLeft={<RotateCcw size={14} aria-hidden="true" />}
                    onClick={() => void assistant.retry()}
                  >
                    {t('Tentar novamente')}
                  </Button>
                  <Button variant="ghost" size="sm" onClick={onClose}>
                    {t('Rejeitar')}
                  </Button>
                </>
              )}
            </div>
          </div>
        ) : null}

        {assistant.phase === 'error' ? (
          <div className="assistant-error">
            <p role="alert">{assistant.error}</p>
            <div className="assistant-actions">
              <Button
                variant="primary"
                size="sm"
                iconLeft={<RotateCcw size={14} aria-hidden="true" />}
                onClick={() => void assistant.retry()}
              >
                {t('Tentar novamente')}
              </Button>
              <Button variant="ghost" size="sm" onClick={onClose}>
                {t('Rejeitar')}
              </Button>
            </div>
          </div>
        ) : null}

        {assistant.phase === 'done' && suggestion ? (
          <div className="assistant-result">
            {mode === 'edit' && serialized && suggestion.kind === 'text' ? (
              <div className="assistant-diff" aria-label={t('Diferenças sugeridas')}>
                {diffAssistantText(serialized, suggestion.text).map((part, index) => {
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
            ) : (
              <p className="assistant-result__text">
                {suggestion.kind === 'text'
                  ? suggestion.text
                  : suggestion.kind === 'caption'
                    ? suggestion.caption
                    : suggestion.latex}
              </p>
            )}

            {suggestion.explanation ? (
              <p className="assistant-explanation">
                <Info size={14} aria-hidden="true" /> {suggestion.explanation}
              </p>
            ) : null}

            {applyError ? (
              <p className="field__error" role="alert">
                {applyError}
              </p>
            ) : null}

            <div className="assistant-actions">
              <Button
                variant="primary"
                size="sm"
                iconLeft={<Check size={14} aria-hidden="true" />}
                onClick={accept}
                title={t('Aceitar (Ctrl+Enter)')}
              >
                {t('Aceitar')}
              </Button>
              <Button variant="ghost" size="sm" onClick={onClose}>
                {t('Rejeitar')}
              </Button>
              <Button
                variant="outline"
                size="sm"
                iconLeft={<RotateCcw size={14} aria-hidden="true" />}
                onClick={() => void assistant.retry()}
              >
                {mode === 'caption' ? t('Outra sugestão') : t('Tentar novamente')}
              </Button>
            </div>

            <div className="assistant-refine">
              <div className="assistant-chips">
                {mode === 'caption' ? (
                  <>
                    <button
                      type="button"
                      className="assistant-chip assistant-chip--action"
                      onClick={() =>
                        void assistant.refine(
                          t('Deixar a legenda mais curta, mantendo o sentido e o que a figura mostra.'),
                        )
                      }
                    >
                      {t('Mais curta')}
                    </button>
                    <button
                      type="button"
                      className="assistant-chip assistant-chip--action"
                      onClick={() =>
                        void assistant.refine(
                          t('Deixar a legenda mais descritiva, detalhando o que a figura mostra.'),
                        )
                      }
                    >
                      {t('Mais descritiva')}
                    </button>
                    <button
                      type="button"
                      className="assistant-chip assistant-chip--action"
                      onClick={() =>
                        void assistant.refine(
                          language === 'en'
                            ? t('Traduzir a legenda para o português do Brasil.')
                            : t('Traduzir a legenda para o inglês acadêmico.'),
                        )
                      }
                    >
                      {language === 'en' ? t('Em português') : t('Em inglês')}
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      className="assistant-chip assistant-chip--action"
                      onClick={() => void assistant.refine(t('Deixar o texto mais curto, sem perder o sentido.'))}
                    >
                      {t('Mais curto')}
                    </button>
                    <button
                      type="button"
                      className="assistant-chip assistant-chip--action"
                      onClick={() => void assistant.refine(t('Deixar o texto mais formal.'))}
                    >
                      {t('Mais formal')}
                    </button>
                  </>
                )}
                <button
                  type="button"
                  className="assistant-chip assistant-chip--action"
                  aria-expanded={showRefinement}
                  onClick={() => setShowRefinement((value) => !value)}
                >
                  {t('Refinar…')}
                </button>
              </div>
              {showRefinement ? (
                <form className="assistant-refine__form" onSubmit={handleRefineSubmit}>
                  <input
                    className="field__input"
                    aria-label={t('Refinar sugestão')}
                    placeholder={t('Ex.: mais objetivo, com linguagem simples')}
                    value={refinement}
                    onChange={(event) => setRefinement(event.target.value)}
                    autoFocus
                  />
                  <Button variant="secondary" size="sm" type="submit">
                    {t('Refinar')}
                  </Button>
                </form>
              ) : null}
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );

  return createPortal(content, document.body);
}
