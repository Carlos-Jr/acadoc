import type { DocumentLanguage, TemplateId } from '@acadoc/shared';
import { LANGUAGE_LABELS, TEMPLATE_LABELS } from '@acadoc/shared';
import { Select } from '../../ui';

const TEMPLATE_DESCRIPTIONS: Record<TemplateId, string> = {
  artigo: 'Texto científico enxuto, sem capa, folha de rosto ou sumário por padrão.',
  tcc: 'Trabalho de conclusão de curso com os elementos pré-textuais da ABNT.',
  dissertacao: 'Dissertação de mestrado, com capa, folha de rosto e sumário.',
  tese: 'Tese de doutorado, com capa, folha de rosto e sumário.',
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
      <div className="template-grid" role="radiogroup" aria-label="Modelo do documento">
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
              {selected ? <span className="template-card__check">Selecionado</span> : null}
            </button>
          );
        })}
      </div>

      <Select
        label="Idioma do documento"
        hint="Muda o texto gerado no PDF: títulos de seções (Sumário, Referências), rótulos de figuras e tabelas e o idioma do resumo principal. A interface do Acadoc continua em português."
        value={language}
        options={(Object.keys(LANGUAGE_LABELS) as DocumentLanguage[]).map((id) => ({
          value: id,
          label: LANGUAGE_LABELS[id],
        }))}
        onChange={(event) => onLanguageChange(event.target.value as DocumentLanguage)}
      />

      <p className="settings-note">
        A troca de modelo não apaga o conteúdo dos capítulos. As opções de capa e sumário
        continuam disponíveis na aba Elementos.
      </p>
    </div>
  );
}
