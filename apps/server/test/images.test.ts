import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { ImageAsset } from '@acadoc/shared';

import {
  buildMultipart,
  createProject,
  createTestContext,
  createUserViaAdmin,
  login,
  loginAs,
  PNG_1X1,
  type TestContext,
} from './helpers.js';

describe('imagens', () => {
  let context: TestContext;

  beforeEach(async () => {
    context = await createTestContext();
  });

  afterEach(async () => {
    await context.close();
  });

  it('envia uma imagem PNG real, lista, edita e remove', async () => {
    const { cookie } = await login(context.app);
    const project = await createProject(context.app, cookie);

    const upload = buildMultipart({
      filename: 'figura teste.png',
      contentType: 'image/png',
      data: PNG_1X1,
    });
    const uploaded = await context.app.inject({
      method: 'POST',
      url: `/api/projects/${project.id}/images`,
      headers: { ...upload.headers, cookie },
      payload: upload.payload,
    });
    expect(uploaded.statusCode).toBe(201);

    const image = uploaded.json<{ image: ImageAsset }>().image;
    expect(image).toMatchObject({
      projectId: project.id,
      filename: 'figura teste.png',
      mimeType: 'image/png',
      defaultLabel: 'fig-figura-teste',
      defaultCaption: 'figura teste',
      size: PNG_1X1.length,
    });

    const storedPath = path.join(
      context.dataDir,
      'projects',
      project.id,
      'images',
      `${image.id}.png`,
    );
    const stored = await readFile(storedPath);
    expect(stored.equals(PNG_1X1)).toBe(true);

    const list = await context.app.inject({
      method: 'GET',
      url: `/api/projects/${project.id}/images`,
      headers: { cookie },
    });
    expect(list.statusCode).toBe(200);
    expect(list.json<{ images: ImageAsset[] }>().images).toHaveLength(1);

    const file = await context.app.inject({
      method: 'GET',
      url: `/api/projects/${project.id}/images/${image.id}/file`,
      headers: { cookie },
    });
    expect(file.statusCode).toBe(200);
    expect(file.headers['content-type']).toBe('image/png');
    expect(file.rawPayload.equals(PNG_1X1)).toBe(true);

    const patched = await context.app.inject({
      method: 'PATCH',
      url: `/api/projects/${project.id}/images/${image.id}`,
      headers: { cookie },
      payload: { defaultLabel: 'fig-outra', defaultCaption: 'Outra legenda', filename: 'nova.png' },
    });
    expect(patched.statusCode).toBe(200);
    expect(patched.json()).toMatchObject({
      image: {
        defaultLabel: 'fig-outra',
        defaultCaption: 'Outra legenda',
        filename: 'nova.png',
      },
    });

    const removed = await context.app.inject({
      method: 'DELETE',
      url: `/api/projects/${project.id}/images/${image.id}`,
      headers: { cookie },
    });
    expect(removed.statusCode).toBe(204);

    await expect(stat(storedPath)).rejects.toThrow();

    const fileAfter = await context.app.inject({
      method: 'GET',
      url: `/api/projects/${project.id}/images/${image.id}/file`,
      headers: { cookie },
    });
    expect(fileAfter.statusCode).toBe(404);
  });

  it('rejeita arquivos que não são imagem válida pelos magic bytes', async () => {
    const { cookie } = await login(context.app);
    const project = await createProject(context.app, cookie);

    const upload = buildMultipart({
      filename: 'falso.png',
      contentType: 'image/png',
      data: Buffer.from('isto não é uma imagem'),
    });
    const response = await context.app.inject({
      method: 'POST',
      url: `/api/projects/${project.id}/images`,
      headers: { ...upload.headers, cookie },
      payload: upload.payload,
    });
    expect(response.statusCode).toBe(400);
    expect(response.json()).toMatchObject({ error: 'invalid_file_type' });
  });

  it('aceita SVG válido e rejeita upload sem arquivo', async () => {
    const { cookie } = await login(context.app);
    const project = await createProject(context.app, cookie);

    const svg = Buffer.from(
      '<?xml version="1.0"?><svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"></svg>',
    );
    const upload = buildMultipart({
      filename: 'diagrama.svg',
      contentType: 'image/svg+xml',
      data: svg,
    });
    const uploaded = await context.app.inject({
      method: 'POST',
      url: `/api/projects/${project.id}/images`,
      headers: { ...upload.headers, cookie },
      payload: upload.payload,
    });
    expect(uploaded.statusCode).toBe(201);
    expect(uploaded.json()).toMatchObject({
      image: { mimeType: 'image/svg+xml', defaultLabel: 'fig-diagrama' },
    });

    const empty = buildMultipart({ filename: 'x.png', contentType: 'image/png', data: Buffer.alloc(0) });
    const noFile = await context.app.inject({
      method: 'POST',
      url: `/api/projects/${project.id}/images`,
      headers: { ...empty.headers, cookie },
      payload: empty.payload,
    });
    expect(noFile.statusCode).toBe(400);
  });

  it('rejeita arquivos acima de 15 MB', async () => {
    const { cookie } = await login(context.app);
    const project = await createProject(context.app, cookie);

    const tooLarge = Buffer.alloc(15 * 1024 * 1024 + 1);
    PNG_1X1.copy(tooLarge, 0);
    const upload = buildMultipart({
      filename: 'grande.png',
      contentType: 'image/png',
      data: tooLarge,
    });

    const response = await context.app.inject({
      method: 'POST',
      url: `/api/projects/${project.id}/images`,
      headers: { ...upload.headers, cookie },
      payload: upload.payload,
    });
    expect(response.statusCode).toBe(413);
    expect(response.json()).toMatchObject({ error: 'file_too_large' });
  });

  it('isola as imagens por usuário', async () => {
    const { cookie: adminCookie } = await login(context.app);
    await createUserViaAdmin(context.app, adminCookie, {
      username: 'maria',
      password: 'senha1234',
    });
    const mariaCookie = await loginAs(context.app, 'maria', 'senha1234');
    const project = await createProject(context.app, mariaCookie);

    const upload = buildMultipart({
      filename: 'figura.png',
      contentType: 'image/png',
      data: PNG_1X1,
    });
    const uploaded = await context.app.inject({
      method: 'POST',
      url: `/api/projects/${project.id}/images`,
      headers: { ...upload.headers, cookie: adminCookie },
      payload: upload.payload,
    });
    expect(uploaded.statusCode).toBe(404);

    const list = await context.app.inject({
      method: 'GET',
      url: `/api/projects/${project.id}/images`,
      headers: { cookie: adminCookie },
    });
    expect(list.statusCode).toBe(404);
  });
});
