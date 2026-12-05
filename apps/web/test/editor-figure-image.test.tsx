import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { Editor } from '@tiptap/core';
import type { ImageAsset } from '@editmytex/shared';
import { EditorHarness } from './editorHarness';
import { useProjectData } from '../src/editor/projectStore';

const uploaded: ImageAsset = {
  id: 'img-nova',
  projectId: 'p1',
  filename: 'arquitetura-do-sistema.png',
  mimeType: 'image/png',
  defaultLabel: 'fig-arquitetura-do-sistema',
  defaultCaption: 'Arquitetura do sistema',
  size: 2048,
  createdAt: '2026-01-01T00:00:00.000Z',
};

function figureDoc(attrs: Record<string, unknown>) {
  return {
    type: 'doc',
    content: [
      { type: 'figure', attrs },
      { type: 'paragraph' },
    ],
  };
}

const semImagem = figureDoc({
  imageId: '',
  caption: 'Curva de aprendizado',
  label: 'fig-curva',
  width: 60,
  source: '',
});

function renderEditor(content: unknown, editable = true): Editor {
  let editor: Editor | null = null;
  render(
    <EditorHarness
      content={content as never}
      editable={editable}
      onReady={(instance) => {
        editor = instance;
      }}
    />,
  );
  if (!editor) throw new Error('O editor não foi criado.');
  return editor as Editor;
}

function imageFile(name = 'arquitetura-do-sistema.png'): File {
  return new File(['conteudo'], name, { type: 'image/png' });
}

const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
  useProjectData.setState({
    projectId: 'p1',
    chapterId: 'c1',
    images: [],
    bibliography: [],
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
  useProjectData.setState({ projectId: null, chapterId: null, images: [], bibliography: [] });
});

describe('figura sem imagem no editor', () => {
  it('mostra a área tracejada com o botão de envio e a legenda como dica', () => {
    renderEditor(semImagem);

    expect(screen.getByText('Esta figura ainda não tem imagem')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Enviar imagem' })).toBeInTheDocument();
    expect(document.querySelector('.figure-node__pending-hint')?.textContent).toBe(
      'Curva de aprendizado',
    );
  });

  it('envia o arquivo pela API de imagens e preenche o imageId da figura', async () => {
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify({ image: uploaded }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
    );
    const editor = renderEditor(semImagem);

    const input = screen.getByLabelText('Arquivo da figura');
    await act(async () => {
      fireEvent.change(input, { target: { files: [imageFile()] } });
    });

    await waitFor(() => {
      expect(editor.getJSON().content?.[0]?.attrs?.imageId).toBe('img-nova');
    });

    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe('/api/projects/p1/images');
    expect(init?.method).toBe('POST');

    // A legenda já escrita é mantida.
    expect(editor.getJSON().content?.[0]?.attrs?.caption).toBe('Curva de aprendizado');
  });

  it('preenche legenda e rótulo quando a figura chegou vazia do LaTeX', async () => {
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify({ image: uploaded }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
    );
    const editor = renderEditor(figureDoc({ imageId: '', caption: '', label: '', width: 80, source: '' }));

    await act(async () => {
      fireEvent.change(screen.getByLabelText('Arquivo da figura'), {
        target: { files: [imageFile()] },
      });
    });

    await waitFor(() => {
      expect(editor.getJSON().content?.[0]?.attrs).toMatchObject({
        imageId: 'img-nova',
        caption: 'Arquitetura do sistema',
        label: 'fig-arquitetura-do-sistema',
      });
    });
  });

  it('associar a imagem pode ser desfeito com Ctrl+Z', async () => {
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify({ image: uploaded }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
    );
    const editor = renderEditor(semImagem);

    await act(async () => {
      fireEvent.change(screen.getByLabelText('Arquivo da figura'), {
        target: { files: [imageFile()] },
      });
    });
    await waitFor(() => {
      expect(editor.getJSON().content?.[0]?.attrs?.imageId).toBe('img-nova');
    });

    act(() => {
      editor.commands.undo();
    });

    expect(editor.getJSON().content?.[0]?.attrs?.imageId).toBe('');
  });

  it('arrastar um arquivo para a área também envia e preenche a figura', async () => {
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify({ image: uploaded }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
    );
    const editor = renderEditor(semImagem);

    const area = document.querySelector<HTMLElement>('.figure-node__pending');
    if (!area) throw new Error('A área de envio não foi renderizada.');

    const event = new Event('drop', { bubbles: true, cancelable: true });
    Object.defineProperty(event, 'dataTransfer', { value: { files: [imageFile('curva.png')] } });
    await act(async () => {
      area.dispatchEvent(event);
    });

    await waitFor(() => {
      expect(editor.getJSON().content?.[0]?.attrs?.imageId).toBe('img-nova');
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('mostra "Imagem não encontrada" quando o arquivo foi apagado', () => {
    renderEditor(
      figureDoc({ imageId: 'img-apagada', caption: 'Antiga', label: 'fig-antiga', width: 80 }),
    );

    const img = document.querySelector<HTMLImageElement>('.figure-node__media img');
    if (!img) throw new Error('A imagem não foi renderizada.');
    act(() => {
      fireEvent.error(img);
    });

    expect(screen.getByText('Imagem não encontrada')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Enviar imagem' })).toBeInTheDocument();
  });

  it('mostra o erro amigável quando o envio falha', async () => {
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify({ error: 'validation', message: 'Arquivo grande demais.' }), {
        status: 400,
        headers: { 'content-type': 'application/json' },
      }),
    );
    const editor = renderEditor(semImagem);

    await act(async () => {
      fireEvent.change(screen.getByLabelText('Arquivo da figura'), {
        target: { files: [imageFile()] },
      });
    });

    expect(await screen.findByRole('alert')).toHaveTextContent('Arquivo grande demais.');
    expect(editor.getJSON().content?.[0]?.attrs?.imageId).toBe('');
  });

  it('não oferece o envio para quem está em modo de leitura', () => {
    renderEditor(semImagem, false);

    expect(screen.getByText('Esta figura ainda não tem imagem')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Enviar imagem' })).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Arquivo da figura')).not.toBeInTheDocument();
  });
});
