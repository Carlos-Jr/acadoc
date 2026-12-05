/**
 * Presença e bloqueio de escrita do capítulo aberto.
 *
 * Envia um heartbeat imediato ao abrir/trocar de capítulo, um a cada 4 s com a
 * aba visível (10 s com a aba oculta — a aba oculta NÃO para de enviar, para não
 * perder o bloqueio) e um imediato, com debounce de 500 ms, na primeira
 * digitação e ao mudar de bloco. Pede o bloqueio de escrita quando o papel
 * permite escrever.
 *
 * O capítulo aberto passa por três estados:
 * - `pendente`: o primeiro heartbeat ainda não voltou. O editor fica liberado e
 *   nada é anunciado — abrir um capítulo livre não pisca em modo leitura nem
 *   mostra faixa. Se outra pessoa já tiver o bloqueio, o aviso aparece assim que
 *   o servidor responder.
 * - `negado`: outra pessoa detém o bloqueio (ou o servidor respondeu 423). O
 *   editor entra em leitura e mostra quem está editando.
 * - `concedido`: esta sessão tem o bloqueio. A concessão só vira edição depois
 *   de carregar a versão mais recente do servidor; o aviso "Agora você pode
 *   editar" aparece apenas quando a leitura anterior era por bloqueio de outra
 *   pessoa (ou por 423) e some sozinho.
 *
 * Bloqueio de outra aba/dispositivo da MESMA pessoa: a faixa avisa que o
 * capítulo está aberto em outro lugar seu e oferece "Editar aqui", que envia um
 * heartbeat imediato com `takeOver`, recarrega o texto do servidor e libera a
 * edição. A aba antiga entra em leitura no heartbeat seguinte.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Editor } from '@tiptap/core';
import type { ChapterLock } from '@editmytex/shared';
import { presenceApi } from './api';
import { presenceSessionKey } from './session';
import { usePresenceStore } from './store';
import { t } from '@editmytex/shared';

/** Cor de reserva quando a pessoa não está na lista de presença (aba do mesmo usuário). */
const FALLBACK_COLOR = '#5b4bdb';

const HEARTBEAT_MS = 4_000;
const HEARTBEAT_HIDDEN_MS = 10_000;
const ACTIVITY_DEBOUNCE_MS = 500;
const GRANT_NOTICE_MS = 4_000;
const GRANT_NOTICE_TEXT = t('Agora você pode editar');

/**
 * Situação do bloqueio de escrita do capítulo aberto. `pendente` é o estado
 * silencioso entre abrir o capítulo e a primeira resposta do servidor.
 */
type PresencePhase = 'pending' | 'denied' | 'granted';

export interface PresenceHolder {
  displayName: string;
  color: string;
  /** O bloqueio é de outra sessão (aba/dispositivo) do próprio usuário. */
  self: boolean;
}

export interface PresenceEditorState {
  sessionKey: string;
  /** O editor pode aceitar digitação (papel permite e o bloqueio é desta sessão). */
  editable: boolean;
  /** Outra pessoa (ou outra aba sua) está com o capítulo agora. */
  holder: PresenceHolder | null;
  /** Aviso passageiro, ex.: "Agora você pode editar". */
  notice: string | null;
  /** Esta sessão detém o bloqueio do capítulo aberto. */
  granted: boolean;
  /** O primeiro heartbeat do capítulo ainda não voltou (estado silencioso). */
  pending: boolean;
  /** Pede um heartbeat agora (usado quando o servidor responde 423). */
  refresh: () => void;
  /** "Editar aqui": assume o bloqueio de outra sessão do próprio usuário. */
  takeOver: () => void;
}

export interface UsePresenceOptions {
  /** O papel no projeto permite escrever (revisor não pede bloqueio). */
  canWrite: boolean;
  /** Usuário autenticado; outras abas dele não aparecem como "outras pessoas". */
  currentUserId: string | null;
  /** Recarrega o capítulo do servidor antes de liberar a edição. */
  reloadLatest?: () => Promise<void>;
}

/** Índice do bloco de topo (filho de doc) em que está o cursor. */
export function topLevelBlockIndex(editor: Editor | null): number | null {
  if (!editor || editor.isDestroyed) return null;
  try {
    return editor.state.selection.$from.index(0);
  } catch {
    return null;
  }
}

function periodForVisibility(): number {
  if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
    return HEARTBEAT_HIDDEN_MS;
  }
  return HEARTBEAT_MS;
}

export function usePresence(
  projectId: string | null,
  chapterId: string | null,
  editor: Editor | null,
  options: UsePresenceOptions,
): PresenceEditorState {
  const { canWrite, currentUserId, reloadLatest } = options;
  const sessionKey = useMemo(() => presenceSessionKey(), []);
  const setSnapshot = usePresenceStore((state) => state.setSnapshot);
  const clearStore = usePresenceStore((state) => state.clear);
  const setSelfLock = usePresenceStore((state) => state.setSelfLock);
  const setTakeOverAction = usePresenceStore((state) => state.setTakeOver);
  const locks = usePresenceStore((state) => state.locks);
  const others = usePresenceStore((state) => state.others);

  const [phase, setPhase] = useState<PresencePhase>('pending');
  const [notice, setNotice] = useState<string | null>(null);

  const chapterIdRef = useRef(chapterId);
  const canWriteRef = useRef(canWrite);
  const currentUserRef = useRef(currentUserId);
  const reloadRef = useRef(reloadLatest);
  const blockIndexRef = useRef<number | null>(topLevelBlockIndex(editor));
  const typedRef = useRef(false);
  /** O próximo heartbeat pede o bloqueio de outra sessão do mesmo usuário. */
  const takeOverRef = useRef(false);
  /** O editor recebeu digitação desde que o capítulo abriu (nunca é descartada por uma recarga). */
  const dirtyRef = useRef(false);
  /** Esta aba estava em leitura por bloqueio de outra pessoa (ou por 423). */
  const wasBlockedRef = useRef(false);
  const phaseRef = useRef<PresencePhase>('pending');
  const reloadingRef = useRef(false);
  const inFlightRef = useRef(false);
  const queuedRef = useRef(false);
  const mountedRef = useRef(true);
  const debounceRef = useRef<number | null>(null);
  const noticeRef = useRef<number | null>(null);

  chapterIdRef.current = chapterId;
  canWriteRef.current = canWrite;
  currentUserRef.current = currentUserId;
  reloadRef.current = reloadLatest;

  const applyPhase = useCallback((next: PresencePhase) => {
    phaseRef.current = next;
    setPhase(next);
  }, []);

  const showNotice = useCallback((message: string) => {
    setNotice(message);
    if (noticeRef.current !== null) window.clearTimeout(noticeRef.current);
    noticeRef.current = window.setTimeout(() => {
      noticeRef.current = null;
      setNotice(null);
    }, GRANT_NOTICE_MS);
  }, []);

  /**
   * Libera a edição. O aviso "Agora você pode editar" só aparece quando a
   * leitura anterior era por bloqueio de outra pessoa (ou por 423): abrir um
   * capítulo livre não mostra faixa nenhuma.
   */
  const grantEditing = useCallback(() => {
    applyPhase('granted');
    if (!wasBlockedRef.current) return;
    wasBlockedRef.current = false;
    showNotice(GRANT_NOTICE_TEXT);
  }, [applyPhase, showNotice]);

  const sendHeartbeat = useCallback(async (): Promise<void> => {
    if (!projectId || !mountedRef.current) return;
    if (inFlightRef.current) {
      // Um pedido de troca de capítulo ou de digitação não pode ser perdido:
      // o próximo envio sai assim que a resposta atual chegar.
      queuedRef.current = true;
      return;
    }

    inFlightRef.current = true;
    const takeOverRequested = takeOverRef.current;
    takeOverRef.current = false;
    const payload = {
      sessionKey,
      chapterId: chapterIdRef.current,
      blockIndex: blockIndexRef.current,
      typing: typedRef.current,
      wantsLock: canWriteRef.current && chapterIdRef.current !== null,
      ...(takeOverRequested ? { takeOver: true } : {}),
    };
    typedRef.current = false;

    try {
      const state = await presenceApi.heartbeat(projectId, payload);
      if (!mountedRef.current) return;
      setSnapshot({ sessionKey, currentUserId: currentUserRef.current, state });

      // A resposta é do capítulo que estava aberto quando pedimos; se o usuário
      // já trocou, a concessão não vale mais.
      if (payload.chapterId !== chapterIdRef.current) return;

      if (!canWriteRef.current) {
        applyPhase('denied');
        return;
      }
      if (!state.lockGranted) {
        // O servidor negou: outra pessoa está com o capítulo. Só a partir daqui
        // a aba entra em leitura (e mostra o aviso de quem está editando).
        wasBlockedRef.current = true;
        applyPhase('denied');
        return;
      }
      if (phaseRef.current === 'granted' || reloadingRef.current) return;

      // Nunca se edita sobre um texto que outra pessoa mudou: a versão do
      // servidor é carregada antes de liberar a edição. Exceção: se a pessoa já
      // digitou enquanto o primeiro heartbeat não voltava, a recarga levaria
      // embora o que ela escreveu — o envio com `baseContentHash` responde 409
      // se houver versão mais nova, sem sobrescrever ninguém.
      //
      // "Editar aqui" é o caso oposto: o texto local nunca é o mais novo (a
      // outra aba/dispositivo é quem estava editando), então o conteúdo do
      // servidor sempre é recarregado antes de liberar a edição.
      if (dirtyRef.current && !takeOverRequested) {
        grantEditing();
        return;
      }

      reloadingRef.current = true;
      try {
        await reloadRef.current?.();
        if (mountedRef.current && payload.chapterId === chapterIdRef.current) {
          grantEditing();
        }
      } catch {
        // Sem a versão nova, mantém o estado atual e tenta no próximo heartbeat.
      } finally {
        reloadingRef.current = false;
      }
    } catch {
      // Rede fora: mantém o estado atual e tenta de novo no próximo ciclo.
    } finally {
      inFlightRef.current = false;
      if (queuedRef.current && mountedRef.current) {
        queuedRef.current = false;
        void sendHeartbeat();
      }
    }
  }, [applyPhase, grantEditing, projectId, sessionKey, setSnapshot]);

  const scheduleHeartbeat = useCallback(() => {
    if (debounceRef.current !== null) window.clearTimeout(debounceRef.current);
    debounceRef.current = window.setTimeout(() => {
      debounceRef.current = null;
      void sendHeartbeat();
    }, ACTIVITY_DEBOUNCE_MS);
  }, [sendHeartbeat]);

  // Ciclo periódico: 4 s visível, 10 s oculta (nunca pausado).
  useEffect(() => {
    if (!projectId) return;
    let interval = window.setInterval(() => void sendHeartbeat(), periodForVisibility());
    const onVisibilityChange = () => {
      window.clearInterval(interval);
      interval = window.setInterval(() => void sendHeartbeat(), periodForVisibility());
      void sendHeartbeat();
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [projectId, sendHeartbeat]);

  // Entrada no projeto/capítulo: estado local zerado (silencioso) e heartbeat imediato.
  useEffect(() => {
    if (!projectId) return;
    chapterIdRef.current = chapterId;
    typedRef.current = false;
    dirtyRef.current = false;
    wasBlockedRef.current = false;
    blockIndexRef.current = topLevelBlockIndex(editor);
    applyPhase('pending');
    setNotice(null);
    if (noticeRef.current !== null) {
      window.clearTimeout(noticeRef.current);
      noticeRef.current = null;
    }
    void sendHeartbeat();
    // `editor` monta depois do primeiro heartbeat; não reinicia a concessão.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectId, chapterId, canWrite, sendHeartbeat, applyPhase]);

  // Digitação e mudança de bloco pedem heartbeat com debounce.
  useEffect(() => {
    if (!editor) return;
    blockIndexRef.current = topLevelBlockIndex(editor);

    const onUpdate = () => {
      dirtyRef.current = true;
      typedRef.current = true;
      scheduleHeartbeat();
    };
    const onSelectionUpdate = () => {
      const next = topLevelBlockIndex(editor);
      if (next === blockIndexRef.current) return;
      blockIndexRef.current = next;
      scheduleHeartbeat();
    };

    editor.on('update', onUpdate);
    editor.on('selectionUpdate', onSelectionUpdate);
    return () => {
      editor.off('update', onUpdate);
      editor.off('selectionUpdate', onSelectionUpdate);
      if (debounceRef.current !== null) {
        window.clearTimeout(debounceRef.current);
        debounceRef.current = null;
      }
    };
  }, [editor, scheduleHeartbeat]);

  // Fechar/recarregar a aba: avisa a saída sem esperar resposta.
  useEffect(() => {
    if (!projectId) return;
    const onPageHide = () => presenceApi.leaveBeacon(projectId, sessionKey);
    window.addEventListener('pagehide', onPageHide);
    return () => window.removeEventListener('pagehide', onPageHide);
  }, [projectId, sessionKey]);

  // Sair da página do projeto libera o bloqueio e limpa os avatares.
  useEffect(() => {
    if (!projectId) return;
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      void presenceApi.leave(projectId, sessionKey).catch(() => undefined);
      clearStore();
      if (noticeRef.current !== null) window.clearTimeout(noticeRef.current);
    };
  }, [clearStore, projectId, sessionKey]);

  const holder = useMemo<PresenceHolder | null>(() => {
    if (!canWrite || !chapterId) return null;
    const lock: ChapterLock | undefined = locks.find((item) => item.chapterId === chapterId);
    if (!lock) return null;
    const self = currentUserId !== null && lock.userId === currentUserId;
    const user = others.find((item) => item.userId === lock.userId);
    return { displayName: lock.displayName, color: user?.color ?? FALLBACK_COLOR, self };
  }, [canWrite, chapterId, currentUserId, locks, others]);

  // A faixa lê o bloqueio do próprio usuário na store: o ChapterEditor só
  // repassa nome e cor para ela, e o "Editar aqui" precisa chegar aqui.
  const selfDisplayName = holder?.self ? holder.displayName : null;

  useEffect(() => {
    setSelfLock(
      chapterId && selfDisplayName ? { chapterId, displayName: selfDisplayName } : null,
    );
  }, [chapterId, selfDisplayName, setSelfLock]);

  /**
   * "Editar aqui": assume o bloqueio da outra aba/dispositivo do próprio
   * usuário. O heartbeat sai na hora, com `takeOver`, e a edição só é liberada
   * depois de recarregar o texto do servidor.
   */
  const takeOver = useCallback(() => {
    if (!projectId) return;
    takeOverRef.current = true;
    // A leitura anterior era por bloqueio (do próprio usuário): ao recuperar a
    // edição, a faixa verde confirma que já pode escrever.
    wasBlockedRef.current = true;
    void sendHeartbeat();
  }, [projectId, sendHeartbeat]);

  useEffect(() => {
    setTakeOverAction(takeOver);
    return () => setTakeOverAction(null);
  }, [setTakeOverAction, takeOver]);

  const refresh = useCallback(() => {
    // Chamado quando o servidor responde 423: a próxima concessão do bloqueio
    // avisa que a edição voltou.
    wasBlockedRef.current = true;
    void sendHeartbeat();
  }, [sendHeartbeat]);

  // Enquanto o primeiro heartbeat não volta, a edição fica liberada — exceto se
  // o último estado conhecido já aponta outra pessoa no capítulo.
  const pendingAndBlocked = phase === 'pending' && holder !== null;

  return {
    sessionKey,
    editable: canWrite && phase !== 'denied' && !pendingAndBlocked,
    holder,
    notice,
    granted: phase === 'granted',
    pending: phase === 'pending',
    refresh,
    takeOver,
  };
}
