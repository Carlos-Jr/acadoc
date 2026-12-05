import { useEffect, useState } from 'react';
import type { ImageAsset } from '@editmytex/shared';
import { Button, Dialog, TextArea, TextField } from '../ui';
import { ensureLabelPrefix } from '../lib/labels';

export interface ImageSettingsValue {
  filename: string;
  defaultLabel: string;
  defaultCaption: string;
}

export interface ImageSettingsDialogProps {
  open: boolean;
  image: ImageAsset | null;
  focus?: 'filename' | 'metadata';
  onClose: () => void;
  onSubmit: (value: ImageSettingsValue) => Promise<void>;
}

export function ImageSettingsDialog({
  open,
  image,
  focus = 'metadata',
  onClose,
  onSubmit,
}: ImageSettingsDialogProps) {
  const [filename, setFilename] = useState('');
  const [label, setLabel] = useState('');
  const [caption, setCaption] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setFilename(image?.filename ?? '');
    setLabel(image?.defaultLabel ?? '');
    setCaption(image?.defaultCaption ?? '');
    setError('');
    setSaving(false);
  }, [open, image]);

  const submit = async () => {
    if (!filename.trim()) {
      setError('Informe o nome do arquivo.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      await onSubmit({
        filename: filename.trim(),
        defaultLabel: label.trim() ? ensureLabelPrefix(label, 'fig') : '',
        defaultCaption: caption.trim(),
      });
    } catch (submitError) {
      setError(
        submitError instanceof Error ? submitError.message : 'Não foi possível salvar a imagem.',
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Editar imagem"
      size="md"
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={saving}>
            Cancelar
          </Button>
          <Button variant="primary" onClick={submit} loading={saving}>
            Salvar imagem
          </Button>
        </>
      }
    >
      <div className="form-stack">
        <TextField
          label="Nome do arquivo"
          autoFocus={focus === 'filename'}
          value={filename}
          onChange={(event) => setFilename(event.target.value)}
          error={error || undefined}
        />
        <TextField
          label="Rótulo padrão"
          placeholder="fig-arquitetura"
          hint="Sugerido ao inserir a figura no texto."
          autoFocus={focus === 'metadata'}
          value={label}
          onChange={(event) => setLabel(event.target.value)}
        />
        <TextArea
          label="Legenda padrão"
          rows={2}
          placeholder="Arquitetura geral do sistema."
          value={caption}
          onChange={(event) => setCaption(event.target.value)}
        />
      </div>
    </Dialog>
  );
}
