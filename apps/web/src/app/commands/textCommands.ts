/**
 * Comandos de texto que não estão no conjunto do editor: os que a barra de
 * ferramentas deixou de mostrar (sobrescrito, subscrito) e o atalho de
 * localizar. Continuam acessíveis pela paleta, com o mesmo nome dos atalhos.
 */
import { Highlighter, Palette, Search, Subscript, Superscript } from 'lucide-react';
import type { Command, CommandContext } from '../../commands/types';
import { useEditorMenu } from '../../editor/menus/editorMenuStore';
import { TEXT_COLOR_EVENT, type TextColorMode } from '../TextColorDialog';
import { t } from '@editmytex/shared';

/** Abre o seletor de cor/realce do trecho selecionado. */
function openColorPicker(mode: TextColorMode): (context: CommandContext) => void {
  return (context) => {
    window.dispatchEvent(
      new CustomEvent(TEXT_COLOR_EVENT, { detail: { mode, editor: context.editor } }),
    );
  };
}

const canEdit = (context: CommandContext): boolean =>
  Boolean(context.editor) && context.editor?.isEditable === true;

function chain(context: CommandContext) {
  return context.editor!.chain().focus();
}

const ENTRIES: Array<{
  id: string;
  title: string;
  description: string;
  keywords: string[];
  icon: typeof Search;
  run: (context: CommandContext) => void;
}> = [
  {
    id: 'text.superscript',
    title: t('Sobrescrito'),
    description: t('Sobe o trecho (ex.: expoente).'),
    keywords: ['sobrescrito', 'expoente', 'superscript', t('potência')],
    icon: Superscript,
    run: (context) => chain(context).toggleSuperscript().run(),
  },
  {
    id: 'text.subscript',
    title: t('Subscrito'),
    description: t('Desce o trecho (ex.: índice).'),
    keywords: ['subscrito', t('índice'), 'subscript'],
    icon: Subscript,
    run: (context) => chain(context).toggleSubscript().run(),
  },
  {
    id: 'text.color',
    title: t('Cor do texto'),
    description: t('Pinta o trecho selecionado com uma cor de destaque.'),
    keywords: ['cor', 'texto', 'pintar', 'destaque', 'color'],
    icon: Palette,
    run: openColorPicker('color'),
  },
  {
    id: 'text.highlight',
    title: t('Realce'),
    description: t('Marca o trecho selecionado com marca-texto.'),
    keywords: ['realce', 'marca-texto', 'grifo', 'highlight'],
    icon: Highlighter,
    run: openColorPicker('highlight'),
  },
  {
    id: 'text.find',
    title: t('Localizar e substituir'),
    description: t('Procura um trecho no capítulo aberto.'),
    keywords: ['localizar', 'buscar', 'procurar', 'substituir', 'find', 'replace'],
    icon: Search,
    run: () => useEditorMenu.getState().setFindMode('find'),
  },
];

export function createTextCommands(): Command[] {
  return ENTRIES.map((entry) => ({
    id: entry.id,
    title: entry.title,
    description: entry.description,
    group: 'Formatar' as const,
    keywords: entry.keywords,
    icon: entry.icon,
    isAvailable: canEdit,
    run: entry.run,
  }));
}
