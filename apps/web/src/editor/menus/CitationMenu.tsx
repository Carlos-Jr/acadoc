import { forwardRef, useImperativeHandle, useRef } from 'react';
import { exitSuggestion, type SuggestionProps } from '@tiptap/suggestion';
import { FloatingMenu } from './FloatingMenu';
import { documentRect } from './anchor';
import { CitationList, type CitationChoice, type CitationListHandle } from './CitationList';
import { useProjectData } from '../projectStore';
import { citationSuggestionKey } from './suggestionKeys';
import { t } from '@editmytex/shared';

export interface SuggestionHandle {
  onKeyDown: (event: KeyboardEvent) => boolean;
}

export interface CitationMenuProps
  extends Pick<SuggestionProps<unknown, CitationChoice>, 'editor' | 'query' | 'clientRect' | 'command'> {}

/**
 * Menu do "@" para citar a bibliografia. O texto digitado depois do "@" filtra
 * por autor, título ou ano; Enter cita entre parênteses, Shift+Enter no texto.
 */
export const CitationMenu = forwardRef<SuggestionHandle, CitationMenuProps>(
  function CitationMenu({ editor, query, clientRect, command }, ref) {
    const listRef = useRef<CitationListHandle | null>(null);
    const entries = useProjectData((state) => state.bibliography);
    const citationStyle = useProjectData((state) => state.citationStyle);
    const citationNumbers = useProjectData((state) => state.citationNumbers);

    useImperativeHandle(ref, () => ({
      onKeyDown: (event: KeyboardEvent) => listRef.current?.onKeyDown(event) ?? false,
    }));

    const anchor = () => {
      const cursor = documentRect(editor, editor.state.selection.from);
      if (cursor) return cursor;
      return clientRect?.() ?? null;
    };

    return (
      <FloatingMenu
        anchor={anchor}
        className="citation-menu"
        role="listbox"
        ariaLabel={t('Inserir citação')}
        minWidth={340}
        scrollTarget={editor.view.dom}
        onClose={() => exitSuggestion(editor.view, citationSuggestionKey)}
      >
        <CitationList
          ref={listRef}
          entries={entries}
          citationStyle={citationStyle}
          citationNumbers={citationNumbers}
          query={query}
          onSelect={(choice) => command(choice)}
        />
      </FloatingMenu>
    );
  },
);
