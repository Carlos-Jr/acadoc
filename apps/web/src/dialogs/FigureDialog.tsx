import { useEffect, useId, useState } from 'react';
import { Button, Dialog, TextArea, TextField } from '../ui';
import { ensureLabelPrefix } from '../lib/labels';
import { t } from '@editmytex/shared';

export interface FigureValue {
  label: string;
  caption: string;
  width: number;
}

export interface FigureDialogProps {
  open: boolean;
  initialLabel: string;
  initialCaption: string;
  initialWidth: number;
  onClose: () => void;
  onSubmit: (value: FigureValue) => void;
}

export function FigureDialog({
  open,
  initialLabel,
  initialCaption,
  initialWidth,
  onClose,
  onSubmit,
}: FigureDialogProps) {
  const widthId = useId();
  const [label, setLabel] = useState(initialLabel);
  const [caption, setCaption] = useState(initialCaption);
  const [width, setWidth] = useState(initialWidth || 80);

  useEffect(() => {
    if (!open) return;
    setLabel(initialLabel);
    setCaption(initialCaption);
    setWidth(initialWidth || 80);
  }, [open, initialLabel, initialCaption, initialWidth]);

  const submit = () => {
    onSubmit({
      label: label.trim() ? ensureLabelPrefix(label, 'fig') : '',
      caption: caption.trim(),
      width,
    });
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={t('Editar figura')}
      size="md"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t('Cancelar')}
          </Button>
          <Button variant="primary" onClick={submit}>
            {t('Salvar figura')}
          </Button>
        </>
      }
    >
      <div className="form-stack">
        <TextField
          label={t('Rótulo')}
          placeholder="fig-arquitetura"
          hint={t('Usado nas referências cruzadas. Letras minúsculas, números e hífens.')}
          value={label}
          onChange={(event) => setLabel(event.target.value)}
        />
        <TextArea
          label={t('Legenda')}
          rows={3}
          placeholder={t('Descreva o que a figura mostra')}
          value={caption}
          onChange={(event) => setCaption(event.target.value)}
        />
        <div className="field">
          <label className="field__label" htmlFor={widthId}>
            {t('Largura:')} {width}{t('% da página')}
          </label>
          <input
            id={widthId}
            type="range"
            min={10}
            max={100}
            step={5}
            value={width}
            onChange={(event) => setWidth(Number(event.target.value))}
            className="range-input"
          />
        </div>
      </div>
    </Dialog>
  );
}
