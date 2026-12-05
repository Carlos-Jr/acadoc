import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_CHAPTERS, DEFAULT_CHAPTERS_EN, type Chapter, type ChapterSummary, type Project } from '@editmytex/shared';

import {
  createProject,
  createTestContext,
  createUserViaAdmin,
  login,
  loginAs,
  type TestContext,
} from './helpers.js';

interface ChapterList {
  chapters: ChapterSummary[];
}

describe('projetos e capítulos', () => {
  let context: TestContext;

  beforeEach(async () => {
    context = await createTestContext();
  });

  afterEach(async () => {
    await context.close();
  });

  it('cria o projeto com os capítulos iniciais e as configurações padrão', async () => {
    const { cookie } = await login(context.app);

    const response = await context.app.inject({
      method: 'POST',
      url: '/api/projects',
      headers: { cookie },
      payload: { title: 'Meu TCC', template: 'tcc' },
    });
    expect(response.statusCode).toBe(201);

    const project = response.json<{ project: Project }>().project;
    expect(project.title).toBe('Meu TCC');
    expect(project.template).toBe('tcc');
    expect(project.settings.template).toBe('tcc');
    expect(project.settings.info.title).toBe('Meu TCC');
    expect(project.settings.citationStyle).toBe('abnt');

    const chaptersResponse = await context.app.inject({
      method: 'GET',
      url: `/api/projects/${project.id}/chapters`,
      headers: { cookie },
    });
    expect(chaptersResponse.statusCode).toBe(200);
    const chapters = chaptersResponse.json<ChapterList>().chapters;
    expect(chapters.map((chapter) => chapter.title)).toEqual(DEFAULT_CHAPTERS.tcc);
    expect(chapters.map((chapter) => chapter.position)).toEqual([0, 1, 2, 3, 4]);
    expect(chapters.every((chapter) => chapter.included)).toBe(true);

    const firstId = chapters[0]?.id;
    expect(firstId).toBeTruthy();
    const chapterResponse = await context.app.inject({
      method: 'GET',
      url: `/api/projects/${project.id}/chapters/${firstId}`,
      headers: { cookie },
    });
    expect(chapterResponse.statusCode).toBe(200);
    const chapter = chapterResponse.json<{ chapter: Chapter }>().chapter;
    expect(chapter.content.type).toBe('doc');
    expect(chapter.content.content?.[0]).toMatchObject({
      type: 'heading',
      attrs: { level: 1 },
      content: [{ type: 'text', text: 'Introdução' }],
    });
    // A estrutura inicial vem de chapterOutline (seções sugeridas e dicas).
    expect((chapter.content.content?.length ?? 0)).toBeGreaterThan(1);
  });

  it('cria o projeto no idioma do documento escolhido', async () => {
    const { cookie } = await login(context.app);

    const response = await context.app.inject({
      method: 'POST',
      url: '/api/projects',
      headers: { cookie },
      payload: { title: 'Master thesis', template: 'dissertacao', language: 'en' },
    });
    expect(response.statusCode).toBe(201);
    const project = response.json<{ project: Project }>().project;
    expect(project.settings.language).toBe('en');

    const chaptersResponse = await context.app.inject({
      method: 'GET',
      url: `/api/projects/${project.id}/chapters`,
      headers: { cookie },
    });
    const chapters = chaptersResponse.json<ChapterList>().chapters;
    expect(chapters.map((chapter) => chapter.title)).toEqual(DEFAULT_CHAPTERS_EN.dissertacao);
  });

  it('usa português como idioma padrão e valida o idioma informado', async () => {
    const { cookie } = await login(context.app);

    const created = await context.app.inject({
      method: 'POST',
      url: '/api/projects',
      headers: { cookie },
      payload: { title: 'Projeto padrão', template: 'artigo' },
    });
    expect(created.json<{ project: Project }>().project.settings.language).toBe('pt-BR');

    const invalid = await context.app.inject({
      method: 'POST',
      url: '/api/projects',
      headers: { cookie },
      payload: { title: 'Inválido', template: 'artigo', language: 'fr' },
    });
    expect(invalid.statusCode).toBe(400);
  });

  it('cria, edita, reordena e remove capítulos', async () => {
    const { cookie } = await login(context.app);
    const project = await createProject(context.app, cookie);

    const created = await context.app.inject({
      method: 'POST',
      url: `/api/projects/${project.id}/chapters`,
      headers: { cookie },
      payload: { title: 'Apêndice' },
    });
    expect(created.statusCode).toBe(201);
    const newChapter = created.json<{ chapter: Chapter }>().chapter;
    expect(newChapter.position).toBe(5);

    const patched = await context.app.inject({
      method: 'PATCH',
      url: `/api/projects/${project.id}/chapters/${newChapter.id}`,
      headers: { cookie },
      payload: {
        content: {
          type: 'doc',
          content: [
            { type: 'heading', attrs: { level: 1 }, content: [{ type: 'text', text: 'Apêndice' }] },
            { type: 'paragraph', content: [{ type: 'text', text: 'Conteúdo novo' }] },
          ],
        },
        included: false,
      },
    });
    expect(patched.statusCode).toBe(200);
    const updatedChapter = patched.json<{ chapter: Chapter }>().chapter;
    expect(updatedChapter.included).toBe(false);
    expect(updatedChapter.content.content?.[1]).toMatchObject({ type: 'paragraph' });

    const invalidContent = await context.app.inject({
      method: 'PATCH',
      url: `/api/projects/${project.id}/chapters/${newChapter.id}`,
      headers: { cookie },
      payload: { content: { type: 'paragraph' } },
    });
    expect(invalidContent.statusCode).toBe(400);
    expect(invalidContent.json()).toMatchObject({ error: 'validation' });

    const listBefore = await context.app.inject({
      method: 'GET',
      url: `/api/projects/${project.id}/chapters`,
      headers: { cookie },
    });
    const ids = listBefore.json<ChapterList>().chapters.map((chapter) => chapter.id);
    const reversed = [...ids].reverse();

    const reordered = await context.app.inject({
      method: 'PUT',
      url: `/api/projects/${project.id}/chapters/order`,
      headers: { cookie },
      payload: { ids: reversed },
    });
    expect(reordered.statusCode).toBe(200);
    const orderedChapters = reordered.json<ChapterList>().chapters;
    expect(orderedChapters.map((chapter) => chapter.id)).toEqual(reversed);
    expect(orderedChapters.map((chapter) => chapter.position)).toEqual([0, 1, 2, 3, 4, 5]);

    const invalidOrder = await context.app.inject({
      method: 'PUT',
      url: `/api/projects/${project.id}/chapters/order`,
      headers: { cookie },
      payload: { ids: reversed.slice(1) },
    });
    expect(invalidOrder.statusCode).toBe(400);
    expect(invalidOrder.json()).toMatchObject({ error: 'validation' });

    const removed = await context.app.inject({
      method: 'DELETE',
      url: `/api/projects/${project.id}/chapters/${newChapter.id}`,
      headers: { cookie },
    });
    expect(removed.statusCode).toBe(204);

    const listAfter = await context.app.inject({
      method: 'GET',
      url: `/api/projects/${project.id}/chapters`,
      headers: { cookie },
    });
    const remaining = listAfter.json<ChapterList>().chapters;
    expect(remaining).toHaveLength(5);
    expect(remaining.map((chapter) => chapter.position)).toEqual([0, 1, 2, 3, 4]);
  });

  it('atualiza título, configurações e remove o projeto', async () => {
    const { cookie } = await login(context.app);
    const project = await createProject(context.app, cookie, { template: 'artigo' });

    const renamed = await context.app.inject({
      method: 'PATCH',
      url: `/api/projects/${project.id}`,
      headers: { cookie },
      payload: { title: 'Novo título' },
    });
    expect(renamed.statusCode).toBe(200);
    expect(renamed.json()).toMatchObject({ project: { title: 'Novo título' } });

    const settings = {
      ...project.settings,
      fontSize: 11,
      lineSpacing: 1.5,
      citationStyle: 'apa',
      info: { ...project.settings.info, institution: 'Universidade Teste' },
    };
    const settingsResponse = await context.app.inject({
      method: 'PUT',
      url: `/api/projects/${project.id}/settings`,
      headers: { cookie },
      payload: settings,
    });
    expect(settingsResponse.statusCode).toBe(200);
    expect(settingsResponse.json()).toMatchObject({
      project: { settings: { fontSize: 11, citationStyle: 'apa' } },
    });

    const reloaded = await context.app.inject({
      method: 'GET',
      url: `/api/projects/${project.id}`,
      headers: { cookie },
    });
    expect(reloaded.statusCode).toBe(200);
    expect(reloaded.json<{ project: Project }>().project.settings.info.institution).toBe(
      'Universidade Teste',
    );

    const removed = await context.app.inject({
      method: 'DELETE',
      url: `/api/projects/${project.id}`,
      headers: { cookie },
    });
    expect(removed.statusCode).toBe(204);

    const missing = await context.app.inject({
      method: 'GET',
      url: `/api/projects/${project.id}`,
      headers: { cookie },
    });
    expect(missing.statusCode).toBe(404);

    const chaptersLeft = context.db
      .prepare('SELECT COUNT(*) AS total FROM chapters WHERE project_id = ?')
      .get(project.id) as { total: number };
    expect(chaptersLeft.total).toBe(0);
  });

  it('salva o rodapé e recusa posições inválidas', async () => {
    const { cookie } = await login(context.app);
    const project = await createProject(context.app, cookie, { template: 'dissertacao' });

    const payload = {
      footer: {
        pageNumber: { enabled: true, position: 'center' },
        documentTitle: { enabled: true, position: 'left' },
        sectionName: { enabled: true, position: 'right' },
      },
    };
    const saved = await context.app.inject({
      method: 'PUT',
      url: `/api/projects/${project.id}/settings`,
      headers: { cookie },
      payload,
    });
    expect(saved.statusCode).toBe(200);
    expect(saved.json<{ project: Project }>().project.settings.footer).toEqual(payload.footer);

    // Um PUT parcial mescla com o que já está salvo.
    const partial = await context.app.inject({
      method: 'PUT',
      url: `/api/projects/${project.id}/settings`,
      headers: { cookie },
      payload: { footer: { pageNumber: { enabled: false } } },
    });
    expect(partial.statusCode).toBe(200);
    expect(partial.json<{ project: Project }>().project.settings.footer).toEqual({
      pageNumber: { enabled: false, position: 'center' },
      documentTitle: { enabled: true, position: 'left' },
      sectionName: { enabled: true, position: 'right' },
    });

    const invalid = await context.app.inject({
      method: 'PUT',
      url: `/api/projects/${project.id}/settings`,
      headers: { cookie },
      payload: { footer: { pageNumber: { enabled: true, position: 'top' } } },
    });
    expect(invalid.statusCode).toBe(400);
    expect(invalid.json()).toMatchObject({
      error: 'validation',
      message: 'Posição do rodapé inválida.',
    });
  });

  it('salva o tema dos blocos de código e recusa tema inválido', async () => {
    const { cookie } = await login(context.app);
    const project = await createProject(context.app, cookie, { template: 'dissertacao' });

    // Projeto novo já nasce em preto e branco.
    expect(project.settings.codeTheme).toBe('monochrome');

    const saved = await context.app.inject({
      method: 'PUT',
      url: `/api/projects/${project.id}/settings`,
      headers: { cookie },
      payload: { codeTheme: 'tango' },
    });
    expect(saved.statusCode).toBe(200);
    expect(saved.json<{ project: Project }>().project.settings.codeTheme).toBe('tango');

    // O PUT parcial não mexe no resto das configurações.
    const reloaded = await context.app.inject({
      method: 'GET',
      url: `/api/projects/${project.id}`,
      headers: { cookie },
    });
    expect(reloaded.json<{ project: Project }>().project.settings.codeTheme).toBe('tango');

    const invalid = await context.app.inject({
      method: 'PUT',
      url: `/api/projects/${project.id}/settings`,
      headers: { cookie },
      payload: { codeTheme: 'colorido' },
    });
    expect(invalid.statusCode).toBe(400);
    expect(invalid.json()).toMatchObject({
      error: 'validation',
      message:
        'Tema dos blocos de código inválido. Escolha preto e branco, tons de cinza ou um dos temas coloridos.',
    });
  });

  it('isola os projetos por usuário', async () => {
    const { cookie: adminCookie } = await login(context.app);
    await createUserViaAdmin(context.app, adminCookie, {
      username: 'maria',
      password: 'senha1234',
    });
    await createUserViaAdmin(context.app, adminCookie, {
      username: 'joao',
      password: 'senha1234',
    });

    const mariaCookie = await loginAs(context.app, 'maria', 'senha1234');
    const joaoCookie = await loginAs(context.app, 'joao', 'senha1234');

    const mariaProject = await createProject(context.app, mariaCookie, {
      title: 'Projeto da Maria',
    });
    await createProject(context.app, joaoCookie, { title: 'Projeto do João' });

    const mariaList = await context.app.inject({
      method: 'GET',
      url: '/api/projects',
      headers: { cookie: mariaCookie },
    });
    const mariaProjects = mariaList.json<{ projects: { title: string }[] }>().projects;
    expect(mariaProjects.map((project) => project.title)).toEqual(['Projeto da Maria']);

    const foreignProject = await context.app.inject({
      method: 'GET',
      url: `/api/projects/${mariaProject.id}`,
      headers: { cookie: joaoCookie },
    });
    expect(foreignProject.statusCode).toBe(404);
    expect(foreignProject.json()).toMatchObject({ error: 'not_found' });

    const foreignChapters = await context.app.inject({
      method: 'GET',
      url: `/api/projects/${mariaProject.id}/chapters`,
      headers: { cookie: joaoCookie },
    });
    expect(foreignChapters.statusCode).toBe(404);

    const foreignUpdate = await context.app.inject({
      method: 'PATCH',
      url: `/api/projects/${mariaProject.id}`,
      headers: { cookie: joaoCookie },
      payload: { title: 'Invadido' },
    });
    expect(foreignUpdate.statusCode).toBe(404);

    const foreignDelete = await context.app.inject({
      method: 'DELETE',
      url: `/api/projects/${mariaProject.id}`,
      headers: { cookie: joaoCookie },
    });
    expect(foreignDelete.statusCode).toBe(404);
  });
});
