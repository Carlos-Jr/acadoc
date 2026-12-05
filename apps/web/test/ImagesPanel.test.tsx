import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ImageAsset } from '@editmytex/shared';
import { ImagesPanel } from '../src/sidebar/ImagesPanel';
import { INSERT_EVENT } from '../src/sidebar/events';
import { ToastProvider } from '../src/ui';

function image(index: number, filename: string, createdAt = '2024-01-01T00:00:00.000Z'): ImageAsset {
  return {
    id: `i${index}`,
    projectId: 'p1',
    filename,
    mimeType: 'image/png',
    defaultLabel: `fig-${index}`,
    defaultCaption: '',
    size: 1024,
    createdAt,
  };
}

const manyImages: ImageAsset[] = [
  image(1, 'zebra.png'),
  image(2, 'arquitetura.png', '2024-03-01T00:00:00.000Z'),
  image(3, 'grafico.png'),
  image(4, 'mapa.png'),
  image(5, 'foto.png'),
  image(6, 'tabela.png'),
  image(7, 'diagrama.png'),
];

function setup(images: ImageAsset[], usage = new Map<string, number>(), canWrite = true) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity } },
  });
  render(
    <QueryClientProvider client={client}>
      <ToastProvider>
        <ImagesPanel projectId="p1" images={images} usage={usage} canWrite={canWrite} />
      </ToastProvider>
    </QueryClientProvider>,
  );
}

describe('painel Imagens', () => {
  it('abre em grade quando há mais de seis imagens e em lista quando há poucas', () => {
    const { unmount } = render(
      <QueryClientProvider client={new QueryClient()}>
        <ToastProvider>
          <ImagesPanel projectId="p1" images={manyImages} usage={new Map()} canWrite />
        </ToastProvider>
      </QueryClientProvider>,
    );
    expect(document.querySelector('.image-grid')).not.toBeNull();
    unmount();

    setup([image(1, 'zebra.png'), image(2, 'mapa.png')]);
    expect(document.querySelector('.image-grid')).toBeNull();
    expect(document.querySelector('.panel-list')).not.toBeNull();
  });

  it('busca pelo nome e alterna para lista', async () => {
    const user = userEvent.setup();
    setup(manyImages);

    await user.type(screen.getByRole('searchbox', { name: 'Buscar imagens' }), 'arq');
    expect(document.querySelectorAll('.image-card')).toHaveLength(1);
    expect(screen.getByText('arquitetura.png')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Exibir em lista' }));
    expect(document.querySelector('.image-grid')).toBeNull();
    expect(document.querySelectorAll('.panel-item.image-item')).toHaveLength(1);

    await user.clear(screen.getByRole('searchbox', { name: 'Buscar imagens' }));
    await user.type(screen.getByRole('searchbox', { name: 'Buscar imagens' }), 'inexistente');
    expect(screen.getByText('Nenhuma imagem encontrada.')).toBeInTheDocument();
  });

  it('ordena por nome e por data', async () => {
    const user = userEvent.setup();
    setup(manyImages, new Map(), true);

    await user.click(screen.getByRole('button', { name: 'Exibir em lista' }));
    const names = () =>
      Array.from(document.querySelectorAll('.panel-item__label')).map((node) => node.textContent);

    expect(names()[0]).toBe('arquitetura.png');
    await user.selectOptions(screen.getByRole('combobox', { name: 'Ordenar imagens' }), 'date');
    expect(names()[0]).toBe('arquitetura.png');
  });

  it('indica quantas vezes cada imagem é usada, sem rótulo para as não usadas', () => {
    setup([image(1, 'zebra.png'), image(2, 'mapa.png')], new Map([['i1', 3]]));
    expect(screen.getByText('usada 3×')).toBeInTheDocument();
    expect(screen.queryByText('não usada')).not.toBeInTheDocument();
  });

  it('coloca o botão de envio ao lado da busca, sem link no fim da lista', () => {
    setup([image(1, 'zebra.png')]);
    const search = screen.getByRole('searchbox', { name: 'Buscar imagens' });
    const upload = screen.getByRole('button', { name: 'Enviar imagem' });
    expect(upload.closest('.panel-toolbar')).toBe(search.closest('.panel-toolbar'));
    expect(screen.getAllByRole('button', { name: 'Enviar imagem' })).toHaveLength(1);
  });

  it('insere a figura pelo evento combinado com o editor', async () => {
    const user = userEvent.setup();
    setup([image(1, 'zebra.png')]);

    const dispatched: unknown[] = [];
    const listener = (event: Event) => dispatched.push((event as CustomEvent).detail);
    window.addEventListener(INSERT_EVENT, listener);

    await user.click(screen.getByRole('button', { name: 'Inserir figura zebra.png' }));
    window.removeEventListener(INSERT_EVENT, listener);

    expect(dispatched).toEqual([
      { type: 'figure', attrs: { imageId: 'i1', caption: '', label: 'fig-1' } },
    ]);
  });

  it('esconde upload e edição para revisores', async () => {
    const user = userEvent.setup();
    setup([image(1, 'zebra.png')], new Map(), false);

    expect(screen.queryByRole('button', { name: 'Enviar imagem' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Opções da imagem zebra.png' }));
    expect(screen.queryByRole('menuitem', { name: 'Excluir imagem' })).not.toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: 'Inserir figura' })).toBeInTheDocument();
  });
});
