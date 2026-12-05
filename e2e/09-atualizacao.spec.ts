import { expect, test } from '@playwright/test';
import { api, createUserViaApi, doc, editorContent, h, login, p, t, uniq } from './support/helpers';

/**
 * Simula a publicação de uma versão nova: as respostas da API passam a
 * anunciar outra versão no cabeçalho X-App-Version.
 */
async function announceNewVersion(page: import('@playwright/test').Page, version: string) {
  await page.route('**/api/**', async (route) => {
    const response = await route.fetch();
    await route.fulfill({ response, headers: { ...response.headers(), 'x-app-version': version } });
  });
}

test.describe('Atualização para a versão nova', () => {
  test('aba sem editor recarrega sozinha e não entra em ciclo', async ({ page, request }) => {
    const user = await createUserViaApi(request);
    await login(page, user.username, user.password);
    await page.goto('/');
    await expect(page.getByRole('link', { name: /Novo projeto|Criar/ }).or(page.getByRole('button', { name: /Novo projeto/ })).first()).toBeVisible();

    // Aba parada: a versão nova é descoberta pelo version.json ao voltar à aba.
    await announceNewVersion(page, 'versao-nova');
    await page.route('**/version.json', (route) => route.fulfill({ json: { version: 'versao-nova' } }));
    const reloaded = page.waitForEvent('load');
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await reloaded;

    // Depois de recarregar, o servidor (simulado) ainda anuncia outra versão:
    // o app não recarrega de novo; só mostra o aviso.
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await expect(page.getByRole('status').filter({ hasText: 'Há uma nova versão do editMytex.' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Atualizar agora' })).toBeVisible();
  });

  test('com o editor aberto, conta, salva o texto e recarrega', async ({ page, request }) => {
    const user = await createUserViaApi(request);
    await login(page, user.username, user.password);
    const a = api(page);
    const { project } = await a.createProject(uniq('Atualização '), 'dissertacao');
    const { chapters } = await a.chapters(project.id);
    await a.patchChapter(project.id, chapters[0]!.id, { content: doc(h(1, 'Introdução'), p(t('Texto inicial.'))) });
    await page.goto(`/projeto/${project.id}`);
    await editorContent(page).getByText('Texto inicial.').click();
    await page.keyboard.press('End');

    await announceNewVersion(page, 'versao-nova-2');
    await page.keyboard.type(' Escrito antes da atualização.');
    const banner = page.getByRole('status').filter({ hasText: /Nova versão do editMytex/ });
    await expect(banner).toBeVisible();
    await expect(banner).toContainText(/Atualizando em \d+ s/);
    if (process.env.E2E_SHOTS) await page.screenshot({ path: `${process.env.E2E_SHOTS}/aviso-versao.png` });

    const reloaded = page.waitForEvent('load', { timeout: 30_000 });
    await reloaded;
    await expect(editorContent(page).getByText('Escrito antes da atualização.')).toBeVisible();
    const { chapter } = await a.chapter(project.id, chapters[0]!.id);
    expect(JSON.stringify(chapter.content)).toContain('Escrito antes da atualização.');
  });

  test('tela de abertura aparece enquanto o app baixa', async ({ page }) => {
    await page.route('**/assets/*.js', async (route) => {
      await new Promise((r) => setTimeout(r, 1500));
      await route.continue();
    });
    await page.goto('/login', { waitUntil: 'commit' });
    await expect(page.locator('.boot')).toContainText('Carregando…');
    if (process.env.E2E_SHOTS) await page.screenshot({ path: `${process.env.E2E_SHOTS}/abertura.png` });
    // Quando o app monta, a tela de abertura some.
    await expect(page.locator('.boot')).toHaveCount(0, { timeout: 15_000 });
  });
});
