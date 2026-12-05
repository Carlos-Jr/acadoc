import { describe, expect, it } from 'vitest';
import type { ChapterKind, ChapterSummary } from '@editmytex/shared';
import {
  documentOrder,
  groupByKind,
  moveWithinKind,
} from '../src/dialogs/settings/chapters';

function chapter(id: string, kind: ChapterKind, title: string, position: number): ChapterSummary {
  return {
    id,
    projectId: 'p1',
    title,
    kind,
    position,
    included: true,
    wordGoal: null,
    notes: '',
    updatedAt: '2024-01-01T00:00:00.000Z',
  };
}

const kinds: Record<string, ChapterKind> = {
  c1: 'chapter',
  c2: 'chapter',
  a1: 'appendix',
  n1: 'annex',
};

describe('agrupamento dos arquivos', () => {
  it('separa capítulos, apêndices e anexos mantendo a ordem', () => {
    const groups = groupByKind(['c1', 'a1', 'c2', 'n1'], kinds);
    expect(groups.map((group) => [group.kind, group.ids])).toEqual([
      ['chapter', ['c1', 'c2']],
      ['appendix', ['a1']],
      ['annex', ['n1']],
    ]);
  });

  it('coloca capítulos antes de apêndices e anexos na ordem do documento', () => {
    expect(documentOrder(['a1', 'c2', 'n1', 'c1'], kinds)).toEqual(['c2', 'c1', 'a1', 'n1']);
  });

  it('move um capítulo dentro do próprio grupo', () => {
    expect(moveWithinKind(['c1', 'c2', 'a1'], kinds, 'c1', 'c2')).toEqual(['c2', 'c1', 'a1']);
  });

  it('não move entre grupos diferentes', () => {
    expect(moveWithinKind(['c1', 'a1'], kinds, 'c1', 'a1')).toEqual(['c1', 'a1']);
  });

  it('ignora movimentos inválidos', () => {
    expect(moveWithinKind(['c1'], kinds, 'c1', 'c1')).toEqual(['c1']);
    expect(moveWithinKind(['c1'], kinds, 'desconhecido', 'c1')).toEqual(['c1']);
  });

  it('trata capítulos sem tipo informado como capítulos', () => {
    const chapters = [chapter('x1', 'chapter', 'Sem tipo', 0)];
    expect(groupByKind(['x1'], {})).toEqual([
      { kind: 'chapter', label: 'Capítulos', ids: ['x1'] },
      { kind: 'appendix', label: 'Apêndices', ids: [] },
      { kind: 'annex', label: 'Anexos', ids: [] },
    ]);
    expect(chapters).toHaveLength(1);
  });
});
