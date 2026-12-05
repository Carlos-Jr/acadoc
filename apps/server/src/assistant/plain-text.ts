/**
 * Texto simples de um capítulo para o Assistente ler.
 *
 * O editor guarda JSON do TipTap; o Assistente recebe apenas o texto visível,
 * com os títulos de seção e uma indicação curta dos nós que não são texto
 * (citação, referência cruzada, fórmula, nota, figura e tabela).
 */
import type { ChapterContent, DocNode } from '@editmytex/shared';

/** Limite de caracteres devolvidos ao modelo por capítulo. */
export const CHAPTER_TEXT_LIMIT = 20_000;

const TRUNCATED_NOTICE = '\n\n[texto truncado]';

const LIST_CONTAINERS = new Set(['bulletList', 'orderedList']);
const CONTAINER_NODES = new Set([
  'doc',
  'blockquote',
  'listItem',
  'bulletList',
  'orderedList',
]);

function textOf(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function inlineText(node: DocNode): string {
  if (node.type === 'text') return node.text ?? '';

  if (node.type === 'hardBreak') return '\n';

  if (node.type === 'mathInline') {
    const latex = textOf(node.attrs?.latex).trim();
    return latex ? `$${latex}$` : '';
  }

  if (node.type === 'citation') {
    const keys = Array.isArray(node.attrs?.keys) ? node.attrs.keys : [];
    const names = keys.map((key) => textOf(key)).filter(Boolean);
    return names.length > 0 ? `[citação: ${names.join('; ')}]` : '[citação]';
  }

  if (node.type === 'crossRef') {
    const target = textOf(node.attrs?.target).trim();
    return target ? `[referência cruzada: ${target}]` : '[referência cruzada]';
  }

  if (node.type === 'footnote') {
    const text = textOf(node.attrs?.text).trim();
    return text ? `[nota: ${text}]` : '[nota]';
  }

  if (node.type === 'acronym') {
    const key = textOf(node.attrs?.key).trim();
    return key ? key : '[sigla]';
  }

  return (node.content ?? []).map(inlineText).join('');
}

function blockOf(node: DocNode): string {
  if (node.type === 'hint') return '';

  if (node.type === 'figure') {
    const caption = textOf(node.attrs?.caption).trim();
    return caption ? `[Figura: ${caption}]` : '[Figura]';
  }

  if (node.type === 'table') {
    const caption = textOf(node.attrs?.caption).trim();
    const kind = node.attrs?.variant === 'chart' ? 'Quadro' : 'Tabela';
    return caption ? `[${kind}: ${caption}]` : `[${kind}]`;
  }

  if (node.type === 'mathBlock') {
    const latex = textOf(node.attrs?.latex).trim();
    return latex ? `$$${latex}$$` : '';
  }

  if (node.type === 'horizontalRule') return '---';

  if (node.type === 'codeBlock') {
    return (node.content ?? []).map(inlineText).join('');
  }

  if (node.type === 'paragraph' || node.type === 'heading') {
    return inlineText(node).trim();
  }

  if (node.type === 'listItem') {
    const parts = (node.content ?? []).map(blockOf).filter(Boolean);
    return parts.join('\n');
  }

  if (LIST_CONTAINERS.has(node.type)) {
    const ordered = node.type === 'orderedList';
    return (node.content ?? [])
      .map((item, index) => {
        const body = blockOf(item);
        if (!body) return '';
        const marker = ordered ? `${index + 1}.` : '-';
        return body
          .split('\n')
          .map((line) => `${marker} ${line}`)
          .join('\n');
      })
      .filter(Boolean)
      .join('\n');
  }

  if (CONTAINER_NODES.has(node.type)) {
    return (node.content ?? [])
      .map(blockOf)
      .filter(Boolean)
      .join('\n\n');
  }

  const children = (node.content ?? []).map(blockOf).filter(Boolean);
  if (children.length > 0) return children.join('\n\n');
  return inlineText(node).trim();
}

export interface PlainChapterText {
  text: string;
  truncated: boolean;
}

/**
 * Converte o conteúdo do capítulo em texto simples, limitado a `limit`
 * caracteres. Quando o texto é cortado, o retorno indica `truncated`.
 */
export function chapterPlainText(
  content: ChapterContent,
  limit: number = CHAPTER_TEXT_LIMIT,
): PlainChapterText {
  const blocks = (content.content ?? []).map(blockOf).filter(Boolean);
  const full = blocks.join('\n\n').replace(/\n{3,}/g, '\n\n').trim();

  const max = Math.max(1, limit);
  if (full.length <= max) return { text: full, truncated: false };

  const notice = max > TRUNCATED_NOTICE.length ? TRUNCATED_NOTICE : '';
  const cut = max - notice.length;
  return { text: `${full.slice(0, cut)}${notice}`, truncated: true };
}
