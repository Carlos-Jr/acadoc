import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { AssistantText, parseAssistantText, parseInline } from '../src/assistant/chat/format';

describe('formatação do texto do assistente', () => {
  it('separa parágrafos e listas', () => {
    expect(parseAssistantText('Primeiro parágrafo.\n\nSegundo parágrafo.')).toEqual([
      { kind: 'paragraph', pieces: [{ text: 'Primeiro parágrafo.', bold: false }] },
      { kind: 'paragraph', pieces: [{ text: 'Segundo parágrafo.', bold: false }] },
    ]);

    const blocks = parseAssistantText('Passos:\n- Um\n- Dois\n\n1. Primeiro\n2. Segundo');
    expect(blocks).toHaveLength(3);
    expect(blocks[1]).toMatchObject({
      kind: 'list',
      ordered: false,
      items: [[{ text: 'Um', bold: false }], [{ text: 'Dois', bold: false }]],
    });
    expect(blocks[2]).toMatchObject({ kind: 'list', ordered: true });
  });

  it('reconhece negrito sem interpretar HTML', () => {
    expect(parseInline('Isto é **forte** e isto <b>não</b>.')).toEqual([
      { text: 'Isto é ', bold: false },
      { text: 'forte', bold: true },
      { text: ' e isto <b>não</b>.', bold: false },
    ]);
  });

  it('renderiza parágrafos, listas e negrito como elementos seguros', () => {
    render(
      <AssistantText text={'Veja:\n- item **forte**\n- <script>alerta</script>'} />,
    );

    expect(screen.getByText('Veja:').closest('p')).not.toBeNull();
    const items = document.querySelectorAll('ul li');
    expect(items[0]).toHaveTextContent('item forte');
    expect(items[1]).toHaveTextContent('<script>alerta</script>');
    expect(document.querySelector('script')).toBeNull();
    expect(screen.getByText('forte').tagName).toBe('STRONG');
  });
});
