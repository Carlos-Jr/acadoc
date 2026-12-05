import { expect, test, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  api, createUserViaApi, doc, editorContent, h, login, MOCK, mockNext, mockRequests, mockReset, p, pdfText, t, uniq,
} from './support/helpers';

/** Texto de cada página do PDF (pdftotext -layout), na ordem. */
function pdfPagesText(pdf: Buffer): string[] {
  const dir = mkdtempSync(join(tmpdir(), 'editmytex-e2e-'));
  const file = join(dir, 'doc.pdf');
  writeFileSync(file, pdf);
  return execFileSync('pdftotext', ['-layout', file, '-'], { encoding: 'utf8' }).split('\f').slice(0, -1);
}

/** Abre um painel pelo trilho lateral (o nome acessível pode trazer a dica entre parênteses). */
async function openPanel(page: Page, name: RegExp) {
  const button = page.getByRole('navigation', { name: 'Painéis do projeto' }).getByRole('button', { name }).first();
  await expect(button).toBeVisible();
  // O app lembra o último painel aberto: só clica se ainda estiver fechado.
  if ((await button.getAttribute('aria-pressed')) !== 'true') await button.click();
}

async function waitSaved(page: Page) {
  await expect(page.getByText('Salvo', { exact: true }).first()).toBeVisible({ timeout: 15_000 });
  await page.waitForTimeout(1200);
}

async function newProject(page: Page, title = uniq('Novidades '), template = 'dissertacao') {
  const a = api(page);
  const { project } = await a.createProject(title, template);
  const { chapters } = await a.chapters(project.id);
  return { a, project, chapterId: chapters[0].id as string, chapters };
}

test.describe('Novidades: tela principal, cabeçalho e barra', () => {
  test('projetos próprios e compartilhados ficam em abas separadas', async ({ page, browser, request }) => {
    const owner = await createUserViaApi(request);
    const me = await createUserViaApi(request);
    await login(page, me.username, me.password);
    const mine = uniq('Meu projeto ');
    await api(page).createProject(mine, 'dissertacao');

    const ctx = await browser.newContext();
    const other = await ctx.newPage();
    await login(other, owner.username, owner.password);
    const shared = uniq('Projeto da orientadora ');
    const { project } = await api(other).createProject(shared, 'tese');
    const res = await other.request.post(`/api/projects/${project.id}/members`, { data: { username: me.username, role: 'reviewer' } });
    expect(res.status()).toBe(201);
    await ctx.close();

    await page.goto('/');
    await expect(page.getByRole('tab', { name: /Meus documentos/ })).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByText(mine)).toBeVisible();
    await expect(page.getByText(shared)).toHaveCount(0);
    await page.getByRole('tab', { name: /Compartilhados comigo/ }).click();
    await expect(page.getByText(shared)).toBeVisible();
    await expect(page.getByText(mine)).toHaveCount(0);
    await expect(page.getByText(/Compartilhado por/)).toBeVisible();
  });

  test('Gerar PDF é um botão dividido com as exportações; barra fica parada quando o PDF está pronto', async ({ page, request }) => {
    const user = await createUserViaApi(request);
    await login(page, user.username, user.password);
    const { project } = await newProject(page);
    await page.goto(`/projeto/${project.id}`);

    const header = page.locator('header').first();
    const height = (await header.boundingBox())!.height;
    expect(height).toBeLessThanOrEqual(60);

    await page.getByRole('button', { name: 'PDF e exportação' }).click();
    for (const item of [
      'Gerar PDF',
      'PDF rápido (rascunho)',
      'Exportar Word (.docx)',
      'Exportar Markdown (.md)',
      'Exportar pacote (.zip)',
      'Exportar referências (.bib)',
    ]) {
      await expect(page.getByRole('menuitem', { name: item })).toBeVisible();
    }
    await expect(page.getByText('Os arquivos são gerados na hora')).toHaveCount(0);
    await page.keyboard.press('Escape');

    await page.getByRole('button', { name: 'Mais ações' }).click();
    await expect(page.getByRole('menuitem', { name: /^Exportar/ })).toHaveCount(0);
    await page.keyboard.press('Escape');

    await page.getByRole('button', { name: 'Gerar PDF', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Gerar PDF' });
    await expect(dialog.getByText(/PDF pronto/)).toBeVisible({ timeout: 120_000 });
    const bar = dialog.getByRole('progressbar');
    await expect(bar).toHaveAttribute('aria-valuenow', '100');
    const animation = await bar.locator('.progress-bar__fill').evaluate((el) => getComputedStyle(el).animationName);
    expect(animation).toBe('none');
    await dialog.getByRole('button', { name: 'Concluir' }).click();

    await page.getByRole('button', { name: 'PDF e exportação' }).click();
    await expect(page.getByRole('menuitem', { name: 'Baixar último PDF' })).toBeVisible();

    // "PDF rápido (rascunho)": mesmo diálogo, título e passos próprios.
    await page.getByRole('menuitem', { name: 'PDF rápido (rascunho)' }).click();
    const draftDialog = page.getByRole('dialog', { name: 'PDF rápido (rascunho)' });
    await expect(draftDialog.getByText('Preparando texto')).toBeVisible();
    await expect(draftDialog.getByText(/PDF pronto/)).toBeVisible({ timeout: 120_000 });
    await draftDialog.getByRole('button', { name: 'Concluir' }).click();

    // O atalho "Baixar último PDF" continua sendo o do PDF completo.
    await page.getByRole('button', { name: 'PDF e exportação' }).click();
    await expect(page.getByRole('menuitem', { name: 'Baixar último PDF' })).toBeVisible();
  });

  test('barra de ferramentas mostra Figura, Tabela, Quadro e Equação com o painel aberto', async ({ page, request }) => {
    const user = await createUserViaApi(request);
    await login(page, user.username, user.password);
    const { project } = await newProject(page);
    await page.goto(`/projeto/${project.id}`);
    for (const name of ['Inserir figura', 'Inserir tabela', 'Inserir quadro', 'Inserir equação']) {
      await expect(page.getByRole('button', { name, exact: true })).toBeVisible();
    }
    await page.getByRole('button', { name: 'Mais inserções' }).click();
    await expect(page.getByRole('menuitem', { name: /citação/i })).toBeVisible();
    await expect(page.getByRole('menuitem', { name: /figura/i })).toHaveCount(0);
  });

  test('ícones do trilho ficam centralizados entre a janela e o conteúdo', async ({ page, request }) => {
    const user = await createUserViaApi(request);
    await login(page, user.username, user.password);
    const { project } = await newProject(page);
    await page.goto(`/projeto/${project.id}`);
    const rail = page.getByRole('navigation', { name: 'Painéis do projeto' });
    const icon = await rail.getByRole('button').first().locator('svg').boundingBox();
    const panel = await page.locator('.panel').first().boundingBox();
    const center = icon!.x + icon!.width / 2;
    expect(Math.abs(center - (panel!.x - center))).toBeLessThanOrEqual(1.5);
  });
});

test.describe('Novidades: escrita', () => {
  test.beforeEach(async ({ page, request }) => {
    await mockReset(request);
    const user = await createUserViaApi(request);
    await login(page, user.username, user.password);
  });

  test('slider de tamanho da figura altera a largura salva', async ({ page }) => {
    const { a, project, chapterId } = await newProject(page);
    const img = (await a.uploadImage(project.id)).image;
    await a.patchChapter(project.id, chapterId, {
      content: doc(h(1, 'Introdução'), { type: 'figure', attrs: { imageId: img.id, caption: 'Arquitetura', label: 'fig-arq', width: 80, source: '' } }, p(t('Fim.'))),
    });
    await page.goto(`/projeto/${project.id}`);
    await page.locator('.figure-node').first().hover();
    await page.getByRole('button', { name: /Tamanho/ }).first().click();
    const slider = page.getByRole('slider');
    await slider.focus();
    for (let i = 0; i < 8; i++) await page.keyboard.press('ArrowLeft');
    await expect(page.getByText('40% da largura do texto')).toBeVisible();
    await page.keyboard.press('Escape');
    await waitSaved(page);
    const { chapter } = await a.chapter(project.id, chapterId);
    expect(JSON.stringify(chapter.content)).toContain('"width":40');
  });

  test('frase pronta é inserida no cursor do capítulo aberto', async ({ page }) => {
    const { a, project, chapterId } = await newProject(page);
    await a.patchChapter(project.id, chapterId, { content: doc(h(1, 'Introdução'), p(t('Primeiro parágrafo.'))) });
    await page.goto(`/projeto/${project.id}`);
    await editorContent(page).getByText('Primeiro parágrafo.').click();
    await page.keyboard.press('End');
    await openPanel(page, /^Escrita/);
    await page.getByRole('tab', { name: 'Frases' }).click();
    const phrases = page.getByRole('region', { name: 'Banco de frases' }).or(page.locator('section[aria-label="Banco de frases"]'));
    const first = phrases.getByRole('button').filter({ hasText: /\w{4,}/ }).nth(1);
    const phrase = ((await first.textContent()) ?? '').trim().slice(0, 18);
    await first.click();
    await expect(editorContent(page)).toContainText(phrase);
    await waitSaved(page);
    const { chapter } = await a.chapter(project.id, chapterId);
    expect(JSON.stringify(chapter.content)).toContain(phrase.replace(/"/g, '\\"'));
  });

  test('verificar documento sinaliza maiúscula e espaço após ponto, e permite ignorar', async ({ page }) => {
    const { a, project, chapterId } = await newProject(page);
    await a.patchChapter(project.id, chapterId, {
      content: doc(h(1, 'Introdução'), p(t('A flotação é usada na mineração. este trecho começa errado.Depois segue o texto. O valor 3.5 e et al. são normais.'))),
    });
    await page.goto(`/projeto/${project.id}`);
    await openPanel(page, /^Verificar/);
    const panel = page.getByRole('complementary', { name: /Verificar documento/ });
    await expect(panel.getByText('Conferimos rótulos')).toHaveCount(0);
    await panel.getByRole('button', { name: /Sugestões/ }).click();
    await panel.getByRole('button', { name: /frase com inicial minúscula/ }).click();
    await panel.getByRole('button', { name: /pontuação sem espaço/ }).click();
    const lower = panel.locator('li', { hasText: /minúscula/i }).first();
    const space = panel.locator('li', { hasText: /espaço/i }).first();
    await expect(lower).toBeVisible();
    await expect(space).toBeVisible();
    await expect(panel.locator('li', { hasText: /3\.5|et al/ })).toHaveCount(0);

    await lower.getByRole('button', { name: /^Ignorar/ }).click();
    await expect(panel.locator('li', { hasText: /minúscula/i })).toHaveCount(0);
    await space.getByRole('button', { name: /Não verificar mais/ }).click();
    await expect(panel.locator('li', { hasText: /espaço/i })).toHaveCount(0);
    await expect(panel.getByRole('button', { name: /Reativar/ })).toBeVisible();

    await page.reload();
    await openPanel(page, /^Verificar/);
    const again = page.getByRole('complementary', { name: /Verificar documento/ });
    await expect(again.getByRole('status').first()).toBeVisible();
    const toggle = again.getByRole('button', { name: /Sugestões/ });
    if (await toggle.count()) await toggle.click();
    await expect(again.locator('li', { hasText: /minúscula|espaço/i })).toHaveCount(0);
  });

  test('colar LaTeX converte títulos, equações, citações e figura', async ({ page }) => {
    const { a, project, chapterId } = await newProject(page);
    await a.importBib(project.id);
    await a.patchChapter(project.id, chapterId, { content: doc(h(1, 'Introdução'), p(t('Início.'))) });
    await page.goto(`/projeto/${project.id}`);
    await editorContent(page).getByText('Início.').click();
    await page.keyboard.press('End');
    const latex = [
      '\\section{Modelo proposto}\\label{sec:modelo}',
      'A recuperação é dada por $R = \\frac{C c}{F f}$ conforme \\cite{silva2024} e \\citep{inexistente2099}.',
      '\\begin{equation}\\label{eq:rec} R = 1 - e^{-kt} \\end{equation}',
      '\\begin{figure}\\centering\\includegraphics[width=0.6\\linewidth]{img/celula.png}\\caption{Célula de flotação}\\label{fig:celula}\\end{figure}',
    ].join('\n\n');
    await editorContent(page).evaluate((el, text) => {
      const data = new DataTransfer();
      data.setData('text/plain', text);
      el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
    }, latex);
    const ed = editorContent(page);
    await expect(ed.locator('h2', { hasText: 'Modelo proposto' })).toBeVisible();
    await expect(ed).not.toContainText('\\section');
    await expect(ed).not.toContainText('\\cite');
    await expect(ed.locator('.citation-chip--warning')).toHaveCount(1);
    await expect(ed.getByRole('button', { name: 'Enviar imagem' })).toBeVisible();
    await waitSaved(page);
    const { chapter } = await a.chapter(project.id, chapterId);
    const json = JSON.stringify(chapter.content);
    expect(json).toContain('"type":"mathInline"');
    expect(json).toContain('"type":"mathBlock"');
    expect(json).toContain('"label":"eq-rec"');
    expect(json).toContain('"label":"fig-celula"');
    expect(json).toContain('"width":60');
    expect(json).not.toContain('"level":1,"label":"sec-modelo');

    await page.keyboard.press('Control+z');
    await expect(ed.locator('h2', { hasText: 'Modelo proposto' })).toHaveCount(0);
  });

  test('chat do Assistente executa ferramentas de servidor e de editor', async ({ page, request }) => {
    const { a, project, chapterId } = await newProject(page);
    await a.patchChapter(project.id, chapterId, { content: doc(h(1, 'Introdução'), p(t('Usamos o DEM para simular a célula.'))) });
    await page.goto(`/projeto/${project.id}`);
    await openPanel(page, /^Assistente/);
    await expect(page.getByRole('button', { name: 'Nova conversa' })).toHaveCount(0);

    await request.post(`${MOCK}/__next`, { data: { toolCalls: [{ name: 'adicionar_sigla', args: { sigla: 'DEM', significado: 'Discrete Element Method' } }] } });
    await request.post(`${MOCK}/__next`, { data: { toolCalls: [{ name: 'marcar_sigla', args: { sigla: 'DEM' } }] } });
    await mockNext(request, 'Cadastrei a sigla DEM e marquei as ocorrências no capítulo.');

    const input = page.getByLabel('Mensagem para o Assistente');
    await input.fill('Cadastre a sigla DEM e marque no texto');
    await input.press('Enter');
    await expect(page.getByText('Cadastrei a sigla DEM e marquei as ocorrências no capítulo.')).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText(/Sigla adicionada/)).toBeVisible();

    const reqs = await mockRequests(request);
    const names = (reqs[0].tools ?? []).map((tool: any) => tool.function.name).sort();
    expect(names).toEqual([
      'adicionar_referencia', 'adicionar_sigla', 'buscar_referencias', 'inserir_citacao', 'ler_capitulo', 'listar_capitulos',
      'listar_referencias', 'listar_siglas', 'marcar_sigla', 'propor_texto', 'verificar_documento',
    ]);
    const acronyms = await (await page.request.get(`/api/projects/${project.id}/acronyms`)).json();
    expect(acronyms.acronyms.map((x: any) => x.key)).toContain('DEM');
    await waitSaved(page);
    const { chapter } = await a.chapter(project.id, chapterId);
    expect(JSON.stringify(chapter.content)).toContain('"type":"acronym"');
  });
});

test.describe('Novidades: colaboração e PDF', () => {
  test('outro usuário vê o capítulo bloqueado e onde a pessoa está', async ({ page, browser, request }) => {
    const ana = await createUserViaApi(request);
    const bruno = await createUserViaApi(request);
    await login(page, ana.username, ana.password);
    const { a, project, chapterId } = await newProject(page);
    await a.patchChapter(project.id, chapterId, { content: doc(h(1, 'Introdução'), p(t('Parágrafo um.')), p(t('Parágrafo dois.'))) });
    await page.request.post(`/api/projects/${project.id}/members`, { data: { username: bruno.username, role: 'editor' } });
    await page.goto(`/projeto/${project.id}`);
    await editorContent(page).getByText('Parágrafo dois.').click();
    await page.keyboard.type(' Editado pela Ana.');
    await expect(page.getByText('Agora você pode editar')).toHaveCount(0);

    const ctx = await browser.newContext();
    const other = await ctx.newPage();
    await login(other, bruno.username, bruno.password);
    await other.goto(`/projeto/${project.id}`);
    await expect(other.getByText(/está editando este capítulo/)).toBeVisible({ timeout: 15_000 });
    await expect(editorContent(other)).toHaveAttribute('contenteditable', 'false');
    const res = await other.request.patch(`/api/projects/${project.id}/chapters/${chapterId}`, {
      data: { content: doc(h(1, 'Introdução'), p(t('Sobrescrito'))) },
      headers: { 'X-Presence-Session': 'sessao-de-teste' },
    });
    expect(res.status()).toBe(423);

    await page.getByRole('button', { name: /Metodologia|Fundamentação|Revisão/ }).first().click();
    await expect(editorContent(other)).toHaveAttribute('contenteditable', 'true', { timeout: 20_000 });
    await expect(editorContent(other)).toContainText('Editado pela Ana.');
    await ctx.close();
  });

  test('bloco de código com linguagem e linhas numeradas chega formatado ao PDF', async ({ page, request }) => {
    const user = await createUserViaApi(request);
    await login(page, user.username, user.password);
    const { a, project, chapterId } = await newProject(page);
    await a.patchChapter(project.id, chapterId, { content: doc(h(1, 'Introdução'), p(t('Código usado:'))) });
    await page.goto(`/projeto/${project.id}`);
    await editorContent(page).getByText('Código usado:').click();
    await page.keyboard.press('End');
    await page.getByRole('button', { name: 'Mais inserções' }).click();
    await page.getByRole('menuitem', { name: /bloco de código/i }).click();
    await page.keyboard.type('def media(v):\n');
    await page.keyboard.press('Tab');
    await page.keyboard.type('return sum(v) / len(v)  # média');
    const block = page.getByRole('toolbar', { name: 'Formatação do bloco de código' }).first();
    // O cursor está dentro do bloco e o mouse está fora dele: a faixa de
    // controles aparece mesmo assim (o foco do teclado fica no editor).
    const actions = block.locator('.code-node__actions');
    await expect(actions).toHaveCSS('opacity', '1');
    await block.getByLabel('Linguagem').selectOption('python').catch(async () => {
      await block.getByLabel('Linguagem').click();
      await page.getByRole('option', { name: 'Python' }).click();
    });
    await block.getByRole('button', { name: 'Numerar linhas' }).click();

    // Ao sair do bloco com o cursor, a faixa vira um cabeçalho discreto só com
    // a linguagem: os botões somem e o texto não se move.
    await editorContent(page).getByText('Código usado:').click();
    await page.mouse.move(5, 5);
    await expect(actions).toHaveCSS('opacity', '0');
    await expect(block).toHaveCSS('opacity', '1');
    await expect(block.getByLabel('Linguagem')).toHaveValue('python');
    if (process.env.E2E_SHOTS) await page.locator('.code-node').first().screenshot({ path: `${process.env.E2E_SHOTS}/bloco-sem-foco.png` });
    await waitSaved(page);
    const { chapter } = await a.chapter(project.id, chapterId);
    const json = JSON.stringify(chapter.content);
    expect(json).toContain('"type":"codeBlock"');
    expect(json).toContain('"language":"python"');
    expect(json).toContain('"lineNumbers":true');
    expect(json).toContain('  return sum(v)');
    expect(json).not.toContain('“');

    const settings = (await a.project(project.id)).project.settings;
    await a.putSettings(project.id, { ...settings, codeTheme: 'tango' });
    const pdf = await a.compileAndWait(project.id);
    const text = pdfText(pdf);
    expect(text).toContain('media(v):');
    expect(text).toContain('return sum(v) / len(v)');
    expect(text).toMatch(/\b1\s+def\b/);

    // PDF rápido: sem capa, com a marca de rascunho, mais curto que o completo
    const { job } = await (await page.request.post(`/api/projects/${project.id}/compile`, { data: { mode: 'draft' } })).json();
    let draft: Buffer | null = null;
    for (let i = 0; i < 120 && !draft; i++) {
      const cur = (await (await page.request.get(`/api/projects/${project.id}/compile/${job.id}`)).json()).job;
      if (cur.status === 'success') draft = Buffer.from(await (await page.request.get(`/api/projects/${project.id}/compile/${job.id}/pdf`)).body());
      else if (cur.status === 'error') throw new Error(cur.message);
      else await page.waitForTimeout(1000);
    }
    expect(draft).toBeTruthy();
    const draftPages = pdfPagesText(draft!);
    expect(draftPages.length).toBeLessThan(pdfPagesText(pdf).length);
    expect(draftPages[0]).toContain('Rascunho');
    expect(draftPages[0]).toContain('media(v):');

    // Markdown: arquivo único com o código cercado e a linguagem
    const md = await page.request.get(`/api/projects/${project.id}/export?format=md`);
    expect(md.status()).toBe(200);
    expect(md.headers()['content-disposition']).toContain('.md');
    const body = await md.text();
    expect(body).toMatch(/```+\s*\{?[^\n]*python/);
    expect(body).toContain('return sum(v) / len(v)');
    expect(body).not.toMatch(/\\ref\{|\\label\{/);
  });

  test('rodapé com número de página e paginação ABNT no PDF', async ({ page, request }) => {
    const user = await createUserViaApi(request);
    await login(page, user.username, user.password);
    const { a, project } = await newProject(page, 'Título do Rodapé');
    const settings = (await a.project(project.id)).project.settings;
    const footer = {
      pageNumber: { enabled: true, position: 'right' },
      documentTitle: { enabled: true, position: 'left' },
      sectionName: { enabled: false, position: 'center' },
    };
    await a.putSettings(project.id, { ...settings, footer });
    const pdf = await a.compileAndWait(project.id);
    const text = pdfText(pdf);
    expect(text).toContain('Título do Rodapé');

    // Página a página: capa sem rodapé; na Introdução o número sai na última linha (rodapé), não na primeira.
    const pages = pdfPagesText(pdf);
    const cover = pages[0]!.trim().split('\n');
    expect(cover.at(-1)).not.toMatch(/^\s*\S.*\s\d+\s*$/);
    const introIndex = pages.findIndex((pg) => /^\s*1\s+Introdução/m.test(pg));
    expect(introIndex).toBeGreaterThan(1);
    const lines = pages[introIndex]!.split('\n').filter((line) => line.trim() !== '');
    const printed = introIndex; // contagem desde a folha de rosto (capa não conta): página física N+1 imprime N
    expect(lines.at(-1)).toMatch(new RegExp(`Título do Rodapé.*\\b${printed}\\s*$`));
    expect(lines[0]).not.toMatch(new RegExp(`^\\s*${printed}\\s*$`));

    await page.goto(`/projeto/${project.id}`);
    await page.getByRole('button', { name: 'Configurações do documento' }).click();
    await page.getByRole('tab', { name: 'Rodapé' }).click();
    await expect(page.getByRole('switch', { name: /Número da página/ })).toBeChecked();
  });
});
