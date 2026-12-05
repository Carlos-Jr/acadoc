import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Editor } from '@tiptap/core';
import type { JSONContent } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import type { BibEntry } from '@editmytex/shared';
import { AssistantBubbleButton } from '../src/assistant/AssistantBubbleButton';
import { AssistantPopover } from '../src/assistant/AssistantPopover';
import { Citation } from '../src/editor/extensions/citation';
import { CrossRef } from '../src/editor/extensions/crossRef';
import { MathInline } from '../src/editor/extensions/mathInline';
import { Figure } from '../src/editor/extensions/figure';
import { resetAssistantStatus } from '../src/assistant/status';
import { resetProjectRoles } from '../src/assistant/status';
import { mountAssistantEventHost, resetAssistantEventHost } from '../src/assistant/eventHost';
import { serializeSelection } from '../src/assistant/serialize';
import { useProjectData } from '../src/editor/projectStore';

const EXTENSIONS = [StarterKit, Figure, MathInline, Citation, CrossRef];
const editors: Editor[] = [];

const BIB_ENTRY: BibEntry = {
  id: 'b1',
  projectId: 'proj-1',
  attachment: null,
  key: 'silva2024',
  type: 'article',
  fields: { author: 'Silva, João', title: 'Um estudo', year: '2024' },
  createdAt: '2024-01-01T00:00:00.000Z',
};

function makeEditor(content: JSONContent): Editor {
  const editor = new Editor({ extensions: EXTENSIONS, content });
  editors.push(editor);
  return editor;
}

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

function sseResponse(frames: string[]): Response {
  const encoder = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const frame of frames) controller.enqueue(encoder.encode(frame));
      controller.close();
    },
  });
  return new Response(body, { status: 200, headers: { 'content-type': 'text/event-stream' } });
}

function textStream(text: string, explanation: string | null = null): Response {
  return sseResponse([
    `data: ${JSON.stringify({ delta: text })}\n\n`,
    `data: ${JSON.stringify({ done: true, suggestion: { kind: 'text', text, explanation } })}\n\n`,
  ]);
}

function captionStream(caption: string, explanation: string | null = null): Response {
  return sseResponse([
    `data: ${JSON.stringify({ delta: caption })}\n\n`,
    `data: ${JSON.stringify({
      done: true,
      suggestion: { kind: 'caption', caption, explanation },
    })}\n\n`,
  ]);
}

interface Route {
  match: (url: string) => boolean;
  handler: (init?: RequestInit) => Response | Promise<Response>;
}

function mockFetch(routes: Route[]) {
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const route = routes.find((item) => item.match(url));
    if (route) return route.handler(init);
    return new Response(
      JSON.stringify({ error: 'not_found', message: 'Rota não simulada.' }),
      { status: 404, headers: { 'content-type': 'application/json' } },
    );
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

function projectRoute(role = 'owner', language = 'pt-BR'): Route {
  return {
    match: (url) => url.endsWith('/api/projects/proj-1'),
    handler: () =>
      new Response(JSON.stringify({ project: { role, settings: { language } } }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
  };
}

function statusRoute(enabled = true): Route {
  return {
    match: (url) => url.endsWith('/api/assistant/status'),
    handler: () =>
      new Response(JSON.stringify({ enabled }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
  };
}

function assistantRoute(handler: () => Response | Promise<Response>, calls?: { count: number }): Route {
  return {
    match: (url) => url.endsWith('/api/projects/proj-1/assistant'),
    handler: () => {
      if (calls) calls.count += 1;
      return handler();
    },
  };
}

const PARAGRAPH_WITH_CITATION: JSONContent = {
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
};

beforeEach(() => {
  resetAssistantStatus();
  resetProjectRoles();
  resetAssistantEventHost();
  window.localStorage.clear();
  useProjectData.setState({
    projectId: 'proj-1',
    chapterId: 'cap-1',
    bibliography: [BIB_ENTRY],
  });
  mountAssistantEventHost();
});

afterEach(() => {
  resetAssistantEventHost();
  while (editors.length > 0) editors.pop()?.destroy();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('AssistantBubbleButton', () => {
  it('não aparece para revisor do projeto', async () => {
    mockFetch([statusRoute(true), projectRoute('reviewer')]);
    const editor = makeEditor(PARAGRAPH_WITH_CITATION);

    render(<AssistantBubbleButton editor={editor} projectId="proj-1" chapterId="cap-1" />);

    await waitFor(() => {
      expect(vi.mocked(fetch)).toHaveBeenCalled();
    });
    expect(screen.queryByRole('button', { name: 'Assistente' })).not.toBeInTheDocument();
  });

  it('não aparece quando o Assistente está desabilitado', async () => {
    mockFetch([statusRoute(false), projectRoute('owner')]);
    const editor = makeEditor(PARAGRAPH_WITH_CITATION);

    render(<AssistantBubbleButton editor={editor} projectId="proj-1" chapterId="cap-1" />);

    await waitFor(() => {
      expect(fetch).toHaveBeenCalledWith(
        '/api/assistant/status',
        expect.objectContaining({ credentials: 'include' }),
      );
    });
    expect(screen.queryByRole('button', { name: 'Assistente' })).not.toBeInTheDocument();
  });

  it('abre o popover com o campo focado ao clicar no botão', async () => {
    const user = userEvent.setup();
    mockFetch([statusRoute(true), projectRoute('owner')]);
    const editor = makeEditor(PARAGRAPH_WITH_CITATION);
    const { from } = rangeOf(editor, 'Segundo');
    const { to } = rangeOf(editor, 'verdade.');
    editor.commands.setTextSelection({ from, to });

    render(<AssistantBubbleButton editor={editor} projectId="proj-1" chapterId="cap-1" />);

    const button = await screen.findByRole('button', { name: 'Assistente' });
    await user.click(button);

    expect(await screen.findByRole('dialog', { name: 'Assistente de escrita' })).toBeInTheDocument();
    expect(screen.getByLabelText('O que você quer fazer?')).toHaveFocus();
    expect(screen.getByRole('group', { name: 'Ações rápidas' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Melhorar clareza' })).toBeInTheDocument();
  });
});

describe('AssistantPopover', () => {
  function renderEditorPopover(
    editor: Editor,
    routes: Route[],
    options: { text?: string; onClose?: () => void } = {},
  ) {
    mockFetch(routes);
    const from = rangeOf(editor, 'Segundo').from;
    const to = rangeOf(editor, 'verdade.').to;
    const serialized = serializeSelection(editor.state.doc, from, to, {
      describe: () => 'citação (Silva, 2024)',
    });
    const onClose = options.onClose ?? vi.fn();
    render(
      <AssistantPopover
        editor={editor}
        projectId="proj-1"
        chapterId="cap-1"
        mode="edit"
        anchor={null}
        serialized={serialized}
        position={from}
        onClose={onClose}
      />,
    );
    return { serialized, onClose };
  }

  it('envia a instrução com Enter, mostra o streaming e as diferenças por palavra', async () => {
    const user = userEvent.setup();
    const editor = makeEditor(PARAGRAPH_WITH_CITATION);

    let release!: () => void;
    const waiting = new Promise<void>((resolve) => {
      release = resolve;
    });
    let controller!: ReadableStreamDefaultController<Uint8Array>;

    const response = new Response(
      new ReadableStream<Uint8Array>({
        start(streamController) {
          controller = streamController;
        },
      }),
      { status: 200, headers: { 'content-type': 'text/event-stream' } },
    );

    const fetchMock = mockFetch([
      {
        match: (url) => url.endsWith('/api/projects/proj-1/assistant'),
        handler: async () => {
          await waiting;
          return response;
        },
      },
    ]);

    const from = rangeOf(editor, 'Segundo').from;
    const to = rangeOf(editor, 'verdade.').to;
    const serialized = serializeSelection(editor.state.doc, from, to, {
      describe: () => 'citação (Silva, 2024)',
    });

    render(
      <AssistantPopover
        editor={editor}
        projectId="proj-1"
        chapterId="cap-1"
        mode="edit"
        anchor={null}
        serialized={serialized}
        position={from}
        onClose={() => undefined}
      />,
    );

    const textarea = screen.getByLabelText('O que você quer fazer?');
    await user.type(textarea, 'Deixe mais claro{Enter}');

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    expect(screen.getByRole('status')).toHaveTextContent('Gerando sugestão…');

    release();
    await act(async () => {
      controller.enqueue(
        new TextEncoder().encode(
          `data: ${JSON.stringify({ delta: 'Conforme ' })}\n\n`,
        ),
      );
    });
    expect(await screen.findByText('Conforme')).toBeInTheDocument();

    await act(async () => {
      controller.enqueue(
        new TextEncoder().encode(
          `data: ${JSON.stringify({
            delta: '⟦1⟧, isso é incontestável.',
          })}\n\n`,
        ),
      );
      controller.enqueue(
        new TextEncoder().encode(
          `data: ${JSON.stringify({
            done: true,
            suggestion: {
              kind: 'text',
              text: 'Conforme ⟦1⟧, isso é incontestável.',
              explanation: 'Tom mais direto.',
            },
          })}\n\n`,
        ),
      );
      controller.close();
    });

    const diff = await screen.findByLabelText('Diferenças sugeridas');
    expect(diff).toBeInTheDocument();
    expect(diff.querySelector('del')?.textContent).toContain('Segundo');
    expect(diff.querySelector('ins')?.textContent).toContain('Conforme');
    expect(screen.getByText('citação (Silva, 2024)')).toBeInTheDocument();
    expect(screen.getByText('Tom mais direto.')).toBeInTheDocument();
  });

  it('aceita a sugestão preservando a citação e desfazendo em um Ctrl+Z', async () => {
    const user = userEvent.setup();
    const editor = makeEditor(PARAGRAPH_WITH_CITATION);
    const before = editor.getJSON();
    const { onClose } = renderEditorPopover(editor, [
      assistantRoute(() => textStream('Conforme ⟦1⟧, isso é incontestável.')),
    ]);

    await user.click(screen.getByRole('button', { name: 'Melhorar clareza' }));
    await screen.findByLabelText('Diferenças sugeridas');
    await user.click(screen.getByRole('button', { name: 'Aceitar' }));

    expect(onClose).toHaveBeenCalled();
    const content = (editor.getJSON().content?.[0]?.content ?? []) as unknown as Array<{
      type: string;
      attrs?: Record<string, unknown>;
    }>;
    expect(content.map((node) => node.type)).toEqual(['text', 'citation', 'text']);
    expect(content[1]?.attrs?.keys).toEqual(['silva2024']);
    expect(editor.state.doc.firstChild?.textContent).toBe(
      'Conforme , isso é incontestável.',
    );

    editor.commands.undo();
    expect(editor.getJSON()).toEqual(before);
  });

  it('aceita com Ctrl+Enter', async () => {
    const user = userEvent.setup();
    const editor = makeEditor(PARAGRAPH_WITH_CITATION);
    renderEditorPopover(editor, [
      assistantRoute(() => textStream('Conforme ⟦1⟧, isso é incontestável.')),
    ]);

    await user.click(screen.getByRole('button', { name: 'Melhorar clareza' }));
    await screen.findByLabelText('Diferenças sugeridas');
    await user.keyboard('{Control>}{Enter}{/Control}');

    expect(editor.state.doc.firstChild?.textContent).toBe('Conforme , isso é incontestável.');
  });

  it('rejeitar não altera o documento', async () => {
    const user = userEvent.setup();
    const editor = makeEditor(PARAGRAPH_WITH_CITATION);
    const before = editor.getJSON();
    const { onClose } = renderEditorPopover(editor, [
      assistantRoute(() => textStream('Texto totalmente diferente.')),
    ]);

    await user.click(screen.getByRole('button', { name: 'Simplificar' }));
    await screen.findByLabelText('Diferenças sugeridas');
    await user.click(screen.getByRole('button', { name: 'Rejeitar' }));

    expect(onClose).toHaveBeenCalled();
    expect(editor.getJSON()).toEqual(before);
  });

  it('permite tentar novamente depois de um erro do servidor', async () => {
    const user = userEvent.setup();
    const editor = makeEditor(PARAGRAPH_WITH_CITATION);
    const calls = { count: 0 };
    renderEditorPopover(editor, [
      assistantRoute(() => {
        if (calls.count === 1) {
          return sseResponse(['data: {"error":"O Assistente devolveu uma resposta inválida."}\n\n']);
        }
        return textStream('Conforme ⟦1⟧, isso é incontestável.');
      }, calls),
    ]);

    await user.click(screen.getByRole('button', { name: 'Corrigir gramática e ortografia' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('resposta inválida');

    await user.click(screen.getByRole('button', { name: 'Tentar novamente' }));
    expect(await screen.findByLabelText('Diferenças sugeridas')).toBeInTheDocument();
    expect(calls.count).toBe(2);
  });

  it('mostra o texto em streaming e permite parar a geração', async () => {
    const user = userEvent.setup();
    const editor = makeEditor(PARAGRAPH_WITH_CITATION);

    let streamController!: ReadableStreamDefaultController<Uint8Array>;
    const response = new Response(
      new ReadableStream<Uint8Array>({
        start(controller) {
          streamController = controller;
        },
      }),
      { status: 200, headers: { 'content-type': 'text/event-stream' } },
    );

    renderEditorPopover(editor, [assistantRoute(() => response)]);

    await user.click(screen.getByRole('button', { name: 'Expandir' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Gerando sugestão…');

    await act(async () => {
      streamController.enqueue(
        new TextEncoder().encode('data: {"delta":"Um texto maior"}\n\n'),
      );
    });
    expect(await screen.findByText('Um texto maior')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Parar' }));
    expect(await screen.findByText('Geração interrompida.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Tentar novamente' })).toBeInTheDocument();
  });

  it('usa o idioma do documento nos chips de tradução', () => {
    const editor = makeEditor(PARAGRAPH_WITH_CITATION);
    render(
      <AssistantPopover
        editor={editor}
        projectId="proj-1"
        chapterId="cap-1"
        mode="edit"
        anchor={null}
        serialized={serializeSelection(editor.state.doc, 1, 5)}
        position={1}
        language="en"
        onClose={() => undefined}
      />,
    );

    expect(screen.getByRole('button', { name: 'Traduzir para português' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Traduzir para inglês' })).not.toBeInTheDocument();
  });

  it('fecha com Esc e quebra a linha com Shift+Enter sem enviar', async () => {
    const user = userEvent.setup();
    const editor = makeEditor(PARAGRAPH_WITH_CITATION);
    const fetchMock = mockFetch([]);
    const onClose = vi.fn();
    const from = rangeOf(editor, 'Segundo').from;
    const to = rangeOf(editor, 'verdade.').to;
    const serialized = serializeSelection(editor.state.doc, from, to);

    render(
      <AssistantPopover
        editor={editor}
        projectId="proj-1"
        chapterId="cap-1"
        mode="edit"
        anchor={null}
        serialized={serialized}
        position={from}
        onClose={onClose}
      />,
    );

    const textarea = screen.getByLabelText('O que você quer fazer?');
    await user.type(textarea, 'linha um{Shift>}{Enter}{/Shift}linha dois');
    expect(textarea).toHaveValue('linha um\nlinha dois');
    expect(fetchMock).not.toHaveBeenCalled();

    await user.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalled();
  });

  it('refina a sugestão mantendo a conversa', async () => {
    const user = userEvent.setup();
    const editor = makeEditor(PARAGRAPH_WITH_CITATION);
    const bodies: string[] = [];
    mockFetch([
      {
        match: (url) => url.endsWith('/api/projects/proj-1/assistant'),
        handler: (init) => {
          bodies.push(String(init?.body ?? ''));
          return textStream('Sugestão curta.');
        },
      },
    ]);
    const from = rangeOf(editor, 'Segundo').from;
    const to = rangeOf(editor, 'verdade.').to;
    const serialized = serializeSelection(editor.state.doc, from, to);

    render(
      <AssistantPopover
        editor={editor}
        projectId="proj-1"
        chapterId="cap-1"
        mode="edit"
        anchor={null}
        serialized={serialized}
        position={from}
        onClose={() => undefined}
      />,
    );

    await user.click(screen.getByRole('button', { name: 'Resumir' }));
    await screen.findByLabelText('Diferenças sugeridas');
    await user.click(screen.getByRole('button', { name: 'Mais curto' }));
    await waitFor(() => expect(bodies).toHaveLength(2));

    const second = JSON.parse(bodies[1] ?? '{}') as { instruction: string; text: string };
    expect(second.instruction).toContain('Refine a sugestão anterior');
    expect(second.text).toBe('Sugestão curta.');
    expect(to).toBeGreaterThan(from);
  });
});

describe('modos disparados por evento', () => {
  it('abre a sugestão de legenda mesmo sem o menu de seleção montado', async () => {
    mockFetch([
      statusRoute(true),
      projectRoute('owner'),
      assistantRoute(() => captionStream('Legenda sugerida pela imagem.')),
    ]);
    const editor = makeEditor({
      type: 'doc',
      content: [
        {
          type: 'figure',
          attrs: { imageId: 'img-1', caption: 'Legenda atual', label: 'fig-um', width: 80 },
        },
        { type: 'paragraph' },
      ],
    });

    act(() => {
      window.dispatchEvent(
        new CustomEvent('editmytex:assistant', {
          detail: {
            mode: 'caption',
            editor,
            pos: 0,
            figure: { imageId: 'img-1', filename: 'arq.png', label: 'fig-um' },
            caption: 'Legenda atual',
          },
        }),
      );
    });

    expect(await screen.findByRole('dialog', { name: 'Assistente de escrita' })).toBeInTheDocument();
    expect(await screen.findByRole('img', { name: 'Miniatura de arq.png' })).toBeInTheDocument();
  });

  it('sugere legenda com a miniatura e atualiza a figura ao aceitar', async () => {
    const user = userEvent.setup();
    const fetchMock = mockFetch([
      statusRoute(true),
      projectRoute('owner'),
      assistantRoute(() => captionStream('Arquitetura proposta para o sistema.', 'Baseada só no texto.')),
    ]);
    const editor = makeEditor({
      type: 'doc',
      content: [
        {
          type: 'figure',
          attrs: { imageId: 'img-1', caption: 'Legenda atual', label: 'fig-um', width: 80 },
        },
        { type: 'paragraph' },
      ],
    });

    render(<AssistantBubbleButton editor={editor} projectId="proj-1" chapterId="cap-1" />);
    await screen.findByRole('button', { name: 'Assistente' });

    act(() => {
      window.dispatchEvent(
        new CustomEvent('editmytex:assistant', {
          detail: {
            mode: 'caption',
            editor,
            pos: 0,
            figure: { imageId: 'img-1', filename: 'arq.png', label: 'fig-um' },
            caption: 'Legenda atual',
          },
        }),
      );
    });

    expect(await screen.findByRole('dialog', { name: 'Assistente de escrita' })).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Miniatura de arq.png' })).toBeInTheDocument();

    // A legenda é sugerida assim que o popover abre, sem exigir instrução.
    expect(await screen.findByText('Arquitetura proposta para o sistema.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Mais curta' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Mais descritiva' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Em inglês' })).toBeInTheDocument();
    const assistantCall = fetchMock.mock.calls.find(([url]) =>
      String(url).endsWith('/api/projects/proj-1/assistant'),
    );
    const captionBody = JSON.parse(String((assistantCall?.[1] as RequestInit | undefined)?.body ?? '{}')) as {
      mode: string;
      text: string;
      figure?: { imageId: string; label: string };
    };
    expect(captionBody.mode).toBe('caption');
    expect(captionBody.text).toBe('Legenda atual');
    expect(captionBody.figure?.imageId).toBe('img-1');
    expect(screen.getByText('Baseada só no texto.')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Aceitar' }));

    expect(editor.getJSON().content?.[0]?.attrs?.caption).toBe(
      'Arquitetura proposta para o sistema.',
    );
  });

  it('continua o texto no cursor ao aceitar', async () => {
    const user = userEvent.setup();
    mockFetch([
      statusRoute(true),
      projectRoute('owner'),
      assistantRoute(() => textStream('positivo em todos os casos.')),
    ]);
    const editor = makeEditor({
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [{ type: 'text', text: 'O resultado foi ' }],
        },
      ],
    });

    render(<AssistantBubbleButton editor={editor} projectId="proj-1" chapterId="cap-1" />);
    await screen.findByRole('button', { name: 'Assistente' });
    const pos = rangeOf(editor, 'O resultado foi ').to;

    act(() => {
      window.dispatchEvent(
        new CustomEvent('editmytex:assistant', {
          detail: { mode: 'continue', editor, pos },
        }),
      );
    });

    expect(await screen.findByRole('dialog', { name: 'Assistente de escrita' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Continuar' }));

    expect(
      await screen.findByText('positivo em todos os casos.'),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Aceitar' }));

    expect(editor.state.doc.textContent).toBe('O resultado foi positivo em todos os casos.');
  });
});
