/**
 * Idioma da interface no navegador.
 *
 * Importado antes de qualquer outro módulo em main.tsx: os textos definidos no
 * carregamento dos módulos (comandos, rótulos) já saem no idioma escolhido.
 * Trocar o idioma recarrega a página.
 *
 * A escolha fica no localStorage; o cookie `editmytex_lang` leva o idioma ao
 * servidor em todos os pedidos (mensagens de erro e do Assistente).
 */
import {
  DEFAULT_UI_LOCALE,
  intlLocale,
  isUiLocale,
  matchUiLocale,
  setLocaleResolver,
  type UiLocale,
} from '@editmytex/shared';

export const LOCALE_STORAGE_KEY = 'editmytex-idioma';
const LOCALE_COOKIE = 'editmytex_lang';

/** Prefixo das chaves locais antes da troca do nome do projeto. */
const LEGACY_PREFIX = 'acadoc';
const CURRENT_PREFIX = 'editmytex';

/**
 * Copia para os nomes novos as preferências e os dados locais salvos com o
 * nome anterior do projeto (sessão de presença, textos guardados, painéis).
 * Nada é apagado: as chaves antigas continuam onde estavam.
 */
export function migrateLegacyStorage(storage: Storage): void {
  const keys: string[] = [];
  for (let index = 0; index < storage.length; index++) {
    const key = storage.key(index);
    if (key && key.startsWith(LEGACY_PREFIX)) keys.push(key);
  }
  for (const key of keys) {
    const next = CURRENT_PREFIX + key.slice(LEGACY_PREFIX.length);
    const value = storage.getItem(key);
    if (value !== null && storage.getItem(next) === null) storage.setItem(next, value);
  }
}

function safely(run: () => void): void {
  try {
    run();
  } catch {
    // Armazenamento bloqueado (navegação privada): segue sem migrar.
  }
}

/** Idioma preferido pelo navegador: português se aparecer na lista, senão inglês. */
export function detectBrowserLocale(languages: readonly string[]): UiLocale {
  const matches = languages.map((language) => matchUiLocale(language));
  if (matches.includes('pt-BR')) return 'pt-BR';
  if (matches.includes('en')) return 'en';
  return languages.length > 0 ? 'en' : DEFAULT_UI_LOCALE;
}

function readSavedLocale(): UiLocale | null {
  try {
    const saved = localStorage.getItem(LOCALE_STORAGE_KEY);
    return isUiLocale(saved) ? saved : null;
  } catch {
    return null;
  }
}

function initialLocale(): UiLocale {
  const saved = readSavedLocale();
  if (saved) return saved;
  if (typeof navigator === 'undefined') return DEFAULT_UI_LOCALE;
  const languages = navigator.languages?.length ? navigator.languages : [navigator.language];
  return detectBrowserLocale(languages.filter(Boolean));
}

function writeCookie(locale: UiLocale): void {
  document.cookie = `${LOCALE_COOKIE}=${locale}; path=/; max-age=31536000; SameSite=Lax`;
}

if (typeof window !== 'undefined') {
  safely(() => migrateLegacyStorage(window.localStorage));
  safely(() => migrateLegacyStorage(window.sessionStorage));
}

let current: UiLocale = typeof window === 'undefined' ? DEFAULT_UI_LOCALE : initialLocale();
setLocaleResolver(() => current);

if (typeof document !== 'undefined') {
  document.documentElement.lang = intlLocale(current) === 'en-US' ? 'en' : 'pt-BR';
  writeCookie(current);
}

export function uiLocale(): UiLocale {
  return current;
}

/** O outro idioma disponível (o seletor alterna entre os dois). */
export function otherUiLocale(): UiLocale {
  return current === 'en' ? 'pt-BR' : 'en';
}

/** Troca o idioma da interface e recarrega a página. */
export function setUiLocale(locale: UiLocale): void {
  if (locale === current) return;
  safely(() => localStorage.setItem(LOCALE_STORAGE_KEY, locale));
  writeCookie(locale);
  current = locale;
  window.location.reload();
}
