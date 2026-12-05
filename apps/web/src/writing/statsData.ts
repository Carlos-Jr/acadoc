import type { WritingDay } from '@editmytex/shared';
import { intlLocale, t } from '@editmytex/shared';

/** Cálculos puros do painel de estatísticas e do gráfico de barras. */

export interface ChartDay {
  /** AAAA-MM-DD no fuso local. */
  date: string;
  words: number;
  isToday: boolean;
  label: string;
}

export interface ChartBar extends ChartDay {
  x: number;
  y: number;
  width: number;
  height: number;
  negative: boolean;
}

/** Chave AAAA-MM-DD no fuso local (o servidor grava no fuso dele; o painel é local). */
export function localDateKey(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function shiftDays(date: Date, delta: number): Date {
  // Meio-dia evita surpresas com horário de verão.
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + delta, 12, 0, 0, 0);
}

function dayLabel(date: Date): string {
  return date.toLocaleDateString(intlLocale(), { day: '2-digit', month: '2-digit' });
}

/** Série dos últimos `count` dias, preenchendo com zero os dias sem registro. */
export function buildRecentDays(
  days: WritingDay[],
  today: Date = new Date(),
  count = 30,
): ChartDay[] {
  const byDate = new Map(days.map((day) => [day.date, day.words]));
  const result: ChartDay[] = [];
  for (let offset = count - 1; offset >= 0; offset -= 1) {
    const date = shiftDays(today, -offset);
    const key = localDateKey(date);
    result.push({
      date: key,
      words: byDate.get(key) ?? 0,
      isToday: offset === 0,
      label: offset === 0 ? t('hoje') : dayLabel(date),
    });
  }
  return result;
}

/** Saldo de palavras de um dia específico. */
export function wordsOn(days: WritingDay[], date: Date = new Date()): number {
  const key = localDateKey(date);
  return days.find((day) => day.date === key)?.words ?? 0;
}

/** Progresso da meta, limitado entre 0 e 100 (negativo vira 0). */
export function goalProgress(words: number, goal: number | null): number {
  if (!goal || goal <= 0) return 0;
  return Math.max(0, Math.min(100, Math.round((words / goal) * 100)));
}

export interface ChartOptions {
  width?: number;
  height?: number;
  gap?: number;
}

/**
 * Geometria das barras (SVG): dias com saldo negativo aparecem como uma marca
 * discreta na base, sem inverter o gráfico.
 */
export function chartBars(days: ChartDay[], options: ChartOptions = {}): ChartBar[] {
  const width = options.width ?? 300;
  const height = options.height ?? 84;
  const gap = options.gap ?? 3;
  if (days.length === 0) return [];

  const barWidth = Math.max(1, (width - gap * (days.length - 1)) / days.length);
  const maxWords = Math.max(1, ...days.map((day) => Math.max(0, day.words)));

  return days.map((day, index) => {
    const positive = Math.max(0, day.words);
    const barHeight =
      positive === 0 ? 1 : Math.max(2, Math.round((positive / maxWords) * height));
    return {
      ...day,
      x: Math.round(index * (barWidth + gap) * 10) / 10,
      y: height - barHeight,
      width: Math.round(barWidth * 10) / 10,
      height: barHeight,
      negative: day.words < 0,
    };
  });
}

/** Formata o saldo de hoje com sinal explícito. */
export function formatSignedWords(words: number): string {
  const sign = words > 0 ? '+' : '';
  return `${sign}${words.toLocaleString(intlLocale())}`;
}
