/**
 * Histórico das últimas instruções do Assistente.
 *
 * Fica no `localStorage` para sobreviver ao recarregamento. Qualquer falha
 * (navegador sem armazenamento, cota cheia) é ignorada: o histórico é um
 * conforto, nunca um impedimento para usar o Assistente.
 */
export const INSTRUCTION_HISTORY_KEY = 'editmytex:assistant:instructions';
export const INSTRUCTION_HISTORY_LIMIT = 5;

function defaultStorage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function loadInstructionHistory(storage: Storage | null = defaultStorage()): string[] {
  if (!storage) return [];
  try {
    const raw = storage.getItem(INSTRUCTION_HISTORY_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<string>();
    const result: string[] = [];
    for (const item of parsed) {
      if (typeof item !== 'string') continue;
      const trimmed = item.trim();
      if (!trimmed || seen.has(trimmed)) continue;
      seen.add(trimmed);
      result.push(trimmed);
      if (result.length === INSTRUCTION_HISTORY_LIMIT) break;
    }
    return result;
  } catch {
    return [];
  }
}

/** Guarda a instrução no topo do histórico, sem duplicatas. */
export function rememberInstruction(
  instruction: string,
  storage: Storage | null = defaultStorage(),
): string[] {
  const trimmed = instruction.trim();
  const current = loadInstructionHistory(storage);
  const next = trimmed
    ? [trimmed, ...current.filter((item) => item !== trimmed)].slice(0, INSTRUCTION_HISTORY_LIMIT)
    : current;
  if (storage) {
    try {
      storage.setItem(INSTRUCTION_HISTORY_KEY, JSON.stringify(next));
    } catch {
      // Sem espaço: mantém o histórico apenas em memória.
    }
  }
  return next;
}
