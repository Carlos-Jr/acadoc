import { beforeEach, describe, expect, it } from 'vitest';
import type { ChapterContent } from '@editmytex/shared';
import {
  chapterPlainText,
  clearConflict,
  conflictStorageKey,
  loadConflict,
  storeConflict,
  type StoredConflict,
} from '../src/editor/conflict';

const content: ChapterContent = {
  type: 'doc',
  content: [
    { type: 'heading', attrs: { level: 1 }, content: [{ type: 'text', text: 'Introdução' }] },
    { type: 'hint', attrs: { text: 'Dica que não é texto do usuário.' } },
    { type: 'paragraph', content: [{ type: 'text', text: 'Primeiro parágrafo.' }] },
    { type: 'paragraph', content: [{ type: 'text', text: 'Segundo parágrafo.' }] },
  ],
};

const conflict: StoredConflict = {
  projectId: 'p1',
  chapterId: 'c1',
  title: 'Introdução',
  content,
  savedAt: '2026-03-01T10:00:00.000Z',
};

describe('versão local em conflito', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('extrai o texto dos parágrafos e títulos, ignorando dicas', () => {
    const text = chapterPlainText(content);
    expect(text).toContain('Introdução');
    expect(text).toContain('Primeiro parágrafo.');
    expect(text).toContain('Segundo parágrafo.');
    expect(text).not.toContain('Dica que não é texto');
  });

  it('guarda e recupera a versão local pelo capítulo', () => {
    storeConflict(conflict);
    expect(window.localStorage.getItem(conflictStorageKey('p1', 'c1'))).toBeTruthy();
    expect(loadConflict('p1', 'c1')).toEqual(conflict);
    expect(loadConflict('p1', 'outro')).toBeNull();
  });

  it('descarta a versão guardada', () => {
    storeConflict(conflict);
    clearConflict('p1', 'c1');
    expect(loadConflict('p1', 'c1')).toBeNull();
  });
});
