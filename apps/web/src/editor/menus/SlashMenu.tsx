import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react';
import { FloatingMenu } from './FloatingMenu';
import { documentRect } from './anchor';
import { groupSlashMatches, type SlashMatch } from './slashCommands';
import type { HighlightRange } from '../../commands/search';
import type { Editor } from '@tiptap/core';
import { exitSuggestion } from '@tiptap/suggestion';
import { slashSuggestionKey } from './suggestionKeys';
import { useActiveOptionIntoView } from './useActiveOptionIntoView';
import { t } from '@editmytex/shared';

export interface SlashMenuHandle {
  onKeyDown: (event: KeyboardEvent) => boolean;
}

export interface SlashMenuProps {
  editor: Editor;
  items: SlashMatch[];
  query: string;
  command: (match: SlashMatch) => void;
  clientRect?: (() => DOMRect | null) | null;
}

/** Destaca as letras do rótulo que casam com a busca. */
function HighlightedLabel({ label, ranges }: { label: string; ranges: HighlightRange[] }) {
  if (ranges.length === 0) return <>{label}</>;
  const marks = new Set<number>();
  for (const range of ranges) {
    for (let index = range.start; index < range.end; index += 1) marks.add(index);
  }
  return (
    <>
      {Array.from(label).map((char, index) =>
        marks.has(index) ? (
          <mark key={index} className="slash-menu__match">
            {char}
          </mark>
        ) : (
          <span key={index}>{char}</span>
        ),
      )}
    </>
  );
}

/**
 * Menu de comandos "/" estilo Notion.
 *
 * Mostra ícone, nome, descrição curta, atalho e a categoria de cada comando,
 * com filtro ao digitar. As setas percorrem a lista, Enter/Tab escolhem e Esc
 * fecha (tratado pelo plugin de sugestão).
 */
export const SlashMenu = forwardRef<SlashMenuHandle, SlashMenuProps>(function SlashMenu(
  { editor, items, query, command, clientRect },
  ref,
) {
  const [selected, setSelected] = useState(0);
  const selectedRef = useRef(0);
  const flatRef = useRef<SlashMatch[]>([]);
  const listRef = useRef<HTMLDivElement | null>(null);

  selectedRef.current = selected;

  useEffect(() => {
    setSelected(0);
  }, [query]);

  useEffect(() => {
    if (selected > items.length - 1) setSelected(0);
  }, [items.length, selected]);

  useActiveOptionIntoView(listRef, selected);

  const groups = useMemo(() => groupSlashMatches(items), [items]);
  const flat = useMemo(() => groups.flatMap((group) => group.items), [groups]);
  flatRef.current = flat;

  const choose = (index: number) => {
    const match = flatRef.current[index];
    if (match) command(match);
  };

  useImperativeHandle(ref, () => ({
    onKeyDown: (event: KeyboardEvent) => {
      const count = flatRef.current.length;
      if (event.key === 'ArrowDown') {
        if (count === 0) return false;
        setSelected((current) => (current + 1) % count);
        return true;
      }
      if (event.key === 'ArrowUp') {
        if (count === 0) return false;
        setSelected((current) => (current - 1 + count) % count);
        return true;
      }
      if (event.key === 'Enter' || event.key === 'Tab') {
        if (count === 0) return false;
        choose(selectedRef.current);
        return true;
      }
      return false;
    },
  }));

  const anchor = () => {
    const cursor = documentRect(editor, editor.state.selection.from);
    if (cursor) return cursor;
    return clientRect ? clientRect() : null;
  };

  let flatIndex = -1;

  return (
    <FloatingMenu
      anchor={anchor}
      className="slash-menu"
      ariaLabel={t('Inserir elemento')}
      role="listbox"
      minWidth={340}
      scrollTarget={editor.view.dom}
      onClose={() => exitSuggestion(editor.view, slashSuggestionKey)}
    >
      <div className="slash-menu__header">
        <span>{t('Inserir')}</span>
        {query ? <span className="slash-menu__query">/{query}</span> : null}
      </div>

      {items.length === 0 ? (
        <p className="slash-menu__empty">{t('Nenhum comando encontrado.')}</p>
      ) : (
        <div className="slash-menu__list" ref={listRef}>
          {groups.map((group) => (
            <div
              key={group.group}
              className="slash-menu__group"
              role="group"
              aria-label={group.group}
            >
              {/* O cabeçalho do menu já diz "Inserir": repetir no grupo é ruído. */}
              {group.group !== 'Inserir' ? (
                <div className="slash-menu__group-label">{group.group}</div>
              ) : null}
              {group.items.map((match) => {
                flatIndex += 1;
                const index = flatIndex;
                const active = index === selected;
                return (
                  <button
                    key={match.command.id}
                    type="button"
                    role="option"
                    aria-selected={active}
                    className={['slash-menu__item', active ? 'slash-menu__item--active' : '']
                      .filter(Boolean)
                      .join(' ')}
                    onMouseEnter={() => setSelected(index)}
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => command(match)}
                  >
                    <span className="slash-menu__icon" aria-hidden="true">
                      {match.command.icon ? <match.command.icon size={18} /> : null}
                    </span>
                    <span className="slash-menu__text">
                      <span className="slash-menu__label">
                        <HighlightedLabel label={match.command.title} ranges={match.ranges} />
                      </span>
                      <span className="slash-menu__description">{match.command.description}</span>
                    </span>
                    {match.command.shortcut ? (
                      <kbd className="slash-menu__shortcut">{match.command.shortcut}</kbd>
                    ) : null}
                  </button>
                );
              })}
            </div>
          ))}
        </div>
      )}
    </FloatingMenu>
  );
});
