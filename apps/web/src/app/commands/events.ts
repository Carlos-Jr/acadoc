/**
 * Evento único para abrir a paleta de comandos.
 *
 * A paleta é montada uma vez no aplicativo; qualquer ponto da interface (a
 * barra de ferramentas, o cabeçalho, um atalho) pede a abertura pelo mesmo
 * evento. Assim nenhum componente precisa conhecer a implementação da paleta.
 */
export const OPEN_PALETTE_EVENT = 'editmytex:open-palette';

export function openCommandPalette(): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(OPEN_PALETTE_EVENT));
}
