import { describe, expect, it } from 'vitest';
import { formatRelativeDate } from '../src/lib/format';

const now = Date.UTC(2024, 0, 10, 12, 0, 0);

function iso(offsetMs: number): string {
  return new Date(now - offsetMs).toISOString();
}

describe('formatRelativeDate', () => {
  it('mostra "agora mesmo" para instantes recentes', () => {
    expect(formatRelativeDate(iso(30_000), now)).toBe('agora mesmo');
  });

  it('usa minutos, horas e dias', () => {
    expect(formatRelativeDate(iso(5 * 60_000), now)).toBe('há 5 min');
    expect(formatRelativeDate(iso(3 * 3_600_000), now)).toBe('há 3 h');
    expect(formatRelativeDate(iso(1 * 86_400_000), now)).toBe('há 1 dia');
    expect(formatRelativeDate(iso(2 * 86_400_000), now)).toBe('há 2 dias');
  });

  it('usa semanas, meses e anos', () => {
    expect(formatRelativeDate(iso(20 * 86_400_000), now)).toBe('há 2 semanas');
    expect(formatRelativeDate(iso(90 * 86_400_000), now)).toBe('há 3 meses');
    expect(formatRelativeDate(iso(800 * 86_400_000), now)).toBe('há 2 anos');
  });

  it('devolve texto vazio para data inválida', () => {
    expect(formatRelativeDate('não é data', now)).toBe('');
  });
});
