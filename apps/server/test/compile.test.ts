import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CompileJob } from '@editmytex/shared';

import {
  createProject,
  createTestContext,
  createUserViaAdmin,
  delay,
  login,
  loginAs,
  type TestContext,
} from './helpers.js';
import { compileProject } from '../src/compiler/index.js';
import type { CompileInput, CompileResult } from '../src/compiler/types.js';

vi.mock('../src/compiler/index.js', () => ({
  compileProject: vi.fn(),
}));

const compileMock = vi.mocked(compileProject);

async function waitForJob(
  context: TestContext,
  cookie: string,
  projectId: string,
  jobId: string,
): Promise<CompileJob> {
  for (let attempt = 0; attempt < 300; attempt += 1) {
    const response = await context.app.inject({
      method: 'GET',
      url: `/api/projects/${projectId}/compile/${jobId}`,
      headers: { cookie },
    });
    expect(response.statusCode).toBe(200);
    const job = response.json<{ job: CompileJob }>().job;
    if (job.status === 'success' || job.status === 'error') return job;
    await delay(10);
  }
  throw new Error('Tempo esgotado aguardando a compilação.');
}

async function waitForStatus(
  context: TestContext,
  cookie: string,
  projectId: string,
  jobId: string,
  status: CompileJob['status'],
): Promise<CompileJob> {
  for (let attempt = 0; attempt < 300; attempt += 1) {
    const response = await context.app.inject({
      method: 'GET',
      url: `/api/projects/${projectId}/compile/${jobId}`,
      headers: { cookie },
    });
    const job = response.json<{ job: CompileJob }>().job;
    if (job.status === status) return job;
    await delay(10);
  }
  throw new Error(`Tempo esgotado aguardando o status ${status}.`);
}

describe('compilação', () => {
  let context: TestContext;

  beforeEach(async () => {
    context = await createTestContext();
    compileMock.mockReset();
  });

  afterEach(async () => {
    compileMock.mockReset();
    await context.close();
  });

  it('cria o job, compila em segundo plano e disponibiliza o PDF', async () => {
    const { cookie } = await login(context.app);
    const project = await createProject(context.app, cookie, { title: 'Compilável' });

    const chaptersResponse = await context.app.inject({
      method: 'GET',
      url: `/api/projects/${project.id}/chapters`,
      headers: { cookie },
    });
    const chapterList = chaptersResponse.json<{
      chapters: { id: string; included: boolean }[];
    }>().chapters;
    const excluded = chapterList[0];
    expect(excluded).toBeTruthy();
    const excludedResponse = await context.app.inject({
      method: 'PATCH',
      url: `/api/projects/${project.id}/chapters/${excluded?.id ?? ''}`,
      headers: { cookie },
      payload: { included: false },
    });
    expect(excludedResponse.statusCode).toBe(200);

    let received: CompileInput | null = null;
    compileMock.mockImplementation(async (input) => {
      received = input;
      await mkdir(input.workDir, { recursive: true });
      const pdfPath = path.join(input.workDir, 'documento.pdf');
      await writeFile(pdfPath, Buffer.from('%PDF-1.4\nconteudo-falso\n'));
      return { ok: true, pdfPath };
    });

    const started = await context.app.inject({
      method: 'POST',
      url: `/api/projects/${project.id}/compile`,
      headers: { cookie },
    });
    expect(started.statusCode).toBe(202);
    const startedJob = started.json<{ job: CompileJob }>().job;
    expect(startedJob.projectId).toBe(project.id);
    expect(startedJob.status).toBe('queued');
    // Sem corpo o job é completo.
    expect(startedJob.mode).toBe('full');

    const job = await waitForJob(context, cookie, project.id, startedJob.id);
    expect(job.status).toBe('success');
    expect(job.message).toBeNull();
    expect(job.finishedAt).not.toBeNull();

    const input = received as CompileInput | null;
    expect(input).not.toBeNull();
    expect(input?.project.id).toBe(project.id);
    expect(input?.chapters).toHaveLength(4);
    expect(input?.chapters.every((chapter) => chapter.included)).toBe(true);
    expect(input?.chapters.some((chapter) => chapter.id === excluded?.id)).toBe(false);
    expect(input?.workDir).toBe(
      path.join(context.dataDir, 'projects', project.id, 'builds', startedJob.id),
    );
    expect(input?.bib).toEqual([]);

    const pdf = await context.app.inject({
      method: 'GET',
      url: `/api/projects/${project.id}/compile/${startedJob.id}/pdf`,
      headers: { cookie },
    });
    expect(pdf.statusCode).toBe(200);
    expect(pdf.headers['content-type']).toBe('application/pdf');
    expect(pdf.headers['content-disposition']).toContain('inline');
    expect(pdf.rawPayload.subarray(0, 4).toString()).toBe('%PDF');

    const download = await context.app.inject({
      method: 'GET',
      url: `/api/projects/${project.id}/compile/${startedJob.id}/pdf?download=1`,
      headers: { cookie },
    });
    expect(download.statusCode).toBe(200);
    expect(download.headers['content-disposition']).toContain('attachment');
  });

  it('grava o modo do PDF e o repassa ao compilador', async () => {
    const { cookie } = await login(context.app);
    const project = await createProject(context.app, cookie);

    let received: CompileInput | null = null;
    compileMock.mockImplementation(async (input) => {
      received = input;
      await mkdir(input.workDir, { recursive: true });
      const pdfPath = path.join(input.workDir, 'rascunho.pdf');
      await writeFile(pdfPath, Buffer.from('%PDF-1.4\nrascunho\n'));
      return { ok: true, pdfPath };
    });

    const started = await context.app.inject({
      method: 'POST',
      url: `/api/projects/${project.id}/compile`,
      headers: { cookie },
      payload: { mode: 'draft' },
    });
    expect(started.statusCode).toBe(202);
    const startedJob = started.json<{ job: CompileJob }>().job;
    expect(startedJob.mode).toBe('draft');

    const job = await waitForJob(context, cookie, project.id, startedJob.id);
    expect(job.status).toBe('success');
    expect(job.mode).toBe('draft');

    const input = received as CompileInput | null;
    expect(input?.mode).toBe('draft');

    // O modo fica gravado no banco, não só na resposta.
    const row = context.db
      .prepare('SELECT mode FROM compile_jobs WHERE id = ?')
      .get(startedJob.id) as { mode: string };
    expect(row.mode).toBe('draft');

    // A rota de status devolve o mesmo modo.
    const status = await context.app.inject({
      method: 'GET',
      url: `/api/projects/${project.id}/compile/${startedJob.id}`,
      headers: { cookie },
    });
    expect(status.json<{ job: CompileJob }>().job.mode).toBe('draft');
  });

  it('recusa um modo de compilação desconhecido', async () => {
    const { cookie } = await login(context.app);
    const project = await createProject(context.app, cookie);

    for (const payload of [{ mode: 'rapido' }, { mode: 1 }, { mode: 'FULL' }]) {
      const response = await context.app.inject({
        method: 'POST',
        url: `/api/projects/${project.id}/compile`,
        headers: { cookie },
        payload,
      });
      expect(response.statusCode, JSON.stringify(payload)).toBe(400);
      expect(response.json()).toMatchObject({ error: 'validation' });
    }
    expect(compileMock).not.toHaveBeenCalled();
  });

  it('envia as siglas do projeto ao compilador', async () => {
    const { cookie } = await login(context.app);
    const project = await createProject(context.app, cookie);

    const created = await context.app.inject({
      method: 'POST',
      url: `/api/projects/${project.id}/acronyms`,
      headers: { cookie },
      payload: { key: 'LLM', long: 'Large Language Model' },
    });
    expect(created.statusCode).toBe(201);

    let received: CompileInput | null = null;
    compileMock.mockImplementation(async (input) => {
      received = input;
      await mkdir(input.workDir, { recursive: true });
      const pdfPath = path.join(input.workDir, 'documento.pdf');
      await writeFile(pdfPath, Buffer.from('%PDF-1.4\n'));
      return { ok: true, pdfPath };
    });

    const started = await context.app.inject({
      method: 'POST',
      url: `/api/projects/${project.id}/compile`,
      headers: { cookie },
    });
    const jobId = started.json<{ job: CompileJob }>().job.id;
    await waitForJob(context, cookie, project.id, jobId);

    const input = received as CompileInput | null;
    expect(input?.acronyms).toEqual([
      expect.objectContaining({ key: 'LLM', long: 'Large Language Model' }),
    ]);
  });

  it('registra a mensagem amigável quando a compilação falha', async () => {
    const { cookie } = await login(context.app);
    const project = await createProject(context.app, cookie);

    compileMock.mockResolvedValue({
      ok: false,
      message: 'Não foi possível gerar o PDF por causa de uma equação inválida.',
      logPath: '/tmp/build.log',
    });

    const started = await context.app.inject({
      method: 'POST',
      url: `/api/projects/${project.id}/compile`,
      headers: { cookie },
    });
    expect(started.statusCode).toBe(202);
    const jobId = started.json<{ job: CompileJob }>().job.id;

    const job = await waitForJob(context, cookie, project.id, jobId);
    expect(job.status).toBe('error');
    expect(job.message).toBe('Não foi possível gerar o PDF por causa de uma equação inválida.');

    const pdf = await context.app.inject({
      method: 'GET',
      url: `/api/projects/${project.id}/compile/${jobId}/pdf`,
      headers: { cookie },
    });
    expect(pdf.statusCode).toBe(409);
    expect(pdf.json()).toMatchObject({ error: 'not_ready' });
  });

  it('guarda os detalhes do erro e serve o registro completo sem os caminhos internos', async () => {
    const { cookie } = await login(context.app);
    const project = await createProject(context.app, cookie);

    compileMock.mockImplementation(async (input: CompileInput): Promise<CompileResult> => {
      await mkdir(input.workDir, { recursive: true });
      const logPath = path.join(input.workDir, 'build.log');
      await writeFile(
        logPath,
        `$ pandoc ${input.workDir}/chapters.md --output ${input.workDir}/build.pdf\n` +
          '! LaTeX Error: Unicode character ⁻ (U+207B)\n',
        'utf8',
      );
      return {
        ok: false,
        message: 'O caractere "⁻" não pôde ser representado no PDF.',
        logPath,
        details: {
          location: {
            area: 'chapter',
            chapter: 'Metodologia',
            chapterId: 'cap-1',
            section: null,
            excerpt: '1,0 min⁻¹',
            search: '⁻',
          },
          character: { char: '⁻', codePoint: 'U+207B', name: 'sinal de menos sobrescrito', invisible: false },
          occurrences: [],
          latexError: '! LaTeX Error: Unicode character ⁻ (U+207B)',
        },
      };
    });

    const started = await context.app.inject({
      method: 'POST',
      url: `/api/projects/${project.id}/compile`,
      headers: { cookie },
    });
    const jobId = started.json<{ job: CompileJob }>().job.id;

    const job = await waitForJob(context, cookie, project.id, jobId);
    expect(job.status).toBe('error');
    expect(job.logAvailable).toBe(true);
    expect(job.details?.location?.chapter).toBe('Metodologia');
    expect(job.details?.character?.codePoint).toBe('U+207B');
    expect(job.details?.latexError).toContain('Unicode character');

    const log = await context.app.inject({
      method: 'GET',
      url: `/api/projects/${project.id}/compile/${jobId}/log`,
      headers: { cookie },
    });
    expect(log.statusCode).toBe(200);
    expect(log.headers['content-type']).toContain('text/plain');
    expect(log.body).toContain('Unicode character ⁻');
    expect(log.body).toContain('$ pandoc chapters.md --output build.pdf');
    expect(log.body).not.toContain(project.id);
  });

  it('responde 404 ao registro de um job sem registro', async () => {
    const { cookie } = await login(context.app);
    const project = await createProject(context.app, cookie);

    compileMock.mockResolvedValue({ ok: false, message: 'Falhou.', logPath: null });

    const started = await context.app.inject({
      method: 'POST',
      url: `/api/projects/${project.id}/compile`,
      headers: { cookie },
    });
    const jobId = started.json<{ job: CompileJob }>().job.id;
    const job = await waitForJob(context, cookie, project.id, jobId);
    expect(job.logAvailable).toBe(false);
    expect(job.details).toBeNull();

    const log = await context.app.inject({
      method: 'GET',
      url: `/api/projects/${project.id}/compile/${jobId}/log`,
      headers: { cookie },
    });
    expect(log.statusCode).toBe(404);
  });

  it('converte exceções inesperadas do compilador em mensagem amigável', async () => {
    const { cookie } = await login(context.app);
    const project = await createProject(context.app, cookie);

    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    compileMock.mockRejectedValue(new Error('falha inesperada'));

    try {
      const started = await context.app.inject({
        method: 'POST',
        url: `/api/projects/${project.id}/compile`,
        headers: { cookie },
      });
      const jobId = started.json<{ job: CompileJob }>().job.id;

      const job = await waitForJob(context, cookie, project.id, jobId);
      expect(job.status).toBe('error');
      expect(job.message).toBe(
        'Não foi possível gerar o PDF. Revise o documento e tente novamente.',
      );
    } finally {
      errorSpy.mockRestore();
    }
  });

  it('mantém no máximo um job ativo por projeto', async () => {
    const { cookie } = await login(context.app);
    const project = await createProject(context.app, cookie);

    let finish: ((result: CompileResult) => void) | null = null;
    compileMock.mockImplementation(
      () =>
        new Promise<CompileResult>((resolve) => {
          finish = resolve;
        }),
    );

    const first = await context.app.inject({
      method: 'POST',
      url: `/api/projects/${project.id}/compile`,
      headers: { cookie },
    });
    const firstJob = first.json<{ job: CompileJob }>().job;
    await waitForStatus(context, cookie, project.id, firstJob.id, 'running');
    // O status 'running' é gravado antes de o compilador ser chamado.
    await vi.waitFor(() => expect(finish).not.toBeNull());

    const second = await context.app.inject({
      method: 'POST',
      url: `/api/projects/${project.id}/compile`,
      headers: { cookie },
    });
    expect(second.statusCode).toBe(202);
    expect(second.json<{ job: CompileJob }>().job.id).toBe(firstJob.id);
    expect(compileMock).toHaveBeenCalledTimes(1);

    finish!({ ok: true, pdfPath: path.join(context.dataDir, 'inexistente.pdf') });
    const finished = await waitForJob(context, cookie, project.id, firstJob.id);
    expect(finished.status).toBe('success');
  });

  it('não permite acessar jobs ou PDFs de outro usuário', async () => {
    const { cookie: adminCookie } = await login(context.app);
    await createUserViaAdmin(context.app, adminCookie, {
      username: 'maria',
      password: 'senha1234',
    });
    const mariaCookie = await loginAs(context.app, 'maria', 'senha1234');
    const project = await createProject(context.app, mariaCookie);

    let pdfPath = '';
    compileMock.mockImplementation(async (input) => {
      await mkdir(input.workDir, { recursive: true });
      pdfPath = path.join(input.workDir, 'documento.pdf');
      await writeFile(pdfPath, Buffer.from('%PDF-1.4\n'));
      return { ok: true, pdfPath };
    });

    const started = await context.app.inject({
      method: 'POST',
      url: `/api/projects/${project.id}/compile`,
      headers: { cookie: mariaCookie },
    });
    const jobId = started.json<{ job: CompileJob }>().job.id;
    await waitForJob(context, mariaCookie, project.id, jobId);

    const foreignJob = await context.app.inject({
      method: 'GET',
      url: `/api/projects/${project.id}/compile/${jobId}`,
      headers: { cookie: adminCookie },
    });
    expect(foreignJob.statusCode).toBe(404);

    const foreignPdf = await context.app.inject({
      method: 'GET',
      url: `/api/projects/${project.id}/compile/${jobId}/pdf`,
      headers: { cookie: adminCookie },
    });
    expect(foreignPdf.statusCode).toBe(404);
  });
});
