import type { DatabaseSync } from 'node:sqlite';
import type { WritingDay } from '@editmytex/shared';

/** Soma o saldo de palavras do usuário no dia (pode ser negativo). */
export function addWritingDelta(
  db: DatabaseSync,
  input: { projectId: string; userId: string; date: string; delta: number },
): void {
  if (input.delta === 0) return;
  db.prepare(
    `INSERT INTO writing_days (project_id, user_id, date, words)
     VALUES (?, ?, ?, ?)
     ON CONFLICT (project_id, user_id, date) DO UPDATE SET words = words + excluded.words`,
  ).run(input.projectId, input.userId, input.date, input.delta);
}

/** Dias com saldo registrado desde `since` (inclusive), em ordem crescente. */
export function listWritingDays(
  db: DatabaseSync,
  projectId: string,
  userId: string,
  since: string,
): WritingDay[] {
  const rows = db
    .prepare(
      `SELECT date, words FROM writing_days
        WHERE project_id = ? AND user_id = ? AND date >= ?
        ORDER BY date ASC`,
    )
    .all(projectId, userId, since) as unknown as { date: string; words: number }[];
  return rows.map((row) => ({ date: row.date, words: Number(row.words) }));
}

export function getDailyGoal(
  db: DatabaseSync,
  projectId: string,
  userId: string,
): number | null {
  const row = db
    .prepare(
      'SELECT daily_goal FROM writing_goals WHERE project_id = ? AND user_id = ?',
    )
    .get(projectId, userId) as { daily_goal: number | null } | undefined;
  return row?.daily_goal === null || row?.daily_goal === undefined
    ? null
    : Number(row.daily_goal);
}

export function setDailyGoal(
  db: DatabaseSync,
  projectId: string,
  userId: string,
  goal: number | null,
): void {
  if (goal === null) {
    db.prepare('DELETE FROM writing_goals WHERE project_id = ? AND user_id = ?').run(
      projectId,
      userId,
    );
    return;
  }

  db.prepare(
    `INSERT INTO writing_goals (project_id, user_id, daily_goal)
     VALUES (?, ?, ?)
     ON CONFLICT (project_id, user_id) DO UPDATE SET daily_goal = excluded.daily_goal`,
  ).run(projectId, userId, goal);
}
