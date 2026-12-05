// Ferramentas de escrita: revisão de estilo, banco de frases, notas do capítulo e estatísticas.
import './writing.css';
import type { AnyExtension, Extensions } from '@tiptap/core';
import type { DocumentLanguage } from '@editmytex/shared';
import { StyleReview } from './styleReviewExtension';

/** Extensões TipTap adicionais registradas pelo editor. */
export const writingExtensions: AnyExtension[] = [StyleReview];

/**
 * Cria as extensões de escrita já configuradas para o projeto.
 * Use quando o idioma do documento for conhecido na montagem do editor.
 */
export function createWritingExtensions(
  language: DocumentLanguage = 'pt-BR',
  debounceMs = 400,
): Extensions {
  return [StyleReview.configure({ language, debounceMs })];
}

export {
  StyleReview,
  buildStyleReviewState,
  styleReviewPluginKey,
  type StyleReviewOptions,
} from './styleReviewExtension';
export {
  STYLE_REVIEW_STORAGE_KEY,
  useStyleReview,
  useStyleReviewStore,
} from './styleReviewStore';
export { StyleToggle, type StyleToggleProps } from './StyleToggle';
export { PhrasebankPanel, type PhrasebankPanelProps } from './PhrasebankPanel';
export {
  PHRASEBANK,
  filterPhrasebank,
  hasGap,
  phrasebankFor,
  phraseCount,
  normalizeSearch,
  type PhraseCategory,
  type PhraseCategoryId,
} from './phrasebank';
export { GAP_MARKER, INSERT_TEXT_EVENT, insertAcademicText, type InsertTextDetail } from './insertText';
export { ChapterNotesPanel, type ChapterNotesPanelProps } from './ChapterNotesPanel';
export { StatsPanel, type StatsPanelProps } from './StatsPanel';
export { statsApi } from './statsApi';
export {
  buildRecentDays,
  chartBars,
  formatSignedWords,
  goalProgress,
  localDateKey,
  wordsOn,
  type ChartBar,
  type ChartDay,
} from './statsData';
export { useDocumentLanguage } from './useDocumentLanguage';
