import { useEffect, type RefObject } from 'react';

/**
 * Mantém visível a opção ativa (`aria-selected="true"`) de uma lista rolável quando ela muda,
 * por exemplo ao navegar com as setas. Rola só o necessário (`block: 'nearest'`).
 */
export function useActiveOptionIntoView(listRef: RefObject<HTMLElement | null>, activeKey: unknown): void {
  useEffect(() => {
    const list = listRef.current;
    if (!list) return;
    const option = list.querySelector<HTMLElement>('[aria-selected="true"]');
    if (option && typeof option.scrollIntoView === 'function') {
      option.scrollIntoView({ block: 'nearest' });
    }
  }, [listRef, activeKey]);
}
