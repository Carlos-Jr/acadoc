import type { CitationStyle } from '@editmytex/shared';

/** Arquivo CSL (em templates/csl) de cada estilo de citação. Fonte única para PDF e exportação. */
export const CSL_FILES: Record<CitationStyle, string> = {
  abnt: 'associacao-brasileira-de-normas-tecnicas.csl',
  'abnt-numeric': 'associacao-brasileira-de-normas-tecnicas-numerico.csl',
  apa: 'apa.csl',
  ieee: 'ieee.csl',
};
