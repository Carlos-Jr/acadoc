import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  EMPTY_COMMAND_CONTEXT,
  clearRecentCommands,
  getCommandContext,
  readRecentCommands,
  recordCommandUse,
  registerCommands,
  resolveCommands,
  setCommandContext,
} from '../src/commands/registry';
import type { Command, CommandContext } from '../src/commands/types';

function command(id: string, extra: Partial<Command> = {}): Command {
  return { id, title: id, group: 'Documento', run: () => undefined, ...extra };
}

const disposers: Array<() => void> = [];

function register(sourceId: string, source: Command[] | ((context: CommandContext) => Command[])) {
  const dispose = registerCommands(sourceId, source);
  disposers.push(dispose);
  return dispose;
}

beforeEach(() => {
  setCommandContext(null);
  clearRecentCommands('teste');
});

afterEach(() => {
  while (disposers.length > 0) disposers.pop()?.();
  setCommandContext(null);
  clearRecentCommands('teste');
});

describe('registro de comandos', () => {
  it('junta as fontes registradas e descarta ao desmontar', () => {
    register('teste-a', [command('a')]);
    const dispose = register('teste-b', [command('b')]);

    expect(resolveCommands(EMPTY_COMMAND_CONTEXT).map((item) => item.id)).toEqual(
      expect.arrayContaining(['a', 'b']),
    );

    dispose();
    expect(resolveCommands(EMPTY_COMMAND_CONTEXT).map((item) => item.id)).not.toContain('b');
  });

  it('a mesma origem substitui a fonte anterior (montagem dupla do React)', () => {
    register('teste-a', [command('a')]);
    register('teste-a', [command('a2')]);

    const ids = resolveCommands(EMPTY_COMMAND_CONTEXT).map((item) => item.id);
    expect(ids).toContain('a2');
    expect(ids).not.toContain('a');
  });

  it('o mesmo identificador é definido pela última fonte', () => {
    register('teste-a', [command('duplicado', { title: 'Primeiro' })]);
    register('teste-b', [command('duplicado', { title: 'Segundo' })]);

    const found = resolveCommands(EMPTY_COMMAND_CONTEXT).filter(
      (item) => item.id === 'duplicado',
    );
    expect(found).toHaveLength(1);
    expect(found[0]?.title).toBe('Segundo');
  });

  it('resolve fontes geradas a partir do contexto', () => {
    register('teste-goto', (context) => [
      command(`goto.${context.chapterId ?? 'nenhum'}`, { group: 'Ir para' }),
    ]);

    const context: CommandContext = { ...EMPTY_COMMAND_CONTEXT, chapterId: 'cap-7' };
    expect(resolveCommands(context).map((item) => item.id)).toContain('goto.cap-7');
  });

  it('esconde comandos indisponíveis no contexto', () => {
    register('teste-a', [
      command('editor', { isAvailable: (context) => Boolean(context.editor) }),
      command('sempre'),
    ]);

    expect(resolveCommands(EMPTY_COMMAND_CONTEXT).map((item) => item.id)).not.toContain('editor');
  });

  it('publica o contexto corrente para código fora do React', () => {
    const context: CommandContext = { ...EMPTY_COMMAND_CONTEXT, projectId: 'p-1' };
    setCommandContext(context);
    expect(getCommandContext()?.projectId).toBe('p-1');

    setCommandContext(null);
    expect(getCommandContext()).toBeNull();
  });
});

describe('histórico de comandos recentes', () => {
  it('guarda o último uso na frente e sem repetir', () => {
    recordCommandUse('a', 'teste');
    recordCommandUse('b', 'teste');
    recordCommandUse('a', 'teste');

    expect(readRecentCommands('teste')).toEqual(['a', 'b']);
  });

  it('limita o histórico e separa por usuário', () => {
    for (let index = 0; index < 15; index += 1) recordCommandUse(`cmd-${index}`, 'teste');
    expect(readRecentCommands('teste')).toHaveLength(10);

    recordCommandUse('outro', 'outro-usuario');
    expect(readRecentCommands('outro-usuario')).toEqual(['outro']);
    expect(readRecentCommands('teste')).not.toContain('outro');
  });

  it('ignora armazenamento inválido ou indisponível', () => {
    window.localStorage.setItem('editmytex:comandos:recentes:teste', '{não é json');
    expect(readRecentCommands('teste')).toEqual([]);

    window.localStorage.setItem('editmytex:comandos:recentes:teste', JSON.stringify([1, 2, null]));
    expect(readRecentCommands('teste')).toEqual([]);

    const original = Storage.prototype.getItem;
    const setItem = Storage.prototype.setItem;
    Storage.prototype.getItem = () => {
      throw new Error('sem armazenamento');
    };
    Storage.prototype.setItem = () => {
      throw new Error('sem armazenamento');
    };
    try {
      expect(readRecentCommands('teste')).toEqual([]);
      expect(recordCommandUse('a', 'teste')).toEqual(['a']);
    } finally {
      Storage.prototype.getItem = original;
      Storage.prototype.setItem = setItem;
    }
  });

  it('esquece o histórico ao limpar', () => {
    recordCommandUse('a', 'teste');
    clearRecentCommands('teste');
    expect(readRecentCommands('teste')).toEqual([]);
  });
});
