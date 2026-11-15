import { describe, expect, it } from 'vitest';
import { isValidLabel, slugLabel } from './labels.js';

describe('slugLabel', () => {
  it('converte texto com acentos e espaços', () => {
    expect(slugLabel('fig', 'Arquitetura do Sistema')).toBe('fig-arquitetura-do-sistema');
    expect(slugLabel('tab', 'Ação e Reação')).toBe('tab-acao-e-reacao');
    expect(slugLabel('eq', 'Energia cinética')).toBe('eq-energia-cinetica');
  });

  it('remove pontuação e colapsa separadores', () => {
    expect(slugLabel('fig', '  Resultados (2024) -- final!  ')).toBe('fig-resultados-2024-final');
    expect(slugLabel('tab', 'A___B')).toBe('tab-a-b');
  });

  it('mantém letras e dígitos', () => {
    expect(slugLabel('eq', 'E = mc2')).toBe('eq-e-mc2');
  });

  it('usa um sufixo padrão quando o texto não gera slug', () => {
    expect(slugLabel('fig', '!!!')).toBe('fig-sem-titulo');
    expect(slugLabel('fig', '')).toBe('fig-sem-titulo');
  });
});

describe('isValidLabel', () => {
  it('aceita labels dos três tipos', () => {
    expect(isValidLabel('fig-arquitetura')).toBe(true);
    expect(isValidLabel('tab-resultados-2024')).toBe(true);
    expect(isValidLabel('eq-energia')).toBe(true);
  });

  it('recusa labels malformados', () => {
    expect(isValidLabel('fig-Arquitetura')).toBe(false);
    expect(isValidLabel('fig-arquitetura_1')).toBe(false);
    expect(isValidLabel('img-arquitetura')).toBe(false);
    expect(isValidLabel('fig-')).toBe(false);
    expect(isValidLabel('fig--arquitetura')).toBe(false);
    expect(isValidLabel('fig-arquitetura-')).toBe(false);
    expect(isValidLabel('fig ção')).toBe(false);
  });
});
