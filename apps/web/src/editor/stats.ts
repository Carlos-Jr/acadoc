/**
 * Contagem de palavras e caracteres de um capítulo.
 *
 * Regras (usadas pela barra de status e pela meta de palavras):
 * - texto de parágrafos, títulos, listas e tabelas conta normalmente;
 * - o texto de uma nota de rodapé conta (ele aparece no PDF);
 * - uma sigla conta como uma palavra;
 * - citações, referências cruzadas, equações e dicas (`hint`) não contam:
 *   são conteúdo gerado pelo editor e não texto do autor.
 */
import type { DocNode } from '@editmytex/shared';
import type { Node as ProseMirrorNode } from '@tiptap/pm/model';

export type AnyDoc = ProseMirrorNode | DocNode;

export interface TextStats {
  words: number;
  characters: number;
}

/** Velocidade média de leitura em palavras por minuto. */
export const WORDS_PER_MINUTE = 200;

interface TextUnit {
  kind: 'text' | 'footnote' | 'acronym';
  text: string;
}

function isProseMirrorNode(doc: AnyDoc): doc is ProseMirrorNode {
  return typeof (doc as ProseMirrorNode).descendants === 'function';
}

function collectUnits(doc: AnyDoc): TextUnit[] {
  const units: TextUnit[] = [];

  if (isProseMirrorNode(doc)) {
    doc.descendants((node) => {
      if (node.isText) {
        units.push({ kind: 'text', text: node.text ?? '' });
        return true;
      }
      if (node.type.name === 'footnote') {
        const text = typeof node.attrs.text === 'string' ? node.attrs.text : '';
        if (text.trim()) units.push({ kind: 'footnote', text });
        return false;
      }
      if (node.type.name === 'acronym') {
        const key = typeof node.attrs.key === 'string' ? node.attrs.key : '';
        if (key.trim()) units.push({ kind: 'acronym', text: key });
        return false;
      }
      return true;
    });
    return units;
  }

  const visit = (node: DocNode) => {
    if (node.type === 'text') {
      units.push({ kind: 'text', text: node.text ?? '' });
      return;
    }
    if (node.type === 'footnote') {
      const text = typeof node.attrs?.text === 'string' ? node.attrs.text : '';
      if (text.trim()) units.push({ kind: 'footnote', text });
      return;
    }
    if (node.type === 'acronym') {
      const key = typeof node.attrs?.key === 'string' ? node.attrs.key : '';
      if (key.trim()) units.push({ kind: 'acronym', text: key });
      return;
    }
    node.content?.forEach(visit);
  };
  visit(doc);
  return units;
}

/** Uma palavra é um trecho separado por espaço que contém letra ou número. */
export function countWordsInText(text: string): number {
  const tokens = text.split(/\s+/);
  let count = 0;
  for (const token of tokens) {
    if (!token) continue;
    if (/[\p{L}\p{N}]/u.test(token)) count += 1;
  }
  return count;
}

export function computeTextStats(doc: AnyDoc): TextStats {
  let words = 0;
  let characters = 0;

  for (const unit of collectUnits(doc)) {
    if (unit.kind === 'acronym') {
      words += 1;
      characters += unit.text.length;
      continue;
    }
    words += countWordsInText(unit.text);
    characters += unit.text.replace(/\s+/g, ' ').trim().length;
  }

  return { words, characters };
}

export function countWords(doc: AnyDoc): number {
  return computeTextStats(doc).words;
}

export function countCharacters(doc: AnyDoc): number {
  return computeTextStats(doc).characters;
}

/** Tempo estimado de leitura em minutos (0 quando não há texto). */
export function readingMinutes(words: number): number {
  if (words <= 0) return 0;
  return Math.max(1, Math.round(words / WORDS_PER_MINUTE));
}

export interface WordGoalProgress {
  words: number;
  goal: number;
  /** Percentual de 0 a 100 (pode passar de 100 quando a meta é atingida). */
  percent: number;
  reached: boolean;
}

/** Progresso da meta de palavras do capítulo (null quando não há meta). */
export function wordGoalProgress(words: number, goal: number | null | undefined): WordGoalProgress | null {
  if (!goal || goal <= 0) return null;
  const percent = Math.min(100, Math.round((words / goal) * 100));
  return { words, goal, percent, reached: words >= goal };
}
