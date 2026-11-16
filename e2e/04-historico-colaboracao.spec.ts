import { expect, test } from '@playwright/test';
import { api, createUserViaApi, doc, editorContent, h, headerAction, login, p, t, uniq } from './support/helpers';

test.describe('Histórico do projeto', () => {
  test('salvar ponto nomeado, ver versão antiga com diferenças e restaurar', async ({ page, request }) => {
    const user = await createUserViaApi(request);
    await login(page, user.username, user.password);
    const a = api(page);
    const { project } = await a.createProject(uniq('Hist '), 'artigo');
    const { chapters } = await a.chapters(project.id);
    const cid = chapters[0].id;
    await a.patchChapter(project.id, cid, { content: doc(h(1, 'Introdução', 'sec-introducao'), p(t('Versão A do texto, enviada ao orientador.'))) });

    await page.goto(`/projeto/${project.id}`);
    await expect(editorContent(page).getByText('Versão A do texto')).toBeVisible();
    await headerAction(page, 'Histórico');
    // A linha do tempo é um painel da barra lateral, não uma gaveta sobreposta.
    const panel = page.getByRole('complementary', { name: /painel: histórico do projeto/i });
    await expect(panel).toBeVisible();
    await panel.getByRole('button', { name: /salvar ponto/i }).first().click();
    const nameField = page.getByLabel(/nome do ponto/i).first();
    await nameField.fill('Enviado ao orientador');
    await page.getByRole('button', { name: 'Salvar ponto', exact: true }).click();
    await expect(panel.getByText('Enviado ao orientador').first()).toBeVisible();

    // Muda o texto depois do ponto, como se viesse de outro lugar: sai do editor para liberar o bloqueio de escrita
    await page.goto('/');
    await expect(page.getByRole('tab', { name: /Meus documentos/ })).toBeVisible();
    await a.patchChapter(project.id, cid, { content: doc(h(1, 'Introdução', 'sec-introducao'), p(t('Versão B reescrita completamente.'))) });
    await page.goto(`/projeto/${project.id}`);
    await expect(editorContent(page).getByText('Versão B reescrita')).toBeVisible();

    await headerAction(page, 'Histórico');
    await expect(page.getByRole('complementary', { name: /painel: histórico do projeto/i })).toBeVisible();
    await page.getByText('Enviado ao orientador').first().click();
    const view = page.getByRole('region', { name: /projeto no ponto selecionado/i }).or(page.getByLabel('Projeto no ponto selecionado')).first();
    await expect(view.getByText('Versão A do texto, enviada ao orientador.')).toBeVisible();
    await expect(page.getByText(/somente leitura/i).first()).toBeVisible();

    await page.getByLabel('Mostrar diferenças com o atual').check().catch(async () => {
      await page.getByRole('button', { name: /mostrar diferenças/i }).click();
    });
    await expect(page.getByLabel('Diferenças com o atual').first()).toBeVisible();

    await page.getByRole('button', { name: /restaurar este capítulo/i }).first().click();
    const confirm = page.getByRole('alertdialog').or(page.getByRole('dialog').filter({ hasText: /restaurar/i })).last();
    await confirm.getByRole('button', { name: /restaurar/i }).last().click();
    await page.getByRole('button', { name: /voltar ao presente/i }).click().catch(() => undefined);
    await expect(editorContent(page).getByText('Versão A do texto, enviada ao orientador.')).toBeVisible({ timeout: 15_000 });

    const { chapter } = await a.chapter(project.id, cid);
    expect(JSON.stringify(chapter.content)).toContain('Versão A do texto');
    const { commits } = await a.commits(project.id);
    expect(commits.some((c: any) => c.trigger === 'restore')).toBeTruthy();
    // o estado "Versão B" ficou guardado e pode ser recuperado
    expect(commits.length).toBeGreaterThanOrEqual(3);
  });
});

test.describe('Revisão pelo orientador', () => {
  test('dono compartilha como revisor; revisor lê, comenta e não edita', async ({ page, browser, request }) => {
    const owner = await createUserViaApi(request);
    const advisor = await createUserViaApi(request);
    await login(page, owner.username, owner.password);
    const a = api(page);
    const { project } = await a.createProject(uniq('Dissertação compartilhada '), 'dissertacao');
    const { chapters } = await a.chapters(project.id);
    await a.patchChapter(project.id, chapters[0].id, {
      content: doc(h(1, 'Introdução', 'sec-introducao'), p(t('Este parágrafo precisa de uma revisão cuidadosa do orientador.'))),
    });

    await page.goto(`/projeto/${project.id}`);
    await headerAction(page, 'Compartilhar');
    const share = page.getByRole('dialog', { name: /compartilhar/i });
    await share.getByLabel('Nome de usuário').fill(advisor.username);
    await share.getByLabel('Papel').selectOption({ label: /revisor/i as unknown as string }).catch(async () => {
      await share.getByLabel('Papel').selectOption('reviewer');
    });
    await share.getByRole('button', { name: /adicionar/i }).click();
    await expect(share.getByText(advisor.displayName).first()).toBeVisible();

    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const rp = await ctx.newPage();
    await login(rp, advisor.username, advisor.password);
    // Os compartilhados comigo ficam na aba própria, separados dos meus documentos.
    await rp.getByRole('tab', { name: /compartilhados comigo/i }).click();
    await expect(rp.getByText(/compartilhado por/i).first()).toBeVisible();
    await rp.goto(`/projeto/${project.id}`);
    await expect(rp.getByText(/modo revisão/i).first()).toBeVisible();
    const ed = editorContent(rp);
    await expect(ed).toHaveAttribute('contenteditable', 'false');

    // seleciona um trecho e comenta
    const para = rp.locator('.ProseMirror p', { hasText: 'revisão cuidadosa' }).first();
    await para.click({ clickCount: 3 });
    await rp.getByRole('button', { name: 'Comentar', exact: true }).click();
    await rp.getByLabel('Texto do comentário').fill('Sugiro citar a fonte deste dado.');
    await rp.getByRole('button', { name: /^(enviar|comentar)$/i }).last().click();

    const cs = await (await rp.request.get(`/api/projects/${project.id}/comments`)).json();
    expect(cs.comments).toHaveLength(1);
    expect(cs.comments[0].anchor.quote).toContain('revisão cuidadosa');

    // revisor não pode alterar conteúdo pela API
    const denied = await rp.request.patch(`/api/projects/${project.id}/chapters/${chapters[0].id}`, { data: { title: 'x' } });
    expect(denied.status()).toBe(403);
    await ctx.close();

    // dono vê o comentário destacado e no painel
    await page.reload();
    await page.getByRole('button', { name: /comentários/i }).first().click();
    await expect(page.getByText('Sugiro citar a fonte deste dado.')).toBeVisible();
  });
});
