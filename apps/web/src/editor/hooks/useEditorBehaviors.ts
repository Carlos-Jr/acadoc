import { useEffect } from 'react';
import type { Editor } from '@tiptap/core';
import type { EditorView } from '@tiptap/pm/view';
import { Fragment, Slice, type Node as PMNode } from '@tiptap/pm/model';
import { TextSelection, type Transaction } from '@tiptap/pm/state';
import { ReplaceAroundStep, ReplaceStep } from '@tiptap/pm/transform';
import {
  t,
  latexToDoc,
  shouldConvertLatexClipboard,
  type DocNode,
  type ImageAsset,
} from '@editmytex/shared';
import { labelFromFilename } from '../../lib/labels';
import { insertCitation, insertCrossRef } from '../insert';
import { parseTabularData, tabularDataToTable } from '../paste';
import { clampPosition } from '../menus/anchor';
import { useEditorMenu } from '../menus/editorMenuStore';
import { useProjectData } from '../projectStore';
import { useToast } from '../../ui';

export interface EditorBehaviors {
  handlePaste: (view: EditorView, event: ClipboardEvent) => boolean;
  handleDrop: (view: EditorView, event: DragEvent, moved: boolean) => boolean;
}

export interface UseEditorBehaviorsOptions {
  editor: Editor | null;
  uploadFile: (file: File) => Promise<ImageAsset>;
  /** Mostra o campo de legenda depois de inserir figura ou tabela. */
  requestCaption: (position: number, kind: 'table' | 'figure') => void;
  /** Aviso amigável quando o envio de uma imagem falha. */
  onUploadError?: (error: unknown) => void;
  /** Ref lida pelos handlers de `editorProps` (criada pelo componente). */
  target: React.MutableRefObject<EditorBehaviors | null>;
}

function isImageFile(file: File): boolean {
  return /^image\//.test(file.type) || file.type === 'application/pdf';
}

/** Blocos que precisam de um parágrafo depois para o cursor continuar no texto. */
const ATOMIC_BLOCKS = new Set(['table', 'mathBlock', 'codeBlock', 'figure']);

/**
 * Blocos que podem se fundir com o texto onde o cursor está sem virar outro
 * bloco: um parágrafo colado no fim de um parágrafo continua o mesmo texto.
 */
const MERGEABLE_TYPES = new Set(['paragraph']);

/**
 * Monta a fatia da colagem.
 *
 * Uma colagem de texto (o primeiro bloco é um parágrafo) tem as duas pontas
 * abertas e se funde com o texto do cursor, como em qualquer colagem comum. Um
 * trecho estruturado — título, lista, equação, figura ou tabela no começo —
 * entra como blocos fechados: com o início fechado, o ProseMirror divide o
 * parágrafo do cursor em vez de fundir o texto do título nele ("Início.Modelo
 * proposto" era o defeito) e o texto que ficar depois do cursor continua em
 * parágrafo próprio.
 */
function pasteSlice(content: readonly PMNode[], textLike: boolean): Slice {
  const last = content[content.length - 1];
  if (!last) return Slice.empty;

  const openStart = textLike ? 1 : 0;
  const openEnd = textLike && MERGEABLE_TYPES.has(last.type.name) ? 1 : 0;
  return new Slice(Fragment.fromArray([...content]), openStart, openEnd);
}

/**
 * Coloca o cursor no fim do conteúdo colado.
 *
 * Mapear a posição original não serve: com a fatia fechada, quem divide o
 * parágrafo é o próprio ProseMirror, e a posição mapeada para no meio do
 * caminho. O mapa do último passo diz onde o trecho colado termina. Nos blocos
 * fechados ele ainda inclui o parágrafo vazio que recebe o texto que já estava
 * no documento depois do cursor — por isso o cursor fica uma posição antes.
 */
function selectPasteEnd(tr: Transaction, textLike: boolean): void {
  const index = tr.steps.length - 1;
  if (index < 0) return;
  const step = tr.steps[index];
  if (!(step instanceof ReplaceStep || step instanceof ReplaceAroundStep)) return;

  let end = -1;
  tr.mapping.maps[index]?.forEach((_from, _to, _newFrom, newTo) => {
    if (end < 0) end = newTo;
  });
  if (end < 0) return;

  const target = Math.max(0, Math.min(textLike ? end : end - 1, tr.doc.content.size));
  tr.setSelection(TextSelection.near(tr.doc.resolve(target), -1));
}

/**
 * Substitui a seleção pelo documento convertido, numa única transação: um
 * Ctrl+Z devolve o texto que estava lá antes da colagem. O cursor fica no fim
 * do conteúdo colado.
 */
function insertLatexDoc(view: EditorView, doc: DocNode): boolean {
  const nodes = [...(doc.content ?? [])];
  const last = nodes[nodes.length - 1];
  if (!last) return false;
  if (ATOMIC_BLOCKS.has(last.type)) nodes.push({ type: 'paragraph' });

  try {
    const { state } = view;
    const content = nodes.map((node) => state.schema.nodeFromJSON(node));
    const textLike = MERGEABLE_TYPES.has(content[0]?.type.name ?? '');
    const tr = state.tr;
    tr.replaceSelection(pasteSlice(content, textLike));
    selectPasteEnd(tr, textLike);
    view.dispatch(tr.scrollIntoView());
    return true;
  } catch {
    return false;
  }
}

/** Cola texto sem formatação estranha: o conteúdo entra como parágrafos simples. */
function cleanPaste(view: EditorView, text: string): boolean {
  const { state } = view;
  const { schema } = state;

  if (state.selection.$from.parent.type.name !== 'paragraph') {
    view.dispatch(state.tr.insertText(text.replace(/\s*\n+\s*/g, ' ').trim()));
    return true;
  }

  const paragraph = schema.nodes.paragraph;
  if (!paragraph) return true;

  const lines = text.replace(/\r\n/g, '\n').replace(/\n+$/, '').split('\n');
  const nodes = lines.map((line) => paragraph.create(null, line ? schema.text(line) : undefined));
  const slice = Slice.maxOpen(Fragment.fromArray(nodes));
  view.dispatch(state.tr.replaceSelection(slice).scrollIntoView());
  return true;
}

/**
 * Colar e arrastar dentro do editor:
 * - imagem do computador (ou da área de transferência) → upload e figura no ponto solto;
 * - imagem já existente do projeto (arrastada da barra lateral) → figura;
 * - item da bibliografia (`application/x-editmytex-cite`) → citação;
 * - dados com tabulações/CSV → tabela com cabeçalho e pedido de legenda;
 * - trecho LaTeX (Overleaf, artigo, tese) → títulos, listas, tabelas, equações,
 *   figuras sem imagem, citações e referências cruzadas do editor, em uma única
 *   transação;
 * - texto comum → parágrafos simples.
 */
export function useEditorBehaviors({
  editor,
  uploadFile,
  requestCaption,
  onUploadError,
  target: behaviors,
}: UseEditorBehaviorsOptions): void {
  const toast = useToast();

  useEffect(() => {
    if (!editor) {
      behaviors.current = null;
      return;
    }

    const insertImageAt = (image: ImageAsset, position: number) => {
      const target = clampPosition(editor, position);
      editor
        .chain()
        .focus()
        .insertContentAt(target, [
          {
            type: 'figure',
            attrs: {
              imageId: image.id,
              caption: image.defaultCaption || image.filename.replace(/\.[^.]+$/, ''),
              label: image.defaultLabel || labelFromFilename(image.filename),
              width: 80,
              source: '',
            },
          },
          { type: 'paragraph' },
        ])
        .run();
      requestCaption(target, 'figure');
    };

    const uploadAndInsert = (files: File[], position: number) => {
      void (async () => {
        let offset = position;
        for (const file of files) {
          try {
            const image = await uploadFile(file);
            insertImageAt(image, offset);
            offset = clampPosition(editor, offset + 2);
          } catch (error) {
            onUploadError?.(error);
          }
        }
      })();
    };

    const insertTableAt = (text: string, view: EditorView): boolean => {
      const data = parseTabularData(text);
      if (!data) return false;
      const position = view.state.selection.from;
      editor
        .chain()
        .focus()
        .insertContent(tabularDataToTable(data))
        .run();
      requestCaption(position, 'table');
      return true;
    };

    behaviors.current = {
      handlePaste: (view, event) => {
        const data = event.clipboardData;
        if (!data) return false;

        const files = Array.from(data.files ?? []).filter(isImageFile);
        if (files.length > 0) {
          event.preventDefault();
          uploadAndInsert(files, view.state.selection.from);
          return true;
        }

        const citeKey = data.getData('application/x-editmytex-cite');
        if (citeKey) {
          event.preventDefault();
          insertCitation(editor, { keys: [citeKey], mode: 'parenthetical', locator: null });
          return true;
        }

        const reference = data.getData('application/x-editmytex-ref');
        if (reference) {
          event.preventDefault();
          insertCrossRef(editor, reference);
          return true;
        }

        const text = data.getData('text/plain');
        if (!text) return false;

        // Dentro de um bloco de código, o texto entra exatamente como colado.
        if (view.state.selection.$from.parent.type.name === 'codeBlock') {
          event.preventDefault();
          view.dispatch(view.state.tr.insertText(text.replace(/\r\n?/g, '\n')));
          return true;
        }

        // Trecho LaTeX (Overleaf, artigo, tese): vira os nós do editor.
        const html = data.getData('text/html');
        if (shouldConvertLatexClipboard({ text, html })) {
          event.preventDefault();
          const converted = latexToDoc(text, {
            existingLabels: useProjectData.getState().numbering.byLabel.keys(),
          });
          const hasContent = (converted.doc.content?.length ?? 0) > 0;

          // Só preâmbulo e comandos estruturais: nada a inserir.
          if (!hasContent) return true;

          if (insertLatexDoc(view, converted.doc)) {
            toast.push(t('LaTeX convertido para o editor.'), 'info');
            return true;
          }

          toast.push(
            t('Não foi possível converter o trecho colado; ele entrou como texto.'),
            'error',
          );
          return cleanPaste(view, text);
        }

        if (insertTableAt(text, view)) {
          event.preventDefault();
          return true;
        }

        event.preventDefault();
        return cleanPaste(view, text);
      },

      handleDrop: (view, event, moved) => {
        if (moved) return false;
        const position = view.posAtCoords({ left: event.clientX, top: event.clientY })?.pos;
        const target = position ?? view.state.selection.from;

        const files = Array.from(event.dataTransfer?.files ?? []).filter(isImageFile);
        if (files.length > 0) {
          event.preventDefault();
          uploadAndInsert(files, target);
          return true;
        }

        const citeKey = event.dataTransfer?.getData('application/x-editmytex-cite');
        if (citeKey) {
          event.preventDefault();
          editor.chain().focus().setTextSelection(target).run();
          insertCitation(editor, { keys: [citeKey], mode: 'parenthetical', locator: null });
          return true;
        }

        // Título arrastado do painel Estrutura → referência cruzada à seção.
        const reference = event.dataTransfer?.getData('application/x-editmytex-ref');
        if (reference) {
          event.preventDefault();
          editor.chain().focus().setTextSelection(target).run();
          insertCrossRef(editor, reference);
          return true;
        }

        const imageId = event.dataTransfer?.getData('application/x-editmytex-image');
        if (!imageId) return false;
        const image = useProjectData.getState().images.find((item) => item.id === imageId);
        if (!image) return false;
        event.preventDefault();
        insertImageAt(image, target);
        return true;
      },
    };

    return () => {
      behaviors.current = null;
    };
  }, [editor, onUploadError, requestCaption, toast, uploadFile]);
}
