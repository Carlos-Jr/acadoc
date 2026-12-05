import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { BibEntry, BibImportResult } from '@editmytex/shared';

import {
  createProject,
  createTestContext,
  createUserViaAdmin,
  login,
  loginAs,
  type TestContext,
} from './helpers.js';

describe('bibliografia', () => {
  let context: TestContext;

  beforeEach(async () => {
    context = await createTestContext();
  });

  afterEach(async () => {
    await context.close();
  });

  it('cria, lista, atualiza e remove referências', async () => {
    const { cookie } = await login(context.app);
    const project = await createProject(context.app, cookie);

    const created = await context.app.inject({
      method: 'POST',
      url: `/api/projects/${project.id}/bib`,
      headers: { cookie },
      payload: {
        key: 'vaswani2017',
        type: 'article',
        fields: {
          author: 'Vaswani, Ashish',
          title: 'Attention Is All You Need',
          year: '2017',
        },
      },
    });
    expect(created.statusCode).toBe(201);
    const entry = created.json<{ entry: BibEntry }>().entry;
    expect(entry).toMatchObject({
      projectId: project.id,
      key: 'vaswani2017',
      type: 'article',
    });

    const duplicate = await context.app.inject({
      method: 'POST',
      url: `/api/projects/${project.id}/bib`,
      headers: { cookie },
      payload: { key: 'vaswani2017', type: 'misc', fields: {} },
    });
    expect(duplicate.statusCode).toBe(409);
    expect(duplicate.json()).toMatchObject({ error: 'duplicate_key' });

    const second = await context.app.inject({
      method: 'POST',
      url: `/api/projects/${project.id}/bib`,
      headers: { cookie },
      payload: { key: 'knuth1984', type: 'book', fields: { title: 'TAOCP' } },
    });
    expect(second.statusCode).toBe(201);
    const secondEntry = second.json<{ entry: BibEntry }>().entry;

    const conflictingKey = await context.app.inject({
      method: 'PATCH',
      url: `/api/projects/${project.id}/bib/${secondEntry.id}`,
      headers: { cookie },
      payload: { key: 'vaswani2017' },
    });
    expect(conflictingKey.statusCode).toBe(409);
    expect(conflictingKey.json()).toMatchObject({ error: 'duplicate_key' });

    const updated = await context.app.inject({
      method: 'PATCH',
      url: `/api/projects/${project.id}/bib/${entry.id}`,
      headers: { cookie },
      payload: {
        key: 'vaswani2017a',
        fields: { ...entry.fields, title: 'Attention Is All You Need (v2)' },
      },
    });
    expect(updated.statusCode).toBe(200);
    expect(updated.json()).toMatchObject({
      entry: {
        key: 'vaswani2017a',
        fields: { title: 'Attention Is All You Need (v2)' },
      },
    });

    const list = await context.app.inject({
      method: 'GET',
      url: `/api/projects/${project.id}/bib`,
      headers: { cookie },
    });
    expect(list.statusCode).toBe(200);
    expect(list.json<{ entries: BibEntry[] }>().entries).toHaveLength(2);

    const invalid = await context.app.inject({
      method: 'POST',
      url: `/api/projects/${project.id}/bib`,
      headers: { cookie },
      payload: { key: 'sem-tipo', type: 'desconhecido', fields: {} },
    });
    expect(invalid.statusCode).toBe(400);
    expect(invalid.json()).toMatchObject({ error: 'validation' });

    const removed = await context.app.inject({
      method: 'DELETE',
      url: `/api/projects/${project.id}/bib/${entry.id}`,
      headers: { cookie },
    });
    expect(removed.statusCode).toBe(204);

    const afterRemove = await context.app.inject({
      method: 'GET',
      url: `/api/projects/${project.id}/bib`,
      headers: { cookie },
    });
    expect(afterRemove.json<{ entries: BibEntry[] }>().entries.map((item) => item.key)).toEqual([
      'knuth1984',
    ]);
  });

  it('importa BibTeX, ignora chaves repetidas e exporta o arquivo', async () => {
    const { cookie } = await login(context.app);
    const project = await createProject(context.app, cookie);

    const bibtex = `@article{vaswani2017,
  author = {Vaswani, Ashish},
  title = {Attention Is All You Need},
  journal = {NeurIPS},
  year = {2017}
}

@book{knuth1984,
  author = {Knuth, Donald},
  title = {The Art of Computer Programming},
  publisher = {Addison-Wesley},
  year = {1984}
}`;

    const imported = await context.app.inject({
      method: 'POST',
      url: `/api/projects/${project.id}/bib/import`,
      headers: { cookie },
      payload: { bibtex },
    });
    expect(imported.statusCode).toBe(200);
    const result = imported.json<BibImportResult>();
    expect(result.imported).toHaveLength(2);
    expect(result.skipped).toEqual([]);
    expect(result.imported.map((entry) => entry.key)).toEqual(['vaswani2017', 'knuth1984']);
    expect(result.imported[0]?.fields.author).toBe('Vaswani, Ashish');
    expect(result.imported[0]?.type).toBe('article');

    const again = await context.app.inject({
      method: 'POST',
      url: `/api/projects/${project.id}/bib/import`,
      headers: { cookie },
      payload: { bibtex },
    });
    expect(again.statusCode).toBe(200);
    const repeated = again.json<BibImportResult>();
    expect(repeated.imported).toHaveLength(0);
    expect(repeated.skipped.map((item) => item.key)).toEqual(['vaswani2017', 'knuth1984']);

    const exported = await context.app.inject({
      method: 'GET',
      url: `/api/projects/${project.id}/bib/export`,
      headers: { cookie },
    });
    expect(exported.statusCode).toBe(200);
    expect(exported.headers['content-type']).toContain('text/x-bibtex');
    expect(exported.headers['content-disposition']).toContain('referencias.bib');
    expect(exported.body).toContain('vaswani2017');
    expect(exported.body).toContain('Attention Is All You Need');
    expect(exported.body).toContain('knuth1984');
  });

  it('isola a bibliografia por usuário', async () => {
    const { cookie: adminCookie } = await login(context.app);
    await createUserViaAdmin(context.app, adminCookie, {
      username: 'maria',
      password: 'senha1234',
    });
    const mariaCookie = await loginAs(context.app, 'maria', 'senha1234');
    const project = await createProject(context.app, mariaCookie);

    const foreignList = await context.app.inject({
      method: 'GET',
      url: `/api/projects/${project.id}/bib`,
      headers: { cookie: adminCookie },
    });
    expect(foreignList.statusCode).toBe(404);

    const foreignCreate = await context.app.inject({
      method: 'POST',
      url: `/api/projects/${project.id}/bib`,
      headers: { cookie: adminCookie },
      payload: { key: 'x', type: 'misc', fields: {} },
    });
    expect(foreignCreate.statusCode).toBe(404);
  });
});
