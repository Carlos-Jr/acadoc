/**
 * Aplicação da sugestão no documento.
 *
 * A sugestão inteira entra em UMA transação do ProseMirror: um único Ctrl+Z
 * desfaz a alteração. Antes de aplicar, o trecho é serializado de novo para
 * garantir que o documento não mudou desde que o Assistente foi aberto.
 */
import type { Editor } from '@tiptap/core';
import type { Node as PMNode } from '@tiptap/pm/model';
import { splitParagraphs } from './tokens';
import {
  buildSuggestionParagraphs,
  serializeSelection,
  type SerializedSelection,
} from './serialize';

export type ApplyAssistantOutcome =
  | { ok: true }
  | { ok: false; reason: 'changed' | 'empty' | 'unsupported' };

export interface SuggestionOperation {
  from: number;
  to: number;
  nodes: PMNode[];
  /** Inserção de blocos (parágrafos extras), não substituição de trecho. */
  insertion: boolean;
}

/**
 * Calcula as operações necessárias para colocar os parágrafos sugeridos no
 * lugar do trecho selecionado, preservando o texto fora da seleção.
 */
export function buildSuggestionOperations(
  serialized: SerializedSelection,
  paragraphs: PMNode[][],
  editor: Editor,
): SuggestionOperation[] {
  const blocks = serialized.blocks;
  if (blocks.length === 0) return [];

  const operations: SuggestionOperation[] = [];
  const total = blocks.length;

  if (paragraphs.length === 0) return [];
  const lastBlock = blocks[total - 1];
  if (!lastBlock) return [];

  if (paragraphs.length <= total) {
    const paired = paragraphs.length - 1;
    for (let index = 0; index < paired; index += 1) {
      const block = blocks[index];
      const nodes = paragraphs[index];
      if (block && nodes) {
        operations.push({ from: block.from, to: block.to, nodes, insertion: false });
      }
    }
    // Os blocos do meio que sobraram têm o conteúdo da seleção removido.
    for (let index = paired; index < total - 1; index += 1) {
      const block = blocks[index];
      if (!block) continue;
      if (block.fullySelected && block.type === 'paragraph' && block.parentType === 'doc') {
        // Parágrafo inteiro selecionado no nível do documento: some por completo,
        // sem deixar um parágrafo vazio no meio do texto.
        operations.push({ from: block.start, to: block.end, nodes: [], insertion: false });
      } else {
        operations.push({ from: block.from, to: block.to, nodes: [], insertion: false });
      }
    }
    const lastParagraph = paragraphs[paragraphs.length - 1];
    if (lastParagraph) {
      operations.push({
        from: lastBlock.from,
        to: lastBlock.to,
        nodes: lastParagraph,
        insertion: false,
      });
    }
    return sortDescending(operations);
  }

  // Mais parágrafos do que blocos: os excedentes entram depois do último bloco.
  for (let index = 0; index < total; index += 1) {
    const block = blocks[index];
    const nodes = paragraphs[index];
    if (block && nodes) {
      operations.push({ from: block.from, to: block.to, nodes, insertion: false });
    }
  }

  const paragraphType = editor.schema.nodes.paragraph;
  if (paragraphType) {
    const extras = paragraphs
      .slice(total)
      .map((nodes) => paragraphType.create(null, nodes.length > 0 ? nodes : undefined));
    if (extras.length > 0) {
      operations.push({
        from: lastBlock.end,
        to: lastBlock.end,
        nodes: extras,
        insertion: true,
      });
    }
  }

  return sortDescending(operations);
}

function sortDescending(operations: SuggestionOperation[]): SuggestionOperation[] {
  // De trás para frente, as posições dos trechos anteriores continuam válidas.
  return [...operations].sort((left, right) => right.from - left.from);
}

/** Aplica a sugestão de texto (modo editar). */
export function applyAssistantText(
  editor: Editor,
  serialized: SerializedSelection,
  suggestion: string,
): ApplyAssistantOutcome {
  const { doc } = editor.state;
  if (serialized.blocks.length === 0) return { ok: false, reason: 'empty' };
  if (serialized.to > doc.content.size) return { ok: false, reason: 'changed' };

  let current: SerializedSelection;
  try {
    current = serializeSelection(doc, serialized.from, serialized.to);
  } catch {
    return { ok: false, reason: 'changed' };
  }
  if (current.text !== serialized.text) return { ok: false, reason: 'changed' };

  const paragraphs = buildSuggestionParagraphs(serialized, suggestion, editor.schema);
  const operations = buildSuggestionOperations(serialized, paragraphs, editor);
  if (operations.length === 0) return { ok: false, reason: 'empty' };

  const transaction = editor.state.tr;
  for (const operation of operations) {
    if (operation.insertion) {
      transaction.insert(operation.from, operation.nodes);
    } else {
      transaction.replaceWith(operation.from, operation.to, operation.nodes);
    }
  }

  if (!transaction.docChanged) return { ok: false, reason: 'empty' };
  editor.view.dispatch(transaction);
  return { ok: true };
}

/** Atualiza a legenda da figura no popover de sugestão de legenda. */
export function applyCaptionSuggestion(
  editor: Editor,
  options: { pos: number; imageId: string; caption: string },
): boolean {
  const { doc } = editor.state;
  if (options.pos < 0 || options.pos >= doc.content.size) return false;
  const node = doc.nodeAt(options.pos);
  if (!node || node.type.name !== 'figure') return false;
  if (node.attrs.imageId !== options.imageId) return false;
  const transaction = editor.state.tr.setNodeMarkup(options.pos, undefined, {
    ...node.attrs,
    caption: options.caption,
  });
  editor.view.dispatch(transaction);
  return true;
}

/** Insere a continuação sugerida na posição do cursor. */
export function applyContinuationSuggestion(
  editor: Editor,
  pos: number,
  text: string,
): boolean {
  const { doc } = editor.state;
  if (pos < 0 || pos > doc.content.size) return false;
  const paragraphs = splitParagraphs(text).filter((paragraph) => paragraph.trim() !== '');
  if (paragraphs.length === 0) return false;

  const transaction = editor.state.tr;
  const first = paragraphs[0] ?? '';
  if (first) transaction.insertText(first, pos);

  const paragraphType = editor.schema.nodes.paragraph;
  const rest = paragraphs.slice(1);
  if (paragraphType && rest.length > 0) {
    const nodes = rest.map((paragraph) =>
      paragraphType.create(null, paragraph ? editor.schema.text(paragraph) : undefined),
    );
    transaction.insert(pos + first.length, nodes);
  }

  if (!transaction.docChanged) return false;
  editor.view.dispatch(transaction);
  return true;
}
