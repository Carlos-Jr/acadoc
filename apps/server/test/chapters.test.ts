import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Chapter, ChapterSummary } from '@editmytex/shared';

import { createProject, createTestContext, login, type TestContext } from './helpers.js';

interface ChapterList {
  chapters: ChapterSummary[];
}

describe('capítulos: tipo, meta de palavras e notas', () => {
  let context: TestContext;
  let cookie: string;
  let projectId: string;
  let chapterId: string;

  beforeEach(async () => {
    context = await createTestContext();
    ({ cookie } = await login(context.app));
    const project = await createProject(context.app, cookie);
    projectId = project.id;

    const response = await context.app.inject({
      method: 'GET',
      url: `/api/projects/${projectId}/chapters`,
      headers: { cookie },
    });
    chapterId = response.json<ChapterList>().chapters[0]?.id ?? '';
    expect(chapterId).toBeTruthy();
  });

  afterEach(async () => {
    await context.close();
  });

  it('cria capítulos como "chapter" sem meta e sem notas', async () => {
    const response = await context.app.inject({
      method: 'GET',
      url: `/api/projects/${projectId}/chapters/${chapterId}`,
      headers: { cookie },
    });
    const chapter = response.json<{ chapter: Chapter }>().chapter;
    expect(chapter.kind).toBe('chapter');
    expect(chapter.wordGoal).toBeNull();
    expect(chapter.notes).toBe('');
  });

  it('cria apêndice e anexo pelo POST e altera pelo PATCH', async () => {
    const created = await context.app.inject({
      method: 'POST',
      url: `/api/projects/${projectId}/chapters`,
      headers: { cookie },
      payload: { title: 'Questionário', kind: 'appendix' },
    });
    expect(created.statusCode).toBe(201);
    const appendix = created.json<{ chapter: Chapter }>().chapter;
    expect(appendix.kind).toBe('appendix');

    const patched = await context.app.inject({
      method: 'PATCH',
      url: `/api/projects/${projectId}/chapters/${appendix.id}`,
      headers: { cookie },
      payload: { kind: 'annex', wordGoal: 1200, notes: 'Pedir autorização de uso.' },
    });
    expect(patched.statusCode).toBe(200);
    const updated = patched.json<{ chapter: Chapter }>().chapter;
    expect(updated.kind).toBe('annex');
    expect(updated.wordGoal).toBe(1200);
    expect(updated.notes).toBe('Pedir autorização de uso.');

    const list = await context.app.inject({
      method: 'GET',
      url: `/api/projects/${projectId}/chapters`,
      headers: { cookie },
    });
    const summary = list.json<ChapterList>().chapters.find((item) => item.id === appendix.id);
    expect(summary).toMatchObject({ kind: 'annex', wordGoal: 1200, notes: 'Pedir autorização de uso.' });
  });

  it('remove a meta de palavras com null', async () => {
    await context.app.inject({
      method: 'PATCH',
      url: `/api/projects/${projectId}/chapters/${chapterId}`,
      headers: { cookie },
      payload: { wordGoal: 500 },
    });
    const response = await context.app.inject({
      method: 'PATCH',
      url: `/api/projects/${projectId}/chapters/${chapterId}`,
      headers: { cookie },
      payload: { wordGoal: null },
    });
    expect(response.statusCode).toBe(200);
    expect(response.json<{ chapter: Chapter }>().chapter.wordGoal).toBeNull();
  });

  it('rejeita tipo, meta e notas inválidos', async () => {
    const badKind = await context.app.inject({
      method: 'PATCH',
      url: `/api/projects/${projectId}/chapters/${chapterId}`,
      headers: { cookie },
      payload: { kind: 'prefacio' },
    });
    expect(badKind.statusCode).toBe(400);

    const negativeGoal = await context.app.inject({
      method: 'PATCH',
      url: `/api/projects/${projectId}/chapters/${chapterId}`,
      headers: { cookie },
      payload: { wordGoal: -10 },
    });
    expect(negativeGoal.statusCode).toBe(400);

    const longNotes = await context.app.inject({
      method: 'PATCH',
      url: `/api/projects/${projectId}/chapters/${chapterId}`,
      headers: { cookie },
      payload: { notes: 'x'.repeat(20_001) },
    });
    expect(longNotes.statusCode).toBe(400);
  });
});

describe('capítulos: controle otimista do salvamento', () => {
  let context: TestContext;
  let cookie: string;
  let projectId: string;
  let chapterId: string;

  function chapterContent(text: string) {
    return {
      type: 'doc',
      content: [{ type: 'paragraph', content: [{ type: 'text', text }] }],
    };
  }

  async function currentChapter(): Promise<Chapter> {
    const response = await context.app.inject({
      method: 'GET',
      url: `/api/projects/${projectId}/chapters/${chapterId}`,
      headers: { cookie },
    });
    return response.json<{ chapter: Chapter }>().chapter;
  }

  function patchChapter(payload: Record<string, unknown>) {
    return context.app.inject({
      method: 'PATCH',
      url: `/api/projects/${projectId}/chapters/${chapterId}`,
      headers: { cookie },
      payload,
    });
  }

  beforeEach(async () => {
    context = await createTestContext();
    ({ cookie } = await login(context.app));
    const project = await createProject(context.app, cookie);
    projectId = project.id;

    const response = await context.app.inject({
      method: 'GET',
      url: `/api/projects/${projectId}/chapters`,
      headers: { cookie },
    });
    chapterId = response.json<ChapterList>().chapters[0]?.id ?? '';
    expect(chapterId).toBeTruthy();
  });

  afterEach(async () => {
    await context.close();
  });

  it('grava quando a versão de origem é a atual', async () => {
    const base = await currentChapter();

    const response = await patchChapter({
      content: chapterContent('texto novo'),
      baseUpdatedAt: base.updatedAt,
    });

    expect(response.statusCode).toBe(200);
    expect(response.json<{ chapter: Chapter }>().chapter.content.content?.[0]?.content?.[0]?.text)
      .toBe('texto novo');
  });

  it('recusa com 409 quando outra fonte já gravou o capítulo', async () => {
    const base = await currentChapter();

    // Outra fonte (colaborador, outra aba ou a API) grava a versão B.
    const first = await patchChapter({ content: chapterContent('versão B') });
    expect(first.statusCode).toBe(200);

    // A sessão que ainda tinha a versão A tenta salvar por cima.
    const stale = await patchChapter({
      content: chapterContent('versão A'),
      baseUpdatedAt: base.updatedAt,
    });

    expect(stale.statusCode).toBe(409);
    const body = stale.json<{ error: string; message: string; chapter: Chapter }>();
    expect(body.error).toBe('conflict');
    expect(body.message).toMatch(/alterado em outro lugar/i);
    // O corpo traz a versão atual, sem sobrescrever o texto de B.
    expect(body.chapter.updatedAt).toBe(
      (await currentChapter()).updatedAt,
    );
    expect(body.chapter.content.content?.[0]?.content?.[0]?.text).toBe('versão B');

    const saved = await currentChapter();
    expect(saved.content.content?.[0]?.content?.[0]?.text).toBe('versão B');
  });

  it('aceita PATCH sem baseUpdatedAt (compatibilidade)', async () => {
    const response = await patchChapter({ content: chapterContent('sem controle') });
    expect(response.statusCode).toBe(200);
    expect(response.json<{ chapter: Chapter }>().chapter.content.content?.[0]?.content?.[0]?.text)
      .toBe('sem controle');
  });

  it('não considera conflito a mesma data escrita em outro fuso', async () => {
    const base = await currentChapter();
    const sameInstant = new Date(base.updatedAt).toISOString().replace('Z', '+00:00');

    const response = await patchChapter({
      content: chapterContent('mesma versão'),
      baseUpdatedAt: sameInstant,
    });

    expect(response.statusCode).toBe(200);
  });
});
