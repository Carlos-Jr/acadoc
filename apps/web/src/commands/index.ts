/**
 * Lista única de comandos do editMytex (docs/UX-PRINCIPIOS.md, regra 3).
 *
 * Importar este módulo já deixa a fonte "editor" registrada; as demais partes
 * da interface registram a sua com `registerCommands`.
 */
export * from './types';
export * from './registry';
export * from './search';
export { CommandPalette, type CommandPaletteProps } from './CommandPalette';
export { EDITOR_COMMANDS } from './editorCommands';
