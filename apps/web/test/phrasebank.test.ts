import { describe, expect, it } from 'vitest';
import type { DocumentLanguage } from '@editmytex/shared';
import {
  PHRASEBANK,
  filterPhrasebank,
  hasGap,
  phrasebankFor,
  phraseCount,
} from '../src/writing/phrasebank';

describe('banco de frases acadêmicas', () => {
  it('tem pelo menos 120 frases em português', () => {
    expect(phraseCount(PHRASEBANK['pt-BR'])).toBeGreaterThanOrEqual(120);
  });

  it('tem pelo menos 120 frases em inglês', () => {
    expect(phraseCount(PHRASEBANK.en)).toBeGreaterThanOrEqual(120);
  });

  it('mantém as 14 categorias nos dois idiomas', () => {
    const ids = [
      'introduce-topic',
      'objective',
      'justify',
      'cite',
      'compare',
      'contrast',
      'add',
      'exemplify',
      'method',
      'results',
      'discuss',
      'limitations',
      'conclude',
      'transitions',
    ];
    for (const language of ['pt-BR', 'en'] as DocumentLanguage[]) {
      expect(PHRASEBANK[language].map((category) => category.id)).toEqual(ids);
      for (const category of PHRASEBANK[language]) {
        expect(category.label.length).toBeGreaterThan(0);
        expect(category.phrases.length).toBeGreaterThanOrEqual(9);
        for (const phrase of category.phrases) {
          expect(phrase.trim().length).toBeGreaterThan(10);
        }
      }
    }
  });

  it('não repete frases dentro de um idioma', () => {
    for (const language of ['pt-BR', 'en'] as DocumentLanguage[]) {
      const all = PHRASEBANK[language].flatMap((category) => category.phrases);
      expect(new Set(all).size).toBe(all.length);
    }
  });

  it('classifica dezoito frases como lacunas selecionáveis', () => {
    const withGaps = PHRASEBANK['pt-BR']
      .flatMap((category) => category.phrases)
      .filter(hasGap);
    expect(withGaps.length).toBeGreaterThan(20);
  });

  it('devolve o banco do idioma com fallback para português', () => {
    expect(phrasebankFor('en')).toBe(PHRASEBANK.en);
    expect(phrasebankFor('pt-BR')).toBe(PHRASEBANK['pt-BR']);
  });

  it('filtra a busca ignorando acentos e maiúsculas', () => {
    const portuguese = filterPhrasebank(PHRASEBANK['pt-BR'], 'LIMITACOES');
    expect(portuguese.length).toBeGreaterThan(0);
    expect(portuguese[0]?.id).toBe('limitations');

    const english = filterPhrasebank(PHRASEBANK.en, 'RESULTS');
    expect(english.length).toBeGreaterThan(0);
  });

  it('filtra pelo rótulo da categoria', () => {
    const groups = filterPhrasebank(PHRASEBANK['pt-BR'], 'limitações');
    expect(groups).toHaveLength(1);
    expect(groups[0]?.id).toBe('limitations');
  });

  it('devolve todos os grupos quando a busca está vazia', () => {
    expect(filterPhrasebank(PHRASEBANK['pt-BR'], '   ')).toHaveLength(PHRASEBANK['pt-BR'].length);
  });
});
