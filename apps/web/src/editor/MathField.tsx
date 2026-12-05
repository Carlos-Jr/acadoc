import { useEffect, useImperativeHandle, useRef, type Ref } from 'react';
import { t } from '@editmytex/shared';

interface MathfieldLike extends HTMLElement {
  value: string;
  insert?: (latex: string) => void;
  executeCommand?: (command: string | [string, ...unknown[]]) => boolean;
}

export interface MathFieldHandle {
  insert: (latex: string) => void;
  focus: () => void;
}

export interface MathFieldProps {
  /** Valor inicial ou controlado da expressão. */
  value: string;
  onChange: (latex: string) => void;
  ariaLabel?: string;
  placeholder?: string;
  ref?: Ref<MathFieldHandle>;
  className?: string;
}

/**
 * Envolve o elemento `<math-field>` do MathLive.
 *
 * O MathLive registra o elemento no carregamento (`main.tsx`); nos testes e em
 * ambientes sem o registro, o mesmo elemento continua funcionando como campo
 * de texto para inserir LaTeX. O texto de apoio é um rótulo HTML sobreposto,
 * que preserva os espaços (o placeholder nativo do MathLive os remove).
 */
export function MathField({
  value,
  onChange,
  ariaLabel = t('Campo da equação'),
  placeholder = t('Digite a equação'),
  ref,
  className,
}: MathFieldProps) {
  const elementRef = useRef<MathfieldLike | null>(null);

  useEffect(() => {
    const element = elementRef.current;
    if (element && element.value !== value) element.value = value;
  }, [value]);

  useEffect(() => {
    const element = elementRef.current;
    if (!element) return;
    const handleInput = () => onChange(element.value);
    element.addEventListener('input', handleInput);
    element.addEventListener('change', handleInput);
    return () => {
      element.removeEventListener('input', handleInput);
      element.removeEventListener('change', handleInput);
    };
  }, [onChange]);

  useImperativeHandle(
    ref,
    () => ({
      insert: (latex: string) => {
        const element = elementRef.current;
        if (!element) return;
        if (typeof element.insert === 'function') {
          element.insert(latex);
        } else {
          element.value = `${element.value}${latex}`;
          onChange(element.value);
        }
        element.focus();
      },
      focus: () => elementRef.current?.focus(),
    }),
    [onChange],
  );

  return (
    <div className={['mathfield-wrap', className ?? ''].filter(Boolean).join(' ')}>
      <math-field
        ref={(element) => {
          elementRef.current = element as unknown as MathfieldLike | null;
        }}
        className="mathfield"
        aria-label={ariaLabel}
      />
      {!value.trim() ? (
        <span className="mathfield-placeholder" aria-hidden="true">
          {placeholder}
        </span>
      ) : null}
    </div>
  );
}
