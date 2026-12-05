import type { DocumentLanguage } from '@editmytex/shared';

export interface QuickAction {
  id: string;
  /** Rótulo do chip, sempre em português. */
  label: string;
  /** Instrução enviada ao modelo (pode ser em português). */
  instruction: string;
}

const COMMON_ACTIONS: QuickAction[] = [
  {
    id: 'clareza',
    label: 'Melhorar clareza',
    instruction: 'Melhorar a clareza do texto, mantendo o sentido original.',
  },
  {
    id: 'gramatica',
    label: 'Corrigir gramática e ortografia',
    instruction: 'Corrigir gramática, ortografia e pontuação, sem mudar o sentido.',
  },
  {
    id: 'formal',
    label: 'Tornar mais formal',
    instruction: 'Tornar o texto mais formal e adequado à escrita acadêmica.',
  },
  {
    id: 'simplificar',
    label: 'Simplificar',
    instruction: 'Simplificar o texto, com frases mais diretas.',
  },
  {
    id: 'resumir',
    label: 'Resumir',
    instruction: 'Resumir o texto, preservando as ideias principais.',
  },
  {
    id: 'expandir',
    label: 'Expandir',
    instruction: 'Expandir o texto com mais detalhes e exemplos, sem inventar dados.',
  },
];

/**
 * Ações rápidas do popover. O último chip traduz para o outro idioma do
 * documento (a interface é sempre em português).
 */
export function quickActions(language: DocumentLanguage): QuickAction[] {
  const translate: QuickAction =
    language === 'en'
      ? {
          id: 'traduzir-pt',
          label: 'Traduzir para português',
          instruction: 'Traduzir o texto para o português do Brasil.',
        }
      : {
          id: 'traduzir-en',
          label: 'Traduzir para inglês',
          instruction: 'Traduzir o texto para o inglês acadêmico.',
        };
  return [...COMMON_ACTIONS, translate];
}
