/**
 * Uso de imagens, citações e siglas no projeto inteiro.
 *
 * Os painéis precisam de contagens que só existem no conteúdo dos capítulos
 * ("usada em 3 lugares", "citada 5 vezes"); o índice é montado uma vez por
 * atualização do projeto e reaproveitado por todos os painéis.
 */
import { useMemo } from 'react';
import { useQueries } from '@tanstack/react-query';
import type { ChapterContent, ChapterSummary, DocNode } from '@editmytex/shared';
import { chaptersApi } from '../api/client';
import { queryKeys } from '../api/keys';
import { countDocumentWords } from './wordCount';

export interface ProjectUsage {
  /** imageId → quantidade de figuras que usam a imagem. */
  images: Map<string, number>;
  /** chave BibTeX → quantidade de citações no texto. */
  citations: Map<string, number>;
  /** Acronym.key → quantidade de nós `acronym`. */
  acronyms: Map<string, number>;
  /** chapterId → palavras do capítulo. */
  words: Map<string, number>;
  /** Conteúdo dos capítulos disponível no cache. */
  documents: Map<string, ChapterContent>;
}

function bump(map: Map<string, number>, key: unknown): void {
  if (typeof key !== 'string' || !key) return;
  map.set(key, (map.get(key) ?? 0) + 1);
}

interface ChapterStats {
  words: number;
  images: Map<string, number>;
  citations: Map<string, number>;
  acronyms: Map<string, number>;
}

/**
 * Resultado por documento, reaproveitado entre renders: enquanto o usuário
 * digita só o capítulo aberto muda, então apenas ele volta a ser percorrido.
 */
const chapterStatsCache = new WeakMap<DocNode, ChapterStats>();

function statsFor(content: DocNode | undefined): ChapterStats {
  if (!content) {
    return { words: 0, images: new Map(), citations: new Map(), acronyms: new Map() };
  }

  const cached = chapterStatsCache.get(content);
  if (cached) return cached;

  const stats: ChapterStats = {
    words: countDocumentWords(content),
    images: new Map(),
    citations: new Map(),
    acronyms: new Map(),
  };

  const visit = (node: DocNode): void => {
    if (node.type === 'figure') bump(stats.images, node.attrs?.imageId);
    if (node.type === 'citation') {
      const keys = node.attrs?.keys;
      if (Array.isArray(keys)) for (const key of keys) bump(stats.citations, key);
    }
    if (node.type === 'acronym') bump(stats.acronyms, node.attrs?.key);
    for (const child of node.content ?? []) visit(child);
  };
  visit(content);

  chapterStatsCache.set(content, stats);
  return stats;
}

/** Monta o índice de uso a partir do conteúdo dos capítulos. */
export function buildProjectUsage(
  chapters: ChapterSummary[],
  documents: Map<string, ChapterContent>,
): ProjectUsage {
  const usage: ProjectUsage = {
    images: new Map(),
    citations: new Map(),
    acronyms: new Map(),
    words: new Map(),
    documents,
  };

  for (const chapter of chapters) {
    const stats = statsFor(documents.get(chapter.id));
    usage.words.set(chapter.id, stats.words);
    for (const [key, count] of stats.images) {
      usage.images.set(key, (usage.images.get(key) ?? 0) + count);
    }
    for (const [key, count] of stats.citations) {
      usage.citations.set(key, (usage.citations.get(key) ?? 0) + count);
    }
    for (const [key, count] of stats.acronyms) {
      usage.acronyms.set(key, (usage.acronyms.get(key) ?? 0) + count);
    }
  }

  return usage;
}

/**
 * Carrega o conteúdo de todos os capítulos (o mesmo cache usado na numeração).
 * O conteúdo vem do cache do React Query, que o salvamento automático atualiza
 * a cada gravação; assim a página não é reprocessada a cada tecla digitada.
 */
export function useProjectContents(
  projectId: string | undefined,
  chapters: ChapterSummary[],
): Map<string, ChapterContent> {
  const results = useQueries({
    queries: chapters.map((chapter) => ({
      queryKey: queryKeys.chapter(projectId ?? '', chapter.id),
      queryFn: () =>
        chaptersApi.get(projectId ?? '', chapter.id).then((result) => result.chapter),
      enabled: Boolean(projectId),
    })),
  });

  const signature = results.map((result) => result.data?.updatedAt ?? '').join('|');

  return useMemo(() => {
    const documents = new Map<string, ChapterContent>();
    chapters.forEach((chapter, index) => {
      const content = results[index]?.data?.content;
      if (content) documents.set(chapter.id, content);
    });
    return documents;
    // A assinatura resume os dados vindos do cache.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chapters, signature]);
}

/** Mantém o índice de uso sincronizado com o conteúdo carregado. */
export function useProjectUsage(
  chapters: ChapterSummary[],
  documents: Map<string, ChapterContent>,
): ProjectUsage {
  return useMemo(() => buildProjectUsage(chapters, documents), [chapters, documents]);
}
