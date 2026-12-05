/** Ferramentas de capítulos do chat do Assistente. */
import type { DatabaseSync } from 'node:sqlite';
import type { Chapter, ChapterKind } from '@editmytex/shared';

import { findChapter, listChapters } from '../../db/chapters.js';
import { countDocumentWords } from '../../utils/words.js';
import { chapterPlainText, type PlainChapterText } from '../plain-text.js';

export interface ChapterOverview {
  id: string;
  titulo: string;
  tipo: ChapterKind;
  /** Incluído no PDF final. */
  incluido: boolean;
  palavras: number;
}

export function listChapterOverviews(db: DatabaseSync, projectId: string): ChapterOverview[] {
  return listChapters(db, projectId).map((chapter) => ({
    id: chapter.id,
    titulo: chapter.title,
    tipo: chapter.kind,
    incluido: chapter.included,
    palavras: countDocumentWords(chapter.content),
  }));
}

export interface ChapterReading extends PlainChapterText {
  chapter: Chapter;
}

/** Lê o capítulo do projeto; capítulo de outro projeto é `null` (não encontrado). */
export function readChapter(
  db: DatabaseSync,
  projectId: string,
  chapterId: string,
): ChapterReading | null {
  const chapter = findChapter(db, projectId, chapterId);
  if (!chapter) return null;
  return { chapter, ...chapterPlainText(chapter.content) };
}
