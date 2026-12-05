import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Chapter, Project, ProjectMember, ProjectSummary } from '@editmytex/shared';

import {
  PNG_1X1,
  buildMultipart,
  createProject,
  createTestContext,
  createUserViaAdmin,
  delay,
  login,
  loginAs,
  type TestContext,
} from './helpers.js';

type Role = 'owner' | 'editor' | 'reviewer' | 'outsider';

interface Actors {
  owner: { cookie: string; userId: string };
  editor: { cookie: string; userId: string };
  reviewer: { cookie: string; userId: string };
  outsider: { cookie: string; userId: string };
}

describe('compartilhamento e permissões por papel', () => {
  let context: TestContext;
  let actors: Actors;
  let project: Project;
  let chapterId: string;

  async function createActor(
    adminCookie: string,
    username: string,
  ): Promise<{ cookie: string; userId: string }> {
    const user = await createUserViaAdmin(context.app, adminCookie, {
      username,
      password: 'senha1234',
      displayName: username,
    });
    const cookie = await loginAs(context.app, username, 'senha1234');
    return { cookie, userId: user.id };
  }

  function as(role: Role) {
    return actors[role].cookie;
  }

  async function send(
    role: Role,
    method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE',
    url: string,
    payload?: unknown,
  ) {
    return context.app.inject({
      method,
      url,
      headers: { cookie: as(role) },
      ...(payload === undefined ? {} : { payload: payload as Record<string, unknown> }),
    });
  }

  async function createChapter(title = 'Apêndice A'): Promise<string> {
    const response = await context.app.inject({
      method: 'POST',
      url: `/api/projects/${project.id}/chapters`,
      headers: { cookie: as('owner') },
      payload: { title, kind: 'appendix' },
    });
    expect(response.statusCode).toBe(201);
    return response.json<{ chapter: Chapter }>().chapter.id;
  }

  async function createAcronym(key = 'LLM'): Promise<string> {
    const response = await context.app.inject({
      method: 'POST',
      url: `/api/projects/${project.id}/acronyms`,
      headers: { cookie: as('owner') },
      payload: { key, long: 'Large Language Model' },
    });
    expect(response.statusCode).toBe(201);
    return response.json<{ acronym: { id: string } }>().acronym.id;
  }

  async function createBibEntry(key = 'vaswani2017'): Promise<string> {
    const response = await context.app.inject({
      method: 'POST',
      url: `/api/projects/${project.id}/bib`,
      headers: { cookie: as('owner') },
      payload: {
        key,
        type: 'inproceedings',
        fields: { title: 'Attention is all you need', year: '2017' },
      },
    });
    expect(response.statusCode).toBe(201);
    return response.json<{ entry: { id: string } }>().entry.id;
  }

  async function uploadImage(): Promise<string> {
    const multipart = buildMultipart({
      filename: 'arquitetura.png',
      contentType: 'image/png',
      data: PNG_1X1,
    });
    const response = await context.app.inject({
      method: 'POST',
      url: `/api/projects/${project.id}/images`,
      headers: { cookie: as('owner'), ...multipart.headers },
      payload: multipart.payload,
    });
    expect(response.statusCode).toBe(201);
    return response.json<{ image: { id: string } }>().image.id;
  }

  beforeEach(async () => {
    context = await createTestContext({ PANDOC_BIN: '/bin/false' });
    const { cookie: adminCookie } = await login(context.app);

    actors = {
      owner: await createActor(adminCookie, 'maria'),
      editor: await createActor(adminCookie, 'eduardo'),
      reviewer: await createActor(adminCookie, 'rita'),
      outsider: await createActor(adminCookie, 'tomaz'),
    };

    project = await createProject(context.app, as('owner'), {
      title: 'Dissertação da Maria',
      template: 'dissertacao',
    });

    const addEditor = await context.app.inject({
      method: 'POST',
      url: `/api/projects/${project.id}/members`,
      headers: { cookie: as('owner') },
      payload: { username: 'eduardo', role: 'editor' },
    });
    expect(addEditor.statusCode).toBe(201);

    const addReviewer = await context.app.inject({
      method: 'POST',
      url: `/api/projects/${project.id}/members`,
      headers: { cookie: as('owner') },
      payload: { username: 'rita', role: 'reviewer' },
    });
    expect(addReviewer.statusCode).toBe(201);

    const chapters = await context.app.inject({
      method: 'GET',
      url: `/api/projects/${project.id}/chapters`,
      headers: { cookie: as('owner') },
    });
    chapterId = chapters.json<{ chapters: { id: string }[] }>().chapters[0]?.id ?? '';
    expect(chapterId).toBeTruthy();
  });

  afterEach(async () => {
    await context.close();
  });

  it('lista os projetos compartilhados com papel e nome do dono', async () => {
    for (const role of ['editor', 'reviewer'] as const) {
      const response = await send(role, 'GET', '/api/projects');
      expect(response.statusCode).toBe(200);
      const projects = response.json<{ projects: ProjectSummary[] }>().projects;
      expect(projects).toHaveLength(1);
      expect(projects[0]).toMatchObject({
        id: project.id,
        role,
        ownerName: 'maria',
      });
    }

    const stranger = await send('outsider', 'GET', '/api/projects');
    expect(stranger.json<{ projects: ProjectSummary[] }>().projects).toHaveLength(0);

    const ownerView = await send('owner', 'GET', `/api/projects/${project.id}`);
    expect(ownerView.json<{ project: Project }>().project.role).toBe('owner');
  });

  it('lista os membros incluindo o dono e permite trocar o papel', async () => {
    const response = await send('reviewer', 'GET', `/api/projects/${project.id}/members`);
    expect(response.statusCode).toBe(200);
    const members = response.json<{ members: ProjectMember[] }>().members;
    expect(members).toHaveLength(3);
    expect(members[0]).toMatchObject({ username: 'maria', role: 'owner' });
    expect(members.map((member) => member.role).sort()).toEqual([
      'editor',
      'owner',
      'reviewer',
    ]);

    const promoted = await send(
      'owner',
      'PATCH',
      `/api/projects/${project.id}/members/${actors.reviewer.userId}`,
      { role: 'editor' },
    );
    expect(promoted.statusCode).toBe(200);
    expect(promoted.json<{ member: ProjectMember }>().member.role).toBe('editor');

    // Agora com papel de editor, a escrita de conteúdo é permitida.
    const write = await send('reviewer', 'POST', `/api/projects/${project.id}/chapters`, {
      title: 'Capítulo novo',
    });
    expect(write.statusCode).toBe(201);

    const removed = await send(
      'owner',
      'DELETE',
      `/api/projects/${project.id}/members/${actors.editor.userId}`,
    );
    expect(removed.statusCode).toBe(204);

    const afterRemoval = await send('editor', 'GET', `/api/projects/${project.id}`);
    expect(afterRemoval.statusCode).toBe(404);
  });

  it('reviewer lê e comenta, mas recebe 403 em qualquer escrita', async () => {
    // Leitura liberada.
    const reads: Array<[string, string]> = [
      ['GET', `/api/projects/${project.id}`],
      ['GET', `/api/projects/${project.id}/chapters`],
      ['GET', `/api/projects/${project.id}/chapters/${chapterId}`],
      ['GET', `/api/projects/${project.id}/commits`],
      ['GET', `/api/projects/${project.id}/images`],
      ['GET', `/api/projects/${project.id}/bib`],
      ['GET', `/api/projects/${project.id}/bib/export`],
      ['GET', `/api/projects/${project.id}/acronyms`],
      ['GET', `/api/projects/${project.id}/members`],
      ['GET', `/api/projects/${project.id}/stats`],
      ['GET', `/api/projects/${project.id}/comments`],
    ];
    for (const [method, url] of reads) {
      const response = await send('reviewer', method as 'GET', url);
      expect(response.statusCode, `${method} ${url}`).toBe(200);
    }

    const acronymId = await createAcronym();
    const bibId = await createBibEntry();
    const imageId = await uploadImage();
    const commit = await send('owner', 'POST', `/api/projects/${project.id}/commits`, {
      trigger: 'manual',
      label: 'Base',
    });
    const commitId = commit.json<{ commit: { id: string } }>().commit.id;

    // Escrita negada.
    const writes: Array<[string, string, unknown?]> = [
      ['PATCH', `/api/projects/${project.id}`, { title: 'Outro título' }],
      ['PUT', `/api/projects/${project.id}/settings`, {}],
      ['POST', `/api/projects/${project.id}/chapters`, { title: 'Novo' }],
      [
        'PATCH',
        `/api/projects/${project.id}/chapters/${chapterId}`,
        { content: { type: 'doc', content: [{ type: 'paragraph' }] } },
      ],
      ['PUT', `/api/projects/${project.id}/chapters/order`, { ids: [chapterId] }],
      ['POST', `/api/projects/${project.id}/commits`, { trigger: 'manual' }],
      ['PATCH', `/api/projects/${project.id}/commits/${commitId}`, { label: 'Outro' }],
      ['POST', `/api/projects/${project.id}/commits/${commitId}/restore`, {}],
      ['POST', `/api/projects/${project.id}/acronyms`, { key: 'IA', long: 'Inteligência Artificial' }],
      ['PATCH', `/api/projects/${project.id}/acronyms/${acronymId}`, { long: 'Outra' }],
      ['DELETE', `/api/projects/${project.id}/acronyms/${acronymId}`],
      ['POST', `/api/projects/${project.id}/bib`, { key: 'x', type: 'misc', fields: {} }],
      ['PATCH', `/api/projects/${project.id}/bib/${bibId}`, { key: 'y' }],
      ['DELETE', `/api/projects/${project.id}/bib/${bibId}`],
      ['POST', `/api/projects/${project.id}/bib/import`, { bibtex: '@misc{a,}' }],
      ['PATCH', `/api/projects/${project.id}/images/${imageId}`, { filename: 'outro.png' }],
      ['DELETE', `/api/projects/${project.id}/images/${imageId}`],
      ['POST', `/api/projects/${project.id}/duplicate`],
      ['PUT', `/api/projects/${project.id}/stats/goal`, { dailyGoal: 500 }],
      ['POST', `/api/projects/${project.id}/members`, { username: 'tomaz', role: 'reviewer' }],
      ['DELETE', `/api/projects/${project.id}/members/${actors.editor.userId}`],
      ['DELETE', `/api/projects/${project.id}`],
    ];
    for (const [method, url, payload] of writes) {
      const response = await send('reviewer', method as 'PATCH', url, payload);
      expect(response.statusCode, `${method} ${url}`).toBe(403);
    }

    // Comentários são a exceção: o reviewer pode criar, responder e resolver.
    const comment = await send('reviewer', 'POST', `/api/projects/${project.id}/comments`, {
      chapterId,
      anchor: { quote: 'trecho', prefix: 'antes ', suffix: ' depois' },
      body: 'Aqui precisa de citação.',
    });
    expect(comment.statusCode).toBe(201);
    const commentId = comment.json<{ comment: { id: string } }>().comment.id;

    const reply = await send(
      'reviewer',
      'POST',
      `/api/projects/${project.id}/comments/${commentId}/replies`,
      { body: 'Concordo.' },
    );
    expect(reply.statusCode).toBe(201);
    expect(reply.json<{ comment: { replies: unknown[] } }>().comment.replies).toHaveLength(1);

    const resolved = await send(
      'reviewer',
      'PATCH',
      `/api/projects/${project.id}/comments/${commentId}`,
      { resolved: true },
    );
    expect(resolved.statusCode).toBe(200);
    expect(resolved.json<{ comment: { resolved: boolean } }>().comment.resolved).toBe(true);
  });

  it('editor edita o conteúdo, mas não gerencia membros nem exclui o projeto', async () => {
    const create = await send('editor', 'POST', `/api/projects/${project.id}/chapters`, {
      title: 'Capítulo do orientando',
    });
    expect(create.statusCode).toBe(201);
    const newChapterId = create.json<{ chapter: Chapter }>().chapter.id;

    const patch = await send('editor', 'PATCH', `/api/projects/${project.id}/chapters/${newChapterId}`, {
      content: { type: 'doc', content: [{ type: 'paragraph' }] },
      kind: 'annex',
      wordGoal: 200,
      notes: 'Revisar com o orientador.',
    });
    expect(patch.statusCode).toBe(200);

    const settings = await send('editor', 'PUT', `/api/projects/${project.id}/settings`, {
      fontSize: 11,
    });
    expect(settings.statusCode).toBe(200);
    expect(
      settings.json<{ project: Project }>().project.settings.fontSize,
    ).toBe(11);
    // Campos não enviados continuam válidos (merge com os padrões).
    expect(
      settings.json<{ project: Project }>().project.settings.pretextual,
    ).toBeDefined();

    const imageId = await uploadImage();
    const imagePatch = await send(
      'editor',
      'PATCH',
      `/api/projects/${project.id}/images/${imageId}`,
      { defaultCaption: 'Arquitetura proposta' },
    );
    expect(imagePatch.statusCode).toBe(200);

    const acronym = await send('editor', 'POST', `/api/projects/${project.id}/acronyms`, {
      key: 'PDF',
      long: 'Portable Document Format',
    });
    expect(acronym.statusCode).toBe(201);

    const bib = await send('editor', 'POST', `/api/projects/${project.id}/bib`, {
      key: 'silva2020',
      type: 'book',
      fields: { title: 'Livro', year: '2020' },
    });
    expect(bib.statusCode).toBe(201);

    const goal = await send('editor', 'PUT', `/api/projects/${project.id}/stats/goal`, {
      dailyGoal: 300,
    });
    expect(goal.statusCode).toBe(200);

    // Gestão do projeto é exclusiva do dono.
    const addMember = await send('editor', 'POST', `/api/projects/${project.id}/members`, {
      username: 'tomaz',
      role: 'reviewer',
    });
    expect(addMember.statusCode).toBe(403);

    const changeRole = await send(
      'editor',
      'PATCH',
      `/api/projects/${project.id}/members/${actors.reviewer.userId}`,
      { role: 'editor' },
    );
    expect(changeRole.statusCode).toBe(403);

    const removeMember = await send(
      'editor',
      'DELETE',
      `/api/projects/${project.id}/members/${actors.reviewer.userId}`,
    );
    expect(removeMember.statusCode).toBe(403);

    const removeProject = await send('editor', 'DELETE', `/api/projects/${project.id}`);
    expect(removeProject.statusCode).toBe(403);

    const duplicate = await send('editor', 'POST', `/api/projects/${project.id}/duplicate`);
    expect(duplicate.statusCode).toBe(201);
    expect(duplicate.json<{ project: Project }>().project.role).toBe('owner');
  });

  it('quem não participa recebe 404 nas rotas do projeto', async () => {
    const urls: Array<[string, string]> = [
      ['GET', `/api/projects/${project.id}`],
      ['GET', `/api/projects/${project.id}/chapters`],
      ['GET', `/api/projects/${project.id}/images`],
      ['GET', `/api/projects/${project.id}/bib`],
      ['GET', `/api/projects/${project.id}/acronyms`],
      ['GET', `/api/projects/${project.id}/members`],
      ['GET', `/api/projects/${project.id}/comments`],
      ['GET', `/api/projects/${project.id}/stats`],
      ['POST', `/api/projects/${project.id}/comments`],
      ['POST', `/api/projects/${project.id}/duplicate`],
      ['DELETE', `/api/projects/${project.id}`],
    ];

    for (const [method, url] of urls) {
      const response = await send('outsider', method as 'GET', url, {
        chapterId,
        anchor: { quote: 'x', prefix: '', suffix: '' },
        body: 'comentário',
      });
      expect(response.statusCode, `${method} ${url}`).toBe(404);
    }
  });

  it('valida a inclusão de membros', async () => {
    const duplicate = await send('owner', 'POST', `/api/projects/${project.id}/members`, {
      username: 'rita',
      role: 'editor',
    });
    expect(duplicate.statusCode).toBe(409);
    expect(duplicate.json()).toMatchObject({ error: 'already_member' });

    const unknown = await send('owner', 'POST', `/api/projects/${project.id}/members`, {
      username: 'ninguem',
      role: 'editor',
    });
    expect(unknown.statusCode).toBe(404);

    const ownerAsMember = await send('owner', 'POST', `/api/projects/${project.id}/members`, {
      username: 'maria',
      role: 'editor',
    });
    expect(ownerAsMember.statusCode).toBe(409);

    const invalidRole = await send('owner', 'POST', `/api/projects/${project.id}/members`, {
      username: 'tomaz',
      role: 'owner',
    });
    expect(invalidRole.statusCode).toBe(400);

    const removeOwner = await send(
      'owner',
      'DELETE',
      `/api/projects/${project.id}/members/${actors.owner.userId}`,
    );
    expect(removeOwner.statusCode).toBe(409);
  });

  it('reviewer pode gerar PDF (e o job fica registrado)', async () => {
    const response = await send('reviewer', 'POST', `/api/projects/${project.id}/compile`);
    expect(response.statusCode).toBe(202);
    const jobId = response.json<{ job: { id: string } }>().job.id;

    for (let attempt = 0; attempt < 40; attempt += 1) {
      const job = await send(
        'reviewer',
        'GET',
        `/api/projects/${project.id}/compile/${jobId}`,
      );
      expect(job.statusCode).toBe(200);
      if (job.json<{ job: { status: string } }>().job.status === 'error') break;
      await delay(50);
    }

    const final = await send(
      'reviewer',
      'GET',
      `/api/projects/${project.id}/compile/${jobId}`,
    );
    expect(['success', 'error']).toContain(
      final.json<{ job: { status: string } }>().job.status,
    );
  });
});
