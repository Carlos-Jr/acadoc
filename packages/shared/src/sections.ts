/**
 * Seções de um capítulo, para escolher que parte do texto vai ao Assistente.
 *
 * As seções são os títulos (níveis 1 a 4) entre os blocos de topo do
 * capítulo, na ordem do texto. O conteúdo de uma seção vai do título até o
 * próximo título de nível igual ou superior, então inclui as subseções.
 */
import type { ChapterContent, DocNode } from './types.js';

export interface ChapterSection {
  /** Posição da seção entre os títulos do capítulo (0 = primeiro). */
  index: number;
  /** 1 a 4; 2 = seção, 3 = subseção… */
  level: number;
  title: string;
}

function textOf(node: DocNode): string {
  if (node.type === 'text') return node.text ?? '';
  return (node.content ?? []).map(textOf).join('');
}

function headingLevel(node: DocNode): number | null {
  if (node.type !== 'heading') return null;
  const level = Number(node.attrs?.level ?? 0);
  return Number.isInteger(level) && level >= 1 && level <= 4 ? level : null;
}

/** Títulos de seção do capítulo, na ordem do texto. */
export function chapterSections(content: ChapterContent | null | undefined): ChapterSection[] {
  const sections: ChapterSection[] = [];
  for (const node of content?.content ?? []) {
    const level = headingLevel(node);
    if (level === null) continue;
    sections.push({
      index: sections.length,
      level,
      title: textOf(node).replace(/\s+/g, ' ').trim(),
    });
  }
  return sections;
}

/**
 * Conteúdo de uma seção (título incluído). Quando o índice não confere com o
 * título informado (o texto mudou), procura a seção pelo título. `null`
 * quando a seção não existe mais.
 */
export function sectionContent(
  content: ChapterContent | null | undefined,
  index: number,
  title?: string,
): { section: ChapterSection; content: ChapterContent } | null {
  const sections = chapterSections(content);
  let section = sections[index];
  const wanted = title?.replace(/\s+/g, ' ').trim();
  if (wanted !== undefined && section?.title !== wanted) {
    section = sections.find((item) => item.title === wanted) ?? (wanted ? undefined : section);
  }
  if (!section) return null;

  const blocks = content?.content ?? [];
  const picked: DocNode[] = [];
  let seen = -1;
  let inside = false;
  for (const node of blocks) {
    const level = headingLevel(node);
    if (level !== null) {
      seen += 1;
      if (seen === section.index) {
        inside = true;
      } else if (inside && level <= section.level) {
        break;
      }
    }
    if (inside) picked.push(node);
  }

  return { section, content: { type: 'doc', content: picked } as ChapterContent };
}
