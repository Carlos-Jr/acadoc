import { useCallback, useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { Chapter, ChapterContent } from '@acadoc/shared';
import { chaptersApi } from '../api/client';
import { queryKeys } from '../api/keys';
import { extractChapterTitle } from './insert';

export type SaveState = 'saved' | 'saving' | 'error';

interface UseChapterAutosaveOptions {
  projectId: string;
  chapter: Chapter;
}

interface UseChapterAutosaveResult {
  state: SaveState;
  schedule: (content: ChapterContent) => void;
  flush: () => Promise<void>;
  retry: () => Promise<void>;
}

const DEBOUNCE_MS = 800;

/**
 * Salvamento automático por capítulo, com debounce de ~800 ms.
 *
 * Alterações durante um salvamento entram na fila; trocar de capítulo ou sair
 * da página chama `flush`. Ao fechar a aba, o conteúdo pendente é enviado com
 * `keepalive`.
 */
export function useChapterAutosave({
  projectId,
  chapter,
}: UseChapterAutosaveOptions): UseChapterAutosaveResult {
  const client = useQueryClient();
  const [state, setState] = useState<SaveState>('saved');
  const stateRef = useRef<SaveState>('saved');
  const pending = useRef<ChapterContent | null>(null);
  const timer = useRef<number | null>(null);
  const inFlight = useRef<Promise<void> | null>(null);

  const updateState = useCallback((next: SaveState) => {
    stateRef.current = next;
    setState(next);
  }, []);

  const persist = useCallback(async (): Promise<void> => {
    if (inFlight.current) await inFlight.current;
    const content = pending.current;
    if (!content) return;
    pending.current = null;
    updateState('saving');

    const task = (async () => {
      try {
        const title = extractChapterTitle(content) || chapter.title;
        const result = await chaptersApi.update(projectId, chapter.id, { content, title });
        client.setQueryData(queryKeys.chapter(projectId, chapter.id), result.chapter);
        void client.invalidateQueries({ queryKey: queryKeys.chapters(projectId) });
        if (!pending.current) updateState('saved');
        window.dispatchEvent(
          new CustomEvent('acadoc:chapter-saved', { detail: { chapterId: chapter.id } }),
        );
      } catch {
        pending.current = content;
        updateState('error');
      }
    })();

    inFlight.current = task;
    await task;
    inFlight.current = null;

    if (pending.current && stateRef.current !== 'error') {
      await persist();
    }
  }, [chapter.id, chapter.title, client, projectId, updateState]);

  const flush = useCallback(async (): Promise<void> => {
    if (timer.current !== null) {
      window.clearTimeout(timer.current);
      timer.current = null;
    }
    await persist();
  }, [persist]);

  const schedule = useCallback(
    (content: ChapterContent) => {
      pending.current = content;
      updateState('saving');
      if (timer.current !== null) window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => {
        timer.current = null;
        void persist();
      }, DEBOUNCE_MS);
    },
    [persist, updateState],
  );

  useEffect(() => {
    const handleBeforeUnload = () => {
      if (pending.current) {
        chaptersApi.saveKeepalive(projectId, chapter.id, pending.current);
      }
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
      if (timer.current !== null) window.clearTimeout(timer.current);
      if (pending.current) {
        chaptersApi.saveKeepalive(projectId, chapter.id, pending.current);
        pending.current = null;
      }
    };
  }, [chapter.id, projectId]);

  return {
    state,
    schedule,
    flush,
    retry: flush,
  };
}
