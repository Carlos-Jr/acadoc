import { describe, expect, it } from 'vitest';
import { defaultSettings } from '@editmytex/shared';
import {
  prepareDraft,
  prepareSettingsForSave,
  withAuthorDetails,
} from '../src/dialogs/settings/save';

describe('rascunho das configurações', () => {
  it('cria authorDetails a partir dos autores de projetos antigos', () => {
    const settings = defaultSettings('tcc', 'Meu trabalho');
    settings.info.authors = ['Ana Silva', 'Bruno Lima'];
    const draft = prepareDraft(settings);
    expect(draft.info.authorDetails).toEqual([
      { name: 'Ana Silva', affiliation: '', email: '' },
      { name: 'Bruno Lima', affiliation: '', email: '' },
    ]);
    expect(draft.info.authors).toEqual(['Ana Silva', 'Bruno Lima']);
  });

  it('não altera as configurações originais', () => {
    const settings = defaultSettings('tcc', 'Meu trabalho');
    const draft = prepareDraft(settings);
    draft.info.title = 'Outro título';
    draft.pretextual.dedication = 'Dedicatória';
    expect(settings.info.title).toBe('Meu trabalho');
    expect(settings.pretextual.dedication).toBe('');
  });

  it('deixa de usar APA em documentos antigos', () => {
    const settings = defaultSettings('artigo', 'Artigo');
    settings.citationStyle = 'apa';
    expect(prepareDraft(settings).citationStyle).toBe('abnt');
    expect(settings.citationStyle).toBe('apa');
  });

  it('completa configurações antigas sem os campos novos', () => {
    const settings = defaultSettings('tcc', 'Meu trabalho');
    const legacy = JSON.parse(JSON.stringify(settings)) as Record<string, unknown>;
    delete legacy.pretextual;
    delete legacy.footer;
    delete (legacy.elements as Record<string, unknown>).listOfAcronyms;

    const draft = prepareDraft(legacy as unknown as Parameters<typeof prepareDraft>[0]);
    expect(draft.pretextual).toEqual({
      dedication: '',
      acknowledgments: '',
      epigraph: '',
      epigraphAuthor: '',
    });
    expect(draft.footer).toEqual({
      pageNumber: { enabled: false, position: 'right' },
      documentTitle: { enabled: false, position: 'left' },
      sectionName: { enabled: false, position: 'center' },
    });
    expect(draft.elements.listOfAcronyms).toBe(true);
    expect(draft.info.authorDetails).toEqual([]);
  });

  it('preserva o rodapé já configurado e corrige valores inválidos', () => {
    const settings = defaultSettings('dissertacao', 'Dissertação');
    settings.footer = {
      pageNumber: { enabled: true, position: 'center' },
      documentTitle: { enabled: true, position: 'fora' as never },
      sectionName: { enabled: false, position: 'center' },
    };

    const draft = prepareDraft(settings);

    expect(draft.footer).toEqual({
      pageNumber: { enabled: true, position: 'center' },
      documentTitle: { enabled: true, position: 'left' },
      sectionName: { enabled: false, position: 'center' },
    });
    // O rascunho não compartilha o objeto com as configurações originais.
    draft.footer.pageNumber.enabled = false;
    expect(settings.footer.pageNumber.enabled).toBe(true);
  });

  it('mantém authors sincronizado com authorDetails', () => {
    const settings = defaultSettings('artigo', 'Artigo');
    const info = withAuthorDetails(settings.info, [
      { name: 'Ana', affiliation: 'UFPE', email: 'ana@ufpe.br' },
      { name: 'Bruno', affiliation: '', email: '' },
    ]);
    expect(info.authors).toEqual(['Ana', 'Bruno']);
    expect(info.authorDetails).toHaveLength(2);
  });
});

describe('configurações prontas para salvar', () => {
  it('remove autores vazios e limpa espaços', () => {
    const settings = defaultSettings('artigo', 'Artigo');
    settings.info.authorDetails = [
      { name: '  Ana Silva  ', affiliation: ' UFPE ', email: ' ana@ufpe.br ' },
      { name: '   ', affiliation: '', email: '' },
    ];
    const saved = prepareSettingsForSave(settings);
    expect(saved.info.authorDetails).toEqual([
      { name: 'Ana Silva', affiliation: 'UFPE', email: 'ana@ufpe.br' },
    ]);
    expect(saved.info.authors).toEqual(['Ana Silva']);
  });

  it('normaliza as palavras-chave (espaços e duplicadas)', () => {
    const settings = defaultSettings('artigo', 'Artigo');
    settings.info.keywordsPt = [' LLM ', 'llm', '', 'educação'];
    settings.info.keywordsEn = ['  '];
    const saved = prepareSettingsForSave(settings);
    expect(saved.info.keywordsPt).toEqual(['LLM', 'educação']);
    expect(saved.info.keywordsEn).toEqual([]);
  });

  it('preserva os elementos pré-textuais', () => {
    const settings = defaultSettings('dissertacao', 'Dissertação');
    settings.pretextual = {
      dedication: 'Aos meus pais.',
      acknowledgments: 'Ao orientador.',
      epigraph: 'Frase.',
      epigraphAuthor: 'Autor da frase',
    };
    const saved = prepareSettingsForSave(settings);
    expect(saved.pretextual.epigraphAuthor).toBe('Autor da frase');
    expect(saved.pretextual.dedication).toBe('Aos meus pais.');
  });
});
