/**
 * Realce de sintaxe do editor com lowlight/highlight.js.
 *
 * Só as linguagens oferecidas pelo editMytex são registradas: cada gramática
 * importada entra no bundle, e a lista é a mesma do seletor do bloco
 * (`CODE_LANGUAGES`). O bloco sem linguagem não recebe realce nenhum — não há
 * detecção automática, para que "Texto simples" continue sem cores.
 */
import { createLowlight } from 'lowlight';
import bash from 'highlight.js/lib/languages/bash';
import c from 'highlight.js/lib/languages/c';
import cpp from 'highlight.js/lib/languages/cpp';
import fortran from 'highlight.js/lib/languages/fortran';
import java from 'highlight.js/lib/languages/java';
import javascript from 'highlight.js/lib/languages/javascript';
import json from 'highlight.js/lib/languages/json';
import julia from 'highlight.js/lib/languages/julia';
import latex from 'highlight.js/lib/languages/latex';
import matlab from 'highlight.js/lib/languages/matlab';
import python from 'highlight.js/lib/languages/python';
import r from 'highlight.js/lib/languages/r';
import sql from 'highlight.js/lib/languages/sql';
import typescript from 'highlight.js/lib/languages/typescript';
import xml from 'highlight.js/lib/languages/xml';
import yaml from 'highlight.js/lib/languages/yaml';
import { normalizeCodeLanguage } from '../../lib/codeLanguages';

/**
 * As chaves são os ids de `CODE_LANGUAGES`; todas as gramáticas do
 * highlight.js registram esses mesmos nomes.
 */
export const CODE_GRAMMARS = {
  python,
  r,
  matlab,
  julia,
  c,
  cpp,
  java,
  javascript,
  typescript,
  sql,
  bash,
  fortran,
  latex,
  json,
  xml,
  yaml,
} as const;

export const codeLowlight = createLowlight(CODE_GRAMMARS);

/** A linguagem tem gramática registrada? Blocos com outras não são realçados. */
export function isCodeLanguage(value: unknown): boolean {
  const language = normalizeCodeLanguage(value);
  return Boolean(language && codeLowlight.listLanguages().includes(language));
}
