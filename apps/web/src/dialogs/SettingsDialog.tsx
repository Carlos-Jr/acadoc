import { useEffect, useMemo, useState } from 'react';
import type {
  AcademicInfo,
  ChapterKind,
  ChapterSummary,
  DocumentElements,
  DocumentSettings,
  PretextualElements,
  Project,
  TemplateId,
} from '@editmytex/shared';
import { errorMessage } from '../api/client';
import {
  useReorderChapters,
  useUpdateChapter,
  useUpdateSettings,
} from '../api/hooks';
import {
  Button,
  Dialog,
  Toggle,
  useToast,
} from '../ui';
import { AcademicInfoPanel } from './settings/AcademicInfoPanel';
import { documentOrder, moveWithinKind, orderedForKind } from './settings/chapters';
import { FilesPanel } from './settings/FilesPanel';
import { FooterPanel } from './settings/FooterPanel';
import { FormattingPanel } from './settings/FormattingPanel';
import { ModelPanel } from './settings/ModelPanel';
import { PretextualPanel } from './settings/PretextualPanel';
import { prepareDraft, prepareSettingsForSave, withAuthorDetails } from './settings/save';
import {
  pendingByTab,
  type SettingsTabId,
} from './settings/validation';
import { SettingsTabs, type SettingsTabItem } from './settings/SettingsTabs';

const TABS: SettingsTabItem[] = [
  { id: 'modelo', label: 'Modelo' },
  { id: 'informacoes', label: 'Informações acadêmicas' },
  { id: 'elementos', label: 'Elementos' },
  { id: 'pretextuais', label: 'Elementos pré-textuais' },
  { id: 'arquivos', label: 'Arquivos' },
  { id: 'formatacao', label: 'Formatação' },
  { id: 'rodape', label: 'Rodapé' },
];

const TAB_IDS = new Set<string>(TABS.map((tab) => tab.id));

const ELEMENT_LABELS: Array<{ key: keyof DocumentElements; label: string; description: string }> = [
  { key: 'cover', label: 'Capa', description: 'Página de capa com título, autor, instituição e ano.' },
  {
    key: 'advisorsOnCover',
    label: 'Orientador e coorientador na capa',
    description: 'Além da folha de rosto, imprime orientação e instituições na capa.',
  },
  { key: 'titlePage', label: 'Folha de rosto', description: 'Página com a natureza do trabalho e orientação.' },
  { key: 'abstract', label: 'Resumo e abstract', description: 'Resumo em português e abstract em inglês.' },
  { key: 'toc', label: 'Sumário', description: 'Sumário automático com a página de cada seção.' },
  { key: 'listOfFigures', label: 'Lista de figuras', description: 'Relação das figuras com seus números e páginas.' },
  { key: 'listOfTables', label: 'Lista de tabelas', description: 'Relação das tabelas com seus números e páginas.' },
  {
    key: 'listOfCharts',
    label: 'Lista de quadros',
    description: 'Lista própria para quadros; a ABNT separa quadro de tabela. Só aparece se houver quadros.',
  },
  {
    key: 'listOfAcronyms',
    label: 'Lista de abreviaturas e siglas',
    description: 'Relação das siglas usadas no texto com a forma por extenso.',
  },
  { key: 'bibliography', label: 'Referências', description: 'Lista final de referências citadas no texto.' },
];

export interface SettingsDialogProps {
  open: boolean;
  project: Project;
  chapters: ChapterSummary[];
  /** Aba aberta ao entrar (ex.: "informacoes" vindo do aviso do PDF). */
  initialTab?: string;
  onClose: () => void;
}

function initialTabId(tab: string | undefined): SettingsTabId {
  return tab && TAB_IDS.has(tab) ? (tab as SettingsTabId) : 'modelo';
}

export function SettingsDialog({
  open,
  project,
  chapters,
  initialTab,
  onClose,
}: SettingsDialogProps) {
  const toast = useToast();
  const updateSettings = useUpdateSettings(project.id);
  const reorderChapters = useReorderChapters(project.id);
  const updateChapter = useUpdateChapter(project.id);

  const [tab, setTab] = useState<SettingsTabId>(() => initialTabId(initialTab));
  const [draft, setDraft] = useState<DocumentSettings>(() => prepareDraft(project.settings));
  const [order, setOrder] = useState<string[]>(chapters.map((chapter) => chapter.id));
  const [kinds, setKinds] = useState<Record<string, ChapterKind>>(() =>
    Object.fromEntries(chapters.map((chapter) => [chapter.id, chapter.kind])),
  );
  const [included, setIncluded] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(chapters.map((chapter) => [chapter.id, chapter.included])),
  );
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setTab(initialTabId(initialTab));
    setDraft(prepareDraft(project.settings));
    setOrder(chapters.map((chapter) => chapter.id));
    setKinds(Object.fromEntries(chapters.map((chapter) => [chapter.id, chapter.kind])));
    setIncluded(Object.fromEntries(chapters.map((chapter) => [chapter.id, chapter.included])));
    setDraggingId(null);
    setSaving(false);
    // Só reinicializa ao abrir o diálogo ou trocar de projeto.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, project.id, initialTab]);

  const pending = useMemo(() => pendingByTab(draft), [draft]);

  const groups = useMemo(
    () => orderedForKind(chapters, order, kinds),
    [chapters, order, kinds],
  );

  const updateInfo = (patch: Partial<AcademicInfo>) => {
    setDraft((current) => ({ ...current, info: { ...current.info, ...patch } }));
  };

  const updateAuthors = (details: AcademicInfo['authorDetails']) => {
    setDraft((current) => ({ ...current, info: withAuthorDetails(current.info, details) }));
  };

  const updatePretextual = (patch: Partial<PretextualElements>) => {
    setDraft((current) => ({ ...current, pretextual: { ...current.pretextual, ...patch } }));
  };

  const updateDraft = (patch: Partial<DocumentSettings>) => {
    setDraft((current) => ({ ...current, ...patch }));
  };

  const toggleElement = (key: keyof DocumentElements, value: boolean) => {
    setDraft((current) => ({
      ...current,
      elements: { ...current.elements, [key]: value },
    }));
  };

  const changeTemplate = (template: TemplateId) => updateDraft({ template });
  const changeLanguage = (language: DocumentSettings['language']) => updateDraft({ language });

  const handleDrop = (targetId: string) => {
    if (!draggingId) return;
    setOrder((current) => moveWithinKind(current, kinds, draggingId, targetId));
    setDraggingId(null);
  };

  const save = async () => {
    setSaving(true);
    try {
      await updateSettings.mutateAsync(prepareSettingsForSave(draft));

      const finalOrder = documentOrder(order, kinds);
      const orderChanged =
        finalOrder.length === chapters.length &&
        finalOrder.some((id, index) => id !== chapters[index]?.id);
      if (orderChanged) {
        await reorderChapters.mutateAsync(finalOrder);
      }

      const chapterChanges = chapters.filter((chapter) => {
        const kind = kinds[chapter.id] ?? chapter.kind;
        const isIncluded = included[chapter.id] ?? chapter.included;
        return kind !== chapter.kind || isIncluded !== chapter.included;
      });
      await Promise.all(
        chapterChanges.map((chapter) =>
          updateChapter.mutateAsync({
            chapterId: chapter.id,
            body: {
              ...(kinds[chapter.id] && kinds[chapter.id] !== chapter.kind
                ? { kind: kinds[chapter.id] }
                : {}),
              ...(included[chapter.id] !== chapter.included
                ? { included: included[chapter.id] ?? chapter.included }
                : {}),
            },
          }),
        ),
      );

      toast.push('Configurações salvas.');
      onClose();
    } catch (error) {
      toast.push(errorMessage(error, 'Não foi possível salvar as configurações.'), 'error');
    } finally {
      setSaving(false);
    }
  };

  const panelProps = (id: SettingsTabId) => ({
    role: 'tabpanel' as const,
    id: `settings-panel-${id}`,
    'aria-labelledby': `settings-${id}`,
    className: 'settings-panel',
  });

  const epigraphAuthorError =
    draft.pretextual.epigraph.trim() && !draft.pretextual.epigraphAuthor.trim()
      ? 'Informe o autor da epígrafe ou apague a frase.'
      : undefined;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Configurações do documento"
      size="xl"
      className="settings-dialog"
      subheader={
        <SettingsTabs items={TABS} active={tab} pending={pending} onChange={setTab} />
      }
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={saving}>
            Cancelar
          </Button>
          <Button variant="primary" onClick={() => void save()} loading={saving}>
            Salvar configurações
          </Button>
        </>
      }
    >
      {tab === 'modelo' ? (
        <div {...panelProps('modelo')}>
          <ModelPanel
            template={draft.template}
            language={draft.language}
            onTemplateChange={changeTemplate}
            onLanguageChange={changeLanguage}
          />
        </div>
      ) : null}

      {tab === 'informacoes' ? (
        <div {...panelProps('informacoes')}>
          <AcademicInfoPanel
            projectId={project.id}
            draft={draft}
            onInfoChange={updateInfo}
            onAuthorsChange={updateAuthors}
            onLayoutChange={(articleLayout) => updateDraft({ articleLayout })}
          />
        </div>
      ) : null}

      {tab === 'elementos' ? (
        <div {...panelProps('elementos')}>
          <div className="settings-toggles">
            {ELEMENT_LABELS.map((element) => (
              <Toggle
                key={element.key}
                label={element.label}
                description={element.description}
                checked={Boolean(draft.elements[element.key])}
                onChange={(value) => toggleElement(element.key, value)}
              />
            ))}
          </div>
        </div>
      ) : null}

      {tab === 'pretextuais' ? (
        <div {...panelProps('pretextuais')}>
          <PretextualPanel
            value={draft.pretextual}
            epigraphAuthorError={epigraphAuthorError}
            onChange={updatePretextual}
          />
        </div>
      ) : null}

      {tab === 'arquivos' ? (
        <div {...panelProps('arquivos')}>
          <FilesPanel
            groups={groups}
            total={chapters.length}
            kinds={kinds}
            included={included}
            draggingId={draggingId}
            onChangeKind={(chapterId, kind) =>
              setKinds((current) => ({ ...current, [chapterId]: kind }))
            }
            onToggleIncluded={(chapterId, value) =>
              setIncluded((current) => ({ ...current, [chapterId]: value }))
            }
            onDragStart={setDraggingId}
            onDragEnd={() => setDraggingId(null)}
            onDropOn={handleDrop}
          />
        </div>
      ) : null}

      {tab === 'formatacao' ? (
        <div {...panelProps('formatacao')}>
          <FormattingPanel
            draft={draft}
            legacyApa={project.settings.citationStyle === 'apa'}
            onChange={updateDraft}
          />
        </div>
      ) : null}

      {tab === 'rodape' ? (
        <div {...panelProps('rodape')}>
          <FooterPanel draft={draft} projectTitle={project.title} onChange={updateDraft} />
        </div>
      ) : null}
    </Dialog>
  );
}
