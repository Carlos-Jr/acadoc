import { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef } from 'react';
import type { Editor } from '@tiptap/core';
import { EditorContent, useEditor } from '@tiptap/react';
import type { Chapter, ChapterContent, ProjectRole } from '@acadoc/shared';
import { createEditorExtensions } from './extensions';
import { useChapterAutosave, type SaveState } from './useChapterAutosave';
import { ensureChapterHeading, insertFootnote } from './insert';
import { useProjectData } from './projectStore';
import { Toolbar } from './Toolbar';
import { EditorStatusBar } from './EditorStatusBar';
import { FindReplaceBar } from './FindReplaceBar';
import { ContextualPicker } from './menus/ContextualPicker';
import { SelectionMenu } from './components/SelectionMenu';
import { PendingPopover } from './components/PendingPopover';
import { CaptionPrompt } from './components/CaptionPrompt';
import { AcronymSuggestionPill } from './components/AcronymSuggestionPill';
import { ShortcutsDialog } from './components/ShortcutsDialog';
import { useEditorMenu } from './menus/editorMenuStore';
import { useDocumentContext } from './hooks/useDocumentContext';
import { useAcronyms } from './hooks/useAcronyms';
import { useComments, openComments } from './hooks/useComments';
import { useEditorBehaviors, type EditorBehaviors } from './hooks/useEditorBehaviors';
import {
  useAcronymSuggestions,
  useCommentClicks,
  useCommentHighlights,
  useExternalInserts,
  useFocusMode,
  useHeadingLabelSync,
  usePendingClicks,
  useScrollToTarget,
  useTypewriter,
  useUserTyping,
} from './hooks/useEditorEvents';
import { useAssistantStatus } from '../assistant';
import { useUploadImage } from '../api/hooks';
import { errorMessage } from '../api/client';
import { useToast } from '../ui';
import './editor-extras.css';

export interface ChapterEditorHandle {
  getEditor: () => Editor | null;
  flush: () => Promise<void>;
}

interface ChapterEditorProps {
  projectId: string;
  chapter: Chapter;
  onStateChange: (state: SaveState) => void;
  onEditorReady?: (editor: Editor | null) => void;
  /** Papel no projeto; `reviewer` abre somente leitura (pode comentar). */
  role?: ProjectRole;
  /** Força o modo somente leitura independente do papel. */
  readOnly?: boolean;
}

export const ChapterEditor = forwardRef<ChapterEditorHandle, ChapterEditorProps>(
  function ChapterEditor(
    { projectId, chapter, onStateChange, onEditorReady, role, readOnly },
    ref,
  ) {
    const normalized = useMemo(
      () => ensureChapterHeading(chapter.content, chapter.title),
      [chapter.content, chapter.title],
    );

    const setChapter = useProjectData((state) => state.setChapter);
    const setLiveChapter = useProjectData((state) => state.setLiveChapter);
    const setAcronyms = useProjectData((state) => state.setAcronyms);
    const setLanguage = useProjectData((state) => state.setLanguage);
    const documentContext = useDocumentContext(projectId);
    const language = documentContext.language;
    const currentRole = role ?? documentContext.role;
    const isReadOnly = readOnly ?? currentRole === 'reviewer';

    const readOnlyRef = useRef(isReadOnly);
    readOnlyRef.current = isReadOnly;

    const { state, schedule, flush } = useChapterAutosave({ projectId, chapter });

    const acronymsQuery = useAcronyms(projectId);
    const commentsQuery = useComments(projectId, chapter.id);
    const assistant = useAssistantStatus();
    const upload = useUploadImage(projectId);

    const setCaptionPrompt = useEditorMenu((state) => state.setCaptionPrompt);
    const findMode = useEditorMenu((state) => state.findMode);
    const setFindMode = useEditorMenu((state) => state.setFindMode);
    const shortcutsOpen = useEditorMenu((state) => state.shortcutsOpen);
    const setShortcutsOpen = useEditorMenu((state) => state.setShortcutsOpen);
    const resetMenus = useEditorMenu((state) => state.reset);
    const setAssistantEnabled = useEditorMenu((state) => state.setAssistantEnabled);

    const requestCaption = useCallback(
      (position: number, kind: 'table' | 'figure') => setCaptionPrompt({ pos: position, kind }),
      [setCaptionPrompt],
    );

    const behaviors = useRef<EditorBehaviors | null>(null);
    const extensions = useMemo(() => createEditorExtensions(), []);
    const toast = useToast();

    const editor = useEditor({
      extensions,
      content: normalized.content as never,
      autofocus: false,
      editable: !isReadOnly,
      editorProps: {
        attributes: {
          class: 'acadoc-editor',
          'aria-label': 'Conteúdo do capítulo',
          spellcheck: 'true',
          lang: language,
        },
        handlePaste: (view, event) =>
          behaviors.current?.handlePaste(view, event as ClipboardEvent) ?? false,
        handleDrop: (view, event, _slice, moved) =>
          behaviors.current?.handleDrop(view, event as DragEvent, moved) ?? false,
      },
      onUpdate: ({ editor: current }) => {
        if (readOnlyRef.current) return;
        const content = current.getJSON() as ChapterContent;
        schedule(content);
        setLiveChapter(chapter.id, content);
        // Títulos novos recebem o rótulo estável de seção.
        current.commands.ensureHeadingLabels();
      },
    });

    const handleUploadError = useCallback(
      (error: unknown) =>
        toast.push(errorMessage(error, 'Não foi possível enviar a imagem.'), 'error'),
      [toast],
    );

    // Liga os comportamentos de colar/arrastar ao documento criado.
    useEditorBehaviors({
      editor,
      uploadFile: upload.mutateAsync,
      requestCaption,
      onUploadError: handleUploadError,
      target: behaviors,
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
      onStateChange(state);
    }, [onStateChange, state]);

    useEffect(() => {
      setChapter(chapter.id);
      setLiveChapter(chapter.id, normalized.content);
      return () => setChapter(null);
      // Só na montagem do capítulo aberto.
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [chapter.id]);

    useEffect(() => {
      onEditorReady?.(editor);
      return () => onEditorReady?.(null);
    }, [editor, onEditorReady]);

    useEffect(() => {
      if (normalized.changed) schedule(normalized.content);
      // Só na montagem do capítulo.
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // Idioma do documento (o texto usa os termos do projeto e o corretor do
    // navegador segue o atributo lang).
    useEffect(() => {
      setLanguage(language);
      if (!editor) return;
      editor.view.dom.setAttribute('lang', language);
      editor.view.dom.setAttribute('spellcheck', 'true');
    }, [editor, language, setLanguage]);

    useEffect(() => {
      setAcronyms(acronymsQuery.data ?? []);
    }, [acronymsQuery.data, setAcronyms]);

    useEffect(() => {
      setAssistantEnabled(assistant.enabled);
    }, [assistant.enabled, setAssistantEnabled]);

    useEffect(() => {
      if (!editor) return;
      editor.setEditable(!isReadOnly);
    }, [editor, isReadOnly]);

    useEffect(() => {
      return () => resetMenus();
    }, [resetMenus]);

    useScrollToTarget(editor);
    useExternalInserts(editor);
    useCommentClicks(editor);
    usePendingClicks(editor);
    useUserTyping(editor, chapter.id);
    useAcronymSuggestions(editor);
    useHeadingLabelSync(editor);

    const openCommentList = useMemo(
      () => openComments(commentsQuery.data),
      [commentsQuery.data],
    );
    useCommentHighlights(editor, openCommentList);

    const [focusMode] = useFocusMode();
    const scrollRef = useRef<HTMLDivElement | null>(null);
    const surfaceRef = useRef<HTMLDivElement | null>(null);
    useTypewriter(editor, scrollRef, focusMode);

    // Atalhos do capítulo.
    useEffect(() => {
      if (!editor) return;
      const onKeyDown = (event: KeyboardEvent) => {
        const target = event.target as Node | null;
        const inside = Boolean(target && surfaceRef.current?.contains(target));
        const mod = event.metaKey || event.ctrlKey;
        if (!mod) return;
        const key = event.key.toLowerCase();

        if (!event.shiftKey && key === 'f' && inside) {
          event.preventDefault();
          setFindMode('find');
          return;
        }
        if (!event.shiftKey && key === 'h' && inside) {
          event.preventDefault();
          setFindMode('replace');
          return;
        }
        if (key === '/' && inside) {
          event.preventDefault();
          setShortcutsOpen(true);
          return;
        }
        if (readOnlyRef.current) return;

        if (event.shiftKey && key === 'p' && inside) {
          event.preventDefault();
          editor.chain().focus().toggleMark('pending').run();
          return;
        }
        if (event.altKey && ['1', '2', '3'].includes(key) && inside) {
          event.preventDefault();
          const level = Number(key) as 1 | 2 | 3;
          editor.chain().focus().setHeading({ level }).run();
          return;
        }
        if (event.shiftKey && (key === '7' || key === '8') && inside) {
          event.preventDefault();
          editor.chain().focus().toggleList(key === '7' ? 'orderedList' : 'bulletList', 'listItem').run();
          return;
        }
        if (!event.shiftKey && key === 'enter' && inside) {
          event.preventDefault();
          insertFootnote(editor);
        }
      };

      window.addEventListener('keydown', onKeyDown);
      return () => window.removeEventListener('keydown', onKeyDown);
    }, [editor, setFindMode, setShortcutsOpen]);

    useEffect(() => {
      if (!editor) return;
      if (findMode) editor.commands.openFind();
      else editor.commands.closeFind();
    }, [editor, findMode]);

    const closeFind = useCallback(() => {
      setFindMode(null);
      editor?.commands.focus();
    }, [editor, setFindMode]);

    if (!editor) {
      return <div className="editor-skeleton" aria-hidden="true" />;
    }

    return (
      <div
        ref={surfaceRef}
        className={[
          'editor-surface',
          focusMode ? 'editor-surface--focus' : '',
          isReadOnly ? 'editor-surface--readonly' : '',
        ]
          .filter(Boolean)
          .join(' ')}
      >
        {!isReadOnly ? <Toolbar editor={editor} onOpenFind={setFindMode} /> : null}

        <div className="editor-scroll" ref={scrollRef}>
          <EditorContent editor={editor} />
        </div>

        {findMode ? (
          <FindReplaceBar
            editor={editor}
            mode={findMode}
            onModeChange={setFindMode}
            onClose={closeFind}
          />
        ) : null}

        <EditorStatusBar editor={editor} chapter={chapter} saveState={state} />

        <SelectionMenu editor={editor} projectId={projectId} chapterId={chapter.id} />
        <PendingPopover editor={editor} />
        <CaptionPrompt editor={editor} />
        <AcronymSuggestionPill editor={editor} />
        <ContextualPicker editor={editor} projectId={projectId} />

        <ShortcutsDialog open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />
      </div>
    );
  },
);
