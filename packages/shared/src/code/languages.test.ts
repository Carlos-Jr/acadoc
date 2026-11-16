import { describe, expect, it } from 'vitest';

import { CODE_LANGUAGES } from '../types.js';
import { codeLanguageLabel, isCodeLanguage, normalizeCodeLanguage } from './languages.js';

describe('linguagens dos blocos de código', () => {
  it('reconhece exatamente os ids do contrato', () => {
    for (const language of CODE_LANGUAGES) {
      expect(isCodeLanguage(language.id), language.id).toBe(true);
      expect(normalizeCodeLanguage(language.id)).toBe(language.id);
    }
    expect(isCodeLanguage('cobol')).toBe(false);
    expect(isCodeLanguage(null)).toBe(false);
  });

  it('traduz os nomes usados no LaTeX colado, sem diferenciar caixa', () => {
    const cases: [string, string | null][] = [
      ['Python', 'python'],
      ['PYTHON', 'python'],
      ['py', 'python'],
      ['R', 'r'],
      ['Matlab', 'matlab'],
      ['Octave', 'matlab'],
      ['C++', 'cpp'],
      ['cpp', 'cpp'],
      ['C', 'c'],
      ['Java', 'java'],
      ['JavaScript', 'javascript'],
      ['js', 'javascript'],
      ['TypeScript', 'typescript'],
      ['ts', 'typescript'],
      ['SQL', 'sql'],
      ['postgresql', 'sql'],
      ['sh', 'bash'],
      ['Shell', 'bash'],
      ['bash', 'bash'],
      ['Fortran', 'fortran'],
      ['f90', 'fortran'],
      ['LaTeX', 'latex'],
      ['tex', 'latex'],
      ['json', 'json'],
      ['HTML', 'xml'],
      ['xml', 'xml'],
      ['YAML', 'yaml'],
      ['yml', 'yaml'],
    ];

    for (const [name, expected] of cases) {
      expect(normalizeCodeLanguage(name), name).toBe(expected);
    }
  });

  it('aceita as formas de atributo do Pandoc e do editor', () => {
    expect(normalizeCodeLanguage('.python')).toBe('python');
    expect(normalizeCodeLanguage('{.python}')).toBe('python');
    expect(normalizeCodeLanguage('  python  ')).toBe('python');
  });

  it('devolve null para linguagem desconhecida ou vazia', () => {
    expect(normalizeCodeLanguage('cobol')).toBeNull();
    expect(normalizeCodeLanguage('')).toBeNull();
    expect(normalizeCodeLanguage('   ')).toBeNull();
    expect(normalizeCodeLanguage(undefined)).toBeNull();
    expect(normalizeCodeLanguage(42)).toBeNull();
  });

  it('dá um rótulo em português para o seletor', () => {
    expect(codeLanguageLabel('cpp')).toBe('C++');
    expect(codeLanguageLabel('C++')).toBe('C++');
    expect(codeLanguageLabel('bash')).toBe('Shell (Bash)');
    expect(codeLanguageLabel(null)).toBe('Texto simples');
    expect(codeLanguageLabel('cobol')).toBe('Texto simples');
  });
});
