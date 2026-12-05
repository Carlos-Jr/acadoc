import { afterEach, describe, expect, it } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import type { Editor } from '@tiptap/core';
import type { BibEntry } from '@editmytex/shared';
import { EditorHarness } from './editorHarness';
import { useProjectData } from '../src/editor/projectStore';

const silva: BibEntry = {
  id: 'b1',
  projectId: 'p1',
  key: 'silva2020',
  type: 'article',
  fields: {
    author: 'Silva, Ana',
    title: 'Modelos de linguagem',
    year: '2020',
    journal: 'Revista',
  },
  attachment: null,
  createdAt: '2026-01-01T00:00:00.000Z',
};

const citationDoc = {
  type: 'doc',
  content: [
    {
      type: 'paragraph',
      content: [
        { type: 'text', text: 'Como em ' },
        {
          type: 'citation',
          attrs: { keys: ['silva2020', 'ausente'], mode: 'parenthetical', locator: null },
        },
        { type: 'text', text: '.' },
      ],
    },
  ],
};

function renderEditor(content: unknown): Editor {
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

afterEach(() => {
  useProjectData.setState({ projectId: null, bibliography: [] });
});

describe('citação sem referência na bibliografia', () => {
  it('fica em vermelho com a dica da chave ausente', async () => {
    useProjectData.setState({ projectId: 'p1', bibliography: [silva] });
    renderEditor(citationDoc);

    const chip = await screen.findByRole('button', { name: 'Editar citação' });
    expect(chip).toHaveClass('citation-chip', 'citation-chip--warning');
    expect(chip).toHaveAttribute(
      'title',
      'Referência não encontrada na bibliografia: ausente',
    );
  });

  it('volta ao normal assim que a referência entra na bibliografia', async () => {
    useProjectData.setState({ projectId: 'p1', bibliography: [] });
    renderEditor({
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [
            { type: 'citation', attrs: { keys: ['silva2020'], mode: 'parenthetical', locator: null } },
          ],
        },
      ],
    });

    const chip = await screen.findByRole('button', { name: 'Editar citação' });
    expect(chip).toHaveClass('citation-chip--warning');
    expect(chip).toHaveAttribute(
      'title',
      'Referência não encontrada na bibliografia: silva2020',
    );

    act(() => {
      useProjectData.setState({ bibliography: [silva] });
    });

    expect(chip).not.toHaveClass('citation-chip--warning');
    expect(chip).toHaveAttribute('title', 'Clique para editar a citação');
    expect(chip.textContent).toContain('Silva');
  });
});
