/**
 * Parte do documento anexada ao chat do Assistente.
 *
 * O usuário escolhe o que vai junto do pedido: o documento inteiro, um
 * capítulo ou só uma seção (com as subseções). O último erro de compilação é
 * anexado à parte, quando pedido e quando a geração mais recente falhou.
 */
import type { DatabaseSync } from 'node:sqlite';
import { t, sectionContent, type AssistantAttachmentScope, type Chapter } from '@editmytex/shared';

import { findChapter, listChapters } from '../db/chapters.js';
import { notFoundError } from '../http/errors.js';
import { chapterPlainText } from './plain-text.js';
import { readLatestCompileError, type CompileErrorReading } from './tools/compile.js';

/** Caracteres anexados ao prompt (~75 mil tokens). */
export const DOCUMENT_ATTACHMENT_LIMIT = 250_000;

const KIND_LABEL: Record<Chapter['kind'], string> = {
  chapter: 'capítulo',
  appendix: 'apêndice',
  annex: 'anexo',
};

export interface DocumentAttachment {
  /** O que foi anexado, em palavras (ex.: 'a seção "2.1 Materiais" do capítulo "Metodologia"'). */
  description: string | null;
  /** Texto anexado; vazio quando só o erro foi pedido. */
  document: string;
  /** Capítulos que não couberam no limite (podem ser lidos com ler_capitulo). */
  omitted: string[];
  /** Texto cortado no limite. */
  truncated: boolean;
  /** Último erro de compilação, quando pedido; `null` se a última geração não falhou. */
  compileError: CompileErrorReading | null;
  /** O usuário pediu o erro do PDF. */
  compileErrorRequested: boolean;
}

function chapterHeader(chapter: Chapter, position?: number): string {
  const number = position === undefined ? '' : `${position}. `;
  return (
    `=== ${number}${KIND_LABEL[chapter.kind] ?? 'capítulo'} "${chapter.title}" ` +
    `(id: ${chapter.id}; ${chapter.included ? 'entra no PDF' : 'fora do PDF'}) ===`
  );
}

function clip(text: string, limit: number): { text: string; truncated: boolean } {
  if (text.length <= limit) return { text, truncated: false };
  return { text: `${text.slice(0, limit)}\n[texto truncado]`, truncated: true };
}

function wholeDocument(
  chapters: Chapter[],
  limit: number,
  priorityId: string | null,
): Pick<DocumentAttachment, 'document' | 'omitted' | 'truncated'> {
  const sections = chapters.map((chapter, index) => {
    const { text } = chapterPlainText(chapter.content, Number.MAX_SAFE_INTEGER);
    return {
      chapter,
      body: `${chapterHeader(chapter, index + 1)}\n${text.trim() === '' ? '(vazio)' : text}`,
    };
  });

  // Com pouco espaço, o capítulo do erro tem prioridade; os demais seguem a ordem.
  const priority = [
    ...sections.filter((section) => section.chapter.id === priorityId),
    ...sections.filter((section) => section.chapter.id !== priorityId),
  ];
  const kept = new Set<string>();
  const omitted: string[] = [];
  let used = 0;
  for (const section of priority) {
    if (used + section.body.length <= limit) {
      kept.add(section.chapter.id);
      used += section.body.length + 2;
    } else {
      omitted.push(section.chapter.title);
    }
  }

  return {
    document: sections
      .filter((section) => kept.has(section.chapter.id))
      .map((section) => section.body)
      .join('\n\n'),
    omitted,
    truncated: false,
  };
}

export async function buildDocumentAttachment(
  db: DatabaseSync,
  projectId: string,
  options: {
    scope?: AssistantAttachmentScope | null;
    compileError?: boolean;
    limit?: number;
  },
): Promise<DocumentAttachment> {
  const limit = options.limit ?? DOCUMENT_ATTACHMENT_LIMIT;
  const compileErrorRequested = options.compileError === true;
  const latest = compileErrorRequested ? await readLatestCompileError(db, projectId) : null;
  const compileError = latest?.situacao === 'erro' ? latest : null;
  const base = { compileError, compileErrorRequested };
  const scope = options.scope ?? null;

  if (!scope) {
    return { ...base, description: null, document: '', omitted: [], truncated: false };
  }

  if (scope.kind === 'document') {
    const errorChapterId =
      compileError?.local && typeof compileError.local.capituloId === 'string'
        ? compileError.local.capituloId
        : null;
    return {
      ...base,
      description: 'o documento inteiro',
      ...wholeDocument(listChapters(db, projectId), limit, errorChapterId),
    };
  }

  const chapter = findChapter(db, projectId, scope.chapterId);
  if (!chapter) throw notFoundError(t('O capítulo anexado não foi encontrado.'));

  if (scope.kind === 'chapter') {
    const { text } = chapterPlainText(chapter.content, Number.MAX_SAFE_INTEGER);
    const clipped = clip(text.trim() === '' ? '(vazio)' : text, limit);
    return {
      ...base,
      description: `o ${KIND_LABEL[chapter.kind] ?? 'capítulo'} "${chapter.title}"`,
      document: `${chapterHeader(chapter)}\n${clipped.text}`,
      omitted: [],
      truncated: clipped.truncated,
    };
  }

  const found = sectionContent(chapter.content, scope.index, scope.title);
  if (!found) {
    throw notFoundError(
      t('A seção anexada não existe mais neste capítulo. Escolha de novo o que enviar ao Assistente.'),
    );
  }
  const { text } = chapterPlainText(found.content, Number.MAX_SAFE_INTEGER);
  const clipped = clip(text, limit);
  return {
    ...base,
    description: `a seção "${found.section.title}" do ${KIND_LABEL[chapter.kind] ?? 'capítulo'} "${chapter.title}"`,
    document: `${chapterHeader(chapter)}\n[somente a seção "${found.section.title}", com as subseções]\n${clipped.text}`,
    omitted: [],
    truncated: clipped.truncated,
  };
}
