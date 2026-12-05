import type { NodeViewProps } from '@tiptap/react';
import { NodeViewWrapper } from '@tiptap/react';
import { t, DOCUMENT_TERMS } from '@editmytex/shared';
import { Popover } from '../../ui';
import { findReference, formattedReference, type CrossRefFormat } from '../numbering';
import { useProjectData } from '../projectStore';
import { CrossRefList } from '../menus/CrossRefList';

/**
 * Chip da referência cruzada, resolvido ao vivo a partir do índice do projeto.
 *
 * Clicar abre o seletor junto do chip para trocar o alvo e o formato
 * ("Seção 3.2" ou "Seção 3.2 – Título atual").
 */
export function CrossRefView({ node, updateAttributes, deleteNode }: NodeViewProps) {
  const numbering = useProjectData((state) => state.numbering);
  const language = useProjectData((state) => state.language);
  const terms = DOCUMENT_TERMS[language];

  const target = typeof node.attrs.target === 'string' ? node.attrs.target : '';
  const format: CrossRefFormat =
    node.attrs.format === 'number-title' ? 'number-title' : 'number';
  const entry = findReference(numbering, target);
  const text = entry ? formattedReference(entry, format, terms) : null;

  return (
    <NodeViewWrapper as="span" className="cross-ref-node" contentEditable={false}>
      <Popover
        ariaLabel={t('Editar referência cruzada')}
        trigger={(props) => (
          <button
            type="button"
            className={text ? 'cross-ref' : 'cross-ref cross-ref--broken'}
            aria-label={text ? t('Abrir referência: {text}', { text }) : t('Referência quebrada')}
            title={text ?? t('Rótulo não encontrado: {target}', { target })}
            onMouseDown={(event) => event.stopPropagation()}
            {...props}
          >
            {text ?? t('referência quebrada')}
          </button>
        )}
      >
        {(close) => (
          <CrossRefList
            numbering={numbering}
            terms={terms}
            initialTarget={target}
            initialFormat={format}
            editing
            onClose={close}
            onDelete={() => {
              close();
              deleteNode();
            }}
            onSelect={(choice) => {
              updateAttributes({ target: choice.target, format: choice.format });
              close();
            }}
          />
        )}
      </Popover>
    </NodeViewWrapper>
  );
}
