import { useCallback, useEffect, useRef, useState } from 'react';
import { useParams } from 'react-router';
import { FileText } from 'lucide-react';
import type { Editor } from '@tiptap/core';
import { ApiError } from '../api/client';
import {
  useBibliography,
  useChapter,
  useChapters,
  useImages,
  useProject,
} from '../api/hooks';
import { GeneratePdfDialog } from '../dialogs/GeneratePdfDialog';
import { SettingsDialog } from '../dialogs/SettingsDialog';
import { ChapterEditor, type ChapterEditorHandle } from '../editor/ChapterEditor';
import { ProjectIndexSync } from '../editor/ProjectIndexSync';
import type { SaveState } from '../editor/useChapterAutosave';
import { useProjectData } from '../editor/projectStore';
import { useMediaQuery } from '../lib/useMediaQuery';
import { Sidebar } from '../sidebar/Sidebar';
import { Button } from '../ui';
import { AppHeader } from './AppHeader';
import { LoadingScreen } from './LoadingScreen';

export function EditorPage() {
  const { id: projectId } = useParams<{ id: string }>();
  const projectQuery = useProject(projectId);
  const chaptersQuery = useChapters(projectId);
  const imagesQuery = useImages(projectId);
  const bibliographyQuery = useBibliography(projectId);
  const compactLayout = useMediaQuery('(max-width: 900px)');

  const [activeChapterId, setActiveChapterId] = useState<string | null>(null);
  const [saveState, setSaveState] = useState<SaveState>('saved');
  const [editor, setEditor] = useState<Editor | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsTab, setSettingsTab] = useState('modelo');
  const [pdfOpen, setPdfOpen] = useState(false);
  const [preparingPdf, setPreparingPdf] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const chapterRef = useRef<ChapterEditorHandle | null>(null);

  const chapters = chaptersQuery.data ?? [];
  const chapterQuery = useChapter(projectId, activeChapterId);

  const setProject = useProjectData((state) => state.setProject);
  const setImages = useProjectData((state) => state.setImages);
  const setBibliography = useProjectData((state) => state.setBibliography);
  const setCitationStyle = useProjectData((state) => state.setCitationStyle);
  const clearProjectData = useProjectData((state) => state.clear);

  useEffect(() => {
    if (projectId) setProject(projectId);
  }, [projectId, setProject]);

  useEffect(() => {
    setImages(imagesQuery.data ?? []);
  }, [imagesQuery.data, setImages]);

  useEffect(() => {
    setBibliography(bibliographyQuery.data ?? []);
  }, [bibliographyQuery.data, setBibliography]);

  useEffect(() => {
    if (projectQuery.data) setCitationStyle(projectQuery.data.settings.citationStyle);
  }, [projectQuery.data, setCitationStyle]);

  useEffect(() => () => clearProjectData(), [clearProjectData]);

  useEffect(() => {
    if (!compactLayout) setSidebarOpen(false);
  }, [compactLayout]);

  useEffect(() => {
    if (!sidebarOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setSidebarOpen(false);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [sidebarOpen]);

  useEffect(() => {
    if (!chaptersQuery.data) return;
    const list = chaptersQuery.data;
    setActiveChapterId((current) => {
      if (current && list.some((chapter) => chapter.id === current)) return current;
      return list[0]?.id ?? null;
    });
  }, [chaptersQuery.data]);

  const handleSelectChapter = useCallback(
    async (chapterId: string) => {
      if (chapterId === activeChapterId) {
        setSidebarOpen(false);
        return;
      }
      setSaveState('saved');
      await chapterRef.current?.flush();
      setActiveChapterId(chapterId);
      setSidebarOpen(false);
    },
    [activeChapterId],
  );

  const handleEditorReady = useCallback((instance: Editor | null) => {
    setEditor(instance);
  }, []);

  const handleGeneratePdf = async () => {
    setPreparingPdf(true);
    try {
      await chapterRef.current?.flush();
    } finally {
      setPreparingPdf(false);
      setPdfOpen(true);
    }
  };

  const openSettings = (tab = 'modelo') => {
    setSettingsTab(tab);
    setSettingsOpen(true);
  };

  if (!projectId) return <LoadingScreen />;

  if (projectQuery.isLoading || chaptersQuery.isLoading) {
    return <LoadingScreen label="Abrindo o projeto…" />;
  }

  if (projectQuery.isError) {
    const notFound =
      projectQuery.error instanceof ApiError && projectQuery.error.status === 404;
    return (
      <div className="empty-state empty-state--page">
        <FileText size={30} aria-hidden="true" />
        <h1>{notFound ? 'Projeto não encontrado' : 'Não foi possível abrir o projeto'}</h1>
        <p>
          {notFound
            ? 'Ele pode ter sido excluído ou pertence a outra conta.'
            : 'Tente novamente em instantes.'}
        </p>
        <Button variant="primary" onClick={() => window.location.assign('/')}>
          Voltar aos projetos
        </Button>
      </div>
    );
  }

  const project = projectQuery.data;
  if (!project) return <LoadingScreen label="Abrindo o projeto…" />;

  return (
    <div className="editor-page">
      <AppHeader
        saveState={saveState}
        onRetrySave={() => void chapterRef.current?.flush()}
        onOpenSettings={() => openSettings('modelo')}
        onGeneratePdf={() => void handleGeneratePdf()}
        generatingPdf={preparingPdf}
        onToggleSidebar={() => setSidebarOpen((open) => !open)}
        sidebarOpen={sidebarOpen}
        breadcrumb={<span className="app-header__project">{project.title}</span>}
      />

      <div className="editor-layout">
        {compactLayout && sidebarOpen ? (
          <button
            type="button"
            className="sidebar-backdrop"
            aria-label="Fechar menu lateral"
            onClick={() => setSidebarOpen(false)}
          />
        ) : null}

        <Sidebar
          projectId={project.id}
          projectTitle={project.title}
          chapters={chapters}
          activeChapterId={activeChapterId}
          onSelectChapter={(chapterId) => void handleSelectChapter(chapterId)}
          images={imagesQuery.data ?? []}
          bibliography={bibliographyQuery.data ?? []}
          editor={editor}
          drawerOpen={sidebarOpen}
          onCloseDrawer={() => setSidebarOpen(false)}
          inert={compactLayout && !sidebarOpen}
        />

        <main className="editor-main">
          <div className="editor-card">
            {chapters.length === 0 ? (
              <div className="editor-empty">
                <FileText size={28} aria-hidden="true" />
                <h2>Nenhum documento ainda</h2>
                <p>Use o botão + na seção Documentos para criar o primeiro capítulo.</p>
              </div>
            ) : !activeChapterId || chapterQuery.isLoading ? (
              <div className="editor-loading">
                <span className="spinner" role="status" aria-label="Carregando documento" />
              </div>
            ) : chapterQuery.isError || !chapterQuery.data ? (
              <div className="editor-empty">
                <p>Não foi possível carregar este documento.</p>
                <Button variant="outline" onClick={() => void chapterQuery.refetch()}>
                  Tentar novamente
                </Button>
              </div>
            ) : (
              <ChapterEditor
                key={chapterQuery.data.id}
                ref={chapterRef}
                projectId={project.id}
                chapter={chapterQuery.data}
                onStateChange={setSaveState}
                onEditorReady={handleEditorReady}
              />
            )}
          </div>
        </main>
      </div>

      <ProjectIndexSync projectId={project.id} chapters={chapters} />

      <SettingsDialog
        open={settingsOpen}
        project={project}
        chapters={chapters}
        initialTab={settingsTab}
        onClose={() => setSettingsOpen(false)}
      />

      <GeneratePdfDialog
        open={pdfOpen}
        projectId={project.id}
        project={project}
        onPreencherAgora={() => {
          setPdfOpen(false);
          openSettings('informacoes');
        }}
        onClose={() => setPdfOpen(false)}
      />
    </div>
  );
}
