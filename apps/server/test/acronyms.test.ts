import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Acronym } from '@editmytex/shared';

import { createProject, createTestContext, login, type TestContext } from './helpers.js';

describe('siglas do projeto', () => {
  let context: TestContext;
  let cookie: string;
  let projectId: string;

  beforeEach(async () => {
    context = await createTestContext();
    ({ cookie } = await login(context.app));
    const project = await createProject(context.app, cookie);
    projectId = project.id;
  });

  afterEach(async () => {
    await context.close();
  });

  it('cria, lista, edita e remove siglas', async () => {
    const created = await context.app.inject({
      method: 'POST',
      url: `/api/projects/${projectId}/acronyms`,
      headers: { cookie },
      payload: { key: 'LLM', long: 'Large Language Model' },
    });
    expect(created.statusCode).toBe(201);
    const acronym = created.json<{ acronym: Acronym }>().acronym;
    expect(acronym).toMatchObject({
      projectId,
      key: 'LLM',
      long: 'Large Language Model',
    });

    const patched = await context.app.inject({
      method: 'PATCH',
      url: `/api/projects/${projectId}/acronyms/${acronym.id}`,
      headers: { cookie },
      payload: { long: 'Modelo de Linguagem de Grande Porte' },
    });
    expect(patched.statusCode).toBe(200);
    expect(patched.json<{ acronym: Acronym }>().acronym.long).toBe(
      'Modelo de Linguagem de Grande Porte',
    );

    await context.app.inject({
      method: 'POST',
      url: `/api/projects/${projectId}/acronyms`,
      headers: { cookie },
      payload: { key: 'ABNT', long: 'Associação Brasileira de Normas Técnicas' },
    });

    const list = await context.app.inject({
      method: 'GET',
      url: `/api/projects/${projectId}/acronyms`,
      headers: { cookie },
    });
    expect(list.statusCode).toBe(200);
    const acronyms = list.json<{ acronyms: Acronym[] }>().acronyms;
    expect(acronyms.map((item) => item.key)).toEqual(['ABNT', 'LLM']);

    const removed = await context.app.inject({
      method: 'DELETE',
      url: `/api/projects/${projectId}/acronyms/${acronym.id}`,
      headers: { cookie },
    });
    expect(removed.statusCode).toBe(204);

    const after = await context.app.inject({
      method: 'GET',
      url: `/api/projects/${projectId}/acronyms`,
      headers: { cookie },
    });
    expect(after.json<{ acronyms: Acronym[] }>().acronyms).toHaveLength(1);
  });

  it('impede chaves repetidas no projeto (inclusive com outra caixa)', async () => {
    await context.app.inject({
      method: 'POST',
      url: `/api/projects/${projectId}/acronyms`,
      headers: { cookie },
      payload: { key: 'IA', long: 'Inteligência Artificial' },
    });

    const duplicate = await context.app.inject({
      method: 'POST',
      url: `/api/projects/${projectId}/acronyms`,
      headers: { cookie },
      payload: { key: 'ia', long: 'Inteligência Artificial (repetida)' },
    });
    expect(duplicate.statusCode).toBe(409);
    expect(duplicate.json()).toMatchObject({ error: 'duplicate_key' });
  });

  it('valida campos e trata sigla inexistente', async () => {
    const empty = await context.app.inject({
      method: 'POST',
      url: `/api/projects/${projectId}/acronyms`,
      headers: { cookie },
      payload: { key: '  ', long: 'Alguma coisa' },
    });
    expect(empty.statusCode).toBe(400);

    const missing = await context.app.inject({
      method: 'PATCH',
      url: `/api/projects/${projectId}/acronyms/inexistente`,
      headers: { cookie },
      payload: { long: 'Outra forma' },
    });
    expect(missing.statusCode).toBe(404);
  });

  it('a mesma sigla pode existir em projetos diferentes', async () => {
    const other = await createProject(context.app, cookie, { title: 'Outro projeto' });

    for (const project of [projectId, other.id]) {
      const response = await context.app.inject({
        method: 'POST',
        url: `/api/projects/${project}/acronyms`,
        headers: { cookie },
        payload: { key: 'LLM', long: 'Large Language Model' },
      });
      expect(response.statusCode).toBe(201);
    }
  });
});
