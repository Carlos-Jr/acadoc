import type { AcademicInfo, AuthorDetail, DocumentSettings } from '@editmytex/shared';
import { t, ABSTRACT_LIMITS } from '@editmytex/shared';
import { AlertCircle } from 'lucide-react';
import { TextArea, TextField } from '../../ui';
import { AbstractField } from './AbstractField';
import { ArticleLayoutPicker } from './ArticleLayoutPicker';
import { AuthorsEditor } from './AuthorsEditor';
import { KeywordsInput } from './KeywordsInput';
import { LogoPicker } from './LogoPicker';
import {
  abstractLabels,
  keywordLabels,
  missingFieldsMessage,
  missingRequiredFields,
  primaryAbstract,
  primaryKeywords,
  requiredFieldsFor,
  type RequiredFieldKey,
} from './validation';

export interface AcademicInfoPanelProps {
  /** Projeto dono das imagens (logotipo da instituição). */
  projectId: string;
  draft: DocumentSettings;
  onInfoChange: (patch: Partial<AcademicInfo>) => void;
  onAuthorsChange: (details: AuthorDetail[]) => void;
  onLayoutChange: (layout: DocumentSettings['articleLayout']) => void;
}

/**
 * Aba "Informações acadêmicas": identificação do trabalho, autores, dados
 * institucionais, resumo/abstract com contador e palavras-chave em chips.
 */
export function AcademicInfoPanel({
  projectId,
  draft,
  onInfoChange,
  onAuthorsChange,
  onLayoutChange,
}: AcademicInfoPanelProps) {
  const { info, template, language } = draft;
  const required = new Set<RequiredFieldKey>(
    requiredFieldsFor(template, language).map((field) => field.key),
  );
  const requiredError = (key: RequiredFieldKey) =>
    required.has(key) ? t('Campo obrigatório para este modelo.') : undefined;

  const missing = missingRequiredFields(draft).filter((field) => field.tab === 'informacoes');
  const limits = ABSTRACT_LIMITS[template];
  const labels = abstractLabels(language);
  const keywordLabelsUsed = keywordLabels(language);

  const primaryKey = language === 'en' ? 'abstractEn' : 'abstractPt';
  const secondaryKey = language === 'en' ? 'abstractPt' : 'abstractEn';
  const primaryKeywordsKey = language === 'en' ? 'keywordsEn' : 'keywordsPt';
  const secondaryKeywordsKey = language === 'en' ? 'keywordsPt' : 'keywordsEn';

  const programHint =
    template === 'tcc'
      ? t('Curso de graduação.')
      : template === 'artigo'
        ? t('Programa ou curso (opcional em artigos).')
        : t('Área de concentração do programa de pós-graduação.');

  const programLabel =
    template === 'tcc'
      ? t('Curso')
      : template === 'artigo'
        ? t('Programa ou curso')
        : t('Área de concentração / programa');

  return (
    <div className="settings-stack">
      {missing.length > 0 ? (
        <div className="settings-pending" role="status">
          <AlertCircle size={18} aria-hidden="true" />
          <span>{missingFieldsMessage(missing)}</span>
        </div>
      ) : null}

      <div className="settings-grid">
        <TextField
          label={t('Título do trabalho')}
          value={info.title}
          error={requiredError('title')}
          onChange={(event) => onInfoChange({ title: event.target.value })}
        />
        <TextField
          label={t('Subtítulo')}
          value={info.subtitle}
          onChange={(event) => onInfoChange({ subtitle: event.target.value })}
        />
      </div>

      {template === 'artigo' ? (
        <ArticleLayoutPicker
          value={draft.articleLayout}
          onChange={onLayoutChange}
        />
      ) : null}

      <AuthorsEditor
        value={info.authorDetails}
        nameError={required.has('author') ? t('Informe ao menos um autor.') : undefined}
        onChange={onAuthorsChange}
      />

      <div className="settings-grid">
        <TextField
          label={t('Orientador')}
          value={info.advisor}
          error={requiredError('advisor')}
          onChange={(event) => onInfoChange({ advisor: event.target.value })}
        />
        <TextField
          label={t('Instituição do orientador')}
          hint={t('Opcional. Impressa abaixo do nome.')}
          value={info.advisorInstitution ?? ''}
          onChange={(event) => onInfoChange({ advisorInstitution: event.target.value })}
        />
        <TextField
          label={t('Coorientador')}
          hint={t('Opcional.')}
          value={info.coAdvisor}
          onChange={(event) => onInfoChange({ coAdvisor: event.target.value })}
        />
        <TextField
          label={t('Instituição do coorientador')}
          hint={t('Opcional.')}
          value={info.coAdvisorInstitution ?? ''}
          onChange={(event) => onInfoChange({ coAdvisorInstitution: event.target.value })}
        />
        <TextField
          label={t('Instituição')}
          value={info.institution}
          error={requiredError('institution')}
          onChange={(event) => onInfoChange({ institution: event.target.value })}
        />
        <TextField
          label={t('Faculdade')}
          value={info.faculty}
          onChange={(event) => onInfoChange({ faculty: event.target.value })}
        />
        <TextField
          label={programLabel}
          hint={programHint}
          value={info.program}
          error={requiredError('program')}
          onChange={(event) => onInfoChange({ program: event.target.value })}
        />
        <TextField
          label={t('Cidade')}
          value={info.city}
          error={requiredError('city')}
          onChange={(event) => onInfoChange({ city: event.target.value })}
        />
        <TextField
          label={t('Ano')}
          value={info.year}
          error={requiredError('year')}
          onChange={(event) => onInfoChange({ year: event.target.value })}
        />
      </div>

      {template !== 'artigo' ? (
        <LogoPicker
          projectId={projectId}
          value={info.logoImageId ?? null}
          onChange={(logoImageId) => onInfoChange({ logoImageId })}
        />
      ) : null}

      <TextArea
        label={t('Texto da folha de rosto (opcional)')}
        rows={2}
        hint={t('Se ficar vazio, o editMytex monta o texto a partir do modelo.')}
        value={info.preamble}
        onChange={(event) => onInfoChange({ preamble: event.target.value })}
      />

      <AbstractField
        label={labels.primary}
        value={primaryAbstract(info, language)}
        hint={t('Parágrafo único, sem citações e sem recuo de primeira linha.')}
        limits={limits}
        error={
          required.has('abstract') && !primaryAbstract(info, language).trim()
            ? t('Campo obrigatório para este modelo.')
            : undefined
        }
        onChange={(value) => onInfoChange({ [primaryKey]: value } as Partial<AcademicInfo>)}
      />

      <KeywordsInput
        label={keywordLabelsUsed.primary}
        value={primaryKeywords(info, language)}
        limits={limits}
        error={
          required.has('keywords') && !primaryKeywords(info, language).length
            ? t('Informe ao menos uma palavra-chave.')
            : undefined
        }
        onChange={(value) =>
          onInfoChange({ [primaryKeywordsKey]: value } as Partial<AcademicInfo>)
        }
      />

      <AbstractField
        label={labels.secondary}
        value={language === 'en' ? info.abstractPt : info.abstractEn}
        hint={
          language === 'en'
            ? t('Versão em português; aparece depois do abstract principal.')
            : t('Versão em inglês; aparece depois do resumo.')
        }
        limits={limits}
        onChange={(value) => onInfoChange({ [secondaryKey]: value } as Partial<AcademicInfo>)}
      />

      <KeywordsInput
        label={keywordLabelsUsed.secondary}
        value={language === 'en' ? info.keywordsPt : info.keywordsEn}
        limits={limits}
        onChange={(value) =>
          onInfoChange({ [secondaryKeywordsKey]: value } as Partial<AcademicInfo>)
        }
      />
    </div>
  );
}
