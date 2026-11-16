/**
 * Registra o plugin de marcadores de presença no editor e o mantém atualizado
 * com o último heartbeat. É a única ligação do `ChapterEditor` com o módulo.
 */
import { useEffect, useMemo } from 'react';
import type { Editor } from '@tiptap/core';
import {
  createPresencePlugin,
  presenceBlockMarks,
  presenceDecorationsKey,
  setPresenceBlockMarks,
} from './decorations';
import { usePresenceStore } from './store';

export function usePresenceMarks(editor: Editor | null, chapterId: string | null): void {
  const others = usePresenceStore((state) => state.others);
  const plugin = useMemo(() => createPresencePlugin(), []);

  useEffect(() => {
    if (!editor || editor.isDestroyed) return;
    editor.registerPlugin(plugin);
    return () => {
      if (!editor.isDestroyed) editor.unregisterPlugin(presenceDecorationsKey);
    };
  }, [editor, plugin]);

  useEffect(() => {
    if (!editor || editor.isDestroyed) return;
    setPresenceBlockMarks(editor, presenceBlockMarks(others, chapterId));
  }, [chapterId, editor, others]);
}
