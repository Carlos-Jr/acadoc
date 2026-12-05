import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { ChapterContent, ChapterSummary, WritingStats } from '@editmytex/shared';

import { addWritingDelta } from '../src/db/stats.js';
import { calculateStreak, WRITING_HISTORY_DAYS } from '../src/routes/stats.js';
import { daysAgo } from '../src/utils/dates.js';
import {
  createProject,
  createTestContext,
  createUserViaAdmin,
  login,
  loginAs,
  type TestContext,
} from './helpers.js';

function paragraphDoc(text: string): ChapterContent {
  return {
    type: 'doc',
    content: [{ type: 'paragraph', content: [{ type: 'text', text }] }],
  };
}

function words(count: number): string {
  return Array.from({ length: count }, (_, index) => `palavra${index}`).join(' ');
}

describe('estatísticas de escrita', () => {
  let context: TestContext;
  let cookie: string;
  let projectId: string;
  let chapterId: string;

  beforeEach(async () => {
    context = await createTestContext();
    ({ cookie } = await login(context.app));
    const project = await createProject(context.app, cookie);
    projectId = project.id;

    const chapters = await context.app.inject({
      method: 'GET',
      url: `/api/projects/${projectId}/chapters`,
      headers: { cookie },
    });
    const list = chapters.json<{ chapters: ChapterSummary[] }>().chapters;
    // Deixa só o primeiro capítulo para facilitar a conta de palavras.
    for (const chapter of list.slice(1)) {
      await context.app.inject({
        method: 'DELETE',
        url: `/api/projects/${projectId}/chapters/${chapter.id}`,
        headers: { cookie },
      });
    }
    chapterId = list[0]?.id ?? '';
    expect(chapterId).toBeTruthy();
  });

  afterEach(async () => {
    await context.close();
  });

  async function patchContent(content: ChapterContent) {
    return context.app.inject({
      method: 'PATCH',
      url: `/api/projects/${projectId}/chapters/${chapterId}`,
      headers: { cookie },
      payload: { content },
    });
  }

  async function stats(): Promise<WritingStats> {
    const response = await context.app.inject({
      method: 'GET',
      url: `/api/projects/${projectId}/stats`,
      headers: { cookie },
    });
    expect(response.statusCode).toBe(200);
    return response.json<{ stats: WritingStats }>().stats;
  }

  it('conta as palavras dos capítulos incluídos e ignora os nós hint', async () => {
    await patchContent(paragraphDoc(words(30)));
    const before = await stats();
    expect(before.totalWords).toBe(30);

    // Dica de escrita não conta como texto do documento.
    await patchContent({
      type: 'doc',
      content: [
        { type: 'paragraph', content: [{ type: 'text', text: 'três palavras aqui' }] },
        { type: 'hint', attrs: { text: words(200) } },
      ],
    });
    const after = await stats();
    expect(after.totalWords).toBe(3);
  });

  it('registra o saldo diário a cada PATCH de conteúdo', async () => {
    const initial = await stats();
    await patchContent(paragraphDoc(words(20)));
    const first = await stats();
    const today = first.days[0];
    expect(today).toBeDefined();
    expect(today?.words).toBe(20 - initial.totalWords);

    await patchContent(paragraphDoc(words(25)));
    const second = await stats();
    expect(second.totalWords).toBe(25);
    const day = second.days.find((item) => item.date === today?.date);
    expect(day).toBeDefined();
    expect(day?.words).toBe(20 - initial.totalWords + 5);
    expect(second.days).toHaveLength(1);
  });

  it('não registra nada quando o conteúdo não muda', async () => {
    const content = paragraphDoc(words(10));
    await patchContent(content);
    const first = await stats();
    const day = first.days[0];

    await patchContent(content);
    const second = await stats();
    expect(second.days[0]?.words).toBe(day?.words);
  });

  it('exclui capítulos não incluídos do total', async () => {
    await patchContent(paragraphDoc(words(15)));
    await context.app.inject({
      method: 'PATCH',
      url: `/api/projects/${projectId}/chapters/${chapterId}`,
      headers: { cookie },
      payload: { included: false },
    });
    expect((await stats()).totalWords).toBe(0);
  });

  it('calcula dias consecutivos de escrita', async () => {
    const userId = (
      context.db.prepare("SELECT id FROM users WHERE username = 'admin'").get() as {
        id: string;
      }
    ).id;
    addWritingDelta(context.db, { projectId, userId, date: daysAgo(2), delta: 10 });
    addWritingDelta(context.db, { projectId, userId, date: daysAgo(1), delta: 10 });
    addWritingDelta(context.db, { projectId, userId, date: daysAgo(0), delta: 10 });

    let result = await stats();
    expect(result.streak).toBe(3);

    // Dias sem saldo quebram a sequência.
    const days = result.days.concat({ date: daysAgo(5), words: 10 });
    expect(calculateStreak(days)).toBe(3);

    const gap = daysAgo(0);
    expect(calculateStreak([{ date: gap, words: 0 }])).toBe(0);
  });

  it('devolve no máximo 90 dias de histórico', async () => {
    const userId = (
      context.db.prepare("SELECT id FROM users WHERE username = 'admin'").get() as {
        id: string;
      }
    ).id;
    addWritingDelta(context.db, {
      projectId,
      userId,
      date: daysAgo(WRITING_HISTORY_DAYS),
      delta: 10,
    });
    addWritingDelta(context.db, {
      projectId,
      userId,
      date: daysAgo(WRITING_HISTORY_DAYS - 1),
      delta: 10,
    });

    const result = await stats();
    expect(result.days.map((item) => item.date)).toEqual([
      daysAgo(WRITING_HISTORY_DAYS - 1),
    ]);
  });

  it('guarda a meta diária do usuário no projeto', async () => {
    const updated = await context.app.inject({
      method: 'PUT',
      url: `/api/projects/${projectId}/stats/goal`,
      headers: { cookie },
      payload: { dailyGoal: 500 },
    });
    expect(updated.statusCode).toBe(200);
    expect(updated.json<{ stats: WritingStats }>().stats.dailyGoal).toBe(500);

    const cleared = await context.app.inject({
      method: 'PUT',
      url: `/api/projects/${projectId}/stats/goal`,
      headers: { cookie },
      payload: { dailyGoal: null },
    });
    expect(cleared.json<{ stats: WritingStats }>().stats.dailyGoal).toBeNull();

    const invalid = await context.app.inject({
      method: 'PUT',
      url: `/api/projects/${projectId}/stats/goal`,
      headers: { cookie },
      payload: { dailyGoal: -5 },
    });
    expect(invalid.statusCode).toBe(400);
  });

  it('mantém metas separadas por usuário', async () => {
    const { cookie: adminCookie } = await login(context.app);
    await createUserViaAdmin(context.app, adminCookie, {
      username: 'maria',
      password: 'senha1234',
      displayName: 'Maria',
    });
    const mariaCookie = await loginAs(context.app, 'maria', 'senha1234');
    const add = await context.app.inject({
      method: 'POST',
      url: `/api/projects/${projectId}/members`,
      headers: { cookie },
      payload: { username: 'maria', role: 'editor' },
    });
    expect(add.statusCode).toBe(201);

    await context.app.inject({
      method: 'PUT',
      url: `/api/projects/${projectId}/stats/goal`,
      headers: { cookie },
      payload: { dailyGoal: 500 },
    });
    await context.app.inject({
      method: 'PUT',
      url: `/api/projects/${projectId}/stats/goal`,
      headers: { cookie: mariaCookie },
      payload: { dailyGoal: 200 },
    });

    const mine = await stats();
    expect(mine.dailyGoal).toBe(500);

    const maria = await context.app.inject({
      method: 'GET',
      url: `/api/projects/${projectId}/stats`,
      headers: { cookie: mariaCookie },
    });
    expect(maria.json<{ stats: WritingStats }>().stats.dailyGoal).toBe(200);
  });
});
