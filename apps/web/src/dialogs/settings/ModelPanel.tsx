import type { DocumentLanguage, TemplateId } from '@editmytex/shared';
import { t, LANGUAGE_LABELS, TEMPLATE_LABELS } from '@editmytex/shared';
import { Select } from '../../ui';

const TEMPLATE_DESCRIPTIONS: Record<TemplateId, string> = {
  artigo: t('Texto científico enxuto, sem capa, folha de rosto ou sumário por padrão.'),
  tcc: t('Trabalho de conclusão de curso com os elementos pré-textuais da ABNT.'),
  dissertacao: t('Dissertação de mestrado, com capa, folha de rosto e sumário.'),
  tese: t('Tese de doutorado, com capa, folha de rosto e sumário.'),
};

export interface ModelPanelProps {
  template: TemplateId;
  language: DocumentLanguage;
  onTemplateChange: (template: TemplateId) => void;
  onLanguageChange: (language: DocumentLanguage) => void;
}

/** Aba "Modelo": tipo de trabalho e idioma do documento. */
export function ModelPanel({
  template,
  language,
  onTemplateChange,
  onLanguageChange,
}: ModelPanelProps) {
  return (
    <div className="settings-stack">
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
              onClick={() => onTemplateChange(id)}
            >
              <span className="template-card__title">{TEMPLATE_LABELS[id]}</span>
              <span className="template-card__description">{TEMPLATE_DESCRIPTIONS[id]}</span>
            </button>
          );
        })}
      </div>

      <Select
        label={t('Idioma do documento')}
        hint={t('Muda o texto gerado no PDF: títulos de seções (Sumário, Referências), rótulos de figuras e tabelas e o idioma do resumo principal. Não muda o idioma da interface do editMytex.')}
        value={language}
        options={(Object.keys(LANGUAGE_LABELS) as DocumentLanguage[]).map((id) => ({
          value: id,
          label: LANGUAGE_LABELS[id],
        }))}
        onChange={(event) => onLanguageChange(event.target.value as DocumentLanguage)}
      />
    </div>
  );
}
