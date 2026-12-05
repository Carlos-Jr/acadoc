/**
 * Pontos automáticos do histórico do projeto.
 *
 * Escuta os eventos do editor e cria pontos nos momentos previstos pelo
 * contrato: 2 minutos sem digitar (havendo salvamento), troca de capítulo,
 * saída da página e antes de gerar o PDF. Os pedidos nunca se sobrepõem: o que
 * chega enquanto um ponto está sendo salvo entra na fila (apenas o mais
 * recente é mantido).
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { CommitTrigger, ProjectCommit } from '@editmytex/shared';
import { commitsApi } from './api';
import { HISTORY_EVENTS } from './events';

/** Tempo sem digitação que fecha um ponto. */
export const IDLE_DELAY_MS = 2 * 60_000;

/** Espera pelo salvamento pendente do capítulo que acabou de ser fechado. */
const SWITCH_GRACE_MS = 1_200;

interface UseAutoCommitsOptions {
  projectId: string;
  activeChapterId: string | null;
  /** Desligado para revisores, que não escrevem no projeto. */
  enabled: boolean;
  onCommit: (commit: ProjectCommit) => void;
}

export interface AutoCommits {
  /** Cria um ponto manual, com nome opcional. */
  saveNow: (label?: string) => void;
  saving: boolean;
  failed: boolean;
}

interface CommitRequest {
  trigger: CommitTrigger;
  label?: string;
  keepalive?: boolean;
}

function mergeRequests(current: CommitRequest | null, next: CommitRequest): CommitRequest {
  if (!current) return next;
  if (current.trigger === 'manual') return current;
  if (next.trigger === 'manual') return next;
  return next;
}

export function useAutoCommits({
  projectId,
  activeChapterId,
  enabled,
  onCommit,
}: UseAutoCommitsOptions): AutoCommits {
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);

  const mounted = useRef(true);
  const dirty = useRef(false);
  const inFlight = useRef(false);
  const queued = useRef<CommitRequest | null>(null);
  const idleTimer = useRef<number | null>(null);
  const switchTimer = useRef<number | null>(null);
  const previousChapter = useRef<string | null>(activeChapterId);

  const onCommitRef = useRef(onCommit);
  useEffect(() => {
    onCommitRef.current = onCommit;
  }, [onCommit]);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const performRef = useRef<(request: CommitRequest) => Promise<void>>(async () => undefined);

  const perform = useCallback(
    async (request: CommitRequest): Promise<void> => {
      if (inFlight.current) {
        queued.current = mergeRequests(queued.current, request);
        return;
      }

      inFlight.current = true;
      setSaving(true);
      try {
        const result = await commitsApi.create(
          projectId,
          {
            trigger: request.trigger,
            ...(request.label ? { label: request.label } : {}),
          },
          { keepalive: request.keepalive },
        );
        if (mounted.current) setFailed(false);
        if (result.commit) {
          dirty.current = false;
          onCommitRef.current(result.commit);
        }
      } catch {
        if (mounted.current) setFailed(true);
      } finally {
        inFlight.current = false;
        if (mounted.current) setSaving(false);

        const pending = queued.current;
        queued.current = null;
        if (pending) {
          // Sem mudanças desde o último ponto, não faz sentido repetir o pedido.
          const skip =
            !dirty.current &&
            (pending.trigger === 'idle' ||
              pending.trigger === 'switch' ||
              pending.trigger === 'leave');
          if (!skip) void performRef.current(pending);
        }
      }
    },
    [projectId],
  );

  useEffect(() => {
    performRef.current = perform;
  }, [perform]);

  const request = useCallback(
    (next: CommitRequest) => {
      if (!enabled) return;
      if ((next.trigger === 'idle' || next.trigger === 'switch') && !dirty.current) return;
      if (next.trigger === 'leave' && !dirty.current) return;
      void performRef.current(next);
    },
    [enabled],
  );

  const resetIdle = useCallback(() => {
    if (idleTimer.current !== null) window.clearTimeout(idleTimer.current);
    idleTimer.current = window.setTimeout(() => {
      idleTimer.current = null;
      request({ trigger: 'idle' });
      resetIdle();
    }, IDLE_DELAY_MS);
  }, [request]);

  useEffect(() => {
    if (!enabled) return;

    const handleTyping = () => resetIdle();

    const handleSaved = () => {
      dirty.current = true;
      // O salvamento do capítulo anterior chegou durante a troca: fecha o ponto agora.
      if (switchTimer.current !== null) {
        window.clearTimeout(switchTimer.current);
        switchTimer.current = null;
        request({ trigger: 'switch' });
      }
    };

    const handleCompile = () => request({ trigger: 'compile' });

    const handleVisibility = () => {
      if (document.visibilityState === 'hidden') {
        request({ trigger: 'leave', keepalive: true });
      }
    };

    const handlePageHide = () => request({ trigger: 'leave', keepalive: true });

    resetIdle();
    window.addEventListener(HISTORY_EVENTS.userTyping, handleTyping);
    window.addEventListener(HISTORY_EVENTS.chapterSaved, handleSaved);
    window.addEventListener(HISTORY_EVENTS.beforeCompile, handleCompile);
    window.addEventListener('pagehide', handlePageHide);
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      window.removeEventListener(HISTORY_EVENTS.userTyping, handleTyping);
      window.removeEventListener(HISTORY_EVENTS.chapterSaved, handleSaved);
      window.removeEventListener(HISTORY_EVENTS.beforeCompile, handleCompile);
      window.removeEventListener('pagehide', handlePageHide);
      document.removeEventListener('visibilitychange', handleVisibility);
      if (idleTimer.current !== null) {
        window.clearTimeout(idleTimer.current);
        idleTimer.current = null;
      }
      if (switchTimer.current !== null) {
        window.clearTimeout(switchTimer.current);
        switchTimer.current = null;
      }
    };
  }, [enabled, request, resetIdle]);

  // Projeto novo: nada do anterior vale como "salvo desde o último ponto".
  useEffect(() => {
    dirty.current = false;
    previousChapter.current = activeChapterId;
    // A troca de projeto não é uma troca de capítulo.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectId]);

  useEffect(() => {
    const previous = previousChapter.current;
    previousChapter.current = activeChapterId;
    if (previous === activeChapterId || previous === null) return;
    if (!enabled) return;

    if (dirty.current) {
      request({ trigger: 'switch' });
      return;
    }

    // O salvamento do capítulo anterior pode ser concluído depois da troca.
    if (switchTimer.current !== null) window.clearTimeout(switchTimer.current);
    switchTimer.current = window.setTimeout(() => {
      switchTimer.current = null;
      request({ trigger: 'switch' });
    }, SWITCH_GRACE_MS);
  }, [activeChapterId, enabled, request]);

  const saveNow = useCallback(
    (label?: string) => {
      const trimmed = label?.trim();
      setFailed(false);
      request({ trigger: 'manual', ...(trimmed ? { label: trimmed } : {}) });
    },
    [request],
  );

  return { saveNow, saving, failed };
}
