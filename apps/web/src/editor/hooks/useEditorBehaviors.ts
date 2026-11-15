import { useEffect } from 'react';
import type { Editor } from '@tiptap/core';
import type { EditorView } from '@tiptap/pm/view';
import { Fragment, Slice } from '@tiptap/pm/model';
import type { ImageAsset } from '@acadoc/shared';
import { labelFromFilename } from '../../lib/labels';
import { insertCitation, insertCrossRef } from '../insert';
import { parseTabularData, tabularDataToTable } from '../paste';
import { clampPosition } from '../menus/anchor';
import { useEditorMenu } from '../menus/editorMenuStore';
import { useProjectData } from '../projectStore';

export interface EditorBehaviors {
  handlePaste: (view: EditorView, event: ClipboardEvent) => boolean;
  handleDrop: (view: EditorView, event: DragEvent, moved: boolean) => boolean;
}

export interface UseEditorBehaviorsOptions {
  editor: Editor | null;
  uploadFile: (file: File) => Promise<ImageAsset>;
  /** Mostra o campo de legenda depois de inserir figura ou tabela. */
  requestCaption: (position: number, kind: 'table' | 'figure') => void;
  /** Aviso amigável quando o envio de uma imagem falha. */
  onUploadError?: (error: unknown) => void;
  /** Ref lida pelos handlers de `editorProps` (criada pelo componente). */
  target: React.MutableRefObject<EditorBehaviors | null>;
}

function isImageFile(file: File): boolean {
  return /^image\//.test(file.type) || file.type === 'application/pdf';
}

/** Cola texto sem formatação estranha: o conteúdo entra como parágrafos simples. */
function cleanPaste(view: EditorView, text: string): boolean {
  const { state } = view;
  const { schema } = state;

  if (state.selection.$from.parent.type.name !== 'paragraph') {
    view.dispatch(state.tr.insertText(text.replace(/\s*\n+\s*/g, ' ').trim()));
    return true;
  }

  const paragraph = schema.nodes.paragraph;
  if (!paragraph) return true;

  const lines = text.replace(/\r\n/g, '\n').replace(/\n+$/, '').split('\n');
  const nodes = lines.map((line) => paragraph.create(null, line ? schema.text(line) : undefined));
  const slice = Slice.maxOpen(Fragment.fromArray(nodes));
  view.dispatch(state.tr.replaceSelection(slice).scrollIntoView());
  return true;
}

/**
 * Colar e arrastar dentro do editor:
 * - imagem do computador (ou da área de transferência) → upload e figura no ponto solto;
 * - imagem já existente do projeto (arrastada da barra lateral) → figura;
 * - item da bibliografia (`application/x-acadoc-cite`) → citação;
 * - dados com tabulações/CSV → tabela com cabeçalho e pedido de legenda;
 * - texto comum → parágrafos simples.
 */
export function useEditorBehaviors({
  editor,
  uploadFile,
  requestCaption,
  onUploadError,
  target: behaviors,
}: UseEditorBehaviorsOptions): void {
  useEffect(() => {
    if (!editor) {
      behaviors.current = null;
      return;
    }

    const insertImageAt = (image: ImageAsset, position: number) => {
      const target = clampPosition(editor, position);
      editor
        .chain()
        .focus()
        .insertContentAt(target, [
          {
            type: 'figure',
            attrs: {
              imageId: image.id,
              caption: image.defaultCaption || image.filename.replace(/\.[^.]+$/, ''),
              label: image.defaultLabel || labelFromFilename(image.filename),
              width: 80,
              source: '',
            },
          },
          { type: 'paragraph' },
        ])
        .run();
      requestCaption(target, 'figure');
    };

    const uploadAndInsert = (files: File[], position: number) => {
      void (async () => {
        let offset = position;
        for (const file of files) {
          try {
            const image = await uploadFile(file);
            insertImageAt(image, offset);
            offset = clampPosition(editor, offset + 2);
          } catch (error) {
            onUploadError?.(error);
          }
        }
      })();
    };

    const insertTableAt = (text: string, view: EditorView): boolean => {
      const data = parseTabularData(text);
      if (!data) return false;
      const position = view.state.selection.from;
      editor
        .chain()
        .focus()
        .insertContent(tabularDataToTable(data))
        .run();
      requestCaption(position, 'table');
      return true;
    };

    behaviors.current = {
      handlePaste: (view, event) => {
        const data = event.clipboardData;
        if (!data) return false;

        const files = Array.from(data.files ?? []).filter(isImageFile);
        if (files.length > 0) {
          event.preventDefault();
          uploadAndInsert(files, view.state.selection.from);
          return true;
        }

        const citeKey = data.getData('application/x-acadoc-cite');
        if (citeKey) {
          event.preventDefault();
          insertCitation(editor, { keys: [citeKey], mode: 'parenthetical', locator: null });
          return true;
        }

        const reference = data.getData('application/x-acadoc-ref');
        if (reference) {
          event.preventDefault();
          insertCrossRef(editor, reference);
          return true;
        }

        const text = data.getData('text/plain');
        if (!text) return false;
        if (insertTableAt(text, view)) {
          event.preventDefault();
          return true;
        }

        event.preventDefault();
        return cleanPaste(view, text);
      },

      handleDrop: (view, event, moved) => {
        if (moved) return false;
        const position = view.posAtCoords({ left: event.clientX, top: event.clientY })?.pos;
        const target = position ?? view.state.selection.from;

        const files = Array.from(event.dataTransfer?.files ?? []).filter(isImageFile);
        if (files.length > 0) {
          event.preventDefault();
          uploadAndInsert(files, target);
          return true;
        }

        const citeKey = event.dataTransfer?.getData('application/x-acadoc-cite');
        if (citeKey) {
          event.preventDefault();
          editor.chain().focus().setTextSelection(target).run();
          insertCitation(editor, { keys: [citeKey], mode: 'parenthetical', locator: null });
          return true;
        }

        // Título arrastado do painel Estrutura → referência cruzada à seção.
        const reference = event.dataTransfer?.getData('application/x-acadoc-ref');
        if (reference) {
          event.preventDefault();
          editor.chain().focus().setTextSelection(target).run();
          insertCrossRef(editor, reference);
          return true;
        }

        const imageId = event.dataTransfer?.getData('application/x-acadoc-image');
        if (!imageId) return false;
        const image = useProjectData.getState().images.find((item) => item.id === imageId);
        if (!image) return false;
        event.preventDefault();
        insertImageAt(image, target);
        return true;
      },
    };

    return () => {
      behaviors.current = null;
    };
  }, [editor, onUploadError, requestCaption, uploadFile]);
}
