import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ChapterContent, ChapterSummary, ProjectCommit } from '@editmytex/shared';

import { createProject, createTestContext, delay, login, type TestContext } from './helpers.js';
import { compileProject } from '../src/compiler/index.js';

vi.mock('../src/compiler/index.js', () => ({
  compileProject: vi.fn(),
}));

const compileMock = vi.mocked(compileProject);

function docWithText(text: string): ChapterContent {
  return {
    type: 'doc',
    content: [
      { type: 'heading', attrs: { level: 1 }, content: [{ type: 'text', text: 'Capítulo' }] },
      { type: 'paragraph', content: [{ type: 'text', text }] },
    ],
  };
}

describe('histórico na compilação', () => {
  let context: TestContext;

  beforeEach(async () => {
    context = await createTestContext();
    compileMock.mockReset();
    compileMock.mockResolvedValue({ ok: true, pdfPath: '/tmp/editmytex-teste.pdf' });
  });

  afterEach(async () => {
    compileMock.mockReset();
    await context.close();
  });

  it('cria um ponto "compile" antes de gerar o PDF', async () => {
    const { cookie } = await login(context.app);
    const project = await createProject(context.app, cookie);

    const chapters = await context.app.inject({
      method: 'GET',
      url: `/api/projects/${project.id}/chapters`,
      headers: { cookie },
    });
    const [first] = chapters.json<{ chapters: ChapterSummary[] }>().chapters;
    expect(first).toBeDefined();

    const base = await context.app.inject({
      method: 'POST',
      url: `/api/projects/${project.id}/commits`,
      headers: { cookie },
      payload: { trigger: 'manual', label: 'Base' },
    });
    expect(base.statusCode).toBe(201);

    const patch = await context.app.inject({
      method: 'PATCH',
      url: `/api/projects/${project.id}/chapters/${first!.id}`,
      headers: { cookie },
      payload: { content: docWithText('texto antes da compilação') },
    });
    expect(patch.statusCode).toBe(200);

    const compile = await context.app.inject({
      method: 'POST',
      url: `/api/projects/${project.id}/compile`,
      headers: { cookie },
    });
    expect(compile.statusCode).toBe(202);

    await delay(20);

    const list = await context.app.inject({
      method: 'GET',
      url: `/api/projects/${project.id}/commits`,
      headers: { cookie },
    });
    const commits = list.json<{ commits: ProjectCommit[] }>().commits;
    expect(commits[0]?.trigger).toBe('compile');
    expect(commits[0]?.changes.some((change) => change.chapterId === first!.id)).toBe(
      true,
    );

    // Sem mudanças, a compilação seguinte não cria outro ponto.
    const again = await context.app.inject({
      method: 'POST',
      url: `/api/projects/${project.id}/compile`,
      headers: { cookie },
    });
    expect(again.statusCode).toBe(202);
    await delay(20);

    const after = await context.app.inject({
      method: 'GET',
      url: `/api/projects/${project.id}/commits`,
      headers: { cookie },
    });
    expect(after.json<{ commits: ProjectCommit[] }>().commits).toHaveLength(2);
  });
});
