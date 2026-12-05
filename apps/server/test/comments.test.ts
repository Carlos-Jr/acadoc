import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Comment, Project } from '@editmytex/shared';

import {
  createProject,
  createTestContext,
  createUserViaAdmin,
  login,
  loginAs,
  type TestContext,
} from './helpers.js';

describe('comentários de revisão', () => {
  let context: TestContext;
  let ownerCookie: string;
  let reviewerCookie: string;
  let reviewerId: string;
  let project: Project;
  let chapterId: string;

  beforeEach(async () => {
    context = await createTestContext();
    const { cookie: adminCookie } = await login(context.app);
    await createUserViaAdmin(context.app, adminCookie, {
      username: 'rita',
      password: 'senha1234',
      displayName: 'Rita Revisora',
    });
    const rita = context.db
      .prepare("SELECT id FROM users WHERE username = 'rita'")
      .get() as { id: string };
    reviewerId = rita.id;
    reviewerCookie = await loginAs(context.app, 'rita', 'senha1234');
    ({ cookie: ownerCookie } = await login(context.app));

    project = await createProject(context.app, ownerCookie);
    const add = await context.app.inject({
      method: 'POST',
      url: `/api/projects/${project.id}/members`,
      headers: { cookie: ownerCookie },
      payload: { username: 'rita', role: 'reviewer' },
    });
    expect(add.statusCode).toBe(201);

    const chapters = await context.app.inject({
      method: 'GET',
      url: `/api/projects/${project.id}/chapters`,
      headers: { cookie: ownerCookie },
    });
    chapterId = chapters.json<{ chapters: { id: string }[] }>().chapters[0]?.id ?? '';
  });

  afterEach(async () => {
    await context.close();
  });

  async function createComment(cookie: string, body = 'Falta citar a fonte.') {
    return context.app.inject({
      method: 'POST',
      url: `/api/projects/${project.id}/comments`,
      headers: { cookie },
      payload: {
        chapterId,
        anchor: { quote: 'método proposto', prefix: 'No ', suffix: ' desta pesquisa' },
        body,
      },
    });
  }

  it('cria comentário com âncora de texto e filtra por capítulo', async () => {
    const response = await createComment(reviewerCookie);
    expect(response.statusCode).toBe(201);
    const comment = response.json<{ comment: Comment }>().comment;
    expect(comment).toMatchObject({
      projectId: project.id,
      chapterId,
      authorId: reviewerId,
      authorName: 'Rita Revisora',
      body: 'Falta citar a fonte.',
      resolved: false,
    });
    expect(comment.anchor).toEqual({
      quote: 'método proposto',
      prefix: 'No ',
      suffix: ' desta pesquisa',
    });
    expect(comment.replies).toEqual([]);

    const list = await context.app.inject({
      method: 'GET',
      url: `/api/projects/${project.id}/comments?chapterId=${chapterId}`,
      headers: { cookie: ownerCookie },
    });
    expect(list.statusCode).toBe(200);
    expect(list.json<{ comments: Comment[] }>().comments).toHaveLength(1);

    const empty = await context.app.inject({
      method: 'GET',
      url: `/api/projects/${project.id}/comments?chapterId=outro`,
      headers: { cookie: ownerCookie },
    });
    expect(empty.json<{ comments: Comment[] }>().comments).toHaveLength(0);
  });

  it('valida capítulo, trecho e corpo do comentário', async () => {
    const badChapter = await context.app.inject({
      method: 'POST',
      url: `/api/projects/${project.id}/comments`,
      headers: { cookie: reviewerCookie },
      payload: {
        chapterId: 'inexistente',
        anchor: { quote: 'x', prefix: '', suffix: '' },
        body: 'Comentário',
      },
    });
    expect(badChapter.statusCode).toBe(404);

    const emptyQuote = await context.app.inject({
      method: 'POST',
      url: `/api/projects/${project.id}/comments`,
      headers: { cookie: reviewerCookie },
      payload: {
        chapterId,
        anchor: { quote: '   ', prefix: '', suffix: '' },
        body: 'Comentário',
      },
    });
    expect(emptyQuote.statusCode).toBe(400);

    const emptyBody = await context.app.inject({
      method: 'POST',
      url: `/api/projects/${project.id}/comments`,
      headers: { cookie: reviewerCookie },
      payload: {
        chapterId,
        anchor: { quote: 'trecho', prefix: '', suffix: '' },
        body: ' ',
      },
    });
    expect(emptyBody.statusCode).toBe(400);
  });

  it('responde comentários e devolve a lista atualizada', async () => {
    const created = await createComment(reviewerCookie);
    const commentId = created.json<{ comment: Comment }>().comment.id;

    const first = await context.app.inject({
      method: 'POST',
      url: `/api/projects/${project.id}/comments/${commentId}/replies`,
      headers: { cookie: ownerCookie },
      payload: { body: 'Vou incluir a citação.' },
    });
    expect(first.statusCode).toBe(201);
    expect(first.json<{ comment: Comment }>().comment.replies).toHaveLength(1);

    const second = await context.app.inject({
      method: 'POST',
      url: `/api/projects/${project.id}/comments/${commentId}/replies`,
      headers: { cookie: reviewerCookie },
      payload: { body: 'Obrigada.' },
    });
    expect(second.statusCode).toBe(201);
    const replies = second.json<{ comment: Comment }>().comment.replies;
    expect(replies.map((reply) => reply.body)).toEqual([
      'Vou incluir a citação.',
      'Obrigada.',
    ]);
    expect(replies.map((reply) => reply.authorName)).toEqual([
      'Administrador',
      'Rita Revisora',
    ]);
  });

  it('só o autor edita o texto; resolver é permitido a qualquer participante', async () => {
    const created = await createComment(reviewerCookie);
    const commentId = created.json<{ comment: Comment }>().comment.id;

    const byOther = await context.app.inject({
      method: 'PATCH',
      url: `/api/projects/${project.id}/comments/${commentId}`,
      headers: { cookie: ownerCookie },
      payload: { body: 'Texto trocado' },
    });
    expect(byOther.statusCode).toBe(403);

    const resolve = await context.app.inject({
      method: 'PATCH',
      url: `/api/projects/${project.id}/comments/${commentId}`,
      headers: { cookie: ownerCookie },
      payload: { resolved: true },
    });
    expect(resolve.statusCode).toBe(200);
    expect(resolve.json<{ comment: Comment }>().comment.resolved).toBe(true);

    const byAuthor = await context.app.inject({
      method: 'PATCH',
      url: `/api/projects/${project.id}/comments/${commentId}`,
      headers: { cookie: reviewerCookie },
      payload: { body: 'Falta citar a fonte (ABNT).' },
    });
    expect(byAuthor.statusCode).toBe(200);
    expect(byAuthor.json<{ comment: Comment }>().comment.body).toBe(
      'Falta citar a fonte (ABNT).',
    );
  });

  it('exclui comentário apenas pelo autor ou pelo dono', async () => {
    const created = await createComment(reviewerCookie);
    const commentId = created.json<{ comment: Comment }>().comment.id;

    const { cookie: adminCookie } = await login(context.app);
    await createUserViaAdmin(context.app, adminCookie, {
      username: 'eduardo',
      password: 'senha1234',
      displayName: 'Eduardo Editor',
    });
    const eduardoCookie = await loginAs(context.app, 'eduardo', 'senha1234');
    const addEditor = await context.app.inject({
      method: 'POST',
      url: `/api/projects/${project.id}/members`,
      headers: { cookie: ownerCookie },
      payload: { username: 'eduardo', role: 'editor' },
    });
    expect(addEditor.statusCode).toBe(201);

    const removedByEditor = await context.app.inject({
      method: 'DELETE',
      url: `/api/projects/${project.id}/comments/${commentId}`,
      headers: { cookie: eduardoCookie },
    });
    expect(removedByEditor.statusCode).toBe(403);

    const removedByOwner = await context.app.inject({
      method: 'DELETE',
      url: `/api/projects/${project.id}/comments/${commentId}`,
      headers: { cookie: ownerCookie },
    });
    expect(removedByOwner.statusCode).toBe(204);

    const list = await context.app.inject({
      method: 'GET',
      url: `/api/projects/${project.id}/comments`,
      headers: { cookie: ownerCookie },
    });
    expect(list.json<{ comments: Comment[] }>().comments).toHaveLength(0);
  });

  it('exclui comentário pelo próprio autor', async () => {
    const created = await createComment(reviewerCookie);
    const commentId = created.json<{ comment: Comment }>().comment.id;

    const removed = await context.app.inject({
      method: 'DELETE',
      url: `/api/projects/${project.id}/comments/${commentId}`,
      headers: { cookie: reviewerCookie },
    });
    expect(removed.statusCode).toBe(204);
  });
});
