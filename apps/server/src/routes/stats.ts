import type { DatabaseSync } from 'node:sqlite';
import type { FastifyInstance } from 'fastify';
import type { WritingDay, WritingStats } from '@editmytex/shared';

import type { Guards } from '../auth/guard.js';
import { projectWordCount } from '../db/chapters.js';
import { getDailyGoal, listWritingDays, setDailyGoal } from '../db/stats.js';
import { writingGoalSchema } from '../http/schemas.js';
import { parseInput } from '../http/validation.js';
import { daysAgo, isoDate, previousDate } from '../utils/dates.js';
import { currentUser, loadProjectForUser } from './helpers.js';
import { t } from '@editmytex/shared';

/** Janela exibida no histórico de escrita. */
export const WRITING_HISTORY_DAYS = 90;

/**
 * Dias consecutivos com saldo positivo, contando de hoje (ou de ontem, quando
 * hoje ainda não teve escrita).
 */
export function calculateStreak(days: WritingDay[], today = isoDate()): number {
  const balances = new Map(days.map((day) => [day.date, day.words]));
  let cursor = (balances.get(today) ?? 0) > 0 ? today : previousDate(today);

  let streak = 0;
  while ((balances.get(cursor) ?? 0) > 0) {
    streak += 1;
    cursor = previousDate(cursor);
  }
  return streak;
}

export interface StatsRoutesDeps {
  db: DatabaseSync;
  guards: Guards;
}

export function registerStatsRoutes(app: FastifyInstance, deps: StatsRoutesDeps): void {
  const { db, guards } = deps;
  const authenticated = { preHandler: guards.requireUser };

  function buildStats(projectId: string, userId: string): WritingStats {
    const days = listWritingDays(db, projectId, userId, daysAgo(WRITING_HISTORY_DAYS - 1));
    return {
      totalWords: projectWordCount(db, projectId),
      days: days.filter((day) => day.words !== 0),
      streak: calculateStreak(days),
      dailyGoal: getDailyGoal(db, projectId, userId),
    };
  }

  app.get('/api/projects/:id/stats', authenticated, async (request) => {
    const user = currentUser(request);
    const { id } = request.params as { id: string };
    const { project } = loadProjectForUser(db, id, user);
    return { stats: buildStats(project.id, user.id) };
  });

  app.put('/api/projects/:id/stats/goal', authenticated, async (request) => {
    const user = currentUser(request);
    const { id } = request.params as { id: string };
    const { project } = loadProjectForUser(db, id, user, 'editor');
    const body = parseInput(writingGoalSchema, request.body, t('Meta diária inválida.'));

    setDailyGoal(db, project.id, user.id, body.dailyGoal);
    return { stats: buildStats(project.id, user.id) };
  });
}
