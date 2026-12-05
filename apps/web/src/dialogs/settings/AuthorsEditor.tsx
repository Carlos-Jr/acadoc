import type { AuthorDetail } from '@editmytex/shared';
import './settings-extra.css';
import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react';
import { Button, IconButton, InfoTip, TextField } from '../../ui';
import { isValidEmail } from './validation';
import { t } from '@editmytex/shared';

export interface AuthorsEditorProps {
  value: AuthorDetail[];
  /** Quando informado, o campo "Autor 1" aparece marcado como obrigatório. */
  nameError?: string;
  onChange: (value: AuthorDetail[]) => void;
}

function move(list: AuthorDetail[], from: number, to: number): AuthorDetail[] {
  if (to < 0 || to >= list.length) return list;
  const next = [...list];
  const [item] = next.splice(from, 1);
  if (!item) return list;
  next.splice(to, 0, item);
  return next;
}

/**
 * Autores com afiliação e e-mail, em lista editável e reordenável.
 * A ordem aqui é a ordem que aparece no PDF.
 */
export function AuthorsEditor({ value, nameError, onChange }: AuthorsEditorProps) {
  const update = (index: number, patch: Partial<AuthorDetail>) => {
    onChange(value.map((detail, position) => (position === index ? { ...detail, ...patch } : detail)));
  };

  return (
    <div className="authors-editor">
      <div className="authors-editor__header">
        <span className="field__label">{t('Autores')}</span>
        <InfoTip label={t('Sobre a lista de autores')}>
          {t('A ordem desta lista é a ordem que aparece no PDF.')}
        </InfoTip>
      </div>

      {value.length === 0 ? (
        <p className="authors-editor__empty">{t('Nenhum autor informado.')}</p>
      ) : null}

      {value.map((detail, index) => (
        <div className="author-row" key={index}>
          <div className="author-row__fields">
            <TextField
              label={t('Autor {0}', { 0: index + 1 })}
              placeholder={t('Ex.: Ana Silva')}
              value={detail.name}
              error={index === 0 ? nameError : undefined}
              onChange={(event) => update(index, { name: event.target.value })}
            />
            <TextField
              label={t('Afiliação do autor {0}', { 0: index + 1 })}
              placeholder={t('Ex.: Instituto de Computação – Universidade X')}
              value={detail.affiliation}
              onChange={(event) => update(index, { affiliation: event.target.value })}
            />
            <TextField
              label={t('E-mail do autor {0}', { 0: index + 1 })}
              type="email"
              placeholder={t('Ex.: ana@universidade.br')}
              value={detail.email}
              error={isValidEmail(detail.email) ? undefined : t('Informe um e-mail válido.')}
              onChange={(event) => update(index, { email: event.target.value })}
            />
          </div>
          <div className="author-row__actions">
            <IconButton
              label={t('Mover autor {0} para cima', { 0: index + 1 })}
              size="sm"
              variant="outline"
              disabled={index === 0}
              onClick={() => onChange(move(value, index, index - 1))}
            >
              <ArrowUp size={15} />
            </IconButton>
            <IconButton
              label={t('Mover autor {0} para baixo', { 0: index + 1 })}
              size="sm"
              variant="outline"
              disabled={index === value.length - 1}
              onClick={() => onChange(move(value, index, index + 1))}
            >
              <ArrowDown size={15} />
            </IconButton>
            <IconButton
              label={t('Remover autor {0}', { 0: index + 1 })}
              size="sm"
              variant="outline"
              onClick={() => onChange(value.filter((_, position) => position !== index))}
            >
              <Trash2 size={15} />
            </IconButton>
          </div>
        </div>
      ))}

      <div>
        <Button
          variant="ghost"
          size="sm"
          iconLeft={<Plus size={15} />}
          onClick={() => onChange([...value, { name: '', affiliation: '', email: '' }])}
        >
          {t('Adicionar autor')}
        </Button>
      </div>
    </div>
  );
}
