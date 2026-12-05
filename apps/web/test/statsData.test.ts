import { describe, expect, it } from 'vitest';
import type { WritingDay } from '@editmytex/shared';
import {
  buildRecentDays,
  chartBars,
  formatSignedWords,
  goalProgress,
  localDateKey,
  wordsOn,
} from '../src/writing/statsData';

const today = new Date(2026, 10, 15, 12, 0, 0, 0); // 15/11/2026

const days: WritingDay[] = [
  { date: '2026-11-15', words: 120 },
  { date: '2026-11-14', words: 0 },
  { date: '2026-10-17', words: 5 },
  { date: '2026-11-10', words: -8 },
];

describe('localDateKey', () => {
  it('formata no fuso local', () => {
    expect(localDateKey(today)).toBe('2026-11-15');
    expect(localDateKey(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05');
  });
});

describe('buildRecentDays', () => {
  const series = buildRecentDays(days, today);

  it('devolve 30 dias terminando hoje', () => {
    expect(series).toHaveLength(30);
    expect(series[0]?.date).toBe('2026-10-17');
    expect(series[29]?.date).toBe('2026-11-15');
    expect(series[29]?.isToday).toBe(true);
    expect(series[29]?.label).toBe('hoje');
  });

  it('preenche com zero os dias sem registro', () => {
    expect(series[0]?.words).toBe(5);
    expect(series[1]?.words).toBe(0);
    expect(series[29]?.words).toBe(120);
  });

  it('aceita uma janela diferente', () => {
    expect(buildRecentDays(days, today, 7)).toHaveLength(7);
  });
});

describe('wordsOn', () => {
  it('devolve o saldo do dia informado', () => {
    expect(wordsOn(days, today)).toBe(120);
    expect(wordsOn(days, new Date(2026, 10, 10, 12))).toBe(-8);
    expect(wordsOn(days, new Date(2026, 10, 9, 12))).toBe(0);
  });
});

describe('goalProgress', () => {
  it('calcula e limita o progresso entre 0 e 100', () => {
    expect(goalProgress(120, 500)).toBe(24);
    expect(goalProgress(-20, 500)).toBe(0);
    expect(goalProgress(600, 500)).toBe(100);
    expect(goalProgress(100, null)).toBe(0);
    expect(goalProgress(100, 0)).toBe(0);
  });
});

describe('chartBars', () => {
  const bars = chartBars(
    [
      { date: '2026-11-13', words: 0, isToday: false, label: '13/11' },
      { date: '2026-11-14', words: 10, isToday: false, label: '14/11' },
      { date: '2026-11-15', words: 20, isToday: true, label: 'hoje' },
    ],
    { width: 300, height: 80, gap: 0 },
  );

  it('escala as barras pela maior contagem', () => {
    expect(bars).toHaveLength(3);
    expect(bars[0]?.height).toBe(1);
    expect(bars[1]?.height).toBe(40);
    expect(bars[2]?.height).toBe(80);
    expect(bars[2]?.y).toBe(0);
  });

  it('divide a largura igualmente e posiciona as barras', () => {
    expect(bars[0]?.x).toBe(0);
    expect(bars[1]?.x).toBe(100);
    expect(bars[2]?.x).toBe(200);
    expect(bars[0]?.width).toBe(100);
  });

  it('marca dias negativos sem inverter o gráfico', () => {
    const [negative] = chartBars([
      { date: '2026-11-15', words: -12, isToday: true, label: 'hoje' },
    ]);
    expect(negative?.negative).toBe(true);
    expect(negative?.height).toBe(1);
  });

  it('devolve lista vazia sem dias', () => {
    expect(chartBars([])).toEqual([]);
  });
});

describe('formatSignedWords', () => {
  it('mostra o sinal apenas quando positivo', () => {
    expect(formatSignedWords(120)).toBe('+120');
    expect(formatSignedWords(0)).toBe('0');
    expect(formatSignedWords(-5)).toBe('-5');
    expect(formatSignedWords(1200)).toBe('+1.200');
  });
});
