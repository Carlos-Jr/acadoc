import { useState } from 'react';
import type { NodeViewProps } from '@tiptap/react';
import { NodeViewWrapper } from '@tiptap/react';
import { CitationDialog, type CitationValue } from '../../dialogs/CitationDialog';
import { citationDisplay, type CitationMode } from '../../lib/citation';
import { useProjectData } from '../projectStore';
import { t } from '@editmytex/shared';

export function CitationView({ node, updateAttributes, deleteNode }: NodeViewProps) {
  const [dialogOpen, setDialogOpen] = useState(false);
  const entries = useProjectData((state) => state.bibliography);
  const citationStyle = useProjectData((state) => state.citationStyle);
  const citationNumbers = useProjectData((state) => state.citationNumbers);

  const keys = Array.isArray(node.attrs.keys) ? (node.attrs.keys as string[]) : [];
  const mode: CitationMode = node.attrs.mode === 'narrative' ? 'narrative' : 'parenthetical';
  const locator = typeof node.attrs.locator === 'string' ? node.attrs.locator : null;

  const display = citationDisplay(keys, entries, mode, locator, citationStyle, citationNumbers);

  const handleSave = (value: CitationValue) => {
    updateAttributes({ keys: value.keys, mode: value.mode, locator: value.locator });
    setDialogOpen(false);
  };

  return (
    <NodeViewWrapper as="span" className="citation-node" contentEditable={false}>
      <button
        type="button"
        className={[
          'citation-chip',
          mode === 'narrative' ? 'citation-chip--narrative' : '',
          display.missingKeys.length > 0 ? 'citation-chip--warning' : '',
        ]
          .filter(Boolean)
          .join(' ')}
        aria-label={t('Editar citação')}
        title={
          display.missingKeys.length > 0
            ? t('Referência não encontrada na bibliografia: {0}', { 0: display.missingKeys.join(', ') })
            : t('Clique para editar a citação')
        }
        onMouseDown={(event) => event.stopPropagation()}
        onClick={() => setDialogOpen(true)}
      >
        {display.text || t('citação')}
      </button>
      <CitationDialog
        open={dialogOpen}
        mode="edit"
        entries={entries}
        citationStyle={citationStyle}
        citationNumbers={citationNumbers}
        initialKeys={keys}
        initialCitationMode={mode}
        initialLocator={locator}
        onClose={() => setDialogOpen(false)}
        onSubmit={handleSave}
        onDelete={() => deleteNode()}
      />
    </NodeViewWrapper>
  );
}
