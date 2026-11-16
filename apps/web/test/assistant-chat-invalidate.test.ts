import { describe, expect, it, vi } from 'vitest';
import { QueryClient } from '@tanstack/react-query';
import { queryKeys } from '../src/api/keys';
import { invalidateAfterAssistantTool } from '../src/assistant/chat/invalidate';

function clientWithSpy(): { client: QueryClient; spy: ReturnType<typeof vi.spyOn> } {
  const client = new QueryClient();
  const spy = vi.spyOn(client, 'invalidateQueries').mockResolvedValue(undefined);
  return { client, spy };
}

describe('invalidação depois das ferramentas do Assistente', () => {
  it('invalida a bibliografia ao adicionar referência', () => {
    const { client, spy } = clientWithSpy();

    expect(invalidateAfterAssistantTool(client, 'proj-1', 'adicionar_referencia', true)).toBe(true);
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy).toHaveBeenCalledWith({ queryKey: queryKeys.bibliography('proj-1') });
  });

  it('invalida as siglas ao adicionar sigla', () => {
    const { client, spy } = clientWithSpy();

    expect(invalidateAfterAssistantTool(client, 'proj-1', 'adicionar_sigla', true)).toBe(true);
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy).toHaveBeenCalledWith({ queryKey: queryKeys.acronyms('proj-1') });
  });

  it('não invalida nada em falha nem em ferramentas de leitura', () => {
    const { client, spy } = clientWithSpy();

    expect(invalidateAfterAssistantTool(client, 'proj-1', 'adicionar_referencia', false)).toBe(false);
    expect(invalidateAfterAssistantTool(client, 'proj-1', 'adicionar_sigla', false)).toBe(false);
    expect(invalidateAfterAssistantTool(client, 'proj-1', 'buscar_referencias', true)).toBe(false);
    expect(invalidateAfterAssistantTool(client, 'proj-1', 'ler_capitulo', true)).toBe(false);
    expect(spy).not.toHaveBeenCalled();
  });
});
