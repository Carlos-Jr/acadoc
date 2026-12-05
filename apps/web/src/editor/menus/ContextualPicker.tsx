import type { Editor } from '@tiptap/core';
import { t, DOCUMENT_TERMS } from '@editmytex/shared';
import { FloatingMenu } from './FloatingMenu';
import { CitationList } from './CitationList';
import { CrossRefList } from './CrossRefList';
import { AcronymList } from './AcronymList';
import { ImagePicker } from './ImagePicker';
import { InlineEquationPicker } from './InlineEquationPicker';
import { useEditorMenu } from './editorMenuStore';
import { useProjectData } from '../projectStore';
import { insertAcronym, insertCitation, insertCrossRef, insertEquation, insertFigure } from '../insert';
import { useUploadImage } from '../../api/hooks';

export interface ContextualPickerProps {
  editor: Editor;
  projectId: string;
}

/**
 * Seletor contextual flutuante (citação, referência cruzada, sigla, figura e
 * equação em linha) aberto a partir do menu "/" ou da barra de ferramentas.
 *
 * Fica sempre junto ao cursor — nunca um modal no centro da tela.
 */
export function ContextualPicker({ editor, projectId }: ContextualPickerProps) {
  const picker = useEditorMenu((state) => state.picker);
  const closePicker = useEditorMenu((state) => state.closePicker);
  const numbering = useProjectData((state) => state.numbering);
  const language = useProjectData((state) => state.language);
  const entries = useProjectData((state) => state.bibliography);
  const citationStyle = useProjectData((state) => state.citationStyle);
  const citationNumbers = useProjectData((state) => state.citationNumbers);
  const acronyms = useProjectData((state) => state.acronyms);
  const images = useProjectData((state) => state.images);
  const upload = useUploadImage(projectId);

  if (!picker) return null;

  const terms = DOCUMENT_TERMS[language];

  return (
    <FloatingMenu
      anchor={picker.anchor}
      onClose={closePicker}
      ariaLabel={t('Seletor')}
      role="dialog"
      className="contextual-picker"
      minWidth={360}
      scrollTarget={editor.view.dom}
    >
      {picker.kind === 'citation' ? (
        <CitationList
          entries={entries}
          citationStyle={citationStyle}
          citationNumbers={citationNumbers}
          searchable
          onClose={closePicker}
          onSelect={(choice) => {
            insertCitation(editor, { ...choice, locator: choice.locator ?? null });
            closePicker();
          }}
        />
      ) : null}

      {picker.kind === 'crossref' ? (
        <CrossRefList
          numbering={numbering}
          terms={terms}
          onClose={closePicker}
          onSelect={(choice) => {
            insertCrossRef(editor, choice.target, choice.format);
            closePicker();
          }}
        />
      ) : null}

      {picker.kind === 'acronym' ? (
        <AcronymList
          acronyms={acronyms}
          onClose={closePicker}
          onSelect={(acronym) => {
            insertAcronym(editor, acronym.key);
            closePicker();
          }}
        />
      ) : null}

      {picker.kind === 'figure' ? (
        <ImagePicker
          projectId={projectId}
          images={images}
          uploading={upload.isPending}
          onClose={closePicker}
          onSelect={(image) => {
            insertFigure(editor, image);
            closePicker();
          }}
          onUpload={(file) => {
            upload.mutate(file, {
              onSuccess: (image) => {
                insertFigure(editor, image);
                closePicker();
              },
            });
          }}
        />
      ) : null}

      {picker.kind === 'inlineEquation' ? (
        <InlineEquationPicker
          onClose={closePicker}
          onInsert={(latex) => {
            insertEquation(editor, { latex, label: null }, true);
            closePicker();
          }}
        />
      ) : null}
    </FloatingMenu>
  );
}
