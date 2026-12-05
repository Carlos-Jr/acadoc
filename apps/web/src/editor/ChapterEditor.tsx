import { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import type { Editor } from '@tiptap/core';
import { EditorContent, useEditor } from '@tiptap/react';
import { useQueryClient } from '@tanstack/react-query';
import type { Chapter, ChapterContent, ProjectRole } from '@editmytex/shared';
import { chaptersApi } from '../api/client';
import { queryKeys } from '../api/keys';
import { createEditorExtensions } from './extensions';
import { useChapterAutosave, type ChapterConflict, type LockedSave, type SaveState } from './useChapterAutosave';
import { chapterPlainText, clearConflict, loadConflict, storeConflict, type StoredConflict } from './conflict';
import { ConflictNotice } from './components/ConflictNotice';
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
import {
  PresenceGrantedNote,
  PresenceHolderBar,
  PresenceLockedBar,
  clearLockedChanges,
  loadLockedChanges,
  storeLockedChanges,
  usePresenceMarks,
  type LockedChanges,
  type PresenceEditorState,
} from '../presence';
import { useAssistantStatus } from '../assistant';
import { useUploadImage } from '../api/hooks';
import { errorMessage } from '../api/client';
import { useToast } from '../ui';
import './editor-extras.css';
import { t } from '@editmytex/shared';

export interface ChapterEditorHandle {
  getEditor: () => Editor | null;
  flush: () => Promise<void>;
  /** Recarrega o capítulo do servidor (antes de assumir o bloqueio de escrita). */
  reload: () => Promise<void>;
}

interface ActiveConflict {
  stored: StoredConflict;
  /** Conteúdo vigente no servidor; `null` quando não foi possível buscá-lo. */
  serverContent: ChapterContent | null;
  serverUpdatedAt: string | null;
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
  /** Presença e bloqueio do capítulo aberto (quem está editando / liberação). */
  presence?: Pick<PresenceEditorState, 'editable' | 'holder' | 'notice'>;
  /** Avisa a página quando o servidor recusa um salvamento com 423. */
  onLockLost?: () => void;
}

export const ChapterEditor = forwardRef<ChapterEditorHandle, ChapterEditorProps>(
  function ChapterEditor(
    { projectId, chapter, onStateChange, onEditorReady, role, readOnly, presence, onLockLost },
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
    const roleReadOnly = readOnly ?? currentRole === 'reviewer';
    const presenceEditable = presence?.editable ?? true;

    // 423: o servidor recusou o texto porque outra pessoa detém o bloqueio.
    // O editor entra em leitura e as alterações locais ficam para copiar.
    const [lockedMessage, setLockedMessage] = useState<string | null>(null);
    const [lockedChanges, setLockedChanges] = useState<LockedChanges | null>(() =>
      loadLockedChanges(projectId, chapter.id),
    );
    const [copiedLocked, setCopiedLocked] = useState(false);

    const isReadOnly = roleReadOnly || !presenceEditable || lockedMessage !== null;

    const readOnlyRef = useRef(isReadOnly);
    readOnlyRef.current = isReadOnly;

    const client = useQueryClient();
    const [conflict, setConflict] = useState<ActiveConflict | null>(() => {
      const stored = loadConflict(projectId, chapter.id);
      return stored
        ? { stored, serverContent: chapter.content, serverUpdatedAt: chapter.updatedAt }
        : null;
    });

    const handleConflict = useCallback(
      (info: ChapterConflict) => {
        const stored: StoredConflict = {
          projectId,
          chapterId: chapter.id,
          title: info.localTitle,
          content: info.localContent,
          savedAt: new Date().toISOString(),
        };
        storeConflict(stored);
        setConflict({
          stored,
          serverContent: info.serverChapter?.content ?? null,
          serverUpdatedAt: info.serverChapter?.updatedAt ?? null,
        });
      },
      [chapter.id, projectId],
    );

    const handleLocked = useCallback(
      (info: LockedSave) => {
        // O texto recusado não se perde: fica guardado no navegador e pode ser
        // copiado do aviso no topo do capítulo.
        const stored: LockedChanges = {
          projectId,
          chapterId: chapter.id,
          title: info.localTitle,
          content: info.localContent,
          message: info.message,
          savedAt: new Date().toISOString(),
        };
        storeLockedChanges(stored);
        setLockedChanges(stored);
        setLockedMessage(info.message);
        setCopiedLocked(false);
        onLockLost?.();
      },
      [chapter.id, onLockLost, projectId],
    );

    const { state, schedule, flush, rebase } = useChapterAutosave({
      projectId,
      chapter,
      initialContent: normalized.content,
      canSave: presenceEditable && lockedMessage === null,
      onConflict: handleConflict,
      onLocked: handleLocked,
    });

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
          class: 'editmytex-editor',
          'aria-label': t('Conteúdo do capítulo'),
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
        toast.push(errorMessage(error, t('Não foi possível enviar a imagem.')), 'error'),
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

    // Carrega a versão mais recente do servidor no editor, sem salvar e sem
    // gerar alteração: base do salvamento automático é atualizada junto.
    const reload = useCallback(async () => {
      const fresh = (await chaptersApi.get(projectId, chapter.id)).chapter;
      if (!editor || editor.isDestroyed) return;
      const content = ensureChapterHeading(fresh.content, fresh.title).content;
      editor.commands.setContent(content, { emitUpdate: false });
      setLiveChapter(chapter.id, content);
      rebase(content, fresh.updatedAt);
      client.setQueryData(queryKeys.chapter(projectId, chapter.id), fresh);
    }, [chapter.id, client, editor, projectId, rebase, setLiveChapter]);

    useImperativeHandle(
      ref,
      () => ({
        getEditor: () => editor,
        flush: flushRef,
        reload,
      }),
      [editor, flushRef, reload],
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

    // Conflito detectado (ou versão local recuperada de uma sessão anterior):
    // o editor mostra o conteúdo do servidor e a versão local fica no painel.
    // Aplica uma vez por conflito: novas edições do usuário não são desfeitas.
    const appliedConflict = useRef<ActiveConflict | null>(null);
    useEffect(() => {
      if (!conflict || !editor || editor.isDestroyed) return;
      if (appliedConflict.current === conflict) return;
      appliedConflict.current = conflict;
      if (!conflict.serverContent || !conflict.serverUpdatedAt) return;
      try {
        const server = ensureChapterHeading(
          conflict.serverContent,
          chapter.title,
        ).content;
        editor.commands.setContent(server, { emitUpdate: false });
        setLiveChapter(chapter.id, server);
        rebase(server, conflict.serverUpdatedAt);
      } catch {
        // Conteúdo inválido não deve derrubar o editor; o painel continua visível.
      }
    }, [chapter.id, chapter.title, conflict, editor, rebase, setLiveChapter]);

    // `editmytex:restored` — o projeto foi restaurado pelo histórico: recarrega o
    // capítulo aberto sem salvar por cima da versão restaurada.
    useEffect(() => {
      if (!editor) return;
      const onRestored = (event: Event) => {
        const detail = (event as CustomEvent<{ projectId?: string }>).detail;
        if (detail?.projectId && detail.projectId !== projectId) return;
        void reload().catch(() => {
          // Sem a versão nova, mantém o texto atual; o histórico avisa do erro.
        });
      };
      window.addEventListener('editmytex:restored', onRestored);
      return () => window.removeEventListener('editmytex:restored', onRestored);
    }, [editor, projectId, reload]);

    const handleUseLocalVersion = useCallback(async () => {
      if (!conflict || !editor) return;
      try {
        const fresh = (await chaptersApi.get(projectId, chapter.id)).chapter;
        const server = ensureChapterHeading(fresh.content, fresh.title).content;
        const local = ensureChapterHeading(
          conflict.stored.content,
          conflict.stored.title,
        ).content;
        // A base passa a ser a versão do servidor; o texto local vira a próxima
        // alteração e é enviado com o controle otimista.
        rebase(server, fresh.updatedAt);
        editor.commands.setContent(local, { emitUpdate: false });
        setLiveChapter(chapter.id, local);
        clearConflict(projectId, chapter.id);
        setConflict(null);
        schedule(local);
        toast.push(t('Sua versão local foi reaplicada no editor.'), 'success');
      } catch (error) {
        toast.push(
          errorMessage(error, t('Não foi possível recuperar sua versão local.')),
          'error',
        );
      }
    }, [
      chapter.id,
      conflict,
      editor,
      projectId,
      rebase,
      schedule,
      setLiveChapter,
      toast,
    ]);

    const handleDiscardConflict = useCallback(() => {
      clearConflict(projectId, chapter.id);
      setConflict(null);
    }, [chapter.id, projectId]);

    // O bloqueio chegou nesta sessão: sai do modo de leitura e o aviso de 423
    // deixa de travar o editor (o texto local continua guardado até ser copiado).
    const wasPresenceEditable = useRef(presenceEditable);
    useEffect(() => {
      if (presenceEditable && !wasPresenceEditable.current) setLockedMessage(null);
      wasPresenceEditable.current = presenceEditable;
    }, [presenceEditable]);

    const copyLockedChanges = useCallback(async () => {
      if (!lockedChanges) return;
      try {
        await navigator.clipboard.writeText(chapterPlainText(lockedChanges.content));
        setCopiedLocked(true);
        window.setTimeout(() => setCopiedLocked(false), 1_800);
      } catch {
        toast.push(
          t('Não foi possível copiar automaticamente. Selecione o texto do editor e copie.'),
          'error',
        );
      }
    }, [lockedChanges, toast]);

    const dismissLockedChanges = useCallback(() => {
      clearLockedChanges(projectId, chapter.id);
      setLockedChanges(null);
      setLockedMessage(null);
      setCopiedLocked(false);
    }, [chapter.id, projectId]);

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
      // `emitUpdate: false`: mudar o modo leitura não é uma edição do texto.
      editor.setEditable(!isReadOnly, false);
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
    usePresenceMarks(editor, chapter.id);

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

        {presence?.holder ? (
          <PresenceHolderBar
            name={presence.holder.displayName}
            color={presence.holder.color}
          />
        ) : presence?.notice ? (
          <PresenceGrantedNote text={presence.notice} />
        ) : null}

        {lockedChanges ? (
          <PresenceLockedBar
            message={lockedMessage ?? lockedChanges.message}
            onCopy={() => void copyLockedChanges()}
            onDismiss={dismissLockedChanges}
            copied={copiedLocked}
          />
        ) : null}

        {conflict ? (
          <ConflictNotice
            conflict={conflict.stored}
            serverContent={conflict.serverContent}
            onUseLocal={() => void handleUseLocalVersion()}
            onDiscard={handleDiscardConflict}
          />
        ) : null}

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

        <EditorStatusBar editor={editor} chapter={chapter} />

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
