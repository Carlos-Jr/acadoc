import { describe, expect, it } from 'vitest';
import { decodeLatexText, parseBibtex } from './parse.js';

describe('parseBibtex', () => {
  it('lê entradas, @string, @comment e campos variados', () => {
    const source = `
      @string{revista = "Revista" # " de Teste"}
      @comment{@article{ignorada, title = {Não importar}}}
      @article{vaswani2017,
        author = {Vaswani, Ashish and Shazeer, Noam},
        title = {Attention is all you need},
        year = 2017,
        journal = revista,
        note = {Texto com {\\'a} e {\\~a} e {\\c{c}}},
      }
    `;

    const { entries, errors } = parseBibtex(source);

    expect(errors).toEqual([]);
    expect(entries).toHaveLength(1);
    expect(entries[0]).toEqual({
      key: 'vaswani2017',
      type: 'article',
      fields: {
        author: 'Vaswani, Ashish and Shazeer, Noam',
        title: 'Attention is all you need',
        year: '2017',
        journal: 'Revista de Teste',
        note: 'Texto com á e ã e ç',
      },
    });
  });

  it('remove chaves de agrupamento e resolve concatenação', () => {
    const source = `
      @book{livro,
        title = {Um {Grande} Título},
        publisher = "Editora {X}",
        year = 2020,
        note = {Use \\{ e \\} e \\& tudo},
      }
    `;

    const { entries, errors } = parseBibtex(source);

    expect(errors).toEqual([]);
    expect(entries[0]?.fields).toEqual({
      title: 'Um Grande Título',
      publisher: 'Editora X',
      year: '2020',
      note: 'Use { e } e & tudo',
    });
  });

  it('resolve macros sem decodificar duas vezes', () => {
    const source = `
      @string{abre = "\\{"}
      @misc{chave, note = abre # " texto " # abre}
    `;

    const { entries, errors } = parseBibtex(source);

    expect(errors).toEqual([]);
    expect(entries[0]?.fields.note).toBe('{ texto {');
  });

  it('suporta valores entre aspas, numéricos e concatenação com #', () => {
    const source = `
      @misc{exemplo,
        title = "A" # { B } # 2024,
        howpublished = "Online",
      }
    `;

    const { entries } = parseBibtex(source);

    expect(entries[0]?.fields.title).toBe('A B 2024');
    expect(entries[0]?.fields.howpublished).toBe('Online');
  });

  it('mapeia tipos conhecidos e desconhecidos', () => {
    const source = `
      @conference{anais, title = {Artigo}}
      @manual{manual, title = {Guia}}
      @phdthesis{tese, title = {Estudo}}
      @online{site, title = {Página}}
    `;

    const { entries } = parseBibtex(source);

    expect(entries.map((entry) => [entry.key, entry.type])).toEqual([
      ['anais', 'inproceedings'],
      ['manual', 'misc'],
      ['tese', 'phdthesis'],
      ['site', 'online'],
    ]);
  });

  it('aceita delimitadores com parênteses', () => {
    const { entries, errors } = parseBibtex('@article(chave, title = {Título})');

    expect(errors).toEqual([]);
    expect(entries[0]?.fields.title).toBe('Título');
  });

  it('registra erro e ignora entrada não fechada', () => {
    const { entries, errors } = parseBibtex('@article{semfechamento, title = {X}');

    expect(entries).toEqual([]);
    expect(errors[0]?.key).toBe('semfechamento');
    expect(errors[0]?.message).toContain('não foi fechada');
  });

  it('registra erro e ignora campo sem sinal de igual', () => {
    const { entries, errors } = parseBibtex('@article{chave, title {X}}');

    expect(entries).toEqual([]);
    expect(errors[0]?.key).toBe('chave');
    expect(errors[0]?.message).toContain('não tem "="');
  });

  it('registra erro e ignora valor inválido', () => {
    const { entries, errors } = parseBibtex('@article{chave, title = {X}, ano = }');

    expect(entries).toEqual([]);
    expect(errors[0]?.key).toBe('chave');
    expect(errors[0]?.message).toContain('Valor inválido');
  });

  it('registra erro para entrada sem chave', () => {
    const { entries, errors } = parseBibtex('@article{, title = {X}}');

    expect(entries).toEqual([]);
    expect(errors[0]?.message).toContain('não tem chave');
  });

  it('ignora texto fora das entradas', () => {
    const { entries } = parseBibtex('Arquivo exportado.\n\n@misc{chave, title = {X}}\n\nFim.');
    expect(entries).toHaveLength(1);
  });

  it('ignora entradas dentro de comentários com %', () => {
    const source = '% @article{ignorada, title = {X}}\n@misc{chave, title = {Y}}';
    const { entries, errors } = parseBibtex(source);

    expect(errors).toEqual([]);
    expect(entries.map((entry) => entry.key)).toEqual(['chave']);
  });

  it('não confunde arrobas soltas com entradas', () => {
    const { entries, errors } = parseBibtex('Contato: pessoa@exemplo.com\n@misc{chave, title = {X}}');

    expect(errors).toEqual([]);
    expect(entries).toHaveLength(1);
    expect(entries[0]?.key).toBe('chave');
  });

  it('aceita comentário entre a chave e a vírgula', () => {
    const source = '@misc{chave % comentário\n, title = {X}}';
    const { entries, errors } = parseBibtex(source);

    expect(errors).toEqual([]);
    expect(entries[0]?.key).toBe('chave');
    expect(entries[0]?.fields.title).toBe('X');
  });

  it('ignora comentários com %', () => {
    const source = `
      @article{chave,
        % comentário antes do campo
        title = {Título}, % comentário depois do campo
        year = 2024
      }
    `;

    const { entries, errors } = parseBibtex(source);

    expect(errors).toEqual([]);
    expect(entries[0]?.fields).toEqual({ title: 'Título', year: '2024' });
  });

  it('ignora @comment sem chaves', () => {
    const { entries, errors } = parseBibtex('@comment isto é um comentário\n@misc{chave, title = {X}}');

    expect(errors).toEqual([]);
    expect(entries).toHaveLength(1);
    expect(entries[0]?.key).toBe('chave');
  });

  it('aceita entradas sem campos', () => {
    const { entries, errors } = parseBibtex('@misc{vazia}');

    expect(errors).toEqual([]);
    expect(entries).toEqual([{ key: 'vazia', type: 'misc', fields: {} }]);
  });
});

describe('decodeLatexText', () => {
  it('converte acentos e comandos LaTeX comuns', () => {
    const value = "{\\'a} {\\`a} {\\^a} {\\\"a} {\\~a} {\\c{c}} {\\'{\\i}} \\ss \\ae \\o";
    expect(decodeLatexText(value)).toBe('á à â ä ã ç í ß æ ø');
  });

  it('remove comandos de formatação mantendo o texto', () => {
    expect(decodeLatexText('\\textit{Texto} \\textbf{forte}')).toBe('Texto forte');
  });

  it('preserva nomes de programas TeX', () => {
    expect(decodeLatexText('Escrito em \\LaTeX{} e \\BibTeX')).toBe('Escrito em LaTeX e BibTeX');
  });

  it('converte comandos de til, circunflexo e barra invertida', () => {
    expect(decodeLatexText('a\\textasciitilde{}b e c\\textasciicircum{}d')).toBe('a~b e c^d');
    expect(decodeLatexText('pasta\\textbackslash{}subpasta')).toBe('pasta\\subpasta');
  });
});
