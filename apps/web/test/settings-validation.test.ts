import { describe, expect, it } from 'vitest';
import { defaultSettings } from '@editmytex/shared';
import {
  abstractCounterText,
  abstractLabels,
  countWords,
  isValidEmail,
  keywordLabels,
  keywordsCounterText,
  missingFieldsMessage,
  missingRequiredFields,
  pendingByTab,
  pendingLabel,
  rangeState,
  requiredFieldsFor,
} from '../src/dialogs/settings/validation';

describe('campos obrigatórios por modelo', () => {
  it('pede autor, instituição, curso, cidade e orientador no TCC', () => {
    const fields = requiredFieldsFor('tcc').map((field) => field.label);
    expect(fields).toEqual(['Autor', 'Instituição', 'Curso', 'Cidade', 'Orientador']);
  });

  it('pede a área de concentração, o ano e o orientador na dissertação', () => {
    const fields = requiredFieldsFor('dissertacao').map((field) => field.label);
    expect(fields).toEqual([
      'Autor',
      'Instituição',
      'Área de concentração',
      'Cidade',
      'Ano',
      'Orientador',
    ]);
  });

  it('usa os termos do idioma do documento no artigo', () => {
    const pt = requiredFieldsFor('artigo', 'pt-BR').map((field) => field.label);
    const en = requiredFieldsFor('artigo', 'en').map((field) => field.label);
    expect(pt).toEqual(['Título do trabalho', 'Autor', 'Resumo', 'Palavras-chave']);
    expect(en).toEqual(['Título do trabalho', 'Autor', 'Abstract', 'Keywords']);
  });

  it('lista o que falta e conta as pendências por aba', () => {
    const settings = defaultSettings('tcc', 'Meu trabalho');
    const missing = missingRequiredFields(settings).map((field) => field.label);
    expect(missing).toEqual(['Autor', 'Instituição', 'Curso', 'Cidade', 'Orientador']);
    expect(pendingByTab(settings)).toEqual({ informacoes: 5 });
    expect(missingFieldsMessage(missingRequiredFields(settings))).toBe(
      'Preencha: Autor, Instituição, Curso, Cidade, Orientador.',
    );
  });

  it('considera os autores informados em authorDetails', () => {
    const settings = defaultSettings('dissertacao', 'Minha dissertação');
    settings.info.authorDetails = [{ name: 'Ana Silva', affiliation: '', email: '' }];
    expect(missingRequiredFields(settings).map((field) => field.key)).not.toContain('author');
  });

  it('não exige resumo quando o idioma principal já está preenchido', () => {
    const settings = defaultSettings('artigo', 'Meu artigo');
    settings.info.authorDetails = [{ name: 'Ana', affiliation: '', email: '' }];
    settings.info.abstractEn = 'An abstract.';
    settings.info.keywordsEn = ['LLM'];
    settings.language = 'en';
    expect(missingRequiredFields(settings)).toEqual([]);
  });

  it('aponta a epígrafe sem autor como pendência da aba pré-textuais', () => {
    const settings = defaultSettings('tcc', 'Meu trabalho');
    settings.pretextual.epigraph = 'A ciência é o que sabemos.';
    expect(pendingByTab(settings).pretextuais).toBe(1);
    settings.pretextual.epigraphAuthor = 'Bertrand Russell';
    expect(pendingByTab(settings).pretextuais).toBeUndefined();
  });

  it('formata o rótulo de pendências no singular e no plural', () => {
    expect(pendingLabel(1)).toBe('1 pendente');
    expect(pendingLabel(3)).toBe('3 pendentes');
  });
});

describe('resumo e palavras-chave', () => {
  const limits = { min: 150, max: 500, keywordsMin: 3, keywordsMax: 5 };

  it('conta palavras ignorando espaços extras', () => {
    expect(countWords('  uma   frase com quatro palavras ')).toBe(5);
    expect(countWords('   ')).toBe(0);
  });

  it('classifica a contagem em relação à faixa recomendada', () => {
    expect(rangeState(0, 150, 500)).toBe('below');
    expect(rangeState(149, 150, 500)).toBe('below');
    expect(rangeState(150, 150, 500)).toBe('within');
    expect(rangeState(500, 150, 500)).toBe('within');
    expect(rangeState(501, 150, 500)).toBe('above');
  });

  it('descreve a contagem com a faixa', () => {
    expect(abstractCounterText(120, limits)).toBe('120 palavras · recomendado: 150 a 500');
    expect(abstractCounterText(1, limits)).toContain('1 palavra');
    expect(keywordsCounterText(2, limits)).toBe('2 de 3 a 5 palavras-chave');
  });

  it('adapta os rótulos do resumo ao idioma do documento', () => {
    expect(abstractLabels('pt-BR')).toEqual({
      primary: 'Resumo',
      secondary: 'Abstract (opcional)',
    });
    expect(abstractLabels('en')).toEqual({
      primary: 'Abstract (principal)',
      secondary: 'Resumo em português (opcional)',
    });
    expect(keywordLabels('en')).toEqual({
      primary: 'Keywords (principal)',
      secondary: 'Palavras-chave em português (opcional)',
    });
  });

  it('valida e-mails apenas quando preenchidos', () => {
    expect(isValidEmail('')).toBe(true);
    expect(isValidEmail('ana@universidade.br')).toBe(true);
    expect(isValidEmail('ana.silva@ufpe.br')).toBe(true);
    expect(isValidEmail('ana@')).toBe(false);
    expect(isValidEmail('sem arroba')).toBe(false);
  });
});
