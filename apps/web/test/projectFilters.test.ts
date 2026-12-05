import { describe, expect, it } from 'vitest';
import type { ProjectSummary } from '@editmytex/shared';
import {
  canEditProject,
  countProjectsByTab,
  filterProjects,
  isSharedProject,
  normalizeSearch,
  projectsForTab,
  sortProjects,
} from '../src/app/projectFilters';

const base = {
  template: 'artigo' as const,
  ownerName: 'Ana Silva',
};

const mineRecent: ProjectSummary = {
  ...base,
  id: 'p1',
  title: 'Zeta: aprendizado profundo',
  updatedAt: '2024-02-01T00:00:00.000Z',
  role: 'owner',
};

const mineOlder: ProjectSummary = {
  ...base,
  id: 'p2',
  title: 'Ábaco: história da computação',
  updatedAt: '2024-01-01T00:00:00.000Z',
  role: 'owner',
};

const sharedAsEditor: ProjectSummary = {
  ...base,
  id: 'p3',
  title: 'Beta: visão computacional',
  updatedAt: '2024-03-01T00:00:00.000Z',
  role: 'editor',
  ownerName: 'Bruno Lima',
};

const sharedAsReviewer: ProjectSummary = {
  ...base,
  id: 'p4',
  title: 'Gama: revisão sistemática',
  updatedAt: '2023-12-01T00:00:00.000Z',
  role: 'reviewer',
  ownerName: 'Carla Souza',
};

const all = [mineRecent, mineOlder, sharedAsEditor, sharedAsReviewer];

describe('normalizeSearch', () => {
  it('remove acentos, caixa e espaços nas pontas', () => {
    expect(normalizeSearch('  Visão Computacional ')).toBe('visao computacional');
  });
});

describe('filterProjects', () => {
  it('devolve a lista intacta quando a busca está vazia', () => {
    const list = [mineRecent, sharedAsEditor];
    expect(filterProjects(list, '   ')).toBe(list);
  });

  it('filtra pelo título ignorando acentos e maiúsculas', () => {
    expect(filterProjects(all, 'COMPUTACIONAL')).toEqual([sharedAsEditor]);
    expect(filterProjects(all, 'abaco')).toEqual([mineOlder]);
  });

  it('não encontra nada quando o termo não existe', () => {
    expect(filterProjects(all, 'inexistente')).toEqual([]);
  });
});

describe('sortProjects', () => {
  it('ordena por edição recente sem alterar a lista original', () => {
    const original = [...all];
    expect(sortProjects(all, 'recent')).toEqual([
      sharedAsEditor,
      mineRecent,
      mineOlder,
      sharedAsReviewer,
    ]);
    expect(all).toEqual(original);
  });

  it('ordena por título com a collation em português', () => {
    expect(sortProjects([mineRecent, mineOlder, sharedAsEditor, sharedAsReviewer], 'title')).toEqual([
      mineOlder,
      sharedAsEditor,
      sharedAsReviewer,
      mineRecent,
    ]);
  });
});

describe('isSharedProject e canEditProject', () => {
  it('considera compartilhado todo projeto em que o usuário não é o dono', () => {
    expect(isSharedProject(mineRecent)).toBe(false);
    expect(isSharedProject(sharedAsEditor)).toBe(true);
    expect(isSharedProject(sharedAsReviewer)).toBe(true);
  });

  it('permite editar apenas como dono ou editor', () => {
    expect(canEditProject(mineRecent)).toBe(true);
    expect(canEditProject(sharedAsEditor)).toBe(true);
    expect(canEditProject(sharedAsReviewer)).toBe(false);
  });
});

describe('projectsForTab', () => {
  it('separa os documentos próprios dos compartilhados', () => {
    expect(projectsForTab(all, 'mine')).toEqual([mineRecent, mineOlder]);
    expect(projectsForTab(all, 'shared')).toEqual([sharedAsEditor, sharedAsReviewer]);
  });

  it('devolve lista vazia quando a aba não tem projetos', () => {
    expect(projectsForTab([sharedAsEditor], 'mine')).toEqual([]);
    expect(projectsForTab([], 'shared')).toEqual([]);
  });
});

describe('countProjectsByTab', () => {
  it('conta cada aba independentemente', () => {
    expect(countProjectsByTab(all)).toEqual({ mine: 2, shared: 2 });
    expect(countProjectsByTab([mineRecent])).toEqual({ mine: 1, shared: 0 });
    expect(countProjectsByTab([sharedAsReviewer])).toEqual({ mine: 0, shared: 1 });
    expect(countProjectsByTab([])).toEqual({ mine: 0, shared: 0 });
  });
});
