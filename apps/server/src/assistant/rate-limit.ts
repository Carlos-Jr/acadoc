/** Limite de uso do Assistente por usuário, em memória, com janela móvel de uma hora. */

export const ASSISTANT_RATE_WINDOW_MS = 60 * 60 * 1000;

export interface RateLimitResult {
  allowed: boolean;
  /** Segundos até a próxima solicitação permitida (0 quando liberada). */
  retryAfterSeconds: number;
}

export class AssistantRateLimiter {
  private readonly hits = new Map<string, number[]>();
  private limitPerHour: number;
  private readonly now: () => number;

  constructor(limitPerHour: number, now: () => number = Date.now) {
    this.limitPerHour = Math.max(1, Math.floor(limitPerHour));
    this.now = now;
  }

  /** Ajusta o limite (a configuração pode mudar entre inicializações). */
  setLimit(limitPerHour: number): void {
    this.limitPerHour = Math.max(1, Math.floor(limitPerHour));
  }

  consume(userId: string): RateLimitResult {
    const current = this.now();
    const windowStart = current - ASSISTANT_RATE_WINDOW_MS;
    const previous = this.hits.get(userId) ?? [];
    const recent = previous.filter((timestamp) => timestamp > windowStart);

    if (recent.length >= this.limitPerHour) {
      this.hits.set(userId, recent);
      const oldest = recent[0] ?? current;
      const retryAfterMs = oldest + ASSISTANT_RATE_WINDOW_MS - current;
      return {
        allowed: false,
        retryAfterSeconds: Math.max(1, Math.ceil(retryAfterMs / 1000)),
      };
    }

    recent.push(current);
    this.hits.set(userId, recent);
    return { allowed: true, retryAfterSeconds: 0 };
  }

  /** Remove registros antigos; útil para testes e para não crescer indefinidamente. */
  prune(): void {
    const windowStart = this.now() - ASSISTANT_RATE_WINDOW_MS;
    for (const [userId, timestamps] of this.hits) {
      const recent = timestamps.filter((timestamp) => timestamp > windowStart);
      if (recent.length === 0) {
        this.hits.delete(userId);
      } else {
        this.hits.set(userId, recent);
      }
    }
  }
}
