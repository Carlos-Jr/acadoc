import { create } from 'zustand';
import { createJSONStorage, persist, type StateStorage } from 'zustand/middleware';

/**
 * Preferência da revisão de estilo, compartilhada entre a barra de ferramentas
 * (StyleToggle) e a extensão TipTap. Fica salva no localStorage do navegador.
 */

interface StyleReviewState {
  enabled: boolean;
  setEnabled: (enabled: boolean) => void;
  toggle: () => void;
}

export const STYLE_REVIEW_STORAGE_KEY = 'editmytex-revisao-estilo';

const memory = new Map<string, string>();

/** localStorage com fallback em memória (testes, SSR e navegação privada). */
const safeStorage: StateStorage = {
  getItem: (name) => {
    try {
      if (typeof localStorage !== 'undefined') return localStorage.getItem(name);
    } catch {
      // Acesso bloqueado: usa memória.
    }
    return memory.get(name) ?? null;
  },
  setItem: (name, value) => {
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(name, value);
        return;
      }
    } catch {
      // Acesso bloqueado: usa memória.
    }
    memory.set(name, value);
  },
  removeItem: (name) => {
    try {
      if (typeof localStorage !== 'undefined') localStorage.removeItem(name);
    } catch {
      // Acesso bloqueado: usa memória.
    }
    memory.delete(name);
  },
};

export const useStyleReviewStore = create<StyleReviewState>()(
  persist(
    (set) => ({
      enabled: true,
      setEnabled: (enabled) => set({ enabled }),
      toggle: () => set((state) => ({ enabled: !state.enabled })),
    }),
    {
      name: STYLE_REVIEW_STORAGE_KEY,
      storage: createJSONStorage(() => safeStorage),
      partialize: (state) => ({ enabled: state.enabled }),
    },
  ),
);

/** Hook de conveniência para montar o botão e ler o estado atual. */
export function useStyleReview() {
  const enabled = useStyleReviewStore((state) => state.enabled);
  const setEnabled = useStyleReviewStore((state) => state.setEnabled);
  const toggle = useStyleReviewStore((state) => state.toggle);
  return { enabled, setEnabled, toggle };
}
