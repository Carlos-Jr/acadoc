/**
 * Estado de presença compartilhado entre o editor, o cabeçalho e a lista de
 * documentos. O servidor é a fonte da verdade; a store só espelha o último
 * heartbeat e descarta a própria sessão/usuário das listas.
 */
import { create } from 'zustand';
import type { ChapterLock, PresenceState, PresenceUser } from '@editmytex/shared';

/** Capítulo aberto cujo bloqueio está com outra sessão da mesma pessoa. */
export interface PresenceSelfLock {
  chapterId: string;
  displayName: string;
}

export interface PresenceStoreState {
  /** Sessão desta aba (a que enviou o último heartbeat). */
  sessionKey: string | null;
  /** Usuário autenticado; outras abas dele também não aparecem como "outras pessoas". */
  currentUserId: string | null;
  /** Outras pessoas no projeto — sem esta aba e sem outras abas do mesmo usuário. */
  others: PresenceUser[];
  /** Bloqueios válidos de outras sessões (inclusive outras abas do mesmo usuário). */
  locks: ChapterLock[];
  /**
   * O capítulo aberto está com outra aba/dispositivo da mesma pessoa: a faixa
   * avisa disso e oferece "Editar aqui" em vez de dizer quem está editando.
   */
  selfLock: PresenceSelfLock | null;
  /** Ação "Editar aqui", registrada pelo hook de presença enquanto o editor está aberto. */
  takeOver: (() => void) | null;
  setSnapshot: (input: {
    sessionKey: string;
    currentUserId: string | null;
    state: PresenceState;
  }) => void;
  setSelfLock: (lock: PresenceSelfLock | null) => void;
  setTakeOver: (action: (() => void) | null) => void;
  clear: () => void;
}

export const usePresenceStore = create<PresenceStoreState>((set) => ({
  sessionKey: null,
  currentUserId: null,
  others: [],
  locks: [],
  selfLock: null,
  takeOver: null,
  setSnapshot: ({ sessionKey, currentUserId, state }) =>
    set({
      sessionKey,
      currentUserId,
      // Duas abas da mesma pessoa aparecem no servidor como sessões distintas;
      // no cabeçalho e na margem do texto mostramos somente as outras pessoas.
      others: state.others.filter(
        (user) => user.sessionKey !== sessionKey && user.userId !== currentUserId,
      ),
      locks: state.locks.filter((lock) => lock.sessionKey !== sessionKey),
    }),
  setSelfLock: (selfLock) => set({ selfLock }),
  setTakeOver: (takeOver) => set({ takeOver }),
  clear: () =>
    set({ sessionKey: null, currentUserId: null, others: [], locks: [], selfLock: null, takeOver: null }),
}));

/** Outras pessoas no capítulo informado. */
export function presenceInChapter(
  others: PresenceUser[],
  chapterId: string | null,
): PresenceUser[] {
  if (!chapterId) return [];
  return others.filter((user) => user.chapterId === chapterId);
}
