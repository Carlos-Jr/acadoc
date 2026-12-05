import { describe, expect, it } from 'vitest';
import type { ChapterContent, DocNode } from '@editmytex/shared';
import { contentSignature, sameContent } from '../src/editor/contentSignature';

function doc(...content: DocNode[]): ChapterContent {
  return { type: 'doc', content };
}

describe('contentSignature', () => {
  it('ignora atributos padrão que o editor acrescenta ao carregar', () => {
    const salvo = doc(
      { type: 'heading', attrs: { level: 1, label: 'sec-introducao' }, content: [{ type: 'text', text: 'Introdução' }] },
      { type: 'paragraph', content: [{ type: 'text', text: 'Texto.' }] },
    );
    const carregado = doc(
      {
        type: 'heading',
        attrs: { level: 1, label: 'sec-introducao', textAlign: null },
        content: [{ type: 'text', text: 'Introdução' }],
      },
      { type: 'paragraph', attrs: { textAlign: null }, content: [{ type: 'text', text: 'Texto.' }] },
    );

    expect(sameContent(salvo, carregado)).toBe(true);
  });

  it('trata a largura padrão da figura como ausente, mas detecta largura alterada', () => {
    const semLargura = doc({ type: 'figure', attrs: { imageId: 'img-1', caption: '', label: 'fig-1' } });
    const larguraPadrao = doc({
      type: 'figure',
      attrs: { imageId: 'img-1', caption: '', label: 'fig-1', width: 80, source: '' },
    });
    const meiaLargura = doc({
      type: 'figure',
      attrs: { imageId: 'img-1', caption: '', label: 'fig-1', width: 50 },
    });

    expect(sameContent(semLargura, larguraPadrao)).toBe(true);
    expect(sameContent(semLargura, meiaLargura)).toBe(false);
  });

  it('detecta texto, rótulos e marcas diferentes', () => {
    const base = doc({ type: 'paragraph', content: [{ type: 'text', text: 'Texto.' }] });
    const outroTexto = doc({ type: 'paragraph', content: [{ type: 'text', text: 'Outro.' }] });
    const negrito = doc({
      type: 'paragraph',
      content: [{ type: 'text', text: 'Texto.', marks: [{ type: 'bold' }] }],
    });
    const comLabel = doc({
      type: 'heading',
      attrs: { level: 2, label: 'sec-a' },
      content: [{ type: 'text', text: 'Seção' }],
    });
    const semLabel = doc({
      type: 'heading',
      attrs: { level: 2 },
      content: [{ type: 'text', text: 'Seção' }],
    });

    expect(sameContent(base, outroTexto)).toBe(false);
    expect(sameContent(base, negrito)).toBe(false);
    expect(contentSignature(comLabel)).not.toBe(contentSignature(semLabel));
  });

  it('é estável independentemente da ordem das chaves de atributos', () => {
    const a = doc({ type: 'figure', attrs: { imageId: 'i', label: 'fig-a', width: 60 } });
    const b = doc({ type: 'figure', attrs: { width: 60, label: 'fig-a', imageId: 'i' } });
    expect(contentSignature(a)).toBe(contentSignature(b));
  });
});
