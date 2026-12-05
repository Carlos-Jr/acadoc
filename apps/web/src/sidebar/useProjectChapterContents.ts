import { useMemo } from 'react';
import { useQueries } from '@tanstack/react-query';
import type { ChapterContent, ChapterSummary } from '@editmytex/shared';
import { chaptersApi } from '../api/client';
import { queryKeys } from '../api/keys';
import { useProjectData } from '../editor/projectStore';

/**
 * Conteúdo de todos os capítulos incluídos no PDF.
 *
 * Usa o mesmo cache do React Query da numeração global (sem requisições extras) e,
 * para o capítulo aberto, o documento vivo do editor — a estrutura acompanha a escrita.
 */
export function useProjectChapterContents(
  projectId: string,
  chapters: ChapterSummary[],
  activeChapterId: string | null,
  activeContent: ChapterContent | null,
): Map<string, ChapterContent> {
  const liveChapter = useProjectData((state) => state.liveChapter);

  const results = useQueries({
    queries: chapters.map((chapter) => ({
      queryKey: queryKeys.chapter(projectId, chapter.id),
      queryFn: () => chaptersApi.get(projectId, chapter.id).then((result) => result.chapter),
      enabled: Boolean(projectId) && chapter.included,
    })),
  });

  const loaded = results.map((result) => result.data?.content);
  // Assinatura estável das versões carregadas (o tamanho das dependências não pode variar).
  const loadedKey = results.map((result) => result.dataUpdatedAt).join(',');

  return useMemo(() => {
    const contents = new Map<string, ChapterContent>();
    chapters.forEach((chapter, index) => {
      if (!chapter.included) return;
      let content: ChapterContent | null | undefined = loaded[index];
      if (chapter.id === activeChapterId) {
        content =
          liveChapter?.chapterId === chapter.id ? liveChapter.content : (activeContent ?? content);
      }
      if (content) contents.set(chapter.id, content);
    });
    return contents;
    // `loaded` muda de identidade a cada render; `loadedKey` representa os dados.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chapters, activeChapterId, activeContent, liveChapter, loadedKey]);
}
