import { expect, test, type Page } from '@playwright/test';
import { api, createUserViaApi, doc, editorContent, h, login, p, t, uniq } from './support/helpers';

async function seedProject(page: Page) {
  const a = api(page);
  const { project } = await a.createProject(uniq('Ajustes '), 'dissertacao');
  const { chapters } = await a.chapters(project.id);
  await a.patchChapter(project.id, chapters[0].id, {
    content: doc(h(1, 'Introdução', 'sec-introducao'), h(2, 'Objetivos', 'sec-objetivos'), p(t('Um texto curto aqui.'))),
  });
  await a.patchChapter(project.id, chapters[2].id, {
    content: doc(h(1, 'Metodologia', 'sec-metodologia'), h(2, 'Coleta de dados', 'sec-coleta-de-dados'), p(t('Coleta.'))),
  });
  return { project, chapters };
}

test.describe('Ajustes de UX', () => {
  test.beforeEach(async ({ page, request }) => {
    const user = await createUserViaApi(request);
    await login(page, user.username, user.password);
  });

  test('setas no menu "/" mantêm a opção ativa visível', async ({ page }) => {
    const { project } = await seedProject(page);
    await page.goto(`/projeto/${project.id}`);
    await editorContent(page).locator('p', { hasText: 'Um texto curto' }).click();
    await page.keyboard.press('End');
    await page.keyboard.type(' /');
    const menu = page.getByRole('listbox');
    await expect(menu).toBeVisible();
    for (let i = 0; i < 8; i++) await page.keyboard.press('ArrowDown');
    const active = menu.locator('[role="option"][aria-selected="true"]');
    await expect(active).toBeInViewport();
    const inside = await active.evaluate((el) => {
      let box: HTMLElement | null = el.parentElement;
      while (box && box.scrollHeight <= box.clientHeight) box = box.parentElement;
      if (!box) return true;
      const a = el.getBoundingClientRect();
      const b = box.getBoundingClientRect();
      return a.top >= b.top - 1 && a.bottom <= b.bottom + 1;
    });
    expect(inside).toBe(true);
  });

  test('meta de palavras: foco no campo enquanto digita e Enter salva', async ({ page }) => {
    const { project, chapters } = await seedProject(page);
    await page.goto(`/projeto/${project.id}`);
    const item = page.locator('.sidebar, aside').getByText(chapters[0].title, { exact: true }).first();
    await item.hover();
    await page.getByRole('button', { name: new RegExp(`(Opções|Ações|Mais).*${chapters[0].title}`) }).first().click();
    await page.getByRole('menuitem', { name: /meta de palavras/i }).click();
    const field = page.getByRole('dialog').getByRole('spinbutton').or(page.getByRole('dialog').getByRole('textbox')).first();
    await expect(field).toBeFocused();
    await page.keyboard.type('1500');
    await expect(field).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('dialog')).toBeHidden();
    await expect.poll(async () => (await api(page).chapter(project.id, chapters[0].id)).chapter.wordGoal).toBe(1500);
  });

  test('Estrutura mostra todos os capítulos do PDF e navega para outro capítulo', async ({ page }) => {
    const { project } = await seedProject(page);
    await page.goto(`/projeto/${project.id}`);
    await page.getByRole('tab', { name: /estrutura/i }).or(page.getByRole('button', { name: /^estrutura/i })).first().click();
    const list = page.getByRole('list', { name: 'Títulos do documento' });
    await expect(list.getByText('Objetivos', { exact: true })).toBeVisible();
    await expect(list.getByText('Coleta de dados', { exact: true })).toBeVisible();
    await list.getByRole('button', { name: /Ir para Seção 3\.1 – Coleta de dados/ }).click();
    await expect(editorContent(page).getByRole('heading', { level: 1 })).toHaveText('Metodologia');
  });

  test('tabela tem menu "⋯" que permite apagá-la', async ({ page }) => {
    const { project, chapters } = await seedProject(page);
    const cell = (text: string) => ({ type: 'tableCell', content: [{ type: 'paragraph', content: [t(text)] }] });
    await api(page).patchChapter(project.id, chapters[0].id, {
      content: doc(
        h(1, 'Introdução', 'sec-introducao'),
        p(t('Antes.')),
        { type: 'table', attrs: { caption: 'Dados', label: 'tab-dados', source: '' }, content: [{ type: 'tableRow', content: [cell('a'), cell('b')] }] },
        p(t('Depois.')),
      ),
    });
    await page.goto(`/projeto/${project.id}`);
    await page.getByRole('button', { name: 'Opções da tabela' }).click();
    await page.getByRole('menuitem', { name: 'Remover tabela' }).click();
    await expect(editorContent(page).locator('table')).toHaveCount(0);
    await expect(editorContent(page).getByText('Depois.')).toBeVisible();
  });

  test('favicon do editMytex', async ({ page, request }) => {
    await page.goto('/');
    const href = await page.locator('link[rel="icon"][type="image/svg+xml"]').getAttribute('href');
    expect(href).toBe('/favicon.svg');
    const res = await request.get('/favicon.svg');
    expect(res.status()).toBe(200);
    expect(await res.text()).toContain('#5b4bdb');
  });

  test('confetes ao atingir a meta do capítulo escrevendo', async ({ page }) => {
    const { project, chapters } = await seedProject(page);
    await api(page).patchChapter(project.id, chapters[0].id, { wordGoal: 12 });
    await page.goto(`/projeto/${project.id}`);
    await editorContent(page).locator('p', { hasText: 'Um texto curto' }).click();
    await page.keyboard.press('End');
    await page.keyboard.type(' mais palavras chegando perto da meta final');
    await expect(page.getByText(/Meta atingida/)).toBeVisible();
    await expect(page.locator('canvas')).toHaveCount(1);
  });
});

test.describe('Salvamento e estilos de citação', () => {
  test.beforeEach(async ({ page, request }) => {
    const user = await createUserViaApi(request);
    await login(page, user.username, user.password);
  });

  test('escrever no texto enquanto as notas do capítulo salvam não gera conflito', async ({ page }) => {
    const { project, chapters } = await seedProject(page);
    await page.goto(`/projeto/${project.id}`);
    await page.getByRole('tab', { name: /escrita/i }).or(page.getByRole('button', { name: /^escrita/i })).first().click();
    await page.getByRole('tab', { name: /notas/i }).first().click().catch(() => undefined);
    const notes = page.getByRole('textbox', { name: /notas/i }).first();
    const para = editorContent(page).locator('p', { hasText: 'Um texto curto' });
    for (let i = 0; i < 4; i++) {
      await notes.click();
      await page.keyboard.type(` nota ${i}`);
      await para.click();
      await page.keyboard.press('End');
      await page.keyboard.type(` frase ${i}.`);
      await page.waitForTimeout(1200);
    }
    await page.waitForTimeout(2500);
    await expect(page.getByText(/alterado em outro lugar/i)).toHaveCount(0);
    const { chapter } = await api(page).chapter(project.id, chapters[0].id);
    expect(JSON.stringify(chapter.content)).toContain('frase 3.');
    expect(chapter.notes).toContain('nota 3');
  });

  test('trocar para ABNT numérico muda as citações no editor e no PDF', async ({ page }) => {
    const a = api(page);
    const { project, chapters } = await seedProject(page);
    await a.importBib(project.id);
    await a.patchChapter(project.id, chapters[0].id, {
      content: doc(
        h(1, 'Introdução', 'sec-introducao'),
        p(t('Conforme '), { type: 'citation', attrs: { keys: ['silva2024'], mode: 'parenthetical', locator: null } },
          t(' e segundo '), { type: 'citation', attrs: { keys: ['silva2024'], mode: 'narrative', locator: 'p. 10' } }, t('.')),
      ),
    });
    await page.goto(`/projeto/${project.id}`);
    await expect(editorContent(page).getByText('(Silva; Souza, 2024)')).toBeVisible();
    await expect(editorContent(page).getByText('Silva e Souza (2024, p. 10)')).toBeVisible();

    await page.getByRole('button', { name: 'Configurações do documento' }).click();
    const dialog = page.getByRole('dialog', { name: 'Configurações do documento' });
    await dialog.getByRole('tab', { name: /formatação/i }).click();
    await dialog.getByLabel('Estilo de citação').selectOption('abnt-numeric');
    await dialog.getByRole('button', { name: 'Salvar configurações' }).click();
    await expect(dialog).toBeHidden();

    await expect(editorContent(page).getByText('(1)', { exact: true })).toBeVisible();
    await expect(editorContent(page).getByText('Silva e Souza (1, p. 10)')).toBeVisible();
    const pdf = (await import('./support/helpers')).pdfText(await a.compileAndWait(project.id));
    expect(pdf).toContain('Conforme (1)');
    expect(pdf).toContain('segundo Silva e Souza (1, p. 10)');
  });
});
