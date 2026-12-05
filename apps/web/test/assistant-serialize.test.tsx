import { describe, expect, it, afterEach } from 'vitest';
import { Editor, Node } from '@tiptap/core';
import type { JSONContent } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import { Citation } from '../src/editor/extensions/citation';
import { CrossRef } from '../src/editor/extensions/crossRef';
import { Figure } from '../src/editor/extensions/figure';
import { MathInline } from '../src/editor/extensions/mathInline';
import {
  applyAssistantText,
  applyCaptionSuggestion,
  applyContinuationSuggestion,
} from '../src/assistant/apply';
import { diffAssistantText } from '../src/assistant/diff';
import { serializeSelection } from '../src/assistant/serialize';
import { extractInlineMath, NEW_MATH_MARKER_BASE } from '../src/assistant/tokens';

/** Nós de sigla e nota usados pelo contrato, registrados só neste teste. */
const Acronym = Node.create({
  name: 'acronym',
  group: 'inline',
  inline: true,
  atom: true,
  addAttributes() {
    return { key: { default: '' } };
  },
  parseHTML() {
    return [{ tag: 'span[data-acronym]' }];
  },
  renderHTML({ HTMLAttributes }) {
    return ['span', HTMLAttributes];
  },
});

const Footnote = Node.create({
  name: 'footnote',
  group: 'inline',
  inline: true,
  atom: true,
  addAttributes() {
    return { text: { default: '' } };
  },
  parseHTML() {
    return [{ tag: 'span[data-footnote]' }];
  },
  renderHTML({ HTMLAttributes }) {
    return ['span', HTMLAttributes];
  },
});

const EXTENSIONS = [StarterKit, Figure, MathInline, Citation, CrossRef, Acronym, Footnote];

const editors: Editor[] = [];

function makeEditor(content: JSONContent): Editor {
  const editor = new Editor({ extensions: EXTENSIONS, content });
  editors.push(editor);
  return editor;
}

afterEach(() => {
  while (editors.length > 0) editors.pop()?.destroy();
});

function rangeOf(editor: Editor, needle: string): { from: number; to: number } {
  let found: { from: number; to: number } | null = null;
  editor.state.doc.descendants((node, pos) => {
    if (found) return false;
    if (node.isText && node.text) {
      const index = node.text.indexOf(needle);
      if (index >= 0) {
        found = { from: pos + index, to: pos + index + needle.length };
        return false;
      }
    }
    return true;
  });
  if (!found) throw new Error(`Trecho não encontrado: ${needle}`);
  return found;
}

function paragraph(text: string, marks?: string[]): JSONContent {
  return {
    type: 'paragraph',
    content: [{ type: 'text', text, ...(marks ? { marks: marks.map((type) => ({ type })) } : {}) }],
  };
}

interface SimpleJsonNode {
  type: string;
  text?: string;
  attrs?: Record<string, unknown>;
  marks?: Array<{ type: string }>;
}

/** Filhos do primeiro parágrafo, já tipados para as asserções. */
function firstParagraphNodes(editor: Editor): SimpleJsonNode[] {
  const json = editor.getJSON() as JSONContent;
  return (json.content?.[0]?.content ?? []) as unknown as SimpleJsonNode[];
}

describe('serializeSelection', () => {
  it('descreve siglas e notas de rodapé', () => {
    const editor = makeEditor({
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [
            { type: 'text', text: 'O modelo ' },
            { type: 'acronym', attrs: { key: 'LLM' } },
            { type: 'text', text: ' foi avaliado ' },
            { type: 'footnote', attrs: { text: 'Detalhes do protocolo experimental' } },
            { type: 'text', text: '.' },
          ],
        },
      ],
    });
    const { from } = rangeOf(editor, 'O modelo');
    const to = rangeOf(editor, '.').to;

    const serialized = serializeSelection(editor.state.doc, from, to);

    expect(serialized.text).toBe('O modelo ⟦1⟧ foi avaliado ⟦2⟧.');
    expect(serialized.placeholders['1']).toBe('sigla LLM');
    expect(serialized.placeholders['2']).toBe('nota de rodapé (Detalhes do protocolo experimental)');

    applyAssistantText(editor, serialized, 'O modelo ⟦1⟧ foi analisado ⟦2⟧.');
    const types = (editor.getJSON().content?.[0]?.content ?? []).map((node) => node.type);
    expect(types).toEqual(['text', 'acronym', 'text', 'footnote', 'text']);
  });

  it('troca nós atômicos por marcadores e descreve cada um', () => {
    const editor = makeEditor({
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [
            { type: 'text', text: 'Como mostra ' },
            {
              type: 'citation',
              attrs: { keys: ['silva2024'], mode: 'parenthetical', locator: null },
            },
            { type: 'text', text: ' e ' },
            { type: 'crossRef', attrs: { target: 'fig-arquitetura' } },
            { type: 'text', text: ', a fórmula ' },
            { type: 'mathInline', attrs: { latex: 'E = mc^2' } },
            { type: 'text', text: ' explica.' },
          ],
        },
      ],
    });
    const { from, to } = rangeOf(editor, 'Como mostra');
    const end = rangeOf(editor, 'explica.').to;

    const serialized = serializeSelection(editor.state.doc, from, end);

    expect(serialized.text).toBe(
      'Como mostra ⟦1⟧ e ⟦2⟧, a fórmula ⟦3⟧ explica.',
    );
    expect(serialized.placeholders).toEqual({
      '1': 'citação (silva2024)',
      '2': 'referência à Figura fig-arquitetura',
      '3': 'fórmula (E = mc^2)',
    });
    expect(serialized.markerNodes.size).toBe(3);
    expect(to).toBeGreaterThan(0);
    expect(serialized.plainText).toBe('Como mostra  e , a fórmula  explica.');
  });

  it('permite descrições específicas do projeto', () => {
    const editor = makeEditor({
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [
            { type: 'text', text: 'Ver ' },
            { type: 'citation', attrs: { keys: ['silva2024'], mode: 'parenthetical', locator: null } },
          ],
        },
      ],
    });
    const { from } = rangeOf(editor, 'Ver ');
    const to = editor.state.doc.content.size - 1;

    const serialized = serializeSelection(editor.state.doc, from, to, {
      describe: (node) => (node.type.name === 'citation' ? 'citação (Silva, 2024)' : null),
    });

    expect(serialized.placeholders['1']).toBe('citação (Silva, 2024)');
  });

  it('separa parágrafos com uma linha em branco e mantém as posições', () => {
    const editor = makeEditor({
      type: 'doc',
      content: [paragraph('Primeiro parágrafo.'), paragraph('Segundo parágrafo.')],
    });
    const first = rangeOf(editor, 'Primeiro parágrafo.');
    const second = rangeOf(editor, 'Segundo parágrafo.');

    const serialized = serializeSelection(editor.state.doc, first.from, second.to);

    expect(serialized.text).toBe('Primeiro parágrafo.\n\nSegundo parágrafo.');
    expect(serialized.blocks).toHaveLength(2);
    expect(serialized.blocks[0]?.fullySelected).toBe(true);
    expect(serialized.blocks[1]?.fullySelected).toBe(true);
  });

  it('registra o trecho parcial quando a seleção começa no meio do parágrafo', () => {
    const editor = makeEditor({
      type: 'doc',
      content: [paragraph('Antes do trecho selecionado e depois.')],
    });
    const { from, to } = rangeOf(editor, 'trecho selecionado');

    const serialized = serializeSelection(editor.state.doc, from, to);

    expect(serialized.text).toBe('trecho selecionado');
    expect(serialized.blocks[0]?.fullySelected).toBe(false);
    expect(serialized.blocks[0]?.from).toBe(from);
    expect(serialized.blocks[0]?.to).toBe(to);
  });
});

describe('applyAssistantText', () => {
  it('devolve os nós originais ao aplicar a mesma sugestão', () => {
    const editor = makeEditor({
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [
            { type: 'text', text: 'Conforme ' },
            {
              type: 'citation',
              attrs: { keys: ['silva2024'], mode: 'parenthetical', locator: null },
            },
            { type: 'text', text: ' mostra, o resultado é claro.' },
          ],
        },
      ],
    });
    const before = editor.getJSON();
    const { from } = rangeOf(editor, 'Conforme');
    const to = rangeOf(editor, 'claro.').to;
    const serialized = serializeSelection(editor.state.doc, from, to);

    const outcome = applyAssistantText(editor, serialized, serialized.text);

    expect(outcome).toEqual({ ok: true });
    expect(editor.getJSON()).toEqual(before);
  });

  it('aplica o texto novo preservando a citação no lugar do marcador', () => {
    const editor = makeEditor({
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [
            { type: 'text', text: 'Segundo ' },
            {
              type: 'citation',
              attrs: { keys: ['silva2024'], mode: 'parenthetical', locator: null },
            },
            { type: 'text', text: ', isso é verdade.' },
          ],
        },
      ],
    });
    const { from } = rangeOf(editor, 'Segundo');
    const to = rangeOf(editor, 'verdade.').to;
    const serialized = serializeSelection(editor.state.doc, from, to);

    applyAssistantText(editor, serialized, 'Conforme ⟦1⟧, isso é incontestável.');

    const paragraphNode = editor.state.doc.firstChild;
    expect(paragraphNode?.textContent).toBe('Conforme , isso é incontestável.');
    const nodes = firstParagraphNodes(editor);
    expect(nodes.map((node) => node.type)).toEqual(['text', 'citation', 'text']);
    expect(nodes[1]?.attrs).toMatchObject({ keys: ['silva2024'] });
  });

  it('reordena os marcadores conforme a sugestão', () => {
    const editor = makeEditor({
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [
            { type: 'text', text: 'Veja ' },
            { type: 'citation', attrs: { keys: ['a2020'], mode: 'parenthetical', locator: null } },
            { type: 'text', text: ' e ' },
            { type: 'crossRef', attrs: { target: 'fig-um' } },
            { type: 'text', text: '.' },
          ],
        },
      ],
    });
    const { from } = rangeOf(editor, 'Veja');
    const to = rangeOf(editor, '.').to;
    const serialized = serializeSelection(editor.state.doc, from, to);

    applyAssistantText(editor, serialized, 'Consulte ⟦2⟧ e também ⟦1⟧.');

    const nodes = firstParagraphNodes(editor);
    expect(nodes.map((node) => node.type)).toEqual(['text', 'crossRef', 'text', 'citation', 'text']);
    expect(nodes[1]?.attrs?.target).toBe('fig-um');
  });

  it('mantém negrito e itálico nos trechos não reescritos', () => {
    const editor = makeEditor({
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [
            { type: 'text', text: 'Este é um ' },
            { type: 'text', text: 'trecho muito', marks: [{ type: 'bold' }] },
            { type: 'text', text: ' importante e ' },
            { type: 'text', text: 'antigo', marks: [{ type: 'italic' }] },
            { type: 'text', text: ' no texto.' },
          ],
        },
      ],
    });
    const { from } = rangeOf(editor, 'Este');
    const to = rangeOf(editor, 'texto.').to;
    const serialized = serializeSelection(editor.state.doc, from, to);

    applyAssistantText(editor, serialized, 'Este é um trecho muito relevante e antigo no texto.');

    const content = firstParagraphNodes(editor);
    const bold = content.find((node) => node.text === 'trecho muito');
    expect(bold?.marks?.map((mark) => mark.type)).toEqual(['bold']);
    const italic = content.find((node) => node.text === 'antigo');
    expect(italic?.marks?.map((mark) => mark.type)).toEqual(['italic']);
  });

  it('reduz três parágrafos para dois mantendo o texto fora da seleção', () => {
    const editor = makeEditor({
      type: 'doc',
      content: [
        paragraph('Início antes.'),
        paragraph('Primeiro selecionado.'),
        paragraph('Segundo selecionado.'),
        paragraph('Terceiro selecionado.'),
        paragraph('Fim depois.'),
      ],
    });
    const first = rangeOf(editor, 'Primeiro selecionado.');
    const last = rangeOf(editor, 'Terceiro selecionado.');
    const serialized = serializeSelection(editor.state.doc, first.from, last.to);

    applyAssistantText(editor, serialized, 'Primeiro reescrito.\n\nTerceiro reescrito.');

    const paragraphs = editor.state.doc.content.content.map((node) => node.textContent);
    expect(paragraphs).toEqual([
      'Início antes.',
      'Primeiro reescrito.',
      'Terceiro reescrito.',
      'Fim depois.',
    ]);
  });

  it('acrescenta parágrafos extras quando a sugestão cresce', () => {
    const editor = makeEditor({
      type: 'doc',
      content: [paragraph('Antes.'), paragraph('Trecho curto.'), paragraph('Depois.')],
    });
    const { from, to } = rangeOf(editor, 'Trecho curto.');
    const serialized = serializeSelection(editor.state.doc, from, to);

    applyAssistantText(editor, serialized, 'Trecho maior.\n\nCom um detalhe a mais.');

    const paragraphs = editor.state.doc.content.content.map((node) => node.textContent);
    expect(paragraphs).toEqual([
      'Antes.',
      'Trecho maior.',
      'Com um detalhe a mais.',
      'Depois.',
    ]);
  });

  it('preserva o prefixo e o sufixo de uma seleção parcial em vários parágrafos', () => {
    const editor = makeEditor({
      type: 'doc',
      content: [
        paragraph('Prefixo mantido. Trecho inicial.'),
        paragraph('Parágrafo do meio.'),
        paragraph('Trecho final. Sufixo mantido.'),
      ],
    });
    const from = rangeOf(editor, 'Trecho inicial.').from;
    const to = rangeOf(editor, 'Trecho final.').to;
    const serialized = serializeSelection(editor.state.doc, from, to);

    applyAssistantText(editor, serialized, 'Trecho novo.');

    const first = editor.state.doc.firstChild?.textContent ?? '';
    const last = editor.state.doc.lastChild?.textContent ?? '';
    expect(first.startsWith('Prefixo mantido.')).toBe(true);
    expect(last.endsWith('Sufixo mantido.')).toBe(true);
    expect(editor.state.doc.textContent).toContain('Trecho novo.');
    expect(editor.state.doc.textContent).not.toContain('Parágrafo do meio.');
  });

  it('recusa aplicar quando o documento mudou no trecho', () => {
    const editor = makeEditor({
      type: 'doc',
      content: [paragraph('Texto original do trecho.')],
    });
    const { from, to } = rangeOf(editor, 'Texto original');
    const serialized = serializeSelection(editor.state.doc, from, to);

    editor.commands.insertContentAt(from, 'Novo ');

    const outcome = applyAssistantText(editor, serialized, 'Texto alterado');

    expect(outcome).toEqual({ ok: false, reason: 'changed' });
    expect(editor.state.doc.textContent).toContain('Novo Texto original do trecho.');
  });

  it('faz a alteração em uma única transação (um desfazer restaura tudo)', () => {
    const editor = makeEditor({
      type: 'doc',
      content: [
        paragraph('Primeiro trecho selecionado.'),
        paragraph('Segundo trecho selecionado.'),
      ],
    });
    const before = editor.getJSON();
    const from = rangeOf(editor, 'Primeiro').from;
    const to = rangeOf(editor, 'selecionado.').to;
    const serialized = serializeSelection(editor.state.doc, from, to);

    applyAssistantText(editor, serialized, 'Tudo novo aqui.');
    expect(editor.getHTML()).not.toBe('');
    expect(editor.state.doc.textContent).toContain('Tudo novo aqui.');

    editor.commands.undo();

    expect(editor.getJSON()).toEqual(before);
  });
});

describe('diffAssistantText', () => {
  it('marca palavras removidas, adicionadas e preserva os nós protegidos como chips', () => {
    const editor = makeEditor({
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [
            { type: 'text', text: 'O estudo ' },
            { type: 'citation', attrs: { keys: ['silva2024'], mode: 'parenthetical', locator: null } },
            { type: 'text', text: ' mostra algo importante.' },
          ],
        },
      ],
    });
    const { from } = rangeOf(editor, 'O estudo');
    const to = rangeOf(editor, 'importante.').to;
    const serialized = serializeSelection(editor.state.doc, from, to);

    const parts = diffAssistantText(
      serialized,
      'O estudo ⟦1⟧ demonstra algo relevante.',
    );

    expect(parts.some((part) => part.kind === 'marker' && part.change === 'equal')).toBe(true);
    expect(
      parts.some((part) => part.kind === 'text' && part.change === 'removed' && part.text.includes('mostra')),
    ).toBe(true);
    expect(
      parts.some((part) => part.kind === 'text' && part.change === 'added' && part.text.includes('demonstra')),
    ).toBe(true);
    expect(
      parts.some((part) => part.kind === 'text' && part.change === 'added' && part.text.includes('relevante')),
    ).toBe(true);
  });
});

describe('aplicação em figuras e continuações', () => {
  it('atualiza a legenda da figura na posição informada', () => {
    const editor = makeEditor({
      type: 'doc',
      content: [
        { type: 'figure', attrs: { imageId: 'img-1', caption: 'Legenda atual', label: 'fig-um', width: 80 } },
        paragraph('Texto.'),
      ],
    });
    const figurePosition = 0;

    const applied = applyCaptionSuggestion(editor, {
      pos: figurePosition,
      imageId: 'img-1',
      caption: 'Nova legenda sugerida',
    });

    expect(applied).toBe(true);
    expect(editor.getJSON().content?.[0]?.attrs?.caption).toBe('Nova legenda sugerida');
  });

  it('recusa atualizar a legenda de outra figura', () => {
    const editor = makeEditor({
      type: 'doc',
      content: [
        { type: 'figure', attrs: { imageId: 'img-1', caption: 'Legenda', label: 'fig-um', width: 80 } },
        paragraph('Texto.'),
      ],
    });

    const applied = applyCaptionSuggestion(editor, {
      pos: 0,
      imageId: 'img-outra',
      caption: 'Nova',
    });

    expect(applied).toBe(false);
    expect(editor.getJSON().content?.[0]?.attrs?.caption).toBe('Legenda');
  });

  it('insere a continuação no cursor', () => {
    const editor = makeEditor({
      type: 'doc',
      content: [paragraph('O resultado foi ')],
    });
    const pos = rangeOf(editor, 'O resultado foi ').to;

    const applied = applyContinuationSuggestion(
      editor,
      pos,
      'positivo em todos os casos analisados.',
    );

    expect(applied).toBe(true);
    expect(editor.state.doc.textContent).toBe('O resultado foi positivo em todos os casos analisados.');
  });
});

describe('fórmulas novas na proposta do Assistente', () => {
  it('troca $…$ por marcadores e deixa valores em reais como texto', () => {
    const extracted = extractInlineMath(
      'Taxa de 1,0 $\\mathrm{min}^{-1}$ e $x^2$, custo de R$ 10,00 e R$ 20,00, sem \\$ escapado e $$bloco$$.',
    );
    expect(extracted.text).toBe(
      `Taxa de 1,0 ⟦${NEW_MATH_MARKER_BASE}⟧ e ⟦${NEW_MATH_MARKER_BASE + 1}⟧, custo de R$ 10,00 e R$ 20,00, sem \\$ escapado e $$bloco$$.`,
    );
    expect([...extracted.math.values()]).toEqual(['\\mathrm{min}^{-1}', 'x^2']);
  });

  it('aplica a fórmula como nó de fórmula, mantendo as fórmulas originais', () => {
    const editor = makeEditor({
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [
            { type: 'text', text: 'Constante de 1,0 min^-1 com ' },
            { type: 'mathInline', attrs: { latex: 'k' } },
            { type: 'text', text: ' fixo.' },
          ],
        },
      ],
    });
    const { from } = rangeOf(editor, 'Constante');
    const to = rangeOf(editor, 'fixo.').to;
    const serialized = serializeSelection(editor.state.doc, from, to);
    expect(serialized.text).toBe('Constante de 1,0 min^-1 com ⟦1⟧ fixo.');

    const outcome = applyAssistantText(
      editor,
      serialized,
      'Constante de 1,0 $\\mathrm{min}^{-1}$ com ⟦1⟧ fixo.',
    );
    expect(outcome).toEqual({ ok: true });

    const nodes: JSONContent[] = editor.getJSON().content?.[0]?.content ?? [];
    expect(nodes.map((node) => node.type)).toEqual(['text', 'mathInline', 'text', 'mathInline', 'text']);
    expect(nodes[1]?.attrs?.latex).toBe('\\mathrm{min}^{-1}');
    expect(nodes[3]?.attrs?.latex).toBe('k');
    expect(editor.state.doc.textContent).not.toContain('$');
  });
});
