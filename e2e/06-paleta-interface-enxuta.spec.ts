import { expect, test, type Page } from '@playwright/test';
import { api, createUserViaApi, doc, editorContent, h, login, p, t, uniq } from './support/helpers';

async function openProject(page: Page) {
  const a = api(page);
  const { project } = await a.createProject(uniq('Paleta '), 'dissertacao');
  const { chapters } = await a.chapters(project.id);
  await a.patchChapter(project.id, chapters[0].id, {
    content: doc(h(1, 'Introdução', 'sec-introducao'), h(2, 'Problema de pesquisa', 'sec-problema-de-pesquisa'), p(t('Texto do capítulo.'))),
  });
  await page.goto(`/projeto/${project.id}`);
  await expect(editorContent(page)).toBeVisible();
  return { project, chapters };
}

const palette = (page: Page) => page.getByRole('dialog', { name: 'Paleta de comandos' });
const paletteInput = (page: Page) => palette(page).getByRole('combobox').or(palette(page).getByRole('textbox')).first();

test.describe('Paleta de comandos', () => {
  test.beforeEach(async ({ page, request }) => {
    const user = await createUserViaApi(request);
    await login(page, user.username, user.password);
  });

  test('abre com Ctrl+K e pelo botão, e Esc devolve o foco ao texto', async ({ page }) => {
    await openProject(page);
    await editorContent(page).locator('p', { hasText: 'Texto do capítulo' }).click();
    await page.keyboard.press('Control+k');
    await expect(palette(page)).toBeVisible();
    await expect(paletteInput(page)).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(palette(page)).toBeHidden();
    await expect(editorContent(page)).toBeFocused();

    await page.getByRole('button', { name: /buscar comando/i }).click();
    await expect(palette(page)).toBeVisible();
  });

  test('busca inteligente: sinônimos, sem acento e com erro de digitação', async ({ page }) => {
    await openProject(page);
    await page.keyboard.press('Control+k');
    const input = paletteInput(page);

    await input.fill('baixar');
    await expect(palette(page).getByRole('option').first()).toContainText(/Gerar PDF|Exportar/);

    await input.fill('equacao');
    await expect(palette(page).getByRole('option', { name: /Equação/ }).first()).toBeVisible();

    await input.fill('figrua');
    await expect(palette(page).getByRole('option', { name: /Figura/ }).first()).toBeVisible();

    await input.fill('orientador');
    await expect(palette(page).getByRole('option', { name: /Compartilhar/ }).first()).toBeVisible();
  });

  test('prefixos "/" (inserir) e "#" (ir para) e execução de comandos', async ({ page }) => {
    const { chapters } = await openProject(page);
    await page.keyboard.press('Control+k');
    const input = paletteInput(page);

    await input.fill('/');
    const inserir = palette(page).getByRole('option');
    await expect(inserir.first()).toBeVisible();
    for (const text of await inserir.allInnerTexts()) expect(text).not.toMatch(/Gerar PDF|Compartilhar|Sair/);

    await input.fill('# problema');
    await expect(palette(page).getByRole('option', { name: /1\.1.*Problema de pesquisa/ }).first()).toBeVisible();

    await input.fill(`# ${chapters[2].title}`);
    await page.keyboard.press('Enter');
    await expect(palette(page)).toBeHidden();
    await expect(editorContent(page).getByRole('heading', { level: 1 })).toContainText(chapters[2].title);

    await page.keyboard.press('Control+k');
    await paletteInput(page).fill('modo foco');
    await page.keyboard.press('Enter');
    await expect(page.getByRole('button', { name: 'Sair do modo foco' })).toBeVisible();
    await page.keyboard.press('Escape');

    // recentes aparecem com a paleta vazia
    await page.keyboard.press('Control+k');
    await expect(palette(page).getByText(/recentes/i)).toBeVisible();
    await expect(palette(page).getByRole('option', { name: /modo foco/i }).first()).toBeVisible();
  });

  test('inserir equação pela paleta no ponto do cursor', async ({ page }) => {
    await openProject(page);
    await editorContent(page).locator('p', { hasText: 'Texto do capítulo' }).click();
    await page.keyboard.press('End');
    await page.keyboard.press('Control+k');
    await paletteInput(page).fill('formula');
    await expect(palette(page).getByRole('option').first()).toContainText(/Equação/);
    await page.keyboard.press('Enter');
    await expect(page.getByRole('dialog', { name: /equação/i }).or(page.getByLabel('Editar equação')).first()).toBeVisible();
  });
});

test.describe('Interface enxuta', () => {
  test('cabeçalho, barra e trilho mostram só o essencial', async ({ page, request }) => {
    const user = await createUserViaApi(request);
    await login(page, user.username, user.password);
    await openProject(page);

    const header = page.locator('header').first();
    await expect(header.getByRole('button', { name: 'Configurações do documento' })).toBeVisible();
    await expect(header.getByRole('button', { name: 'Configurações do documento' })).toContainText('Configurações do documento');
    await expect(header.getByRole('button', { name: 'Gerar PDF' })).toBeVisible();
    const headerButtons = await header.getByRole('button').filter({ visible: true }).count();
    // "Gerar PDF" é um botão dividido: a parte principal mais a seta do menu.
    expect(headerButtons).toBeLessThanOrEqual(7);
    await expect(header.getByRole('button', { name: 'PDF e exportação' })).toBeVisible();

    // barra de ferramentas em uma linha
    const toolbar = page.getByRole('toolbar').first();
    const tops = await toolbar.getByRole('button').filter({ visible: true }).evaluateAll((els) =>
      els.map((e) => Math.round(e.getBoundingClientRect().top)),
    );
    expect(new Set(tops.map((y) => Math.round(y / 10))).size).toBe(1);
    expect(tops.length).toBeLessThanOrEqual(16);
    // atalhos diretos de inserção e o menu "+" com o restante
    await expect(toolbar.getByRole('button', { name: 'Inserir figura' })).toBeVisible();
    await expect(toolbar.getByRole('button', { name: 'Mais inserções' })).toBeVisible();

    // trilho com os painéis do documento (incluindo Verificar e Histórico)
    const rail = page.getByRole('tablist', { name: /painéis do projeto/i }).or(page.getByRole('navigation', { name: /painéis do projeto/i })).first();
    const items = await rail.getByRole('tab').or(rail.getByRole('button')).filter({ visible: true }).allInnerTexts();
    expect(items.length).toBeLessThanOrEqual(9);
  });

  test('a mesma interface em 1280×800 não quebra linhas', async ({ page, request }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    const user = await createUserViaApi(request);
    await login(page, user.username, user.password);
    await openProject(page);
    const header = page.locator('header').first();
    const box = (await header.boundingBox())!;
    expect(box.height).toBeLessThan(90);
    const toolbar = page.getByRole('toolbar').first();
    const tb = (await toolbar.boundingBox())!;
    expect(tb.height).toBeLessThan(70);
  });

  test('cabeçalho e barra de ferramentas continuam visíveis ao rolar um capítulo longo', async ({ page, request }) => {
    const user = await createUserViaApi(request);
    await login(page, user.username, user.password);
    const a = api(page);
    const { project } = await a.createProject(uniq('Longo '), 'artigo');
    const { chapters } = await a.chapters(project.id);
    const paras = Array.from({ length: 60 }, (_, i) => p(t(`Parágrafo ${i + 1} com texto suficiente para ocupar espaço na tela do editor.`)));
    await a.patchChapter(project.id, chapters[0].id, { content: doc(h(1, 'Introdução', 'sec-introducao'), ...paras) });
    await page.goto(`/projeto/${project.id}`);
    await editorContent(page).locator('p', { hasText: 'Parágrafo 60' }).scrollIntoViewIfNeeded();
    await expect(editorContent(page).locator('p', { hasText: 'Parágrafo 60' })).toBeInViewport();
    await expect(page.getByRole('button', { name: 'Gerar PDF' })).toBeInViewport();
    await expect(page.getByRole('toolbar').first()).toBeInViewport();
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
  });

  test('busca "figura" prioriza figuras e não traz configurações', async ({ page, request }) => {
    const user = await createUserViaApi(request);
    await login(page, user.username, user.password);
    await openProject(page);
    await page.keyboard.press('Control+k');
    await paletteInput(page).fill('figura');
    const first = await palette(page).getByRole('option').evaluateAll((els) => els.slice(0, 4).map((e) => e.textContent ?? ''));
    for (const text of first) expect(text).not.toMatch(/Configurações/);
    expect(first[0]).toMatch(/Figura/);
  });
});

