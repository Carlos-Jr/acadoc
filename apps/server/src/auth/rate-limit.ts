/**
 * Limitador simples em memória para tentativas de login.
 * A chave combina usuário e IP; a janela é deslizante por bloco fixo.
 */
export class LoginRateLimiter {
  private readonly attempts = new Map<string, { count: number; resetAt: number }>();

  constructor(
    private readonly maxAttempts = 5,
    private readonly windowMs = 60_000,
  ) {}

  private entry(key: string, now: number): { count: number; resetAt: number } | null {
    const current = this.attempts.get(key);
    if (!current) return null;
    if (current.resetAt <= now) {
      this.attempts.delete(key);
      return null;
    }
    return current;
  }

  isBlocked(key: string, now = Date.now()): boolean {
    const current = this.entry(key, now);
    return current !== null && current.count >= this.maxAttempts;
  }

  /** Registra uma tentativa malsucedida. */
  recordFailure(key: string, now = Date.now()): void {
    const current = this.entry(key, now);
    if (!current) {
      this.attempts.set(key, { count: 1, resetAt: now + this.windowMs });
      return;
    }
    current.count += 1;
  }

  /** Limpa o histórico após um login bem-sucedido. */
  reset(key: string): void {
    this.attempts.delete(key);
  }

  /** Remove entradas já expiradas (chamado ocasionalmente para evitar crescimento). */
  cleanup(now = Date.now()): void {
    for (const [key, value] of this.attempts) {
      if (value.resetAt <= now) this.attempts.delete(key);
    }
  }
}
