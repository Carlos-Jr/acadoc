/**
 * Identificador da sessão do editor (aba do navegador).
 *
 * Fica em `sessionStorage`: cada aba tem o seu, e recarregar a página mantém o
 * mesmo identificador (o bloqueio em andamento continua valendo). O valor é
 * aleatório e não identifica a pessoa — quem identifica é o cookie de sessão.
 */
const STORAGE_KEY = 'editmytex:presenca-sessao';

let cached: string | null = null;

function randomKey(): string {
  const cryptoApi = typeof globalThis.crypto !== 'undefined' ? globalThis.crypto : undefined;
  if (cryptoApi && typeof cryptoApi.randomUUID === 'function') {
    return cryptoApi.randomUUID();
  }
  return `s-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/** Chave da sessão desta aba, criada na primeira chamada. */
export function presenceSessionKey(): string {
  if (cached) return cached;
  if (typeof window !== 'undefined') {
    try {
      const stored = window.sessionStorage.getItem(STORAGE_KEY);
      if (stored) {
        cached = stored;
        return stored;
      }
    } catch {
      // Navegador sem armazenamento: a chave vale só enquanto a página viver.
    }
  }
  cached = randomKey();
  if (typeof window !== 'undefined') {
    try {
      window.sessionStorage.setItem(STORAGE_KEY, cached);
    } catch {
      // Sem armazenamento, segue com a chave em memória.
    }
  }
  return cached;
}

/** Descarta a chave em memória (útil em testes; a próxima chamada lê a aba). */
export function resetPresenceSessionKey(): void {
  cached = null;
}
