import type { Editor } from '@tiptap/core';
import type { BibEntry, ChapterSummary, ImageAsset } from '@acadoc/shared';
import { X } from 'lucide-react';
import { IconButton } from '../ui';
import { BibliographyPanel } from './BibliographyPanel';
import { DocumentsPanel } from './DocumentsPanel';
import { ImagesPanel } from './ImagesPanel';

export interface SidebarProps {
  projectId: string;
  projectTitle: string;
  chapters: ChapterSummary[];
  activeChapterId: string | null;
  onSelectChapter: (chapterId: string) => void;
  images: ImageAsset[];
  bibliography: BibEntry[];
  editor: Editor | null;
  /** Gaveta aberta em telas estreitas. */
  drawerOpen?: boolean;
  onCloseDrawer?: () => void;
  /** Impossibilita o foco na gaveta fechada em telas estreitas. */
  inert?: boolean;
}

export function Sidebar({
  projectId,
  projectTitle,
  chapters,
  activeChapterId,
  onSelectChapter,
  images,
  bibliography,
  editor,
  drawerOpen = false,
  onCloseDrawer,
  inert = false,
}: SidebarProps) {
  return (
    <aside
      className={['sidebar', drawerOpen ? 'sidebar--open' : ''].filter(Boolean).join(' ')}
      aria-label="Painéis do projeto"
      {...(inert ? { inert: true } : {})}
    >
      {onCloseDrawer ? (
        <div className="sidebar__drawer-header">
          <span className="sidebar__drawer-title">Documentos do projeto</span>
          <IconButton label="Fechar painéis" size="sm" onClick={onCloseDrawer}>
            <X size={18} />
          </IconButton>
        </div>
      ) : null}
      <DocumentsPanel
        projectId={projectId}
        chapters={chapters}
        activeChapterId={activeChapterId}
        onSelectChapter={onSelectChapter}
      />
      <div className="sidebar__divider" aria-hidden="true" />
      <ImagesPanel projectId={projectId} images={images} editor={editor} />
      <div className="sidebar__divider" aria-hidden="true" />
      <BibliographyPanel
        projectId={projectId}
        projectTitle={projectTitle}
        entries={bibliography}
        editor={editor}
      />
    </aside>
  );
}
