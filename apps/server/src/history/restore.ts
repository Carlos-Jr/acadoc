import { randomUUID } from 'node:crypto';
import { copyFile, mkdir, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import type {
  ChapterContent,
  DocumentSettings,
  Project,
  ProjectCommit,
} from '@editmytex/shared';

import { projectDataDir, projectImagesDir, type Config } from '../config.js';
import {
  chapterIds,
  deleteChapter,
  findChapter,
  insertChapter,
  listChapters,
  updateChapter,
} from '../db/chapters.js';
import { withTransaction } from '../db/index.js';
import { insertAcronym } from '../db/acronyms.js';
import { insertBibEntry } from '../db/bib.js';
import { findImageRecord, insertImage } from '../db/images.js';
import {
  insertProject,
  touchProject,
  updateProjectSettings,
  updateProjectTitle,
} from '../db/projects.js';
import { imageFilePath } from '../storage/image-files.js';
import { attachmentFilePath } from '../storage/attachments.js';
import { remapImageIds } from '../utils/words.js';
import { createCommit, findCommit, findCommitTree } from './commits.js';
import type { HistoryOptions } from './options.js';
import {
  readAcronyms,
  readBib,
  readChapterContent,
  readSettings,
  type HistoryTree,
  type StateChapter,
  type StoredBibEntry,
} from './tree.js';
import { collectImageIds } from './words.js';

/**
 * Compacta as posições sem abrir transação: a restauração já roda dentro de
 * uma, e o SQLite não aceita transações aninhadas.
 */
function normalizePositions(db: DatabaseSync, projectId: string): void {
  const statement = db.prepare(
    'UPDATE chapters SET position = ? WHERE project_id = ? AND id = ?',
  );
  chapterIds(db, projectId).forEach((chapterId, index) => {
    statement.run(index, projectId, chapterId);
  });
}

function setChapterPosition(
  db: DatabaseSync,
  projectId: string,
  chapterId: string,
  position: number,
): void {
  db.prepare('UPDATE chapters SET position = ? WHERE project_id = ? AND id = ?').run(
    position,
    projectId,
    chapterId,
  );
}

function snapshotChapters(
  db: DatabaseSync,
  tree: HistoryTree,
): Array<StateChapter & { content: ChapterContent }> {
  const chapters: Array<StateChapter & { content: ChapterContent }> = [];
  for (const chapter of tree.chapters) {
    const content = readChapterContent(db, chapter.contentHash);
    if (!content) continue;
    chapters.push({
      id: chapter.id,
      title: chapter.title,
      kind: chapter.kind,
      position: chapter.position,
      included: chapter.included,
      content,
    });
  }
  return chapters;
}

export interface RestoreCommitInput {
  projectId: string;
  userId: string;
  commitId: string;
  /** Sem capítulos = restaura o projeto inteiro. */
  chapterIds?: string[];
}

/**
 * Restaura um ponto do histórico.
 *
 * Antes de aplicar, cria um ponto `restore` com o estado atual (é o "desfazer"
 * da restauração). Capítulos que não existem mais são recriados com o mesmo
 * identificador; bibliografia e siglas só são restauradas no projeto inteiro.
 * O chamador deve abrir a transação.
 */
export function restoreCommit(
  db: DatabaseSync,
  input: RestoreCommitInput,
  options: HistoryOptions = {},
): ProjectCommit | null {
  const target = findCommit(db, input.projectId, input.commitId);
  if (!target) return null;

  const tree = findCommitTree(db, input.projectId, input.commitId);
  if (!tree) return null;

  const chapters = snapshotChapters(db, tree);
  const chaptersById = new Map(chapters.map((chapter) => [chapter.id, chapter]));

  // Ponto de segurança com o estado atual, criado antes de qualquer alteração.
  const safety = createCommit(
    db,
    {
      projectId: input.projectId,
      userId: input.userId,
      trigger: 'restore',
      label: null,
      force: true,
    },
    options,
  );

  const wholeProject = !input.chapterIds || input.chapterIds.length === 0;

  if (wholeProject) {
    const settings = readSettings(db, tree.settingsHash);
    const bib = readBib(db, tree.bibHash);
    const acronyms = readAcronyms(db, tree.acronymsHash);
    if (!settings || !bib || !acronyms) return safety;

    const existing = listChapters(db, input.projectId);
    const existingIds = new Set(existing.map((chapter) => chapter.id));

    for (const chapter of chapters) {
      if (existingIds.has(chapter.id)) {
        updateChapter(db, input.projectId, chapter.id, {
          title: chapter.title,
          kind: chapter.kind,
          included: chapter.included,
          content: chapter.content,
        });
        setChapterPosition(db, input.projectId, chapter.id, chapter.position);
      } else {
        insertChapter(db, {
          id: chapter.id,
          projectId: input.projectId,
          title: chapter.title,
          kind: chapter.kind,
          position: chapter.position,
          included: chapter.included,
          content: chapter.content,
        });
      }
    }

    const targetIds = new Set(chapters.map((chapter) => chapter.id));
    for (const chapter of existing) {
      if (targetIds.has(chapter.id)) continue;
      deleteChapter(db, input.projectId, chapter.id);
    }

    normalizePositions(db, input.projectId);
    updateProjectTitle(db, input.projectId, tree.title);
    updateProjectSettings(db, input.projectId, settings);
    replaceBib(db, options, input.projectId, bib);
    replaceAcronyms(db, input.projectId, acronyms);
  } else {
    const ids = [...new Set(input.chapterIds ?? [])];
    for (const chapterId of ids) {
      const chapter = chaptersById.get(chapterId);
      if (!chapter) continue;
      const current = findChapter(db, input.projectId, chapterId);
      if (current) {
        updateChapter(db, input.projectId, chapterId, {
          title: chapter.title,
          kind: chapter.kind,
          included: chapter.included,
          content: chapter.content,
        });
        setChapterPosition(db, input.projectId, chapterId, chapter.position);
      } else {
        insertChapter(db, {
          id: chapterId,
          projectId: input.projectId,
          title: chapter.title,
          kind: chapter.kind,
          position: chapter.position,
          included: chapter.included,
          content: chapter.content,
        });
      }
    }
    normalizePositions(db, input.projectId);
  }

  touchProject(db, input.projectId);
  return safety ?? findCommit(db, input.projectId, input.commitId);
}

/**
 * Substitui a bibliografia do projeto pela do ponto.
 *
 * O PDF anexado é guardado como `<id>.pdf`; manter o mesmo identificador é o
 * que permite restaurar o anexo junto com a referência. Quando o arquivo já não
 * existe (anexo de um ponto não retido), os metadados são descartados.
 */
function replaceBib(
  db: DatabaseSync,
  options: HistoryOptions,
  projectId: string,
  entries: StoredBibEntry[],
): void {
  db.prepare('DELETE FROM bib_entries WHERE project_id = ?').run(projectId);
  for (const entry of entries) {
    const config = options.config;
    const attachmentAvailable =
      entry.attachment !== null &&
      entry.id !== '' &&
      (!config || existsSync(attachmentDirectPath(config, projectId, entry.id)));

    insertBibEntry(db, {
      ...(entry.id ? { id: entry.id } : {}),
      projectId,
      key: entry.key,
      type: entry.type,
      fields: entry.fields,
      attachment: attachmentAvailable ? entry.attachment : null,
    });
  }
}

/** Caminho do anexo sem criar diretórios (leitura). */
function attachmentDirectPath(config: Config, projectId: string, bibId: string): string {
  return path.join(projectDataDir(config, projectId), 'attachments', `${bibId}.pdf`);
}

function replaceAcronyms(
  db: DatabaseSync,
  projectId: string,
  acronyms: Array<{ key: string; long: string }>,
): void {
  db.prepare('DELETE FROM acronyms WHERE project_id = ?').run(projectId);
  for (const acronym of acronyms) {
    insertAcronym(db, { projectId, key: acronym.key, long: acronym.long });
  }
}

export interface ForkCommitInput {
  projectId: string;
  userId: string;
  commitId: string;
  title: string;
}

interface CopiedImage {
  id: string;
  storedName: string;
}

/**
 * Cria um projeto novo a partir de um ponto do histórico.
 *
 * Os capítulos, as configurações, a bibliografia e as siglas do ponto vão para
 * o projeto novo. As imagens referenciadas pelo conteúdo são copiadas para o
 * diretório do novo projeto (mesmo que tenham sido excluídas depois do ponto),
 * com identificadores novos no conteúdo dos capítulos.
 */
export async function forkCommit(
  db: DatabaseSync,
  config: Config,
  input: ForkCommitInput,
  options: HistoryOptions = {},
): Promise<Project | null> {
  const target = findCommit(db, input.projectId, input.commitId);
  if (!target) return null;

  const tree = findCommitTree(db, input.projectId, input.commitId);
  if (!tree) return null;

  const settings = readSettings(db, tree.settingsHash);
  const bib = readBib(db, tree.bibHash);
  const acronyms = readAcronyms(db, tree.acronymsHash);
  if (!settings || !bib || !acronyms) return null;

  const chapters = snapshotChapters(db, tree);
  const newId = randomUUID();
  const imagesDir = projectImagesDir(config, newId);

  const imageCopies = new Map<string, CopiedImage>();
  const referenced = new Set<string>();
  for (const chapter of chapters) collectImageIds(chapter.content, referenced);

  // Referências com PDF anexado: o arquivo é copiado para o projeto novo e os
  // metadados apontam para a cópia (o identificador antigo continua no histórico
  // do projeto de origem).
  const bibCopies = new Map<string, { id: string; attachment: StoredBibEntry['attachment'] }>();
  for (const entry of bib) {
    if (!entry.attachment || entry.id === '') {
      bibCopies.set(entry.key, { id: randomUUID(), attachment: null });
      continue;
    }
    const copyId = randomUUID();
    const source = attachmentDirectPath(config, input.projectId, entry.id);
    try {
      await copyFile(source, attachmentFilePath(config, newId, copyId));
    } catch {
      // Arquivo ausente: a referência é criada sem o anexo.
      bibCopies.set(entry.key, { id: copyId, attachment: null });
      continue;
    }
    bibCopies.set(entry.key, { id: copyId, attachment: entry.attachment });
  }

  try {
    if (referenced.size > 0) {
      await mkdir(imagesDir, { recursive: true });
      for (const imageId of referenced) {
        const image = findImageRecord(db, input.projectId, imageId);
        if (!image) continue;
        const copyId = randomUUID();
        const storedName = `${copyId}${path.extname(image.storedName)}`;
        try {
          await copyFile(
            imageFilePath(config, input.projectId, image.storedName),
            path.join(imagesDir, storedName),
          );
        } catch {
          // Arquivo ausente: o conteúdo mantém a referência, mas nada é copiado.
          continue;
        }
        imageCopies.set(imageId, { id: copyId, storedName });
      }
    }

    const newSettings = JSON.parse(JSON.stringify(settings)) as DocumentSettings;
    if (newSettings.info.title === tree.title) newSettings.info.title = input.title;

    const mapping = new Map<string, string>();
    for (const [oldId, copy] of imageCopies) mapping.set(oldId, copy.id);

    const project = withTransaction(db, () => {
      const created = insertProject(db, {
        id: newId,
        userId: input.userId,
        title: input.title,
        template: settings.template,
        settings: newSettings,
      });

      for (const chapter of chapters) {
        insertChapter(db, {
          projectId: newId,
          title: chapter.title,
          kind: chapter.kind,
          position: chapter.position,
          included: chapter.included,
          content: remapImageIds(chapter.content, mapping),
        });
      }

      for (const image of imageCopies) {
        const record = findImageRecord(db, input.projectId, image[0]);
        if (!record) continue;
        insertImage(db, {
          id: image[1].id,
          projectId: newId,
          filename: record.filename,
          storedName: image[1].storedName,
          mimeType: record.mimeType,
          defaultLabel: record.defaultLabel,
          defaultCaption: record.defaultCaption,
          size: record.size,
        });
      }

      for (const entry of bib) {
        const copy = bibCopies.get(entry.key);
        insertBibEntry(db, {
          ...(copy ? { id: copy.id } : {}),
          projectId: newId,
          key: entry.key,
          type: entry.type,
          fields: entry.fields,
          attachment: copy?.attachment ?? null,
        });
      }

      for (const acronym of acronyms) {
        insertAcronym(db, { projectId: newId, key: acronym.key, long: acronym.long });
      }

      return created;
    });

    return project;
  } catch (error) {
    await rm(projectDataDir(config, newId), { recursive: true, force: true }).catch(
      () => undefined,
    );
    throw error;
  }
}
