/**
 * Estado da geração do Assistente: enviar, parar, tentar novamente e refinar.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { AssistantRequest, AssistantSuggestion } from '@editmytex/shared';
import { streamAssistant } from './stream';
import { t } from '@editmytex/shared';

export type AssistantPhase = 'idle' | 'running' | 'stopped' | 'done' | 'error';

/** Texto principal de uma sugestão, conforme o modo. */
export function suggestionValue(suggestion: AssistantSuggestion | null): string | null {
  if (!suggestion) return null;
  if (suggestion.kind === 'text') return suggestion.text;
  if (suggestion.kind === 'caption') return suggestion.caption;
  return suggestion.latex;
}

export interface UseAssistantResult {
  phase: AssistantPhase;
  /** Texto recebido em streaming (parcial até o `done`). */
  streamedText: string;
  suggestion: AssistantSuggestion | null;
  error: string;
  send: (request: AssistantRequest) => Promise<void>;
  stop: () => void;
  retry: () => Promise<void>;
  /** Refina a última sugestão mantendo a conversa. */
  refine: (instruction: string) => Promise<void>;
  reset: () => void;
}

export function useAssistant(projectId: string): UseAssistantResult {
  const [phase, setPhase] = useState<AssistantPhase>('idle');
  const [streamedText, setStreamedText] = useState('');
  const [suggestion, setSuggestion] = useState<AssistantSuggestion | null>(null);
  const [error, setError] = useState('');

  const controllerRef = useRef<AbortController | null>(null);
  const lastRequestRef = useRef<AssistantRequest | null>(null);
  const suggestionRef = useRef<AssistantSuggestion | null>(null);
  const phaseRef = useRef<AssistantPhase>('idle');
  const mountedRef = useRef(true);

  const setPhaseSafe = useCallback((next: AssistantPhase) => {
    phaseRef.current = next;
    if (mountedRef.current) setPhase(next);
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      controllerRef.current?.abort();
    };
  }, []);

  const send = useCallback(
    async (request: AssistantRequest): Promise<void> => {
      lastRequestRef.current = request;
      controllerRef.current?.abort();
      const controller = new AbortController();
      controllerRef.current = controller;

      setStreamedText('');
      setSuggestion(null);
      suggestionRef.current = null;
      setError('');
      setPhaseSafe('running');

      const outcome = await streamAssistant(projectId, request, {
        signal: controller.signal,
        onDelta: (delta) => {
          if (controller.signal.aborted) return;
          if (mountedRef.current) setStreamedText((current) => current + delta);
        },
      });

      if (!mountedRef.current) return;
      // Uma solicitação mais nova pode ter assumido enquanto esta terminava.
      if (controllerRef.current !== controller) return;

      if (outcome.status === 'aborted') {
        setPhaseSafe('stopped');
        return;
      }
      if (outcome.status === 'error') {
        setError(outcome.message);
        setPhaseSafe('error');
        return;
      }
      suggestionRef.current = outcome.suggestion;
      setSuggestion(outcome.suggestion);
      setPhaseSafe('done');
    },
    [projectId, setPhaseSafe],
  );

  const stop = useCallback(() => {
    if (phaseRef.current !== 'running') return;
    controllerRef.current?.abort();
    setPhaseSafe('stopped');
  }, [setPhaseSafe]);

  const retry = useCallback(async (): Promise<void> => {
    const request = lastRequestRef.current;
    if (!request) return;
    await send(request);
  }, [send]);

  const refine = useCallback(
    async (instruction: string): Promise<void> => {
      const last = lastRequestRef.current;
      if (!last) return;
      const value = suggestionValue(suggestionRef.current);
      let text = last.text;
      if (value !== null) {
        text = last.mode === 'continue' ? `${last.text}${value}` : value;
      }
      await send({
        ...last,
        text,
        instruction: t('Refine a sugestão anterior: {0}', { 0: instruction.trim() }),
      });
    },
    [send],
  );

  const reset = useCallback(() => {
    controllerRef.current?.abort();
    setStreamedText('');
    setSuggestion(null);
    suggestionRef.current = null;
    setError('');
    setPhaseSafe('idle');
  }, [setPhaseSafe]);

  return { phase, streamedText, suggestion, error, send, stop, retry, refine, reset };
}
