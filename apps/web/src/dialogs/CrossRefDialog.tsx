import { useEffect, useState } from 'react';
import { Images, LayoutList, Sigma, Table2, Trash2 } from 'lucide-react';
import { Button, Dialog } from '../ui';
import {
  kindLabel,
  referenceSnippet,
  referenceText,
  referenceTargets,
  type NumberedItem,
  type Numbering,
} from '../editor/numbering';
import type { ReferenceKind } from '../lib/labels';
import { Katex } from '../editor/katex';
import { t } from '@editmytex/shared';

export interface CrossRefValue {
  target: string;
}

export interface CrossRefDialogProps {
  open: boolean;
  mode: 'insert' | 'edit';
  numbering: Numbering;
  initialTarget?: string | null;
  onClose: () => void;
  onSubmit: (value: CrossRefValue) => void;
  onDelete?: () => void;
}

const KIND_ORDER: ReferenceKind[] = ['figure', 'table', 'chart', 'equation'];

function KindIcon({ kind }: { kind: ReferenceKind }) {
  if (kind === 'figure') return <Images size={16} aria-hidden="true" />;
  if (kind === 'table') return <Table2 size={16} aria-hidden="true" />;
  if (kind === 'chart') return <LayoutList size={16} aria-hidden="true" />;
  return <Sigma size={16} aria-hidden="true" />;
}

function groupTargets(targets: NumberedItem[]): Array<[ReferenceKind, NumberedItem[]]> {
  const groups: Array<[ReferenceKind, NumberedItem[]]> = [];
  for (const kind of KIND_ORDER) {
    const items = targets.filter((item) => item.kind === kind);
    if (items.length > 0) groups.push([kind, items]);
  }
  return groups;
}

export function CrossRefDialog({
  open,
  mode,
  numbering,
  initialTarget = null,
  onClose,
  onSubmit,
  onDelete,
}: CrossRefDialogProps) {
  const [target, setTarget] = useState(initialTarget ?? '');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setTarget(initialTarget ?? '');
    setError('');
  }, [open, initialTarget]);

  const targets = referenceTargets(numbering);
  const selected = targets.find((item) => item.label === target) ?? null;
  const missingInitial =
    initialTarget && !targets.some((item) => item.label === initialTarget) ? initialTarget : null;

  const submit = () => {
    if (!target) {
      setError(t('Escolha uma figura, tabela ou equação.'));
      return;
    }
    onSubmit({ target });
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={mode === 'insert' ? t('Inserir referência cruzada') : t('Editar referência cruzada')}
      size="md"
      footer={
        <div className="dialog__footer-row">
          {onDelete ? (
            <Button variant="danger" iconLeft={<Trash2 size={16} />} onClick={onDelete}>
              {t('Remover referência')}
            </Button>
          ) : null}
          <div className="dialog__footer-actions">
            <Button variant="ghost" onClick={onClose}>
              {t('Cancelar')}
            </Button>
            <Button variant="primary" onClick={submit} disabled={!target}>
              {mode === 'insert' ? t('Inserir referência') : t('Salvar referência')}
            </Button>
          </div>
        </div>
      }
    >
      {targets.length === 0 ? (
        <div className="empty-note">
          <p>{t('Nenhuma figura, tabela ou equação com rótulo no projeto.')}</p>
          <p>
            {t('Adicione um rótulo ao elemento (por exemplo, “fig-arquitetura”) para poder citá-lo.')}
          </p>
        </div>
      ) : (
        <div className="reference-groups">
          {groupTargets(targets).map(([kind, items]) => (
            <fieldset key={kind} className="reference-group">
              <legend>{kindLabel(kind)}</legend>
              {items.map((item) => (
                <label
                  key={item.label}
                  className={[
                    'reference-option',
                    target === item.label ? 'reference-option--selected' : '',
                  ]
                    .filter(Boolean)
                    .join(' ')}
                  title={item.label}
                >
                  <input
                    type="radio"
                    name="referencia-cruzada"
                    checked={target === item.label}
                    onChange={() => {
                      setTarget(item.label);
                      setError('');
                    }}
                  />
                  <span className="reference-option__icon">
                    <KindIcon kind={kind} />
                  </span>
                  <span className="reference-option__text">
                    {referenceSnippet(item, 80)}
                    {item.kind === 'equation' && item.latex ? (
                      <>
                        {' — '}
                        <Katex latex={item.latex} className="reference-option__formula" />
                      </>
                    ) : null}
                    <span className="reference-option__label">{item.label}</span>
                  </span>
                  {item.chapterTitle ? (
                    <span className="reference-option__chapter">{item.chapterTitle}</span>
                  ) : null}
                </label>
              ))}
            </fieldset>
          ))}
        </div>
      )}

      {missingInitial ? (
        <p className="field__error" role="alert">
          {t('O alvo “')}{missingInitial}{t('” não existe mais no projeto.')}
        </p>
      ) : null}

      <div className="citation-preview" aria-live="polite">
        <span className="citation-preview__label">{t('Pré-visualização')}</span>
        {selected ? (
          <span className="cross-ref">{referenceText(selected)}</span>
        ) : missingInitial ? (
          <span className="cross-ref cross-ref--broken">{t('referência quebrada')}</span>
        ) : (
          <span className="citation-preview__empty">{t('Nenhuma referência selecionada')}</span>
        )}
      </div>

      {error ? (
        <p className="field__error" role="alert">
          {error}
        </p>
      ) : null}
    </Dialog>
  );
}
