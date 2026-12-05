/**
 * Ferramentas de CLIENTE do chat do Assistente.
 *
 * Elas agem sobre o capítulo aberto no editor, em UMA transação do ProseMirror
 * (um Ctrl+Z desfaz a alteração inteira). `propor_texto` não altera nada: monta
 * o cartão de proposta com as diferenças palavra a palavra, e o texto só é
 * aplicado depois do aceite do usuário.
 */
import type { Editor } from '@tiptap/core';
import { NodeSelection } from '@tiptap/pm/state';
import type {
  AssistantChatMessage,
  AssistantToolCall,
  DocumentIssue,
} from '@editmytex/shared';
import { t, summarizeIssues, summaryLabel } from '@editmytex/shared';

import { errorMessage } from '../../api/client';
import { evaluateDocument, loadReviewData, type ReviewData } from '../../review/checks';
import { applyAssistantText, type ApplyAssistantOutcome } from '../apply';
import { diffAssistantText, type AssistantDiffPart } from '../diff';
import type { SerializedSelection } from '../serialize';
import { isClientToolName } from './tools';

export interface ClientToolEnvironment {
  projectId: string;
  editor: Editor | null;
  /** Capítulo aberto agora. */
  chapterId: string | null;
  /** Capítulo em que o pedido foi feito; a ação não troca de capítulo sozinha. */
  requestChapterId: string | null;
  bibliographyKeys: ReadonlySet<string>;
  acronymKeys: ReadonlySet<string>;
  /**
   * Consulta fresca das chaves, usada quando a lista em memória não tem a
   * chave — por exemplo logo depois de `adicionar_referencia`/`adicionar_sigla`.
   */
  resolveBibliographyKeys?: () => Promise<ReadonlySet<string>>;
  resolveAcronymKeys?: () => Promise<ReadonlySet<string>>;
  /** Injetáveis nos testes. */
  loadReview?: (projectId: string) => Promise<ReviewData>;
  evaluate?: (data: ReviewData) => DocumentIssue[];
}

export type ProposalPlacement = 'substituir_selecao' | 'inserir_no_cursor';

export interface ChatProposal {
  toolCallId: string;
  placement: ProposalPlacement;
  text: string;
  explanation: string;
  /** Capítulo em que a proposta foi pedida. */
  chapterId: string | null;
  /** Trecho (ou cursor) de onde a proposta partiu. */
  serialized: SerializedSelection;
  diff: AssistantDiffPart[];
}

export type ClientToolMessage = Extract<AssistantChatMessage, { role: 'tool' }>;

export type ClientToolOutcome =
  | { kind: 'message'; message: ClientToolMessage }
  | { kind: 'proposal'; proposal: ChatProposal };

export type ApplyProposalOutcome =
  | { ok: true }
  | { ok: false; reason: string };

const NO_EDITOR_MESSAGE =
  t('Nenhum capítulo está aberto no editor. Abra um capítulo para usar esta ferramenta.');

const CHAPTER_CHANGED_MESSAGE =
  t('O capítulo aberto mudou desde o pedido. Abra o capítulo certo e peça novamente.');

function toolMessage(
  call: AssistantToolCall,
  ok: boolean,
  summary: string,
  data: Record<string, unknown> = {},
): ClientToolMessage {
  return {
    role: 'tool',
    toolCallId: call.id,
    name: call.name,
    content: JSON.stringify({ ok, ...data }),
    summary,
    ok,
  };
}

function failure(
  call: AssistantToolCall,
  summary: string,
  extra: Record<string, unknown> = {},
): ClientToolOutcome {
  return { kind: 'message', message: toolMessage(call, false, summary, extra) };
}

function readString(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function editorOf(environment: ClientToolEnvironment): Editor | null {
  if (!environment.editor || environment.editor.isDestroyed) return null;
  return environment.editor;
}

// ---------------------------------------------------------------------------
// inserir_citacao
// ---------------------------------------------------------------------------

/** Posição inline válida para inserir um nó (cursor ou fim da seleção). */
function inlineInsertPosition(editor: Editor): number | null {
  const { selection, doc } = editor.state;
  if (selection instanceof NodeSelection && selection.node.isBlock) return null;
  const position = selection.empty ? selection.from : selection.to;
  if (position < 0 || position > doc.content.size) return null;
  const $position = doc.resolve(position);
  if (!$position.parent.inlineContent) return null;
  return position;
}

async function insertCitation(
  call: AssistantToolCall,
  environment: ClientToolEnvironment,
): Promise<ClientToolOutcome> {
  const editor = editorOf(environment);
  if (!editor) return failure(call, NO_EDITOR_MESSAGE);

  const rawKeys = call.args.chaves;
  const keys = Array.isArray(rawKeys)
    ? rawKeys.filter((key): key is string => typeof key === 'string').map((key) => key.trim())
    : [];
  const validKeys = keys.filter((key) => key !== '');

  if (validKeys.length === 0) {
    return failure(call, t('Informe ao menos uma chave da bibliografia para a citação.'));
  }

  let known = environment.bibliographyKeys;
  let missing = validKeys.filter((key) => !known.has(key));
  if (missing.length > 0) {
    known = await freshKeys(known, environment.resolveBibliographyKeys);
    missing = validKeys.filter((key) => !known.has(key));
  }
  if (missing.length > 0) {
    return failure(
      call,
      t('Estas chaves não estão na bibliografia: {0}.', { 0: missing.join(', ') }),
      { chavesAusentes: missing },
    );
  }

  return insertCitationNow(call, editor, validKeys);
}

function insertCitationNow(
  call: AssistantToolCall,
  editor: Editor,
  validKeys: string[],
): ClientToolOutcome {
  const position = inlineInsertPosition(editor);
  if (position === null) {
    return failure(call, t('Coloque o cursor em um parágrafo para inserir a citação.'));
  }

  const mode = call.args.modo === 'narrativa' ? 'narrative' : 'parenthetical';
  const page = readString(call.args.pagina).trim();
  const citation = editor.schema.nodes.citation;
  if (!citation) return failure(call, t('O editor não está pronto para inserir citações.'));

  try {
    const transaction = editor.state.tr.insert(
      position,
      citation.create({ keys: validKeys, mode, locator: page || null }),
    );
    editor.view.dispatch(transaction);
  } catch {
    return failure(call, t('Não foi possível inserir a citação neste ponto do texto.'));
  }

  const keysLabel = validKeys.join('; ');
  const pageLabel = page ? `, ${page}` : '';
  return {
    kind: 'message',
    message: toolMessage(
      call,
      true,
      t('Citação inserida: {keysLabel}{pageLabel}.', { keysLabel, pageLabel }),
      { chaves: validKeys, modo: mode === 'narrative' ? 'narrativa' : 'parentetica' },
    ),
  };
}

/** Chaves frescas do projeto, caindo para a lista em memória se a consulta falhar. */
async function freshKeys(
  current: ReadonlySet<string>,
  resolver: (() => Promise<ReadonlySet<string>>) | undefined,
): Promise<ReadonlySet<string>> {
  if (!resolver) return current;
  try {
    return await resolver();
  } catch {
    return current;
  }
}

// ---------------------------------------------------------------------------
// marcar_sigla
// ---------------------------------------------------------------------------

const WORD_CHARACTER = /[\p{L}\p{N}]/u;

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Blocos em que a sigla não deve ser convertida (títulos e código). */
function isProtectedParent(name: string | undefined): boolean {
  return name === 'heading' || name === 'codeBlock';
}

export interface MarkAcronymResult {
  ok: boolean;
  count: number;
  reason?: string;
}

/**
 * Troca as ocorrências em texto simples da sigla pelo nó `acronym`.
 *
 * Só casa a palavra inteira, com as maiúsculas exatas, e ignora títulos,
 * blocos de código e trechos com a marca de código.
 */
export function markAcronymOccurrences(editor: Editor, key: string): MarkAcronymResult {
  if (key === '') return { ok: false, count: 0, reason: t('Informe a sigla.') };
  const acronymType = editor.schema.nodes.acronym;
  if (!acronymType) {
    return { ok: false, count: 0, reason: t('O editor não está pronto para marcar siglas.') };
  }

  const pattern = new RegExp(escapeRegExp(key), 'g');
  const matches: Array<{ from: number; to: number }> = [];

  editor.state.doc.descendants((node, pos, parent) => {
    if (!node.isText || !node.text) return;
    if (isProtectedParent(parent?.type.name)) return;
    if (node.marks.some((mark) => mark.type.name === 'code')) return;

    const text = node.text;
    pattern.lastIndex = 0;
    let found = pattern.exec(text);
    while (found) {
      const index = found.index;
      const before = index > 0 ? text.charAt(index - 1) : '';
      const after = text.charAt(index + key.length);
      const wholeWord =
        (before === '' || !WORD_CHARACTER.test(before)) &&
        (after === '' || !WORD_CHARACTER.test(after));

      if (wholeWord) {
        matches.push({ from: pos + index, to: pos + index + key.length });
      }
      if (found[0] === '') pattern.lastIndex += 1;
      found = pattern.exec(text);
    }
  });

  if (matches.length === 0) {
    return { ok: true, count: 0 };
  }

  try {
    const transaction = editor.state.tr;
    // De trás para frente: as posições anteriores continuam válidas.
    for (const match of [...matches].sort((left, right) => right.from - left.from)) {
      transaction.replaceWith(match.from, match.to, acronymType.create({ key }));
    }
    editor.view.dispatch(transaction);
  } catch {
    return {
      ok: false,
      count: 0,
      reason: t('Não foi possível marcar a sigla neste trecho do texto.'),
    };
  }

  return { ok: true, count: matches.length };
}

async function markAcronym(
  call: AssistantToolCall,
  environment: ClientToolEnvironment,
): Promise<ClientToolOutcome> {
  const editor = editorOf(environment);
  if (!editor) return failure(call, NO_EDITOR_MESSAGE);

  const key = readString(call.args.sigla).trim();
  if (key === '') return failure(call, t('Informe a sigla que deve ser marcada.'));

  let known = environment.acronymKeys;
  if (!known.has(key)) {
    known = await freshKeys(known, environment.resolveAcronymKeys);
  }
  if (!known.has(key)) {
    return failure(call, t('A sigla {key} não está cadastrada neste projeto.', { key }));
  }

  const result = markAcronymOccurrences(editor, key);
  if (!result.ok) return failure(call, result.reason ?? t('Não foi possível marcar a sigla.'));

  const summary =
    result.count === 0
      ? t('Nenhuma ocorrência de {key} em texto simples foi encontrada no capítulo.', { key })
      : t('{count} {0} de {key} {1} como sigla.', { count: result.count, 0: result.count === 1 ? t('ocorrência') : t('ocorrências'), key, 1: result.count === 1 ? t('marcada') : t('marcadas') });

  return {
    kind: 'message',
    message: toolMessage(call, true, summary, { sigla: key, marcadas: result.count }),
  };
}

// ---------------------------------------------------------------------------
// verificar_documento
// ---------------------------------------------------------------------------

const MAX_ISSUES_IN_RESULT = 25;

function summarizeForModel(issues: DocumentIssue[]): Array<Record<string, unknown>> {
  return issues.slice(0, MAX_ISSUES_IN_RESULT).map((issue) => ({
    codigo: issue.code,
    gravidade: issue.severity,
    mensagem: issue.message,
    capituloId: issue.chapterId,
    alvo: issue.target,
  }));
}

async function verifyDocument(
  call: AssistantToolCall,
  environment: ClientToolEnvironment,
): Promise<ClientToolOutcome> {
  try {
    const load = environment.loadReview ?? loadReviewData;
    const evaluate = environment.evaluate ?? evaluateDocument;
    const data = await load(environment.projectId);
    const issues = evaluate(data);
    const summary = summarizeIssues(issues);
    const label = summaryLabel(summary);
    return {
      kind: 'message',
      message: toolMessage(
        call,
        true,
        summary.total === 0 ? `${label}.` : t('{label} no documento.', { label }),
        { resumo: summary, problemas: summarizeForModel(issues) },
      ),
    };
  } catch (error) {
    return failure(
      call,
      errorMessage(error, t('Não foi possível verificar o documento agora.')),
    );
  }
}

// ---------------------------------------------------------------------------
// propor_texto
// ---------------------------------------------------------------------------

function proposeText(
  call: AssistantToolCall,
  environment: ClientToolEnvironment,
  serialized: SerializedSelection | null,
): ClientToolOutcome {
  const editor = editorOf(environment);
  if (!editor) return failure(call, NO_EDITOR_MESSAGE);
  if (environment.requestChapterId !== environment.chapterId) {
    return failure(call, CHAPTER_CHANGED_MESSAGE);
  }
  if (!serialized) {
    return failure(call, t('Não foi possível capturar a seleção do pedido. Tente novamente.'));
  }

  const text = readString(call.args.texto);
  if (text.trim() === '') return failure(call, t('A proposta de texto veio vazia.'));

  const placement: ProposalPlacement =
    call.args.onde === 'inserir_no_cursor' ? 'inserir_no_cursor' : 'substituir_selecao';

  return {
    kind: 'proposal',
    proposal: {
      toolCallId: call.id,
      placement,
      text,
      explanation: readString(call.args.explicacao).trim(),
      chapterId: environment.chapterId,
      serialized,
      diff: diffAssistantText(serialized, text),
    },
  };
}

// ---------------------------------------------------------------------------
// Execução
// ---------------------------------------------------------------------------

/** Executa uma ferramenta de cliente. Ferramentas de servidor devolvem falha. */
export async function runClientTool(
  call: AssistantToolCall,
  environment: ClientToolEnvironment,
  serialized: SerializedSelection | null,
): Promise<ClientToolOutcome> {
  if (!isClientToolName(call.name)) {
    return failure(call, t('Esta ferramenta não pode ser executada no navegador.'));
  }

  switch (call.name) {
    case 'inserir_citacao':
      return insertCitation(call, environment);
    case 'marcar_sigla':
      return markAcronym(call, environment);
    case 'propor_texto':
      return proposeText(call, environment, serialized);
    case 'verificar_documento':
      return verifyDocument(call, environment);
    default:
      return failure(call, t('Ferramenta desconhecida.'));
  }
}

/**
 * Aplica a proposta no capítulo aberto. Devolve o motivo quando a seleção (ou o
 * capítulo) mudou desde o pedido — nesse caso nada é alterado.
 */
export function applyChatProposal(
  editor: Editor | null,
  proposal: ChatProposal,
  currentChapterId: string | null,
): ApplyProposalOutcome {
  if (!editor || editor.isDestroyed) {
    return { ok: false, reason: NO_EDITOR_MESSAGE };
  }
  if (proposal.chapterId !== currentChapterId) {
    return { ok: false, reason: CHAPTER_CHANGED_MESSAGE };
  }

  if (proposal.placement === 'inserir_no_cursor') {
    const { selection } = editor.state;
    if (!selection.empty || selection.from !== proposal.serialized.from) {
      return {
        ok: false,
        reason: t('O cursor mudou desde o pedido. Posicione o cursor e peça novamente.'),
      };
    }
  }

  const outcome: ApplyAssistantOutcome = applyAssistantText(
    editor,
    proposal.serialized,
    proposal.text,
  );
  if (outcome.ok) return { ok: true };
  if (outcome.reason === 'changed') {
    return {
      ok: false,
      reason: t('A seleção mudou desde o pedido. Selecione o texto novamente e peça de novo.'),
    };
  }
  return { ok: false, reason: t('Não foi possível aplicar a proposta neste trecho do texto.') };
}
