import { useEffect, useMemo, useState } from 'react';
import type { BibEntry, CitationStyle } from '@editmytex/shared';
import { Search, Trash2 } from 'lucide-react';
import { Button, Dialog, TextField } from '../ui';
import {
  citationDisplay,
  citationLabel,
  type CitationMode,
} from '../lib/citation';
import { t } from '@editmytex/shared';

export interface CitationValue {
  keys: string[];
  mode: CitationMode;
  locator: string | null;
}

export interface CitationDialogProps {
  open: boolean;
  mode: 'insert' | 'edit';
  entries: BibEntry[];
  citationStyle?: CitationStyle;
  citationNumbers?: Map<string, number>;
  initialKeys?: string[];
  initialCitationMode?: CitationMode;
  initialLocator?: string | null;
  onClose: () => void;
  onSubmit: (value: CitationValue) => void;
  onDelete?: () => void;
}

export function CitationDialog({
  open,
  mode,
  entries,
  citationStyle = 'abnt',
  citationNumbers,
  initialKeys = [],
  initialCitationMode = 'parenthetical',
  initialLocator = null,
  onClose,
  onSubmit,
  onDelete,
}: CitationDialogProps) {
  const [keys, setKeys] = useState<string[]>(initialKeys);
  const [citationMode, setCitationMode] = useState<CitationMode>(initialCitationMode);
  const [locator, setLocator] = useState(initialLocator ?? '');
  const [search, setSearch] = useState('');
  const [error, setError] = useState('');
  const initialKeysSignature = initialKeys.join('\u0000');

  useEffect(() => {
    if (!open) return;
    setKeys(initialKeys);
    setCitationMode(initialCitationMode);
    setLocator(initialLocator ?? '');
    setSearch('');
    setError('');
    // A assinatura evita reiniciar o formulário por causa da nova referência de array
    // a cada render, mantendo o comportamento de reinício ao abrir o diálogo.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialKeysSignature, initialCitationMode, initialLocator]);

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return entries;
    return entries.filter((entry) => {
      const haystack = [
        entry.key,
        citationLabel(entry),
        entry.fields.title ?? '',
        entry.fields.author ?? '',
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(term);
    });
  }, [entries, search]);

  const toggleKey = (key: string) => {
    setError('');
    setKeys((current) =>
      current.includes(key) ? current.filter((item) => item !== key) : [...current, key],
    );
  };

  const preview = citationDisplay(
    keys,
    entries,
    citationMode,
    locator,
    citationStyle,
    citationNumbers,
  );
  const hasSelection = keys.length > 0;
  // Exemplo de cada forma com as referências escolhidas (ou um exemplo genérico).
  const example = (form: 'parenthetical' | 'narrative') =>
    hasSelection
      ? citationDisplay(keys, entries, form, locator, citationStyle, citationNumbers).text
      : form === 'parenthetical'
        ? t('(Autor, ano)')
        : t('Autor (ano)');

  const submit = () => {
    if (!hasSelection) {
      setError(t('Selecione pelo menos uma referência.'));
      return;
    }
    onSubmit({ keys, mode: citationMode, locator: locator.trim() || null });
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={mode === 'insert' ? t('Inserir citação') : t('Editar citação')}
      size="md"
      footer={
        <div className="dialog__footer-row">
          {onDelete ? (
            <Button variant="danger" iconLeft={<Trash2 size={16} />} onClick={onDelete}>
              {t('Remover citação')}
            </Button>
          ) : null}
          <div className="dialog__footer-actions">
            <Button variant="ghost" onClick={onClose}>
              {t('Cancelar')}
            </Button>
            <Button
              variant="primary"
              onClick={submit}
              disabled={!hasSelection}
              title={hasSelection ? undefined : t('Selecione pelo menos uma referência')}
            >
              {mode === 'insert' ? t('Inserir citação') : t('Salvar citação')}
            </Button>
          </div>
        </div>
      }
    >
      <div className="citation-dialog">
        <div className="citation-dialog__search">
          <Search size={16} aria-hidden="true" />
          <input
            className="citation-dialog__search-input"
            placeholder={t('Buscar por autor, título ou chave')}
            aria-label={t('Buscar referência')}
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </div>

        {entries.length === 0 ? (
          <p className="empty-note">
            {t('Nenhuma referência cadastrada. Adicione uma referência na seção Bibliografia.')}
          </p>
        ) : filtered.length === 0 ? (
          <p className="empty-note">{t('Nenhuma referência encontrada para “')}{search}”.</p>
        ) : (
          <div className="citation-list" role="group" aria-label={t('Referências disponíveis')}>
            {filtered.map((entry) => {
              const checked = keys.includes(entry.key);
              return (
                <label
                  key={entry.id}
                  className={['citation-option', checked ? 'citation-option--selected' : '']
                    .filter(Boolean)
                    .join(' ')}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleKey(entry.key)}
                  />
                  <span className="citation-option__text">
                    <span className="citation-option__label">{citationLabel(entry)}</span>
                    <span className="citation-option__meta">
                      {entry.fields.title ?? entry.key}
                    </span>
                  </span>
                </label>
              );
            })}
          </div>
        )}

        <div className="citation-dialog__row">
          <div className="segmented" role="radiogroup" aria-label={t('Modo da citação')}>
            <button
              type="button"
              role="radio"
              aria-checked={citationMode === 'parenthetical'}
              className={citationMode === 'parenthetical' ? 'segmented__item--active' : undefined}
              onClick={() => setCitationMode('parenthetical')}
              aria-label={t('Entre parênteses')}
            >
              {t('Entre parênteses:')} <span className="citation-dialog__example">{example('parenthetical')}</span>
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={citationMode === 'narrative'}
              className={citationMode === 'narrative' ? 'segmented__item--active' : undefined}
              onClick={() => setCitationMode('narrative')}
              aria-label={t('No texto')}
              title={t('Citação direta no texto, ex.: “Segundo Silva (2024)”')}
            >
              {t('No texto:')} <span className="citation-dialog__example">{example('narrative')}</span>
            </button>
          </div>
        </div>

        <TextField
          label={t('Página ou localização (opcional)')}
          placeholder={t('p. 10')}
          value={locator}
          onChange={(event) => setLocator(event.target.value)}
        />

        <div className="citation-preview" aria-live="polite">
          <span className="citation-preview__label">{t('Pré-visualização')}</span>
          {hasSelection ? (
            <span className="citation-chip citation-chip--preview">{preview.text}</span>
          ) : (
            <span className="citation-preview__empty">{t('Nenhuma referência selecionada')}</span>
          )}
          {preview.missingKeys.length > 0 ? (
            <span className="citation-preview__warning">
              {t('Chave não encontrada:')} {preview.missingKeys.join(', ')}
            </span>
          ) : null}
        </div>

        {error ? (
          <p className="field__error" role="alert">
            {error}
          </p>
        ) : null}
      </div>
    </Dialog>
  );
}
