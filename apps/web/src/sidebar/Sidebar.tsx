import { useMemo } from 'react';
import type {
  BibEntry,
  ChapterContent,
  ChapterLock,
  ChapterSummary,
  CitationStyle,
  Comment,
  ImageAsset,
  PresenceUser,
} from '@editmytex/shared';
import { useProjectData } from '../editor/projectStore';
import { HistoryPanel } from '../history';
import { ReviewPanel } from '../review';
import { Tabs } from '../ui';
import { useAcronyms } from '../api/acronyms';
import { useAssistantStatus } from '../assistant/status';
import { AssistantChatPanel } from '../assistant/chat/AssistantChatPanel';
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
  type PanelId,
  type ResourceTab,
  type WritingTab,
} from './uiStore';
import { NotesPanel, PhrasesPanel, StatsPanel } from './WritingPanels';
import { t } from '@editmytex/shared';

/**
 * Explicação curta de cada painel, mostrada em uma dica ao lado do título.
 * O que é óbvio pelo próprio conteúdo não ganha dica.
 */
const PANEL_INFO: Partial<Record<PanelId, string>> = {
  documents: t('Capítulos, apêndices e anexos do projeto, na ordem do PDF.'),
  structure: t('Títulos numerados dos capítulos incluídos no PDF.'),
  resources: t('Imagens, referências e siglas do projeto.'),
  comments: t('Comentários do capítulo aberto.'),
  review: t('Conferimos rótulos, citações, figuras e configurações antes de gerar o PDF.'),
  writing: t('Notas privadas, banco de frases e estatísticas de escrita.'),
  history: t('Pontos salvos enquanto você escreve; os pontos nomeados não são removidos automaticamente.'),
};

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
  /** Outras pessoas com a página do projeto aberta. */
  presence?: PresenceUser[];
  /** Bloqueios de escrita válidos (de outras sessões). */
  locks?: ChapterLock[];
}

/**
 * Barra lateral do editor: trilho de ícones + painel ativo.
 *
 * Painéis: Documentos, Estrutura, Recursos (Imagens · Referências · Siglas),
 * Comentários, Assistente, Verificar documento, Escrita (Notas · Frases ·
 * Estatísticas) e Histórico do projeto. O painel ativo, a aba lembrada, a
 * largura e o recolhimento vêm da store de interface, então o estado sobrevive
 * a recarregamentos e ao modo foco.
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
  presence,
  locks,
}: SidebarProps) {
  const activePanel = useUiStore((state) => state.activePanel);
  const collapsed = useUiStore((state) => state.collapsed);
  const resourceTab = useUiStore((state) => state.resourceTab);
  const writingTab = useUiStore((state) => state.writingTab);
  const setResourceTab = useUiStore((state) => state.setResourceTab);
  const setWritingTab = useUiStore((state) => state.setWritingTab);
  const offsets = useProjectData((state) => state.chapterOffsets);
  const chapterContents = useProjectChapterContents(projectId, chapters, activeChapterId, activeContent);
  const assistantStatus = useAssistantStatus();
  const acronymsQuery = useAcronyms(projectId);

  const openComments = useMemo(
    () => comments.filter((comment) => !comment.resolved).length,
    [comments],
  );

  // O Assistente só existe para quem escreve e quando o servidor o habilita.
  const showAssistant = assistantStatus.enabled && canWrite;
  const effectivePanel = activePanel === 'assistant' && !showAssistant ? null : activePanel;
  const visible = isPanelVisible({ activePanel: effectivePanel, collapsed });
  const title = effectivePanel ? PANEL_TITLES[effectivePanel] : t('Painéis');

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
    switch (effectivePanel) {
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
            presence={presence}
            locks={locks}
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
              label={t('Conteúdo do projeto')}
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
      case 'review':
        return <ReviewPanel projectId={projectId} />;
      case 'assistant':
        return (
          <AssistantChatPanel
            projectId={projectId}
            bibliography={bibliography}
            acronyms={acronymsQuery.data ?? []}
          />
        );
      case 'writing':
        return (
          <>
            <Tabs
              items={WRITING_TABS}
              active={writingTab}
              onChange={(id) => setWritingTab(id as WritingTab)}
              label={t('Ferramentas de escrita')}
              idPrefix="writing"
            />
            {writingContent(writingTab)}
          </>
        );
      case 'history':
        return <HistoryPanel />;
      default:
        return null;
    }
  };

  // Painéis que ocupam a altura toda e rolam por dentro.
  const fill = effectivePanel === 'history' || effectivePanel === 'review' || effectivePanel === 'assistant';

  return (
    <div className="workspace-sidebar">
      <PanelRail
        openComments={openComments}
        onOpenHistory={() => onOpenHistory(activeChapterId)}
        showAssistant={showAssistant}
      />
      {visible ? (
        <SidebarPanel title={title} info={effectivePanel ? PANEL_INFO[effectivePanel] : undefined} fill={fill}>
          {panelContent()}
        </SidebarPanel>
      ) : null}
    </div>
  );
}
