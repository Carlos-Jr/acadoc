import { afterEach, describe, expect, it } from 'vitest';

import {
  DEFAULT_UI_LOCALE,
  matchUiLocale,
  setLocaleResolver,
  t,
  translate,
  translateMessage,
  translationCatalog,
} from './index.js';
// @ts-expect-error: script em JavaScript, sem declarações de tipo.
import { missingTranslations } from '../../../../scripts/i18n.mjs';

afterEach(() => setLocaleResolver(() => DEFAULT_UI_LOCALE));

describe('tradução da interface', () => {
  it('em português devolve o próprio texto, com as variáveis', () => {
    expect(t('Gerar PDF')).toBe('Gerar PDF');
    expect(t('Capítulo {0}', { 0: 3 })).toBe('Capítulo 3');
    // Chaves sem valor correspondente ficam como estão (LaTeX, por exemplo).
    expect(t('x^{2} e {nome}', { nome: 'Ana' })).toBe('x^{2} e Ana');
  });

  it('em inglês usa o catálogo e cai no português quando falta a tradução', () => {
    setLocaleResolver(() => 'en');
    expect(t('Gerar PDF')).toBe('Generate PDF');
    expect(t('Texto que não está no catálogo')).toBe('Texto que não está no catálogo');
    expect(translate('pt-BR', 'Gerar PDF')).toBe('Gerar PDF');
  });

  it('traduz mensagens já montadas em português, inclusive com variáveis', () => {
    expect(translateMessage('en', 'Recurso não encontrado.')).toBe(
      translationCatalog('en')['Recurso não encontrado.'],
    );
    const key = Object.keys(translationCatalog('en')).find((item) => item.includes('{ratePerHour}'));
    expect(key).toBeTruthy();
    const montada = key!.replace('{ratePerHour}', '30');
    expect(translateMessage('en', montada)).toBe(translate('en', key!, { ratePerHour: '30' }));
    expect(translateMessage('pt-BR', montada)).toBe(montada);
  });

  it('reconhece o idioma pelo código do navegador', () => {
    expect(matchUiLocale('pt-PT')).toBe('pt-BR');
    expect(matchUiLocale('en-GB')).toBe('en');
    expect(matchUiLocale('es')).toBeNull();
  });

  it('todos os textos do código têm tradução para o inglês', () => {
    expect(missingTranslations(translationCatalog('en'))).toEqual([]);
  });

  it('as traduções mantêm as variáveis do texto original', () => {
    const problems = Object.entries(translationCatalog('en')).filter(([key, value]) =>
      (key.match(/\{[A-Za-z0-9_]+\}/g) ?? []).some((name) => !value.includes(name)),
    );
    expect(problems).toEqual([]);
  });
});
