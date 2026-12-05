import { useMemo, useState } from 'react';
import type { Acronym } from '@editmytex/shared';
import { ALargeSmall, MoreHorizontal, Pencil, Plus, Trash2, TriangleAlert } from 'lucide-react';
import { errorMessage } from '../api/client';
import { PanelLoading } from './PanelLoading';
import {
  useAcronyms,
  useCreateAcronym,
  useDeleteAcronym,
  useUpdateAcronym,
} from '../api/acronyms';
import {
  Button,
  ConfirmDialog,
  Dialog,
  IconButton,
  Menu,
  MenuItem,
  Popover,
  TextField,
  useToast,
} from '../ui';
import { requestInsert } from './events';
import { filterAcronyms } from './panelFilters';
import { PanelSearch } from './PanelControls';
import { t } from '@editmytex/shared';

export interface AcronymsPanelProps {
  projectId: string;
  /** Acronym.key → nós `acronym` no texto. */
  usage: Map<string, number>;
  canWrite: boolean;
}

function usageLabel(count: number): string | null {
  if (count <= 0) return null;
  return count === 1 ? t('1 uso') : `${count} usos`;
}

/** Siglas: busca, edição, uso no documento e inserção no texto. */
export function AcronymsPanel({ projectId, usage, canWrite }: AcronymsPanelProps) {
  const acronymsQuery = useAcronyms(projectId);
  const createAcronym = useCreateAcronym(projectId);
  const updateAcronym = useUpdateAcronym(projectId);
  const deleteAcronym = useDeleteAcronym(projectId);
  const toast = useToast();

  const [query, setQuery] = useState('');
  const [editing, setEditing] = useState<Acronym | 'new' | null>(null);
  const [key, setKey] = useState('');
  const [long, setLong] = useState('');
  const [error, setError] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<Acronym | null>(null);

  const acronyms = acronymsQuery.data ?? [];
  const visible = useMemo(() => filterAcronyms(acronyms, query), [acronyms, query]);
  const unused = useMemo(
    () => acronyms.filter((acronym) => (usage.get(acronym.key) ?? 0) === 0),
    [acronyms, usage],
  );

  const openCreate = () => {
    setEditing('new');
    setKey('');
    setLong('');
    setError('');
  };

  const openEdit = (acronym: Acronym) => {
    setEditing(acronym);
    setKey(acronym.key);
    setLong(acronym.long);
    setError('');
  };

  const submit = () => {
    const trimmedKey = key.trim();
    const trimmedLong = long.trim();
    if (!trimmedKey) {
      setError(t('Informe a sigla.'));
      return;
    }
    if (!trimmedLong) {
      setError(t('Informe a forma por extenso.'));
      return;
    }
    const payload = { key: trimmedKey, long: trimmedLong };
    if (editing === 'new') {
      createAcronym.mutate(payload, {
        onSuccess: () => {
          toast.push(t('Sigla adicionada.'));
          setEditing(null);
        },
        onError: (mutationError) => setError(errorMessage(mutationError)),
      });
      return;
    }
    if (!editing) return;
    updateAcronym.mutate(
      { id: editing.id, body: payload },
      {
        onSuccess: () => {
          toast.push(t('Sigla atualizada.'));
          setEditing(null);
        },
        onError: (mutationError) => setError(errorMessage(mutationError)),
      },
    );
  };

  const insert = (acronym: Acronym) => {
    requestInsert({ type: 'acronym', attrs: { key: acronym.key } });
  };

  return (
    <>
      <div className="panel-toolbar">
        <PanelSearch label={t('Buscar siglas')} value={query} onChange={setQuery} />
        {canWrite ? (
          <IconButton label={t('Adicionar sigla')} size="sm" variant="outline" onClick={openCreate}>
            <Plus size={17} />
          </IconButton>
        ) : null}
      </div>

      {unused.length > 0 ? (
        <p className="panel-warning" role="status">
          <TriangleAlert size={15} aria-hidden="true" />
          {unused.length === 1
            ? t('1 sigla não aparece no texto.')
            : t('{length} siglas não aparecem no texto.', { length: unused.length })}
        </p>
      ) : null}

      {acronymsQuery.isLoading ? (
        <PanelLoading label={t('Carregando siglas…')} />
      ) : acronyms.length === 0 ? (
        <p className="panel-empty">{t('Nenhuma sigla cadastrada.')}</p>
      ) : visible.length === 0 ? (
        <p className="panel-empty">{t('Nenhuma sigla encontrada.')}</p>
      ) : (
        <ul className="panel-list" aria-label={t('Siglas do projeto')}>
          {visible.map((acronym) => {
            const count = usage.get(acronym.key) ?? 0;
            const usageText = usageLabel(count);
            const optionsLabel = t('Opções da sigla {key}', { key: acronym.key });
            return (
              <li key={acronym.id} className="panel-item acronym-item">
                <button
                  type="button"
                  className="panel-item__main acronym-item__main"
                  aria-label={t('Inserir sigla {key}', { key: acronym.key })}
                  title={usageText ? `${acronym.long} — ${usageText}` : acronym.long}
                  onClick={() => insert(acronym)}
                >
                  <span className="acronym-item__key">{acronym.key}</span>
                  <span className="acronym-item__body">
                    <span className="acronym-item__long">{acronym.long}</span>
                    {usageText ? (
                      <span className="image-usage image-usage--used">{usageText}</span>
                    ) : null}
                  </span>
                </button>
                {canWrite ? (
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
                        <MenuItem
                          icon={<Pencil size={16} />}
                          onSelect={() => {
                            close();
                            openEdit(acronym);
                          }}
                        >
                          {t('Editar sigla')}
                        </MenuItem>
                        <MenuItem
                          icon={<Trash2 size={16} />}
                          danger
                          onSelect={() => {
                            close();
                            setDeleteTarget(acronym);
                          }}
                        >
                          {t('Excluir sigla')}
                        </MenuItem>
                      </Menu>
                    )}
                  </Popover>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}

      <p className="panel-hint">
        <ALargeSmall size={14} aria-hidden="true" />
        {t('Clique numa sigla para inseri-la na posição do cursor. A primeira ocorrência no texto é expandida automaticamente.')}
      </p>

      <Dialog
        open={editing !== null}
        onClose={() => setEditing(null)}
        title={editing === 'new' ? t('Adicionar sigla') : t('Editar sigla')}
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setEditing(null)}>
              {t('Cancelar')}
            </Button>
            <Button
              variant="primary"
              onClick={submit}
              loading={createAcronym.isPending || updateAcronym.isPending}
            >
              {t('Salvar sigla')}
            </Button>
          </>
        }
      >
        <div className="panel-dialog-form">
          <TextField
            label={t('Sigla')}
            placeholder={t('Ex.: LLM')}
            autoFocus
            value={key}
            onChange={(event) => setKey(event.target.value)}
          />
          <TextField
            label={t('Forma por extenso')}
            placeholder={t('Ex.: Large Language Model')}
            value={long}
            onChange={(event) => setLong(event.target.value)}
            error={error || undefined}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
              event.preventDefault();
              submit();
            }
            }}
          />
        </div>
      </Dialog>

      <ConfirmDialog
        open={deleteTarget !== null}
        title={t('Excluir sigla')}
        message={t('A sigla “{0}” será excluída. As ocorrências no texto aparecerão como sigla não cadastrada.', { 0: deleteTarget?.key ?? '' })}
        confirmLabel={t('Excluir sigla')}
        danger
        loading={deleteAcronym.isPending}
        onConfirm={() => {
          if (!deleteTarget) return;
          deleteAcronym.mutate(deleteTarget.id, {
            onSuccess: () => {
              toast.push(t('Sigla excluída.'));
              setDeleteTarget(null);
            },
            onError: (mutationError) => toast.push(errorMessage(mutationError), 'error'),
          });
        }}
        onClose={() => setDeleteTarget(null)}
      />
    </>
  );
}
