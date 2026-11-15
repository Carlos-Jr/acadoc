import { expect, test } from '@playwright/test';
import { ADMIN, createUserViaApi, login, uniq } from './support/helpers';

test.describe('Acesso e usuários', () => {
  test('tela de login não oferece cadastro e recusa senha errada', async ({ page }) => {
    await page.goto('/');
    await expect(page).toHaveURL(/\/login/);
    await expect(page.getByRole('link', { name: /cadastr|registr|criar conta/i })).toHaveCount(0);
    await expect(page.getByRole('button', { name: /cadastr|registr|criar conta/i })).toHaveCount(0);

    await page.getByLabel('Usuário').fill(ADMIN.username);
    await page.getByLabel('Senha').fill('senha-errada');
    await page.getByRole('button', { name: 'Entrar' }).click();
    await expect(page.getByText(/usuário ou senha|inválid|incorret/i)).toBeVisible();
    await expect(page).toHaveURL(/\/login/);
  });

  test('não existe rota pública de registro na API', async ({ request }) => {
    for (const path of ['/api/auth/register', '/api/register', '/api/auth/signup', '/api/users']) {
      const res = await request.post(path, { data: { username: 'x', password: 'y12345', displayName: 'x', role: 'admin' } });
      expect([401, 403, 404, 405]).toContain(res.status());
    }
  });

  test('admin cria usuário pela interface e o novo usuário entra', async ({ page, browser }) => {
    await login(page, ADMIN.username, ADMIN.password);
    await page.goto('/admin/usuarios');
    await expect(page.getByRole('heading', { name: /usuários/i }).first()).toBeVisible();

    const username = uniq('ana');
    await page.getByRole('button', { name: /adicionar usuário|novo usuário/i }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Nome de usuário').fill(username);
    await dialog.getByLabel('Nome de exibição').fill('Ana Pesquisadora');
    await dialog.getByLabel('Senha', { exact: true }).fill('Segura123!');
    await dialog.getByRole('button', { name: /criar usuário/i }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByRole('cell', { name: username })).toBeVisible();

    const ctx = await browser.newContext();
    const other = await ctx.newPage();
    await login(other, username, 'Segura123!');
    await expect(other.getByText('Ana Pesquisadora')).toBeVisible();
    await ctx.close();
  });

  test('usuário comum não acessa a administração', async ({ page, request }) => {
    const user = await createUserViaApi(request);
    await login(page, user.username, user.password);
    const res = await page.request.get('/api/users');
    expect(res.status()).toBe(403);
    await page.goto('/admin/usuarios');
    await expect(page.getByRole('button', { name: /adicionar usuário/i })).toHaveCount(0);
    const settings = await page.request.get('/api/admin/settings');
    expect(settings.status()).toBe(403);
  });

  test('sair encerra a sessão', async ({ page }) => {
    await login(page, ADMIN.username, ADMIN.password);
    await page.getByRole('button', { name: 'Menu do usuário' }).click();
    await page.getByRole('menuitem', { name: /sair/i }).click();
    await expect(page).toHaveURL(/\/login/);
    expect((await page.request.get('/api/auth/me')).status()).toBe(401);
  });
});
