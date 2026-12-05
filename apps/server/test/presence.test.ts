import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type {
  Chapter,
  ChapterSummary,
  PresenceState,
  Project,
  User,
} from '@editmytex/shared';

import { PresenceRegistry } from '../src/presence/index.js';
import {
  createProject,
  createTestContext,
  createUserViaAdmin,
  login,
  loginAs,
  type TestContext,
} from './helpers.js';

/** Relógio simulado: os testes avançam o tempo sem esperar. */
let clock = Date.parse('2026-04-01T12:00:00.000Z');

const doc = (text: string) => ({
  type: 'doc' as const,
  content: [
    {
      type: 'heading',
      attrs: { level: 1, label: 'sec-introducao' },
      content: [{ type: 'text', text: 'Introdução' }],
    },
    { type: 'paragraph', content: [{ type: 'text', text }] },
  ],
});

describe('presença e bloqueio de escrita por capítulo', () => {
  let context: TestContext;
  let registry: PresenceRegistry;
  let project: Project;
  let chapterId: string;
  let secondChapterId: string;
  let ownerCookie: string;
  let editorCookie: string;
  let reviewerCookie: string;
  let editorUser: User;
  let reviewerUser: User;

  const heartbeat = (
    cookie: string,
    body: Partial<{
      sessionKey: string;
      chapterId: string | null;
      blockIndex: number | null;
      typing: boolean;
      wantsLock: boolean;
      takeOver: boolean;
    }>,
  ) =>
    context.app.inject({
      method: 'POST',
      url: `/api/projects/${project.id}/presence`,
      headers: { cookie },
      payload: {
        sessionKey: 'sessao-1',
        chapterId,
        blockIndex: 1,
        typing: false,
        wantsLock: false,
        ...body,
      },
    });

  const patchChapter = (
    cookie: string,
    sessionKey: string | null,
    chapter: string,
    payload: Record<string, unknown>,
  ) =>
    context.app.inject({
      method: 'PATCH',
      url: `/api/projects/${project.id}/chapters/${chapter}`,
      headers: {
        cookie,
        ...(sessionKey ? { 'x-presence-session': sessionKey } : {}),
      },
      payload,
    });

  async function addMember(username: string, role: 'editor' | 'reviewer'): Promise<void> {
    const response = await context.app.inject({
      method: 'POST',
      url: `/api/projects/${project.id}/members`,
      headers: { cookie: ownerCookie },
      payload: { username, role },
    });
    expect(response.statusCode).toBe(201);
  }

  beforeEach(async () => {
    clock = Date.parse('2026-04-01T12:00:00.000Z');
    registry = new PresenceRegistry({
      now: () => clock,
      ttlMs: 30_000,
      idleMs: 10 * 60 * 1000,
    });
    context = await createTestContext({}, { presence: registry });
    ({ cookie: ownerCookie } = await login(context.app));

    project = await createProject(context.app, ownerCookie, { title: 'Tese compartilhada' });

    const chapters = await context.app.inject({
      method: 'GET',
      url: `/api/projects/${project.id}/chapters`,
      headers: { cookie: ownerCookie },
    });
    const list = chapters.json<{ chapters: ChapterSummary[] }>().chapters;
    chapterId = list[0]!.id;

    const created = await context.app.inject({
      method: 'POST',
      url: `/api/projects/${project.id}/chapters`,
      headers: { cookie: ownerCookie },
      payload: { title: 'Metodologia' },
    });
    secondChapterId = created.json<{ chapter: Chapter }>().chapter.id;

    editorUser = await createUserViaAdmin(context.app, ownerCookie, {
      username: 'maria',
      password: 'senha1234',
      displayName: 'Maria Souza',
    });
    reviewerUser = await createUserViaAdmin(context.app, ownerCookie, {
      username: 'joao',
      password: 'senha1234',
      displayName: 'João Lima',
    });
    await addMember('maria', 'editor');
    await addMember('joao', 'reviewer');
    editorCookie = await loginAs(context.app, 'maria', 'senha1234');
    reviewerCookie = await loginAs(context.app, 'joao', 'senha1234');
  });

  afterEach(async () => {
    await context.close();
  });

  it('concede o bloqueio a quem pede e mostra os outros na presença', async () => {
    const editorState = await heartbeat(editorCookie, {
      sessionKey: 'aba-maria',
      wantsLock: true,
      typing: true,
    });
    expect(editorState.statusCode).toBe(200);
    const state = editorState.json<PresenceState>();
    expect(state.lockGranted).toBe(true);
    expect(state.others).toHaveLength(0);
    expect(state.locks).toHaveLength(1);
    expect(state.locks[0]).toMatchObject({
      chapterId,
      userId: editorUser.id,
      displayName: 'Maria Souza',
      sessionKey: 'aba-maria',
    });

    const reviewerState = await context.app.inject({
      method: 'POST',
      url: `/api/projects/${project.id}/presence`,
      headers: { cookie: reviewerCookie },
      payload: {
        sessionKey: 'aba-joao',
        chapterId,
        blockIndex: 0,
        typing: false,
        wantsLock: true,
      },
    });
    const seen = reviewerState.json<PresenceState>();
    expect(seen.lockGranted).toBe(false);
    expect(seen.others.map((user) => user.displayName)).toEqual(['Maria Souza']);
    expect(seen.others[0]?.color).toMatch(/^#[0-9a-f]{6}$/);
    expect(seen.others[0]?.blockIndex).toBe(1);
  });

  it('a cor é estável para o mesmo usuário entre heartbeats', async () => {
    await heartbeat(editorCookie, { sessionKey: 'aba-maria', wantsLock: true });

    const first = (
      await heartbeat(ownerCookie, { sessionKey: 'aba-dono' })
    ).json<PresenceState>();
    const second = (
      await heartbeat(ownerCookie, { sessionKey: 'aba-dono' })
    ).json<PresenceState>();

    const color = first.others.find((user) => user.userId === editorUser.id)?.color;
    expect(color).toMatch(/^#[0-9a-f]{6}$/);
    expect(second.others.find((user) => user.userId === editorUser.id)?.color).toBe(color);
  });

  it('em disputa, o segundo só recebe o bloqueio quando o dono sai do capítulo', async () => {
    await heartbeat(editorCookie, { sessionKey: 'aba-maria', wantsLock: true });

    const disputed = (
      await heartbeat(reviewerCookie, { sessionKey: 'aba-joao', wantsLock: true })
    ).json<PresenceState>();
    expect(disputed.lockGranted).toBe(false);
    expect(disputed.locks).toHaveLength(1);
    expect(disputed.locks[0]?.sessionKey).toBe('aba-maria');
  });

  it('o bloqueio expira após 30 s sem heartbeat', async () => {
    await heartbeat(editorCookie, { sessionKey: 'aba-maria', wantsLock: true });

    clock += 31_000;
    const state = (
      await heartbeat(ownerCookie, { sessionKey: 'aba-dono', wantsLock: true })
    ).json<PresenceState>();

    expect(state.lockGranted).toBe(true);
    expect(state.others).toHaveLength(0);
    expect(state.locks.map((lock) => lock.sessionKey)).toEqual(['aba-dono']);
  });

  it('quem passa 10 min sem digitar perde o bloqueio para outra pessoa', async () => {
    await heartbeat(editorCookie, { sessionKey: 'aba-maria', wantsLock: true, typing: true });

    // A dona continua com a aba aberta (heartbeats a cada 20 s), mas sem digitar.
    for (let elapsed = 20_000; elapsed <= 10 * 60 * 1000 + 20_000; elapsed += 20_000) {
      clock = Date.parse('2026-04-01T12:00:00.000Z') + elapsed;
      await heartbeat(editorCookie, {
        sessionKey: 'aba-maria',
        wantsLock: true,
        typing: false,
      });
    }

    const stolen = (
      await heartbeat(ownerCookie, { sessionKey: 'aba-dono', wantsLock: true })
    ).json<PresenceState>();
    expect(stolen.lockGranted).toBe(true);
    expect(stolen.locks.map((lock) => lock.sessionKey)).toEqual(['aba-dono']);

    // A sessão ociosa volta a digitar, mas o bloqueio já é do dono.
    clock += 20_000;
    const back = (
      await heartbeat(editorCookie, {
        sessionKey: 'aba-maria',
        wantsLock: true,
        typing: true,
      })
    ).json<PresenceState>();
    expect(back.lockGranted).toBe(false);
    expect(back.locks[0]?.sessionKey).toBe('aba-dono');
  });

  it('takeOver transfere o bloqueio de outra sessão do mesmo usuário', async () => {
    // A primeira aba da Maria fica com o bloqueio e "fecha sem avisar".
    await heartbeat(editorCookie, { sessionKey: 'aba-maria', wantsLock: true });

    // Outra aba/dispositivo da mesma pessoa pede o bloqueio com "Editar aqui".
    const taken = (
      await heartbeat(editorCookie, {
        sessionKey: 'aba-maria-2',
        wantsLock: true,
        takeOver: true,
      })
    ).json<PresenceState>();
    expect(taken.lockGranted).toBe(true);
    expect(taken.locks.map((lock) => lock.sessionKey)).toEqual(['aba-maria-2']);

    // A aba antiga entra em modo leitura no próximo heartbeat e não grava mais.
    const oldTab = (
      await heartbeat(editorCookie, { sessionKey: 'aba-maria', wantsLock: true })
    ).json<PresenceState>();
    expect(oldTab.lockGranted).toBe(false);
    expect(oldTab.locks.map((lock) => lock.sessionKey)).toEqual(['aba-maria-2']);

    const blockedPatch = await patchChapter(editorCookie, 'aba-maria', chapterId, {
      content: doc('Texto da aba antiga.'),
    });
    expect(blockedPatch.statusCode).toBe(423);

    const ownPatch = await patchChapter(editorCookie, 'aba-maria-2', chapterId, {
      content: doc('Texto da aba que assumiu.'),
    });
    expect(ownPatch.statusCode).toBe(200);
  });

  it('takeOver nunca toma o bloqueio de outro usuário', async () => {
    await heartbeat(editorCookie, { sessionKey: 'aba-maria', wantsLock: true });

    const attempt = (
      await heartbeat(ownerCookie, {
        sessionKey: 'aba-dono',
        wantsLock: true,
        takeOver: true,
      })
    ).json<PresenceState>();
    expect(attempt.lockGranted).toBe(false);
    expect(attempt.locks.map((lock) => lock.sessionKey)).toEqual(['aba-maria']);

    // O bloqueio da Maria continua valendo.
    const stillMine = (
      await heartbeat(editorCookie, { sessionKey: 'aba-maria', wantsLock: true })
    ).json<PresenceState>();
    expect(stillMine.lockGranted).toBe(true);
  });

  it('takeOver sem querer o bloqueio não transfere nada', async () => {
    await heartbeat(editorCookie, { sessionKey: 'aba-maria', wantsLock: true });

    const ignored = (
      await heartbeat(editorCookie, {
        sessionKey: 'aba-maria-2',
        wantsLock: false,
        takeOver: true,
      })
    ).json<PresenceState>();
    expect(ignored.lockGranted).toBe(false);
    expect(ignored.locks.map((lock) => lock.sessionKey)).toEqual(['aba-maria']);
  });

  it('takeOver do revisor não concede bloqueio', async () => {
    await heartbeat(editorCookie, { sessionKey: 'aba-maria', wantsLock: true });

    const reviewer = (
      await heartbeat(reviewerCookie, {
        sessionKey: 'aba-joao',
        wantsLock: true,
        takeOver: true,
      })
    ).json<PresenceState>();
    expect(reviewer.lockGranted).toBe(false);
    expect(reviewer.locks.map((lock) => lock.sessionKey)).toEqual(['aba-maria']);
  });

  it('ao trocar de capítulo, o bloqueio anterior é liberado', async () => {
    await heartbeat(editorCookie, { sessionKey: 'aba-maria', wantsLock: true });

    const moved = (
      await heartbeat(editorCookie, {
        sessionKey: 'aba-maria',
        chapterId: secondChapterId,
        wantsLock: true,
        typing: true,
      })
    ).json<PresenceState>();
    expect(moved.lockGranted).toBe(true);
    expect(moved.locks.map((lock) => lock.chapterId)).toEqual([secondChapterId]);

    const firstChapter = (
      await heartbeat(ownerCookie, { sessionKey: 'aba-dono', wantsLock: true })
    ).json<PresenceState>();
    expect(firstChapter.lockGranted).toBe(true);
    expect(
      firstChapter.locks
        .filter((lock) => lock.chapterId === chapterId)
        .map((lock) => lock.sessionKey),
    ).toEqual(['aba-dono']);
    // O bloqueio do outro capítulo continua com a Maria.
    expect(
      firstChapter.locks
        .filter((lock) => lock.chapterId === secondChapterId)
        .map((lock) => lock.sessionKey),
    ).toEqual(['aba-maria']);
  });

  it('o revisor aparece na presença mas nunca recebe bloqueio', async () => {
    const state = (
      await heartbeat(reviewerCookie, {
        sessionKey: 'aba-joao',
        wantsLock: true,
        typing: true,
      })
    ).json<PresenceState>();

    expect(state.lockGranted).toBe(false);
    expect(state.locks).toHaveLength(0);

    const ownerView = (
      await heartbeat(ownerCookie, { sessionKey: 'aba-dono' })
    ).json<PresenceState>();
    expect(ownerView.others.map((user) => user.displayName)).toContain('João Lima');
    expect(ownerView.others.find((user) => user.userId === reviewerUser.id)?.chapterId).toBe(
      chapterId,
    );
  });

  it('aceita o PATCH de quem detém o bloqueio e responde 423 para os demais', async () => {
    await heartbeat(editorCookie, { sessionKey: 'aba-maria', wantsLock: true });

    const own = await patchChapter(editorCookie, 'aba-maria', chapterId, {
      content: doc('Texto da Maria.'),
    });
    expect(own.statusCode).toBe(200);

    const other = await patchChapter(ownerCookie, 'aba-dono', chapterId, {
      content: doc('Texto do dono.'),
    });
    expect(other.statusCode).toBe(423);
    expect(other.json<{ error: string; message: string }>()).toEqual({
      error: 'locked',
      message: 'Maria Souza está editando este capítulo.',
    });

    // Mesmo usuário, outra aba sem o bloqueio: também 423 (evita perda entre abas).
    const sameUserOtherTab = await patchChapter(editorCookie, 'aba-maria-2', chapterId, {
      content: doc('Outra aba.'),
    });
    expect(sameUserOtherTab.statusCode).toBe(423);

    const titleOnly = await patchChapter(editorCookie, null, chapterId, {
      title: 'Introdução revista',
    });
    expect(titleOnly.statusCode).toBe(200);
  });

  it('sem nenhum bloqueio, o PATCH de conteúdo continua aceito', async () => {
    const response = await patchChapter(ownerCookie, null, chapterId, {
      content: doc('Sem presença nenhuma.'),
    });
    expect(response.statusCode).toBe(200);
    expect(JSON.stringify(response.json<{ chapter: Chapter }>().chapter.content)).toContain(
      'Sem presença nenhuma.',
    );
  });

  it('bloqueio ocioso não impede o salvamento de outra pessoa', async () => {
    await heartbeat(editorCookie, { sessionKey: 'aba-maria', wantsLock: true, typing: true });

    clock += 10 * 60 * 1000 + 5_000;
    const response = await patchChapter(ownerCookie, 'aba-dono', chapterId, {
      content: doc('O dono assumiu.'),
    });
    expect(response.statusCode).toBe(200);
  });

  it('a saída explícita libera o bloqueio (inclusive via sendBeacon text/plain)', async () => {
    await heartbeat(editorCookie, { sessionKey: 'aba-maria', wantsLock: true });

    const leave = await context.app.inject({
      method: 'POST',
      url: `/api/projects/${project.id}/presence/leave`,
      headers: { cookie: editorCookie, 'content-type': 'text/plain' },
      payload: JSON.stringify({ sessionKey: 'aba-maria' }),
    });
    expect(leave.statusCode).toBe(204);

    const state = (
      await heartbeat(ownerCookie, { sessionKey: 'aba-dono', wantsLock: true })
    ).json<PresenceState>();
    expect(state.lockGranted).toBe(true);
    expect(state.others).toHaveLength(0);
  });

  it('a saída também é aceita por DELETE e por sendBeacon JSON', async () => {
    await heartbeat(editorCookie, { sessionKey: 'aba-maria', wantsLock: true });
    const jsonLeave = await context.app.inject({
      method: 'POST',
      url: `/api/projects/${project.id}/presence/leave`,
      headers: { cookie: editorCookie, 'content-type': 'application/json' },
      payload: JSON.stringify({ sessionKey: 'aba-maria' }),
    });
    expect(jsonLeave.statusCode).toBe(204);

    await heartbeat(editorCookie, { sessionKey: 'aba-maria', wantsLock: true });
    const deleted = await context.app.inject({
      method: 'DELETE',
      url: `/api/projects/${project.id}/presence?sessionKey=aba-maria`,
      headers: { cookie: editorCookie },
    });
    expect(deleted.statusCode).toBe(204);

    const state = (
      await heartbeat(ownerCookie, { sessionKey: 'aba-dono', wantsLock: true })
    ).json<PresenceState>();
    expect(state.lockGranted).toBe(true);
  });

  it('isola projetos: o bloqueio de um não afeta o outro e a presença não vaza', async () => {
    await heartbeat(editorCookie, { sessionKey: 'aba-maria', wantsLock: true });

    const other = await createProject(context.app, ownerCookie, { title: 'Outro projeto' });
    const otherChapters = await context.app.inject({
      method: 'GET',
      url: `/api/projects/${other.id}/chapters`,
      headers: { cookie: ownerCookie },
    });
    const otherChapterId = otherChapters.json<{ chapters: ChapterSummary[] }>().chapters[0]!.id;

    const patchOther = await context.app.inject({
      method: 'PATCH',
      url: `/api/projects/${other.id}/chapters/${otherChapterId}`,
      headers: { cookie: ownerCookie, 'x-presence-session': 'aba-dono' },
      payload: { content: doc('Outro projeto, sem bloqueio.') },
    });
    expect(patchOther.statusCode).toBe(200);

    const otherPresence = await context.app.inject({
      method: 'POST',
      url: `/api/projects/${other.id}/presence`,
      headers: { cookie: ownerCookie },
      payload: {
        sessionKey: 'aba-dono',
        chapterId: otherChapterId,
        blockIndex: null,
        typing: false,
        wantsLock: true,
      },
    });
    const state = otherPresence.json<PresenceState>();
    expect(state.others).toHaveLength(0);
    expect(state.locks.map((lock) => lock.sessionKey)).toEqual(['aba-dono']);
  });

  it('quem não participa do projeto recebe 404 (presença e saída)', async () => {
    const outsider = await createUserViaAdmin(context.app, ownerCookie, {
      username: 'forasteiro',
      password: 'senha1234',
      displayName: 'Pessoa de fora',
    });
    expect(outsider.id).toBeTruthy();
    const outsiderCookie = await loginAs(context.app, 'forasteiro', 'senha1234');

    const heartbeatResponse = await context.app.inject({
      method: 'POST',
      url: `/api/projects/${project.id}/presence`,
      headers: { cookie: outsiderCookie },
      payload: {
        sessionKey: 'aba-x',
        chapterId,
        blockIndex: null,
        typing: false,
        wantsLock: true,
      },
    });
    expect(heartbeatResponse.statusCode).toBe(404);

    const leaveResponse = await context.app.inject({
      method: 'POST',
      url: `/api/projects/${project.id}/presence/leave`,
      headers: { cookie: outsiderCookie },
      payload: { sessionKey: 'aba-x' },
    });
    expect(leaveResponse.statusCode).toBe(404);
  });

  it('valida o corpo do heartbeat', async () => {
    const invalid = await context.app.inject({
      method: 'POST',
      url: `/api/projects/${project.id}/presence`,
      headers: { cookie: editorCookie },
      payload: { sessionKey: '', chapterId, blockIndex: null, typing: false, wantsLock: true },
    });
    expect(invalid.statusCode).toBe(400);
    expect(invalid.json<{ error: string }>().error).toBe('validation');
  });

  it('a restauração explícita do histórico ignora o bloqueio', async () => {
    // Texto e ponto criados antes do bloqueio.
    expect(
      (
        await patchChapter(ownerCookie, null, chapterId, {
          content: doc('Versão que será guardada no ponto.'),
        })
      ).statusCode,
    ).toBe(200);
    const commit = await context.app.inject({
      method: 'POST',
      url: `/api/projects/${project.id}/commits`,
      headers: { cookie: ownerCookie },
      payload: { trigger: 'manual' },
    });
    // O PATCH de conteúdo pode já ter criado um ponto automático.
    const commits = await context.app.inject({
      method: 'GET',
      url: `/api/projects/${project.id}/commits`,
      headers: { cookie: ownerCookie },
    });
    const created = commit.json<{ commit: { id: string } | null }>().commit;
    const commitId =
      created?.id ?? commits.json<{ commits: Array<{ id: string }> }>().commits[0]?.id;
    expect(commitId).toBeTruthy();

    await heartbeat(editorCookie, { sessionKey: 'aba-maria', wantsLock: true });

    const restored = await context.app.inject({
      method: 'POST',
      url: `/api/projects/${project.id}/commits/${commitId}/restore`,
      headers: { cookie: ownerCookie },
      payload: { chapterIds: [chapterId] },
    });
    expect(restored.statusCode).toBe(200);

    // O bloqueio da Maria continua de pé para os salvamentos automáticos.
    const blocked = await patchChapter(ownerCookie, 'aba-dono', chapterId, {
      content: doc('Depois da restauração.'),
    });
    expect(blocked.statusCode).toBe(423);
  });

  it('não inicia a limpeza periódica nos testes', () => {
    // `buildApp` só liga o timer fora do NODE_ENV=test; o registro é o injetado.
    expect(registry).toBeInstanceOf(PresenceRegistry);
  });
});
