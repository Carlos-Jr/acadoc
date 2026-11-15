import { expect, test, type Page } from '@playwright/test';
import { api, createUserViaApi, doc, editorContent, h, login, p, pdfText, t, uniq } from './support/helpers';

/** Projeto de artigo com dois capítulos limpos, bibliografia, imagem e sigla. */
async function seed(page: Page) {
  const a = api(page);
  const { project } = await a.createProject(uniq('Artigo escrita '), 'artigo');
  const { chapters } = await a.chapters(project.id);
  await a.patchChapter(project.id, chapters[0].id, {
    title: 'Introdução',
    content: doc(h(1, 'Introdução', 'sec-introducao'), p(t('Texto base do capítulo.'))),
  });
  await a.patchChapter(project.id, chapters[1].id, {
    title: 'Metodologia',
    content: doc(h(1, 'Metodologia', 'sec-metodologia'), h(2, 'Coleta de dados', 'sec-coleta-de-dados'), p(t('Descrição da coleta.'))),
  });
  for (const c of chapters.slice(2)) await a.patchChapter(project.id, c.id, { included: false });
  await a.importBib(project.id);
  await a.uploadImage(project.id, 'arquitetura.png');
  await a.createAcronym(project.id, 'LLM', 'Large Language Model');
  return { project, chapters };
}

/** Coloca o cursor no fim do parágrafo indicado. */
async function caretAtEndOf(page: Page, text: string) {
  const para = editorContent(page).locator('p', { hasText: text }).first();
  await para.click();
  await page.keyboard.press('End');
}

async function slash(page: Page, query: string, option: RegExp) {
  await page.keyboard.type(' /');
  const menu = page.getByRole('listbox');
  await expect(menu).toBeVisible();
  await page.keyboard.type(query);
  await menu.getByRole('option', { name: option }).first().click();
}

async function waitSaved(page: Page) {
  await expect(page.getByText('Salvo', { exact: true }).first()).toBeVisible({ timeout: 15_000 });
  await page.waitForTimeout(1200);
  await expect(page.getByText('Salvo', { exact: true }).first()).toBeVisible({ timeout: 15_000 });
}

test.describe('Escrita no editor', () => {
  test.beforeEach(async ({ page, request }) => {
    const user = await createUserViaApi(request);
    await login(page, user.username, user.password);
  });

  test('menu "/" aparece na hora, junto ao cursor, com descrições e filtro', async ({ page }) => {
    const { project } = await seed(page);
    await page.goto(`/projeto/${project.id}`);
    await caretAtEndOf(page, 'Texto base');
    const caretY = await page.evaluate(() => window.getSelection()!.getRangeAt(0).getBoundingClientRect().bottom);

    await page.keyboard.type(' /');
    const menu = page.getByRole('listbox');
    await expect(menu).toBeVisible();
    const box = (await menu.boundingBox())!;
    // flutua logo abaixo (ou acima) da linha atual, não em posição fixa da tela
    expect(Math.min(Math.abs(box.y - caretY), Math.abs(box.y + box.height - caretY))).toBeLessThan(60);
    await expect(menu.getByText('Equação', { exact: true })).toBeVisible();
    await expect(menu.getByText(/fórmula numerada em destaque/i)).toBeVisible();
    await expect(menu.getByText(/número automático/i)).toBeVisible();

    await page.keyboard.type('nota');
    await expect(menu.getByRole('option')).toHaveCount(1);
    await expect(menu.getByRole('option').first()).toContainText(/nota de rodapé/i);
    await page.keyboard.press('Escape');
    await expect(menu).toBeHidden();
  });

  test('figura com legenda e fonte, referência cruzada e numeração', async ({ page }) => {
    const { project } = await seed(page);
    await page.goto(`/projeto/${project.id}`);
    await caretAtEndOf(page, 'Texto base');
    await slash(page, 'figura', /figura/i);
    await page.getByRole('dialog').getByText('arquitetura.png').first().click();

    const figure = editorContent(page).locator('.figure-node').first();
    await expect(figure).toBeVisible();
    await expect(figure).toContainText('Figura 1');
    await figure.getByLabel('Legenda da figura').fill('Arquitetura geral do sistema');
    await figure.getByLabel(/fonte/i).fill('Adaptado de Vaswani et al. (2017)');

    await caretAtEndOf(page, 'Texto base');
    await page.keyboard.type(' Ver');
    await slash(page, 'ref', /referência cruzada/i);
    await page.keyboard.type('Arquitetura');
    await page.keyboard.press('Enter');
    await expect(editorContent(page).getByText(/Figura 1/).first()).toBeVisible();
    await waitSaved(page);

    const pdf = pdfText(await api(page).compileAndWait(project.id));
    expect(pdf).toMatch(/Ver Figura 1/);
    expect(pdf).toMatch(/Figura 1\s*[–-]\s*Arquitetura geral do sistema/);
    expect(pdf).toMatch(/Fonte: Adaptado de Vaswani et al\. \(2017\)/);
  });

  test('referência a seção acompanha reordenação e renomeação', async ({ page }) => {
    const { project, chapters } = await seed(page);
    await page.goto(`/projeto/${project.id}`);
    await caretAtEndOf(page, 'Texto base');
    await page.keyboard.type(' Detalhes na');
    await slash(page, 'ref', /referência cruzada/i);
    await page.keyboard.type('Coleta');
    // formato com número e título
    const picker = page.getByRole('dialog').last();
    const formato = picker.getByRole('radio', { name: /número e título/i }).or(picker.getByRole('button', { name: /número e título/i }));
    if (await formato.count()) await formato.first().click();
    await picker.getByRole('option', { name: /Coleta de dados/ }).or(picker.getByText(/Coleta de dados/)).first().click();
    await expect(editorContent(page).getByText(/Seção 2\.1/).first()).toBeVisible();
    await waitSaved(page);

    // Reordena: Metodologia passa a ser o capítulo 1
    const ids = [chapters[1].id, chapters[0].id, ...chapters.slice(2).map((c: any) => c.id)];
    await page.request.put(`/api/projects/${project.id}/chapters/order`, { data: { ids } });
    // Renomeia a seção alvo
    await api(page).patchChapter(project.id, chapters[1].id, {
      content: doc(h(1, 'Metodologia', 'sec-metodologia'), h(2, 'Coleta e tratamento dos dados', 'sec-coleta-de-dados'), p(t('Descrição da coleta.'))),
    });
    await page.reload();
    await page.getByRole('button', { name: /Introdução/ }).first().click();
    await expect(editorContent(page).getByText(/Seção 1\.1/).first()).toBeVisible();

    const pdf = pdfText(await api(page).compileAndWait(project.id));
    expect(pdf).toMatch(/Detalhes na Seção 1\.1/);
    expect(pdf).toMatch(/Coleta e tratamento dos dados/);
  });

  test('citação com "@" no estilo ABNT e troca para IEEE', async ({ page }) => {
    const { project } = await seed(page);
    await page.goto(`/projeto/${project.id}`);
    await caretAtEndOf(page, 'Texto base');
    await page.keyboard.type(' Segundo a literatura @');
    await expect(page.getByRole('listbox').or(page.getByRole('dialog')).first()).toBeVisible();
    await page.keyboard.type('vaswani');
    await page.keyboard.press('Enter');
    // 4 autores no ABNT → et al.
    await expect(editorContent(page).getByText('(Vaswani et al., 2017)')).toBeVisible();
    await waitSaved(page);

    let pdf = pdfText(await api(page).compileAndWait(project.id));
    expect(pdf).toMatch(/\(VASWANI et al\., 2017\)|\(Vaswani et al\., 2017\)/);
    // ABNT NBR 6023: evento em caixa alta, uma única vez, e páginas da obra
    expect(pdf).toMatch(/In: ADVANCES IN NEURAL INFORMATION PROCESSING SYSTEMS/);
    expect(pdf.match(/neural information processing systems/gi)?.length).toBe(1);
    expect(pdf).toMatch(/p\. 5998[-–]6008/);

    const settings = (await api(page).project(project.id)).project.settings;
    await api(page).putSettings(project.id, { ...settings, citationStyle: 'ieee' });
    await page.reload();
    await expect(editorContent(page).getByText('[1]')).toBeVisible();
    pdf = pdfText(await api(page).compileAndWait(project.id));
    expect(pdf).toMatch(/literatura \[1\]/);
  });

  test('nota de rodapé e sigla expandida na primeira ocorrência', async ({ page }) => {
    const { project } = await seed(page);
    await page.goto(`/projeto/${project.id}`);
    await caretAtEndOf(page, 'Texto base');
    await page.keyboard.type(' Usamos um');
    await slash(page, 'sigla', /sigla/i);
    await page.keyboard.type('LLM');
    await page.keyboard.press('Enter');
    await page.keyboard.type(' aqui');
    await slash(page, 'nota', /nota de rodapé/i);
    await page.keyboard.type('Detalhe complementar da nota.');
    await page.keyboard.press('Enter');
    await waitSaved(page);

    const pdf = pdfText(await api(page).compileAndWait(project.id));
    expect(pdf).toMatch(/Usamos um Large Language Model \(LLM\)/);
    expect(pdf).toContain('Detalhe complementar da nota.');
  });

  test('digitar Enter no início do título não duplica o título', async ({ page }) => {
    const { project, chapters } = await seed(page);
    await page.goto(`/projeto/${project.id}`);
    const title = editorContent(page).getByRole('heading', { level: 1 }).first();
    await title.click();
    await page.keyboard.press('Home');
    await page.keyboard.type('Nova ');
    await waitSaved(page);
    await page.reload();
    await expect(editorContent(page).getByRole('heading', { level: 1 })).toHaveCount(1);
    const { chapter } = await api(page).chapter(project.id, chapters[0].id);
    expect(chapter.content.content.filter((n: any) => n.type === 'heading' && n.attrs.level === 1)).toHaveLength(1);
  });

  test('Enter no fim do capítulo cria parágrafo abaixo, sem mexer no título', async ({ page }) => {
    const { project } = await api(page).createProject(uniq('Enter '), 'artigo');
    const { chapters } = await api(page).chapters(project.id);
    await page.goto(`/projeto/${project.id}`);
    const ed = editorContent(page);
    await ed.click();
    await page.keyboard.press('Control+End');
    await page.keyboard.press('Enter');
    await page.keyboard.type('Texto no fim do capítulo.');
    // o título continua intacto e o texto entrou no fim
    await expect(ed.getByRole('heading', { level: 1 })).toHaveCount(1);
    await expect(ed.getByRole('heading', { level: 1 })).toHaveText('Introdução');
    const lastText = await ed.evaluate((el) => (el.lastElementChild?.textContent ?? '').trim());
    expect(lastText).toBe('Texto no fim do capítulo.');
    await waitSaved(page);
    await page.reload();
    await expect(editorContent(page).getByRole('heading', { level: 1 })).toHaveCount(1);
    const { chapter } = await api(page).chapter(project.id, chapters[0].id);
    const nodes = chapter.content.content;
    expect(nodes[0].type).toBe('heading');
    expect(nodes.filter((n: any) => n.type === 'heading' && n.attrs.level === 1)).toHaveLength(1);
    expect(JSON.stringify(nodes.at(-1))).toContain('Texto no fim do capítulo.');
  });
});

