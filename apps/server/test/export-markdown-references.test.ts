import { describe, expect, it } from 'vitest';
import { cleanReferencesSection } from '../src/compiler/export.js';

const SAIDA_DO_PANDOC = `# Introdução

Conforme a literatura (Lakatos; Marconi, 2017).

::: nota
Bloco do próprio texto.
:::

# Referências {#bibliography .unnumbered}

:::: {#refs .references .csl-bib-body entry-spacing="1"}
::: {#ref-lakatos2017 .csl-entry}
LAKATOS, Eva Maria; MARCONI, Marina de Andrade. **Fundamentos**. São Paulo: Atlas, 2017.
:::

::: {#ref-silva2020 .csl-entry}
SILVA, Ana. **Outro livro**. 2020.
:::
::::
`;

describe('cleanReferencesSection', () => {
  it('tira os atributos do título e as cercas das referências', () => {
    const out = cleanReferencesSection(SAIDA_DO_PANDOC);
    expect(out).toContain('# Referências\n\nLAKATOS, Eva Maria');
    expect(out).toContain('Atlas, 2017.\n\nSILVA, Ana. **Outro livro**. 2020.\n');
    expect(out).not.toContain('{#bibliography');
    expect(out).not.toContain('{#refs');
    expect(out).not.toContain('.csl-entry');
    expect(out.endsWith('2020.\n')).toBe(true);
  });

  it('não mexe no texto antes das referências', () => {
    const out = cleanReferencesSection(SAIDA_DO_PANDOC);
    expect(out).toContain('::: nota\nBloco do próprio texto.\n:::');
  });

  it('aceita o título em inglês e sem classes', () => {
    expect(cleanReferencesSection('## References {#bibliography}\n\nX.\n')).toBe('## References\n\nX.\n');
  });

  it('sem lista de referências, devolve o texto igual', () => {
    const md = '# Método {#sec-metodo}\n\n::: {#x}\ny\n:::\n';
    expect(cleanReferencesSection(md)).toBe(md);
  });
});
