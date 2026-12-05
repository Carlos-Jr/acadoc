/**
 * Ponte entre os comandos de aplicação e a página do editor.
 *
 * Os comandos (paleta, menus e atalhos) não conhecem a página: eles publicam
 * eventos em `window`. Esta ponte concentra os ouvintes de um projeto aberto —
 * abrir painéis, recolher a barra lateral, salvar um ponto, duplicar o projeto —
 * e registra a fonte "Ir para" com os dados já carregados.
 */
import { useCallback, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import { errorMessage } from '../api/client';
import { projectsApi } from '../api/client';
import { queryKeys } from '../api/keys';
import type { BibEntry, ChapterSummary, CompileMode } from '@editmytex/shared';
import { useEditorMenu } from '../editor/menus/editorMenuStore';
import { useProjectData } from '../editor/projectStore';
import { useHistory } from '../history/context';
import { useUiStore, type PanelId, type ResourceTab, type WritingTab } from '../sidebar/uiStore';
import { useToast } from '../ui';
import { useStyleReview } from '../writing';
import { registerCommands } from '../commands/registry';
import { createGotoCommands } from './commands/gotoCommands';
import { t } from '@editmytex/shared';

const OPEN_PANEL_EVENT = 'editmytex:open-panel';
const TOGGLE_PANEL_EVENT = 'editmytex:toggle-panel';
const SAVE_POINT_EVENT = 'editmytex:save-point';
const GENERATE_PDF_EVENT = 'editmytex:generate-pdf';
const DUPLICATE_PROJECT_EVENT = 'editmytex:duplicate-project';
const TOGGLE_STYLE_REVIEW_EVENT = 'editmytex:toggle-style-review';
const OPEN_SHORTCUTS_EVENT = 'editmytex:open-shortcuts';

export interface EditorCommandBridgeProps {
  projectId: string;
  chapters: ChapterSummary[];
  /** Prepara e abre o diálogo de geração do PDF no modo pedido. */
  onGeneratePdf: (mode: CompileMode) => void;
}

const PANEL_ALIASES: Record<string, PanelId> = {
  documents: 'documents',
  structure: 'structure',
  outline: 'structure',
  resources: 'resources',
  images: 'resources',
  bibliography: 'resources',
  acronyms: 'resources',
  comments: 'comments',
  review: 'review',
  writing: 'writing',
  notes: 'writing',
  phrases: 'writing',
  stats: 'writing',
  history: 'history',
};

const RESOURCE_ALIASES: Record<string, ResourceTab> = {
  images: 'images',
  bibliography: 'bibliography',
  acronyms: 'acronyms',
};

const WRITING_ALIASES: Record<string, WritingTab> = {
  notes: 'notes',
  phrases: 'phrases',
  stats: 'stats',
};

export function EditorCommandBridge({ projectId, chapters, onGeneratePdf }: EditorCommandBridgeProps) {
  const navigate = useNavigate();
  const client = useQueryClient();
  const toast = useToast();
  const { savePoint } = useHistory();
  const { toggle: toggleStyleReview } = useStyleReview();
  const setShortcutsOpen = useEditorMenu((state) => state.setShortcutsOpen);

  const numbering = useProjectData((state) => state.numbering);
  const bibliography = useProjectData((state) => state.bibliography);

  const openPanel = useUiStore((state) => state.openPanel);
  const openResource = useUiStore((state) => state.openResource);
  const openWriting = useUiStore((state) => state.openWriting);
  const toggleCollapsed = useUiStore((state) => state.toggleCollapsed);

  // Fonte "Ir para": capítulos, seções, figuras, tabelas, equações e referências
  // com o número que aparece no PDF.
  const gotoSource = useMemo(
    () => () =>
      createGotoCommands({
        chapters,
        sections: numbering.sections,
        figures: numbering.figures,
        tables: numbering.tables,
        equations: numbering.equations,
        bibliography: bibliography as BibEntry[],
      }),
    [bibliography, chapters, numbering],
  );

  useEffect(() => registerCommands('goto', gotoSource), [gotoSource]);

  const duplicate = useCallback(() => {
    projectsApi
      .duplicate(projectId)
      .then(({ project }) => {
        void client.invalidateQueries({ queryKey: queryKeys.projects });
        toast.push(t('Projeto duplicado.'));
        navigate(`/projeto/${project.id}`);
      })
      .catch((error: unknown) =>
        toast.push(errorMessage(error, t('Não foi possível duplicar o projeto.')), 'error'),
      );
  }, [client, navigate, projectId, toast]);

  useEffect(() => {
    const onOpenPanel = (event: Event) => {
      const detail = (event as CustomEvent<{ panel?: string }>).detail;
      const panel = detail?.panel ? PANEL_ALIASES[detail.panel] : undefined;
      if (!panel) return;
      const resource = detail?.panel ? RESOURCE_ALIASES[detail.panel] : undefined;
      const writing = detail?.panel ? WRITING_ALIASES[detail.panel] : undefined;
      if (resource) openResource(resource);
      else if (writing) openWriting(writing);
      else openPanel(panel);
    };
    const onTogglePanel = () => toggleCollapsed();
    const onSavePoint = () => savePoint();
    const onGenerate = (event: Event) => {
      const detail = (event as CustomEvent<{ mode?: CompileMode }>).detail;
      onGeneratePdf(detail?.mode === 'draft' ? 'draft' : 'full');
    };
    const onDuplicate = () => duplicate();
    const onToggleStyle = () => toggleStyleReview();
    const onShortcuts = () => setShortcutsOpen(true);

    window.addEventListener(OPEN_PANEL_EVENT, onOpenPanel);
    window.addEventListener(TOGGLE_PANEL_EVENT, onTogglePanel);
    window.addEventListener(SAVE_POINT_EVENT, onSavePoint);
    window.addEventListener(GENERATE_PDF_EVENT, onGenerate);
    window.addEventListener(DUPLICATE_PROJECT_EVENT, onDuplicate);
    window.addEventListener(TOGGLE_STYLE_REVIEW_EVENT, onToggleStyle);
    window.addEventListener(OPEN_SHORTCUTS_EVENT, onShortcuts);
    return () => {
      window.removeEventListener(OPEN_PANEL_EVENT, onOpenPanel);
      window.removeEventListener(TOGGLE_PANEL_EVENT, onTogglePanel);
      window.removeEventListener(SAVE_POINT_EVENT, onSavePoint);
      window.removeEventListener(GENERATE_PDF_EVENT, onGenerate);
      window.removeEventListener(DUPLICATE_PROJECT_EVENT, onDuplicate);
      window.removeEventListener(TOGGLE_STYLE_REVIEW_EVENT, onToggleStyle);
      window.removeEventListener(OPEN_SHORTCUTS_EVENT, onShortcuts);
    };
  }, [
    duplicate,
    onGeneratePdf,
    openPanel,
    openResource,
    openWriting,
    savePoint,
    setShortcutsOpen,
    toggleCollapsed,
    toggleStyleReview,
  ]);

  return null;
}
