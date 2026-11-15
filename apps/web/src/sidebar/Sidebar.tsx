import { useMemo } from 'react';
import type {
  BibEntry,
  ChapterContent,
  ChapterSummary,
  CitationStyle,
  Comment,
  ImageAsset,
} from '@acadoc/shared';
import { useProjectData } from '../editor/projectStore';
import { Tabs } from '../ui';
import { AcronymsPanel } from './AcronymsPanel';
import { BibliographyPanel } from './BibliographyPanel';
import { CommentsPanel } from './CommentsPanel';
import { DocumentsPanel } from './DocumentsPanel';
import { ImagesPanel } from './ImagesPanel';
import { OutlinePanel } from './OutlinePanel';
import { useProjectChapterContents } from './useProjectChapterContents';
import { PanelRail } from './PanelRail';
import type { ProjectUsage } from './projectUsage';
import { SidebarPanel } from './SidebarPanel';
import {
  PANEL_TITLES,
  RESOURCE_TABS,
  WRITING_TABS,
  isPanelVisible,
  useUiStore,
  type ResourceTab,
  type WritingTab,
} from './uiStore';
import { NotesPanel, PhrasesPanel, StatsPanel } from './WritingPanels';

export interface SidebarProps {
  projectId: string;
  projectTitle: string;
  chapters: ChapterSummary[];
  activeChapterId: string | null;
  activeContent: ChapterContent | null;
  onSelectChapter: (chapterId: string) => void;
  images: ImageAsset[];
  bibliography: BibEntry[];
  usage: ProjectUsage;
  citationStyle: CitationStyle;
  comments: Comment[];
  currentUserId: string | null;
  /** Esconde ações de escrita para revisores. */
  canWrite: boolean;
  canModerate: boolean;
  onOpenHistory: (chapterId: string | null) => void;
}

/**
 * Barra lateral do editor: trilho de ícones + painel ativo.
 *
 * São cinco painéis: Documentos, Estrutura, Recursos (Imagens · Referências ·
 * Siglas), Comentários e Escrita (Notas · Frases · Estatísticas). O painel
 * ativo, a aba lembrada, a largura e o recolhimento vêm da store de interface,
 * então o estado sobrevive a recarregamentos e ao modo foco.
 */
export function Sidebar({
  projectId,
  projectTitle,
  chapters,
  activeChapterId,
  activeContent,
  onSelectChapter,
  images,
  bibliography,
  usage,
  citationStyle,
  comments,
  currentUserId,
  canWrite,
  canModerate,
  onOpenHistory,
}: SidebarProps) {
  const activePanel = useUiStore((state) => state.activePanel);
  const collapsed = useUiStore((state) => state.collapsed);
  const resourceTab = useUiStore((state) => state.resourceTab);
  const writingTab = useUiStore((state) => state.writingTab);
  const setResourceTab = useUiStore((state) => state.setResourceTab);
  const setWritingTab = useUiStore((state) => state.setWritingTab);
  const offsets = useProjectData((state) => state.chapterOffsets);
  const chapterContents = useProjectChapterContents(projectId, chapters, activeChapterId, activeContent);

  const openComments = useMemo(
    () => comments.filter((comment) => !comment.resolved).length,
    [comments],
  );

  const visible = isPanelVisible({ activePanel, collapsed });
  const title = activePanel ? PANEL_TITLES[activePanel] : 'Painéis';

  const resourceContent = (tab: ResourceTab) => {
    switch (tab) {
      case 'images':
        return <ImagesPanel projectId={projectId} images={images} usage={usage.images} canWrite={canWrite} />;
      case 'bibliography':
        return (
          <BibliographyPanel
            projectId={projectId}
            projectTitle={projectTitle}
            entries={bibliography}
            citationCounts={usage.citations}
            citationStyle={citationStyle}
            canWrite={canWrite}
          />
        );
      case 'acronyms':
        return <AcronymsPanel projectId={projectId} usage={usage.acronyms} canWrite={canWrite} />;
      default:
        return null;
    }
  };

  const writingContent = (tab: WritingTab) => {
    switch (tab) {
      case 'notes':
        return <NotesPanel projectId={projectId} chapterId={activeChapterId} />;
      case 'phrases':
        return <PhrasesPanel projectId={projectId} chapterId={activeChapterId} />;
      case 'stats':
        return <StatsPanel projectId={projectId} chapterId={activeChapterId} />;
      default:
        return null;
    }
  };

  const panelContent = () => {
    switch (activePanel) {
      case 'documents':
        return (
          <DocumentsPanel
            projectId={projectId}
            chapters={chapters}
            activeChapterId={activeChapterId}
            onSelectChapter={onSelectChapter}
            wordCounts={usage.words}
            canWrite={canWrite}
            onOpenHistory={onOpenHistory}
          />
        );
      case 'structure':
        return (
          <OutlinePanel
            chapters={chapters}
            activeChapterId={activeChapterId}
            contents={chapterContents}
            offsets={offsets}
          />
        );
      case 'resources':
        return (
          <>
            <Tabs
              items={RESOURCE_TABS}
              active={resourceTab}
              onChange={(id) => setResourceTab(id as ResourceTab)}
              label="Conteúdo do projeto"
              idPrefix="resource"
            />
            {resourceContent(resourceTab)}
          </>
        );
      case 'comments':
        return (
          <CommentsPanel
            projectId={projectId}
            chapterId={activeChapterId}
            comments={comments}
            currentUserId={currentUserId}
            canModerate={canModerate}
          />
        );
      case 'writing':
        return (
          <>
            <Tabs
              items={WRITING_TABS}
              active={writingTab}
              onChange={(id) => setWritingTab(id as WritingTab)}
              label="Ferramentas de escrita"
              idPrefix="writing"
            />
            {writingContent(writingTab)}
          </>
        );
      default:
        return null;
    }
  };

  return (
    <div className="workspace-sidebar">
      <PanelRail
        openComments={openComments}
        onOpenHistory={() => onOpenHistory(activeChapterId)}
      />
      {visible ? <SidebarPanel title={title}>{panelContent()}</SidebarPanel> : null}
    </div>
  );
}
