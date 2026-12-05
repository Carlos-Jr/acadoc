import type { Editor } from '@tiptap/core';
import { Hash, X } from 'lucide-react';
import { useEditorMenu } from '../menus/editorMenuStore';
import { FloatingMenu } from '../menus/FloatingMenu';
import { anchorAt } from '../menus/anchor';
import { acceptAcronymSuggestion } from '../hooks/useEditorEvents';
import { t } from '@editmytex/shared';

/**
 * Sugestão discreta ("Converter em sigla") quando o autor digita uma sigla já
 * cadastrada no projeto. Não interrompe a escrita: some ao continuar o texto.
 */
export function AcronymSuggestionPill({ editor }: { editor: Editor }) {
  const suggestion = useEditorMenu((state) => state.acronymSuggestion);
  const setSuggestion = useEditorMenu((state) => state.setAcronymSuggestion);

  if (!suggestion) return null;

  return (
    <FloatingMenu
      anchor={anchorAt(editor, suggestion.to)}
      placement="top-start"
      role="dialog"
      ariaLabel={t('Sugestão de sigla')}
      className="acronym-suggestion"
      minWidth={0}
      scrollTarget={editor.view.dom}
    >
      <button
        type="button"
        className="acronym-suggestion__action"
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => acceptAcronymSuggestion(editor, suggestion)}
      >
        <Hash size={13} aria-hidden="true" />
        {t('Converter em sigla:')} {suggestion.acronym.key}
      </button>
      <button
        type="button"
        className="acronym-suggestion__dismiss"
        aria-label={t('Dispensar sugestão de sigla')}
        onClick={() => setSuggestion(null)}
      >
        <X size={13} />
      </button>
    </FloatingMenu>
  );
}
