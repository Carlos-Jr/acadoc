/**
 * Registro das fontes de comandos da interface.
 *
 * Chamado pela montagem da superfície de comandos. Cada origem substitui o que
 * registrou antes, então a montagem dupla do React não duplica comandos.
 */
import { registerCommands } from '../../commands/registry';
import { createAppCommands, type AppCommandOptions } from './appCommands';
import { createTextCommands } from './textCommands';

export function registerAppCommands(options: AppCommandOptions = {}): () => void {
  // As fontes do editor ("editor") são registradas no próprio módulo de comandos.
  const disposers = [
    registerCommands('app', createAppCommands(options)),
    registerCommands('text', createTextCommands()),
  ];
  return () => {
    for (const dispose of disposers) dispose();
  };
}
