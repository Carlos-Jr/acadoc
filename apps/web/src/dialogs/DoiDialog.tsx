import { useEffect, useMemo, useState } from 'react';
import type { BibEntry, BibEntryInput, BibEntryType, CitationStyle } from '@editmytex/shared';
import { Link2, Plus, TriangleAlert } from 'lucide-react';
import { errorMessage } from '../api/client';
import { bibliographyApi } from '../api/bibliography';
import { useCreateBibEntry } from '../api/hooks';
import { BIB_TYPE_OPTIONS } from '../lib/bib';
import { citationKey, slugify } from '../lib/labels';
import {
  Button,
  Dialog,
  Select,
  TextArea,
  TextField,
  useToast,
} from '../ui';
import { formatReference } from '../sidebar/referenceFormat';
import { t } from '@editmytex/shared';

export interface DoiDialogProps {
  open: boolean;
  projectId: string;
  /** Referências já salvas (para avisar sobre DOIs repetidos). */
  entries: BibEntry[];
  citationStyle: CitationStyle;
  onClose: () => void;
  onSaved?: () => void;
}

type DoiStatus = 'loading' | 'ready' | 'error' | 'duplicate';

interface DoiResult {
  doi: string;
  status: DoiStatus;
  entry: BibEntryInput | null;
  message?: string;
}

const DOI_FIELDS: Array<{ name: string; label: string; wide?: boolean; placeholder?: string }> = [
  { name: 'title', label: t('Título'), wide: true },
  { name: 'author', label: t('Autores'), wide: true, placeholder: t('Sobrenome, Nome and Sobrenome, Nome') },
  { name: 'journal', label: t('Periódico'), wide: true },
  { name: 'booktitle', label: t('Evento / livro'), wide: true },
  { name: 'volume', label: t('Volume') },
  { name: 'number', label: t('Número') },
  { name: 'pages', label: t('Páginas'), placeholder: '10--20' },
  { name: 'publisher', label: t('Editora') },
  { name: 'year', label: t('Ano') },
  { name: 'doi', label: 'DOI', wide: true },
];

/** Remove prefixos de URL e normaliza a caixa do DOI. */
export function normalizeDoi(value: string): string {
  return value
    .trim()
    .replace(/^doi:\s*/i, '')
    .replace(/^https?:\/\/(dx\.)?doi\.org\//i, '')
    .trim();
}

/** Chave de citação livre entre as já usadas. */
export function uniqueCitationKey(base: string, used: Set<string>): string {
  const normalized = slugify(base) || 'referencia';
  if (!used.has(normalized)) {
    used.add(normalized);
    return normalized;
  }
  for (let index = 0; index < 26; index += 1) {
    const candidate = `${normalized}${String.fromCharCode(97 + index)}`;
    if (!used.has(candidate)) {
      used.add(candidate);
      return candidate;
    }
  }
  const fallback = `${normalized}${Date.now()}`;
  used.add(fallback);
  return fallback;
}

function entryDoi(entry: { fields: Record<string, string> }): string {
  return normalizeDoi(entry.fields.doi ?? '').toLowerCase();
}

/** Diálogo de DOI: busca (um ou vários), pré-visualização editável e inclusão. */
export function DoiDialog({
  open,
  projectId,
  entries,
  citationStyle,
  onClose,
  onSaved,
}: DoiDialogProps) {
  const createEntry = useCreateBibEntry(projectId);
  const toast = useToast();

  const [value, setValue] = useState('');
  const [results, setResults] = useState<DoiResult[]>([]);
  const [selected, setSelected] = useState(0);
  const [draft, setDraft] = useState<BibEntryInput | null>(null);
  const [error, setError] = useState('');
  const [searching, setSearching] = useState(false);
  const [saving, setSaving] = useState(false);

  const existingDois = useMemo(
    () => new Set(entries.map((entry) => entryDoi(entry)).filter(Boolean)),
    [entries],
  );

  useEffect(() => {
    if (!open) return;
    setValue('');
    setResults([]);
    setSelected(0);
    setDraft(null);
    setError('');
    setSearching(false);
    setSaving(false);
  }, [open]);

  const current = results[selected] ?? null;

  useEffect(() => {
    setDraft(current?.entry ? { ...current.entry, fields: { ...current.entry.fields } } : null);
  }, [current]);

  const readyResults = results.filter((result) => result.status === 'ready');

  const lookup = async () => {
    const list = value
      .split(/\r?\n/)
      .map(normalizeDoi)
      .filter(Boolean);
    const unique = [...new Set(list)];
    if (unique.length === 0) {
      setError(t('Informe ao menos um DOI.'));
      return;
    }

    setError('');
    setSearching(true);
    setResults(unique.map((doi) => ({ doi, status: 'loading', entry: null })));
    setSelected(0);

    const fetched: DoiResult[] = [];
    for (const doi of unique) {
      if (existingDois.has(doi.toLowerCase())) {
        fetched.push({
          doi,
          status: 'duplicate',
          entry: null,
          message: t('Este DOI já está na bibliografia.'),
        });
        continue;
      }
      try {
        const entry = await bibliographyApi.lookupDoi(projectId, doi).then((result) => result.entry);
        fetched.push({ doi, status: 'ready', entry });
      } catch (lookupError) {
        fetched.push({
          doi,
          status: 'error',
          entry: null,
          message: errorMessage(lookupError, t('Não foi possível consultar este DOI.')),
        });
      }
      setResults([...fetched, ...unique.slice(fetched.length).map((pending) => ({ doi: pending, status: 'loading' as const, entry: null }))]);
    }

    setResults(fetched);
    setSearching(false);
    const firstReady = fetched.findIndex((result) => result.status === 'ready');
    setSelected(firstReady >= 0 ? firstReady : 0);
    if (fetched.every((result) => result.status !== 'ready')) {
      setError(t('Nenhum DOI pôde ser consultado. Confira os códigos e tente novamente.'));
    }
  };

  const setField = (name: string, fieldValue: string) => {
    setDraft((current) =>
      current ? { ...current, fields: { ...current.fields, [name]: fieldValue } } : current,
    );
  };

  const preview = draft ? formatReference(draft, citationStyle) : '';

  const save = async () => {
    const used = new Set(entries.map((entry) => entry.key));
    const toSave = results
      .map((result, index) =>
        result.status === 'ready' && result.entry
          ? index === selected && draft
            ? draft
            : result.entry
          : null,
      )
      .filter((entry): entry is BibEntryInput => Boolean(entry));

    if (toSave.length === 0) {
      setError(t('Não há referências prontas para adicionar.'));
      return;
    }

    setSaving(true);
    setError('');
    try {
      for (const entry of toSave) {
        const key = uniqueCitationKey(
          entry.key || citationKey(entry.fields.author ?? '', entry.fields.year ?? '', entry.fields.title ?? ''),
          used,
        );
        await createEntry.mutateAsync({ ...entry, key });
      }
      toast.push(
        toSave.length === 1 ? t('Referência adicionada.') : t('{length} referências adicionadas.', { length: toSave.length }),
      );
      onSaved?.();
      onClose();
    } catch (saveError) {
      setError(errorMessage(saveError, t('Não foi possível salvar as referências.')));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={t('Adicionar por DOI')}
      info={t('Cole um DOI por linha. O editMytex consulta o Crossref e mostra os dados antes de salvar.')}
      size="lg"
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={saving}>
            {t('Cancelar')}
          </Button>
          <Button
            variant="primary"
            onClick={() => void save()}
            loading={saving}
            disabled={readyResults.length === 0}
          >
            {readyResults.length > 1
              ? t('Adicionar {length} referências', { length: readyResults.length })
              : t('Adicionar à bibliografia')}
          </Button>
        </>
      }
    >
      <div className="doi-dialog">
        <TextArea
          label="DOI"
          rows={3}
          placeholder={t('10.1145/3292500.3330701\nhttps://doi.org/10.1000/xyz123')}
          value={value}
          onChange={(event) => setValue(event.target.value)}
          hint={t('Um DOI por linha; links doi.org também são aceitos.')}
        />
        <div className="doi-dialog__lookup">
          <Button
            variant="outline"
            iconLeft={<Link2 size={16} />}
            onClick={() => void lookup()}
            loading={searching}
          >
            {t('Buscar DOI')}
          </Button>
        </div>

        {error ? (
          <p className="field__error" role="alert">
            {error}
          </p>
        ) : null}

        {results.length > 0 ? (
          <ul className="doi-results" aria-label={t('Resultados da busca por DOI')}>
            {results.map((result, index) => (
              <li key={result.doi} className="doi-result">
                <button
                  type="button"
                  className={[
                    'doi-result__main',
                    index === selected ? 'doi-result__main--active' : '',
                  ]
                    .filter(Boolean)
                    .join(' ')}
                  onClick={() => setSelected(index)}
                  disabled={result.status !== 'ready'}
                >
                  <span className="doi-result__doi">{result.doi}</span>
                  <span className={`doi-status doi-status--${result.status}`}>
                    {result.status === 'loading'
                      ? t('Consultando…')
                      : result.status === 'ready'
                        ? (result.entry?.fields.title ?? t('Pronto'))
                        : (result.message ?? t('Não encontrado'))}
                  </span>
                </button>
                {result.status === 'duplicate' || result.status === 'error' ? (
                  <span className="doi-result__warn" title={result.message}>
                    <TriangleAlert size={15} aria-hidden="true" />
                  </span>
                ) : null}
              </li>
            ))}
          </ul>
        ) : null}

        {draft ? (
          <div className="doi-preview">
            <h3 className="doi-preview__title">{t('Pré-visualização')}</h3>
            <Select
              label={t('Tipo de referência')}
              value={draft.type}
              options={BIB_TYPE_OPTIONS}
              onChange={(event) =>
                setDraft({ ...draft, type: event.target.value as BibEntryType })
              }
            />
            <div className="bib-form__grid">
              {DOI_FIELDS.map((field) => (
                <TextField
                  key={field.name}
                  label={field.label}
                  placeholder={field.placeholder}
                  className={field.wide ? 'bib-form__wide' : undefined}
                  value={draft.fields[field.name] ?? ''}
                  onChange={(event) => setField(field.name, event.target.value)}
                />
              ))}
            </div>

            <div className="reference-preview" aria-label={t('Referência formatada')}>
              <span className="reference-preview__label">{t('Como sairá nas referências')}</span>
              <p className="reference-preview__text">{preview}</p>
            </div>
          </div>
        ) : null}

        {readyResults.length === 0 && results.length > 0 && !searching ? (
          <p className="panel-empty">
            <Plus size={14} aria-hidden="true" /> {t('Nenhuma referência pronta para adicionar.')}
          </p>
        ) : null}
      </div>
    </Dialog>
  );
}
