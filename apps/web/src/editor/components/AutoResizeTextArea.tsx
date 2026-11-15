import { useLayoutEffect, useRef, type TextareaHTMLAttributes } from 'react';

export interface AutoResizeTextAreaProps
  extends Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'rows'> {
  /** Número mínimo de linhas visíveis. */
  minRows?: number;
}

/**
 * Campo de texto de uma linha que cresce com o conteúdo.
 *
 * Usado nas legendas de figura e tabela: o texto ocupa a largura do elemento e
 * quebra em quantas linhas precisar, sem barra de rolagem interna.
 */
export function AutoResizeTextArea({
  minRows = 1,
  value,
  className,
  ...rest
}: AutoResizeTextAreaProps) {
  const ref = useRef<HTMLTextAreaElement | null>(null);

  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    element.style.height = 'auto';
    const lineHeight = Number.parseFloat(getComputedStyle(element).lineHeight) || 20;
    const minimum = lineHeight * minRows + 4;
    element.style.height = `${Math.max(minimum, element.scrollHeight)}px`;
  }, [minRows, value]);

  return (
    <textarea
      ref={ref}
      rows={minRows}
      value={value}
      className={['auto-resize-textarea', className ?? ''].filter(Boolean).join(' ')}
      {...rest}
    />
  );
}
