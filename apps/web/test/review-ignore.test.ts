import { beforeEach, describe, expect, it } from 'vitest';
import type { Chapter, DocNode } from '@editmytex/shared';
import {
  EMPTY_IGNORE_STATE,
  disableCheck,
  disabledTextChecks,
  enableChecks,
  filterIgnoredIssues,
  ignoreOccurrence,
  ignoreStorageKey,
  isIssueIgnored,
  issueIgnoreKey,
  readIgnoreState,
  writeIgnoreState,
} from '../src/review/ignore';
import {
  MISSING_SPACE_CODE,
  SENTENCE_START_CODE,
  checkTextStyle,
} from '../src/review/textChecks';

function text(value: string): DocNode {
  return { type: 'text', text: value };
}

function chapter(...values: string[]): Chapter {
  return {
    id: 'c1',
    projectId: 'p1',
    title: 'Introdução',
    kind: 'chapter',
    position: 0,
    included: true,
    wordGoal: null,
    notes: '',
    content: {
      type: 'doc',
      content: values.map((value) => ({
        type: 'paragraph',
        content: [{ type: 'text', text: value }],
      })),
    },
    updatedAt: '2026-01-01T00:00:00.000Z',
  };
}

beforeEach(() => {
  window.localStorage.clear();
});

describe('avisos ignorados', () => {
  it('guarda e lê o estado por projeto', () => {
    const state = { occurrences: ['x'], disabled: [SENTENCE_START_CODE] };
    writeIgnoreState('p1', state);
    expect(readIgnoreState('p1')).toEqual(state);
    expect(readIgnoreState('p2')).toEqual(EMPTY_IGNORE_STATE);
    expect(window.localStorage.getItem(ignoreStorageKey('p1'))).toContain(SENTENCE_START_CODE);
  });

  it('tolera conteúdo inválido no armazenamento', () => {
    window.localStorage.setItem(ignoreStorageKey('p1'), '{não é json');
    expect(readIgnoreState('p1')).toEqual(EMPTY_IGNORE_STATE);
    window.localStorage.setItem(ignoreStorageKey('p1'), '{"occurrences":[1,"a"],"disabled":["x","x"]}');
    expect(readIgnoreState('p1')).toEqual({ occurrences: ['a'], disabled: ['x'] });
  });

  it('ignora uma ocorrência sem esconder as demais', () => {
    const issues = checkTextStyle(chapter('Fim. começo.', 'Outro? sim.'));
    expect(issues).toHaveLength(2);

    const state = ignoreOccurrence(EMPTY_IGNORE_STATE, issues[0]!);
    expect(isIssueIgnored(issues[0]!, state)).toBe(true);
    expect(isIssueIgnored(issues[1]!, state)).toBe(false);
    expect(filterIgnoredIssues(issues, state)).toEqual([issues[1]]);
  });

  it('a chave da ocorrência é estável entre verificações do mesmo texto', () => {
    const first = checkTextStyle(chapter('Fim. começo.'))[0]!;
    const second = checkTextStyle(chapter('Fim. começo.'))[0]!;
    expect(issueIgnoreKey(first)).toBe(issueIgnoreKey(second));
  });

  it('desativa o tipo inteiro e reativa depois', () => {
    const disabled = disableCheck(EMPTY_IGNORE_STATE, SENTENCE_START_CODE);
    const issues = checkTextStyle(chapter('Fim. começo. Outro:exemplo.'));
    expect(disabledTextChecks(disabled)).toBe(1);
    expect(filterIgnoredIssues(issues, disabled).some((issue) => issue.code === SENTENCE_START_CODE)).toBe(false);
    expect(filterIgnoredIssues(issues, disabled).some((issue) => issue.code === MISSING_SPACE_CODE)).toBe(true);

    const enabled = enableChecks(disabled);
    expect(enabled.disabled).toEqual([]);
    expect(filterIgnoredIssues(issues, enabled)).toHaveLength(issues.length);
  });

  it('mantém a ocorrência ignorada ao reabrir o projeto', () => {
    const first = checkTextStyle(chapter('Fim. começo.'))[0]!;
    writeIgnoreState('p1', ignoreOccurrence(EMPTY_IGNORE_STATE, first));

    const reopened = readIgnoreState('p1');
    const again = checkTextStyle(chapter('Fim. começo.'))[0]!;
    expect(isIssueIgnored(again, reopened)).toBe(true);
  });
});
