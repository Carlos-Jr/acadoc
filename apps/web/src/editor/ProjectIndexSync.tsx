import { useEffect } from 'react';
import { useQueries } from '@tanstack/react-query';
import { EMPTY_DOC, type ChapterSummary } from '@editmytex/shared';
import { chaptersApi } from '../api/client';
import { queryKeys } from '../api/keys';
import { computeProjectIndex } from './numbering';
import { useProjectData } from './projectStore';

export interface ProjectIndexSyncProps {
  projectId: string;
  chapters: ChapterSummary[];
}

/**
 * Calcula a numeração global do projeto e a ordem das citações (IEEE).
 *
 * O conteúdo de todos os capítulos incluídos vem do React Query (o mesmo cache
 * do capítulo aberto); para o capítulo em edição vale o documento vivo do
 * editor, mantendo os números atualizados enquanto o usuário escreve.
 */
export function ProjectIndexSync({ projectId, chapters }: ProjectIndexSyncProps) {
  const liveChapter = useProjectData((state) => state.liveChapter);
  const setProjectIndex = useProjectData((state) => state.setProjectIndex);

  const results = useQueries({
    queries: chapters.map((chapter) => ({
      queryKey: queryKeys.chapter(projectId, chapter.id),
      queryFn: () => chaptersApi.get(projectId, chapter.id).then((result) => result.chapter),
      enabled: Boolean(projectId) && chapter.included,
    })),
  });

  const index = computeProjectIndex(
    chapters.map((chapter, position) => ({
      chapterId: chapter.id,
      chapterTitle: chapter.title,
      included: chapter.included,
      kind: chapter.kind,
      content:
        liveChapter?.chapterId === chapter.id
          ? liveChapter.content
          : results[position]?.data?.content ?? EMPTY_DOC,
    })),
  );

  useEffect(() => {
    setProjectIndex(index);
  }, [index, setProjectIndex]);

  return null;
}
