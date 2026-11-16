import { describe, expect, it } from 'vitest';

import {
  CODE_THEMES,
  CODE_THEME_LABELS,
  DEFAULT_CODE_THEME,
  DEFAULT_FOOTER,
  FOOTER_POSITION_LABELS,
  defaultFooter,
  defaultSettings,
  normalizeCodeTheme,
  normalizeFooter,
} from './defaults.js';

describe('rodapé padrão', () => {
  it('chega desligado, com as posições iniciais do padrão ABNT', () => {
    expect(DEFAULT_FOOTER).toEqual({
      pageNumber: { enabled: false, position: 'right' },
      documentTitle: { enabled: false, position: 'left' },
      sectionName: { enabled: false, position: 'center' },
    });
  });

  it('acompanha as configurações padrão do documento', () => {
    for (const template of ['artigo', 'tcc', 'dissertacao', 'tese'] as const) {
      expect(defaultSettings(template, 'Trabalho').footer).toEqual(DEFAULT_FOOTER);
    }
  });

  it('entrega cópias independentes do padrão', () => {
    const first = defaultFooter();
    first.pageNumber.enabled = true;
    first.documentTitle.position = 'center';

    expect(DEFAULT_FOOTER.pageNumber.enabled).toBe(false);
    expect(DEFAULT_FOOTER.documentTitle.position).toBe('left');
    expect(defaultFooter()).toEqual(DEFAULT_FOOTER);
    expect(defaultSettings('tcc').footer).not.toBe(DEFAULT_FOOTER);
  });

  it('tem rótulo em português para cada posição', () => {
    expect(FOOTER_POSITION_LABELS).toEqual({
      left: 'Esquerda',
      center: 'Centro',
      right: 'Direita',
    });
  });
});

describe('normalizeFooter', () => {
  it('completa um rodapé ausente (projetos antigos)', () => {
    expect(normalizeFooter(undefined)).toEqual(DEFAULT_FOOTER);
    expect(normalizeFooter(null)).toEqual(DEFAULT_FOOTER);
  });

  it('preserva as escolhas válidas e completa o que faltar', () => {
    const footer = normalizeFooter({
      pageNumber: { enabled: true, position: 'center' },
      sectionName: { enabled: true },
    });

    expect(footer).toEqual({
      pageNumber: { enabled: true, position: 'center' },
      documentTitle: { enabled: false, position: 'left' },
      sectionName: { enabled: true, position: 'center' },
    });
  });

  it('descarta valores inválidos sem quebrar', () => {
    const footer = normalizeFooter({
      pageNumber: { enabled: 'sim', position: 'top' },
      documentTitle: 'ligado',
      sectionName: { enabled: true, position: 3 },
    });

    expect(footer).toEqual({
      pageNumber: { enabled: false, position: 'right' },
      documentTitle: { enabled: false, position: 'left' },
      sectionName: { enabled: true, position: 'center' },
    });
  });

  it('não altera o objeto recebido', () => {
    const raw = { pageNumber: { enabled: true, position: 'left' } };
    const footer = normalizeFooter(raw);
    footer.pageNumber.position = 'right';

    expect(raw.pageNumber.position).toBe('left');
  });
});

describe('tema dos blocos de código', () => {
  it('chega em preto e branco, para o PDF não mudar para quem não mexer', () => {
    expect(DEFAULT_CODE_THEME).toBe('monochrome');

    for (const template of ['artigo', 'tcc', 'dissertacao', 'tese'] as const) {
      expect(defaultSettings(template, 'Trabalho').codeTheme).toBe('monochrome');
    }
  });

  it('oferece preto e branco, tons de cinza e quatro temas coloridos', () => {
    expect(CODE_THEMES).toEqual(['monochrome', 'gray', 'pygments', 'tango', 'kate', 'haddock']);
    expect(Object.keys(CODE_THEME_LABELS)).toEqual([...CODE_THEMES]);
    expect(CODE_THEME_LABELS.monochrome).toBe('Preto e branco');
    expect(CODE_THEME_LABELS.gray).toBe('Tons de cinza');
  });

  it('completa configurações antigas sem o campo', () => {
    expect(normalizeCodeTheme(undefined)).toBe('monochrome');
    expect(normalizeCodeTheme(null)).toBe('monochrome');
    expect(normalizeCodeTheme('')).toBe('monochrome');
  });

  it('descarta valores inválidos e preserva os válidos', () => {
    expect(normalizeCodeTheme('preto')).toBe('monochrome');
    expect(normalizeCodeTheme(3)).toBe('monochrome');
    for (const theme of CODE_THEMES) {
      expect(normalizeCodeTheme(theme)).toBe(theme);
    }
  });
});
