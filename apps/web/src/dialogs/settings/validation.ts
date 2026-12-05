/**
 * Validação dos campos obrigatórios das configurações do documento.
 *
 * Cada modelo exige um conjunto próprio de informações: um TCC precisa de
 * curso e orientador, uma dissertação precisa da área de concentração e um
 * artigo dispensa capa, mas precisa de resumo e palavras-chave. As funções
 * aqui são puras para poderem ser testadas e reaproveitadas por outros
 * diálogos (aviso da geração do PDF, verificação do documento).
 */
import { t, DOCUMENT_TERMS } from '@editmytex/shared';
import type {
  AcademicInfo,
  DocumentLanguage,
  DocumentSettings,
  TemplateId,
} from '@editmytex/shared';

/** Abas do diálogo de configurações (mesma nomenclatura de `DocumentIssue.settingsTab`). */
export type SettingsTabId =
  | 'modelo'
  | 'informacoes'
  | 'elementos'
  | 'pretextuais'
  | 'arquivos'
  | 'formatacao'
  | 'rodape';

export type RequiredFieldKey =
  | 'title'
  | 'author'
  | 'institution'
  | 'program'
  | 'city'
  | 'year'
  | 'advisor'
  | 'abstract'
  | 'keywords'
  | 'epigraphAuthor';

export interface RequiredField {
  key: RequiredFieldKey;
  /** Nome do campo em português, usado nas mensagens de pendência. */
  label: string;
  /** Aba que resolve a pendência. */
  tab: SettingsTabId;
  filled: (settings: DocumentSettings) => boolean;
}

/** Limites de palavras do resumo e das palavras-chave. */
export interface AbstractLimits {
  min: number;
  max: number;
  keywordsMin: number;
  keywordsMax: number;
}

export function hasAuthor(info: AcademicInfo): boolean {
  return (
    info.authors.some((name) => name.trim().length > 0) ||
    (info.authorDetails ?? []).some((detail) => detail.name.trim().length > 0)
  );
}

/** Texto do resumo principal conforme o idioma do documento. */
export function primaryAbstract(info: AcademicInfo, language: DocumentLanguage): string {
  return language === 'en' ? info.abstractEn : info.abstractPt;
}

/** Palavras-chave do resumo principal conforme o idioma do documento. */
export function primaryKeywords(info: AcademicInfo, language: DocumentLanguage): string[] {
  return language === 'en' ? info.keywordsEn : info.keywordsPt;
}

function titleField(): RequiredField {
  return {
    key: 'title',
    label: t('Título do trabalho'),
    tab: 'informacoes',
    filled: (settings) => settings.info.title.trim().length > 0,
  };
}

function authorField(): RequiredField {
  return {
    key: 'author',
    label: t('Autor'),
    tab: 'informacoes',
    filled: (settings) => hasAuthor(settings.info),
  };
}

function institutionField(): RequiredField {
  return {
    key: 'institution',
    label: t('Instituição'),
    tab: 'informacoes',
    filled: (settings) => settings.info.institution.trim().length > 0,
  };
}

function programField(label: string): RequiredField {
  return {
    key: 'program',
    label,
    tab: 'informacoes',
    filled: (settings) => settings.info.program.trim().length > 0,
  };
}

function cityField(): RequiredField {
  return {
    key: 'city',
    label: t('Cidade'),
    tab: 'informacoes',
    filled: (settings) => settings.info.city.trim().length > 0,
  };
}

function yearField(): RequiredField {
  return {
    key: 'year',
    label: t('Ano'),
    tab: 'informacoes',
    filled: (settings) => settings.info.year.trim().length > 0,
  };
}

function advisorField(): RequiredField {
  return {
    key: 'advisor',
    label: t('Orientador'),
    tab: 'informacoes',
    filled: (settings) => settings.info.advisor.trim().length > 0,
  };
}

function abstractField(language: DocumentLanguage): RequiredField {
  return {
    key: 'abstract',
    label: DOCUMENT_TERMS[language].abstract,
    tab: 'informacoes',
    filled: (settings) => primaryAbstract(settings.info, settings.language).trim().length > 0,
  };
}

function keywordsField(language: DocumentLanguage): RequiredField {
  return {
    key: 'keywords',
    label: DOCUMENT_TERMS[language].keywords,
    tab: 'informacoes',
    filled: (settings) =>
      primaryKeywords(settings.info, settings.language).some((word) => word.trim().length > 0),
  };
}

/**
 * Campos obrigatórios do modelo.
 *
 * - artigo: título, autor, resumo e palavras-chave (sem capa nem folha de rosto);
 * - TCC: autor, instituição, curso, cidade e orientador;
 * - dissertação e tese: autor, instituição, área de concentração, cidade, ano e orientador.
 */
export function requiredFieldsFor(
  template: TemplateId,
  language: DocumentLanguage = 'pt-BR',
): RequiredField[] {
  switch (template) {
    case 'artigo':
      return [titleField(), authorField(), abstractField(language), keywordsField(language)];
    case 'tcc':
      return [
        authorField(),
        institutionField(),
        programField(t('Curso')),
        cityField(),
        advisorField(),
      ];
    case 'dissertacao':
    case 'tese':
      return [
        authorField(),
        institutionField(),
        programField(t('Área de concentração')),
        cityField(),
        yearField(),
        advisorField(),
      ];
    default:
      return [];
  }
}

/** Pendências condicionais: epígrafe sem autor, por exemplo. */
export function conditionalRequiredFields(settings: DocumentSettings): RequiredField[] {
  const extras: RequiredField[] = [];
  if (
    settings.pretextual.epigraph.trim().length > 0 &&
    settings.pretextual.epigraphAuthor.trim().length === 0
  ) {
    extras.push({
      key: 'epigraphAuthor',
      label: t('Autor da epígrafe'),
      tab: 'pretextuais',
      filled: (current) => current.pretextual.epigraphAuthor.trim().length > 0,
    });
  }
  return extras;
}

/** Todos os campos obrigatórios aplicáveis às configurações atuais. */
export function requiredFields(settings: DocumentSettings): RequiredField[] {
  return [
    ...requiredFieldsFor(settings.template, settings.language),
    ...conditionalRequiredFields(settings),
  ];
}

/** Campos obrigatórios ainda vazios. */
export function missingRequiredFields(settings: DocumentSettings): RequiredField[] {
  return requiredFields(settings).filter((field) => !field.filled(settings));
}

/** Quantidade de pendências por aba (abas sem pendência não aparecem). */
export function pendingByTab(settings: DocumentSettings): Partial<Record<SettingsTabId, number>> {
  const counts: Partial<Record<SettingsTabId, number>> = {};
  for (const field of missingRequiredFields(settings)) {
    counts[field.tab] = (counts[field.tab] ?? 0) + 1;
  }
  return counts;
}

/** "1 pendente" / "3 pendentes". */
export function pendingLabel(count: number): string {
  return `${count} ${count === 1 ? 'pendente' : 'pendentes'}`;
}

/** Texto da pendência de uma aba, ex.: "Faltam: Autor, Instituição". */
export function missingFieldsMessage(fields: RequiredField[]): string {
  const labels = fields.map((field) => field.label);
  return t('Preencha: {0}.', { 0: labels.join(', ') });
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** E-mail opcional: vazio é aceito, mas um valor inválido é apontado. */
export function isValidEmail(value: string): boolean {
  const trimmed = value.trim();
  return trimmed.length === 0 || EMAIL_PATTERN.test(trimmed);
}

/** Conta palavras de um texto simples (mesma regra usada no restante do produto). */
export function countWords(text: string): number {
  const trimmed = text.trim();
  return trimmed ? trimmed.split(/\s+/).length : 0;
}

export type RangeState = 'below' | 'within' | 'above';

/** Posição da contagem em relação à faixa recomendada. */
export function rangeState(count: number, min: number, max: number): RangeState {
  if (count < min) return 'below';
  if (count > max) return 'above';
  return 'within';
}

/** "120 de 250 palavras" não basta: mostra a faixa junto. */
export function abstractCounterText(count: number, limits: AbstractLimits): string {
  return t('{count} {0} · recomendado: {min} a {max}', { count, 0: count === 1 ? t('palavra') : t('palavras'), min: limits.min, max: limits.max });
}

/** "2 de 3 a 5 palavras-chave" → texto com a faixa recomendada. */
export function keywordsCounterText(count: number, limits: AbstractLimits): string {
  return t('{count} de {keywordsMin} a {keywordsMax} palavras-chave', { count, keywordsMin: limits.keywordsMin, keywordsMax: limits.keywordsMax });
}

/** Rótulo do resumo principal e do secundário conforme o idioma do documento. */
export function abstractLabels(language: DocumentLanguage): { primary: string; secondary: string } {
  const terms = DOCUMENT_TERMS[language];
  if (language === 'en') {
    return {
      primary: `${terms.abstract} (principal)`,
      secondary: t('Resumo em português (opcional)'),
    };
  }
  return {
    primary: terms.abstract,
    secondary: `${terms.abstractSecondary} (opcional)`,
  };
}

/** Rótulo das palavras-chave principal e secundária. */
export function keywordLabels(language: DocumentLanguage): { primary: string; secondary: string } {
  const terms = DOCUMENT_TERMS[language];
  if (language === 'en') {
    return {
      primary: `${terms.keywords} (principal)`,
      secondary: t('Palavras-chave em português (opcional)'),
    };
  }
  return {
    primary: terms.keywords,
    secondary: `${terms.keywordsSecondary} (opcional)`,
  };
}
