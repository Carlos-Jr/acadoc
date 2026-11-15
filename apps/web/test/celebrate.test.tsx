import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderHook } from '@testing-library/react';
import { crossedGoal, useGoalCelebration } from '../src/lib/celebrate';

vi.mock('canvas-confetti', () => ({ default: vi.fn() }));

describe('comemoração de meta', () => {
  afterEach(() => window.localStorage.clear());

  it('detecta só a passagem de baixo para cima da meta', () => {
    expect(crossedGoal(99, 100, 100)).toBe(true);
    expect(crossedGoal(100, 101, 100)).toBe(false);
    expect(crossedGoal(50, 60, 100)).toBe(false);
    expect(crossedGoal(99, 100, null)).toBe(false);
  });

  it('comemora ao cruzar a meta escrevendo, uma única vez', () => {
    const onCelebrate = vi.fn();
    const { rerender } = renderHook(({ words }) => useGoalCelebration('capitulo:c1:100', words, 100, onCelebrate), {
      initialProps: { words: 98 },
    });
    rerender({ words: 100 });
    expect(onCelebrate).toHaveBeenCalledTimes(1);
    // apaga e reescreve: não repete
    rerender({ words: 90 });
    rerender({ words: 101 });
    expect(onCelebrate).toHaveBeenCalledTimes(1);
  });

  it('não comemora ao abrir algo que já passou da meta', () => {
    const onCelebrate = vi.fn();
    const { rerender } = renderHook(({ words }) => useGoalCelebration('capitulo:c2:100', words, 100, onCelebrate), {
      initialProps: { words: 150 },
    });
    rerender({ words: 151 });
    expect(onCelebrate).not.toHaveBeenCalled();
  });

  it('trocar de capítulo recomeça a partir do valor atual', () => {
    const onCelebrate = vi.fn();
    const { rerender } = renderHook(({ key, words }) => useGoalCelebration(key, words, 100, onCelebrate), {
      initialProps: { key: 'capitulo:a:100', words: 10 },
    });
    rerender({ key: 'capitulo:b:100', words: 120 });
    expect(onCelebrate).not.toHaveBeenCalled();
  });
});
