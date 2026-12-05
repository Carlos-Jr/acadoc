import type { DatabaseSync } from 'node:sqlite';
import type { User } from '@editmytex/shared';

interface SessionUserRow {
  id: string;
  username: string;
  display_name: string;
  role: string;
  created_at: string;
  expires_at: string;
}

export interface SessionUser {
  user: User;
  expiresAt: string;
}

export function insertSession(
  db: DatabaseSync,
  input: { tokenHash: string; userId: string; expiresAt: string },
): void {
  db.prepare(
    'INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)',
  ).run(input.tokenHash, input.userId, new Date().toISOString(), input.expiresAt);
}

export function findSessionUser(db: DatabaseSync, tokenHash: string): SessionUser | null {
  const row = db
    .prepare(
      `SELECT u.id, u.username, u.display_name, u.role, u.created_at, s.expires_at
         FROM sessions s
         JOIN users u ON u.id = s.user_id
        WHERE s.token_hash = ?`,
    )
    .get(tokenHash) as SessionUserRow | undefined;

  if (!row) return null;
  return {
    user: {
      id: row.id,
      username: row.username,
      displayName: row.display_name,
      role: row.role === 'admin' ? 'admin' : 'user',
      createdAt: row.created_at,
    },
    expiresAt: row.expires_at,
  };
}

export function deleteSession(db: DatabaseSync, tokenHash: string): void {
  db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash);
}

export function deleteExpiredSessions(db: DatabaseSync, now = new Date()): void {
  db.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(now.toISOString());
}

/** Remove todas as sessões do usuário, opcionalmente preservando uma. */
export function deleteUserSessions(
  db: DatabaseSync,
  userId: string,
  exceptTokenHash?: string,
): void {
  if (exceptTokenHash) {
    db.prepare('DELETE FROM sessions WHERE user_id = ? AND token_hash <> ?').run(
      userId,
      exceptTokenHash,
    );
  } else {
    db.prepare('DELETE FROM sessions WHERE user_id = ?').run(userId);
  }
}
