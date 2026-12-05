import type { NodeViewProps } from '@tiptap/react';
import { NodeViewWrapper } from '@tiptap/react';
import { Lightbulb, X } from 'lucide-react';
import { t } from '@editmytex/shared';

/**
 * Dica de escrita da estrutura guiada: caixa discreta cinza-azulada com a
 * orientação. Não vai para o PDF, não conta palavras e pode ser dispensada.
 */
export function HintView({ node, deleteNode }: NodeViewProps) {
  const text = typeof node.attrs.text === 'string' ? node.attrs.text : '';

  return (
    <NodeViewWrapper className="hint-node" contentEditable={false}>
      <span className="hint-node__icon" aria-hidden="true">
        <Lightbulb size={17} />
      </span>
      <span className="hint-node__text">{text}</span>
      <button
        type="button"
        className="hint-node__dismiss"
        aria-label={t('Dispensar dica')}
        title={t('Dispensar dica')}
        onMouseDown={(event) => event.stopPropagation()}
        onClick={() => deleteNode()}
      >
        <X size={14} aria-hidden="true" />
        {t('Dispensar')}
      </button>
    </NodeViewWrapper>
  );
}
