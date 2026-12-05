/**
 * Capítulos: criação escolhendo o tipo de seção (capítulo, apêndice ou anexo).
 *
 * O restante das operações de capítulo continua em `api/hooks.ts`.
 */
import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { ChapterKind } from '@editmytex/shared';
import { chaptersApi } from './client';
import { queryKeys } from './keys';

export interface CreateChapterInput {
  title: string;
  kind?: ChapterKind;
}

export function useCreateChapterOfKind(projectId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (body: CreateChapterInput) =>
      chaptersApi.create(projectId, body).then((result) => result.chapter),
    onSuccess: () => client.invalidateQueries({ queryKey: queryKeys.chapters(projectId) }),
  });
}
