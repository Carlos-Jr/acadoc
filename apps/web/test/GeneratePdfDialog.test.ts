import { describe, expect, it } from 'vitest';
import { defaultSettings, type DocumentSettings, type Project } from '@editmytex/shared';
import { missingAcademicFields } from '../src/dialogs/GeneratePdfDialog';

function buildProject(settings: DocumentSettings): Project {
  return {
    id: 'p1',
    title: 'TCC',
    template: settings.template,
    updatedAt: '2024-01-01T00:00:00.000Z',
    role: 'owner',
    ownerName: 'Ana',
    createdAt: '2024-01-01T00:00:00.000Z',
    settings,
  };
}

describe('missingAcademicFields', () => {
  it('lista os campos que faltam na capa e na folha de rosto', () => {
    const settings = defaultSettings('tcc', 'Meu trabalho');
    expect(missingAcademicFields(buildProject(settings))).toEqual([
      'autor',
      'instituição',
      'cidade',
      'orientador',
    ]);
  });

  it('não reclama de cidade e ano quando estão preenchidos', () => {
    const settings = defaultSettings('tcc', 'Meu trabalho');
    settings.info.authors = ['Ana Silva'];
    settings.info.institution = 'Universidade X';
    settings.info.advisor = 'Prof. Souza';
    settings.info.city = 'Recife';
    expect(missingAcademicFields(buildProject(settings))).toEqual([]);
  });

  it('ignora o aviso quando capa e folha de rosto estão desligadas', () => {
    const settings = defaultSettings('artigo', 'Artigo');
    expect(missingAcademicFields(buildProject(settings))).toEqual([]);
  });

  it('não exige orientador sem folha de rosto', () => {
    const settings = defaultSettings('tcc', 'Meu trabalho');
    settings.elements.titlePage = false;
    settings.elements.cover = true;
    settings.info.city = 'Recife';
    settings.info.year = '2024';
    expect(missingAcademicFields(buildProject(settings))).toEqual(['autor', 'instituição']);
  });

  it('considera autores informados em authorDetails', () => {
    const settings = defaultSettings('tcc', 'Meu trabalho');
    settings.info.authorDetails = [{ name: 'Ana Silva', affiliation: '', email: '' }];
    settings.info.institution = 'Universidade X';
    settings.info.advisor = 'Prof. Souza';
    settings.info.city = 'Recife';
    expect(missingAcademicFields(buildProject(settings))).toEqual([]);
  });
});
