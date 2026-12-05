import type { DatabaseSync } from 'node:sqlite';
import type {
  BibAttachment,
  BibEntryInput,
  ChapterContent,
  ChapterKind,
  DocumentSettings,
  ProjectSnapshot,
  SnapshotChapter,
} from '@editmytex/shared';

import { listAcronyms } from '../db/acronyms.js';
import { listBibEntries } from '../db/bib.js';
import { listChapters } from '../db/chapters.js';
import { findProject } from '../db/projects.js';
import { canonicalJson, hashContent, readBlob, storeBlob } from './blobs.js';

/** Metadados de um capítulo dentro da árvore do projeto. */
export interface TreeChapter {
  id: string;
  title: string;
  kind: ChapterKind;
  position: number;
  included: boolean;
  /** Hash do blob com o conteúdo do capítulo */
  contentHash: string;
}

/**
 * Árvore do projeto: o que muda de um ponto para outro sem repetir conteúdo.
 * Ela também é gravada como blob e identificada pelo próprio hash.
 */
export interface HistoryTree {
  title: string;
  settingsHash: string;
  bibHash: string;
  acronymsHash: string;
  chapters: TreeChapter[];
}

/** Sigla no formato do histórico (independente do banco). */
export interface SnapshotAcronym {
  key: string;
  long: string;
}

/**
 * Entrada da bibliografia no histórico: além dos campos da referência, guarda o
 * identificador (o PDF anexado é gravado como `<id>.pdf`) e os metadados do
 * anexo, para que a restauração e o fork recuperem o arquivo.
 */
export interface StoredBibEntry extends BibEntryInput {
  id: string;
  attachment: BibAttachment | null;
}

export interface StateChapter {
  id: string;
  title: string;
  kind: ChapterKind;
  position: number;
  included: boolean;
  content: ChapterContent;
}

/** Estado atual do projeto, já no formato dos blobs do histórico. */
export interface CurrentState {
  title: string;
  settings: DocumentSettings;
  chapters: StateChapter[];
  bib: StoredBibEntry[];
  acronyms: SnapshotAcronym[];
}

function compareText(a: string, b: string): number {
  if (a === b) return 0;
  return a < b ? -1 : 1;
}

/**
 * Estado atual do projeto, com capítulos ordenados de forma determinística:
 * posição, título e, por fim, identificador.
 */
export function readCurrentState(db: DatabaseSync, projectId: string): CurrentState | null {
  const project = findProject(db, projectId);
  if (!project) return null;

  const chapters = listChapters(db, projectId)
    .map<StateChapter>((chapter) => ({
      id: chapter.id,
      title: chapter.title,
      kind: chapter.kind,
      position: chapter.position,
      included: chapter.included,
      content: chapter.content,
    }))
    .sort(
      (a, b) =>
        a.position - b.position ||
        compareText(a.title, b.title) ||
        compareText(a.id, b.id),
    );

  const bib = listBibEntries(db, projectId)
    .map<StoredBibEntry>((entry) => ({
      id: entry.id,
      key: entry.key,
      type: entry.type,
      fields: entry.fields,
      attachment: entry.attachment,
    }))
    .sort((a, b) => compareText(a.key, b.key));

  const acronyms = listAcronyms(db, projectId)
    .map<SnapshotAcronym>((acronym) => ({ key: acronym.key, long: acronym.long }))
    .sort((a, b) => compareText(a.key, b.key));

  return { title: project.title, settings: project.settings, chapters, bib, acronyms };
}

export interface BuiltTree {
  tree: HistoryTree;
  /** Hash da árvore, calculado sem gravar nada. */
  hash: string;
  /** Objetos que a árvore referencia, com os hashes já calculados. */
  blobs: Array<{ hash: string; value: unknown }>;
}

function hashOnly(value: unknown): string {
  return hashContent(canonicalJson(value));
}

/**
 * Monta a árvore do projeto e os hashes de todos os objetos, sem gravar nada.
 * Assim um salvamento sem mudanças não escreve no banco.
 */
export function buildTree(state: CurrentState): BuiltTree {
  const blobs: Array<{ hash: string; value: unknown }> = [];

  const settingsHash = hashOnly(state.settings);
  blobs.push({ hash: settingsHash, value: state.settings });

  const bibHash = hashOnly(state.bib);
  blobs.push({ hash: bibHash, value: state.bib });

  const acronymsHash = hashOnly(state.acronyms);
  blobs.push({ hash: acronymsHash, value: state.acronyms });

  const chapters: TreeChapter[] = state.chapters.map((chapter) => {
    const contentHash = hashOnly(chapter.content);
    blobs.push({ hash: contentHash, value: chapter.content });
    return {
      id: chapter.id,
      title: chapter.title,
      kind: chapter.kind,
      position: chapter.position,
      included: chapter.included,
      contentHash,
    };
  });

  const tree: HistoryTree = {
    title: state.title,
    settingsHash,
    bibHash,
    acronymsHash,
    chapters,
  };

  return { tree, hash: hashOnly(tree), blobs };
}

/** Grava os blobs da árvore e a própria árvore; devolve o hash da árvore. */
export function storeTree(db: DatabaseSync, built: BuiltTree, createdAt: string): string {
  for (const blob of built.blobs) storeBlob(db, blob.value, createdAt);
  return storeBlob(db, built.tree, createdAt);
}

export function readTree(db: DatabaseSync, hash: string): HistoryTree | null {
  return readBlob<HistoryTree>(db, hash);
}

export function readChapterContent(db: DatabaseSync, hash: string): ChapterContent | null {
  return readBlob<ChapterContent>(db, hash);
}

export function readSettings(db: DatabaseSync, hash: string): DocumentSettings | null {
  return readBlob<DocumentSettings>(db, hash);
}

export function readBib(db: DatabaseSync, hash: string): StoredBibEntry[] | null {
  const entries = readBlob<StoredBibEntry[]>(db, hash);
  if (!entries) return null;
  // Pontos antigos não guardavam o identificador nem o anexo; normalizamos o
  // formato para que o restante do histórico não precise tratar os dois casos.
  return entries.map((entry) => ({
    ...entry,
    id: typeof entry.id === 'string' ? entry.id : '',
    attachment: entry.attachment ?? null,
  }));
}

export function readAcronyms(db: DatabaseSync, hash: string): SnapshotAcronym[] | null {
  return readBlob<SnapshotAcronym[]>(db, hash);
}

/** Capítulos do ponto, sem conteúdo (formato do `ProjectSnapshot`). */
export function treeChapters(tree: HistoryTree): SnapshotChapter[] {
  return tree.chapters.map((chapter) => ({
    id: chapter.id,
    title: chapter.title,
    kind: chapter.kind,
    position: chapter.position,
    included: chapter.included,
  }));
}

/** Monta o `ProjectSnapshot` de um ponto a partir da árvore e dos blobs. */
export function buildSnapshot(
  db: DatabaseSync,
  commit: ProjectSnapshot['commit'],
  tree: HistoryTree,
): ProjectSnapshot | null {
  const settings = readSettings(db, tree.settingsHash);
  const bib = readBib(db, tree.bibHash);
  const acronyms = readAcronyms(db, tree.acronymsHash);
  if (!settings || !bib || !acronyms) return null;

  return {
    commit,
    title: tree.title,
    settings,
    chapters: treeChapters(tree),
    bib,
    acronyms,
  };
}
