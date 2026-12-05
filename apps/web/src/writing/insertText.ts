import type { Editor } from '@tiptap/core';
import { getCommandContext } from '../commands/registry';

/**
 * Inserção de frases no cursor.
 *
 * O painel de frases recebe o editor do capítulo aberto pelo contexto de
 * comandos (`useCommandContext`) e o repassa para cá. Sem editor explícito,
 * consultamos o mesmo contexto em código puro, aceitamos um editor publicado
 * em `window.editmytexEditor` (integrações e testes) e, em último caso, avisamos
 * por `editmytex:insert-text` para quem estiver escutando.
 *
 * A inserção é uma transação comum do ProseMirror: entra na pilha de desfazer
 * do capítulo e devolve o foco ao texto.
 *
 * A frase entra como um trecho de texto: quando o cursor está no meio de uma
 * palavra (ou logo depois de um sinal de pontuação), um espaço é acrescentado
 * antes dela; quando o texto seguinte não é espaço, pontuação nem fim de
 * parágrafo, um espaço é acrescentado depois. Espaço duplo nunca acontece.
 */

export const INSERT_TEXT_EVENT = 'editmytex:insert-text';
export const GAP_MARKER = '[...]';

export interface InsertTextDetail {
  text: string;
  chapterId?: string;
  /** Trecho que deve ficar selecionado após a inserção (a primeira lacuna). */
  selectText?: string;
}

interface editMytexWindow extends Window {
  editmytexEditor?: Editor;
  __editmytexEditor?: Editor;
}

interface EditorSelection {
  from: number;
  to: number;
  empty?: boolean;
}

/** Caractere usado no lugar de um nó folha (citação, fórmula) ao olhar o entorno. */
const LEAF_TEXT = '\ufffc';

/** O que já separa a frase do texto vizinho: espaço, pontuação ou fecha-par. */
const NO_SPACE_BEFORE = /\s$/u;
const NO_SPACE_AFTER = /^[\s.,;:!?…)\]}"'»›”’]/u;

export interface InsertionSpacing {
  /** Espaço que antecede a frase ('' quando não precisa). */
  prefix: string;
  /** Espaço que segue a frase ('' quando não precisa). */
  suffix: string;
}

/**
 * Espaços que faltam para a frase não colar no texto vizinho.
 *
 * `before` é o caractere imediatamente anterior ao cursor e `after` o seguinte;
 * ambos vazios no início e no fim do texto. Fim de parágrafo chega aqui como
 * quebra de linha (`\n`), que já separa as palavras.
 */
export function insertionSpacing(
  before: string,
  after: string,
  text: string,
): InsertionSpacing {
  const wordBefore = before !== '' && !NO_SPACE_BEFORE.test(before);
  const wordAfter = after !== '' && !NO_SPACE_AFTER.test(after);
  const prefix = wordBefore && !/^\s/u.test(text) ? ' ' : '';
  const suffix = wordAfter && !/\s$/u.test(text) ? ' ' : '';
  return { prefix, suffix };
}

function isUsable(editor: Editor | null | undefined): editor is Editor {
  return Boolean(editor && !editor.isDestroyed && editor.isEditable !== false);
}

function currentEditor(): Editor | null {
  if (typeof window === 'undefined') return null;
  const target = window as editMytexWindow;
  const editor = target.editmytexEditor ?? target.__editmytexEditor;
  return isUsable(editor) ? editor : null;
}

/**
 * Posição de inserção no editor.
 *
 * Com um cursor colocado pelo usuário, respeitamos a seleção atual. Quando o
 * editor nunca recebeu cursor (seleção padrão no início do documento), a frase
 * entra no fim do texto, que é o que a pessoa espera ao clicar no painel.
 */
function insertionStart(editor: Editor): { atEnd: boolean; from: number; to: number } {
  const selection = editor.state.selection as EditorSelection;
  const from =
    typeof selection.from === 'number'
      ? selection.from
      : typeof selection.to === 'number'
        ? selection.to
        : 1;
  const empty = selection.empty !== false;
  const neverPlaced = from <= 1 && empty;
  if (!neverPlaced) {
    const to = typeof selection.to === 'number' ? selection.to : from;
    return { atEnd: false, from, to: Math.max(from, to) };
  }

  const size = editor.state.doc?.content?.size ?? 1;
  const position = Math.max(1, size - 1);
  return { atEnd: true, from: position, to: position };
}

/** Caractere antes de `position` ('' no início do documento). */
function charBefore(editor: Editor, position: number): string {
  const doc = editor.state.doc as { textBetween?: (...args: unknown[]) => string };
  if (typeof doc?.textBetween !== 'function' || position <= 0) return '';
  try {
    return doc.textBetween(position - 1, position, '\n', LEAF_TEXT);
  } catch {
    return '';
  }
}

/** Caractere depois de `position` ('' no fim do documento). */
function charAfter(editor: Editor, position: number): string {
  const doc = editor.state.doc as {
    textBetween?: (...args: unknown[]) => string;
    content?: { size?: number };
  };
  if (typeof doc?.textBetween !== 'function') return '';
  const size = doc.content?.size ?? position + 1;
  if (position >= size) return '';
  try {
    return doc.textBetween(position, Math.min(position + 1, size), '\n', LEAF_TEXT);
  } catch {
    return '';
  }
}

/** Texto a gravar: a frase com os espaços que faltavam em volta. */
function withSpacing(editor: Editor, from: number, to: number, text: string): string {
  const { prefix, suffix } = insertionSpacing(charBefore(editor, from), charAfter(editor, to), text);
  return `${prefix}${text}${suffix}`;
}

/** Insere o texto no cursor e seleciona a primeira lacuna, quando existir. */
function insertIntoEditor(editor: Editor, text: string): boolean {
  try {
    const { atEnd, from: position, to } = insertionStart(editor);
    const content = withSpacing(editor, position, to, text);

    const chain = editor.chain().focus();
    if (atEnd) chain.setTextSelection(position);
    chain.insertContent(content).run();

    const gapIndex = content.indexOf(GAP_MARKER);
    if (gapIndex >= 0) {
      const gapFrom = position + gapIndex;
      editor
        .chain()
        .focus()
        .setTextSelection({ from: gapFrom, to: gapFrom + GAP_MARKER.length })
        .run();
    }
    return true;
  } catch {
    return false;
  }
}

/**
 * Insere o texto no cursor do editor informado.
 *
 * `editor` vem do contexto do capítulo aberto. Sem ele, tentamos o editor
 * publicado em `window` e, por fim, o evento `editmytex:insert-text`.
 */
export function insertAcademicText(
  text: string,
  chapterId?: string,
  editor?: Editor | null,
): boolean {
  const contextEditor = getCommandContext()?.editor ?? null;
  const target = isUsable(editor)
    ? editor
    : isUsable(contextEditor)
      ? contextEditor
      : currentEditor();
  if (target) {
    if (insertIntoEditor(target, text)) return true;
  }

  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent<InsertTextDetail>(INSERT_TEXT_EVENT, {
        detail: {
          text,
          ...(chapterId ? { chapterId } : {}),
          ...(text.includes(GAP_MARKER) ? { selectText: GAP_MARKER } : {}),
        },
      }),
    );
  }
  return false;
}
