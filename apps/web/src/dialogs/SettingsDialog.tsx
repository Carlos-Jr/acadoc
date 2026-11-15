import { useEffect, useMemo, useState } from 'react';
import type {
  AcademicInfo,
  ChapterSummary,
  DocumentElements,
  DocumentSettings,
  Project,
  TemplateId,
} from '@acadoc/shared';
import { TEMPLATE_LABELS } from '@acadoc/shared';
import { GripVertical, Plus, Trash2 } from 'lucide-react';
import { errorMessage } from '../api/client';
import {
  useReorderChapters,
  useUpdateChapter,
  useUpdateSettings,
} from '../api/hooks';
import { formatKeywords, parseKeywords } from '../lib/format';
import {
  Button,
  Dialog,
  IconButton,
  Select,
  Tabs,
  TextArea,
  TextField,
  Toggle,
  useToast,
} from '../ui';

const TABS = [
  { id: 'modelo', label: 'Modelo' },
  { id: 'informacoes', label: 'Informações acadêmicas' },
  { id: 'elementos', label: 'Elementos' },
  { id: 'arquivos', label: 'Arquivos' },
  { id: 'formatacao', label: 'Formatação' },
];

const TEMPLATE_DESCRIPTIONS: Record<TemplateId, string> = {
  artigo: 'Texto científico enxuto, sem capa, folha de rosto ou sumário por padrão.',
  tcc: 'Trabalho de conclusão de curso com os elementos pré-textuais da ABNT.',
  dissertacao: 'Dissertação de mestrado, com capa, folha de rosto e sumário.',
  tese: 'Tese de doutorado, com capa, folha de rosto e sumário.',
};

const ELEMENT_LABELS: Array<{ key: keyof DocumentElements; label: string; description: string }> = [
  { key: 'cover', label: 'Capa', description: 'Página de capa com título, autor, instituição e ano.' },
  { key: 'titlePage', label: 'Folha de rosto', description: 'Página com a natureza do trabalho e orientação.' },
  { key: 'abstract', label: 'Resumo e abstract', description: 'Resumo em português e abstract em inglês.' },
  { key: 'toc', label: 'Sumário', description: 'Sumário automático com a página de cada seção.' },
  { key: 'listOfFigures', label: 'Lista de figuras', description: 'Relação das figuras com seus números e páginas.' },
  { key: 'listOfTables', label: 'Lista de tabelas', description: 'Relação das tabelas com seus números e páginas.' },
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

function cloneSettings(settings: DocumentSettings): DocumentSettings {
  return JSON.parse(JSON.stringify(settings)) as DocumentSettings;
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

  const [tab, setTab] = useState(initialTab ?? 'modelo');
  const [draft, setDraft] = useState<DocumentSettings>(() => cloneSettings(project.settings));
  const [order, setOrder] = useState<string[]>(chapters.map((chapter) => chapter.id));
  const [included, setIncluded] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(chapters.map((chapter) => [chapter.id, chapter.included])),
  );
  const [keywordsPt, setKeywordsPt] = useState('');
  const [keywordsEn, setKeywordsEn] = useState('');
  const [saving, setSaving] = useState(false);
  const [draggingId, setDraggingId] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setTab(initialTab ?? 'modelo');
    setDraft(cloneSettings(project.settings));
    setOrder(chapters.map((chapter) => chapter.id));
    setIncluded(Object.fromEntries(chapters.map((chapter) => [chapter.id, chapter.included])));
    setKeywordsPt(formatKeywords(project.settings.info.keywordsPt));
    setKeywordsEn(formatKeywords(project.settings.info.keywordsEn));
    setSaving(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, project.id, initialTab]);

  const orderedChapters = useMemo(() => {
    const byId = new Map(chapters.map((chapter) => [chapter.id, chapter]));
    return order
      .map((id) => byId.get(id))
      .filter((chapter): chapter is ChapterSummary => Boolean(chapter));
  }, [chapters, order]);

  const updateInfo = (patch: Partial<AcademicInfo>) => {
    setDraft((current) => ({ ...current, info: { ...current.info, ...patch } }));
  };

  const updateAuthors = (authors: string[]) => updateInfo({ authors });

  const toggleElement = (key: keyof DocumentElements, value: boolean) => {
    setDraft((current) => ({
      ...current,
      elements: { ...current.elements, [key]: value },
    }));
  };

  const moveChapter = (targetId: string) => {
    if (!draggingId || draggingId === targetId) {
      setDraggingId(null);
      return;
    }
    const next = [...order];
    const from = next.indexOf(draggingId);
    const to = next.indexOf(targetId);
    if (from < 0 || to < 0) {
      setDraggingId(null);
      return;
    }
    const [moved] = next.splice(from, 1);
    if (!moved) return;
    next.splice(to, 0, moved);
    setOrder(next);
    setDraggingId(null);
  };

  const save = async () => {
    setSaving(true);
    try {
      const settingsToSave: DocumentSettings = {
        ...draft,
        info: {
          ...draft.info,
          keywordsPt: parseKeywords(keywordsPt),
          keywordsEn: parseKeywords(keywordsEn),
        },
      };
      await updateSettings.mutateAsync(settingsToSave);

      const orderChanged =
        order.length === chapters.length &&
        order.some((id, index) => id !== chapters[index]?.id);
      if (orderChanged) {
        await reorderChapters.mutateAsync(order);
      }

      const inclusionChanges = chapters.filter(
        (chapter) => included[chapter.id] !== chapter.included,
      );
      await Promise.all(
        inclusionChanges.map((chapter) =>
          updateChapter.mutateAsync({
            chapterId: chapter.id,
            body: { included: included[chapter.id] ?? chapter.included },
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

  const panelProps = (id: string) => ({
    role: 'tabpanel' as const,
    id: `settings-panel-${id}`,
    'aria-labelledby': `settings-${id}`,
    className: 'settings-panel',
  });

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Configurações do documento"
      description="Ajuste o modelo, a apresentação e os elementos do PDF."
      size="xl"
      className="settings-dialog"
      subheader={
        <Tabs
          items={TABS}
          active={tab}
          onChange={setTab}
          label="Configurações"
          idPrefix="settings"
        />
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
          <div className="template-grid" role="radiogroup" aria-label="Modelo do documento">
            {(Object.keys(TEMPLATE_LABELS) as TemplateId[]).map((template) => {
              const selected = draft.template === template;
              return (
                <button
                  key={template}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  className={['template-card', selected ? 'template-card--selected' : '']
                    .filter(Boolean)
                    .join(' ')}
                  onClick={() => setDraft((current) => ({ ...current, template }))}
                >
                  <span className="template-card__title">{TEMPLATE_LABELS[template]}</span>
                  <span className="template-card__description">
                    {TEMPLATE_DESCRIPTIONS[template]}
                  </span>
                  {selected ? <span className="template-card__check">Selecionado</span> : null}
                </button>
              );
            })}
          </div>
          <p className="settings-note">
            A troca de modelo não apaga o conteúdo dos capítulos. As opções de capa e sumário
            continuam disponíveis na aba Elementos.
          </p>
        </div>
      ) : null}

      {tab === 'informacoes' ? (
        <div {...panelProps('informacoes')}>
          <div className="settings-grid">
            <TextField
              label="Título do trabalho"
              value={draft.info.title}
              onChange={(event) => updateInfo({ title: event.target.value })}
            />
            <TextField
              label="Subtítulo"
              value={draft.info.subtitle}
              onChange={(event) => updateInfo({ subtitle: event.target.value })}
            />
          </div>

          <div className="settings-authors">
            <span className="field__label">Autores</span>
            {draft.info.authors.length === 0 ? (
              <p className="settings-note">Nenhum autor informado.</p>
            ) : (
              draft.info.authors.map((author, index) => (
                <div className="settings-authors__row" key={index}>
                  <TextField
                    label={`Autor ${index + 1}`}
                    value={author}
                    onChange={(event) => {
                      const authors = [...draft.info.authors];
                      authors[index] = event.target.value;
                      updateAuthors(authors);
                    }}
                  />
                  <IconButton
                    label={`Remover autor ${index + 1}`}
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      updateAuthors(draft.info.authors.filter((_, position) => position !== index))
                    }
                  >
                    <Trash2 size={15} />
                  </IconButton>
                </div>
              ))
            )}
            <Button
              variant="ghost"
              size="sm"
              iconLeft={<Plus size={15} />}
              onClick={() => updateAuthors([...draft.info.authors, ''])}
            >
              Adicionar autor
            </Button>
          </div>

          <div className="settings-grid">
            <TextField
              label="Orientador"
              value={draft.info.advisor}
              onChange={(event) => updateInfo({ advisor: event.target.value })}
            />
            <TextField
              label="Coorientador"
              value={draft.info.coAdvisor}
              onChange={(event) => updateInfo({ coAdvisor: event.target.value })}
            />
            <TextField
              label="Instituição"
              value={draft.info.institution}
              onChange={(event) => updateInfo({ institution: event.target.value })}
            />
            <TextField
              label="Faculdade"
              value={draft.info.faculty}
              onChange={(event) => updateInfo({ faculty: event.target.value })}
            />
            <TextField
              label="Programa ou curso"
              value={draft.info.program}
              onChange={(event) => updateInfo({ program: event.target.value })}
            />
            <TextField
              label="Cidade"
              value={draft.info.city}
              onChange={(event) => updateInfo({ city: event.target.value })}
            />
            <TextField
              label="Ano"
              value={draft.info.year}
              onChange={(event) => updateInfo({ year: event.target.value })}
            />
          </div>

          <TextArea
            label="Texto da folha de rosto (opcional)"
            rows={2}
            hint="Se ficar vazio, o Acadoc monta o texto a partir do modelo."
            value={draft.info.preamble}
            onChange={(event) => updateInfo({ preamble: event.target.value })}
          />
          <TextArea
            label="Resumo"
            rows={5}
            value={draft.info.abstractPt}
            onChange={(event) => updateInfo({ abstractPt: event.target.value })}
          />
          <TextField
            label="Palavras-chave"
            hint="Separe por vírgulas."
            value={keywordsPt}
            onChange={(event) => setKeywordsPt(event.target.value)}
          />
          <TextArea
            label="Abstract"
            rows={5}
            value={draft.info.abstractEn}
            onChange={(event) => updateInfo({ abstractEn: event.target.value })}
          />
          <TextField
            label="Keywords"
            hint="Separe por vírgulas."
            value={keywordsEn}
            onChange={(event) => setKeywordsEn(event.target.value)}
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
                checked={draft.elements[element.key]}
                onChange={(value) => toggleElement(element.key, value)}
              />
            ))}
          </div>
        </div>
      ) : null}

      {tab === 'arquivos' ? (
        <div {...panelProps('arquivos')}>
          <p className="settings-note">
            Arraste para mudar a ordem dos capítulos no PDF e escolha quais entram na compilação.
          </p>
          {orderedChapters.length === 0 ? (
            <p className="empty-note">Nenhum documento no projeto.</p>
          ) : (
            <ul className="settings-files" aria-label="Arquivos do documento">
              {orderedChapters.map((chapter) => (
                <li
                  key={chapter.id}
                  className={[
                    'settings-files__item',
                    draggingId === chapter.id ? 'settings-files__item--dragging' : '',
                  ]
                    .filter(Boolean)
                    .join(' ')}
                  draggable
                  onDragStart={(event) => {
                    setDraggingId(chapter.id);
                    event.dataTransfer.effectAllowed = 'move';
                    event.dataTransfer.setData('text/plain', chapter.id);
                  }}
                  onDragOver={(event) => event.preventDefault()}
                  onDrop={(event) => {
                    event.preventDefault();
                    moveChapter(chapter.id);
                  }}
                  onDragEnd={() => setDraggingId(null)}
                >
                  <GripVertical size={16} className="settings-files__grip" aria-hidden="true" />
                  <span className="settings-files__name">{chapter.title}</span>
                  <Toggle
                    label="Incluir no PDF"
                    checked={included[chapter.id] ?? chapter.included}
                    onChange={(value) =>
                      setIncluded((current) => ({ ...current, [chapter.id]: value }))
                    }
                  />
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : null}

      {tab === 'formatacao' ? (
        <div {...panelProps('formatacao')}>
          <div className="settings-grid">
            <Select
              label="Estilo de citação"
              value={draft.citationStyle}
              onChange={(event) =>
                setDraft((current) => ({
                  ...current,
                  citationStyle: event.target.value as DocumentSettings['citationStyle'],
                }))
              }
              options={[
                { value: 'abnt', label: 'ABNT' },
                { value: 'apa', label: 'APA' },
                { value: 'ieee', label: 'IEEE' },
              ]}
            />
            <Select
              label="Tamanho da fonte"
              value={String(draft.fontSize)}
              onChange={(event) =>
                setDraft((current) => ({
                  ...current,
                  fontSize: Number(event.target.value) as DocumentSettings['fontSize'],
                }))
              }
              options={[
                { value: '10', label: '10 pt' },
                { value: '11', label: '11 pt' },
                { value: '12', label: '12 pt' },
              ]}
            />
            <Select
              label="Espaçamento entre linhas"
              value={String(draft.lineSpacing)}
              onChange={(event) =>
                setDraft((current) => ({
                  ...current,
                  lineSpacing: Number(event.target.value) as DocumentSettings['lineSpacing'],
                }))
              }
              options={[
                { value: '1', label: 'Simples (1,0)' },
                { value: '1.5', label: 'Um e meio (1,5)' },
                { value: '2', label: 'Duplo (2,0)' },
              ]}
            />
            <Select
              label="Papel"
              value={draft.paper}
              onChange={(event) =>
                setDraft((current) => ({
                  ...current,
                  paper: event.target.value as DocumentSettings['paper'],
                }))
              }
              options={[
                { value: 'a4', label: 'A4 (210 × 297 mm)' },
                { value: 'letter', label: 'Carta (216 × 279 mm)' },
              ]}
            />
          </div>
          <p className="settings-note">
            Essas opções valem para todo o documento e são aplicadas na geração do PDF.
          </p>
        </div>
      ) : null}
    </Dialog>
  );
}
