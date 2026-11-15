import { useState } from 'react';
import type { Editor } from '@tiptap/core';
import type { BibEntry } from '@acadoc/shared';
import {
  BookOpen,
  Download,
  FileUp,
  MoreHorizontal,
  Pencil,
  Plus,
  Trash2,
} from 'lucide-react';
import { errorMessage } from '../api/client';
import {
  useCreateBibEntry,
  useDeleteBibEntry,
  useUpdateBibEntry,
} from '../api/hooks';
import { insertCitation } from '../editor/insert';
import { citationLabel } from '../lib/citation';
import {
  ConfirmDialog,
  IconButton,
  Menu,
  MenuItem,
  Popover,
  useToast,
} from '../ui';
import { BibEntryDialog } from './BibEntryDialog';
import { ImportBibTeXDialog, exportBibtex } from './ImportBibTeXDialog';
import { SidebarSection } from './SidebarSection';

export interface BibliographyPanelProps {
  projectId: string;
  projectTitle: string;
  entries: BibEntry[];
  editor: Editor | null;
}

export function BibliographyPanel({
  projectId,
  projectTitle,
  entries,
  editor,
}: BibliographyPanelProps) {
  const createEntry = useCreateBibEntry(projectId);
  const updateEntry = useUpdateBibEntry(projectId);
  const deleteEntry = useDeleteBibEntry(projectId);
  const toast = useToast();

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<BibEntry | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<BibEntry | null>(null);
  const [exporting, setExporting] = useState(false);

  const openCreate = () => {
    setEditing(null);
    setDialogOpen(true);
  };

  const openEdit = (entry: BibEntry) => {
    setEditing(entry);
    setDialogOpen(true);
  };

  const handleExport = async () => {
    setExporting(true);
    try {
      await exportBibtex(projectId, projectTitle);
      toast.push('Arquivo .bib exportado.');
    } catch (error) {
      toast.push(errorMessage(error, 'Não foi possível exportar as referências.'), 'error');
    } finally {
      setExporting(false);
    }
  };

  return (
    <>
      <SidebarSection
        title="Bibliografia"
        icon={<BookOpen size={20} />}
        action={
          <Popover
            align="end"
            ariaLabel="Adicionar à bibliografia"
            trigger={(props) => (
              <IconButton
                label="Adicionar referência"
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
              <Menu label="Adicionar à bibliografia" className="bibliography-menu">
                <MenuItem
                  icon={<Pencil size={16} />}
                  onSelect={() => {
                    close();
                    openCreate();
                  }}
                >
                  Adicionar manualmente
                </MenuItem>
                <MenuItem
                  icon={<FileUp size={16} />}
                  onSelect={() => {
                    close();
                    setImportOpen(true);
                  }}
                >
                  Importar BibTeX
                </MenuItem>
                <MenuItem
                  icon={<Download size={16} />}
                  disabled={exporting || entries.length === 0}
                  onSelect={() => {
                    close();
                    void handleExport();
                  }}
                >
                  Exportar .bib
                </MenuItem>
              </Menu>
            )}
          </Popover>
        }
      >
        {entries.length === 0 ? (
          <p className="sidebar-empty">Nenhuma referência ainda.</p>
        ) : (
          <ul className="sidebar-list" aria-label="Referências do projeto">
            {entries.map((entry, index) => (
              <li key={entry.id} className="sidebar-item">
                <button
                  type="button"
                  className="sidebar-item__main"
                  aria-label={`Citar ${citationLabel(entry)}`}
                  title={entry.fields.title ?? entry.key}
                  disabled={!editor}
                  onClick={() => {
                    if (!editor) return;
                    insertCitation(editor, {
                      keys: [entry.key],
                      mode: 'parenthetical',
                      locator: null,
                    });
                  }}
                >
                  <BookOpen size={17} aria-hidden="true" />
                  <span className="sidebar-item__label">{citationLabel(entry)}</span>
                </button>
                <Popover
                  align="end"
                  ariaLabel={`Opções da referência ${index + 1}`}
                  trigger={(props) => (
                    <IconButton
                      label={`Opções da referência ${index + 1}`}
                      size="sm"
                      {...props}
                    >
                      <MoreHorizontal size={17} />
                    </IconButton>
                  )}
                >
                  {(close) => (
                    <Menu label={`Opções da referência ${index + 1}`}>
                      <MenuItem
                        icon={<Pencil size={16} />}
                        onSelect={() => {
                          close();
                          openEdit(entry);
                        }}
                      >
                        Editar referência
                      </MenuItem>
                      <MenuItem
                        icon={<Trash2 size={16} />}
                        danger
                        onSelect={() => {
                          close();
                          setDeleteTarget(entry);
                        }}
                      >
                        Excluir referência
                      </MenuItem>
                    </Menu>
                  )}
                </Popover>
              </li>
            ))}
          </ul>
        )}
      </SidebarSection>

      <BibEntryDialog
        open={dialogOpen}
        mode={editing ? 'edit' : 'create'}
        entry={editing}
        onClose={() => setDialogOpen(false)}
        onSubmit={async (input) => {
          if (editing) {
            await updateEntry.mutateAsync({ entryId: editing.id, body: input });
            toast.push('Referência atualizada.');
          } else {
            await createEntry.mutateAsync(input);
            toast.push('Referência adicionada.');
          }
          setDialogOpen(false);
        }}
      />

      <ImportBibTeXDialog open={importOpen} projectId={projectId} onClose={() => setImportOpen(false)} />

      <ConfirmDialog
        open={deleteTarget !== null}
        title="Excluir referência"
        message={`A referência “${deleteTarget ? citationLabel(deleteTarget) : ''}” será excluída. Citações no texto que usam essa chave aparecerão como não encontradas.`}
        confirmLabel="Excluir referência"
        danger
        loading={deleteEntry.isPending}
        onConfirm={() => {
          if (!deleteTarget) return;
          deleteEntry.mutate(deleteTarget.id, {
            onSuccess: () => {
              toast.push('Referência excluída.');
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
