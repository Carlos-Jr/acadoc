/**
 * Agrupamento e reordenação dos arquivos do projeto na aba "Arquivos".
 *
 * O documento segue a ordem da ABNT: capítulos numerados, depois apêndices e,
 * por último, anexos. A ordem interna de cada grupo é a definida pelo usuário
 * (arrastando os itens).
 */
import type { ChapterKind, ChapterSummary } from '@editmytex/shared';
import { t } from '@editmytex/shared';

/** Ordem dos grupos no documento. */
export const KIND_ORDER: ChapterKind[] = ['chapter', 'appendix', 'annex'];

export const KIND_LABELS: Record<ChapterKind, string> = {
  chapter: t('Capítulo'),
  appendix: t('Apêndice'),
  annex: t('Anexo'),
};

export const KIND_GROUP_LABELS: Record<ChapterKind, string> = {
  chapter: t('Capítulos'),
  appendix: t('Apêndices'),
  annex: t('Anexos'),
};

export interface ChapterGroup {
  kind: ChapterKind;
  label: string;
  /** Ids na ordem em que aparecem dentro do grupo. */
  ids: string[];
}

/** Tipo de cada capítulo, com 'chapter' como padrão. */
export function kindOf(
  chapterId: string,
  kinds: Record<string, ChapterKind>,
): ChapterKind {
  return kinds[chapterId] ?? 'chapter';
}

/** Divide a ordem atual em grupos (capítulos, apêndices e anexos). */
export function groupByKind(
  order: string[],
  kinds: Record<string, ChapterKind>,
): ChapterGroup[] {
  return KIND_ORDER.map((kind) => ({
    kind,
    label: KIND_GROUP_LABELS[kind],
    ids: order.filter((id) => kindOf(id, kinds) === kind),
  }));
}

/** Achata os grupos na ordem final do documento. */
export function flattenGroups(groups: ChapterGroup[]): string[] {
  return groups.flatMap((group) => group.ids);
}

/** Ordem final do documento a partir da ordem de exibição e dos tipos. */
export function documentOrder(
  order: string[],
  kinds: Record<string, ChapterKind>,
): string[] {
  return flattenGroups(groupByKind(order, kinds));
}

/**
 * Move um capítulo para a posição de outro, mantendo-o no próprio grupo.
 * Retorna a nova ordem de exibição (inalterada quando o movimento não é válido).
 */
export function moveWithinKind(
  order: string[],
  kinds: Record<string, ChapterKind>,
  draggingId: string,
  targetId: string,
): string[] {
  if (draggingId === targetId) return order;
  if (kindOf(draggingId, kinds) !== kindOf(targetId, kinds)) return order;

  const next = [...order];
  const from = next.indexOf(draggingId);
  const to = next.indexOf(targetId);
  if (from < 0 || to < 0) return order;

  const [moved] = next.splice(from, 1);
  if (!moved) return order;
  next.splice(to, 0, moved);
  return next;
}

/** Capítulos na ordem de exibição (grupos na ordem do documento). */
export function orderedForKind(
  chapters: ChapterSummary[],
  order: string[],
  kinds: Record<string, ChapterKind>,
): Array<ChapterGroup & { chapters: ChapterSummary[] }> {
  const byId = new Map(chapters.map((chapter) => [chapter.id, chapter]));
  return groupByKind(order, kinds).map((group) => ({
    kind: group.kind,
    label: group.label,
    ids: group.ids,
    chapters: group.ids
      .map((id) => byId.get(id))
      .filter((chapter): chapter is ChapterSummary => Boolean(chapter)),
  }));
}
