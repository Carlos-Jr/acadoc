import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { Editor } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import { act, fireEvent, render, screen } from '@testing-library/react';
import type { StyleFinding } from '@editmytex/shared';
import {
  StyleReview,
  buildStyleReviewState,
  styleReviewPluginKey,
} from '../src/writing/styleReviewExtension';
import {
  STYLE_REVIEW_STORAGE_KEY,
  useStyleReviewStore,
} from '../src/writing/styleReviewStore';
import { StyleToggle } from '../src/writing/StyleToggle';

const editors: Editor[] = [];

function createEditor(content: string, language: 'pt-BR' | 'en' = 'pt-BR'): Editor {
  const editor = new Editor({
    extensions: [StarterKit, StyleReview.configure({ language, debounceMs: 0 })],
    content,
  });
  editors.push(editor);
  return editor;
}

interface DecorationLike {
  from: number;
  to: number;
  type: { attrs: Record<string, unknown> };
}

function foundDecorations(editor: Editor): DecorationLike[] {
  const state = styleReviewPluginKey.getState(editor.state);
  expect(state).toBeDefined();
  return state!.decorations.find() as unknown as DecorationLike[];
}

function kinds(editor: Editor): string[] {
  return foundDecorations(editor).map((decoration) => String(decoration.type.attrs['data-style-kind']));
}

function wait(ms = 15): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

beforeEach(() => {
  localStorage.clear();
  useStyleReviewStore.getState().setEnabled(true);
});

afterEach(() => {
  for (const editor of editors.splice(0)) editor.destroy();
});

describe('extensão de revisão de estilo', () => {
  it('decora a primeira pessoa do singular com posição correta', () => {
    const editor = createEditor('<p>Eu fiz a análise.</p>');
    const decorations = foundDecorations(editor);
    expect(decorations.length).toBeGreaterThan(0);

    const first = decorations.find(
      (decoration) => decoration.type.attrs['data-style-kind'] === 'first-person',
    );
    expect(first).toBeDefined();
    expect(first!.from).toBe(1);
    expect(first!.to).toBe(3);
    expect(first!.type.attrs['data-style-tip']).toContain('Sugestão');
  });

  it('limpa as decorações quando o texto é corrigido', async () => {
    const editor = createEditor('<p>Eu fiz a análise.</p>');
    expect(foundDecorations(editor).length).toBeGreaterThan(0);

    editor.commands.setContent('<p>O método foi avaliado em três cenários.</p>');
    await wait();

    expect(foundDecorations(editor)).toHaveLength(0);
  });

  it('respeita o botão de ligar/desligar', async () => {
    const editor = createEditor('<p>Eu fiz a análise.</p>');
    expect(foundDecorations(editor).length).toBeGreaterThan(0);

    act(() => useStyleReviewStore.getState().setEnabled(false));
    expect(foundDecorations(editor)).toHaveLength(0);

    act(() => useStyleReviewStore.getState().setEnabled(true));
    await wait();
    expect(foundDecorations(editor).length).toBeGreaterThan(0);
  });

  it('troca as regras ao mudar o idioma do documento', () => {
    const editor = createEditor('<p>The results don\'t support the hypothesis.</p>', 'pt-BR');
    expect(kinds(editor)).not.toContain('contraction');

    act(() => {
      editor.commands.setStyleReviewLanguage('en');
    });

    expect(kinds(editor)).toContain('contraction');
  });

  it('marca contrações em inglês já na abertura do editor', () => {
    const editor = createEditor('<p>The results don\'t support the hypothesis.</p>', 'en');
    expect(kinds(editor)).toContain('contraction');
  });

  it('reaproveita a análise em cache de parágrafos não alterados', () => {
    const editor = createEditor('<p>Texto neutro.</p>');
    const cachedFinding: StyleFinding = {
      from: 0,
      to: 5,
      kind: 'vague-word',
      message: 'em cache',
      suggestion: 'teste',
      tone: 'info',
    };
    const cache = new Map<string, StyleFinding[]>([['Texto neutro.', [cachedFinding]]]);

    const state = buildStyleReviewState(editor.state.doc, 'pt-BR', cache);
    expect(state.cache.get('Texto neutro.')).toBe(cache.get('Texto neutro.'));
    expect(state.decorations.find()).toHaveLength(1);
  });
});

describe('useStyleReviewStore', () => {
  it('persiste a preferência no localStorage', () => {
    act(() => useStyleReviewStore.getState().setEnabled(false));
    const raw = localStorage.getItem(STYLE_REVIEW_STORAGE_KEY);
    expect(raw).toContain('"enabled":false');
  });

  it('alterna o estado', () => {
    act(() => useStyleReviewStore.getState().toggle());
    expect(useStyleReviewStore.getState().enabled).toBe(false);
    act(() => useStyleReviewStore.getState().toggle());
    expect(useStyleReviewStore.getState().enabled).toBe(true);
  });
});

describe('StyleToggle', () => {
  it('reflete e altera o estado da revisão', () => {
    render(<StyleToggle />);
    const button = screen.getByRole('button', { name: 'Revisão de estilo' });
    expect(button).toHaveAttribute('aria-pressed', 'true');

    fireEvent.click(button);

    expect(button).toHaveAttribute('aria-pressed', 'false');
    expect(useStyleReviewStore.getState().enabled).toBe(false);
  });

  it('pode ser montado apenas com o ícone', () => {
    render(<StyleToggle showLabel={false} />);
    expect(screen.queryByText('Estilo')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Revisão de estilo' })).toBeInTheDocument();
  });
});
