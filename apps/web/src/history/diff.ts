/**
 * Funções puras do histórico: comparação por palavra e extração de texto.
 *
 * O diff é por palavra (cada palavra leva os espaços que a seguem) para que a
 * leitura fique próxima do texto original; trechos removidos e adicionados são
 * agrupados em blocos.
 */
import type { ChapterContent, DocNode } from '@editmytex/shared';
import { t } from '@editmytex/shared';

export type DiffType = 'equal' | 'removed' | 'added';

export interface DiffSegment {
  type: DiffType;
  text: string;
}

/** Acima deste tamanho o diff exato fica caro; o texto é comparado em bloco. */
const MAX_DIFF_CELLS = 4_000_000;

const TOKEN_PATTERN = /\s+|\S+/g;

export function tokenize(text: string): string[] {
  return text.match(TOKEN_PATTERN) ?? [];
}

function pushSegment(segments: DiffSegment[], type: DiffType, text: string): void {
  if (!text) return;
  const last = segments[segments.length - 1];
  if (last && last.type === type) {
    last.text += text;
    return;
  }
  segments.push({ type, text });
}

/**
 * Compara dois textos palavra a palavra.
 *
 * `before` é o texto antigo e `after` o atual: trechos ausentes em `after`
 * viram `removed` e trechos novos viram `added`.
 */
export function diffWords(before: string, after: string): DiffSegment[] {
  if (before === after) return before ? [{ type: 'equal', text: before }] : [];

  const beforeTokens = tokenize(before);
  const afterTokens = tokenize(after);

  let start = 0;
  while (
    start < beforeTokens.length &&
    start < afterTokens.length &&
    beforeTokens[start] === afterTokens[start]
  ) {
    start += 1;
  }

  let endBefore = beforeTokens.length;
  let endAfter = afterTokens.length;
  while (
    endBefore > start &&
    endAfter > start &&
    beforeTokens[endBefore - 1] === afterTokens[endAfter - 1]
  ) {
    endBefore -= 1;
    endAfter -= 1;
  }

  const prefix = beforeTokens.slice(0, start).join('');
  const suffix = beforeTokens.slice(endBefore).join('');
  const oldMiddle = beforeTokens.slice(start, endBefore);
  const newMiddle = afterTokens.slice(start, endAfter);

  const segments: DiffSegment[] = [];
  pushSegment(segments, 'equal', prefix);

  if (oldMiddle.length === 0) {
    pushSegment(segments, 'added', newMiddle.join(''));
  } else if (newMiddle.length === 0) {
    pushSegment(segments, 'removed', oldMiddle.join(''));
  } else if (oldMiddle.length * newMiddle.length > MAX_DIFF_CELLS) {
    pushSegment(segments, 'removed', oldMiddle.join(''));
    pushSegment(segments, 'added', newMiddle.join(''));
  } else {
    for (const part of diffMiddle(oldMiddle, newMiddle)) {
      pushSegment(segments, part.type, part.text);
    }
  }

  pushSegment(segments, 'equal', suffix);
  return segments;
}

function diffMiddle(before: string[], after: string[]): DiffSegment[] {
  const rows = before.length;
  const columns = after.length;
  const table: Int32Array[] = [];
  for (let row = 0; row <= rows; row += 1) {
    table.push(new Int32Array(columns + 1));
  }

  for (let row = rows - 1; row >= 0; row -= 1) {
    const current = table[row]!;
    const next = table[row + 1]!;
    for (let column = columns - 1; column >= 0; column -= 1) {
      current[column] =
        before[row] === after[column]
          ? next[column + 1]! + 1
          : Math.max(next[column]!, current[column + 1]!);
    }
  }

  const parts: DiffSegment[] = [];
  let row = 0;
  let column = 0;
  while (row < rows && column < columns) {
    if (before[row] === after[column]) {
      pushSegment(parts, 'equal', before[row]!);
      row += 1;
      column += 1;
    } else if (table[row + 1]![column]! >= table[row]![column + 1]!) {
      pushSegment(parts, 'removed', before[row]!);
      row += 1;
    } else {
      pushSegment(parts, 'added', after[column]!);
      column += 1;
    }
  }
  while (row < rows) {
    pushSegment(parts, 'removed', before[row]!);
    row += 1;
  }
  while (column < columns) {
    pushSegment(parts, 'added', after[column]!);
    column += 1;
  }
  return parts;
}

/** Texto simples de um nó, usado para o diff e para resumos. */
function nodeText(node: DocNode): string {
  switch (node.type) {
    case 'text':
      return node.text ?? '';
    case 'hardBreak':
      return '\n';
    case 'citation': {
      const keys = (node.attrs?.keys as string[] | undefined) ?? [];
      return keys.length > 0 ? `(${keys.join('; ')})` : '';
    }
    case 'crossRef':
      return `[${String(node.attrs?.target ?? t('referência'))}]`;
    case 'acronym':
      return String(node.attrs?.key ?? '');
    case 'mathInline':
      return `$${String(node.attrs?.latex ?? '')}$`;
    case 'footnote':
      return `[${String(node.attrs?.text ?? '')}]`;
    case 'hint':
      // Dica de escrita da estrutura guiada: nunca faz parte do documento final.
      return '';
    case 'paragraph':
    case 'heading':
    case 'codeBlock':
      return (node.content ?? []).map(nodeText).join('');
    case 'blockquote':
    case 'listItem':
      return (node.content ?? [])
        .map(nodeText)
        .filter(Boolean)
        .join('\n');
    case 'bulletList':
    case 'orderedList':
      return (node.content ?? [])
        .map((item, index) => {
          const marker = node.type === 'orderedList' ? `${index + 1}. ` : '• ';
          return `${marker}${nodeText(item)}`;
        })
        .join('\n');
    case 'tableRow':
      return (node.content ?? []).map(nodeText).join(' | ');
    case 'tableHeader':
    case 'tableCell':
      return (node.content ?? []).map(nodeText).join('');
    case 'table': {
      const caption = String(node.attrs?.caption ?? '').trim();
      const rows = (node.content ?? []).map(nodeText).join('\n');
      const kind = node.attrs?.variant === 'chart' ? t('Quadro') : t('Tabela');
      return caption ? `${rows}\n[${kind}: ${caption}]` : rows;
    }
    case 'figure': {
      const caption = String(node.attrs?.caption ?? '').trim();
      return caption ? t('[Figura: {caption}]', { caption }) : t('[Figura]');
    }
    case 'mathBlock': {
      const latex = String(node.attrs?.latex ?? '');
      const label = node.attrs?.label ? ` (${String(node.attrs.label)})` : '';
      return `$${latex}$${label}`;
    }
    case 'horizontalRule':
      return '';
    default:
      return (node.content ?? []).map(nodeText).join('');
  }
}

/** Texto do capítulo sem formatação, com blocos separados por linha em branco. */
export function docToPlainText(content: ChapterContent): string {
  return nodeText(content)
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export interface ChapterComparison {
  /** Capítulos do ponto que não existem mais no projeto atual. */
  removedIds: Set<string>;
  /** Capítulos criados depois do ponto. */
  addedLater: Array<{ id: string; title: string }>;
}

export function compareChapters(
  snapshot: Array<{ id: string; title: string }>,
  current: Array<{ id: string; title: string }>,
): ChapterComparison {
  const snapshotIds = new Set(snapshot.map((chapter) => chapter.id));
  const currentIds = new Set(current.map((chapter) => chapter.id));
  return {
    removedIds: new Set(
      snapshot.filter((chapter) => !currentIds.has(chapter.id)).map((chapter) => chapter.id),
    ),
    addedLater: current.filter((chapter) => !snapshotIds.has(chapter.id)),
  };
}
