/**
 * Última linguagem usada nos blocos de código do projeto.
 *
 * Fica no navegador, separada por projeto, para que um bloco novo já venha na
 * linguagem do anterior. Sem `localStorage` (modo privado, teste, cota cheia)
 * a memória vale só para a sessão aberta.
 */
import { normalizeCodeLanguage } from '../../lib/codeLanguages';

const STORAGE_PREFIX = 'editmytex:code-language:';
const memory = new Map<string, string | null>();

function storageKey(projectId: string | null): string {
  return `${STORAGE_PREFIX}${projectId ?? 'sem-projeto'}`;
}

/** Guarda a linguagem escolhida em um bloco do projeto. */
export function rememberCodeLanguage(projectId: string | null, language: unknown): void {
  const value = normalizeCodeLanguage(language);
  memory.set(storageKey(projectId), value);
  try {
    if (value) window.localStorage.setItem(storageKey(projectId), value);
    else window.localStorage.removeItem(storageKey(projectId));
  } catch {
    // Sem armazenamento local: a memória da sessão já foi atualizada.
  }
}

/** Linguagem do último bloco usado no projeto, ou `null` se ainda não houve. */
export function lastCodeLanguage(projectId: string | null): string | null {
  const key = storageKey(projectId);
  try {
    const stored = window.localStorage.getItem(key);
    const value = normalizeCodeLanguage(stored);
    if (value) return value;
  } catch {
    // Sem armazenamento local: vale a memória da sessão.
  }
  return normalizeCodeLanguage(memory.get(key));
}

/** Esquece a memória de um projeto (usado nos testes). */
export function forgetCodeLanguage(projectId: string | null): void {
  const key = storageKey(projectId);
  memory.delete(key);
  try {
    window.localStorage.removeItem(key);
  } catch {
    // Nada a limpar.
  }
}
