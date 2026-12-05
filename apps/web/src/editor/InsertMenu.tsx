/**
 * Inserção de elementos acadêmicos na barra de ferramentas.
 *
 * Quatro elementos têm botão próprio na barra (figura, tabela, quadro e
 * equação); o botão "+" guarda o restante. Os dois caminhos leem o registro
 * único de comandos: o menu da barra, o menu "/" do texto e a paleta mostram
 * os mesmos elementos, com o mesmo nome e a mesma descrição — e executam a
 * mesma ação.
 */
import { useMemo } from 'react';
import type { Editor } from '@tiptap/core';
import { Plus } from 'lucide-react';
import { EMPTY_COMMAND_CONTEXT, useCommandRegistry } from '../commands/registry';
import type { Command, CommandContext } from '../commands/types';
import { Menu, Popover } from '../ui';
import { t } from '@editmytex/shared';

/**
 * Nome acessível de cada item: preserva os rótulos que os botões da barra
 * tinham antes de virarem menu (ex.: "Inserir equação").
 */
const ACCESSIBLE_NAMES: Record<string, string> = {
  figure: t('Inserir figura'),
  table: t('Inserir tabela'),
  chart: t('Inserir quadro'),
  equation: t('Inserir equação'),
  inlineEquation: t('Inserir equação em linha'),
  citation: t('Inserir citação'),
  crossref: t('Referência cruzada'),
  footnote: t('Inserir nota de rodapé'),
  acronym: t('Inserir sigla'),
  separator: t('Inserir separador'),
  codeBlock: t('Inserir bloco de código'),
};

export function insertAriaLabel(id: string): string {
  return ACCESSIBLE_NAMES[id] ?? t('Inserir {id}', { id });
}

/**
 * Elementos com botão próprio na barra, na ordem em que aparecem.
 * Eles não se repetem no menu "+".
 */
export const INSERT_SHORTCUT_IDS = ['figure', 'table', 'chart', 'equation'] as const;

export type InsertShortcutId = (typeof INSERT_SHORTCUT_IDS)[number];

/**
 * Folga (px) que precisa sobrar para os quatro atalhos voltarem depois de
 * recolhidos.
 *
 * A decisão compara a largura real dos itens com o espaço disponível (ver
 * `shouldShowInsertShortcuts`). Como recolher libera espaço, uma histerese
 * evita o vaivém quando a barra para exatamente na medida: para sair, basta
 * deixar de caber; para voltar, é preciso caber com esta folga.
 */
export const INSERT_SHORTCUTS_HYSTERESIS = 16;

export interface InsertShortcutsFit {
  /** Os quatro atalhos estão visíveis agora. */
  shown: boolean;
  /** Largura livre para o conteúdo da barra (já sem o preenchimento lateral). */
  availableWidth: number;
  /** Largura ocupada pelos demais itens da barra, sem os quatro atalhos. */
  fixedWidth: number;
  /** Largura que os quatro atalhos acrescentam, com o espaço entre os itens. */
  shortcutsWidth: number;
}

/**
 * Decide se os quatro atalhos de inserção cabem na barra.
 *
 * Com os atalhos visíveis, eles só recolhem quando a largura necessária passa
 * do espaço disponível; recolhidos, só voltam quando sobra a folga da
 * histerese. Sem medida (largura zero, antes do primeiro cálculo), o estado
 * atual é mantido.
 */
export function shouldShowInsertShortcuts(
  fit: InsertShortcutsFit,
  hysteresis = INSERT_SHORTCUTS_HYSTERESIS,
): boolean {
  const { shown, availableWidth, fixedWidth, shortcutsWidth } = fit;
  if (availableWidth <= 0) return shown;

  const required = fixedWidth + shortcutsWidth;
  return shown ? availableWidth >= required : availableWidth >= required + hysteresis;
}

/** Contexto dos comandos: o mesmo publicado pela página, com o editor aberto. */
function useInsertContext(editor: Editor): CommandContext {
  return useMemo(() => ({ ...EMPTY_COMMAND_CONTEXT, editor }), [editor]);
}

/** Executa o comando do registro e ignora rejeições: o erro já aparece na interface. */
export function runInsertCommand(command: Command, context: CommandContext): void {
  void Promise.resolve(command.run(context)).catch(() => undefined);
}

/** Dica do botão de ícone: nome do elemento e, quando existe, o atalho. */
function insertTooltip(command: Command): string {
  return command.shortcut ? `${command.title} (${command.shortcut})` : command.title;
}

export interface InsertShortcutsProps {
  editor: Editor;
}

/**
 * Botões diretos de figura, tabela, quadro e equação.
 *
 * Cada botão executa exatamente o comando do registro que o menu e a paleta
 * usam. Quando o comando não está disponível no contexto (editor somente
 * leitura, por exemplo), o botão aparece desabilitado — a posição na barra não
 * muda e o usuário vê que o recurso existe.
 */
export function InsertShortcuts({ editor }: InsertShortcutsProps) {
  const context = useInsertContext(editor);
  // `null` resolve o registro sem filtrar a disponibilidade: assim os quatro
  // botões continuam no lugar, desabilitados, quando não podem ser usados.
  const commands = useCommandRegistry(null);
  const byId = new Map(
    commands
      .filter((command) => command.group === 'Inserir')
      .map((command) => [command.id, command]),
  );

  return (
    <div className="toolbar__insert-group" role="group" aria-label={t('Inserir elemento acadêmico')}>
      {INSERT_SHORTCUT_IDS.map((id) => {
        const command = byId.get(id);
        if (!command) return null;
        const Icon = command.icon;
        const disabled = command.isAvailable ? !command.isAvailable(context) : false;
        return (
          <button
            key={id}
            type="button"
            className="toolbar__button"
            aria-label={insertAriaLabel(id)}
            title={insertTooltip(command)}
            disabled={disabled}
            onClick={() => runInsertCommand(command, context)}
          >
            {Icon ? <Icon size={18} /> : null}
          </button>
        );
      })}
    </div>
  );
}

export interface InsertMenuProps {
  editor: Editor;
  /**
   * Em barras estreitas os atalhos recolhem para dentro do menu. O menu continua
   * sendo a única lista de inserção, sem duplicar itens.
   */
  compact?: boolean;
}

/** Gatilho "+" e o menu com ícone, nome e descrição de cada elemento. */
export function InsertMenu({ editor, compact = false }: InsertMenuProps) {
  const context = useInsertContext(editor);
  const available = useCommandRegistry(context).filter((command) => command.group === 'Inserir');

  const items = useMemo(() => {
    const shortcuts = INSERT_SHORTCUT_IDS.map((id) =>
      available.find((command) => command.id === id),
    ).filter((command): command is Command => command !== undefined);
    const rest = available.filter(
      (command) => !(INSERT_SHORTCUT_IDS as readonly string[]).includes(command.id),
    );
    return compact ? [...shortcuts, ...rest] : rest;
  }, [available, compact]);

  return (
    <Popover
      ariaLabel={t('Mais inserções')}
      trigger={(props) => (
        <button
          type="button"
          className="toolbar__button"
          aria-label={t('Mais inserções')}
          title={t('Mais inserções')}
          {...props}
        >
          <Plus size={18} />
        </button>
      )}
    >
      {(close) => (
        <Menu
          label={compact ? t('Inserir') : t('Mais inserções')}
          className="menu--rich"
        >
          {items.length === 0 ? (
            <p className="menu__caption">{t('Nenhum elemento disponível neste capítulo.')}</p>
          ) : null}
          {items.map((command) => {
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
                  runInsertCommand(command, context);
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
