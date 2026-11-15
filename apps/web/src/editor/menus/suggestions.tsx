import type { ComponentType } from 'react';
import { Extension } from '@tiptap/core';
import Suggestion, { type SuggestionProps } from '@tiptap/suggestion';
import { ReactRenderer } from '@tiptap/react';
import { insertCitation } from '../insert';
import { useProjectData } from '../projectStore';
import { CitationMenu, type SuggestionHandle } from './CitationMenu';
import { SlashMenu, type SlashMenuHandle } from './SlashMenu';
import { filterCommands, type SlashMatch } from './slashCommands';
import { runSlashCommand } from './slashActions';
import { useEditorMenu } from './editorMenuStore';
import type { CitationChoice } from './CitationList';
import { citationSuggestionKey, slashSuggestionKey } from './suggestionKeys';

/** Renderiza um menu React junto ao cursor e repassa as teclas a ele. */
function suggestionRenderer<I, S>(Component: ComponentType<never>) {
  return () => {
    let renderer: ReactRenderer | null = null;

    const handle = () =>
      renderer?.ref as (SlashMenuHandle & SuggestionHandle) | null | undefined;

    return {
      onStart: (props: SuggestionProps<I, S>) => {
        renderer = new ReactRenderer(Component as ComponentType, {
          editor: props.editor,
          props: props as unknown as Record<string, unknown>,
        });
        document.body.appendChild(renderer.element);
      },
      onUpdate: (props: SuggestionProps<I, S>) => {
        renderer?.updateProps(props as unknown as Record<string, unknown>);
      },
      onKeyDown: ({ event }: { event: KeyboardEvent }) => handle()?.onKeyDown?.(event) ?? false,
      onExit: () => {
        renderer?.destroy();
        renderer = null;
      },
    };
  };
}

/** Menu "/" com os comandos de escrita. */
export const SlashCommands = Extension.create({
  name: 'slashCommands',

  addProseMirrorPlugins() {
    return [
      Suggestion<SlashMatch, SlashMatch>({
        editor: this.editor,
        pluginKey: slashSuggestionKey,
        char: '/',
        allowedPrefixes: [' '],
        decorationClass: 'slash-query',
        command: ({ editor, range, props }) => {
          runSlashCommand({ editor, range, command: props.command });
        },
        items: ({ query }) =>
          filterCommands(query).filter(
            (match) =>
              match.command.id !== 'assistant' ||
              useEditorMenu.getState().assistantEnabled,
          ),
        render: suggestionRenderer<SlashMatch, SlashMatch>(SlashMenu as ComponentType<never>),
      }),
    ];
  },
});

/** Menu "@" para citar a bibliografia do projeto. */
export const CitationSuggestions = Extension.create({
  name: 'citationSuggestions',

  addProseMirrorPlugins() {
    return [
      Suggestion<unknown, CitationChoice>({
        editor: this.editor,
        pluginKey: citationSuggestionKey,
        char: '@',
        allowedPrefixes: [' ', '(', '['],
        decorationClass: 'citation-query',
        items: () => useProjectData.getState().bibliography,
        command: ({ editor, range, props }) => {
          editor.chain().focus().deleteRange(range).run();
          insertCitation(editor, {
            keys: props.keys,
            mode: props.mode,
            locator: null,
          });
        },
        render: suggestionRenderer<unknown, CitationChoice>(CitationMenu as ComponentType<never>),
      }),
    ];
  },
});
