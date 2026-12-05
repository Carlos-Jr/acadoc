import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { ChapterContent, ChapterSummary, Project } from '@editmytex/shared';

import { projectImagesDir } from '../src/config.js';
import { insertBibEntry, setBibAttachment } from '../src/db/bib.js';
import { deleteImage, insertImage } from '../src/db/images.js';
import { totalBlobBytes } from '../src/history/blobs.js';
import { createCommit } from '../src/history/commits.js';
import { pruneHistory, selectRetainedCommits } from '../src/history/retention.js';
import { readBib, readTree } from '../src/history/tree.js';
import { projectAttachmentsDir } from '../src/storage/attachments.js';
import {
  createProject,
  createTestContext,
  login,
  PNG_1X1,
  type TestContext,
} from './helpers.js';

const NOW = new Date('2026-06-01T12:00:00.000Z');
const nowAt = (iso: string) => () => new Date(iso);

function figureDoc(imageId: string): ChapterContent {
  return {
    type: 'doc',
    content: [
      { type: 'heading', attrs: { level: 1 }, content: [{ type: 'text', text: 'Capítulo' }] },
      {
        type: 'figure',
        attrs: {
          imageId,
          caption: 'Figura',
          label: 'fig-figura',
          width: 80,
          source: '',
        },
      },
    ],
  };
}

describe('retenção do histórico', () => {
  let context: TestContext;
  let project: Project;
  let chapters: ChapterSummary[];
  let userId: string;

  beforeEach(async () => {
    context = await createTestContext();
    const { cookie } = await login(context.app);
    project = await createProject(context.app, cookie);
    const response = await context.app.inject({
      method: 'GET',
      url: `/api/projects/${project.id}/chapters`,
      headers: { cookie },
    });
    chapters = response.json<{ chapters: ChapterSummary[] }>().chapters;
    userId = (
      context.db.prepare("SELECT id FROM users WHERE username = 'admin'").get() as {
        id: string;
      }
    ).id;
  });

  afterEach(async () => {
    await context.close();
  });

  function commitAt(iso: string, label?: string): string {
    const commit = createCommit(
      context.db,
      {
        projectId: project.id,
        userId,
        trigger: 'manual',
        ...(label ? { label } : {}),
        force: true,
      },
      { now: nowAt(iso), config: context.config },
    );
    expect(commit).not.toBeNull();
    return (commit as { id: string }).id;
  }

  function setChapterContent(chapterId: string, content: ChapterContent): void {
    context.db
      .prepare('UPDATE chapters SET content = ? WHERE id = ?')
      .run(JSON.stringify(content), chapterId);
  }

  function remainingIds(): string[] {
    const rows = context.db
      .prepare('SELECT id FROM commits WHERE project_id = ?')
      .all(project.id) as unknown as { id: string }[];
    return rows.map((row) => row.id);
  }

  it('mantém tudo por 7 dias, 1 por hora até 30 dias, 1 por dia depois disso', () => {
    const labeled = commitAt('2026-04-02T10:00:00.000Z', 'Versão enviada ao orientador');
    const day41 = commitAt('2026-04-21T07:00:00.000Z');
    const day40a = commitAt('2026-04-22T08:00:00.000Z');
    const day40b = commitAt('2026-04-22T09:00:00.000Z');
    const day40c = commitAt('2026-04-22T10:00:00.000Z');
    const hourA = commitAt('2026-05-24T09:30:00.000Z');
    const hourB = commitAt('2026-05-24T10:15:00.000Z');
    const hourC = commitAt('2026-05-24T10:45:00.000Z');
    const recentC = commitAt('2026-05-31T12:00:00.000Z');
    const recentB = commitAt('2026-06-01T10:00:00.000Z');
    const recentA = commitAt('2026-06-01T11:00:00.000Z');

    pruneHistory(context.db, { now: () => NOW });

    const kept = new Set(remainingIds());
    expect(kept.size).toBe(8);

    // Últimos 7 dias: tudo.
    for (const id of [recentA, recentB, recentC]) expect(kept.has(id)).toBe(true);
    // 7 a 30 dias: o último de cada hora (dois horários distintos).
    expect(kept.has(hourC)).toBe(true);
    expect(kept.has(hourA)).toBe(true);
    expect(kept.has(hourB)).toBe(false);
    // Mais de 30 dias: o último de cada dia.
    expect(kept.has(day40c)).toBe(true);
    expect(kept.has(day40a)).toBe(false);
    expect(kept.has(day40b)).toBe(false);
    expect(kept.has(day41)).toBe(true);
    // Nomeados sempre ficam.
    expect(kept.has(labeled)).toBe(true);
    // O mais recente nunca é podado.
    expect(kept.has(recentA)).toBe(true);

    // A linha do tempo continua legível depois da poda.
    const commits = context.db
      .prepare('SELECT COUNT(*) AS total FROM commits WHERE project_id = ?')
      .get(project.id) as { total: number };
    expect(Number(commits.total)).toBe(8);
  });

  it('escolhe os pontos retidos pela regra pura', () => {
    const retained = selectRetainedCommits(
      [
        { id: 'a', label: null, createdAt: '2026-06-01T11:00:00.000Z' },
        { id: 'b', label: null, createdAt: '2026-05-24T10:45:00.000Z' },
        { id: 'c', label: null, createdAt: '2026-05-24T10:15:00.000Z' },
        { id: 'd', label: 'Nomeado', createdAt: '2026-01-01T10:00:00.000Z' },
        { id: 'e', label: null, createdAt: '2026-04-22T10:00:00.000Z' },
        { id: 'f', label: null, createdAt: '2026-04-22T08:00:00.000Z' },
      ],
      NOW,
    );
    expect(retained.sort()).toEqual(['a', 'b', 'd', 'e']);
  });

  it('remove blobs sem referência e não duplica conteúdo em pontos idênticos', () => {
    commitAt('2026-06-01T10:00:00.000Z');
    const bytesBefore = totalBlobBytes(context.db);

    for (let index = 0; index < 10; index += 1) {
      commitAt(`2026-06-01T10:0${index % 10}:30.000Z`);
    }
    expect(totalBlobBytes(context.db)).toBe(bytesBefore);

    // Blob órfão gravado fora do histórico é descartado na poda.
    context.db
      .prepare('INSERT INTO blobs (hash, data, size, created_at) VALUES (?, ?, ?, ?)')
      .run('orfao', '{"x":1}', 7, NOW.toISOString());
    pruneHistory(context.db, { now: () => NOW });
    const orphan = context.db
      .prepare('SELECT hash FROM blobs WHERE hash = ?')
      .get('orfao');
    expect(orphan).toBeUndefined();
  });

  it('remove arquivos de imagens excluídas que nenhum ponto retido referencia', () => {
    const imagesDir = projectImagesDir(context.config, project.id);
    mkdirSync(imagesDir, { recursive: true });

    const oldImageId = 'imagem-antiga';
    const recentImageId = 'imagem-recente';
    for (const [id, filename] of [
      [oldImageId, 'antiga.png'],
      [recentImageId, 'recente.png'],
    ] as const) {
      writeFileSync(path.join(imagesDir, `${id}.png`), PNG_1X1);
      insertImage(context.db, {
        id,
        projectId: project.id,
        filename,
        storedName: `${id}.png`,
        mimeType: 'image/png',
        defaultLabel: `fig-${id}`,
        defaultCaption: filename,
        size: PNG_1X1.length,
      });
    }

    // Dois pontos no mesmo dia: o mais antigo (com a imagem antiga) é podado.
    setChapterContent(chapters[0]!.id, figureDoc(oldImageId));
    const oldPoint = commitAt('2026-01-01T09:00:00.000Z');
    setChapterContent(chapters[0]!.id, figureDoc(recentImageId));
    const recentPoint = commitAt('2026-01-01T10:00:00.000Z');

    deleteImage(context.db, project.id, oldImageId);
    deleteImage(context.db, project.id, recentImageId);

    pruneHistory(context.db, { now: () => NOW, config: context.config });

    const kept = new Set(remainingIds());
    expect(kept.has(recentPoint)).toBe(true);
    expect(kept.has(oldPoint)).toBe(false);

    const rows = context.db
      .prepare('SELECT id FROM images WHERE project_id = ?')
      .all(project.id) as unknown as { id: string }[];
    expect(rows.map((row) => row.id)).toEqual([recentImageId]);
    expect(existsSync(path.join(imagesDir, `${oldImageId}.png`))).toBe(false);
    expect(existsSync(path.join(imagesDir, `${recentImageId}.png`))).toBe(true);
  });

  it('mantém o PDF anexado enquanto um ponto retido o referencia', () => {
    const attachmentsDir = projectAttachmentsDir(context.config, project.id);
    mkdirSync(attachmentsDir, { recursive: true });

    const oldBibId = 'ref-antiga';
    const recentBibId = 'ref-recente';
    const attachment = (filename: string) => ({
      filename,
      size: 8,
      uploadedAt: NOW.toISOString(),
    });

    for (const [id, filename] of [
      [oldBibId, 'antiga.pdf'],
      [recentBibId, 'recente.pdf'],
    ] as const) {
      writeFileSync(path.join(attachmentsDir, `${id}.pdf`), Buffer.from('%PDF-1.4'));
      insertBibEntry(context.db, {
        id,
        projectId: project.id,
        key: id,
        type: 'article',
        fields: { title: filename },
        attachment: attachment(filename),
      });
    }

    // Dois pontos no mesmo dia: o mais antigo (com o anexo antigo) é podado.
    const oldPoint = commitAt('2026-01-01T09:00:00.000Z');
    context.db.prepare('DELETE FROM bib_entries WHERE id = ?').run(oldBibId);
    const recentPoint = commitAt('2026-01-01T10:00:00.000Z');

    pruneHistory(context.db, { now: () => NOW, config: context.config });

    const kept = new Set(remainingIds());
    expect(kept.has(recentPoint)).toBe(true);
    expect(kept.has(oldPoint)).toBe(false);

    expect(existsSync(path.join(attachmentsDir, `${oldBibId}.pdf`))).toBe(false);
    expect(existsSync(path.join(attachmentsDir, `${recentBibId}.pdf`))).toBe(true);

    // Sem nenhum ponto referenciando o arquivo, ele também sai na poda seguinte.
    context.db.prepare('DELETE FROM bib_entries WHERE id = ?').run(recentBibId);
    context.db.prepare('DELETE FROM commits WHERE project_id = ?').run(project.id);
    pruneHistory(context.db, { now: () => NOW, config: context.config });
    expect(existsSync(path.join(attachmentsDir, `${recentBibId}.pdf`))).toBe(false);
  });

  it('guarda os metadados do anexo no ponto e os descarta quando o arquivo sumiu', () => {
    const attachmentsDir = projectAttachmentsDir(context.config, project.id);
    mkdirSync(attachmentsDir, { recursive: true });

    const bibId = 'ref-com-anexo';
    insertBibEntry(context.db, {
      id: bibId,
      projectId: project.id,
      key: 'anexo',
      type: 'article',
      fields: { title: 'Com anexo' },
      attachment: { filename: 'estudo.pdf', size: 8, uploadedAt: NOW.toISOString() },
    });
    setBibAttachment(context.db, project.id, bibId, {
      filename: 'estudo.pdf',
      size: 8,
      uploadedAt: NOW.toISOString(),
    });

    const commitId = commitAt('2026-06-01T10:00:00.000Z');
    const treeRow = context.db
      .prepare('SELECT tree_hash FROM commits WHERE id = ?')
      .get(commitId) as { tree_hash: string };
    const tree = readTree(context.db, treeRow.tree_hash);
    expect(tree).not.toBeNull();

    const stored = readBib(context.db, tree!.bibHash);
    expect(stored?.[0]).toMatchObject({
      id: bibId,
      key: 'anexo',
      attachment: { filename: 'estudo.pdf', size: 8 },
    });
  });
});
