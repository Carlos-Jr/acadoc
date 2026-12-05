import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';

// O jsdom anuncia o navegador em inglês: os testes usam a interface em português,
// salvo quando escolhem outro idioma.
localStorage.setItem('editmytex-idioma', 'pt-BR');

afterEach(() => {
  cleanup();
});

// O jsdom não calcula layout: o ProseMirror mede posições ao rolar até a seleção
// (coordsAtPos). Retângulos vazios bastam para os testes que não verificam posição.
const emptyRect = (): DOMRect =>
  ({ x: 0, y: 0, top: 0, left: 0, right: 0, bottom: 0, width: 0, height: 0, toJSON: () => ({}) }) as DOMRect;
const emptyRectList = (): DOMRectList =>
  Object.assign([], { item: () => null }) as unknown as DOMRectList;

for (const proto of [Element.prototype, Range.prototype] as Array<{
  getClientRects?: () => DOMRectList;
  getBoundingClientRect?: () => DOMRect;
}>) {
  if (typeof proto.getClientRects !== 'function') proto.getClientRects = emptyRectList;
  if (typeof proto.getBoundingClientRect !== 'function') proto.getBoundingClientRect = emptyRect;
}
// Nós de texto também são medidos pelo ProseMirror.
const textProto = Text.prototype as unknown as { getClientRects?: () => DOMRectList };
if (typeof textProto.getClientRects !== 'function') textProto.getClientRects = emptyRectList;
