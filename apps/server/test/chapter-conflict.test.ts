import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { contentHash, type Chapter, type ChapterContent, type ChapterSummary } from '@editmytex/shared';

import { createProject, createTestContext, login, type TestContext } from './helpers.js';

const doc = (text: string): ChapterContent => ({
  type: 'doc',
  content: [
    { type: 'heading', attrs: { level: 1, label: 'sec-introducao' }, content: [{ type: 'text', text: 'Introdução' }] },
    { type: 'paragraph', content: [{ type: 'text', text }] },
  ],
});

describe('salvamento do capítulo: conflito só quando o TEXTO mudou em outro lugar', () => {
  let context: TestContext;
  let cookie: string;
  let projectId: string;
  let chapterId: string;

  const patch = (payload: Record<string, unknown>) =>
    context.app.inject({
      method: 'PATCH',
      url: `/api/projects/${projectId}/chapters/${chapterId}`,
      headers: { cookie },
      payload,
    });

  beforeEach(async () => {
    context = await createTestContext();
    ({ cookie } = await login(context.app));
    projectId = (await createProject(context.app, cookie)).id;
    const list = await context.app.inject({ method: 'GET', url: `/api/projects/${projectId}/chapters`, headers: { cookie } });
    chapterId = list.json<{ chapters: ChapterSummary[] }>().chapters[0]!.id;
    expect((await patch({ content: doc('Versão inicial.') })).statusCode).toBe(200);
  });

  afterEach(async () => {
    await context.close();
  });

  it('salvar notas, meta, título ou inclusão no PDF não invalida o texto que está no editor', async () => {
    const base = contentHash(doc('Versão inicial.'));
    expect((await patch({ notes: 'Ideias para a seção 2.' })).statusCode).toBe(200);
    expect((await patch({ wordGoal: 1500 })).statusCode).toBe(200);
    expect((await patch({ title: 'Introdução geral' })).statusCode).toBe(200);
    expect((await patch({ included: true })).statusCode).toBe(200);

    const saved = await patch({ content: doc('Versão inicial, agora ampliada.'), baseContentHash: base });
    expect(saved.statusCode).toBe(200);
    expect(JSON.stringify(saved.json<{ chapter: Chapter }>().chapter.content)).toContain('agora ampliada');
  });

  it('salvamentos encadeados com o hash devolvido pelo anterior nunca conflitam', async () => {
    let base = contentHash(doc('Versão inicial.'));
    for (const text of ['Um', 'Um dois', 'Um dois três', 'Um dois três quatro']) {
      const response = await patch({ content: doc(text), baseContentHash: base });
      expect(response.statusCode).toBe(200);
      base = contentHash(response.json<{ chapter: Chapter }>().chapter.content);
    }
  });

  it('a mesma base com atributos padrão diferentes (normalização do editor) não é conflito', async () => {
    const normalized: ChapterContent = {
      type: 'doc',
      content: [
        { type: 'heading', attrs: { level: 1, label: 'sec-introducao', textAlign: null }, content: [{ type: 'text', text: 'Introdução' }] },
        { type: 'paragraph', attrs: { textAlign: null }, content: [{ type: 'text', text: 'Versão inicial.' }] },
      ],
    };
    const response = await patch({ content: doc('Texto novo.'), baseContentHash: contentHash(normalized) });
    expect(response.statusCode).toBe(200);
  });

  it('continua recusando quando outra aba ou colaborador mudou o texto', async () => {
    const base = contentHash(doc('Versão inicial.'));
    expect((await patch({ content: doc('Texto de outra aba.') })).statusCode).toBe(200);
    const stale = await patch({ content: doc('Minha versão antiga.'), baseContentHash: base });
    expect(stale.statusCode).toBe(409);
    expect(stale.json<{ error: string }>().error).toBe('conflict');
  });
});

describe('configurações: estilos de citação', () => {
  let context: TestContext;
  let cookie: string;

  beforeEach(async () => {
    context = await createTestContext();
    ({ cookie } = await login(context.app));
  });
  afterEach(async () => {
    await context.close();
  });

  it.each(['abnt', 'abnt-numeric', 'ieee'] as const)('salva e devolve o estilo %s', async (style) => {
    const project = await createProject(context.app, cookie);
    const response = await context.app.inject({
      method: 'PUT',
      url: `/api/projects/${project.id}/settings`,
      headers: { cookie },
      payload: { citationStyle: style },
    });
    expect(response.statusCode).toBe(200);
    expect(response.json<{ project: { settings: { citationStyle: string } } }>().project.settings.citationStyle).toBe(style);
  });
});
