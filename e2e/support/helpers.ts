import { expect, type APIRequestContext, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

export const ADMIN = { username: 'admin', password: 'Admin123!' };
export const FIXTURES = resolve(import.meta.dirname, '../fixtures');
export const MOCK = `http://127.0.0.1:${process.env.E2E_MOCK_PORT ?? 3299}`;

let seq = 0;
/** Nome único por execução, para testes independentes sem limpar o banco. */
export function uniq(prefix: string): string {
  seq += 1;
  return `${prefix}${Date.now().toString(36)}${seq}`;
}

export async function login(page: Page, username: string, password: string): Promise<void> {
  await page.goto('/login');
  await page.getByLabel('Usuário').fill(username);
  await page.getByLabel('Senha').fill(password);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page).not.toHaveURL(/\/login/);
}

/** Cria um usuário pela API, autenticado como admin em um contexto próprio. */
export async function createUserViaApi(request: APIRequestContext, role: 'admin' | 'user' = 'user') {
  const username = uniq('u');
  const password = 'Senha123!';
  const r = await request.post('/api/auth/login', { data: ADMIN });
  expect(r.ok()).toBeTruthy();
  const res = await request.post('/api/users', { data: { username, displayName: `Pessoa ${username}`, password, role } });
  expect(res.status(), await res.text()).toBe(201);
  await request.post('/api/auth/logout');
  return { username, password, displayName: `Pessoa ${username}` };
}

/** Requisições à API usando a sessão da página (cookies do navegador). */
export function api(page: Page) {
  const r = page.request;
  const json = async <T>(p: Promise<import('@playwright/test').APIResponse>, status?: number): Promise<T> => {
    const res = await p;
    if (status) expect(res.status(), await res.text()).toBe(status);
    else expect(res.ok(), await res.text()).toBeTruthy();
    return (await res.json()) as T;
  };
  return {
    createProject: (title: string, template: string, language = 'pt-BR') =>
      json<{ project: { id: string; settings: any } }>(r.post('/api/projects', { data: { title, template, language } }), 201),
    project: (id: string) => json<{ project: any }>(r.get(`/api/projects/${id}`)),
    chapters: (id: string) => json<{ chapters: any[] }>(r.get(`/api/projects/${id}/chapters`)),
    chapter: (id: string, cid: string) => json<{ chapter: any }>(r.get(`/api/projects/${id}/chapters/${cid}`)),
    patchChapter: (id: string, cid: string, data: unknown) => json<{ chapter: any }>(r.patch(`/api/projects/${id}/chapters/${cid}`, { data })),
    putSettings: (id: string, settings: unknown) => json<{ project: any }>(r.put(`/api/projects/${id}/settings`, { data: settings })),
    importBib: (id: string, bibtex = readFileSync(join(FIXTURES, 'refs.bib'), 'utf8')) =>
      json<{ imported: any[] }>(r.post(`/api/projects/${id}/bib/import`, { data: { bibtex } })),
    bib: (id: string) => json<{ entries: any[] }>(r.get(`/api/projects/${id}/bib`)),
    uploadImage: (id: string, file = 'arquitetura.png') =>
      json<{ image: any }>(
        r.post(`/api/projects/${id}/images`, {
          multipart: { file: { name: file, mimeType: 'image/png', buffer: readFileSync(join(FIXTURES, file)) } },
        }),
        201,
      ),
    createAcronym: (id: string, key: string, long: string) =>
      json<{ acronym: any }>(r.post(`/api/projects/${id}/acronyms`, { data: { key, long } }), 201),
    commits: (id: string) => json<{ commits: any[] }>(r.get(`/api/projects/${id}/commits`)),
    compileAndWait: async (id: string): Promise<Buffer> => {
      const { job } = await json<{ job: any }>(r.post(`/api/projects/${id}/compile`), 202);
      for (let i = 0; i < 120; i++) {
        const cur = await json<{ job: any }>(r.get(`/api/projects/${id}/compile/${job.id}`));
        if (cur.job.status === 'success') {
          const pdf = await r.get(`/api/projects/${id}/compile/${job.id}/pdf`);
          return Buffer.from(await pdf.body());
        }
        if (cur.job.status === 'error') throw new Error(`Compilação falhou: ${cur.job.message}`);
        await new Promise((res) => setTimeout(res, 1000));
      }
      throw new Error('Compilação demorou demais');
    },
  };
}

/** Texto extraído de um PDF (poppler pdftotext), com espaços normalizados. */
export function pdfText(pdf: Buffer): string {
  const dir = mkdtempSync(join(tmpdir(), 'editmytex-e2e-'));
  const file = join(dir, 'doc.pdf');
  writeFileSync(file, pdf);
  const raw = execFileSync('pdftotext', [file, '-'], { encoding: 'utf8' });
  // Junta palavras hifenizadas na quebra de linha e normaliza espaços para comparar frases inteiras
  return raw.replace(/(\p{L})-\n(\p{L})/gu, '$1$2').replace(/\s+/g, ' ');
}

export function pdfPages(pdf: Buffer): number {
  const dir = mkdtempSync(join(tmpdir(), 'editmytex-e2e-'));
  const file = join(dir, 'doc.pdf');
  writeFileSync(file, pdf);
  const info = execFileSync('pdfinfo', [file], { encoding: 'utf8' });
  return Number(/Pages:\s+(\d+)/.exec(info)?.[1] ?? 0);
}

/** Documento TipTap a partir de blocos simples. */
export const t = (text: string) => ({ type: 'text', text });
export const p = (...content: unknown[]) => ({ type: 'paragraph', content });
export const h = (level: number, text: string, label: string | null = null) => ({ type: 'heading', attrs: { level, label }, content: [t(text)] });
export const doc = (...content: unknown[]) => ({ type: 'doc', content });

/** Programa a próxima resposta do simulador da DeepSeek. */
export async function mockNext(request: APIRequestContext, content: unknown, status = 200): Promise<void> {
  await request.post(`${MOCK}/__next`, { data: status === 200 ? { content } : { status, message: String(content) } });
}
export async function mockReset(request: APIRequestContext): Promise<void> {
  await request.post(`${MOCK}/__reset`);
}
export async function mockRequests(request: APIRequestContext): Promise<any[]> {
  return (await request.get(`${MOCK}/__requests`)).json();
}

/** Editor de texto do capítulo aberto. */
export function editorContent(page: Page) {
  return page.locator('.ProseMirror[contenteditable]').first();
}

/**
 * Aciona uma ação do cabeçalho pelo nome, esteja ela visível como botão ou dentro do menu "Mais ações".
 */
export async function headerAction(page: Page, name: string): Promise<void> {
  const button = page.getByRole('button', { name, exact: true });
  if (await button.first().isVisible().catch(() => false)) {
    await button.first().click();
    return;
  }
  await page.getByRole('button', { name: 'Mais ações' }).click();
  await page.getByRole('menuitem', { name, exact: true }).click();
}

/** Abre a paleta de comandos pelo atalho e executa o primeiro resultado da busca. */
export async function runCommand(page: Page, query: string): Promise<void> {
  await page.keyboard.press('Control+k');
  const palette = page.getByRole('dialog', { name: 'Paleta de comandos' });
  await expect(palette).toBeVisible();
  await palette.getByRole('combobox').or(palette.getByRole('textbox')).first().fill(query);
  await page.keyboard.press('Enter');
  await expect(palette).toBeHidden();
}
