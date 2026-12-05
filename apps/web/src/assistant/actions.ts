import type { DocumentLanguage } from '@editmytex/shared';
import { t } from '@editmytex/shared';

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
    label: t('Melhorar clareza'),
    instruction: t('Melhorar a clareza do texto, mantendo o sentido original.'),
  },
  {
    id: 'gramatica',
    label: t('Corrigir gramática e ortografia'),
    instruction: t('Corrigir gramática, ortografia e pontuação, sem mudar o sentido.'),
  },
  {
    id: 'formal',
    label: t('Tornar mais formal'),
    instruction: t('Tornar o texto mais formal e adequado à escrita acadêmica.'),
  },
  {
    id: 'simplificar',
    label: t('Simplificar'),
    instruction: t('Simplificar o texto, com frases mais diretas.'),
  },
  {
    id: 'resumir',
    label: t('Resumir'),
    instruction: t('Resumir o texto, preservando as ideias principais.'),
  },
  {
    id: 'expandir',
    label: t('Expandir'),
    instruction: t('Expandir o texto com mais detalhes e exemplos, sem inventar dados.'),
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
          label: t('Traduzir para português'),
          instruction: t('Traduzir o texto para o português do Brasil.'),
        }
      : {
          id: 'traduzir-en',
          label: t('Traduzir para inglês'),
          instruction: t('Traduzir o texto para o inglês acadêmico.'),
        };
  return [...COMMON_ACTIONS, translate];
}
