import { create } from 'zustand';

declare const __APP_VERSION__: string | undefined;
declare const __APP_BUILD__: Partial<AppBuildInfo> | undefined;

/** Dados do build exibidos na administração. */
export interface AppBuildInfo {
  /** Número da versão (package.json do app). */
  release: string;
  /** Commit implantado (abreviado); `null` fora de um build. */
  commit: string | null;
  /** Data/hora ISO em que este build foi gerado (a última atualização). */
  builtAt: string | null;
}

/** Versão deste build do app (`dev` fora do build de produção). */
export const APP_VERSION: string =
  typeof __APP_VERSION__ === 'string' && __APP_VERSION__ ? __APP_VERSION__ : 'dev';

export const APP_BUILD: AppBuildInfo = {
  release:
    typeof __APP_BUILD__ === 'object' && __APP_BUILD__?.release ? __APP_BUILD__.release : 'dev',
  commit: typeof __APP_BUILD__ === 'object' && __APP_BUILD__?.commit ? __APP_BUILD__.commit : null,
  builtAt: typeof __APP_BUILD__ === 'object' && __APP_BUILD__?.builtAt ? __APP_BUILD__.builtAt : null,
};

/**
 * Estado de um trabalho que a atualização não pode atropelar:
 * - `clean`: nada pendente;
 * - `busy`: salvando agora (espera terminar);
 * - `blocked`: há texto que não pode ser enviado sozinho (conflito, bloqueio
 *   ou erro); a atualização só acontece quando a pessoa pedir.
 */
export type PendingWorkState = 'clean' | 'busy' | 'blocked';

interface AppVersionState {
  /** Versão mais nova anunciada pelo servidor, quando diferente desta. */
  newVersion: string | null;
}

export const useAppVersion = create<AppVersionState>(() => ({ newVersion: null }));

/** Registra a versão anunciada pelo servidor (cabeçalho ou version.json). */
export function reportServerVersion(version: string | null | undefined): void {
  const value = version?.trim();
  if (!value || APP_VERSION === 'dev' || value === APP_VERSION) return;
  if (useAppVersion.getState().newVersion === value) return;
  useAppVersion.setState({ newVersion: value });
}

const pendingWork = new Set<() => PendingWorkState>();

/** Editores com salvamento automático se registram aqui. Devolve o cancelamento. */
export function registerPendingWork(check: () => PendingWorkState): () => void {
  pendingWork.add(check);
  return () => {
    pendingWork.delete(check);
  };
}

/** Há um editor aberto (a atualização avisa antes, em vez de recarregar já). */
export function hasActiveEditors(): boolean {
  return pendingWork.size > 0;
}

/** Pior estado entre os trabalhos registrados. */
export function pendingWorkState(): PendingWorkState {
  let result: PendingWorkState = 'clean';
  for (const check of pendingWork) {
    const state = check();
    if (state === 'blocked') return 'blocked';
    if (state === 'busy') result = 'busy';
  }
  return result;
}

/** Só para testes. */
export function resetAppVersionForTests(): void {
  pendingWork.clear();
  useAppVersion.setState({ newVersion: null });
}
