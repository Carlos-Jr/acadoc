import { existsSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Acronym, BibEntry, Chapter, ChapterSummary, ImageAsset, Project } from '@editmytex/shared';

import { setBibAttachment } from '../src/db/bib.js';
import { projectImagesDir } from '../src/config.js';
import { attachmentFilePath } from '../src/storage/attachments.js';
import {
  PNG_1X1,
  buildMultipart,
  createProject,
  createTestContext,
  createUserViaAdmin,
  login,
  type TestContext,
} from './helpers.js';

interface ChapterList {
  chapters: ChapterSummary[];
}

describe('duplicar projeto', () => {
  let context: TestContext;
  let cookie: string;
  let source: Project;

  beforeEach(async () => {
    context = await createTestContext();
    ({ cookie } = await login(context.app));
    source = await createProject(context.app, cookie, {
      title: 'Dissertação original',
      template: 'dissertacao',
    });
  });

  afterEach(async () => {
    await context.close();
  });

  it('copia capítulos, imagens, bibliografia, siglas e configurações', async () => {
    // Imagem enviada pelo usuário.
    const multipart = buildMultipart({
      filename: 'arquitetura.png',
      contentType: 'image/png',
      data: PNG_1X1,
    });
    const upload = await context.app.inject({
      method: 'POST',
      url: `/api/projects/${source.id}/images`,
      headers: { cookie, ...multipart.headers },
      payload: multipart.payload,
    });
    expect(upload.statusCode).toBe(201);
    const image = upload.json<{ image: ImageAsset }>().image;

    // Capítulo com figura apontando para a imagem, meta e notas.
    const chaptersResponse = await context.app.inject({
      method: 'GET',
      url: `/api/projects/${source.id}/chapters`,
      headers: { cookie },
    });
    const chapters = chaptersResponse.json<ChapterList>().chapters;
    const firstChapter = chapters[0];
    expect(firstChapter).toBeTruthy();

    const patched = await context.app.inject({
      method: 'PATCH',
      url: `/api/projects/${source.id}/chapters/${firstChapter?.id}`,
      headers: { cookie },
      payload: {
        kind: 'chapter',
        wordGoal: 3500,
        notes: 'Lembrar de revisar a fundamentação.',
        content: {
          type: 'doc',
          content: [
            {
              type: 'heading',
              attrs: { level: 1 },
              content: [{ type: 'text', text: 'Introdução' }],
            },
            {
              type: 'paragraph',
              content: [
                { type: 'text', text: 'A figura a seguir resume a proposta.' },
              ],
            },
            {
              type: 'figure',
              attrs: {
                imageId: image.id,
                caption: 'Arquitetura proposta',
                label: 'fig-arquitetura',
                width: 80,
                source: 'Elaborado pelo autor',
              },
            },
          ],
        },
      },
    });
    expect(patched.statusCode).toBe(200);

    // Referência bibliográfica com PDF anexado.
    const bib = await context.app.inject({
      method: 'POST',
      url: `/api/projects/${source.id}/bib`,
      headers: { cookie },
      payload: {
        key: 'vaswani2017',
        type: 'inproceedings',
        fields: { title: 'Attention is all you need', year: '2017' },
      },
    });
    const entry = bib.json<{ entry: BibEntry }>().entry;
    await writeFile(attachmentFilePath(context.config, source.id, entry.id), '%PDF-1.4');
    setBibAttachment(context.db, source.id, entry.id, {
      filename: 'vaswani2017.pdf',
      size: 8,
      uploadedAt: new Date().toISOString(),
    });

    await context.app.inject({
      method: 'POST',
      url: `/api/projects/${source.id}/acronyms`,
      headers: { cookie },
      payload: { key: 'LLM', long: 'Large Language Model' },
    });

    // Configurações personalizadas.
    const settings = await context.app.inject({
      method: 'PUT',
      url: `/api/projects/${source.id}/settings`,
      headers: { cookie },
      payload: { fontSize: 11, citationStyle: 'apa' },
    });
    expect(settings.statusCode).toBe(200);

    // Membro e comentário não devem ser copiados.
    await createUserViaAdmin(context.app, cookie, {
      username: 'rita',
      password: 'senha1234',
      displayName: 'Rita Revisora',
    });
    const addMember = await context.app.inject({
      method: 'POST',
      url: `/api/projects/${source.id}/members`,
      headers: { cookie },
      payload: { username: 'rita', role: 'reviewer' },
    });
    expect(addMember.statusCode).toBe(201);
    await context.app.inject({
      method: 'POST',
      url: `/api/projects/${source.id}/comments`,
      headers: { cookie },
      payload: {
        chapterId: firstChapter?.id,
        anchor: { quote: 'proposta', prefix: '', suffix: '' },
        body: 'Comentário do original',
      },
    });

    const response = await context.app.inject({
      method: 'POST',
      url: `/api/projects/${source.id}/duplicate`,
      headers: { cookie },
    });
    expect(response.statusCode).toBe(201);
    const copy = response.json<{ project: Project }>().project;

    expect(copy.id).not.toBe(source.id);
    expect(copy.title).toBe('Dissertação original (cópia)');
    expect(copy.role).toBe('owner');
    expect(copy.settings.info.title).toBe('Dissertação original (cópia)');
    expect(copy.settings.fontSize).toBe(11);
    expect(copy.settings.citationStyle).toBe('apa');

    // Capítulos com tipo, meta, notas e conteúdo.
    const copyChaptersResponse = await context.app.inject({
      method: 'GET',
      url: `/api/projects/${copy.id}/chapters`,
      headers: { cookie },
    });
    const copyChapters = copyChaptersResponse.json<ChapterList>().chapters;
    expect(copyChapters).toHaveLength(chapters.length);
    expect(copyChapters[0]).toMatchObject({
      title: 'Introdução',
      kind: 'chapter',
      wordGoal: 3500,
      notes: 'Lembrar de revisar a fundamentação.',
    });

    const copyChapterResponse = await context.app.inject({
      method: 'GET',
      url: `/api/projects/${copy.id}/chapters/${copyChapters[0]?.id}`,
      headers: { cookie },
    });
    const copyChapter = copyChapterResponse.json<{ chapter: Chapter }>().chapter;
    const figure = copyChapter.content.content?.[2];
    expect(figure?.type).toBe('figure');

    // Imagens têm novos ids, arquivos copiados e o conteúdo aponta para o novo id.
    const copyImagesResponse = await context.app.inject({
      method: 'GET',
      url: `/api/projects/${copy.id}/images`,
      headers: { cookie },
    });
    const copyImages = copyImagesResponse.json<{ images: ImageAsset[] }>().images;
    expect(copyImages).toHaveLength(1);
    const copiedImage = copyImages[0];
    expect(copiedImage?.id).not.toBe(image.id);
    expect(copiedImage?.filename).toBe('arquitetura.png');
    expect(figure?.attrs?.imageId).toBe(copiedImage?.id);
    expect(
      existsSync(projectImagesDir(context.config, copy.id)),
    ).toBe(true);

    // Bibliografia com o anexo copiado.
    const copyBib = await context.app.inject({
      method: 'GET',
      url: `/api/projects/${copy.id}/bib`,
      headers: { cookie },
    });
    const copyEntries = copyBib.json<{ entries: BibEntry[] }>().entries;
    expect(copyEntries).toHaveLength(1);
    expect(copyEntries[0]).toMatchObject({
      key: 'vaswani2017',
      type: 'inproceedings',
      fields: { title: 'Attention is all you need', year: '2017' },
    });
    expect(copyEntries[0]?.id).not.toBe(entry.id);
    expect(copyEntries[0]?.attachment?.filename).toBe('vaswani2017.pdf');
    expect(
      existsSync(
        attachmentFilePath(context.config, copy.id, copyEntries[0]?.id ?? ''),
      ),
    ).toBe(true);

    // Siglas copiadas.
    const copyAcronyms = await context.app.inject({
      method: 'GET',
      url: `/api/projects/${copy.id}/acronyms`,
      headers: { cookie },
    });
    expect(
      copyAcronyms.json<{ acronyms: Acronym[] }>().acronyms.map((item) => item.key),
    ).toEqual(['LLM']);

    // Membros e comentários não são copiados.
    const copyMembers = await context.app.inject({
      method: 'GET',
      url: `/api/projects/${copy.id}/members`,
      headers: { cookie },
    });
    expect(copyMembers.json<{ members: unknown[] }>().members).toHaveLength(1);

    const copyComments = await context.app.inject({
      method: 'GET',
      url: `/api/projects/${copy.id}/comments`,
      headers: { cookie },
    });
    expect(copyComments.json<{ comments: unknown[] }>().comments).toHaveLength(0);
  });

  it('o original continua intacto', async () => {
    const response = await context.app.inject({
      method: 'POST',
      url: `/api/projects/${source.id}/duplicate`,
      headers: { cookie },
    });
    const copy = response.json<{ project: Project }>().project;

    const original = await context.app.inject({
      method: 'GET',
      url: `/api/projects/${source.id}`,
      headers: { cookie },
    });
    expect(original.json<{ project: Project }>().project.title).toBe('Dissertação original');

    const removeCopy = await context.app.inject({
      method: 'DELETE',
      url: `/api/projects/${copy.id}`,
      headers: { cookie },
    });
    expect(removeCopy.statusCode).toBe(204);

    const originalStillThere = await context.app.inject({
      method: 'GET',
      url: `/api/projects/${source.id}`,
      headers: { cookie },
    });
    expect(originalStillThere.statusCode).toBe(200);
  });
});
