import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { api, createUserViaApi, editorContent, login, pdfText, uniq } from './support/helpers';

test.describe('Projeto de dissertação: criação, configurações e PDF', () => {
  test('cria dissertação pela interface com estrutura guiada', async ({ page, request }) => {
    const user = await createUserViaApi(request);
    await login(page, user.username, user.password);

    const title = uniq('Dissertação ');
    await page.getByRole('button', { name: 'Novo projeto' }).first().click();
    const dialog = page.getByRole('dialog', { name: 'Novo projeto' });
    await dialog.getByLabel('Nome do projeto').fill(title);
    await dialog.getByRole('radio', { name: /dissertação/i }).click();
    await expect(dialog.getByLabel('Idioma do documento')).toHaveValue('pt-BR');
    await dialog.getByRole('button', { name: 'Criar projeto' }).click();

    await expect(page).toHaveURL(/\/projeto\//);
    for (const chapter of ['Introdução', 'Revisão da literatura', 'Metodologia', 'Resultados e discussão', 'Conclusão']) {
      await expect(page.getByRole('button', { name: chapter, exact: true }).or(page.getByText(chapter, { exact: true })).first()).toBeVisible();
    }
    // Estrutura guiada: seções sugeridas e dicas que não vão para o PDF
    const editor = editorContent(page);
    await expect(editor.getByRole('heading', { name: 'Contextualização' })).toBeVisible();
    await expect(page.getByText(/Apresente o tema e o contexto/)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Dispensar dica' }).first()).toBeVisible();
  });

  test('texto digitado é salvo automaticamente e persiste após recarregar', async ({ page, request }) => {
    const user = await createUserViaApi(request);
    await login(page, user.username, user.password);
    const { project } = await api(page).createProject(uniq('Artigo '), 'artigo');
    await page.goto(`/projeto/${project.id}`);

    const editor = editorContent(page);
    await editor.click();
    await page.keyboard.press('Control+End');
    await page.keyboard.press('Enter');
    const frase = `Frase de teste persistente ${uniq('x')}.`;
    await page.keyboard.type(frase);
    await expect(page.getByText('Salvo', { exact: true }).first()).toBeVisible({ timeout: 15_000 });

    await page.reload();
    await expect(editorContent(page).getByText(frase)).toBeVisible();
  });

  test('configurações acadêmicas persistem e aparecem no PDF gerado pela interface', async ({ page, request }) => {
    test.setTimeout(300_000);
    const user = await createUserViaApi(request);
    await login(page, user.username, user.password);
    const title = 'Modelos de linguagem na escrita acadêmica';
    const { project } = await api(page).createProject(title, 'dissertacao');
    await page.goto(`/projeto/${project.id}`);

    await page.getByRole('button', { name: 'Configurações do documento' }).click();
    const dialog = page.getByRole('dialog', { name: 'Configurações do documento' });
    await dialog.getByRole('tab', { name: /informações acadêmicas/i }).click();
    await dialog.getByRole('button', { name: /adicionar autor/i }).click();
    await dialog.getByLabel(/nome do autor 1|autor 1/i).first().fill('Ana Beatriz Souza');
    await dialog.getByLabel('Orientador', { exact: true }).fill('Prof. Dr. Carlos Lima');
    await dialog.getByLabel('Instituição', { exact: true }).fill('Universidade Federal de Exemplo');
    await dialog.getByLabel(/programa/i).first().fill('Ciência da Computação');
    await dialog.getByLabel('Cidade', { exact: true }).fill('Recife');
    await dialog.getByRole('button', { name: 'Salvar configurações' }).click();
    await expect(dialog).toBeHidden();

    await page.reload();
    const saved = (await api(page).project(project.id)).project.settings;
    expect(saved.info.authors).toEqual(['Ana Beatriz Souza']);
    expect(saved.info.advisor).toBe('Prof. Dr. Carlos Lima');
    expect(saved.info.city).toBe('Recife');

    await page.getByRole('button', { name: 'Gerar PDF' }).click();
    const pdfDialog = page.getByRole('dialog', { name: 'Gerar PDF' });
    const download = pdfDialog.getByRole('link', { name: 'Baixar PDF' });
    await expect(download).toBeVisible({ timeout: 240_000 });
    const [file] = await Promise.all([page.waitForEvent('download'), download.click()]);
    const text = pdfText(readFileSync(await file.path()));

    expect(text).toContain(title);
    expect(text).toMatch(/Ana Beatriz Souza/i);
    expect(text).toContain('Universidade Federal de Exemplo');
    expect(text).toMatch(/Dissertação apresentada/i);
    expect(text).toContain('Prof. Dr. Carlos Lima');
    expect(text).toContain('Recife');
    // Estrutura guiada: títulos entram, dicas não
    expect(text).toContain('Contextualização');
    expect(text).not.toContain('Apresente o tema e o contexto');
    // Sumário não lista a si mesmo
    const sumario = text.slice(text.indexOf('Sumário'), text.indexOf('Sumário') + 1500);
    expect(sumario.match(/Sumário/g)?.length ?? 0).toBe(1);
  });
});
