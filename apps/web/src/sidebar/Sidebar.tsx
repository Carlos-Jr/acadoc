import { useMemo } from 'react';
import type {
  BibEntry,
  ChapterContent,
  ChapterSummary,
  CitationStyle,
  Comment,
  ImageAsset,
} from '@acadoc/shared';
import { useAcronyms } from '../api/acronyms';
import { useProjectData } from '../editor/projectStore';
import { AcronymsPanel } from './AcronymsPanel';
import { BibliographyPanel } from './BibliographyPanel';
import { CommentsPanel } from './CommentsPanel';
import { DocumentsPanel } from './DocumentsPanel';
import { ImagesPanel } from './ImagesPanel';
import { OutlinePanel } from './OutlinePanel';
import { PanelRail } from './PanelRail';
import { buildOutline } from './outline';
import type { ProjectUsage } from './projectUsage';
import { SidebarPanel } from './SidebarPanel';
import { PANEL_TITLES, isPanelVisible, useUiStore } from './uiStore';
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
 * O painel ativo, a largura e o recolhimento vêm da store de interface, então
 * o estado sobrevive a recarregamentos e ao modo foco.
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
  const offsets = useProjectData((state) => state.chapterOffsets);
  const acronymsQuery = useAcronyms(projectId);
  const acronyms = acronymsQuery.data ?? [];

  const headingCount = useMemo(() => buildOutline(activeContent, '').length, [activeContent]);
  const openComments = useMemo(
    () => comments.filter((comment) => !comment.resolved).length,
    [comments],
  );

  const visible = isPanelVisible({ activePanel, collapsed });
  const title = activePanel ? PANEL_TITLES[activePanel] : 'Painéis';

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
      case 'outline':
        return (
          <OutlinePanel
            chapters={chapters}
            activeChapterId={activeChapterId}
            content={activeContent}
            offsets={offsets}
          />
        );
      case 'images':
        return (
          <ImagesPanel
            projectId={projectId}
            images={images}
            usage={usage.images}
            canWrite={canWrite}
          />
        );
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
        return (
          <AcronymsPanel projectId={projectId} usage={usage.acronyms} canWrite={canWrite} />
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

  return (
    <div className="workspace-sidebar">
      <PanelRail
        counters={{
          documents: chapters.length,
          outline: headingCount,
          images: images.length,
          bibliography: bibliography.length,
          acronyms: acronyms.length,
        }}
        openComments={openComments}
        onOpenHistory={() => onOpenHistory(activeChapterId)}
      />
      {visible ? <SidebarPanel title={title}>{panelContent()}</SidebarPanel> : null}
    </div>
  );
}
