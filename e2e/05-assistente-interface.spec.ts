import { expect, test, type Page } from '@playwright/test';
import {
  ADMIN, api, createUserViaApi, doc, editorContent, h, headerAction, login, mockNext, mockRequests, mockReset, p, t, uniq,
} from './support/helpers';

async function projectWithCitation(page: Page) {
  const a = api(page);
  const { project } = await a.createProject(uniq('Assist '), 'artigo');
  const { chapters } = await a.chapters(project.id);
  await a.importBib(project.id);
  const img = (await a.uploadImage(project.id, 'resultados.png')).image;
  await a.patchChapter(project.id, chapters[0].id, {
    content: doc(
      h(1, 'Introdução', 'sec-introducao'),
      p(
        t('os modelo de linguagem tem mudado muito as coisa na area '),
        { type: 'citation', attrs: { keys: ['silva2024'], mode: 'parenthetical', locator: null } },
        t(' e isso é importante.'),
      ),
      { type: 'figure', attrs: { imageId: img.id, caption: '', label: 'fig-resultados', width: 70, source: '' } },
    ),
  });
  return { project, chapterId: chapters[0].id };
}

test.describe('Assistente de escrita', () => {
  test.beforeEach(async ({ page, request }) => {
    await mockReset(request);
    const user = await createUserViaApi(request);
    await login(page, user.username, user.password);
  });

  test('edita trecho selecionado com diferenças e preserva a citação ao aceitar', async ({ page, request }) => {
    const { project, chapterId } = await projectWithCitation(page);
    await page.goto(`/projeto/${project.id}`);
    const para = editorContent(page).locator('p', { hasText: 'os modelo de linguagem' }).first();
    await para.click({ clickCount: 3 });
    await page.getByRole('button', { name: 'Assistente', exact: true }).click();

    await mockNext(request, {
      text: 'Os modelos de linguagem têm transformado de forma significativa a área ⟦1⟧, o que torna o tema relevante.',
      explanation: 'Corrigi a concordância e deixei o registro mais formal.',
    });
    const input = page.getByLabel('O que você quer fazer?');
    await expect(input).toBeFocused();
    await input.fill('Corrigir gramática e deixar mais formal');
    await input.press('Enter');

    const diff = page.getByLabel('Diferenças sugeridas');
    await expect(diff).toBeVisible();
    await expect(diff).toContainText('transformado');
    await expect(page.getByText(/Corrigi a concordância/)).toBeVisible();
    await page.getByRole('button', { name: 'Aceitar' }).click();

    await expect(editorContent(page).getByText(/Os modelos de linguagem têm transformado/)).toBeVisible();
    await expect(editorContent(page).getByText('(Silva; Souza, 2024)').or(editorContent(page).getByText(/Silva.*2024/)).first()).toBeVisible();
    await expect(page.getByText('Salvo', { exact: true }).first()).toBeVisible({ timeout: 15_000 });
    await page.waitForTimeout(1500);
    const { chapter } = await api(page).chapter(project.id, chapterId);
    const nodes = JSON.stringify(chapter.content);
    expect(nodes).toContain('"type":"citation"');
    expect(nodes).toContain('silva2024');
    expect(nodes).not.toContain('⟦');

    // a requisição enviada à API levou o marcador, não o texto da citação
    const reqs = await mockRequests(request);
    const userMsg = JSON.stringify(reqs.at(-1).messages);
    expect(userMsg).toContain('⟦1⟧');

    // Ctrl+Z desfaz a sugestão em um passo
    await editorContent(page).click();
    await page.keyboard.press('Control+z');
    await expect(editorContent(page).getByText(/os modelo de linguagem tem mudado/)).toBeVisible();
  });

  test('sugere legenda enviando a imagem da figura ao modelo de visão', async ({ page, request }) => {
    const { project } = await projectWithCitation(page);
    await page.goto(`/projeto/${project.id}`);
    await mockNext(request, { caption: 'Evolução do desempenho ao longo dos experimentos', explanation: 'Gráfico de barras crescente.' });
    const figure = editorContent(page).locator('.figure-node').first();
    await figure.hover();
    await figure.getByRole('button', { name: 'Sugerir legenda' }).click();
    await expect(page.getByText('Evolução do desempenho ao longo dos experimentos')).toBeVisible();
    await page.getByRole('button', { name: 'Aceitar' }).click();
    await expect(figure.getByLabel('Legenda da figura')).toHaveValue('Evolução do desempenho ao longo dos experimentos');

    const reqs = await mockRequests(request);
    const last = reqs.at(-1);
    expect(last.model).toBe('deepseek-flash');
    expect(JSON.stringify(last.messages)).toMatch(/"image_url":\{"url":"data:image\/png;base64,/);
  });

  test('erro da API aparece como mensagem amigável', async ({ page, request }) => {
    const { project } = await projectWithCitation(page);
    await page.goto(`/projeto/${project.id}`);
    await editorContent(page).locator('p', { hasText: 'os modelo' }).first().click({ clickCount: 3 });
    await page.getByRole('button', { name: 'Assistente', exact: true }).click();
    await mockNext(request, 'Insufficient Balance', 402);
    await page.getByLabel('O que você quer fazer?').fill('Resumir');
    await page.getByLabel('O que você quer fazer?').press('Enter');
    await expect(page.getByText(/saldo/i).first()).toBeVisible();
    await expect(page.getByText(/Insufficient Balance/)).toHaveCount(0);
  });
});

test.describe('Administração do Assistente', () => {
  test('admin salva chave (que nunca volta inteira) e testa a conexão', async ({ page, request }) => {
    await mockReset(request);
    await login(page, ADMIN.username, ADMIN.password);
    await page.goto('/admin/configuracoes');
    await expect(page.getByRole('heading', { name: /assistente de escrita/i })).toBeVisible();
    const trocar = page.getByRole('button', { name: /trocar chave/i });
    if (await trocar.count()) await trocar.click();
    await page.getByLabel(/chave da api/i).fill('sk-nova-chave-secreta-9876');
    await page.getByRole('button', { name: /^salvar/i }).click();
    await expect(page.getByText(/chave salva/i)).toBeVisible();
    await expect(page.getByText(/9876/)).toBeVisible();

    const res = await page.request.get('/api/admin/settings');
    const body = await res.text();
    expect(body).not.toContain('sk-nova-chave-secreta-9876');

    await mockNext(request, { text: 'ok' });
    await page.getByRole('button', { name: /testar conexão/i }).click();
    await expect(page.getByText(/chave válida/i)).toBeVisible();
  });
});

test.describe('Interface de escrita', () => {
  test.beforeEach(async ({ page, request }) => {
    const user = await createUserViaApi(request);
    await login(page, user.username, user.password);
  });

  test('barra lateral recolhe, expande e lembra o estado', async ({ page }) => {
    const { project } = await api(page).createProject(uniq('Layout '), 'artigo');
    await page.goto(`/projeto/${project.id}`);
    // o cartão do editor ganha a largura do painel (o texto mantém a largura de leitura)
    const editorLeft = async () => (await editorContent(page).boundingBox())!.x;
    const before = await editorLeft();
    await page.getByRole('button', { name: 'Recolher painel' }).click();
    await expect(page.getByRole('button', { name: 'Recolher painel' })).toHaveCount(0);
    expect(await editorLeft()).toBeLessThan(before - 100);
    await page.reload();
    await expect(page.getByRole('button', { name: 'Recolher painel' })).toHaveCount(0);
  });

  test('modo foco mostra só o texto e tem botão de voltar', async ({ page }) => {
    const { project } = await api(page).createProject(uniq('Foco '), 'artigo');
    await page.goto(`/projeto/${project.id}`);
    await page.getByRole('button', { name: /modo foco/i }).first().click();
    await expect(page.getByRole('button', { name: 'Gerar PDF' })).toBeHidden();
    await expect(page.getByRole('button', { name: 'Negrito' })).toBeHidden();
    await expect(page.getByRole('button', { name: 'Recolher painel' })).toBeHidden();
    const sair = page.getByRole('button', { name: 'Sair do modo foco' });
    await expect(sair).toBeVisible();
    await editorContent(page).click();
    await page.keyboard.type('digitando no foco ');
    await expect(sair).toBeAttached();
    await sair.click();
    await expect(page.getByRole('button', { name: 'Gerar PDF' })).toBeVisible();

    await page.keyboard.press('Control+Shift+F');
    await expect(page.getByRole('button', { name: 'Sair do modo foco' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('button', { name: 'Gerar PDF' })).toBeVisible();
  });

  test('verificar documento aponta problemas e navega até eles', async ({ page }) => {
    const a = api(page);
    const { project } = await a.createProject(uniq('Verif '), 'dissertacao');
    const { chapters } = await a.chapters(project.id);
    await a.patchChapter(project.id, chapters[0].id, {
      content: doc(
        h(1, 'Introdução', 'sec-introducao'),
        p(t('Ver '), { type: 'crossRef', attrs: { target: 'fig-inexistente', format: 'number' } }, t(' e '),
          { type: 'citation', attrs: { keys: ['naoexiste2020'], mode: 'parenthetical', locator: null } }, t('.')),
      ),
    });
    await page.goto(`/projeto/${project.id}`);
    await headerAction(page, 'Verificar documento');
    // A verificação vive no painel da barra lateral.
    const panel = page.getByRole('complementary', { name: /painel: verificar documento/i });
    await expect(panel.getByText(/referência cruzada|referência quebrada/i).first()).toBeVisible();
    await expect(panel.getByText(/naoexiste2020/).first()).toBeVisible();
    await expect(panel.getByText(/orientador|instituição|autor/i).first()).toBeVisible();
    await expect(panel.getByRole('button', { name: 'Ir para' }).first()).toBeVisible();
  });
});
