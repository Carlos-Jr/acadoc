/**
 * Comandos "Ir para" (fonte "goto").
 *
 * São gerados a partir dos dados já carregados no editor — capítulos, seções,
 * figuras, tabelas, equações e referências, com o número que aparece no PDF —,
 * para que a paleta leve a qualquer ponto do documento sem uma consulta extra.
 */
import type { BibEntry, ChapterSummary, NumberedItem } from '@editmytex/shared';
import {
  BookOpen,
  Hash,
  Image,
  Sigma,
  Table2,
  type LucideIcon,
} from 'lucide-react';
import type { Command } from '../../commands/types';
import { citationLabel } from '../../lib/citation';
import { computeChapterNumbers } from '../../sidebar/outline';

export interface GotoData {
  chapters: ChapterSummary[];
  sections: NumberedItem[];
  figures: NumberedItem[];
  tables: NumberedItem[];
  equations: NumberedItem[];
  bibliography: BibEntry[];
}

function navigateTo(chapterId: string, target: string | null): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent('editmytex:navigate', { detail: { chapterId, target } }));
}

function numberText(item: NumberedItem): string {
  return item.numberText ?? String(item.number);
}

function chapterOf(item: NumberedItem): string {
  return item.chapterTitle ? ` em “${item.chapterTitle}”` : '';
}

function elementCommands(
  items: NumberedItem[],
  config: {
    prefix: string;
    label: (item: NumberedItem) => string;
    keywords: string[];
    description: string;
    icon: LucideIcon;
    idPrefix: string;
  },
): Command[] {
  return items
    .filter((item) => Boolean(item.chapterId))
    .map<Command>((item) => ({
      id: `${config.idPrefix}.${item.label || numberText(item)}`,
      title: config.label(item),
      description: `${config.description}${chapterOf(item)}.`,
      group: 'Ir para',
      keywords: [config.prefix, numberText(item), item.caption ?? '', ...config.keywords].filter(
        Boolean,
      ),
      icon: config.icon,
      isAvailable: (context) => Boolean(context.projectId),
      run: () => {
        if (item.chapterId) navigateTo(item.chapterId, item.label || null);
      },
    }));
}

/** Comandos de navegação para o projeto aberto. */
export function createGotoCommands(data: GotoData): Command[] {
  const chapters = computeChapterNumbers(data.chapters);

  const chapterCommands = data.chapters.map<Command>((chapter) => {
    const numbering = chapters.get(chapter.id);
    const prefix = numbering && numbering.label ? `${numbering.label}: ` : '';
    return {
      id: `goto.chapter.${chapter.id}`,
      title: `${prefix}${chapter.title}`,
      description: chapter.included
        ? 'Abre o capítulo no editor.'
        : 'Abre o capítulo (fora do PDF).',
      group: 'Ir para',
      keywords: ['capítulo', 'seção', chapter.title, numbering?.label ?? ''],
      icon: Hash,
      isAvailable: (context) => Boolean(context.projectId),
      run: () => navigateTo(chapter.id, null),
    };
  });

  const sectionCommands: Command[] = data.sections
    .filter((section) => Boolean(section.chapterId))
    .map<Command>((section) => ({
      id: `goto.section.${section.label || numberText(section)}`,
      title: `${numberText(section)} ${section.title ?? ''}`.trim(),
      description: `Seção${chapterOf(section)}.`,
      group: 'Ir para',
      keywords: ['seção', 'título', numberText(section), section.title ?? ''],
      icon: Hash,
      isAvailable: (context) => Boolean(context.projectId),
      run: () => {
        if (section.chapterId) navigateTo(section.chapterId, section.label || null);
      },
    }));

  const figureCommands = elementCommands(data.figures, {
    prefix: 'figura',
    idPrefix: 'goto.figure',
    label: (item) => `Figura ${numberText(item)}${item.caption ? ` — ${item.caption}` : ''}`,
    keywords: ['figura', 'imagem', 'ilustração'],
    description: 'Vai até a figura',
    icon: Image,
  });

  const tableCommands = elementCommands(data.tables, {
    prefix: 'tabela',
    idPrefix: 'goto.table',
    label: (item) => `Tabela ${numberText(item)}${item.caption ? ` — ${item.caption}` : ''}`,
    keywords: ['tabela', 'quadro', 'dados'],
    description: 'Vai até a tabela',
    icon: Table2,
  });

  const equationCommands = elementCommands(data.equations, {
    prefix: 'equação',
    idPrefix: 'goto.equation',
    label: (item) => `Equação (${numberText(item)})`,
    keywords: ['equação', 'fórmula', 'matemática'],
    description: 'Vai até a equação',
    icon: Sigma,
  });

  const bibliographyCommands = data.bibliography.map<Command>((entry) => ({
    id: `goto.reference.${entry.id}`,
    title: citationLabel(entry),
    description: `Abre a referência${entry.fields.title ? ` “${entry.fields.title}”` : ''}.`,
    group: 'Ir para',
    keywords: ['referência', 'bibliografia', 'citação', entry.key, entry.fields.author ?? ''],
    icon: BookOpen,
    isAvailable: (context) => Boolean(context.projectId),
    run: () => {
      if (typeof window === 'undefined') return;
      window.dispatchEvent(new CustomEvent('editmytex:open-reader', { detail: { bibId: entry.id } }));
    },
  }));

  return [
    ...chapterCommands,
    ...sectionCommands,
    ...figureCommands,
    ...tableCommands,
    ...equationCommands,
    ...bibliographyCommands,
  ];
}
