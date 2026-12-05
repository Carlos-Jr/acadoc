import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from '@testing-library/react';
import type { Editor } from '@tiptap/core';
import type { Acronym, AssistantToolCall, DocNode } from '@editmytex/shared';
import { EditorHarness } from './editorHarness';
import {
  applyChatProposal,
  markAcronymOccurrences,
  runClientTool,
  type ChatProposal,
  type ClientToolEnvironment,
} from '../src/assistant/chat/clientTools';
import { serializeSelection } from '../src/assistant/serialize';
import { useProjectData } from '../src/editor/projectStore';

const LLM: Acronym = {
  id: 'acr-1',
  projectId: 'projeto-1',
  key: 'LLM',
  long: 'Large Language Model',
  createdAt: '2024-01-01T00:00:00.000Z',
};

function renderEditor(content: DocNode): Editor {
  const holder: { current: Editor | null } = { current: null };
  render(
    <EditorHarness
      content={content}
      onReady={(instance) => {
        holder.current = instance;
      }}
    />,
  );
  if (!holder.current) throw new Error('O editor não foi criado.');
  return holder.current;
}

function environment(
  editor: Editor | null,
  overrides: Partial<ClientToolEnvironment> = {},
): ClientToolEnvironment {
  return {
    projectId: 'projeto-1',
    editor,
    chapterId: 'cap-1',
    requestChapterId: 'cap-1',
    bibliographyKeys: new Set(['silva2024', 'vaswani2017']),
    acronymKeys: new Set(['LLM']),
    ...overrides,
  };
}

function call(name: AssistantToolCall['name'], args: Record<string, unknown>): AssistantToolCall {
  return { id: `call-${name}`, name, args };
}

function paragraphWith(content: Array<Record<string, unknown>>): DocNode {
  return {
    type: 'doc',
    content: [{ type: 'paragraph', content }],
  } as unknown as DocNode;
}

function textDoc(text: string): DocNode {
  return paragraphWith([{ type: 'text', text }]);
}

function countNodes(editor: Editor, type: string): number {
  let count = 0;
  editor.state.doc.descendants((node) => {
    if (node.type.name === type) count += 1;
  });
  return count;
}

function resultData(message: { content: string }): Record<string, unknown> {
  return JSON.parse(message.content) as Record<string, unknown>;
}

beforeEach(() => {
  useProjectData.setState({ acronyms: [LLM] });
});

afterEach(() => {
  useProjectData.setState({ acronyms: [] });
});

describe('ferramenta inserir_citacao', () => {
  it('insere o nó de citação no cursor em uma transação desfazível', async () => {
    const editor = renderEditor(textDoc('Texto com citação.'));
    editor.commands.setTextSelection(editor.state.doc.content.size - 1);

    const outcome = await runClientTool(
      call('inserir_citacao', { chaves: ['silva2024'], modo: 'narrativa', pagina: 'p. 10' }),
      environment(editor),
      null,
    );

    expect(outcome.kind).toBe('message');
    if (outcome.kind !== 'message') return;
    expect(outcome.message.ok).toBe(true);
    expect(outcome.message.summary).toContain('silva2024');

    const citations: Array<Record<string, unknown>> = [];
    editor.state.doc.descendants((node) => {
      if (node.type.name === 'citation') citations.push(node.attrs);
    });
    expect(citations).toHaveLength(1);
    expect(citations[0]).toMatchObject({
      keys: ['silva2024'],
      mode: 'narrative',
      locator: 'p. 10',
    });

    editor.commands.undo();
    expect(countNodes(editor, 'citation')).toBe(0);
    expect(editor.getText()).toBe('Texto com citação.');
  });

  it('insere ao fim da seleção e usa o modo parentético por padrão', async () => {
    const editor = renderEditor(textDoc('Primeiro segundo'));
    editor.commands.setTextSelection({ from: 1, to: 8 });

    await runClientTool(
      call('inserir_citacao', { chaves: ['silva2024', 'vaswani2017'] }),
      environment(editor),
      null,
    );

    const citation = editor.state.doc.nodeAt(8);
    expect(citation?.type.name).toBe('citation');
    expect(citation?.attrs.mode).toBe('parenthetical');
    expect(citation?.attrs.locator).toBeNull();
    expect(editor.getText()).toBe('Primeiro segundo');
  });

  it('recusa chaves que não estão na bibliografia', async () => {
    const editor = renderEditor(textDoc('Texto.'));
    editor.commands.setTextSelection(editor.state.doc.content.size - 1);

    const outcome = await runClientTool(
      call('inserir_citacao', { chaves: ['inexistente'] }),
      environment(editor),
      null,
    );

    expect(outcome.kind).toBe('message');
    if (outcome.kind !== 'message') return;
    expect(outcome.message.ok).toBe(false);
    expect(outcome.message.summary).toContain('não estão na bibliografia');
    expect(countNodes(editor, 'citation')).toBe(0);
  });

  it('consulta as chaves atuais quando a lista em memória está atrasada', async () => {
    const editor = renderEditor(textDoc('Texto.'));
    editor.commands.setTextSelection(editor.state.doc.content.size - 1);
    const resolveBibliographyKeys = vi.fn(async () => new Set(['nova2025']));

    const outcome = await runClientTool(
      call('inserir_citacao', { chaves: ['nova2025'] }),
      environment(editor, { resolveBibliographyKeys }),
      null,
    );

    expect(resolveBibliographyKeys).toHaveBeenCalledTimes(1);
    expect(outcome.kind).toBe('message');
    if (outcome.kind !== 'message') return;
    expect(outcome.message.ok).toBe(true);
    expect(countNodes(editor, 'citation')).toBe(1);
  });

  it('avisa quando não há capítulo aberto', async () => {
    const outcome = await runClientTool(
      call('inserir_citacao', { chaves: ['silva2024'] }),
      environment(null),
      null,
    );

    expect(outcome.kind).toBe('message');
    if (outcome.kind !== 'message') return;
    expect(outcome.message.ok).toBe(false);
    expect(outcome.message.summary).toContain('Nenhum capítulo');
  });
});

describe('ferramenta marcar_sigla', () => {
  const content: DocNode = {
    type: 'doc',
    content: [
      {
        type: 'heading',
        attrs: { level: 1 },
        content: [{ type: 'text', text: 'LLM no título' }],
      },
      {
        type: 'paragraph',
        content: [{ type: 'text', text: 'O LLM ajuda. Os LLMs e llm ficam. LLM.' }],
      },
    ],
  } as DocNode;

  it('troca só as ocorrências da palavra inteira, com maiúsculas exatas', () => {
    const editor = renderEditor(content);

    const result = markAcronymOccurrences(editor, 'LLM');
    expect(result).toEqual({ ok: true, count: 2 });
    expect(countNodes(editor, 'acronym')).toBe(2);

    // O título não é alterado, e "LLMs"/"llm" continuam texto comum.
    const heading = editor.state.doc.firstChild;
    expect(heading?.type.name).toBe('heading');
    expect(heading?.textContent).toBe('LLM no título');
    expect(editor.getText()).toContain('LLMs');
    expect(editor.getText()).toContain('llm');
  });

  it('devolve quantas foram marcadas e desfaz tudo com um Ctrl+Z', async () => {
    const editor = renderEditor(content);

    const outcome = await runClientTool(
      call('marcar_sigla', { sigla: 'LLM' }),
      environment(editor),
      null,
    );

    expect(outcome.kind).toBe('message');
    if (outcome.kind !== 'message') return;
    expect(outcome.message.ok).toBe(true);
    expect(outcome.message.summary).toContain('2 ocorrências');
    expect(resultData(outcome.message)).toMatchObject({ sigla: 'LLM', marcadas: 2 });

    editor.commands.undo();
    expect(countNodes(editor, 'acronym')).toBe(0);
  });

  it('recusa sigla que não existe no projeto', async () => {
    const editor = renderEditor(content);

    const outcome = await runClientTool(
      call('marcar_sigla', { sigla: 'IA' }),
      environment(editor),
      null,
    );

    expect(outcome.kind).toBe('message');
    if (outcome.kind !== 'message') return;
    expect(outcome.message.ok).toBe(false);
    expect(outcome.message.summary).toContain('não está cadastrada');
    expect(countNodes(editor, 'acronym')).toBe(0);
  });

  it('consulta as siglas atuais quando a lista em memória está atrasada', async () => {
    const editor = renderEditor({
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [{ type: 'text', text: 'A API do sistema.' }],
        },
      ],
    } as unknown as DocNode);
    const resolveAcronymKeys = vi.fn(async () => new Set(['API']));

    const outcome = await runClientTool(
      call('marcar_sigla', { sigla: 'API' }),
      environment(editor, { resolveAcronymKeys }),
      null,
    );

    expect(resolveAcronymKeys).toHaveBeenCalledTimes(1);
    expect(outcome.kind).toBe('message');
    if (outcome.kind !== 'message') return;
    expect(outcome.message.ok).toBe(true);
    expect(countNodes(editor, 'acronym')).toBe(1);
  });
});

describe('ferramenta verificar_documento', () => {
  it('devolve o resumo dos problemas do documento', async () => {
    const issues = [
      {
        code: 'broken_crossref',
        severity: 'error' as const,
        message: 'Referência quebrada.',
        chapterId: 'cap-1',
        target: 'fig-x',
        settingsTab: null,
      },
      {
        code: 'very_long_paragraph',
        severity: 'info' as const,
        message: 'Parágrafo longo.',
        chapterId: 'cap-1',
        target: null,
        settingsTab: null,
      },
    ];

    const outcome = await runClientTool(
      call('verificar_documento', {}),
      environment(null, {
        loadReview: async () => ({}) as never,
        evaluate: () => issues,
      }),
      null,
    );

    expect(outcome.kind).toBe('message');
    if (outcome.kind !== 'message') return;
    expect(outcome.message.ok).toBe(true);
    expect(outcome.message.summary).toBe('1 erro · 1 sugestão no documento.');
    expect(resultData(outcome.message)).toMatchObject({
      resumo: { errors: 1, warnings: 0, infos: 1, total: 2 },
    });
  });
});

describe('ferramenta propor_texto', () => {
  it('monta a proposta com o diff sem alterar o documento', async () => {
    const editor = renderEditor(textDoc('Texto original para revisar.'));
    const serialized = serializeSelection(editor.state.doc, 1, 15);

    const outcome = await runClientTool(
      call('propor_texto', {
        texto: 'Texto novo',
        explicacao: 'Mais direto.',
        onde: 'substituir_selecao',
      }),
      environment(editor),
      serialized,
    );

    expect(outcome.kind).toBe('proposal');
    if (outcome.kind !== 'proposal') return;
    expect(outcome.proposal.text).toBe('Texto novo');
    expect(outcome.proposal.placement).toBe('substituir_selecao');
    expect(outcome.proposal.explanation).toBe('Mais direto.');
    expect(outcome.proposal.diff.some((part) => part.change === 'removed')).toBe(true);
    expect(outcome.proposal.diff.some((part) => part.change === 'added')).toBe(true);
    expect(editor.getText()).toBe('Texto original para revisar.');
  });

  it('preserva os marcadores ⟦n⟧ ao aplicar a proposta', async () => {
    const content = {
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [
            { type: 'text', text: 'Antes ' },
            { type: 'citation', attrs: { keys: ['silva2024'], mode: 'parenthetical', locator: null } },
            { type: 'text', text: ' depois.' },
          ],
        },
      ],
    } as unknown as DocNode;

    const editor = renderEditor(content);
    const serialized = serializeSelection(editor.state.doc, 1, 16);
    expect(serialized.text).toBe('Antes ⟦1⟧ depois.');

    const outcome = await runClientTool(
      call('propor_texto', { texto: 'Começo ⟦1⟧ fim.', onde: 'substituir_selecao' }),
      environment(editor),
      serialized,
    );
    if (outcome.kind !== 'proposal') throw new Error('A proposta não foi criada.');

    expect(applyChatProposal(editor, outcome.proposal, 'cap-1')).toEqual({ ok: true });
    expect(countNodes(editor, 'citation')).toBe(1);
    expect(editor.state.doc.firstChild?.textContent).toBe('Começo  fim.');
  });

  it('aplica a proposta no lugar da seleção e desfaz em uma transação', async () => {
    const editor = renderEditor(textDoc('Texto original para revisar.'));
    const serialized = serializeSelection(editor.state.doc, 1, 15);
    const outcome = await runClientTool(
      call('propor_texto', { texto: 'Texto novo', onde: 'substituir_selecao' }),
      environment(editor),
      serialized,
    );
    if (outcome.kind !== 'proposal') throw new Error('A proposta não foi criada.');

    expect(applyChatProposal(editor, outcome.proposal, 'cap-1')).toEqual({ ok: true });
    expect(editor.getText()).toBe('Texto novo para revisar.');

    editor.commands.undo();
    expect(editor.getText()).toBe('Texto original para revisar.');
  });

  it('recusa quando a seleção mudou depois do pedido', async () => {
    const editor = renderEditor(textDoc('Texto original para revisar.'));
    const serialized = serializeSelection(editor.state.doc, 1, 15);
    const outcome = await runClientTool(
      call('propor_texto', { texto: 'Texto novo', onde: 'substituir_selecao' }),
      environment(editor),
      serialized,
    );
    if (outcome.kind !== 'proposal') throw new Error('A proposta não foi criada.');

    editor.chain().insertContentAt(1, 'Mais ').run();
    const applied = applyChatProposal(editor, outcome.proposal, 'cap-1');

    expect(applied.ok).toBe(false);
    if (!applied.ok) expect(applied.reason).toContain('seleção mudou');
    expect(editor.getText()).toBe('Mais Texto original para revisar.');
  });

  it('recusa quando o capítulo aberto é outro', async () => {
    const editor = renderEditor(textDoc('Texto original para revisar.'));
    const serialized = serializeSelection(editor.state.doc, 1, 15);
    const outcome = await runClientTool(
      call('propor_texto', { texto: 'Texto novo', onde: 'substituir_selecao' }),
      environment(editor),
      serialized,
    );
    if (outcome.kind !== 'proposal') throw new Error('A proposta não foi criada.');

    const applied = applyChatProposal(editor, outcome.proposal, 'cap-2');
    expect(applied.ok).toBe(false);
    if (!applied.ok) expect(applied.reason).toContain('capítulo');
    expect(editor.getText()).toBe('Texto original para revisar.');
  });

  it('insere no cursor quando a proposta é para o cursor', async () => {
    const editor = renderEditor(textDoc('Texto existente.'));
    const position = editor.state.doc.content.size - 1;
    editor.commands.setTextSelection(position);
    const serialized = serializeSelection(editor.state.doc, position, position);
    const outcome = await runClientTool(
      call('propor_texto', { texto: ' Continuação.', onde: 'inserir_no_cursor' }),
      environment(editor),
      serialized,
    );
    if (outcome.kind !== 'proposal') throw new Error('A proposta não foi criada.');

    expect(applyChatProposal(editor, outcome.proposal, 'cap-1')).toEqual({ ok: true });
    expect(editor.getText()).toBe('Texto existente. Continuação.');
  });

  it('recusa texto vazio', async () => {
    const editor = renderEditor(textDoc('Texto.'));
    const serialized = serializeSelection(editor.state.doc, 1, 1);
    const outcome = await runClientTool(
      call('propor_texto', { texto: '   ', onde: 'substituir_selecao' }),
      environment(editor),
      serialized,
    );

    expect(outcome.kind).toBe('message');
    if (outcome.kind !== 'message') return;
    expect(outcome.message.ok).toBe(false);
  });
});

describe('aplicação de proposta', () => {
  it('não aplica sem editor', () => {
    const proposal = { chapterId: 'cap-1' } as ChatProposal;
    const outcome = applyChatProposal(null, proposal, 'cap-1');
    expect(outcome.ok).toBe(false);
  });
});
