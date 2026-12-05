import { useMemo, useRef, useState } from 'react';
import type { BibEntry, CitationStyle } from '@editmytex/shared';
import {
  Download,
  FileUp,
  Link2,
  MoreHorizontal,
  Paperclip,
  Pencil,
  Plus,
  Trash2,
} from 'lucide-react';
import { errorMessage } from '../api/client';
import { useUploadBibAttachment, useRemoveBibAttachment } from '../api/bibliography';
import { useBibliography, useCreateBibEntry, useDeleteBibEntry, useUpdateBibEntry } from '../api/hooks';
import { PanelLoading } from './PanelLoading';
import { citationLabel } from '../lib/citation';
import { bibTypeLabel } from '../lib/bib';
import {
  ConfirmDialog,
  IconButton,
  Menu,
  MenuItem,
  Popover,
  useToast,
} from '../ui';
import { DoiDialog } from '../dialogs/DoiDialog';
import { CITATION_DRAG_TYPE, openReader, requestInsert } from './events';
import { BibEntryDialog } from './BibEntryDialog';
import { ImportBibTeXDialog, exportBibtex } from './ImportBibTeXDialog';
import {
  PanelGroupLabel,
  PanelSearch,
  PanelSegmented,
  PanelSelect,
} from './PanelControls';
import { filterBibliography, groupByType, type BibFilter, type BibSort } from './panelFilters';
import { t } from '@editmytex/shared';

export interface BibliographyPanelProps {
  projectId: string;
  projectTitle: string;
  entries: BibEntry[];
  /** Chave BibTeX → citações no texto. */
  citationCounts: Map<string, number>;
  citationStyle: CitationStyle;
  canWrite: boolean;
}

const SORT_OPTIONS: Array<{ value: BibSort; label: string }> = [
  { value: 'author', label: t('Autor') },
  { value: 'year', label: t('Ano') },
  { value: 'recent', label: t('Recentes') },
];

const FILTER_OPTIONS: Array<{ value: BibFilter; label: string }> = [
  { value: 'all', label: t('Todas') },
  { value: 'cited', label: t('Citadas') },
  { value: 'uncited', label: t('Não citadas') },
];

/** Bibliografia: busca, filtros, uso, citação por clique/arrasto e PDF anexado. */
export function BibliographyPanel({
  projectId,
  projectTitle,
  entries,
  citationCounts,
  citationStyle,
  canWrite,
}: BibliographyPanelProps) {
  const createEntry = useCreateBibEntry(projectId);
  const updateEntry = useUpdateBibEntry(projectId);
  const deleteEntry = useDeleteBibEntry(projectId);
  const uploadAttachment = useUploadBibAttachment(projectId);
  const removeAttachment = useRemoveBibAttachment(projectId);
  const toast = useToast();

  const [query, setQuery] = useState('');
  const loading = useBibliography(projectId).isLoading;
  const [sort, setSort] = useState<BibSort>('author');
  const [filter, setFilter] = useState<BibFilter>('all');
  const [grouped, setGrouped] = useState(false);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<BibEntry | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [doiOpen, setDoiOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<BibEntry | null>(null);
  const [attachTarget, setAttachTarget] = useState<BibEntry | null>(null);
  const [exporting, setExporting] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const visible = useMemo(
    () => filterBibliography(entries, { query, sort, filter, citationCounts }),
    [entries, query, sort, filter, citationCounts],
  );

  const openCreate = () => {
    setEditing(null);
    setDialogOpen(true);
  };

  const openEdit = (entry: BibEntry) => {
    setEditing(entry);
    setDialogOpen(true);
  };

  const cite = (entry: BibEntry) => {
    requestInsert({
      type: 'citation',
      attrs: { keys: [entry.key], mode: 'parenthetical', locator: null },
    });
  };

  const handleExport = async () => {
    setExporting(true);
    try {
      await exportBibtex(projectId, projectTitle);
      toast.push(t('Arquivo .bib exportado.'));
    } catch (error) {
      toast.push(errorMessage(error, t('Não foi possível exportar as referências.')), 'error');
    } finally {
      setExporting(false);
    }
  };

  const pickAttachment = (entry: BibEntry) => {
    setAttachTarget(entry);
    fileRef.current?.click();
  };

  const sendAttachment = async (file: File) => {
    if (!attachTarget) return;
    try {
      await uploadAttachment.mutateAsync({ entryId: attachTarget.id, file });
      toast.push(t('PDF anexado à referência.'));
    } catch (error) {
      toast.push(errorMessage(error, t('Não foi possível anexar o PDF.')), 'error');
    } finally {
      setAttachTarget(null);
    }
  };

  const renderItem = (entry: BibEntry) => {
    const count = citationCounts.get(entry.key) ?? 0;
    const title = entry.fields.title?.trim() || entry.key;
    const optionsLabel = t('Opções da referência {key}', { key: entry.key });
    return (
      <li key={entry.id} className="panel-item bib-item">
        <button
          type="button"
          className="panel-item__main bib-item__main"
          aria-label={t('Citar {0}', { 0: citationLabel(entry) })}
          title={title}
          draggable
          onDragStart={(event) => {
            event.dataTransfer.effectAllowed = 'copy';
            event.dataTransfer.setData(CITATION_DRAG_TYPE, entry.key);
            event.dataTransfer.setData('text/plain', `[@${entry.key}]`);
          }}
          onClick={() => cite(entry)}
        >
          <span className="bib-item__body">
            <span className="bib-item__label">{citationLabel(entry)}</span>
            <span className="bib-item__title" title={title}>
              {title}
            </span>
            <span className="bib-item__meta">
              {count > 0 ? (
                <span className="bib-item__citations">{t('citada')} {count}{t('×')}</span>
              ) : null}
            </span>
          </span>
        </button>

        {entry.attachment ? (
          <button
            type="button"
            className="bib-item__clip"
            aria-label={t('Abrir PDF de {0}', { 0: citationLabel(entry) })}
            title={t('Abrir PDF anexado ({filename})', { filename: entry.attachment.filename })}
            onClick={() => openReader(entry.id)}
          >
            <Paperclip size={14} />
          </button>
        ) : null}

        <Popover
          align="end"
          ariaLabel={optionsLabel}
          trigger={(props) => (
            <IconButton label={optionsLabel} size="sm" {...props}>
              <MoreHorizontal size={17} />
            </IconButton>
          )}
        >
          {(close) => (
            <Menu label={optionsLabel}>
              {canWrite ? (
                <MenuItem
                  icon={<Pencil size={16} />}
                  onSelect={() => {
                    close();
                    openEdit(entry);
                  }}
                >
                  {t('Editar referência')}
                </MenuItem>
              ) : null}
              {canWrite ? (
                <MenuItem
                  icon={<FileUp size={16} />}
                  onSelect={() => {
                    close();
                    pickAttachment(entry);
                  }}
                >
                  {t('Anexar PDF')}
                </MenuItem>
              ) : null}
              {entry.attachment ? (
                <MenuItem
                  icon={<Paperclip size={16} />}
                  onSelect={() => {
                    close();
                    openReader(entry.id);
                  }}
                >
                  {t('Abrir PDF')}
                </MenuItem>
              ) : null}
              {canWrite && entry.attachment ? (
                <MenuItem
                  icon={<Trash2 size={16} />}
                  onSelect={() => {
                    close();
                    removeAttachment.mutate(entry.id, {
                      onSuccess: () => toast.push(t('PDF removido da referência.')),
                      onError: (error) => toast.push(errorMessage(error), 'error'),
                    });
                  }}
                >
                  {t('Remover PDF')}
                </MenuItem>
              ) : null}
              {canWrite ? (
                <MenuItem
                  icon={<Trash2 size={16} />}
                  danger
                  onSelect={() => {
                    close();
                    setDeleteTarget(entry);
                  }}
                >
                  {t('Excluir referência')}
                </MenuItem>
              ) : null}
            </Menu>
          )}
        </Popover>
      </li>
    );
  };

  return (
    <>
      <div className="panel-toolbar">
        <PanelSearch label={t('Buscar referências')} value={query} onChange={setQuery} />
        <Popover
          align="end"
          ariaLabel={t('Adicionar à bibliografia')}
          trigger={(props) => (
            <IconButton
              label={t('Adicionar referência')}
              size="sm"
              variant="outline"
              disabled={exporting}
              {...props}
            >
              <Plus size={17} />
            </IconButton>
          )}
        >
          {(close) => (
            <Menu label={t('Adicionar à bibliografia')} className="bibliography-menu">
              {canWrite ? (
                <MenuItem
                  icon={<Pencil size={16} />}
                  onSelect={() => {
                    close();
                    openCreate();
                  }}
                >
                  {t('Adicionar manualmente')}
                </MenuItem>
              ) : null}
              {canWrite ? (
                <MenuItem
                  icon={<Link2 size={16} />}
                  onSelect={() => {
                    close();
                    setDoiOpen(true);
                  }}
                >
                  {t('Adicionar por DOI')}
                </MenuItem>
              ) : null}
              {canWrite ? (
                <MenuItem
                  icon={<FileUp size={16} />}
                  onSelect={() => {
                    close();
                    setImportOpen(true);
                  }}
                >
                  {t('Importar BibTeX')}
                </MenuItem>
              ) : null}
              <MenuItem
                icon={<Download size={16} />}
                disabled={exporting || entries.length === 0}
                onSelect={() => {
                  close();
                  void handleExport();
                }}
              >
                {t('Exportar .bib')}
              </MenuItem>
            </Menu>
          )}
        </Popover>
      </div>

      <div className="panel-toolbar panel-toolbar--compact">
        <PanelSegmented label={t('Filtrar referências')} options={FILTER_OPTIONS} value={filter} onChange={setFilter} />
        <PanelSelect label={t('Ordenar referências')} options={SORT_OPTIONS} value={sort} onChange={setSort} />
      </div>

      <div className="panel-toolbar panel-toolbar--compact">
        <button
          type="button"
          className={['panel-chip', grouped ? 'panel-chip--active' : ''].filter(Boolean).join(' ')}
          aria-pressed={grouped}
          onClick={() => setGrouped((value) => !value)}
        >
          {t('Agrupar por tipo')}
        </button>
        <span className="panel-toolbar__title">
          {visible.length} {t('de')} {entries.length}
        </span>
      </div>

      <input
        ref={fileRef}
        type="file"
        accept="application/pdf"
        className="visually-hidden"
        aria-label={t('PDF da referência')}
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) void sendAttachment(file);
          event.target.value = '';
        }}
      />

      {loading && entries.length === 0 ? (
        <PanelLoading label={t('Carregando referências…')} />
      ) : entries.length === 0 ? (
        <p className="panel-empty">{t('Nenhuma referência ainda.')}</p>
      ) : visible.length === 0 ? (
        <p className="panel-empty">{t('Nenhuma referência encontrada.')}</p>
      ) : grouped ? (
        groupByType(visible).map((group) => (
          <section key={group.type} className="panel-section" aria-label={bibTypeLabel(group.type)}>
            <PanelGroupLabel count={group.entries.length}>
              {bibTypeLabel(group.type)}
            </PanelGroupLabel>
            <ul className="panel-list">{group.entries.map(renderItem)}</ul>
          </section>
        ))
      ) : (
        <ul className="panel-list" aria-label={t('Referências do projeto')}>
          {visible.map(renderItem)}
        </ul>
      )}

      <BibEntryDialog
        open={dialogOpen}
        mode={editing ? 'edit' : 'create'}
        entry={editing}
        citationStyle={citationStyle}
        onClose={() => setDialogOpen(false)}
        onSubmit={async (input) => {
          if (editing) {
            await updateEntry.mutateAsync({ entryId: editing.id, body: input });
            toast.push(t('Referência atualizada.'));
          } else {
            await createEntry.mutateAsync(input);
            toast.push(t('Referência adicionada.'));
          }
          setDialogOpen(false);
        }}
      />

      <ImportBibTeXDialog open={importOpen} projectId={projectId} onClose={() => setImportOpen(false)} />

      <DoiDialog
        open={doiOpen}
        projectId={projectId}
        entries={entries}
        citationStyle={citationStyle}
        onClose={() => setDoiOpen(false)}
      />

      <ConfirmDialog
        open={deleteTarget !== null}
        title={t('Excluir referência')}
        message={t('A referência “{0}” será excluída. Citações no texto que usam essa chave aparecerão como não encontradas.', { 0: deleteTarget ? citationLabel(deleteTarget) : '' })}
        confirmLabel={t('Excluir referência')}
        danger
        loading={deleteEntry.isPending}
        onConfirm={() => {
          if (!deleteTarget) return;
          deleteEntry.mutate(deleteTarget.id, {
            onSuccess: () => {
              toast.push(t('Referência excluída.'));
              setDeleteTarget(null);
            },
            onError: (error) => toast.push(errorMessage(error), 'error'),
          });
        }}
        onClose={() => setDeleteTarget(null)}
      />
    </>
  );
}
