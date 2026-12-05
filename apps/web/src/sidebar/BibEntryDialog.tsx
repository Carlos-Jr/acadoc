import { useEffect, useMemo, useState } from 'react';
import type { BibEntry, BibEntryInput, BibEntryType, CitationStyle } from '@editmytex/shared';
import { Button, Dialog, Select, TextArea, TextField } from '../ui';
import { BIB_TYPE_OPTIONS, bibFieldsFor } from '../lib/bib';
import { citationKey, slugify } from '../lib/labels';
import { formatReference } from './referenceFormat';
import { t } from '@editmytex/shared';

export interface BibEntryDialogProps {
  open: boolean;
  mode: 'create' | 'edit';
  entry?: BibEntry | null;
  /** Estilo do projeto, usado na pré-visualização da referência. */
  citationStyle?: CitationStyle;
  onClose: () => void;
  onSubmit: (input: BibEntryInput) => Promise<void>;
}

export function BibEntryDialog({
  open,
  mode,
  entry = null,
  citationStyle = 'abnt',
  onClose,
  onSubmit,
}: BibEntryDialogProps) {
  const [key, setKey] = useState('');
  const [type, setType] = useState<BibEntryType>('article');
  const [fields, setFields] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setKey(entry?.key ?? '');
    setType(entry?.type ?? 'article');
    setFields({ ...(entry?.fields ?? {}) });
    setError('');
    setSaving(false);
  }, [open, entry]);

  const definitions = useMemo(() => bibFieldsFor(type), [type]);
  const hasData = Boolean(fields.title?.trim() || fields.author?.trim());
  const preview = useMemo(
    () => (hasData ? formatReference({ type, fields }, citationStyle) : ''),
    [hasData, type, fields, citationStyle],
  );

  const suggestKey = () => {
    setKey(citationKey(fields.author ?? '', fields.year ?? '', fields.title ?? ''));
  };

  const setField = (name: string, value: string) => {
    setFields((current) => ({ ...current, [name]: value }));
  };

  const submit = async () => {
    setError('');
    const normalizedKey = slugify(key.replace(/\s+/g, ''));
    if (!normalizedKey) {
      setError(t('Informe uma chave de citação.'));
      return;
    }
    if (!fields.title?.trim()) {
      setError(t('Informe o título da referência.'));
      return;
    }
    setSaving(true);
    try {
      await onSubmit({ key: normalizedKey, type, fields });
    } catch (submitError) {
      setError(
        submitError instanceof Error
          ? submitError.message
          : t('Não foi possível salvar a referência.'),
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={mode === 'create' ? t('Adicionar referência') : t('Editar referência')}
      size="lg"
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={saving}>
            {t('Cancelar')}
          </Button>
          <Button variant="primary" onClick={submit} loading={saving}>
            {mode === 'create' ? t('Criar referência') : t('Salvar referência')}
          </Button>
        </>
      }
    >
      <div className="bib-form">
        <Select
          label={t('Tipo de referência')}
          value={type}
          onChange={(event) => setType(event.target.value as BibEntryType)}
          options={BIB_TYPE_OPTIONS}
        />

        <div className="bib-form__key">
          <TextField
            label={t('Chave de citação')}
            placeholder="vaswani2017"
            hint={t('Sem espaços ou acentos; deve ser única no projeto.')}
            value={key}
            onChange={(event) => setKey(event.target.value)}
          />
          <Button variant="outline" size="sm" onClick={suggestKey} className="bib-form__suggest">
            {t('Sugerir chave')}
          </Button>
        </div>

        <div className="bib-form__grid">
          {definitions.map((definition) =>
            definition.wide ? (
              <TextArea
                key={definition.name}
                label={definition.label}
                rows={definition.name === 'author' ? 2 : 3}
                placeholder={definition.placeholder}
                value={fields[definition.name] ?? ''}
                onChange={(event) => setField(definition.name, event.target.value)}
                className="bib-form__wide"
              />
            ) : (
              <TextField
                key={definition.name}
                label={definition.label}
                placeholder={definition.placeholder}
                value={fields[definition.name] ?? ''}
                onChange={(event) => setField(definition.name, event.target.value)}
              />
            ),
          )}
        </div>

        <div className="reference-preview" aria-label={t('Referência formatada')}>
          <span className="reference-preview__label">{t('Como sairá nas referências')}</span>
          <p className="reference-preview__text">
            {preview || t('Preencha os dados para ver a referência formatada.')}
          </p>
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
