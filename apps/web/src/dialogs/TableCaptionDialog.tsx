import { useEffect, useState } from 'react';
import { Button, Dialog, TextArea, TextField } from '../ui';
import { ensureLabelPrefix } from '../lib/labels';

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
      title="Legenda e rótulo da tabela"
      size="md"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancelar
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
            Salvar tabela
          </Button>
        </>
      }
    >
      <div className="form-stack">
        <TextField
          label="Rótulo (opcional)"
          placeholder="tab-resultados"
          hint="Permite citar a tabela no texto com “Tabela 1”."
          value={label}
          onChange={(event) => setLabel(event.target.value)}
        />
        <TextArea
          label="Legenda"
          rows={3}
          placeholder="Descreva o conteúdo da tabela"
          value={caption}
          onChange={(event) => setCaption(event.target.value)}
        />
      </div>
    </Dialog>
  );
}
