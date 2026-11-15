import { useEffect, type ReactNode } from 'react';
import { EditorContent, useEditor } from '@tiptap/react';
import type { Editor } from '@tiptap/core';
import type { DocNode } from '@acadoc/shared';
import { createEditorExtensions } from '../src/editor/extensions';

export interface EditorHarnessProps {
  content?: DocNode;
  onReady: (editor: Editor) => void;
  children?: ReactNode;
}

/** Editor real do Acadoc montado em jsdom, sem a página do projeto. */
export function EditorHarness({ content, onReady }: EditorHarnessProps) {
  const editor = useEditor({
    extensions: createEditorExtensions(),
    content: (content ?? { type: 'doc', content: [{ type: 'paragraph' }] }) as never,
    autofocus: false,
    editorProps: {
      attributes: { class: 'acadoc-editor', 'aria-label': 'Conteúdo do capítulo' },
    },
  });

  useEffect(() => {
    if (editor) onReady(editor);
  }, [editor, onReady]);

  return editor ? <EditorContent editor={editor} /> : null;
}

/** Retângulo fake do cursor para os testes de posicionamento. */
export function cursorRect(left: number, top: number): {
  left: number;
  right: number;
  top: number;
  bottom: number;
} {
  return { left, right: left + 2, top, bottom: top + 18 };
}
