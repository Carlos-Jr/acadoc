import { act, render, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { FloatingMenu } from '../src/editor/menus/FloatingMenu';

/** Contêiner rolável de mentira, com medidas de verdade (jsdom não calcula layout). */
function setup(initial: DOMRect | null) {
  const scroller = document.createElement('div');
  scroller.style.overflowY = 'auto';
  Object.defineProperty(scroller, 'getBoundingClientRect', {
    configurable: true,
    value: () => new DOMRect(0, 200, 800, 300),
  });
  const content = document.createElement('div');
  scroller.appendChild(content);
  document.body.appendChild(scroller);

  // O menu fica fora do contêiner rolável, como no cartão do editor.
  const host = document.createElement('div');
  document.body.appendChild(host);

  const state = { rect: initial };
  const anchor = vi.fn(() => state.rect);

  const view = render(
    <FloatingMenu
      anchor={anchor}
      scrollTarget={content}
      role="menu"
      ariaLabel="Teste"
      minWidth={0}
    >
      <button type="button">Ação</button>
    </FloatingMenu>,
    { container: host },
  );

  const menu = host.querySelector<HTMLElement>('.floating-menu');
  if (!menu) throw new Error('O menu não foi renderizado.');
  expect(menu.getAttribute('aria-label')).toBe('Teste');
  return { anchor, menu, state, scroller, view };
}

describe('menu flutuante', () => {
  it('acompanha a rolagem do contêiner do editor (não só da janela)', async () => {
    const { anchor, menu, state, scroller } = setup(new DOMRect(10, 300, 0, 18));
    await waitFor(() => expect(menu.getAttribute('data-hidden')).toBeNull());

    const before = anchor.mock.calls.length;
    state.rect = new DOMRect(10, 260, 0, 18);
    act(() => {
      scroller.dispatchEvent(new Event('scroll'));
    });

    await waitFor(() => expect(anchor.mock.calls.length).toBeGreaterThan(before));
    expect(menu.getAttribute('data-hidden')).toBeNull();
  });

  it('se esconde quando a âncora sai da área visível e volta ao reaparecer', async () => {
    const { menu, state, scroller } = setup(new DOMRect(10, 300, 0, 18));
    await waitFor(() => expect(menu.getAttribute('data-hidden')).toBeNull());

    // Abaixo do contêiner (200..500).
    state.rect = new DOMRect(10, 700, 0, 18);
    act(() => {
      scroller.dispatchEvent(new Event('scroll'));
    });
    await waitFor(() => expect(menu.getAttribute('data-hidden')).toBe('true'));
    expect(menu.style.visibility).toBe('hidden');

    state.rect = new DOMRect(10, 320, 0, 18);
    act(() => {
      scroller.dispatchEvent(new Event('scroll'));
    });
    await waitFor(() => expect(menu.getAttribute('data-hidden')).toBeNull());
    expect(menu.style.visibility).toBe('');
  });

  it('sem âncora (posição perdida), o menu fica escondido', async () => {
    const { menu } = setup(null);
    await waitFor(() => expect(menu.getAttribute('data-hidden')).toBe('true'));
  });
});
