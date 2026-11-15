import { useEffect, useMemo, useState } from 'react';
import type { BibEntry, BibEntryInput, BibEntryType } from '@acadoc/shared';
import { Button, Dialog, Select, TextArea, TextField } from '../ui';
import { BIB_TYPE_OPTIONS, bibFieldsFor } from '../lib/bib';
import { citationKey, slugify } from '../lib/labels';

export interface BibEntryDialogProps {
  open: boolean;
  mode: 'create' | 'edit';
  entry?: BibEntry | null;
  onClose: () => void;
  onSubmit: (input: BibEntryInput) => Promise<void>;
}

export function BibEntryDialog({ open, mode, entry = null, onClose, onSubmit }: BibEntryDialogProps) {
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
      setError('Informe uma chave de citação.');
      return;
    }
    if (!fields.title?.trim()) {
      setError('Informe o título da referência.');
      return;
    }
    setSaving(true);
    try {
      await onSubmit({ key: normalizedKey, type, fields });
    } catch (submitError) {
      setError(
        submitError instanceof Error
          ? submitError.message
          : 'Não foi possível salvar a referência.',
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={mode === 'create' ? 'Adicionar referência' : 'Editar referência'}
      description="Preencha os dados que aparecerão nas referências do PDF."
      size="lg"
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={saving}>
            Cancelar
          </Button>
          <Button variant="primary" onClick={submit} loading={saving}>
            {mode === 'create' ? 'Criar referência' : 'Salvar referência'}
          </Button>
        </>
      }
    >
      <div className="bib-form">
        <Select
          label="Tipo de referência"
          value={type}
          onChange={(event) => setType(event.target.value as BibEntryType)}
          options={BIB_TYPE_OPTIONS}
        />

        <div className="bib-form__key">
          <TextField
            label="Chave de citação"
            placeholder="vaswani2017"
            hint="Sem espaços ou acentos; deve ser única no projeto."
            value={key}
            onChange={(event) => setKey(event.target.value)}
          />
          <Button variant="outline" size="sm" onClick={suggestKey} className="bib-form__suggest">
            Sugerir chave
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

        {error ? (
          <p className="field__error" role="alert">
            {error}
          </p>
        ) : null}
      </div>
    </Dialog>
  );
}
