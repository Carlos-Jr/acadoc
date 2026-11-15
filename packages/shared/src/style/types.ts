/** Tipos da revisão de estilo (analisadores puros, sem dependência de editor). */

export type StyleIssueKind =
  | 'long-sentence'
  | 'repeated-word'
  | 'first-person'
  | 'colloquialism'
  | 'vice'
  | 'vague-word'
  | 'informal'
  | 'weasel-word'
  | 'contraction';

/** Tom visual do achado: informativo (azul) ou de atenção (âmbar). */
export type StyleTone = 'info' | 'warning';

export interface StyleFinding {
  /** Posição inicial no texto do parágrafo (inclusive). */
  from: number;
  /** Posição final no texto do parágrafo (exclusiva). */
  to: number;
  kind: StyleIssueKind;
  /** Explicação curta em português, pronta para a dica. */
  message: string;
  /** Reformulação sugerida, quando existe. */
  suggestion?: string;
  tone: StyleTone;
}

/** Regras de registro (coloquialismos, primeira pessoa) pedem atenção; clareza é informativa. */
export function toneOf(kind: StyleIssueKind): StyleTone {
  switch (kind) {
    case 'long-sentence':
    case 'repeated-word':
    case 'vague-word':
      return 'info';
    case 'first-person':
    case 'colloquialism':
    case 'vice':
    case 'informal':
    case 'weasel-word':
    case 'contraction':
      return 'warning';
  }
}
