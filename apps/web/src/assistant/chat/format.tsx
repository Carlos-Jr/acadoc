/**
 * Formatação simples do texto do assistente.
 *
 * O modelo responde em Markdown leve (parágrafos, listas e negrito). Em vez de
 * interpretar HTML — que nunca é seguro com texto vindo do modelo — as linhas
 * são convertidas em blocos e os trechos `**fortes**` em `<strong>`.
 */
import type { ReactNode } from 'react';

export interface InlinePiece {
  text: string;
  bold: boolean;
}

export type AssistantBlock =
  | { kind: 'paragraph'; pieces: InlinePiece[] }
  | { kind: 'list'; ordered: boolean; items: InlinePiece[][] };

const LIST_ITEM = /^\s*(?:[-*•]|\d+[.)])\s+(.*)$/;
const ORDERED_LIST_ITEM = /^\s*\d+[.)]\s+/;

/** Separa o texto em trechos comuns e trechos em negrito. */
export function parseInline(text: string): InlinePiece[] {
  const pieces: InlinePiece[] = [];
  const pattern = /\*\*([^*]+)\*\*|__([^_]+)__/g;
  let cursor = 0;
  let match = pattern.exec(text);

  while (match) {
    if (match.index > cursor) {
      pieces.push({ text: text.slice(cursor, match.index), bold: false });
    }
    const content = match[1] ?? match[2] ?? '';
    if (content !== '') pieces.push({ text: content, bold: true });
    cursor = match.index + match[0].length;
    match = pattern.exec(text);
  }

  if (cursor < text.length) {
    pieces.push({ text: text.slice(cursor), bold: false });
  }

  return pieces.length > 0 ? pieces : [{ text, bold: false }];
}

/** Converte a resposta em parágrafos e listas. */
export function parseAssistantText(text: string): AssistantBlock[] {
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  const blocks: AssistantBlock[] = [];

  let paragraph: string[] = [];
  let list: { ordered: boolean; items: string[] } | null = null;

  const flushParagraph = (): void => {
    if (paragraph.length === 0) return;
    blocks.push({ kind: 'paragraph', pieces: parseInline(paragraph.join(' ').trim()) });
    paragraph = [];
  };

  const flushList = (): void => {
    if (!list) return;
    blocks.push({
      kind: 'list',
      ordered: list.ordered,
      items: list.items.map((item) => parseInline(item.trim())),
    });
    list = null;
  };

  for (const line of lines) {
    const listMatch = LIST_ITEM.exec(line);
    if (listMatch) {
      flushParagraph();
      const ordered = ORDERED_LIST_ITEM.test(line);
      if (list && list.ordered !== ordered) flushList();
      if (!list) list = { ordered, items: [] };
      list.items.push(listMatch[1] ?? '');
      continue;
    }

    flushList();

    if (line.trim() === '') {
      flushParagraph();
      continue;
    }

    paragraph.push(line.trim());
  }

  flushList();
  flushParagraph();

  return blocks;
}

function renderPieces(pieces: InlinePiece[]): ReactNode[] {
  return pieces.map((piece, index) =>
    piece.bold ? <strong key={index}>{piece.text}</strong> : <span key={index}>{piece.text}</span>,
  );
}

/** Texto do assistente com parágrafos, listas e negrito, sem HTML perigoso. */
export function AssistantText({ text }: { text: string }) {
  const blocks = parseAssistantText(text);

  return (
    <>
      {blocks.map((block, index) => {
        if (block.kind === 'list') {
          const ListTag = block.ordered ? 'ol' : 'ul';
          return (
            <ListTag key={index}>
              {block.items.map((item, itemIndex) => (
                <li key={itemIndex}>{renderPieces(item)}</li>
              ))}
            </ListTag>
          );
        }
        return <p key={index}>{renderPieces(block.pieces)}</p>;
      })}
    </>
  );
}
