import { useEffect, useRef } from 'react';
import { t } from '@editmytex/shared';

/**
 * Comemoração discreta quando o usuário atinge uma meta de escrita: confetes
 * (biblioteca canvas-confetti, carregada só quando necessária) e uma mensagem.
 * Quem pede menos movimento no sistema recebe só a mensagem.
 */

const STORAGE_PREFIX = 'editmytex:meta-comemorada:';

/** A meta acabou de ser cruzada (antes abaixo, agora igual ou acima). */
export function crossedGoal(previous: number, current: number, goal: number | null | undefined): boolean {
  if (!goal || goal <= 0) return false;
  return previous < goal && current >= goal;
}

function prefersReducedMotion(): boolean {
  try {
    return window.matchMedia(t('(prefers-reduced-motion: reduce)')).matches;
  } catch {
    return false;
  }
}

function alreadyCelebrated(key: string): boolean {
  try {
    return window.localStorage.getItem(STORAGE_PREFIX + key) === '1';
  } catch {
    return false;
  }
}

function markCelebrated(key: string): void {
  try {
    window.localStorage.setItem(STORAGE_PREFIX + key, '1');
  } catch {
    // sem armazenamento (janela privada): pode comemorar de novo, sem problema
  }
}

/** Solta confetes a partir das laterais da tela. */
export async function launchConfetti(): Promise<void> {
  if (prefersReducedMotion()) return;
  try {
    const { default: confetti } = await import('canvas-confetti');
    const colors = ['#5b4bdb', '#8b7ff0', '#22a06b', '#f5a524', '#ffffff'];
    const base = { particleCount: 70, spread: 70, startVelocity: 48, ticks: 220, colors, zIndex: 3000 };
    void confetti({ ...base, angle: 60, origin: { x: 0, y: 0.75 } });
    void confetti({ ...base, angle: 120, origin: { x: 1, y: 0.75 } });
    window.setTimeout(() => {
      void confetti({ ...base, particleCount: 50, angle: 90, spread: 100, origin: { x: 0.5, y: 0.6 } });
    }, 250);
  } catch {
    // a comemoração é um extra: nunca pode atrapalhar a escrita
  }
}

/**
 * Comemora quando `value` cruza `goal` enquanto o componente está montado.
 * Abrir algo que já passou da meta não comemora; cada meta (`key`) comemora uma vez.
 */
export function useGoalCelebration(
  key: string | null,
  value: number,
  goal: number | null | undefined,
  onCelebrate: () => void,
): void {
  const previous = useRef<{ key: string | null; value: number } | null>(null);
  const callback = useRef(onCelebrate);
  callback.current = onCelebrate;

  useEffect(() => {
    const last = previous.current;
    previous.current = { key, value };
    // primeira leitura (ou troca de capítulo/meta): só registra o ponto de partida
    if (!key || !last || last.key !== key) return;
    if (!crossedGoal(last.value, value, goal)) return;
    if (alreadyCelebrated(key)) return;
    markCelebrated(key);
    void launchConfetti();
    callback.current();
  }, [key, value, goal]);
}
