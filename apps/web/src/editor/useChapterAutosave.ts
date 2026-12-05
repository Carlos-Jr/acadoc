import { useCallback, useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { Chapter, ChapterContent } from '@editmytex/shared';
import { ApiError, chaptersApi, errorMessage } from '../api/client';
import { queryKeys } from '../api/keys';
import { commitsApi } from '../history/api';
import { extractChapterTitle } from './insert';
import { contentSignature, hashString } from './contentSignature';
import { registerPendingWork } from '../app/appVersion';
import { t } from '@editmytex/shared';

/**
 * - `saved`: nada pendente.
 * - `pending`: há texto alterado aguardando a pausa de digitação para ser enviado.
 * - `saving`: o envio ao servidor está em andamento.
 * - `error`: o último envio falhou.
 */
export type SaveState = 'saved' | 'pending' | 'saving' | 'error';

export interface ChapterConflict {
  /** Versão que o usuário tinha no editor e que o servidor recusou. */
  localContent: ChapterContent;
  localTitle: string;
  /** Versão atual do servidor; `null` se não foi possível buscá-la agora. */
  serverChapter: Chapter | null;
}

export interface LockedSave {
  /** Texto local que não foi enviado (a edição está bloqueada por outra pessoa). */
  localContent: ChapterContent;
  localTitle: string;
  /** Mensagem do servidor, ex.: "Maria está editando este capítulo." */
  message: string;
}

interface UseChapterAutosaveOptions {
  projectId: string;
  chapter: Chapter;
  /** Conteúdo como o editor o carregou (já normalizado), base da comparação. */
  initialContent?: ChapterContent;
  /** Chamado quando o servidor recusa o salvamento por conflito (409). */
  onConflict?: (conflict: ChapterConflict) => void;
  /** Chamado quando o servidor recusa o salvamento por bloqueio (423). */
  onLocked?: (locked: LockedSave) => void;
  /**
   * Só envia PATCH quando esta sessão detém o bloqueio do capítulo. Sem ele, o
   * texto pendente fica no editor e é enviado quando a liberação chegar.
   */
  canSave?: boolean;
}

interface UseChapterAutosaveResult {
  state: SaveState;
  schedule: (content: ChapterContent) => void;
  flush: () => Promise<void>;
  retry: () => Promise<void>;
  /** Assume um conteúdo vindo do servidor como nova base, sem salvar. */
  rebase: (content: ChapterContent, updatedAt: string) => void;
}

interface Baseline {
  signature: string;
  updatedAt: string;
}

/** Pausa de digitação que dispara o salvamento. */
export const AUTOSAVE_DEBOUNCE_MS = 3_000;
/** Espera máxima com texto pendente, mesmo sem pausa na digitação. */
export const AUTOSAVE_MAX_WAIT_MS = 30_000;
const CONFLICT_LABEL = t('Versão local não salva (conflito)');

function isConflict(error: unknown): boolean {
  return error instanceof ApiError && error.status === 409;
}

function isLocked(error: unknown): boolean {
  return error instanceof ApiError && error.status === 423;
}

/**
 * Salvamento automático por capítulo: envia após ~3 s sem digitar, ou no
 * máximo a cada ~30 s durante digitação contínua.
 *
 * Só envia PATCH quando o conteúdo difere da última versão conhecida: abrir um
 * capítulo ou a normalização de atributos padrão não marca o texto como sujo.
 * Todo PATCH de conteúdo leva `baseContentHash` (hash do texto de base); se o servidor responder 409, a
 * versão local é guardada (memória e navegador) e o conflito é avisado, nunca
 * sobrescrito em silêncio.
 *
 * Alterações durante um salvamento entram na fila; trocar de capítulo ou sair
 * da página chama `flush`. Ao fechar a aba, o conteúdo pendente é enviado com
 * `keepalive`.
 */
export function useChapterAutosave({
  projectId,
  chapter,
  initialContent,
  onConflict,
  onLocked,
  canSave = true,
}: UseChapterAutosaveOptions): UseChapterAutosaveResult {
  const client = useQueryClient();
  const [state, setState] = useState<SaveState>('saved');
  const stateRef = useRef<SaveState>('saved');
  const pending = useRef<ChapterContent | null>(null);
  const timer = useRef<number | null>(null);
  /** Momento em que surgiu o texto pendente ainda não agendado para envio. */
  const pendingSince = useRef<number | null>(null);
  const inFlight = useRef<Promise<void> | null>(null);
  const canSaveRef = useRef(canSave);
  canSaveRef.current = canSave;
  const baseline = useRef<Baseline>({
    signature: contentSignature(initialContent ?? chapter.content),
    updatedAt: chapter.updatedAt,
  });

  const onConflictRef = useRef(onConflict);
  useEffect(() => {
    onConflictRef.current = onConflict;
  }, [onConflict]);

  const onLockedRef = useRef(onLocked);
  useEffect(() => {
    onLockedRef.current = onLocked;
  }, [onLocked]);

  const updateState = useCallback((next: SaveState) => {
    stateRef.current = next;
    setState(next);
  }, []);

  const handleConflict = useCallback(
    async (localContent: ChapterContent, localTitle: string): Promise<void> => {
      // O ponto registra o estado do servidor; a versão local fica com o
      // chamador (memória + navegador) e pode ser copiada ou reaplicada.
      try {
        await commitsApi.create(projectId, { trigger: 'manual', label: CONFLICT_LABEL });
      } catch {
        // O ponto é uma segurança extra; a versão local não depende dele.
      }

      let serverChapter: Chapter | null = null;
      try {
        serverChapter = (await chaptersApi.get(projectId, chapter.id)).chapter;
      } catch {
        serverChapter = null;
      }

      if (serverChapter) {
        pending.current = null;
        client.setQueryData(queryKeys.chapter(projectId, chapter.id), serverChapter);
        baseline.current = {
          signature: contentSignature(serverChapter.content),
          updatedAt: serverChapter.updatedAt,
        };
        updateState('saved');
      } else {
        // Sem a versão do servidor, o texto local continua pendente e visível.
        if (!pending.current) pending.current = localContent;
        updateState('error');
      }
      onConflictRef.current?.({
        localContent,
        localTitle,
        serverChapter,
      });
    },
    [chapter.id, client, projectId, updateState],
  );

  const persist = useCallback(async (): Promise<void> => {
    // Sem o bloqueio de escrita desta sessão, nenhum PATCH é enviado: o texto
    // pendente permanece no editor e sai quando a liberação chegar.
    if (!canSaveRef.current) {
      if (pending.current) updateState('error');
      return;
    }
    // Um salvamento por vez: o próximo só sai com a versão devolvida pelo anterior
    // (vários chamadores podem estar esperando o mesmo envio).
    while (inFlight.current) await inFlight.current;
    const content = pending.current;
    if (!content) return;
    if (contentSignature(content) === baseline.current.signature) {
      pending.current = null;
      if (stateRef.current === 'saving' || stateRef.current === 'pending') updateState('saved');
      return;
    }
    pending.current = null;
    updateState('saving');

    const task = (async () => {
      try {
        const title = extractChapterTitle(content) || chapter.title;
        const result = await chaptersApi.update(projectId, chapter.id, {
          content,
          title,
          baseContentHash: hashString(baseline.current.signature),
        });
        baseline.current = {
          signature: contentSignature(result.chapter.content),
          updatedAt: result.chapter.updatedAt,
        };
        client.setQueryData(queryKeys.chapter(projectId, chapter.id), result.chapter);
        void client.invalidateQueries({ queryKey: queryKeys.chapters(projectId) });
        if (!pending.current) updateState('saved');
        window.dispatchEvent(
          new CustomEvent('editmytex:chapter-saved', { detail: { chapterId: chapter.id } }),
        );
      } catch (error) {
        if (isConflict(error)) {
          await handleConflict(content, extractChapterTitle(content) || chapter.title);
          return;
        }
        // 423: outra pessoa está com o bloqueio. O texto local não é descartado
        // nem enviado; o chamador guarda a versão mais recente e entra em leitura.
        if (isLocked(error)) {
          const latest = pending.current ?? content;
          pending.current = null;
          updateState('saved');
          onLockedRef.current?.({
            localContent: latest,
            localTitle: extractChapterTitle(latest) || chapter.title,
            message: errorMessage(error, t('Outra pessoa está editando este capítulo.')),
          });
          return;
        }
        // Só guarda de novo a versão recusada se o usuário não digitou outra
        // entretanto — a mais nova sempre prevalece.
        if (!pending.current) pending.current = content;
        updateState('error');
      }
    })();

    inFlight.current = task;
    try {
      await task;
    } finally {
      if (inFlight.current === task) inFlight.current = null;
    }

    if (pending.current && stateRef.current !== 'error') {
      await persist();
    }
  }, [chapter.id, chapter.title, client, handleConflict, projectId, updateState]);

  const flush = useCallback(async (): Promise<void> => {
    if (timer.current !== null) {
      window.clearTimeout(timer.current);
      timer.current = null;
    }
    pendingSince.current = null;
    await persist();
  }, [persist]);

  const schedule = useCallback(
    (content: ChapterContent) => {
      // Nada pesado aqui: esta função roda a cada tecla. A comparação com a
      // versão salva (assinatura do documento inteiro) acontece só no envio,
      // depois da pausa de digitação — normalização e "voltar ao salvo" não
      // geram PATCH lá.
      // "Salvando…" só aparece durante o envio; até lá, o texto está pendente.
      pending.current = content;
      if (stateRef.current !== 'saving') updateState('pending');
      const now = Date.now();
      if (pendingSince.current === null) pendingSince.current = now;
      const untilMaxWait = pendingSince.current + AUTOSAVE_MAX_WAIT_MS - now;
      const delay = Math.max(0, Math.min(AUTOSAVE_DEBOUNCE_MS, untilMaxWait));
      if (timer.current !== null) window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => {
        timer.current = null;
        pendingSince.current = null;
        void persist();
      }, delay);
    },
    [persist, updateState],
  );

  const rebase = useCallback(
    (content: ChapterContent, updatedAt: string) => {
      if (timer.current !== null) {
        window.clearTimeout(timer.current);
        timer.current = null;
      }
      pendingSince.current = null;
      pending.current = null;
      baseline.current = { signature: contentSignature(content), updatedAt };
      updateState('saved');
    },
    [updateState],
  );

  // A atualização automática do app espera o texto ser salvo e nunca recarrega
  // a página com texto que não pode ser enviado (conflito, bloqueio, erro).
  useEffect(
    () =>
      registerPendingWork(() => {
        if (pending.current && (stateRef.current === 'error' || !canSaveRef.current)) return 'blocked';
        if (pending.current || timer.current !== null || stateRef.current === 'saving') return 'busy';
        return 'clean';
      }),
    [],
  );

  // A liberação do bloqueio chega depois: envia o que ficou pendente.
  useEffect(() => {
    if (canSave && pending.current && stateRef.current !== 'saving') {
      void persist();
    }
  }, [canSave, persist]);

  useEffect(() => {
    const saveOnExit = () => {
      if (!canSaveRef.current || !pending.current) return;
      chaptersApi.saveKeepalive(
        projectId,
        chapter.id,
        pending.current,
        hashString(baseline.current.signature),
      );
    };

    const handleBeforeUnload = () => saveOnExit();
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
      if (timer.current !== null) window.clearTimeout(timer.current);
      if (pending.current && canSaveRef.current) {
        chaptersApi.saveKeepalive(
          projectId,
          chapter.id,
          pending.current,
          hashString(baseline.current.signature),
        );
        pending.current = null;
      }
    };
  }, [chapter.id, projectId]);

  return {
    state,
    schedule,
    flush,
    retry: flush,
    rebase,
  };
}
