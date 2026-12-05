import { useEffect, useState } from 'react';
import { Button, Dialog, TextArea, TextField } from '../ui';
import { ensureLabelPrefix } from '../lib/labels';
import { t } from '@editmytex/shared';

export interface TableCaptionValue {
  label: string | null;
  caption: string;
}

export interface TableCaptionDialogProps {
  open: boolean;
  initialLabel: string | null;
  initialCaption: string;
  onClose: () => void;
  onSubmit: (value: TableCaptionValue) => void;
}

export function TableCaptionDialog({
  open,
  initialLabel,
  initialCaption,
  onClose,
  onSubmit,
}: TableCaptionDialogProps) {
  const [label, setLabel] = useState(initialLabel ?? '');
  const [caption, setCaption] = useState(initialCaption);

  useEffect(() => {
    if (!open) return;
    setLabel(initialLabel ?? '');
    setCaption(initialCaption);
  }, [open, initialLabel, initialCaption]);

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={t('Legenda e rótulo da tabela')}
      size="md"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t('Cancelar')}
          </Button>
          <Button
            variant="primary"
            onClick={() =>
              onSubmit({
                label: label.trim() ? ensureLabelPrefix(label, 'tab') : null,
                caption: caption.trim(),
              })
            }
          >
            {t('Salvar tabela')}
          </Button>
        </>
      }
    >
      <div className="form-stack">
        <TextField
          label={t('Rótulo (opcional)')}
          placeholder="tab-resultados"
          hint={t('Permite citar a tabela no texto com “Tabela 1”.')}
          value={label}
          onChange={(event) => setLabel(event.target.value)}
        />
        <TextArea
          label={t('Legenda')}
          rows={3}
          placeholder={t('Descreva o conteúdo da tabela')}
          value={caption}
          onChange={(event) => setCaption(event.target.value)}
        />
      </div>
    </Dialog>
  );
}
