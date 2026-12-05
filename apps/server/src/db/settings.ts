import {
  CODE_THEMES,
  DEFAULT_CODE_THEME,
  defaultSettings,
  normalizeFooter,
  type CitationStyle,
  type DocumentLanguage,
  type DocumentSettings,
  type TemplateId,
} from '@editmytex/shared';

type PlainObject = Record<string, unknown>;

function isPlainObject(value: unknown): value is PlainObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Mescla `patch` sobre `base` campo a campo (merge profundo).
 *
 * Apenas chaves existentes em `base` são consideradas: campos desconhecidos de
 * versões antigas das configurações são descartados. Arrays são substituídos
 * (não concatenados) e valores nulos são ignorados, mantendo o padrão.
 */
function mergeDeep<T>(base: T, patch: unknown): T {
  if (!isPlainObject(base) || !isPlainObject(patch)) return base;

  const merged: PlainObject = { ...base };
  for (const [key, value] of Object.entries(patch)) {
    if (!(key in merged)) continue;
    if (value === null || value === undefined) continue;

    const current = merged[key];
    merged[key] = isPlainObject(current) && isPlainObject(value)
      ? mergeDeep(current, value)
      : value;
  }
  return merged as T;
}

const LANGUAGES: DocumentLanguage[] = ['pt-BR', 'en'];
const ARTICLE_LAYOUTS = ['abnt', 'sbc', 'ieee'] as const;
// Derivado do tipo: um estilo novo no contrato sem entrada aqui é erro de compilação
// (antes, um estilo válido era trocado pelo padrão em silêncio ao salvar).
const CITATION_STYLE_SET: Record<CitationStyle, true> = {
  abnt: true,
  'abnt-numeric': true,
  apa: true,
  ieee: true,
};
const CITATION_STYLES = Object.keys(CITATION_STYLE_SET) as CitationStyle[];
const FONT_SIZES = [10, 11, 12] as const;
const LINE_SPACINGS = [1, 1.5, 2] as const;
const PAPERS = ['a4', 'letter'] as const;

function pick<T extends string | number>(
  value: unknown,
  allowed: readonly T[],
  fallback: T,
): T {
  return allowed.includes(value as T) ? (value as T) : fallback;
}

/** Garante que enumerações inválidas (dados antigos) caiam no padrão. */
function normalizeEnums(settings: DocumentSettings, template: TemplateId): DocumentSettings {
  return {
    ...settings,
    template,
    language: LANGUAGES.includes(settings.language) ? settings.language : 'pt-BR',
    articleLayout: pick(settings.articleLayout, ARTICLE_LAYOUTS, 'abnt'),
    citationStyle: pick(settings.citationStyle, CITATION_STYLES, 'abnt'),
    fontSize: pick(settings.fontSize, FONT_SIZES, 12),
    lineSpacing: pick(settings.lineSpacing, LINE_SPACINGS, 1.5),
    paper: pick(settings.paper, PAPERS, 'a4'),
    // Projetos antigos não têm o rodapé; os que têm podem trazer valores parciais.
    footer: normalizeFooter(settings.footer),
    // Tema dos blocos de código (campo novo): ausente ou inválido cai em preto e branco.
    codeTheme: pick(settings.codeTheme, CODE_THEMES, DEFAULT_CODE_THEME),
  };
}

/**
 * Converte o JSON persistido das configurações no contrato atual.
 *
 * Projetos criados antes de um campo existir são completados com
 * `defaultSettings` (merge profundo), sem alterar o banco.
 */
export function readDocumentSettings(
  raw: string,
  template: TemplateId,
  title: string,
): DocumentSettings {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    parsed = null;
  }

  const merged = mergeDeep(defaultSettings(template, title), parsed);
  return normalizeEnums(merged, template);
}

/** Mescla um conjunto parcial de configurações (PUT) sobre as atuais. */
export function applyDocumentSettings(
  current: DocumentSettings,
  patch: unknown,
): DocumentSettings {
  const merged = mergeDeep(current, patch);
  return normalizeEnums(merged, merged.template);
}
