import { render, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type { Acronym } from '@editmytex/shared';
import type { Editor } from '@tiptap/core';
import { EditorHarness } from './editorHarness';
import { useProjectData } from '../src/editor/projectStore';

const LLM: Acronym = {
  id: 'acr-1',
  projectId: 'projeto-1',
  key: 'LLM',
  long: 'Large Language Model',
  createdAt: '2024-01-01T00:00:00.000Z',
};

function acronymNode(key: string) {
  return { type: 'acronym', attrs: { key } };
}

function renderEditor(keys: string[]): Editor {
  const parts: unknown[] = [];
  keys.forEach((key, index) => {
    parts.push({ type: 'text', text: index === 0 ? 'Usamos um ' : ' e um ' });
    parts.push(acronymNode(key));
  });
  parts.push({ type: 'text', text: ' aqui.' });

  useProjectData.setState({ acronyms: [LLM] });

  let editor: Editor | null = null;
  render(
    <EditorHarness
      content={{ type: 'doc', content: [{ type: 'paragraph', content: parts }] } as never}
      onReady={(instance) => {
        editor = instance;
      }}
    />,
  );
  if (!editor) throw new Error('O editor não foi criado.');
  return editor as Editor;
}

describe('sigla no texto', () => {
  afterEach(() => {
    useProjectData.setState({ acronyms: [] });
  });

  it('abre a primeira ocorrência como "Large Language Model (LLM)", sem espaços extras', async () => {
    const editor = renderEditor(['LLM']);

    await waitFor(() => {
      expect(document.querySelector('.acronym-node')).not.toBeNull();
    });

    const node = document.querySelector<HTMLElement>('.acronym-node')!;
    expect(node.textContent).toBe('Large Language Model (LLM)');
    expect(node.textContent).not.toMatch(/\(\s|\s\)/);

    const chip = node.querySelector<HTMLElement>('.acronym-chip')!;
    expect(chip.textContent).toBe('LLM');
    expect(chip.classList.contains('acronym-chip--inline')).toBe(true);

    expect(editor.view.dom.textContent).toBe('Usamos um Large Language Model (LLM) aqui.');
  });

  it('nas ocorrências seguintes mostra só a sigla', async () => {
    renderEditor(['LLM', 'LLM']);

    await waitFor(() => {
      expect(document.querySelectorAll('.acronym-node')).toHaveLength(2);
    });

    const nodes = document.querySelectorAll<HTMLElement>('.acronym-node');
    expect(nodes[0]!.textContent).toBe('Large Language Model (LLM)');
    expect(nodes[1]!.textContent).toBe('LLM');
  });
});
