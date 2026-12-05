import { useEffect, useState } from 'react';
import type { DocumentLanguage, TemplateId } from '@editmytex/shared';
import { t, LANGUAGE_LABELS, TEMPLATE_LABELS } from '@editmytex/shared';
import { useNavigate } from 'react-router';
import { errorMessage } from '../api/client';
import { useCreateProject } from '../api/hooks';
import { Button, Dialog, Select, TextField } from '../ui';

const DESCRIPTIONS: Record<TemplateId, string> = {
  artigo: t('Ideal para artigos e trabalhos curtos.'),
  tcc: t('Estrutura completa de TCC.'),
  dissertacao: t('Para dissertações de mestrado.'),
  tese: t('Para teses de doutorado.'),
};

export interface CreateProjectDialogProps {
  open: boolean;
  onClose: () => void;
}

export function CreateProjectDialog({ open, onClose }: CreateProjectDialogProps) {
  const createProject = useCreateProject();
  const navigate = useNavigate();
  const [title, setTitle] = useState('');
  const [template, setTemplate] = useState<TemplateId>('artigo');
  const [language, setLanguage] = useState<DocumentLanguage>('pt-BR');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setTitle('');
    setTemplate('artigo');
    setLanguage('pt-BR');
    setError('');
    createProject.reset();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const submit = () => {
    if (!title.trim()) {
      setError(t('Dê um nome ao seu projeto.'));
      return;
    }
    createProject.mutate(
      { title: title.trim(), template, language },
      {
        onSuccess: (project) => {
          onClose();
          navigate(`/projeto/${project.id}`);
        },
        onError: (mutationError) => setError(errorMessage(mutationError)),
      },
    );
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={t('Novo projeto')}
      size="lg"
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={createProject.isPending}>
            {t('Cancelar')}
          </Button>
          <Button variant="primary" onClick={submit} loading={createProject.isPending}>
            {t('Criar projeto')}
          </Button>
        </>
      }
    >
      <div className="form-stack">
        <TextField
          label={t('Nome do projeto')}
          placeholder={t('Ex.: Aprendizado profundo na educação')}
          autoFocus
          value={title}
          onChange={(event) => {
            setTitle(event.target.value);
            setError('');
          }}
          error={error || undefined}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault();
              submit();
            }
          }}
        />

        <fieldset className="template-fieldset">
          <legend className="field__label">{t('Modelo')}</legend>
          <div className="template-grid" role="radiogroup" aria-label={t('Modelo do documento')}>
            {(Object.keys(TEMPLATE_LABELS) as TemplateId[]).map((id) => {
              const selected = template === id;
              return (
                <button
                  key={id}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  className={['template-card', selected ? 'template-card--selected' : '']
                    .filter(Boolean)
                    .join(' ')}
                  onClick={() => setTemplate(id)}
                >
                  <span className="template-card__title">{TEMPLATE_LABELS[id]}</span>
                  <span className="template-card__description">{DESCRIPTIONS[id]}</span>
                </button>
              );
            })}
          </div>
        </fieldset>

        <Select
          label={t('Idioma do documento')}
          hint={t('Define o idioma dos títulos, do resumo principal e dos rótulos gerados no PDF. Não muda o idioma da interface do editMytex.')}
          value={language}
          options={(Object.keys(LANGUAGE_LABELS) as DocumentLanguage[]).map((id) => ({
            value: id,
            label: LANGUAGE_LABELS[id],
          }))}
          onChange={(event) => setLanguage(event.target.value as DocumentLanguage)}
        />
      </div>
    </Dialog>
  );
}
