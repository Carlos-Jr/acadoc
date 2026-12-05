import { create } from 'zustand';
import type { Acronym } from '@editmytex/shared';

/** Seletores contextuais abertos a partir do texto ou da barra de ferramentas. */
export type PickerKind = 'citation' | 'crossref' | 'acronym' | 'figure' | 'inlineEquation';

export interface PickerRequest {
  kind: PickerKind;
  /** Posição do documento usada como âncora; reposiciona ao rolar. */
  anchor: () => DOMRect | null;
}

export interface CaptionPrompt {
  /** Posição do nó (figura ou tabela) que receberá a legenda. */
  pos: number;
  kind: 'table' | 'figure';
}

export interface AcronymSuggestion {
  from: number;
  to: number;
  acronym: Acronym;
}

interface EditorMenuState {
  picker: PickerRequest | null;
  equationOpen: boolean;
  findMode: 'find' | 'replace' | null;
  shortcutsOpen: boolean;
  captionPrompt: CaptionPrompt | null;
  pendingPopover: { x: number; y: number; pos: number } | null;
  acronymSuggestion: AcronymSuggestion | null;
  /** O assistente só aparece quando o servidor informa que está habilitado. */
  assistantEnabled: boolean;
  openPicker: (kind: PickerKind, anchor: () => DOMRect | null) => void;
  closePicker: () => void;
  setEquationOpen: (open: boolean) => void;
  setFindMode: (mode: 'find' | 'replace' | null) => void;
  setShortcutsOpen: (open: boolean) => void;
  setCaptionPrompt: (prompt: CaptionPrompt | null) => void;
  setPendingPopover: (popover: { x: number; y: number; pos: number } | null) => void;
  setAcronymSuggestion: (suggestion: AcronymSuggestion | null) => void;
  setAssistantEnabled: (enabled: boolean) => void;
  reset: () => void;
}

const INITIAL = {
  picker: null,
  equationOpen: false,
  findMode: null,
  shortcutsOpen: false,
  captionPrompt: null,
  pendingPopover: null,
  acronymSuggestion: null,
  assistantEnabled: false,
} as const;

/** Estado dos menus flutuantes do editor (há um capítulo aberto por vez). */
export const useEditorMenu = create<EditorMenuState>((set) => ({
  ...INITIAL,
  openPicker: (kind, anchor) => set({ picker: { kind, anchor } }),
  closePicker: () => set({ picker: null }),
  setEquationOpen: (equationOpen) => set({ equationOpen }),
  setFindMode: (findMode) => set({ findMode }),
  setShortcutsOpen: (shortcutsOpen) => set({ shortcutsOpen }),
  setCaptionPrompt: (captionPrompt) => set({ captionPrompt }),
  setPendingPopover: (pendingPopover) => set({ pendingPopover }),
  setAcronymSuggestion: (acronymSuggestion) => set({ acronymSuggestion }),
  setAssistantEnabled: (assistantEnabled) => set({ assistantEnabled }),
  reset: () => set({ ...INITIAL }),
}));
