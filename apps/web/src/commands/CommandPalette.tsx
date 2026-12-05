/**
 * Paleta de comandos (Ctrl+K) — o caminho para qualquer ação do editMytex.
 *
 * A lista vem do registro único (`commands/registry.ts`): o editor registra os
 * comandos de inserir e formatar, o aplicativo registra os seus. A busca é
 * síncrona e local, então digitar nunca trava, e o contexto (seleção, capítulo,
 * projeto) ajusta a ordem dos grupos.
 */
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { Search } from 'lucide-react';
import { searchCommandSections, type HighlightRange } from './search';
import type { Command } from './types';
import {
  EMPTY_COMMAND_CONTEXT,
  readRecentCommands,
  recordCommandUse,
  useCommandContext,
  useCommandRegistry,
} from './registry';
import './command-palette.css';
import { t } from '@editmytex/shared';

/** Só a paleta montada por último responde ao atalho e ao evento global. */
let activeOwner: symbol | null = null;

const MAX_RESULTS = 50;

export interface CommandPaletteProps {
  /** Usuário dono do histórico de comandos recentes. */
  userId?: string | null;
}

/** Destaca no texto os trechos que casaram com a busca. */
function Highlighted({ text, ranges }: { text: string; ranges: HighlightRange[] }) {
  if (ranges.length === 0) return <>{text}</>;
  const parts: ReactNode[] = [];
  let cursor = 0;
  for (const range of ranges) {
    const start = Math.max(cursor, range.start);
    const end = Math.max(start, range.end);
    if (start > cursor) {
      parts.push(<span key={`text-${cursor}`}>{text.slice(cursor, start)}</span>);
    }
    if (end > start) {
      parts.push(
        <mark key={`match-${start}`} className="command-palette__match">
          {text.slice(start, end)}
        </mark>,
      );
    }
    cursor = end;
  }
  if (cursor < text.length) {
    parts.push(<span key={`text-${cursor}`}>{text.slice(cursor)}</span>);
  }
  return <>{parts}</>;
}

const isPaletteShortcut = (event: KeyboardEvent): boolean => {
  const modifier = event.ctrlKey || event.metaKey;
  if (!modifier || event.altKey) return false;
  const key = event.key.toLowerCase();
  return key === 'k' || (event.shiftKey && key === 'p');
};

export function CommandPalette({ userId = null }: CommandPaletteProps = {}) {
  const ownerRef = useRef<symbol>(Symbol('paleta de comandos'));
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState(0);
  const [recent, setRecent] = useState<string[]>(() => readRecentCommands(userId));
  const inputRef = useRef<HTMLInputElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);
  const previousFocus = useRef<HTMLElement | null>(null);
  /** Um comando pode pedir a própria paleta ("Buscar comando"): ela não fecha. */
  const reopenedByCommand = useRef(false);

  // Fora da página do editor não há contexto publicado: a paleta continua
  // abrindo, com os comandos de aplicativo disponíveis.
  const published = useCommandContext();
  const context = published ?? EMPTY_COMMAND_CONTEXT;
  const commands = useCommandRegistry(context);

  const sections = useMemo(
    () =>
      searchCommandSections(commands, query, {
        context: published,
        recent,
        limit: MAX_RESULTS,
      }),
    [commands, query, published, recent],
  );
  const results = useMemo(() => sections.flatMap((section) => section.items), [sections]);

  useEffect(() => {
    if (selected > results.length - 1) setSelected(0);
  }, [results.length, selected]);

  // Foco no campo assim que a paleta abre.
  useEffect(() => {
    if (!open) return;
    inputRef.current?.focus();
  }, [open]);

  // Mantém o item escolhido visível dentro da lista rolável.
  useEffect(() => {
    if (!open) return;
    const list = listRef.current;
    const active = list?.querySelector<HTMLElement>('[aria-selected="true"]');
    if (active && typeof active.scrollIntoView === 'function') {
      active.scrollIntoView({ block: 'nearest' });
    }
  }, [open, selected, results.length]);

  /** Devolve o foco ao texto depois de fechar a paleta. */
  const restoreFocus = useCallback(() => {
    const editor = context.editor;
    const fallback = previousFocus.current;
    window.setTimeout(() => {
      // Uma janela aberta pelo comando (equação, citação…) assume o foco.
      if (document.querySelector('[role="dialog"]')) return;
      if (editor && !editor.isDestroyed) {
        try {
          editor.commands.focus();
          return;
        } catch {
          // Editor já desmontado: cai no foco anterior.
        }
      }
      fallback?.focus();
    }, 0);
  }, [context]);

  const openPalette = useCallback(
    (initialQuery = '') => {
      previousFocus.current =
        document.activeElement instanceof HTMLElement ? document.activeElement : null;
      setQuery(initialQuery);
      setSelected(0);
      setRecent(readRecentCommands(userId));
      setOpen(true);
    },
    [userId],
  );

  const closePalette = useCallback(() => {
    setOpen(false);
    setQuery('');
    setSelected(0);
    restoreFocus();
  }, [restoreFocus]);

  const execute = useCallback(
    (command: Command) => {
      setRecent(recordCommandUse(command.id, userId));
      reopenedByCommand.current = false;
      try {
        void Promise.resolve(command.run(context)).catch(() => undefined);
      } catch {
        // O comando é responsável por avisar o usuário do seu próprio erro.
      }
      if (reopenedByCommand.current) {
        // O comando pediu a paleta de novo (ex.: "Buscar comando": fica aberta).
        setQuery('');
        setSelected(0);
        inputRef.current?.focus();
        return;
      }
      setOpen(false);
      setQuery('');
      setSelected(0);
      restoreFocus();
    },
    [context, restoreFocus, userId],
  );

  // Refs com o estado mais recente: os ouvintes globais são registrados uma vez.
  const stateRef = useRef({ open, openPalette, closePalette, setQuery });
  stateRef.current = { open, openPalette, closePalette, setQuery };

  useEffect(() => {
    const owner = ownerRef.current;
    activeOwner = owner;
    const isOwner = () => activeOwner === owner;

    const onKeyDown = (event: KeyboardEvent) => {
      if (!isOwner() || !isPaletteShortcut(event)) return;
      event.preventDefault();
      if (stateRef.current.open) stateRef.current.closePalette();
      else stateRef.current.openPalette();
    };

    const onOpenPalette = (event: Event) => {
      if (!isOwner()) return;
      const detail = (event as CustomEvent<{ query?: string }>).detail;
      const initialQuery = typeof detail?.query === 'string' ? detail.query : '';
      if (stateRef.current.open) {
        reopenedByCommand.current = true;
        stateRef.current.setQuery(initialQuery);
        inputRef.current?.focus();
        return;
      }
      stateRef.current.openPalette(initialQuery);
    };

    window.addEventListener('keydown', onKeyDown);
    // Botão "Buscar comando" da barra e qualquer outro ponto da interface.
    window.addEventListener('editmytex:open-palette', onOpenPalette);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('editmytex:open-palette', onOpenPalette);
      if (activeOwner === owner) activeOwner = null;
    };
  }, []);

  const move = (delta: number) => {
    if (results.length === 0) return;
    setSelected((current) => (current + delta + results.length) % results.length);
  };

  const onInputKeyDown = (event: ReactKeyboardEvent<HTMLInputElement>) => {
    switch (event.key) {
      case 'ArrowDown':
        event.preventDefault();
        move(1);
        break;
      case 'ArrowUp':
        event.preventDefault();
        move(-1);
        break;
      case 'Tab':
        event.preventDefault();
        move(event.shiftKey ? -1 : 1);
        break;
      case 'Enter': {
        event.preventDefault();
        const chosen = results[selected];
        if (chosen) execute(chosen.command);
        break;
      }
      case 'Escape':
        event.preventDefault();
        event.stopPropagation();
        closePalette();
        break;
      default:
        break;
    }
  };

  if (!open) return null;

  let flatIndex = -1;

  return createPortal(
    <div
      className="command-palette-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) closePalette();
      }}
    >
      <div
        className="command-palette"
        role="dialog"
        aria-modal="true"
        aria-label={t('Paleta de comandos')}
      >
        <div className="command-palette__field">
          <Search size={18} className="command-palette__search-icon" aria-hidden="true" />
          <input
            ref={inputRef}
            className="command-palette__input"
            type="text"
            role="combobox"
            aria-label={t('Buscar comando')}
            aria-autocomplete="list"
            aria-expanded="true"
            aria-controls="command-palette-list"
            aria-activedescendant={
              results.length > 0 ? `command-palette-option-${selected}` : undefined
            }
            placeholder={t('Buscar comando, capítulo, figura…')}
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setSelected(0);
            }}
            onKeyDown={onInputKeyDown}
            autoComplete="off"
            spellCheck={false}
          />
          <kbd className="command-palette__hint">{t('Esc')}</kbd>
        </div>

        <div
          ref={listRef}
          id="command-palette-list"
          className="command-palette__body"
          role="listbox"
          aria-label={t('Comandos')}
        >
          {results.length === 0 ? (
            <p className="command-palette__empty">
              {query.trim()
                ? t('Nenhum comando encontrado para “{0}”.', { 0: query.trim() })
                : t('Nenhum comando disponível aqui.')}
            </p>
          ) : (
            sections.map((section) => (
              <div
                key={section.title}
                className="command-palette__section"
                role="group"
                aria-label={section.title}
              >
                <div className="command-palette__section-title" aria-hidden="true">
                  {section.title}
                </div>
                {section.items.map((item) => {
                  flatIndex += 1;
                  const index = flatIndex;
                  const active = index === selected;
                  const Icon = item.command.icon;
                  return (
                    <button
                      key={item.command.id}
                      type="button"
                      id={`command-palette-option-${index}`}
                      role="option"
                      aria-selected={active}
                      className={[
                        'command-palette__item',
                        active ? 'command-palette__item--active' : '',
                      ]
                        .filter(Boolean)
                        .join(' ')}
                      onMouseMove={() => {
                        if (!active) setSelected(index);
                      }}
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={() => execute(item.command)}
                    >
                      <span className="command-palette__icon" aria-hidden="true">
                        {Icon ? <Icon size={17} /> : null}
                      </span>
                      <span className="command-palette__text">
                        <span className="command-palette__title">
                          <Highlighted text={item.command.title} ranges={item.titleRanges} />
                        </span>
                        {item.command.description ? (
                          <span className="command-palette__description">
                            <Highlighted
                              text={item.command.description}
                              ranges={item.descriptionRanges}
                            />
                          </span>
                        ) : null}
                      </span>
                      {item.command.shortcut ? (
                        <kbd className="command-palette__shortcut">{item.command.shortcut}</kbd>
                      ) : null}
                    </button>
                  );
                })}
              </div>
            ))
          )}
        </div>

        <div className="command-palette__footer" aria-hidden="true">
          <span>
            <kbd>↑</kbd> <kbd>↓</kbd> {t('navegar')}
          </span>
          <span>
            <kbd>Enter</kbd> {t('executar')}
          </span>
          <span>
            <kbd>/</kbd> {t('inserir')} <kbd>#</kbd> {t('ir para')} <kbd>&gt;</kbd> {t('ações')}
          </span>
        </div>
      </div>
    </div>,
    document.body,
  );
}
