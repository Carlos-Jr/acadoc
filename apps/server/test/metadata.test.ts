import { defaultSettings, type DocumentSettings, type Project, type TemplateId } from '@editmytex/shared';
import { describe, expect, it } from 'vitest';

import { buildMetadata, metadataToYaml } from '../src/compiler/metadata.js';

function makeProject(
  template: TemplateId,
  overrides: Partial<DocumentSettings> = {},
): Project {
  const settings: DocumentSettings = {
    ...defaultSettings(template, 'Documento de teste'),
    ...overrides,
  };
  return {
    id: 'proj-1',
    title: 'Projeto de teste',
    template: settings.template,
    role: 'owner',
    ownerName: 'Ana Silva',
    updatedAt: '2026-01-01T00:00:00.000Z',
    createdAt: '2026-01-01T00:00:00.000Z',
    settings,
  };
}

describe('metadata dos blocos de código', () => {
  it('avisa o template quando há bloco de código', () => {
    const project = makeProject('dissertacao');

    expect(buildMetadata(project).codeBlocks).toBe(false);
    expect(
      buildMetadata(project, { figures: 0, tables: 0, charts: 0, codeBlocks: 0 }).codeBlocks,
    ).toBe(false);
    expect(
      buildMetadata(project, { figures: 0, tables: 0, charts: 0, codeBlocks: 3 }).codeBlocks,
    ).toBe(true);
  });
});

describe('metadata do rodapé', () => {
  it('não envia nada quando o rodapé está desligado (PDF inalterado)', () => {
    for (const project of [
      makeProject('dissertacao'),
      makeProject('artigo', { articleLayout: 'abnt' }),
    ]) {
      const metadata = buildMetadata(project);

      expect(metadata.footerEnabled).toBeUndefined();
      expect(metadata.footerLeft).toBeUndefined();
      expect(metadata.footerCenter).toBeUndefined();
      expect(metadata.footerRight).toBeUndefined();
      expect(metadata.footerSectionMark).toBeUndefined();
      expect(metadata.footerPageInFooter).toBeUndefined();
    }
  });

  it('distribui os três itens pelas posições escolhidas', () => {
    const project = makeProject('dissertacao', {
      footer: {
        pageNumber: { enabled: true, position: 'right' },
        documentTitle: { enabled: true, position: 'left' },
        sectionName: { enabled: true, position: 'center' },
      },
    });
    project.settings.info.title = 'Ação & Cia: 100%_teste';

    const metadata = buildMetadata(project);

    expect(metadata.footerEnabled).toBe(true);
    expect(metadata.footerLeft).toEqual([{ text: 'Ação \\& Cia: 100\\%\\_teste' }]);
    expect(metadata.footerCenter).toEqual([{ mark: true }]);
    expect(metadata.footerRight).toEqual([{ page: true }]);
    expect(metadata.footerSectionMark).toBe(true);
    expect(metadata.footerPageInFooter).toBe(true);
  });

  it('mantém o número no cabeçalho quando o rodapé traz só título e capítulo', () => {
    const project = makeProject('dissertacao', {
      footer: {
        pageNumber: { enabled: false, position: 'right' },
        documentTitle: { enabled: true, position: 'left' },
        sectionName: { enabled: true, position: 'center' },
      },
    });

    const metadata = buildMetadata(project);

    expect(metadata.footerEnabled).toBe(true);
    expect(metadata.footerLeft).toEqual([{ text: 'Documento de teste' }]);
    expect(metadata.footerCenter).toEqual([{ mark: true }]);
    expect(metadata.footerRight).toBeUndefined();
    // O número não está no rodapé: o template o imprime no canto superior direito.
    expect(metadata.footerPageInFooter).toBe(false);
  });

  it('no artigo, o número continua no rodapé central quando não é movido', () => {
    const project = makeProject('artigo', {
      articleLayout: 'abnt',
      footer: {
        pageNumber: { enabled: false, position: 'right' },
        documentTitle: { enabled: true, position: 'center' },
        sectionName: { enabled: false, position: 'center' },
      },
    });

    const metadata = buildMetadata(project);

    // Ordem da interface: número, depois o título, na mesma posição.
    expect(metadata.footerCenter).toEqual([{ page: true }, { text: 'Documento de teste' }]);
    expect(metadata.footerPageInFooter).toBe(true);
  });

  it('no artigo, o número vai para a posição escolhida quando o usuário move', () => {
    const project = makeProject('artigo', {
      articleLayout: 'abnt',
      footer: {
        pageNumber: { enabled: true, position: 'right' },
        documentTitle: { enabled: false, position: 'center' },
        sectionName: { enabled: false, position: 'center' },
      },
    });

    const metadata = buildMetadata(project);

    expect(metadata.footerRight).toEqual([{ page: true }]);
    expect(metadata.footerCenter).toBeUndefined();
  });


  it('mantém a ordem da interface quando dois itens dividem a posição', () => {
    const project = makeProject('tese', {
      footer: {
        pageNumber: { enabled: true, position: 'center' },
        documentTitle: { enabled: true, position: 'center' },
        sectionName: { enabled: true, position: 'center' },
      },
    });

    const metadata = buildMetadata(project);

    expect(metadata.footerCenter).toEqual([{ page: true }, { text: 'Documento de teste' }, { mark: true }]);
    expect(metadata.footerLeft).toBeUndefined();
    expect(metadata.footerRight).toBeUndefined();
  });

  it('usa o título do projeto quando o documento ainda não tem título', () => {
    const project = makeProject('tcc', {
      footer: {
        pageNumber: { enabled: false, position: 'right' },
        documentTitle: { enabled: true, position: 'right' },
        sectionName: { enabled: false, position: 'center' },
      },
    });
    project.settings.info.title = '';

    expect(buildMetadata(project).footerRight).toEqual([{ text: 'Projeto de teste' }]);
  });

  it('não cria item de título vazio', () => {
    const project = makeProject('tcc', {
      footer: {
        pageNumber: { enabled: false, position: 'right' },
        documentTitle: { enabled: true, position: 'left' },
        sectionName: { enabled: false, position: 'center' },
      },
    });
    project.settings.info.title = '';
    project.title = '';

    const metadata = buildMetadata(project);

    expect(metadata.footerEnabled).toBeUndefined();
    expect(metadata.footerLeft).toBeUndefined();
  });

  it('ignora o rodapé nos leiautes SBC e IEEE', () => {
    for (const articleLayout of ['sbc', 'ieee'] as const) {
      const project = makeProject('artigo', {
        articleLayout,
        footer: {
          pageNumber: { enabled: true, position: 'right' },
          documentTitle: { enabled: true, position: 'left' },
          sectionName: { enabled: true, position: 'center' },
        },
      });

      const metadata = buildMetadata(project);
      expect(metadata.footerEnabled).toBeUndefined();
      expect(metadata.footerSectionMark).toBeUndefined();
    }
  });

  it('vale para o artigo genérico e para o TCC', () => {
    const footer = {
      pageNumber: { enabled: true, position: 'right' as const },
      documentTitle: { enabled: false, position: 'left' as const },
      sectionName: { enabled: true, position: 'center' as const },
    };

    for (const project of [
      makeProject('artigo', { articleLayout: 'abnt', footer }),
      makeProject('tcc', { footer }),
    ]) {
      const metadata = buildMetadata(project);
      expect(metadata.footerEnabled).toBe(true);
      expect(metadata.footerRight).toEqual([{ page: true }]);
      expect(metadata.footerCenter).toEqual([{ mark: true }]);
    }
  });

  it('serializa os itens em YAML', () => {
    const project = makeProject('dissertacao', {
      footer: {
        pageNumber: { enabled: true, position: 'right' },
        documentTitle: { enabled: true, position: 'left' },
        sectionName: { enabled: true, position: 'center' },
      },
    });
    project.settings.info.title = 'Ação & Cia';

    const yaml = metadataToYaml(buildMetadata(project));

    expect(yaml).toContain('footerEnabled: true');
    expect(yaml).toContain('footerLeft: [{text: "Ação \\\\& Cia"}]');
    expect(yaml).toContain('footerCenter: [{mark: true}]');
    expect(yaml).toContain('footerRight: [{page: true}]');
    expect(yaml).toContain('footerSectionMark: true');
  });

  it('completa um rodapé parcial (configurações antigas)', () => {
    const project = makeProject('dissertacao');
    project.settings.footer = {
      pageNumber: { enabled: true, position: 'center' },
    } as unknown as DocumentSettings['footer'];

    const metadata = buildMetadata(project);

    expect(metadata.footerCenter).toEqual([{ page: true }]);
    expect(metadata.footerEnabled).toBe(true);
  });
});
