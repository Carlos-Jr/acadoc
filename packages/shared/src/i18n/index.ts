/**
 * Tradução da interface do editMytex.
 *
 * O texto em português é a própria chave: `t('Gerar PDF')`. Em português a
 * função devolve o texto como está; nos outros idiomas procura a tradução em
 * `locales/<idioma>.json` (um arquivo único com todos os textos) e, se não
 * houver, usa o português.
 *
 * Variáveis entram como `{nome}` ou `{0}`: `t('Capítulo {0}', { 0: numero })`.
 *
 * Quem decide o idioma é o ambiente: o navegador (escolha do usuário) ou o
 * servidor (cabeçalho do pedido), por `setLocaleResolver`.
 */
import en from './locales/en.json' with { type: 'json' };

export const UI_LOCALES = ['pt-BR', 'en'] as const;
export type UiLocale = (typeof UI_LOCALES)[number];

export const DEFAULT_UI_LOCALE: UiLocale = 'pt-BR';

/** Nome de cada idioma, sempre escrito no próprio idioma. */
export const UI_LOCALE_NAMES: Record<UiLocale, string> = {
  'pt-BR': 'Português',
  en: 'English',
};

const catalogs: Record<UiLocale, Readonly<Record<string, string>> | null> = {
  'pt-BR': null,
  en: en as Record<string, string>,
};

let resolveLocale: () => UiLocale = () => DEFAULT_UI_LOCALE;

/** Define de onde vem o idioma atual (navegador ou pedido em andamento). */
export function setLocaleResolver(resolver: () => UiLocale): void {
  resolveLocale = resolver;
}

export function currentLocale(): UiLocale {
  return resolveLocale();
}

export function isUiLocale(value: unknown): value is UiLocale {
  return typeof value === 'string' && (UI_LOCALES as readonly string[]).includes(value);
}

/** Idioma da interface a partir de um código como "en-US" ou "pt". */
export function matchUiLocale(value: string | null | undefined): UiLocale | null {
  if (!value) return null;
  const lower = value.trim().toLowerCase();
  if (lower.startsWith('pt')) return 'pt-BR';
  if (lower.startsWith('en')) return 'en';
  return null;
}

export type TranslationParams = Record<string, string | number | null | undefined>;

function interpolate(text: string, params?: TranslationParams): string {
  if (!params) return text;
  return text.replace(/\{([A-Za-z0-9_]+)\}/g, (whole, name: string) =>
    Object.prototype.hasOwnProperty.call(params, name) ? String(params[name] ?? '') : whole,
  );
}

/** Traduz um texto da interface para o idioma atual. */
export function t(text: string, params?: TranslationParams): string {
  return translate(currentLocale(), text, params);
}

/** Traduz para um idioma específico (útil fora do idioma atual). */
export function translate(locale: UiLocale, text: string, params?: TranslationParams): string {
  const catalog = catalogs[locale];
  const translated = catalog?.[text];
  return interpolate(translated && translated.length > 0 ? translated : text, params);
}

const patternCache = new Map<UiLocale, Array<{ regex: RegExp; names: string[]; key: string }>>();

function escapeRegex(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Traduz uma mensagem já montada em português (por exemplo, criada antes de se
 * saber o idioma do pedido). Procura o texto exato e, se não achar, um texto
 * do catálogo com variáveis que case com a mensagem. Sem tradução, devolve a
 * mensagem como está.
 */
export function translateMessage(locale: UiLocale, message: string): string {
  const catalog = catalogs[locale];
  if (!catalog) return message;
  const exact = catalog[message];
  if (exact) return exact;
  let patterns = patternCache.get(locale);
  if (!patterns) {
    patterns = [];
    for (const key of Object.keys(catalog)) {
      if (!catalog[key] || !/\{[A-Za-z0-9_]+\}/.test(key)) continue;
      const names: string[] = [];
      const source = key
        .split(/(\{[A-Za-z0-9_]+\})/)
        .map((part) => {
          const match = /^\{([A-Za-z0-9_]+)\}$/.exec(part);
          if (!match) return escapeRegex(part);
          names.push(match[1]!);
          return '([\\s\\S]*?)';
        })
        .join('');
      patterns.push({ regex: new RegExp(`^${source}$`), names, key });
    }
    // Os mais específicos primeiro: "{0} de {1}" casaria com quase tudo.
    const literalLength = (key: string) => key.replace(/\{[A-Za-z0-9_]+\}/g, '').length;
    patterns.sort((a, b) => literalLength(b.key) - literalLength(a.key));
    patternCache.set(locale, patterns);
  }
  for (const { regex, names, key } of patterns) {
    const match = regex.exec(message);
    if (!match) continue;
    const params: TranslationParams = {};
    names.forEach((name, index) => {
      params[name] = match[index + 1];
    });
    return translate(locale, key, params);
  }
  return message;
}

/** Etiqueta de idioma para `Intl` e `toLocale*String`. */
export function intlLocale(locale: UiLocale = currentLocale()): string {
  return locale === 'en' ? 'en-US' : 'pt-BR';
}

/** Para testes e ferramentas: o catálogo de um idioma. */
export function translationCatalog(locale: UiLocale): Readonly<Record<string, string>> {
  return catalogs[locale] ?? {};
}
