import { create } from 'zustand';
import type { BibEntry, ChapterContent, CitationStyle, ImageAsset } from '@acadoc/shared';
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
  citationStyle: CitationStyle;
  /** Conteúdo vivo do capítulo aberto, usado na numeração e nas citações. */
  liveChapter: { chapterId: string; content: ChapterContent } | null;
  numbering: Numbering;
  chapterOffsets: Map<string, ChapterCounts>;
  citationNumbers: Map<string, number>;
  setProject: (projectId: string | null) => void;
  setChapter: (chapterId: string | null) => void;
  setImages: (images: ImageAsset[]) => void;
  setBibliography: (entries: BibEntry[]) => void;
  setCitationStyle: (style: CitationStyle) => void;
  setLiveChapter: (chapterId: string, content: ChapterContent) => void;
  setProjectIndex: (index: ProjectIndex) => void;
  clear: () => void;
}

export const useProjectData = create<ProjectDataState>((set) => ({
  projectId: null,
  chapterId: null,
  images: [],
  bibliography: [],
  citationStyle: 'abnt',
  liveChapter: null,
  numbering: EMPTY_PROJECT_INDEX.numbering,
  chapterOffsets: EMPTY_PROJECT_INDEX.offsets,
  citationNumbers: EMPTY_PROJECT_INDEX.citationNumbers,
  setProject: (projectId) => set({ projectId }),
  setChapter: (chapterId) => set({ chapterId }),
  setImages: (images) => set({ images }),
  setBibliography: (bibliography) => set({ bibliography }),
  setCitationStyle: (citationStyle) => set({ citationStyle }),
  setLiveChapter: (chapterId, content) => set({ liveChapter: { chapterId, content } }),
  setProjectIndex: (index) =>
    set({
      numbering: index.numbering,
      chapterOffsets: index.offsets,
      citationNumbers: index.citationNumbers,
    }),
  clear: () =>
    set({
      projectId: null,
      chapterId: null,
      images: [],
      bibliography: [],
      citationStyle: 'abnt',
      liveChapter: null,
      numbering: EMPTY_PROJECT_INDEX.numbering,
      chapterOffsets: EMPTY_PROJECT_INDEX.offsets,
      citationNumbers: EMPTY_PROJECT_INDEX.citationNumbers,
    }),
}));
