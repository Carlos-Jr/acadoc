import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  BookMarked,
  BookOpen,
  Focus,
  Hash,
  Heading1,
  Heading2,
  Heading3,
  List,
  ListOrdered,
  Minus,
  Quote,
  Sigma,
  Sparkles,
  SquareFunction,
  StickyNote,
  Table2,
  Image as ImageIcon,
} from 'lucide-react';
import { FloatingMenu } from './FloatingMenu';
import { documentRect } from './anchor';
import {
  groupSlashMatches,
  type SlashCommandId,
  type SlashMatch,
} from './slashCommands';
import type { Editor } from '@tiptap/core';
import { exitSuggestion } from '@tiptap/suggestion';
import { slashSuggestionKey } from './suggestionKeys';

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

const ICONS: Record<SlashCommandId, ReactNode> = {
  heading1: <Heading1 size={18} />,
  heading2: <Heading2 size={18} />,
  heading3: <Heading3 size={18} />,
  bulletList: <List size={18} />,
  orderedList: <ListOrdered size={18} />,
  blockquote: <Quote size={18} />,
  table: <Table2 size={18} />,
  figure: <ImageIcon size={18} />,
  equation: <Sigma size={18} />,
  inlineEquation: <SquareFunction size={18} />,
  citation: <BookMarked size={18} />,
  crossref: <BookOpen size={18} />,
  footnote: <StickyNote size={18} />,
  separator: <Minus size={18} />,
  acronym: <Hash size={18} />,
  assistant: <Sparkles size={18} />,
  focus: <Focus size={18} />,
};

/** Destaca as letras do rótulo que casam com a busca. */
function HighlightedLabel({ label, indices }: { label: string; indices: number[] }) {
  if (indices.length === 0) return <>{label}</>;
  const marks = new Set(indices);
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

  selectedRef.current = selected;

  useEffect(() => {
    setSelected(0);
  }, [query]);

  useEffect(() => {
    if (selected > items.length - 1) setSelected(0);
  }, [items.length, selected]);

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
      ariaLabel="Inserir elemento"
      role="listbox"
      minWidth={340}
      onClose={() => exitSuggestion(editor.view, slashSuggestionKey)}
    >
      <div className="slash-menu__header">
        <span>Inserir</span>
        {query ? <span className="slash-menu__query">/{query}</span> : null}
      </div>

      {items.length === 0 ? (
        <p className="slash-menu__empty">Nenhum comando encontrado.</p>
      ) : (
        <div className="slash-menu__list">
          {groups.map((group) => (
            <div key={group.group} className="slash-menu__group" role="group" aria-label={group.group}>
              <div className="slash-menu__group-label">{group.group}</div>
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
                      {ICONS[match.command.id]}
                    </span>
                    <span className="slash-menu__text">
                      <span className="slash-menu__label">
                        <HighlightedLabel
                          label={match.command.label}
                          indices={match.indices}
                        />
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
