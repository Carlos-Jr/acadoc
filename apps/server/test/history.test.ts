import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { existsSync } from 'node:fs';
import path from 'node:path';
import type {
  BibEntry,
  Chapter,
  ChapterContent,
  ChapterSummary,
  Project,
  ProjectCommit,
  ProjectSnapshot,
  SnapshotChapter,
} from '@editmytex/shared';

import { totalBlobBytes } from '../src/history/blobs.js';
import {
  buildMultipart,
  createProject,
  createTestContext,
  createUserViaAdmin,
  delay,
  login,
  loginAs,
  PNG_1X1,
  type TestContext,
} from './helpers.js';

interface InjectOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  url: string;
  payload?: Record<string, unknown> | unknown[] | string;
  headers?: Record<string, string>;
}

function docWithText(text: string): ChapterContent {
  return {
    type: 'doc',
    content: [
      { type: 'heading', attrs: { level: 1 }, content: [{ type: 'text', text: 'Introdução' }] },
      { type: 'paragraph', content: [{ type: 'text', text }] },
    ],
  };
}

function docWithFigure(imageId: string): ChapterContent {
  return {
    type: 'doc',
    content: [
      { type: 'heading', attrs: { level: 1 }, content: [{ type: 'text', text: 'Introdução' }] },
      { type: 'paragraph', content: [{ type: 'text', text: 'Veja a figura a seguir.' }] },
      {
        type: 'figure',
        attrs: {
          imageId,
          caption: 'Arquitetura',
          label: 'fig-arquitetura',
          width: 80,
          source: '',
        },
      },
    ],
  };
}

function paragraphText(chapter: Chapter): string | undefined {
  const paragraph = chapter.content.content?.find((node) => node.type === 'paragraph');
  return paragraph?.content?.[0]?.text;
}

describe('histórico do projeto', () => {
  let context: TestContext;
  let cookie: string;
  let project: Project;
  let chapters: ChapterSummary[];

  beforeEach(async () => {
    context = await createTestContext();
    ({ cookie } = await login(context.app));
    project = await createProject(context.app, cookie);

    const response = await context.app.inject({
      method: 'GET',
      url: `/api/projects/${project.id}/chapters`,
      headers: { cookie },
    });
    chapters = response.json<{ chapters: ChapterSummary[] }>().chapters;
    expect(chapters.length).toBeGreaterThanOrEqual(5);

    // Base determinística: todos os capítulos com o mesmo texto curto.
    const update = context.db.prepare('UPDATE chapters SET content = ? WHERE id = ?');
    for (const chapter of chapters) {
      update.run(JSON.stringify(docWithText('texto inicial')), chapter.id);
    }
  });

  afterEach(async () => {
    await context.close();
  });

  async function send(options: InjectOptions) {
    return context.app.inject({
      method: options.method ?? 'GET',
      url: options.url,
      headers: { cookie, ...(options.headers ?? {}) },
      ...(options.payload !== undefined ? { payload: options.payload } : {}),
    });
  }

  async function createCommit(
    trigger: ProjectCommit['trigger'] = 'manual',
    label?: string,
  ): Promise<{ statusCode: number; commit: ProjectCommit | null }> {
    const response = await send({
      method: 'POST',
      url: `/api/projects/${project.id}/commits`,
      payload: { trigger, ...(label ? { label } : {}) },
    });
    return {
      statusCode: response.statusCode,
      commit: response.json<{ commit: ProjectCommit | null }>().commit,
    };
  }

  async function commitList(query = ''): Promise<ProjectCommit[]> {
    const response = await send({
      url: `/api/projects/${project.id}/commits${query}`,
    });
    expect(response.statusCode).toBe(200);
    return response.json<{ commits: ProjectCommit[] }>().commits;
  }

  async function snapshot(commitId: string): Promise<ProjectSnapshot> {
    const response = await send({ url: `/api/projects/${project.id}/commits/${commitId}` });
    expect(response.statusCode).toBe(200);
    return response.json<{ snapshot: ProjectSnapshot }>().snapshot;
  }

  async function snapshotChapter(
    commitId: string,
    chapterId: string,
  ): Promise<SnapshotChapter> {
    const response = await send({
      url: `/api/projects/${project.id}/commits/${commitId}/chapters/${chapterId}`,
    });
    expect(response.statusCode).toBe(200);
    return response.json<{ chapter: SnapshotChapter }>().chapter;
  }

  async function getChapter(chapterId: string): Promise<Chapter> {
    const response = await send({ url: `/api/projects/${project.id}/chapters/${chapterId}` });
    expect(response.statusCode).toBe(200);
    return response.json<{ chapter: Chapter }>().chapter;
  }

  async function patchChapter(
    chapterId: string,
    payload: Record<string, unknown>,
  ): Promise<Chapter> {
    const response = await send({
      method: 'PATCH',
      url: `/api/projects/${project.id}/chapters/${chapterId}`,
      payload,
    });
    expect(response.statusCode).toBe(200);
    return response.json<{ chapter: Chapter }>().chapter;
  }

  async function baseline(label = 'Base'): Promise<ProjectCommit> {
    const { statusCode, commit } = await createCommit('manual', label);
    expect(statusCode).toBe(201);
    expect(commit).not.toBeNull();
    return commit as ProjectCommit;
  }

  it('responde ao /api/health sem autenticação', async () => {
    const response = await context.app.inject({ method: 'GET', url: '/api/health' });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ ok: true });
  });

  it('não cria ponto quando a árvore é idêntica à do ponto anterior', async () => {
    const first = await createCommit('auto');
    expect(first.statusCode).toBe(201);

    const second = await createCommit('auto');
    expect(second.statusCode).toBe(200);
    expect(second.commit).toBeNull();

    // Um ponto nomeado é sempre criado, mesmo sem mudanças.
    const named = await createCommit('manual', 'Versão enviada ao orientador');
    expect(named.statusCode).toBe(201);
    expect(named.commit?.label).toBe('Versão enviada ao orientador');
  });

  it('registra mudanças por capítulo com palavras adicionadas e removidas', async () => {
    const first = await baseline();

    await patchChapter(chapters[0]!.id, { content: docWithText('uma duas três') });
    const second = await createCommit();
    expect(second.statusCode).toBe(201);

    const modified = second.commit?.changes.find(
      (change) => change.chapterId === chapters[0]!.id,
    );
    expect(modified).toMatchObject({
      change: 'modified',
      title: chapters[0]!.title,
      wordsAdded: 3,
      wordsRemoved: 2,
    });
    expect(second.commit?.totalWords).toBe((chapters.length - 1) * 3 + 4);
    expect(second.commit?.changes).toHaveLength(1);

    await patchChapter(chapters[0]!.id, { content: docWithText('uma quatro') });
    const third = await createCommit();
    expect(third.statusCode).toBe(201);
    expect(third.commit?.changes[0]).toMatchObject({
      change: 'modified',
      wordsAdded: 1,
      wordsRemoved: 2,
    });

    // O primeiro ponto lista os capítulos existentes como novos.
    expect(first.changes).toHaveLength(chapters.length);
    expect(first.changes.every((change) => change.change === 'added')).toBe(true);
  });

  it('marca capítulos renomeados e movidos', async () => {
    await baseline();

    await patchChapter(chapters[1]!.id, { title: 'Novo título' });
    const renamed = await createCommit();
    expect(renamed.commit?.changes).toEqual([
      {
        chapterId: chapters[1]!.id,
        title: 'Novo título',
        change: 'renamed',
        wordsAdded: 0,
        wordsRemoved: 0,
      },
    ]);

    const response = await send({
      method: 'PUT',
      url: `/api/projects/${project.id}/chapters/order`,
      payload: { ids: chapters.map((chapter) => chapter.id).reverse() },
    });
    expect(response.statusCode).toBe(200);

    const moved = await createCommit();
    // O capítulo do meio mantém a posição ao inverter a lista.
    expect(moved.commit?.changes).toHaveLength(chapters.length - 1);
    expect(moved.commit?.changes.every((change) => change.change === 'moved')).toBe(
      true,
    );
  });

  it('restaura um capítulo e desfaz restaurando o ponto "restore"', async () => {
    await baseline();

    await patchChapter(chapters[0]!.id, { content: docWithText('versão antiga') });
    const oldPoint = await baseline('Antiga');

    await patchChapter(chapters[0]!.id, { content: docWithText('versão nova') });
    const newPoint = await createCommit();
    expect(newPoint.statusCode).toBe(201);

    const restored = await send({
      method: 'POST',
      url: `/api/projects/${project.id}/commits/${oldPoint.id}/restore`,
      payload: { chapterIds: [chapters[0]!.id] },
    });
    expect(restored.statusCode).toBe(200);
    const safety = restored.json<{ commit: ProjectCommit }>().commit;
    expect(safety.trigger).toBe('restore');

    expect(paragraphText(await getChapter(chapters[0]!.id))).toBe('versão antiga');

    // O ponto de segurança guarda "versão nova" e pode ser restaurado.
    const undo = await send({
      method: 'POST',
      url: `/api/projects/${project.id}/commits/${safety.id}/restore`,
      payload: { chapterIds: [chapters[0]!.id] },
    });
    expect(undo.statusCode).toBe(200);
    expect(paragraphText(await getChapter(chapters[0]!.id))).toBe('versão nova');
  });

  it('restaura o projeto inteiro e recria capítulos excluídos com o mesmo id', async () => {
    const base = await baseline();

    const removed = chapters[chapters.length - 1]!;
    await send({
      method: 'DELETE',
      url: `/api/projects/${project.id}/chapters/${removed.id}`,
    });
    await patchChapter(chapters[0]!.id, { content: docWithText('alterado') });

    const created = await send({
      method: 'POST',
      url: `/api/projects/${project.id}/chapters`,
      payload: { title: 'Capítulo extra' },
    });
    expect(created.statusCode).toBe(201);

    await send({
      method: 'PATCH',
      url: `/api/projects/${project.id}`,
      payload: { title: 'Projeto alterado' },
    });
    await send({
      method: 'PUT',
      url: `/api/projects/${project.id}/settings`,
      payload: { citationStyle: 'apa' },
    });
    await send({
      method: 'POST',
      url: `/api/projects/${project.id}/bib`,
      payload: { key: 'silva2024', type: 'article', fields: { title: 'Artigo' } },
    });
    await send({
      method: 'POST',
      url: `/api/projects/${project.id}/acronyms`,
      payload: { key: 'LLM', long: 'Large Language Model' },
    });

    const changed = await createCommit();
    expect(changed.statusCode).toBe(201);

    const restore = await send({
      method: 'POST',
      url: `/api/projects/${project.id}/commits/${base.id}/restore`,
      payload: {},
    });
    expect(restore.statusCode).toBe(200);
    expect(restore.json<{ commit: ProjectCommit }>().commit.trigger).toBe('restore');

    const current = await send({ url: `/api/projects/${project.id}` });
    const projectAfter = current.json<{ project: Project }>().project;
    expect(projectAfter.title).toBe('Projeto de teste');
    expect(projectAfter.settings.citationStyle).toBe('abnt');

    const list = await send({ url: `/api/projects/${project.id}/chapters` });
    const after = list.json<{ chapters: ChapterSummary[] }>().chapters;
    expect(after.map((chapter) => chapter.id).sort()).toEqual(
      chapters.map((chapter) => chapter.id).sort(),
    );

    // O capítulo excluído voltou com o mesmo identificador e o texto original.
    const recreated = await getChapter(removed.id);
    expect(recreated.id).toBe(removed.id);
    expect(paragraphText(await getChapter(chapters[0]!.id))).toBe('texto inicial');

    const bib = await send({ url: `/api/projects/${project.id}/bib` });
    expect(bib.json<{ entries: BibEntry[] }>().entries).toEqual([]);
    const acronyms = await send({ url: `/api/projects/${project.id}/acronyms` });
    expect(acronyms.json<{ acronyms: unknown[] }>().acronyms).toEqual([]);
  });

  it('obtém o snapshot e o capítulo de um ponto sem duplicar conteúdo', async () => {
    const point = await baseline();

    const full = await snapshot(point.id);
    expect(full.title).toBe('Projeto de teste');
    expect(full.commit.id).toBe(point.id);
    expect(full.chapters).toHaveLength(chapters.length);
    expect(full.chapters[0]).not.toHaveProperty('content');
    expect(full.chapters.map((chapter) => chapter.id).sort()).toEqual(
      chapters.map((chapter) => chapter.id).sort(),
    );
    expect(full.bib).toEqual([]);
    expect(full.acronyms).toEqual([]);

    const chapter = await snapshotChapter(point.id, chapters[0]!.id);
    expect(chapter.content?.type).toBe('doc');

    const missing = await send({
      url: `/api/projects/${project.id}/commits/${point.id}/chapters/inexistente`,
    });
    expect(missing.statusCode).toBe(404);

    const unknown = await send({
      url: `/api/projects/${project.id}/commits/nao-existe`,
    });
    expect(unknown.statusCode).toBe(404);
  });

  it('pagina os pontos a partir de uma data', async () => {
    await baseline();
    for (let index = 0; index < 3; index += 1) {
      const { statusCode } = await createCommit('manual', `Ponto ${index}`);
      expect(statusCode).toBe(201);
      await delay(5);
    }

    const firstPage = await commitList('?limit=2');
    expect(firstPage).toHaveLength(2);
    expect(firstPage[0]?.label).toBe('Ponto 2');
    expect(firstPage[1]?.label).toBe('Ponto 1');

    const before = firstPage[1]!.createdAt;
    const secondPage = await commitList(`?limit=2&before=${encodeURIComponent(before)}`);
    expect(secondPage).toHaveLength(2);
    expect(secondPage[0]?.label).toBe('Ponto 0');
    expect(secondPage[1]?.label).toBe('Base');
    expect(secondPage.map((commit) => commit.id)).not.toContain(firstPage[1]!.id);
  });

  it('nomeia e desnomeia pontos (nomes nunca são podados)', async () => {
    const point = await baseline();

    const named = await send({
      method: 'PATCH',
      url: `/api/projects/${project.id}/commits/${point.id}`,
      payload: { label: 'Versão enviada ao orientador' },
    });
    expect(named.statusCode).toBe(200);
    expect(named.json<{ commit: ProjectCommit }>().commit.label).toBe(
      'Versão enviada ao orientador',
    );

    const cleared = await send({
      method: 'PATCH',
      url: `/api/projects/${project.id}/commits/${point.id}`,
      payload: { label: null },
    });
    expect(cleared.statusCode).toBe(200);
    expect(cleared.json<{ commit: ProjectCommit }>().commit.label).toBeNull();
  });

  it('cria um ponto automático no PATCH de conteúdo respeitando os 10 minutos', async () => {
    const point = await baseline();
    context.db
      .prepare('UPDATE commits SET created_at = ? WHERE id = ?')
      .run(new Date(Date.now() - 11 * 60 * 1000).toISOString(), point.id);

    await patchChapter(chapters[0]!.id, { content: docWithText('primeira edição') });
    let commits = await commitList();
    expect(commits).toHaveLength(2);
    expect(commits[0]?.trigger).toBe('auto');
    expect(
      commits[0]?.changes.some((change) => change.chapterId === chapters[0]!.id),
    ).toBe(true);

    // Logo depois do ponto automático, um novo PATCH não cria outro.
    await patchChapter(chapters[0]!.id, { content: docWithText('segunda edição') });
    commits = await commitList();
    expect(commits).toHaveLength(2);

    context.db
      .prepare('UPDATE commits SET created_at = ? WHERE id = ?')
      .run(new Date(Date.now() - 11 * 60 * 1000).toISOString(), commits[0]!.id);
    await patchChapter(chapters[0]!.id, { content: docWithText('terceira edição') });
    commits = await commitList();
    expect(commits).toHaveLength(3);
    expect(commits[0]?.trigger).toBe('auto');
  });

  it('mantém imagens excluídas para snapshots e as copia no fork', async () => {
    const multipart = buildMultipart({
      filename: 'arquitetura.png',
      contentType: 'image/png',
      data: PNG_1X1,
    });
    const upload = await context.app.inject({
      method: 'POST',
      url: `/api/projects/${project.id}/images`,
      headers: { cookie, ...multipart.headers },
      payload: multipart.payload,
    });
    expect(upload.statusCode).toBe(201);
    const imageId = upload.json<{ image: { id: string } }>().image.id;

    await patchChapter(chapters[0]!.id, { content: docWithFigure(imageId) });
    const withImage = await baseline('Com imagem');

    // O texto atual deixa de usar a imagem e ela é excluída.
    await patchChapter(chapters[0]!.id, { content: docWithText('sem imagem') });
    const removed = await send({
      method: 'DELETE',
      url: `/api/projects/${project.id}/images/${imageId}`,
    });
    expect(removed.statusCode).toBe(204);

    const list = await send({ url: `/api/projects/${project.id}/images` });
    expect(list.json<{ images: unknown[] }>().images).toEqual([]);
    const file = await send({ url: `/api/projects/${project.id}/images/${imageId}/file` });
    expect(file.statusCode).toBe(404);

    // O ponto antigo continua com a imagem disponível.
    const snapshotWithImage = await snapshotChapter(withImage.id, chapters[0]!.id);
    const figure = snapshotWithImage.content?.content?.find(
      (node) => node.type === 'figure',
    );
    expect(figure?.attrs?.imageId).toBe(imageId);

    const forked = await send({
      method: 'POST',
      url: `/api/projects/${project.id}/commits/${withImage.id}/fork`,
      payload: { title: 'Projeto derivado' },
    });
    expect(forked.statusCode).toBe(201);
    const forkedProject = forked.json<{ project: Project }>().project;
    expect(forkedProject.title).toBe('Projeto derivado');
    expect(forkedProject.role).toBe('owner');

    const forkedChapters = await context.app.inject({
      method: 'GET',
      url: `/api/projects/${forkedProject.id}/chapters`,
      headers: { cookie },
    });
    const forkedIds = forkedChapters
      .json<{ chapters: ChapterSummary[] }>()
      .chapters.map((chapter) => chapter.id);
    expect(forkedIds).toHaveLength(chapters.length);

    const forkedChapter = await context.app.inject({
      method: 'GET',
      url: `/api/projects/${forkedProject.id}/chapters/${forkedIds[0]}`,
      headers: { cookie },
    });
    const forkedContent = forkedChapter.json<{ chapter: Chapter }>().chapter.content;
    const forkedFigure = forkedContent.content?.find((node) => node.type === 'figure');
    const newImageId = forkedFigure?.attrs?.imageId as string;
    expect(newImageId).toBeTruthy();
    expect(newImageId).not.toBe(imageId);

    const forkedImages = await context.app.inject({
      method: 'GET',
      url: `/api/projects/${forkedProject.id}/images`,
      headers: { cookie },
    });
    expect(forkedImages.json<{ images: unknown[] }>().images).toHaveLength(1);

    const forkedFile = await context.app.inject({
      method: 'GET',
      url: `/api/projects/${forkedProject.id}/images/${newImageId}/file`,
      headers: { cookie },
    });
    expect(forkedFile.statusCode).toBe(200);
    expect(forkedFile.rawPayload.equals(PNG_1X1)).toBe(true);
  });

  it('não duplica blobs em pontos idênticos', async () => {
    await baseline();
    const before = totalBlobBytes(context.db);
    const commitsBefore = context.db
      .prepare('SELECT COUNT(*) AS total FROM commits WHERE project_id = ?')
      .get(project.id) as { total: number };

    for (let index = 0; index < 5; index += 1) {
      const { statusCode, commit } = await createCommit('auto');
      expect(statusCode).toBe(200);
      expect(commit).toBeNull();
    }

    const after = totalBlobBytes(context.db);
    expect(after).toBe(before);
    const commitsAfter = context.db
      .prepare('SELECT COUNT(*) AS total FROM commits WHERE project_id = ?')
      .get(project.id) as { total: number };
    expect(Number(commitsAfter.total)).toBe(Number(commitsBefore.total));
  });

  it('aplica as permissões do revisor e do editor', async () => {
    const point = await baseline();
    const reviewer = await createUserViaAdmin(context.app, cookie, {
      username: 'revisora',
      password: 'revisora123',
      displayName: 'Revisora',
    });
    const addMember = await send({
      method: 'POST',
      url: `/api/projects/${project.id}/members`,
      payload: { username: reviewer.username, role: 'reviewer' },
    });
    expect(addMember.statusCode).toBe(201);

    const reviewerCookie = await loginAs(context.app, 'revisora', 'revisora123');

    async function asReviewer(options: InjectOptions) {
      return context.app.inject({
        method: options.method ?? 'GET',
        url: options.url,
        headers: { cookie: reviewerCookie },
        ...(options.payload !== undefined ? { payload: options.payload } : {}),
      });
    }

    const readList = await asReviewer({ url: `/api/projects/${project.id}/commits` });
    expect(readList.statusCode).toBe(200);
    const readSnapshot = await asReviewer({
      url: `/api/projects/${project.id}/commits/${point.id}`,
    });
    expect(readSnapshot.statusCode).toBe(200);
    const readChapter = await asReviewer({
      url: `/api/projects/${project.id}/commits/${point.id}/chapters/${chapters[0]!.id}`,
    });
    expect(readChapter.statusCode).toBe(200);

    const denied = [
      { method: 'POST' as const, url: `/api/projects/${project.id}/commits`, payload: { trigger: 'manual' } },
      {
        method: 'PATCH' as const,
        url: `/api/projects/${project.id}/commits/${point.id}`,
        payload: { label: 'x' },
      },
      {
        method: 'POST' as const,
        url: `/api/projects/${project.id}/commits/${point.id}/restore`,
        payload: {},
      },
    ];
    for (const options of denied) {
      const response = await asReviewer(options);
      expect(response.statusCode, `${options.method} ${options.url}`).toBe(403);
    }

    // O revisor pode criar o próprio projeto a partir de um ponto.
    const fork = await asReviewer({
      method: 'POST',
      url: `/api/projects/${project.id}/commits/${point.id}/fork`,
      payload: { title: 'Revisão da orientadora' },
    });
    expect(fork.statusCode).toBe(201);
    const forkedId = fork.json<{ project: Project }>().project.id;

    const projects = await asReviewer({ url: '/api/projects' });
    const list = projects.json<{ projects: Array<{ id: string; role: string }> }>().projects;
    expect(list.find((item) => item.id === forkedId)?.role).toBe('owner');
  });

  it('recusa restaurar capítulo que não faz parte do ponto', async () => {
    const point = await baseline();
    const response = await send({
      method: 'POST',
      url: `/api/projects/${project.id}/commits/${point.id}/restore`,
      payload: { chapterIds: ['capitulo-inexistente'] },
    });
    expect(response.statusCode).toBe(400);
  });

  it('guarda o PDF anexado no ponto, restaura junto com a referência e copia no fork', async () => {
    const pdf = Buffer.from(
      '%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF\n',
      'latin1',
    );

    const createdEntry = await send({
      method: 'POST',
      url: `/api/projects/${project.id}/bib`,
      payload: { key: 'anexo2024', type: 'article', fields: { title: 'Artigo com PDF' } },
    });
    expect(createdEntry.statusCode).toBe(201);
    const entryId = createdEntry.json<{ entry: BibEntry }>().entry.id;

    const multipart = buildMultipart({
      filename: 'estudo.pdf',
      contentType: 'application/pdf',
      data: pdf,
    });
    const upload = await context.app.inject({
      method: 'PUT',
      url: `/api/projects/${project.id}/bib/${entryId}/attachment`,
      headers: { cookie, ...multipart.headers },
      payload: multipart.payload,
    });
    expect(upload.statusCode).toBe(200);

    const point = await baseline('Com anexo');

    // O ponto guarda os metadados do anexo e o identificador da referência.
    const withAttachment = await snapshot(point.id);
    expect(withAttachment.bib).toHaveLength(1);
    expect(withAttachment.bib[0]).toMatchObject({
      key: 'anexo2024',
      attachment: { filename: 'estudo.pdf', size: pdf.length },
    });
    expect((withAttachment.bib[0] as BibEntry & { id?: string }).id).toBe(entryId);

    // Excluir a referência não apaga o PDF: o ponto ainda o referencia.
    const removed = await send({
      method: 'DELETE',
      url: `/api/projects/${project.id}/bib/${entryId}`,
    });
    expect(removed.statusCode).toBe(204);
    const storedFile = path.join(
      context.dataDir,
      'projects',
      project.id,
      'attachments',
      `${entryId}.pdf`,
    );
    expect(existsSync(storedFile)).toBe(true);

    // Restaurar o projeto inteiro traz a referência com o anexo.
    const restore = await send({
      method: 'POST',
      url: `/api/projects/${project.id}/commits/${point.id}/restore`,
      payload: {},
    });
    expect(restore.statusCode).toBe(200);

    const bibAfter = await send({ url: `/api/projects/${project.id}/bib` });
    const restored = bibAfter
      .json<{ entries: BibEntry[] }>()
      .entries.find((entry) => entry.key === 'anexo2024');
    expect(restored?.id).toBe(entryId);
    expect(restored?.attachment).toMatchObject({ filename: 'estudo.pdf', size: pdf.length });

    const download = await send({
      url: `/api/projects/${project.id}/bib/${entryId}/attachment`,
    });
    expect(download.statusCode).toBe(200);
    expect(download.rawPayload.equals(pdf)).toBe(true);

    // O fork copia o PDF para o projeto novo, com identificadores próprios.
    const forked = await send({
      method: 'POST',
      url: `/api/projects/${project.id}/commits/${point.id}/fork`,
      payload: { title: 'Derivado com anexo' },
    });
    expect(forked.statusCode).toBe(201);
    const forkedProject = forked.json<{ project: Project }>().project;

    const forkedBib = await context.app.inject({
      method: 'GET',
      url: `/api/projects/${forkedProject.id}/bib`,
      headers: { cookie },
    });
    const forkedEntry = forkedBib.json<{ entries: BibEntry[] }>().entries[0]!;
    expect(forkedEntry.attachment).toMatchObject({ filename: 'estudo.pdf', size: pdf.length });
    expect(forkedEntry.id).not.toBe(entryId);

    const forkedDownload = await context.app.inject({
      method: 'GET',
      url: `/api/projects/${forkedProject.id}/bib/${forkedEntry.id}/attachment`,
      headers: { cookie },
    });
    expect(forkedDownload.statusCode).toBe(200);
    expect(forkedDownload.rawPayload.equals(pdf)).toBe(true);
    expect(
      existsSync(
        path.join(context.dataDir, 'projects', forkedProject.id, 'attachments', `${forkedEntry.id}.pdf`),
      ),
    ).toBe(true);
  });
});
