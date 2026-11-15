/**
 * Menu "+ Inserir" da barra de ferramentas.
 *
 * A lista vem do registro único de comandos: o grupo "Inserir" (figura,
 * tabela, equação, equação em linha, citação, referência cruzada, nota de
 * rodapé, sigla…). Assim o menu da barra, o menu "/" do texto e a paleta
 * mostram os mesmos elementos, com o mesmo nome e a mesma descrição.
 */
import { useMemo } from 'react';
import type { Editor } from '@tiptap/core';
import { ChevronDown, Plus } from 'lucide-react';
import { EMPTY_COMMAND_CONTEXT, useCommandRegistry } from '../commands/registry';
import type { Command } from '../commands/types';
import { Menu, Popover } from '../ui';

/**
 * Nome acessível de cada item: preserva os rótulos que os botões da barra
 * tinham antes de virarem menu (ex.: "Inserir equação").
 */
const ACCESSIBLE_NAMES: Record<string, string> = {
  figure: 'Inserir figura',
  table: 'Inserir tabela',
  chart: 'Inserir quadro',
  equation: 'Inserir equação',
  inlineEquation: 'Inserir equação em linha',
  citation: 'Inserir citação',
  crossref: 'Referência cruzada',
  footnote: 'Inserir nota de rodapé',
  acronym: 'Inserir sigla',
  separator: 'Inserir separador',
};

export function insertAriaLabel(id: string): string {
  return ACCESSIBLE_NAMES[id] ?? `Inserir ${id}`;
}

export interface InsertMenuProps {
  editor: Editor;
}

/** Gatilho "+ Inserir" e o menu com ícone, nome e descrição de cada elemento. */
export function InsertMenu({ editor }: InsertMenuProps) {
  const context = useMemo(
    () => ({ ...EMPTY_COMMAND_CONTEXT, editor }),
    [editor],
  );
  const commands = useCommandRegistry(context).filter((command) => command.group === 'Inserir');

  const run = (command: Command) => {
    void Promise.resolve(command.run(context)).catch(() => undefined);
  };

  return (
    <Popover
      ariaLabel="Inserir"
      trigger={(props) => (
        <button
          type="button"
          className="toolbar__insert"
          aria-label="Inserir"
          title="Inserir elemento acadêmico"
          {...props}
        >
          <Plus size={17} />
          <span className="toolbar__insert-label">Inserir</span>
          <ChevronDown size={12} />
        </button>
      )}
    >
      {(close) => (
        <Menu label="Inserir" className="menu--rich">
          {commands.length === 0 ? (
            <p className="menu__caption">Nenhum elemento disponível neste capítulo.</p>
          ) : null}
          {commands.map((command) => {
            const Icon = command.icon;
            return (
              <button
                key={command.id}
                type="button"
                role="menuitem"
                className="menu__item menu__item--rich"
                aria-label={insertAriaLabel(command.id)}
                title={command.description}
                onClick={() => {
                  close();
                  run(command);
                }}
              >
                <span className="menu__icon">{Icon ? <Icon size={16} /> : null}</span>
                <span className="menu__stack">
                  <span className="menu__label">{command.title}</span>
                  {command.description ? (
                    <span className="menu__description">{command.description}</span>
                  ) : null}
                </span>
                {command.shortcut ? <kbd className="menu__shortcut">{command.shortcut}</kbd> : null}
              </button>
            );
          })}
        </Menu>
      )}
    </Popover>
  );
}
