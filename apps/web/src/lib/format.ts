/** Formatações de texto usadas na interface. */

import { intlLocale, t } from '@editmytex/shared';
const dateFormatter = new Intl.DateTimeFormat(intlLocale(), {
  day: '2-digit',
  month: 'short',
  year: 'numeric',
});

const dateTimeFormatter = new Intl.DateTimeFormat(intlLocale(), {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});

export function formatDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return dateFormatter.format(date);
}

export function formatDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return dateTimeFormatter.format(date);
}

/** Iniciais para o avatar do menu de usuário. */
export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  const first = parts[0]?.[0] ?? '';
  const last = parts.length > 1 ? (parts[parts.length - 1]?.[0] ?? '') : '';
  return `${first}${last}`.toUpperCase();
}

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** Data relativa curta, ex.: "há 5 min", "há 2 dias", "há 3 meses". */
export function formatRelativeDate(iso: string, now = Date.now()): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';

  const elapsed = now - date.getTime();
  if (elapsed < MINUTE) return t('agora mesmo');

  if (elapsed < HOUR) {
    return t('há {0} min', { 0: Math.max(1, Math.floor(elapsed / MINUTE)) });
  }
  if (elapsed < DAY) {
    return t('há {0} h', { 0: Math.floor(elapsed / HOUR) });
  }

  const days = Math.floor(elapsed / DAY);
  if (days < 7) return t('há {days} {0}', { days, 0: days === 1 ? t('dia') : t('dias') });
  if (days < 30) {
    const weeks = Math.floor(days / 7);
    return t('há {weeks} {0}', { weeks, 0: weeks === 1 ? t('semana') : t('semanas') });
  }
  if (days < 365) {
    const months = Math.max(1, Math.floor(days / 30));
    return t('há {months} {0}', { months, 0: months === 1 ? t('mês') : t('meses') });
  }

  const years = Math.max(1, Math.floor(days / 365));
  return t('há {years} {0}', { years, 0: years === 1 ? t('ano') : t('anos') });
}

/** Divide uma lista de palavras-chave digitada com vírgulas. */
export function parseKeywords(value: string): string[] {
  return value
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
}

export function formatKeywords(values: string[]): string {
  return values.join(', ');
}
