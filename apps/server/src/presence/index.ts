/**
 * Presença e bloqueio de escrita por capítulo.
 *
 * Estado em memória (processo único), sem persistência: cada sessão do editor
 * (aba) envia um heartbeat periódico dizendo em que capítulo e bloco está, se
 * digitou e se quer o bloqueio de escrita. A presença expira em 30 s sem
 * heartbeat; um bloqueio de quem passa 10 min sem digitar pode ser concedido a
 * outra pessoa. `takeOver` permite que uma sessão assuma o bloqueio de outra
 * sessão do MESMO usuário (aba fechada de repente, outro dispositivo); o de
 * outra pessoa nunca é tomado. Relógio e intervalos são injetáveis para os testes.
 */
import type {
  ChapterLock,
  PresenceState,
  PresenceUser,
} from '@editmytex/shared';

/** Tempo sem heartbeat depois do qual a sessão (e o bloqueio) expira. */
export const PRESENCE_TTL_MS = 30_000;

/** Tempo sem digitação depois do qual o bloqueio pode passar para outra pessoa. */
export const PRESENCE_IDLE_MS = 10 * 60 * 1000;

/** Intervalo da limpeza em segundo plano. */
export const PRESENCE_CLEANUP_INTERVAL_MS = 5_000;

/**
 * Cores dos avatares e marcadores, escolhidas para manter bom contraste com
 * texto branco e com o fundo claro do editor.
 */
export const PRESENCE_COLORS = [
  '#5b4bdb',
  '#0f766e',
  '#b45309',
  '#be185d',
  '#1d4ed8',
  '#4d7c0f',
  '#7e22ce',
  '#b91c1c',
] as const;

/** Cor estável derivada do identificador do usuário (mesma pessoa, mesma cor). */
export function presenceColor(userId: string): string {
  let hash = 2166136261;
  for (let index = 0; index < userId.length; index += 1) {
    hash ^= userId.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  const slot = Math.abs(hash) % PRESENCE_COLORS.length;
  return PRESENCE_COLORS[slot] ?? PRESENCE_COLORS[0];
}

export interface PresenceHeartbeatInput {
  projectId: string;
  userId: string;
  displayName: string;
  sessionKey: string;
  chapterId: string | null;
  blockIndex: number | null;
  typing: boolean;
  wantsLock: boolean;
  /**
   * "Editar aqui": assume o bloqueio que pertence a OUTRA sessão do MESMO
   * usuário (outra aba ou dispositivo, ou aba fechada de repente). Nunca toma o
   * bloqueio de outra pessoa.
   */
  takeOver?: boolean;
  /** O papel permite escrever (revisor nunca recebe bloqueio). */
  canWrite: boolean;
}

interface PresenceSession {
  projectId: string;
  userId: string;
  displayName: string;
  sessionKey: string;
  chapterId: string | null;
  blockIndex: number | null;
  /** Último heartbeat recebido (ms). */
  lastSeenAt: number;
  /** Último heartbeat em que o usuário disse ter digitado (ms; 0 quando nunca). */
  lastTypingAt: number;
  /** Bloqueio detido por esta sessão, se houver. */
  lock: { chapterId: string; since: number } | null;
}

export interface PresenceRegistryOptions {
  /** Relógio injetável; os testes avançam o tempo manualmente. */
  now?: () => number;
  ttlMs?: number;
  idleMs?: number;
  cleanupIntervalMs?: number;
}

function sessionId(projectId: string, sessionKey: string): string {
  return `${projectId}\u0000${sessionKey}`;
}

function toIso(milliseconds: number): string {
  return new Date(milliseconds).toISOString();
}

export class PresenceRegistry {
  private readonly sessions = new Map<string, PresenceSession>();
  private readonly now: () => number;
  private readonly ttlMs: number;
  private readonly idleMs: number;
  private readonly cleanupIntervalMs: number;
  private timer: ReturnType<typeof setInterval> | null = null;

  constructor(options: PresenceRegistryOptions = {}) {
    this.now = options.now ?? Date.now;
    this.ttlMs = options.ttlMs ?? PRESENCE_TTL_MS;
    this.idleMs = options.idleMs ?? PRESENCE_IDLE_MS;
    this.cleanupIntervalMs = options.cleanupIntervalMs ?? PRESENCE_CLEANUP_INTERVAL_MS;
  }

  /** Registra o heartbeat, concede o bloqueio pedido e devolve o estado do projeto. */
  heartbeat(input: PresenceHeartbeatInput): PresenceState {
    const now = this.now();
    const id = sessionId(input.projectId, input.sessionKey);
    const previous = this.sessions.get(id);

    const session: PresenceSession = {
      projectId: input.projectId,
      userId: input.userId,
      displayName: input.displayName,
      sessionKey: input.sessionKey,
      chapterId: input.chapterId,
      blockIndex: input.blockIndex,
      lastSeenAt: now,
      lastTypingAt: input.typing ? now : (previous?.lastTypingAt ?? 0),
      // O bloqueio continua só enquanto a sessão fica no capítulo e quer escrever.
      lock: null,
    };

    const keepsLock =
      previous?.lock !== null &&
      previous?.lock !== undefined &&
      previous.lock.chapterId === input.chapterId &&
      input.wantsLock &&
      input.canWrite;

    if (keepsLock && previous?.lock && input.chapterId) {
      // Se outra sessão tomou o bloqueio (ociosidade), esta perdeu o direito.
      const holder = this.lockHolder(input.projectId, input.chapterId, now);
      if (!holder || holder.sessionKey === input.sessionKey) {
        session.lock = previous.lock;
      }
    }

    this.sessions.set(id, session);

    if (!session.lock && input.wantsLock && input.canWrite && input.chapterId) {
      const holder = this.lockHolder(input.projectId, input.chapterId, now);
      if (!holder) {
        this.grantLock(session, input.chapterId, now);
      } else if (
        input.takeOver &&
        holder.userId === input.userId &&
        holder.sessionKey !== input.sessionKey
      ) {
        // "Editar aqui": o bloqueio é de outra sessão da MESMA pessoa (aba
        // fechada sem avisar, outro dispositivo). Ele passa para esta sessão;
        // a outra entra em modo leitura no próximo heartbeat. Bloqueio de outra
        // pessoa nunca é tomado por aqui.
        this.grantLock(session, input.chapterId, now);
      }
    }

    this.prune(now);
    return this.state(input.projectId, input.sessionKey, input.chapterId);
  }

  /** Saída explícita da sessão (fechou a aba ou trocou de página). */
  leave(projectId: string, sessionKey: string): void {
    this.sessions.delete(sessionId(projectId, sessionKey));
  }

  /**
   * Bloqueio válido de um capítulo, ou `null` quando ninguém o detém (livre,
   * expirado ou ocioso). Usado pelo PATCH para responder 423.
   */
  lockForChapter(projectId: string, chapterId: string): ChapterLock | null {
    const now = this.now();
    const holder = this.lockHolder(projectId, chapterId, now);
    if (!holder || !holder.lock) return null;
    return {
      chapterId: holder.lock.chapterId,
      userId: holder.userId,
      displayName: holder.displayName,
      sessionKey: holder.sessionKey,
      since: toIso(holder.lock.since),
    };
  }

  /** Estado atual do projeto para uma sessão (sem expor as demais sessões dela mesma). */
  state(projectId: string, ownSessionKey: string, chapterId: string | null): PresenceState {
    const now = this.now();
    const others: PresenceUser[] = [];
    const locks: ChapterLock[] = [];

    for (const session of this.sessions.values()) {
      if (session.projectId !== projectId) continue;
      if (!this.isActive(session, now)) continue;

      if (session.sessionKey !== ownSessionKey) {
        others.push({
          userId: session.userId,
          displayName: session.displayName,
          color: presenceColor(session.userId),
          sessionKey: session.sessionKey,
          chapterId: session.chapterId,
          blockIndex: session.blockIndex,
          lastSeenAt: toIso(session.lastSeenAt),
        });
      }

      if (session.lock && this.isLockFresh(session, now)) {
        locks.push({
          chapterId: session.lock.chapterId,
          userId: session.userId,
          displayName: session.displayName,
          sessionKey: session.sessionKey,
          since: toIso(session.lock.since),
        });
      }
    }

    others.sort((a, b) => a.displayName.localeCompare(b.displayName, 'pt-BR'));
    locks.sort((a, b) => a.since.localeCompare(b.since));

    const own = this.sessions.get(sessionId(projectId, ownSessionKey));
    const lockGranted = Boolean(
      own?.lock && chapterId !== null && own.lock.chapterId === chapterId,
    );

    return { others, locks, lockGranted };
  }

  /** Remove sessões expiradas e bloqueios de sessões ociosas. */
  prune(now = this.now()): void {
    for (const [id, session] of this.sessions) {
      if (!this.isActive(session, now)) {
        this.sessions.delete(id);
        continue;
      }
      if (session.lock && !this.isLockFresh(session, now)) {
        session.lock = null;
      }
    }
  }

  /** Inicia a limpeza periódica; o timer não segura o processo aberto. */
  start(): void {
    if (this.timer) return;
    this.timer = setInterval(() => this.prune(), this.cleanupIntervalMs);
    this.timer.unref?.();
  }

  stop(): void {
    if (!this.timer) return;
    clearInterval(this.timer);
    this.timer = null;
  }

  private isActive(session: PresenceSession, now: number): boolean {
    return now - session.lastSeenAt <= this.ttlMs;
  }

  private isLockFresh(session: PresenceSession, now: number): boolean {
    if (!session.lock) return false;
    if (!this.isActive(session, now)) return false;
    // O ócio conta do último heartbeat em que houve digitação (ou da concessão,
    // para quem abriu o capítulo e ainda não escreveu).
    const reference = Math.max(session.lock.since, session.lastTypingAt);
    return now - reference <= this.idleMs;
  }

  /** Sessão (ativa e não ociosa) que detém o bloqueio do capítulo. */
  private lockHolder(
    projectId: string,
    chapterId: string,
    now: number,
  ): PresenceSession | null {
    let holder: PresenceSession | null = null;
    for (const session of this.sessions.values()) {
      if (session.projectId !== projectId) continue;
      if (session.lock?.chapterId !== chapterId) continue;
      if (!this.isLockFresh(session, now)) continue;
      if (!holder || (session.lock?.since ?? 0) > (holder.lock?.since ?? 0)) {
        holder = session;
      }
    }
    return holder;
  }

  private grantLock(session: PresenceSession, chapterId: string, now: number): void {
    // Um capítulo tem no máximo um bloqueio: o pedido retira o de quem estava
    // ocioso ou expirado antes de conceder ao novo dono.
    for (const other of this.sessions.values()) {
      if (other.projectId !== session.projectId) continue;
      if (other.lock?.chapterId === chapterId) other.lock = null;
    }
    session.lock = { chapterId, since: now };
  }
}
