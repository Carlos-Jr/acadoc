import { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo } from 'react';
import type { Editor } from '@tiptap/core';
import { EditorContent, useEditor } from '@tiptap/react';
import { Fragment, Slice } from '@tiptap/pm/model';
import type { EditorView } from '@tiptap/pm/view';
import type { Chapter, ChapterContent } from '@acadoc/shared';
import { createEditorExtensions } from './extensions';
import { useChapterAutosave, type SaveState } from './useChapterAutosave';
import { ensureChapterHeading } from './insert';
import { useProjectData } from './projectStore';
import { labelFromFilename, slugLabel } from '../lib/labels';
import { Toolbar } from './Toolbar';

export interface ChapterEditorHandle {
  getEditor: () => Editor | null;
  flush: () => Promise<void>;
}

interface ChapterEditorProps {
  projectId: string;
  chapter: Chapter;
  onStateChange: (state: SaveState) => void;
  onEditorReady?: (editor: Editor | null) => void;
}

/** Limpa formatação estranha ao colar: o texto entra como parágrafos simples. */
function handleCleanPaste(view: EditorView, event: ClipboardEvent): boolean {
  const data = event.clipboardData;
  if (!data) return false;
  if (data.files.length > 0) return false;
  const text = data.getData('text/plain');
  if (!text) return false;

  event.preventDefault();
  const { state } = view;
  const { schema } = state;

  // Em títulos e outros blocos que não aceitam parágrafos, entra apenas o texto.
  if (state.selection.$from.parent.type.name !== 'paragraph') {
    view.dispatch(state.tr.insertText(text.replace(/\s*\n+\s*/g, ' ').trim()));
    return true;
  }

  const paragraph = schema.nodes.paragraph;
  if (!paragraph) return true;

  const lines = text.replace(/\r\n/g, '\n').replace(/\n+$/, '').split('\n');
  const nodes = lines.map((line) =>
    paragraph.create(null, line ? schema.text(line) : undefined),
  );
  const slice = Slice.maxOpen(Fragment.fromArray(nodes));
  view.dispatch(state.tr.replaceSelection(slice).scrollIntoView());
  return true;
}

function handleImageDrop(view: EditorView, event: DragEvent, moved: boolean): boolean {
  if (moved) return false;
  const imageId = event.dataTransfer?.getData('application/x-acadoc-image');
  if (!imageId) return false;
  const image = useProjectData.getState().images.find((item) => item.id === imageId);
  if (!image) return false;
  const figureType = view.state.schema.nodes.figure;
  if (!figureType) return false;

  const position = view.posAtCoords({ left: event.clientX, top: event.clientY })?.pos;
  const insertAt = position ?? view.state.selection.from;
  const caption = image.defaultCaption || image.filename.replace(/\.[^.]+$/, '');
  const label = image.defaultLabel || labelFromFilename(image.filename);
  const node = figureType.create({
    imageId: image.id,
    caption,
    label: label || slugLabel('fig', image.filename),
    width: 80,
  });
  const paragraphType = view.state.schema.nodes.paragraph;
  const transaction = view.state.tr.insert(insertAt, node);
  if (paragraphType) {
    transaction.insert(insertAt + node.nodeSize, paragraphType.create());
  }
  view.dispatch(transaction);
  event.preventDefault();
  return true;
}

export const ChapterEditor = forwardRef<ChapterEditorHandle, ChapterEditorProps>(
  function ChapterEditor({ projectId, chapter, onStateChange, onEditorReady }, ref) {
    const normalized = useMemo(
      () => ensureChapterHeading(chapter.content, chapter.title),
      [chapter.content, chapter.title],
    );

    const setChapter = useProjectData((state) => state.setChapter);
    const setLiveChapter = useProjectData((state) => state.setLiveChapter);
    const { state, schedule, flush } = useChapterAutosave({ projectId, chapter });

    useEffect(() => {
      onStateChange(state);
    }, [onStateChange, state]);

    useEffect(() => {
      setChapter(chapter.id);
      setLiveChapter(chapter.id, normalized.content);
      return () => setChapter(null);
      // Só na montagem do capítulo aberto.
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [chapter.id]);

    const editor = useEditor({
      extensions: createEditorExtensions(),
      content: normalized.content as never,
      autofocus: false,
      editorProps: {
        attributes: {
          class: 'acadoc-editor',
          'aria-label': 'Conteúdo do capítulo',
        },
        handlePaste: (view, event) => handleCleanPaste(view, event),
        handleDrop: (view, event, _slice, moved) => handleImageDrop(view, event, moved),
      },
      onUpdate: ({ editor: current }) => {
        const content = current.getJSON() as ChapterContent;
        schedule(content);
        setLiveChapter(chapter.id, content);
      },
    });

    const flushRef = useCallback(async () => {
      await flush();
    }, [flush]);

    useImperativeHandle(
      ref,
      () => ({
        getEditor: () => editor,
        flush: flushRef,
      }),
      [editor, flushRef],
    );

    useEffect(() => {
      onEditorReady?.(editor);
      return () => onEditorReady?.(null);
    }, [editor, onEditorReady]);

    useEffect(() => {
      if (normalized.changed) schedule(normalized.content);
      // Só na montagem do capítulo.
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    if (!editor) {
      return <div className="editor-skeleton" aria-hidden="true" />;
    }

    return (
      <div className="editor-surface">
        <Toolbar editor={editor} />
        <div className="editor-scroll">
          <EditorContent editor={editor} />
        </div>
      </div>
    );
  },
);
