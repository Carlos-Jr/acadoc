import { describe, expect, it } from 'vitest';
import { acronymDefinedInContext } from './acronyms.js';
import { docToMarkdown } from './markdown/docToMarkdown.js';
import type { DocNode } from './types.js';

describe('acronymDefinedInContext', () => {
  it('sigla entre parênteses logo após a forma longa', () => {
    expect(acronymDefinedInContext('conversão de rotações por minuto (', ') para', 'rotações por minuto')).toBe(true);
  });

  it('forma longa antes, em itálico ou com outra caixa', () => {
    expect(
      acronymDefinedInContext('destaca-se a *Computational Fluid Dynamics* ', ' que permite', 'Computational Fluid Dynamics'),
    ).toBe(true);
    expect(
      acronymDefinedInContext('imagem de partículas (Particle Image Velocimetry, ', ') e a', 'particle image velocimetry'),
    ).toBe(true);
  });

  it('forma longa logo depois da sigla', () => {
    expect(acronymDefinedInContext('denominado ', ' (Run of Mine), consiste', 'Run of Mine')).toBe(true);
  });

  it('sem definição no texto: expande', () => {
    expect(acronymDefinedInContext('a concentração de ', ' em 192 mg', 'metil isobutil carbinol')).toBe(false);
  });
});

describe('docToMarkdown — siglas já definidas no texto', () => {
  const acronyms = [
    { id: '1', projectId: 'p', key: 'CFD', long: 'Computational Fluid Dynamics', createdAt: '' },
    { id: '2', projectId: 'p', key: 'MIBC', long: 'metil isobutil carbinol', createdAt: '' },
  ];
  const paragraph = (...content: DocNode[]): DocNode => ({ type: 'paragraph', content });
  const text = (value: string, marks?: DocNode['marks']): DocNode => ({ type: 'text', text: value, ...(marks ? { marks } : {}) });
  const acronym = (key: string): DocNode => ({ type: 'acronym', attrs: { key } });

  it('não duplica a forma longa escrita pelo autor e não expande depois', () => {
    const doc: DocNode = {
      type: 'doc',
      content: [
        paragraph(text('a '), text('Computational Fluid Dynamics', [{ type: 'italic' }]), text(' ('), acronym('CFD'), text(') permite')),
        paragraph(text('a '), acronym('CFD'), text(' e o '), acronym('MIBC'), text('.')),
      ],
    };
    const markdown = docToMarkdown(doc, { images: [], labelKinds: new Map(), acronyms });
    expect(markdown).toContain('*Computational Fluid Dynamics* (CFD) permite');
    expect(markdown).toContain('a CFD e o metil isobutil carbinol (MIBC).');
  });
});
