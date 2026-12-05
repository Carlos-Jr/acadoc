/**
 * Registro único de comandos do editMytex (docs/UX-PRINCIPIOS.md, regra 3).
 *
 * A paleta de comandos, o menu "/" do texto, os atalhos e os botões leem a
 * mesma lista. Cada parte da interface registra a sua fonte com uma chave
 * estável ("editor", "app", "goto"…) e o mesmo identificador substitui o que
 * havia antes — montar duas vezes (StrictMode) não duplica comandos.
 *
 * O contexto corrente (projeto, capítulo, editor, papel, idioma e seleção) é
 * publicado pelo `CommandContextProvider`, montado pela página do editor e pelo
 * aplicativo.
 */
import {
  createContext,
  createElement,
  useContext,
  useLayoutEffect,
  useMemo,
  useRef,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import type { Command, CommandContext, CommandSource } from './types';
import { EDITOR_COMMANDS } from './editorCommands';

/** Contexto neutro, usado por quem precisa de um contexto antes da página publicar o seu. */
export const EMPTY_COMMAND_CONTEXT: CommandContext = {
  projectId: null,
  chapterId: null,
  editor: null,
  role: null,
  language: 'pt-BR',
  hasSelection: false,
  navigate: () => undefined,
};

const sources = new Map<string, CommandSource>();
const listeners = new Set<() => void>();
const contextStack: Array<{ key: number; context: CommandContext }> = [];

let currentContext: CommandContext | null = null;
let currentScope: string | null = null;
let revision = 0;
let nextEntryKey = 1;

function notify(): void {
  revision += 1;
  for (const listener of [...listeners]) listener();
}

function applyContext(): void {
  currentContext = contextStack[contextStack.length - 1]?.context ?? null;
  notify();
}

/** Assina as mudanças do registro (usado por `useSyncExternalStore`). */
export function subscribeCommands(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getCommandRevision(): number {
  return revision;
}

/**
 * Registra uma fonte de comandos.
 *
 * Devolve a função que remove a fonte (chame ao desmontar a parte da
 * interface que a registrou).
 */
export function registerCommands(sourceId: string, source: CommandSource): () => void {
  sources.set(sourceId, source);
  notify();
  return () => unregisterCommands(sourceId);
}

/** Remove a fonte registrada com esse identificador. */
export function unregisterCommands(sourceId: string): void {
  if (sources.delete(sourceId)) notify();
}

/** Contexto corrente (para código fora do React, como o plugin do menu "/"). */
export function getCommandContext(): CommandContext | null {
  return currentContext;
}

/**
 * Publica um contexto único, sem pilha. Prefira o `CommandContextProvider` na
 * interface; esta função existe para testes e integrações pontuais.
 */
export function setCommandContext(context: CommandContext | null): void {
  contextStack.length = 0;
  if (context) contextStack.push({ key: nextEntryKey++, context });
  applyContext();
}

/** Empilha um contexto (o último publicado vence) e devolve a remoção. */
export function pushCommandContext(context: CommandContext): () => void {
  const key = nextEntryKey++;
  contextStack.push({ key, context });
  applyContext();
  return () => {
    const index = contextStack.findIndex((entry) => entry.key === key);
    if (index >= 0) {
      contextStack.splice(index, 1);
      applyContext();
    }
  };
}

/** Identificador do usuário usado para separar o histórico de comandos recentes. */
export function setCommandScope(scope: string | null): void {
  currentScope = scope;
}

export function getCommandScope(): string | null {
  return currentScope;
}

/**
 * Resolve todas as fontes para o contexto informado.
 *
 * Comandos com o mesmo `id` são substituídos pela última fonte registrada; os
 * indisponíveis no contexto (`isAvailable`) ficam de fora.
 */
export function resolveCommands(context?: CommandContext | null): Command[] {
  const effective = context === undefined ? getCommandContext() : context;
  const merged = new Map<string, Command>();

  for (const source of sources.values()) {
    let list: Command[];
    if (typeof source === 'function') {
      if (!effective) continue;
      list = source(effective);
    } else {
      list = source;
    }
    for (const command of list) {
      if (!command || typeof command.id !== 'string' || command.id.length === 0) continue;
      if (effective && command.isAvailable && !command.isAvailable(effective)) continue;
      merged.set(command.id, command);
    }
  }

  return [...merged.values()];
}

/** Comandos disponíveis no contexto informado. */
export function getCommands(context?: CommandContext | null): Command[] {
  return resolveCommands(context);
}

const CommandContextReact = createContext<CommandContext | null>(null);

function sameContext(left: CommandContext, right: CommandContext): boolean {
  return (
    left.projectId === right.projectId &&
    left.chapterId === right.chapterId &&
    left.editor === right.editor &&
    left.role === right.role &&
    left.language === right.language &&
    left.hasSelection === right.hasSelection &&
    left.navigate === right.navigate
  );
}

/** Mantém a identidade do contexto enquanto os dados não mudam. */
function useStableContext(value: CommandContext): CommandContext {
  const ref = useRef(value);
  if (!sameContext(ref.current, value)) ref.current = value;
  return ref.current;
}

export interface CommandContextProviderProps {
  value: CommandContext;
  /** Identificador do usuário: separa o histórico de comandos recentes. */
  userId?: string | null;
  children?: ReactNode;
}

/**
 * Publica o contexto dos comandos.
 *
 * A página do editor e o aplicativo montam um provedor cada um; o mais interno
 * vence enquanto estiver montado.
 */
export function CommandContextProvider({
  value,
  userId = null,
  children,
}: CommandContextProviderProps) {
  const stable = useStableContext(value);

  useLayoutEffect(() => pushCommandContext(stable), [stable]);

  useLayoutEffect(() => {
    setCommandScope(userId);
    return () => setCommandScope(null);
  }, [userId]);

  return createElement(CommandContextReact.Provider, { value: stable }, children);
}

/** Contexto corrente, reativo. */
export function useCommandContext(): CommandContext | null {
  const provided = useContext(CommandContextReact);
  const version = useSyncExternalStore(subscribeCommands, getCommandRevision, getCommandRevision);
  return useMemo(() => provided ?? getCommandContext(), [provided, version]);
}

/**
 * Comandos disponíveis, reativos ao registro e ao contexto.
 *
 * Sem argumento, usa o último contexto publicado (o mesmo que o menu "/" vê).
 */
export function useCommandRegistry(context?: CommandContext | null): Command[] {
  const version = useSyncExternalStore(subscribeCommands, getCommandRevision, getCommandRevision);
  const effective = context === undefined ? getCommandContext() : context;
  return useMemo(() => resolveCommands(effective), [effective, version]);
}

const RECENT_STORAGE_PREFIX = 'editmytex:comandos:recentes';
const RECENT_LIMIT = 10;

function recentStorageKey(scopeId?: string | null): string {
  const scope = scopeId ?? currentScope;
  return `${RECENT_STORAGE_PREFIX}:${scope && scope.length > 0 ? scope : 'local'}`;
}

/** Comandos usados recentemente (do mais recente ao mais antigo). */
export function readRecentCommands(scopeId?: string | null): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(recentStorageKey(scopeId));
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item): item is string => typeof item === 'string' && item.length > 0)
      .slice(0, RECENT_LIMIT);
  } catch {
    return [];
  }
}

/** Guarda o uso de um comando e devolve a lista atualizada. */
export function recordCommandUse(commandId: string, scopeId?: string | null): string[] {
  if (typeof window === 'undefined') return [];
  const next = [
    commandId,
    ...readRecentCommands(scopeId).filter((id) => id !== commandId),
  ].slice(0, RECENT_LIMIT);
  try {
    window.localStorage.setItem(recentStorageKey(scopeId), JSON.stringify(next));
  } catch {
    // Sem armazenamento disponível (navegação privada, cota): os recentes
    // continuam funcionando na sessão, apenas não persistem.
  }
  return next;
}

/** Esquece o histórico de comandos recentes. */
export function clearRecentCommands(scopeId?: string | null): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(recentStorageKey(scopeId));
  } catch {
    // Ignora: não há o que limpar sem armazenamento.
  }
}

// Os comandos do editor existem em qualquer tela com texto: o menu "/", a
// paleta e os atalhos contam sempre com eles.
registerCommands('editor', EDITOR_COMMANDS);
