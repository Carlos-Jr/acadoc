import { create } from 'zustand';
import type {
  Acronym,
  BibEntry,
  ChapterContent,
  CitationStyle,
  CodeTheme,
  DocumentLanguage,
  ImageAsset,
} from '@editmytex/shared';
import { DEFAULT_CODE_THEME } from '../lib/codeThemes';
import {
  EMPTY_PROJECT_INDEX,
  type ChapterCounts,
  type Numbering,
  type ProjectIndex,
} from './numbering';

/**
 * Dados do projeto acessíveis de dentro das NodeViews do editor.
 *
 * As NodeViews são renderizadas em raízes React próprias, então um contexto
 * comum não as alcança; a store externa mantém imagens, bibliografia e a
 * numeração global disponíveis para chips, figuras e diálogos.
 */
interface ProjectDataState {
  projectId: string | null;
  chapterId: string | null;
  images: ImageAsset[];
  bibliography: BibEntry[];
  acronyms: Acronym[];
  citationStyle: CitationStyle;
  language: DocumentLanguage;
  /** Tema dos blocos de código (mesmo valor de `settings.codeTheme`). */
  codeTheme: CodeTheme;
  /** Índice global já calculado ao menos uma vez (libera a numeração ao vivo). */
  indexReady: boolean;
  /** Conteúdo vivo do capítulo aberto, usado na numeração e nas citações. */
  liveChapter: { chapterId: string; content: ChapterContent } | null;
  numbering: Numbering;
  chapterOffsets: Map<string, ChapterCounts>;
  citationNumbers: Map<string, number>;
  setProject: (projectId: string | null) => void;
  setChapter: (chapterId: string | null) => void;
  setImages: (images: ImageAsset[]) => void;
  setBibliography: (entries: BibEntry[]) => void;
  setAcronyms: (acronyms: Acronym[]) => void;
  setCitationStyle: (style: CitationStyle) => void;
  setLanguage: (language: DocumentLanguage) => void;
  setCodeTheme: (theme: CodeTheme) => void;
  setLiveChapter: (chapterId: string, content: ChapterContent) => void;
  setProjectIndex: (index: ProjectIndex) => void;
  clear: () => void;
}

export const useProjectData = create<ProjectDataState>((set) => ({
  projectId: null,
  chapterId: null,
  images: [],
  bibliography: [],
  acronyms: [],
  citationStyle: 'abnt',
  language: 'pt-BR',
  codeTheme: DEFAULT_CODE_THEME,
  indexReady: false,
  liveChapter: null,
  numbering: EMPTY_PROJECT_INDEX.numbering,
  chapterOffsets: EMPTY_PROJECT_INDEX.offsets,
  citationNumbers: EMPTY_PROJECT_INDEX.citationNumbers,
  setProject: (projectId) => set({ projectId }),
  setChapter: (chapterId) => set({ chapterId }),
  setImages: (images) => set({ images }),
  setBibliography: (bibliography) => set({ bibliography }),
  setAcronyms: (acronyms) => set({ acronyms }),
  setCitationStyle: (citationStyle) => set({ citationStyle }),
  setLanguage: (language) => set({ language }),
  setCodeTheme: (codeTheme) => set({ codeTheme }),
  setLiveChapter: (chapterId, content) => set({ liveChapter: { chapterId, content } }),
  setProjectIndex: (index) =>
    set({
      numbering: index.numbering,
      chapterOffsets: index.offsets,
      citationNumbers: index.citationNumbers,
      indexReady: true,
    }),
  clear: () =>
    set({
      projectId: null,
      chapterId: null,
      images: [],
      bibliography: [],
      acronyms: [],
      citationStyle: 'abnt',
      language: 'pt-BR',
      codeTheme: DEFAULT_CODE_THEME,
      indexReady: false,
      liveChapter: null,
      numbering: EMPTY_PROJECT_INDEX.numbering,
      chapterOffsets: EMPTY_PROJECT_INDEX.offsets,
      citationNumbers: EMPTY_PROJECT_INDEX.citationNumbers,
    }),
}));
