import { describe, expect, it } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import type { Editor } from '@tiptap/core';
import { docToMarkdown } from '@editmytex/shared';
import { EditorHarness } from './editorHarness';

const figureDoc = {
  type: 'doc',
  content: [
    {
      type: 'figure',
      attrs: {
        imageId: 'img-1',
        caption: 'Arquitetura geral',
        label: 'fig-arquitetura',
        width: 80,
        source: '',
      },
    },
  ],
};

function figureDocWith(width: number) {
  return {
    type: 'doc',
    content: [
      {
        type: 'figure',
        attrs: {
          imageId: 'img-1',
          caption: 'Arquitetura geral',
          label: 'fig-arquitetura',
          width,
          source: '',
        },
      },
    ],
  };
}

function renderEditor(content: unknown = figureDoc) {
  let editor: Editor | null = null;
  render(
    <EditorHarness
      content={content as never}
      onReady={(instance) => {
        editor = instance;
      }}
    />,
  );
  if (!editor) throw new Error('O editor não foi criado.');
  return editor as Editor;
}

function figureWidth(editor: Editor): number {
  return Number(editor.state.doc.firstChild?.attrs.width);
}

describe('largura da figura', () => {
  it('vai do editor para o Markdown, de onde o Pandoc tira o tamanho no PDF', () => {
    const markdown = docToMarkdown(
      {
        type: 'doc',
        content: [
          {
            type: 'figure',
            attrs: {
              imageId: 'img-1',
              caption: 'Arquitetura geral',
              label: 'fig-arquitetura',
              width: 60,
              source: '',
            },
          },
        ],
      },
      {
        images: [
          {
            id: 'img-1',
            projectId: 'p1',
            filename: 'arquitetura.png',
            mimeType: 'image/png',
            defaultLabel: 'fig-arquitetura',
            defaultCaption: 'Arquitetura',
            size: 10,
            createdAt: '2026-01-01T00:00:00.000Z',
          },
        ],
        labelKinds: new Map([['fig-arquitetura', 'figure' as const]]),
      },
    );

    expect(markdown).toContain('width=60%');
  });

  it('o slider vai de 10% a 100% em passos de 5, com o valor à vista', () => {
    renderEditor();

    act(() => {
      screen.getByRole('button', { name: /Tamanho da figura/ }).click();
    });

    const slider = screen.getByRole<HTMLInputElement>('slider', { name: 'Largura da figura' });
    expect(slider).toHaveValue('80');
    expect(slider).toHaveAttribute('min', '10');
    expect(slider).toHaveAttribute('max', '100');
    expect(slider).toHaveAttribute('step', '5');
    expect(screen.getByText('80% da largura do texto')).toBeInTheDocument();
  });

  it('arrastar o slider atualiza a largura da figura', () => {
    const editor = renderEditor();
    expect(figureWidth(editor)).toBe(80);

    act(() => {
      screen.getByRole('button', { name: /Tamanho da figura/ }).click();
    });
    const slider = screen.getByRole<HTMLInputElement>('slider', { name: 'Largura da figura' });

    act(() => {
      fireEvent.input(slider, { target: { value: '60' } });
    });

    expect(figureWidth(editor)).toBe(60);
    expect(editor.getJSON().content?.[0]?.attrs).toMatchObject({ width: 60 });
  });

  it('a pré-visualização usa a largura guardada no documento', () => {
    renderEditor(figureDocWith(60));

    const caption = document.querySelector<HTMLElement>('.figure-node__caption');
    expect(caption?.style.width).toBe('60%');
  });
});
