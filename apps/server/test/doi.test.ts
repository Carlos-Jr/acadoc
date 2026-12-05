import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import type { FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BibEntryInput } from '@editmytex/shared';

import { buildApp } from '../src/app.js';
import { ensureAdmin } from '../src/auth/admin.js';
import { createGuards } from '../src/auth/guard.js';
import { loadConfig, type Config } from '../src/config.js';
import { migrate, openDatabase } from '../src/db/index.js';
import {
  bibEntryFromCrossref,
  bibTypeFromCrossref,
  normalizeDoi,
  registerDoiRoutes,
} from '../src/routes/doi.js';
import {
  createProject,
  createUserViaAdmin,
  login,
  loginAs,
} from './helpers.js';

interface Context {
  app: FastifyInstance;
  db: DatabaseSync;
  config: Config;
  dataDir: string;
  close: () => Promise<void>;
}

const FIXTURES = new URL('./fixtures/doi/', import.meta.url);

async function fixture(name: string): Promise<unknown> {
  return JSON.parse(await readFile(new URL(`${name}.json`, FIXTURES), 'utf8')) as unknown;
}

async function createContext(): Promise<Context> {
  const dataDir = await mkdtemp(path.join(tmpdir(), 'editmytex-doi-'));
  const config = loadConfig({
    NODE_ENV: 'test',
    DATA_DIR: dataDir,
    ADMIN_USERNAME: 'admin',
    ADMIN_PASSWORD: 'admin1234',
    PORT: '0',
  } as NodeJS.ProcessEnv);

  const db = openDatabase(path.join(dataDir, 'editmytex.db'));
  migrate(db);
  await ensureAdmin(db, config);

  const app = await buildApp({ config, db });
  if (!app.hasRoute({ method: 'POST', url: '/api/projects/:id/bib/doi' })) {
    registerDoiRoutes(app, { db, config, guards: createGuards(db, config) });
  }
  await app.ready();

  return {
    app,
    db,
    config,
    dataDir,
    close: async () => {
      await app.close();
      db.close();
      await rm(dataDir, { recursive: true, force: true });
    },
  };
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function bibtexResponse(body: string): Response {
  return new Response(body, { status: 200, headers: { 'content-type': 'application/x-bibtex' } });
}

async function lookup(
  context: Context,
  cookie: string,
  projectId: string,
  doi: string,
) {
  return context.app.inject({
    method: 'POST',
    url: `/api/projects/${projectId}/bib/doi`,
    headers: { cookie },
    payload: { doi },
  });
}

function addMember(db: DatabaseSync, projectId: string, userId: string, role: string): void {
  db.prepare(
    'INSERT INTO project_members (project_id, user_id, role, created_at) VALUES (?, ?, ?, ?)',
  ).run(projectId, userId, role, new Date().toISOString());
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('consulta de DOI', () => {
  let context: Context;

  beforeEach(async () => {
    context = await createContext();
  });

  afterEach(async () => {
    await context.close();
  });

  it('preenche artigo de periódico com os metadados completos do Crossref', async () => {
    const article = await fixture('article');
    const fetchMock = vi.fn(async () => jsonResponse(article));
    vi.stubGlobal('fetch', fetchMock);

    const { cookie } = await login(context.app);
    const project = await createProject(context.app, cookie);

    const response = await lookup(context, cookie, project.id, '10.1038/nature14539');
    expect(response.statusCode).toBe(200);
    const entry = response.json<{ entry: BibEntryInput }>().entry;

    expect(entry).toMatchObject({
      key: 'lecun2015',
      type: 'article',
      fields: {
        title: 'DEEP LEARNING',
        author: 'LeCun, Yann and Bengio, Yoshua and Hinton, Geoffrey',
        journal: 'Nature',
        volume: '521',
        number: '7553',
        pages: '436--444',
        publisher: 'Springer Science and Business Media LLC',
        year: '2015',
        month: '5',
        doi: '10.1038/nature14539',
        url: 'https://doi.org/10.1038/nature14539',
        issn: '0028-0836',
      },
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://api.crossref.org/works/10.1038/nature14539');
    expect((init.headers as Record<string, string>).Accept).toBe('application/json');
  });

  it('converte trabalho de evento em inproceedings', async () => {
    const proceedings = await fixture('inproceedings');
    vi.stubGlobal('fetch', vi.fn(async () => jsonResponse(proceedings)));

    const { cookie } = await login(context.app);
    const project = await createProject(context.app, cookie);

    const response = await lookup(context, cookie, project.id, '10.1109/CVPR.2016.90');
    expect(response.statusCode).toBe(200);
    const entry = response.json<{ entry: BibEntryInput }>().entry;

    expect(entry).toMatchObject({
      key: 'he2016',
      type: 'inproceedings',
      fields: {
        title: 'DEEP RESIDUAL LEARNING FOR IMAGE RECOGNITION',
        author: 'He, Kaiming and Zhang, Xiangyu and Ren, Shaoqing and Sun, Jian',
        booktitle: '2016 IEEE Conference on Computer Vision and Pattern Recognition (CVPR)',
        pages: '770--778',
        publisher: 'IEEE',
        year: '2016',
        month: '6',
        doi: '10.1109/cvpr.2016.90',
      },
    });
    expect(entry.fields.journal).toBeUndefined();
  });

  it('converte capítulo de livro em incollection com série, ISBN e ISSN', async () => {
    const chapter = await fixture('book-chapter');
    vi.stubGlobal('fetch', vi.fn(async () => jsonResponse(chapter)));

    const { cookie } = await login(context.app);
    const project = await createProject(context.app, cookie);

    const response = await lookup(context, cookie, project.id, '10.1007/978-3-319-24574-4_28');
    expect(response.statusCode).toBe(200);
    const entry = response.json<{ entry: BibEntryInput }>().entry;

    expect(entry).toMatchObject({
      key: 'ronneberger2015',
      type: 'incollection',
      fields: {
        title: 'U-NET: CONVOLUTIONAL NETWORKS FOR BIOMEDICAL IMAGE SEGMENTATION',
        author: 'Ronneberger, Olaf and Fischer, Philipp and Brox, Thomas',
        booktitle:
          'Medical Image Computing and Computer-Assisted Intervention – MICCAI 2015',
        series: 'Lecture Notes in Computer Science',
        pages: '234--241',
        publisher: 'Springer International Publishing',
        address: 'Cham',
        year: '2015',
        isbn: '9783319245737',
        issn: '0302-9743',
      },
    });
  });

  it('usa o BibTeX do doi.org quando o Crossref falha', async () => {
    const bibtex = [
      '@article{lecun2015,',
      '  author = {LeCun, Yann and Bengio, Yoshua and Hinton, Geoffrey},',
      '  title = {Deep learning},',
      '  journal = {Nature},',
      '  volume = {521},',
      '  number = {7553},',
      '  pages = {436--444},',
      '  year = {2015},',
      '  doi = {10.1038/nature14539}',
      '}',
    ].join('\n');

    const fetchMock = vi.fn(async (input: string | URL | Request) => {
      const url = String(input);
      if (url.startsWith('https://api.crossref.org/')) {
        return new Response('indisponível', { status: 503 });
      }
      return bibtexResponse(bibtex);
    });
    vi.stubGlobal('fetch', fetchMock);

    const { cookie } = await login(context.app);
    const project = await createProject(context.app, cookie);

    const response = await lookup(context, cookie, project.id, '10.1038/nature14539');
    expect(response.statusCode).toBe(200);
    const entry = response.json<{ entry: BibEntryInput }>().entry;
    expect(entry).toMatchObject({
      key: 'lecun2015',
      type: 'article',
      fields: {
        title: 'DEEP LEARNING',
        author: 'LeCun, Yann and Bengio, Yoshua and Hinton, Geoffrey',
        journal: 'Nature',
        year: '2015',
        volume: '521',
      },
    });

    const urls = fetchMock.mock.calls.map(([input]) => String(input));
    expect(urls.some((url) => url.startsWith('https://doi.org/'))).toBe(true);
  });

  it('devolve 404 quando o DOI não existe nas duas fontes', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('não encontrado', { status: 404 })),
    );

    const { cookie } = await login(context.app);
    const project = await createProject(context.app, cookie);

    const response = await lookup(context, cookie, project.id, '10.9999/inexistente');
    expect(response.statusCode).toBe(404);
    expect(response.json()).toMatchObject({ error: 'not_found' });
  });

  it('devolve 502 quando as duas fontes estão indisponíveis', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new Error('sem rede');
      }),
    );

    const { cookie } = await login(context.app);
    const project = await createProject(context.app, cookie);

    const response = await lookup(context, cookie, project.id, '10.1038/nature14539');
    expect(response.statusCode).toBe(502);
    expect(response.json()).toMatchObject({ error: 'lookup_failed' });
  });

  it('rejeita DOI inválido sem consultar a rede', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    const { cookie } = await login(context.app);
    const project = await createProject(context.app, cookie);

    const response = await lookup(context, cookie, project.id, 'site-invalido');
    expect(response.statusCode).toBe(400);
    expect(response.json()).toMatchObject({ error: 'validation' });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('sugere chave única quando sobrenome e ano já existem', async () => {
    const article = await fixture('article');
    vi.stubGlobal('fetch', vi.fn(async () => jsonResponse(article)));

    const { cookie } = await login(context.app);
    const project = await createProject(context.app, cookie);

    const existing = await context.app.inject({
      method: 'POST',
      url: `/api/projects/${project.id}/bib`,
      headers: { cookie },
      payload: { key: 'lecun2015', type: 'article', fields: { title: 'Outro' } },
    });
    expect(existing.statusCode).toBe(201);

    const response = await lookup(context, cookie, project.id, '10.1038/nature14539');
    expect(response.statusCode).toBe(200);
    expect(response.json<{ entry: BibEntryInput }>().entry.key).toBe('lecun2015a');
  });

  it('aceita o DOI em formato de URL e o codifica na consulta', async () => {
    const chapter = await fixture('book-chapter');
    const fetchMock = vi.fn(async () => jsonResponse(chapter));
    vi.stubGlobal('fetch', fetchMock);

    const { cookie } = await login(context.app);
    const project = await createProject(context.app, cookie);

    const response = await lookup(
      context,
      cookie,
      project.id,
      'https://doi.org/10.1007/978-3-319-24574-4_28',
    );
    expect(response.statusCode).toBe(200);
    const [url] = fetchMock.mock.calls[0] as unknown as [string];
    expect(url).toBe('https://api.crossref.org/works/10.1007/978-3-319-24574-4_28');
  });

  it('exige papel de editor para consultar', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    const { cookie } = await login(context.app);
    const project = await createProject(context.app, cookie);

    const reviewer = await createUserViaAdmin(context.app, cookie, {
      username: 'revisor',
      password: 'revisor123',
      displayName: 'Revisor',
    });
    addMember(context.db, project.id, reviewer.id, 'reviewer');
    const reviewerCookie = await loginAs(context.app, 'revisor', 'revisor123');

    const response = await lookup(context, reviewerCookie, project.id, '10.1038/nature14539');
    expect(response.statusCode).toBe(403);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('devolve 404 para projeto de outro usuário', async () => {
    const { cookie } = await login(context.app);
    const project = await createProject(context.app, cookie);
    await createUserViaAdmin(context.app, cookie, {
      username: 'estranho',
      password: 'estranho123',
      displayName: 'Estranho',
    });
    const outsiderCookie = await loginAs(context.app, 'estranho', 'estranho123');

    const response = await lookup(context, outsiderCookie, project.id, '10.1038/nature14539');
    expect(response.statusCode).toBe(404);
  });
});

describe('conversão de metadados do Crossref', () => {
  it('decodifica entidades HTML, remove marcação e usa caixa alta no título', () => {
    const draft = bibEntryFromCrossref(
      {
        type: 'journal-article',
        title: ['Ensino de <i>Machine Learning</i> &amp; Computa&ccedil;&atilde;o'],
        author: [{ family: 'Silva', given: 'João' }],
        'container-title': ['Revista Brasileira de Computação'],
        issued: { 'date-parts': [[2024, 3]] },
        doi: '10.1000/exemplo',
        URL: 'https://doi.org/10.1000/exemplo',
      },
      '10.1000/exemplo',
    );

    expect(draft.fields.title).toBe('ENSINO DE MACHINE LEARNING & COMPUTAÇÃO');
    expect(draft.fields.author).toBe('Silva, João');
    expect(draft.fields.journal).toBe('Revista Brasileira de Computação');
    expect(draft.fields.month).toBe('3');
    expect(draft.suggestedKey).toBe('silva2024');
  });

  it('mapeia os tipos do Crossref para o contrato', () => {
    expect(bibTypeFromCrossref('journal-article')).toBe('article');
    expect(bibTypeFromCrossref('proceedings-article')).toBe('inproceedings');
    expect(bibTypeFromCrossref('book')).toBe('book');
    expect(bibTypeFromCrossref('book-chapter')).toBe('incollection');
    expect(bibTypeFromCrossref('dissertation')).toBe('phdthesis');
    expect(
      bibTypeFromCrossref('dissertation', { degree: ['Master of Science'] }),
    ).toBe('mastersthesis');
    expect(bibTypeFromCrossref('report')).toBe('techreport');
    expect(bibTypeFromCrossref('posted-content')).toBe('misc');
  });

  it('normaliza DOI puro, com prefixo e URL', () => {
    expect(normalizeDoi('10.1038/nature14539')).toBe('10.1038/nature14539');
    expect(normalizeDoi('doi: 10.1038/nature14539')).toBe('10.1038/nature14539');
    expect(normalizeDoi('https://dx.doi.org/10.1038/nature14539')).toBe(
      '10.1038/nature14539',
    );
    expect(normalizeDoi('natureza')).toBeNull();
  });
});
