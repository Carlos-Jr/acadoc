import {
  collectLabels,
  docToMarkdown,
  type Chapter,
  type ChapterContent,
  type ImageAsset,
  type MarkdownContext,
} from '@acadoc/shared';

/**
 * Concatena os capítulos em um único Markdown.
 *
 * O título do capítulo vira um heading de nível 1. Se o conteúdo já começa
 * com um heading de nível 1, ele é preservado e nenhum título extra é
 * inserido.
 */
export function buildChaptersMarkdown(chapters: Chapter[], images: ImageAsset[]): string {
  const labelKinds = collectLabels(chapters.map((chapter) => chapter.content));
  const context: MarkdownContext = { images, labelKinds };

  const parts = chapters.map((chapter) => {
    const body = docToMarkdown(chapter.content, context);
    if (hasLevelOneHeading(chapter.content)) return body;

    const title = escapeChapterTitle(chapter.title) || 'Capítulo';
    const heading = docToMarkdown(
      {
        type: 'doc',
        content: [{ type: 'heading', attrs: { level: 1 }, content: [{ type: 'text', text: title }] }],
      },
      context,
    );

    return body ? `${heading}\n\n${body}` : heading;
  });

  return `${parts.join('\n\n')}\n`;
}

function hasLevelOneHeading(content: ChapterContent): boolean {
  return (content.content ?? []).some((node) => {
    if (node.type !== 'heading') return false;
    const level = typeof node.attrs?.level === 'number' ? node.attrs.level : Number(node.attrs?.level);
    return level === 1;
  });
}

function escapeChapterTitle(title: string): string {
  return title.replace(/\s+/g, ' ').trim();
}
