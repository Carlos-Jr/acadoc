import type { Config } from '../config.js';

/** Opções compartilhadas pelo histórico (relógio e diretório de dados). */
export interface HistoryOptions {
  /** Relógio injetável; os testes usam datas simuladas na poda. */
  now?: () => Date;
  /** Necessário para a poda remover arquivos de imagens excluídas. */
  config?: Config;
}

export function currentDate(options: HistoryOptions = {}): Date {
  return options.now ? options.now() : new Date();
}
