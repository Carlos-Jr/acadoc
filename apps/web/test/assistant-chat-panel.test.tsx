import { useCallback, useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { Editor } from '@tiptap/core';
import type {
  Acronym,
  AssistantChatRequest,
  AssistantChatMessage,
  BibEntry,
  DocNode,
} from '@editmytex/shared';
import { EditorHarness } from './editorHarness';
import { AssistantChatPanel } from '../src/assistant/chat/AssistantChatPanel';
import { prepareChatDraft, useAssistantChatStore } from '../src/assistant/chat/store';
import type { streamAssistantChat } from '../src/assistant/chat/stream';

const BIB: BibEntry[] = [
  {
    id: 'b1',
    projectId: 'projeto-1',
    attachment: null,
    key: 'silva2024',
    type: 'article',
    fields: { author: 'Silva, João', title: 'Redes neurais', year: '2024' },
    createdAt: '2024-01-01T00:00:00.000Z',
  },
];

const LLM: Acronym = {
  id: 'a1',
  projectId: 'projeto-1',
  key: 'LLM',
  long: 'Large Language Model',
  createdAt: '2024-01-01T00:00:00.000Z',
};

const CONTENT = {
  type: 'doc',
  content: [
    {
      type: 'paragraph',
      content: [{ type: 'text', text: 'Texto original para revisar.' }],
    },
  ],
} as DocNode;

interface HarnessProps {
  projectId: string;
  streamImpl: typeof streamAssistantChat;
  onReady?: (editor: Editor) => void;
}

function Harness({ projectId, streamImpl, onReady }: HarnessProps) {
  const [editor, setEditor] = useState<Editor | null>(null);
  const [client] = useState(
    () => new QueryClient({ defaultOptions: { queries: { retry: false } } }),
  );

  const ready = useCallback(
    (instance: Editor) => {
      instance.commands.setTextSelection({ from: 1, to: 15 });
      setEditor(instance);
      onReady?.(instance);
    },
    [onReady],
  );

  return (
    <QueryClientProvider client={client}>
      <EditorHarness content={CONTENT} onReady={ready} />
      {editor ? (
        <AssistantChatPanel
          projectId={projectId}
          bibliography={BIB}
          acronyms={[LLM]}
          editor={editor}
          chapterId="cap-1"
          streamImpl={streamImpl}
        />
      ) : null}
    </QueryClientProvider>
  );
}

function renderPanel(projectId: string, streamImpl: typeof streamAssistantChat) {
  const holder: { current: Editor | null } = { current: null };
  render(
    <Harness
      projectId={projectId}
      streamImpl={streamImpl}
      onReady={(editor) => {
        holder.current = editor;
      }}
    />,
  );
  return holder;
}

async function ask(message: string): Promise<void> {
  const user = userEvent.setup();
  const input = await screen.findByLabelText('Mensagem para o Assistente');
  await user.type(input, `${message}{Enter}`);
}

describe('painel de chat do Assistente', () => {
  beforeEach(() => {
    useAssistantChatStore.setState({ sessions: {} });
  });

  it('mostra as sugestões iniciais e envia a escolhida', async () => {
    const streamImpl = vi.fn(
      async (_projectId: string, _request: AssistantChatRequest) => ({
        status: 'done' as const,
        messages: [{ role: 'user', content: 'Verificar o documento' } as AssistantChatMessage],
      }),
    );
    renderPanel('proj-sugestoes', streamImpl as unknown as typeof streamAssistantChat);

    const user = userEvent.setup();
    const suggestions = await screen.findByRole('group', { name: 'Sugestões' });
    expect(screen.queryByText('Como posso ajudar?')).not.toBeInTheDocument();
    expect(
      within(suggestions)
        .getAllByRole('button')
        .map((button) => button.textContent),
    ).toEqual([
      'Encontrar uma referência para o trecho selecionado',
      'Adicionar referência pelo DOI…',
      'Cadastrar as siglas deste capítulo',
      'Verificar o documento',
    ]);

    await user.click(within(suggestions).getByRole('button', { name: 'Verificar o documento' }));
    await waitFor(() => expect(streamImpl).toHaveBeenCalledTimes(1));

    const request = streamImpl.mock.calls[0]![1] as AssistantChatRequest;
    expect(request.messages.at(-1)).toEqual({
      role: 'user',
      content: 'Verificar o documento',
    });
  });

  it('aplica a proposta de texto depois do aceite e reenvia a conversa', async () => {
    const requests: AssistantChatRequest[] = [];
    const streamImpl = vi.fn(async (_projectId: string, request: AssistantChatRequest) => {
      requests.push(request);
      if (requests.length === 1) {
        return {
          status: 'clientTools' as const,
          calls: [
            {
              id: 'call-1',
              name: 'propor_texto' as const,
              args: { texto: 'Texto novo', onde: 'substituir_selecao', explicacao: 'Mais direto.' },
            },
          ],
          messages: [
            ...request.messages,
            {
              role: 'assistant' as const,
              content: '',
              toolCalls: [
                { id: 'call-1', name: 'propor_texto' as const, args: { texto: 'Texto novo' } },
              ],
            },
          ],
        };
      }
      return {
        status: 'done' as const,
        messages: [
          ...request.messages,
          { role: 'assistant' as const, content: 'Proposta aplicada.' },
        ],
      };
    });

    const editor = renderPanel(
      'proj-aplicar',
      streamImpl as unknown as typeof streamAssistantChat,
    );

    await ask('Deixe mais direto');
    const applyButton = await screen.findByRole('button', { name: 'Aplicar' });

    expect(screen.getByText('Mais direto.')).toBeInTheDocument();
    expect(document.querySelector('.assistant-chat__diff del')).toHaveTextContent('original');
    expect(document.querySelector('.assistant-chat__diff ins')).toHaveTextContent('novo');
    expect(editor.current?.getText()).toBe('Texto original para revisar.');

    await userEvent.setup().click(applyButton);

    await waitFor(() => expect(editor.current?.getText()).toBe('Texto novo para revisar.'));
    expect(await screen.findByText('Proposta aplicada.')).toBeInTheDocument();
    expect(screen.getByText('Texto aplicado no capítulo.')).toBeInTheDocument();
    expect(streamImpl).toHaveBeenCalledTimes(2);

    const toolMessage = requests[1]!.messages.at(-1)!;
    expect(toolMessage).toMatchObject({
      role: 'tool',
      name: 'propor_texto',
      ok: true,
    });
    if (toolMessage.role === 'tool') {
      expect(JSON.parse(toolMessage.content)).toMatchObject({ ok: true, aplicado: true });
    }
  });

  it('descarta a proposta sem tocar no texto', async () => {
    const requests: AssistantChatRequest[] = [];
    const streamImpl = vi.fn(async (_projectId: string, request: AssistantChatRequest) => {
      requests.push(request);
      if (requests.length === 1) {
        return {
          status: 'clientTools' as const,
          calls: [
            {
              id: 'call-2',
              name: 'propor_texto' as const,
              args: { texto: 'Texto novo', onde: 'substituir_selecao' },
            },
          ],
          messages: [
            ...request.messages,
            {
              role: 'assistant' as const,
              content: '',
              toolCalls: [{ id: 'call-2', name: 'propor_texto' as const, args: {} }],
            },
          ],
        };
      }
      return {
        status: 'done' as const,
        messages: [...request.messages, { role: 'assistant' as const, content: 'Tudo bem.' }],
      };
    });

    const editor = renderPanel(
      'proj-descartar',
      streamImpl as unknown as typeof streamAssistantChat,
    );

    await ask('Reescreva o trecho');
    await userEvent.setup().click(await screen.findByRole('button', { name: 'Descartar' }));

    expect(await screen.findByText('Proposta descartada.')).toBeInTheDocument();
    expect(editor.current?.getText()).toBe('Texto original para revisar.');
    await waitFor(() => expect(streamImpl).toHaveBeenCalledTimes(2));

    const toolMessage = requests[1]!.messages.at(-1)!;
    expect(toolMessage).toMatchObject({ role: 'tool', name: 'propor_texto', ok: false });
    if (toolMessage.role === 'tool') {
      expect(JSON.parse(toolMessage.content)).toMatchObject({
        ok: false,
        aplicado: false,
        motivo: 'proposta descartada pelo usuário',
      });
    }
  });

  it('acompanha o streaming e mostra o cartão de ferramenta', async () => {
    const streamImpl = vi.fn(async (_projectId: string, request: AssistantChatRequest, options) => {
      options?.onEvent?.({
        toolStart: { id: 't1', name: 'buscar_referencias', args: { consulta: 'redes' } },
      });
      options?.onEvent?.({
        toolResult: {
          id: 't1',
          name: 'buscar_referencias',
          ok: true,
          summary: '2 referências encontradas.',
        },
      });
      options?.onEvent?.({ delta: 'Encontrei ' });
      options?.onEvent?.({ delta: 'duas referências.' });
      return {
        status: 'done' as const,
        messages: [
          ...request.messages,
          { role: 'assistant' as const, content: 'Encontrei duas referências.' },
        ],
      };
    });

    renderPanel(
      'proj-streaming',
      streamImpl as unknown as typeof streamAssistantChat,
    );

    await ask('Busque referências');
    expect(
      await screen.findByText('Encontrei duas referências.'),
    ).toBeInTheDocument();
    expect(screen.getByText('Buscar referências')).toBeInTheDocument();
    expect(screen.getByText('2 referências encontradas.')).toBeInTheDocument();
  });

  it('mostra o erro amigável e reenvia ao clicar em Tentar de novo', async () => {
    let attempts = 0;
    const streamImpl = vi.fn(async (_projectId: string, request: AssistantChatRequest) => {
      attempts += 1;
      if (attempts === 1) {
        return {
          status: 'error' as const,
          message: 'Você atingiu o limite de solicitações do Assistente por hora.',
        };
      }
      return {
        status: 'done' as const,
        messages: [...request.messages, { role: 'assistant' as const, content: 'Agora foi.' }],
      };
    });

    renderPanel('proj-erro', streamImpl as unknown as typeof streamAssistantChat);

    await ask('Me ajude');
    expect(
      await screen.findByText('Você atingiu o limite de solicitações do Assistente por hora.'),
    ).toBeInTheDocument();

    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Tentar de novo' }));
    expect(await screen.findByText('Agora foi.')).toBeInTheDocument();
    expect(streamImpl).toHaveBeenCalledTimes(2);
    expect((streamImpl.mock.calls[1]![1] as AssistantChatRequest).messages).toEqual(
      (streamImpl.mock.calls[0]![1] as AssistantChatRequest).messages,
    );
  });

  it('mantém a conversa ao fechar e abrir o painel', async () => {
    const streamImpl = vi.fn(
      async (_projectId: string, request: AssistantChatRequest) => ({
        status: 'done' as const,
        messages: [
          ...request.messages,
          { role: 'assistant' as const, content: 'Continua aqui.' },
        ],
      }),
    );

    const first = render(
      <Harness
        projectId="proj-persistente"
        streamImpl={streamImpl as unknown as typeof streamAssistantChat}
      />,
    );

    await ask('Oi');
    expect(await screen.findByText('Continua aqui.')).toBeInTheDocument();
    first.unmount();

    renderPanel('proj-persistente', streamImpl as unknown as typeof streamAssistantChat);
    expect(await screen.findByText('Continua aqui.')).toBeInTheDocument();
    expect(screen.getByText('Oi')).toBeInTheDocument();
    // Uma conversa por projeto: não há botão para reiniciá-la.
    expect(screen.queryByRole('button', { name: 'Nova conversa' })).not.toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'Sugestões' })).not.toBeInTheDocument();
  });

  it('o botão Parar aborta o pedido em andamento', async () => {
    const streamImpl = vi.fn(
      (_projectId: string, _request: AssistantChatRequest, options?: { signal?: AbortSignal }) =>
        new Promise((resolve) => {
          options?.signal?.addEventListener('abort', () => resolve({ status: 'aborted' as const }));
        }),
    );

    renderPanel('proj-parar', streamImpl as unknown as typeof streamAssistantChat);

    await ask('Conte uma história longa');
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Parar' }));

    expect(await screen.findByText('Geração interrompida.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Enviar' })).toBeInTheDocument();
  });
});

describe('"Enviar junto" no pedido', () => {
  const CHAPTER_CONTENT = {
    type: 'doc',
    content: [
      { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Materiais' }] },
      { type: 'paragraph', content: [{ type: 'text', text: 'Texto.' }] },
      { type: 'heading', attrs: { level: 3 }, content: [{ type: 'text', text: 'Membranas' }] },
      { type: 'paragraph', content: [{ type: 'text', text: '1,0 min⁻¹.' }] },
    ],
  };

  beforeEach(() => {
    useAssistantChatStore.setState({ sessions: {} });
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        const json = (body: unknown) =>
          new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json' } });
        if (/\/chapters$/.test(url)) {
          return json({
            chapters: [
              { id: 'cap-1', projectId: 'p', title: 'Metodologia', kind: 'chapter', included: true, position: 0 },
            ],
          });
        }
        if (/\/chapters\/cap-1$/.test(url)) {
          return json({
            chapter: {
              id: 'cap-1',
              projectId: 'p',
              title: 'Metodologia',
              kind: 'chapter',
              included: true,
              position: 0,
              content: CHAPTER_CONTENT,
            },
          });
        }
        return json({});
      }),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('nada vai junto por padrão; a subseção escolhida vai no pedido', async () => {
    const streamImpl = vi.fn(async (_projectId: string, request: AssistantChatRequest) => ({
      status: 'done' as const,
      messages: request.messages,
    }));
    renderPanel('proj-anexo', streamImpl as unknown as typeof streamAssistantChat);

    await ask('Primeira pergunta');
    await waitFor(() => expect(streamImpl).toHaveBeenCalledTimes(1));
    expect(streamImpl.mock.calls[0]?.[1].context.attach).toBeUndefined();
    expect(streamImpl.mock.calls[0]?.[1].context.attachCompileError).toBeUndefined();

    const user = userEvent.setup();
    const select = screen.getByRole('combobox', { name: /Enviar junto/ });
    // As seções do capítulo aparecem como opções, a subseção recuada.
    const option = await screen.findByRole('option', { name: /Membranas/ });
    expect(option.textContent).toBe('    Membranas');
    await user.selectOptions(select, option);
    await user.click(screen.getByRole('checkbox', { name: 'Último erro do PDF' }));

    await ask('Como escrevo esse expoente?');
    await waitFor(() => expect(streamImpl).toHaveBeenCalledTimes(2));
    expect(streamImpl.mock.calls[1]?.[1].context.attach).toEqual({
      kind: 'section',
      chapterId: 'cap-1',
      index: 1,
      title: 'Membranas',
    });
    expect(streamImpl.mock.calls[1]?.[1].context.attachCompileError).toBe(true);
  });

  it('coloca a mensagem pronta na caixa de texto, com o capítulo do erro já escolhido', async () => {
    const streamImpl = vi.fn();
    prepareChatDraft('proj-rascunho', 'A geração do PDF falhou. ', {
      attach: { kind: 'chapter', chapterId: 'cap-1' },
      attachCompileError: true,
    });
    renderPanel('proj-rascunho', streamImpl as unknown as typeof streamAssistantChat);

    const input = await screen.findByLabelText('Mensagem para o Assistente');
    await waitFor(() => expect(input).toHaveValue('A geração do PDF falhou. '));
    await waitFor(() =>
      expect(screen.getByRole('combobox', { name: /Enviar junto/ })).toHaveValue('chapter:cap-1'),
    );
    expect(screen.getByRole('checkbox', { name: 'Último erro do PDF' })).toBeChecked();
    // A mensagem não é enviada sozinha: o usuário completa e envia.
    expect(streamImpl).not.toHaveBeenCalled();
  });
});
