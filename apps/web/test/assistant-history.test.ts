import { describe, expect, it } from 'vitest';
import {
  INSTRUCTION_HISTORY_KEY,
  INSTRUCTION_HISTORY_LIMIT,
  loadInstructionHistory,
  rememberInstruction,
} from '../src/assistant/history';
import { quickActions } from '../src/assistant/actions';

function memoryStorage(initial: Record<string, string> = {}): Storage {
  const data = new Map(Object.entries(initial));
  return {
    get length() {
      return data.size;
    },
    clear: () => data.clear(),
    getItem: (key) => data.get(key) ?? null,
    key: (index) => [...data.keys()][index] ?? null,
    removeItem: (key) => data.delete(key),
    setItem: (key, value) => {
      data.set(key, value);
    },
  } as Storage;
}

describe('histórico de instruções', () => {
  it('guarda no máximo cinco instruções, da mais recente para a mais antiga', () => {
    const storage = memoryStorage();
    for (const instruction of ['um', 'dois', 'três', 'quatro', 'cinco', 'seis']) {
      rememberInstruction(instruction, storage);
    }

    const history = loadInstructionHistory(storage);
    expect(history).toHaveLength(INSTRUCTION_HISTORY_LIMIT);
    expect(history).toEqual(['seis', 'cinco', 'quatro', 'três', 'dois']);
  });

  it('move para o topo uma instrução repetida, sem duplicar', () => {
    const storage = memoryStorage();
    rememberInstruction('resumir', storage);
    rememberInstruction('formal', storage);
    rememberInstruction('resumir', storage);

    expect(loadInstructionHistory(storage)).toEqual(['resumir', 'formal']);
  });

  it('ignora conteúdo inválido no localStorage', () => {
    const storage = memoryStorage({ [INSTRUCTION_HISTORY_KEY]: '{isto não é json' });
    expect(loadInstructionHistory(storage)).toEqual([]);
  });

  it('suporta navegador sem localStorage ou com falha de leitura', () => {
    expect(loadInstructionHistory(null)).toEqual([]);
    const broken = memoryStorage();
    broken.getItem = () => {
      throw new Error('Armazenamento indisponível');
    };
    expect(loadInstructionHistory(broken)).toEqual([]);
    expect(rememberInstruction('teste', broken)).toEqual(['teste']);
  });
});

describe('ações rápidas', () => {
  it('oferece sete ações com rótulos em português para documento em português', () => {
    const actions = quickActions('pt-BR');
    expect(actions.map((action) => action.label)).toEqual([
      'Melhorar clareza',
      'Corrigir gramática e ortografia',
      'Tornar mais formal',
      'Simplificar',
      'Resumir',
      'Expandir',
      'Traduzir para inglês',
    ]);
  });

  it('troca a tradução conforme o idioma do documento', () => {
    const actions = quickActions('en');
    expect(actions[actions.length - 1]?.label).toBe('Traduzir para português');
    expect(actions[actions.length - 1]?.instruction).toContain('português');
  });
});
