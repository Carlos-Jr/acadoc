import { useEffect, type ReactNode } from 'react';
import { EditorContent, useEditor } from '@tiptap/react';
import type { Editor } from '@tiptap/core';
import type { DocNode } from '@editmytex/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createEditorExtensions } from '../src/editor/extensions';

export interface EditorHarnessProps {
  content?: DocNode;
  onReady: (editor: Editor) => void;
  /** Editor somente leitura (revisor ou histórico): os comandos ficam indisponíveis. */
  editable?: boolean;
  children?: ReactNode;
}

/**
 * O cartão da figura usa o mesmo hook de envio do painel Imagens, que precisa
 * de um cliente de consultas mesmo quando nenhum envio acontece no teste.
 */
const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
});

/** Editor real do editMytex montado em jsdom, sem a página do projeto. */
export function EditorHarness({ content, onReady, editable = true }: EditorHarnessProps) {
  const editor = useEditor({
    extensions: createEditorExtensions(),
    content: (content ?? { type: 'doc', content: [{ type: 'paragraph' }] }) as never,
    autofocus: false,
    editable,
    editorProps: {
      attributes: { class: 'editmytex-editor', 'aria-label': 'Conteúdo do capítulo' },
    },
  });

  useEffect(() => {
    if (editor) onReady(editor);
  }, [editor, onReady]);

  return editor ? (
    <QueryClientProvider client={queryClient}>
      <EditorContent editor={editor} />
    </QueryClientProvider>
  ) : null;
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
