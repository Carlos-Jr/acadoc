/**
 * Linguagens dos blocos de código.
 *
 * A fonte dos ids é `CODE_LANGUAGES` (contrato): o id é a classe enviada ao
 * Pandoc e o nome usado no realce do editor. LaTeX colado traz o nome da
 * sintaxe em formatos variados (`Python`, `C++`, `sh`…); aqui ele é traduzido
 * para o id do contrato.
 */
import { CODE_LANGUAGES, type CodeLanguageId } from '../types.js';

const CODE_LANGUAGE_IDS = new Set<string>(CODE_LANGUAGES.map((language) => language.id));

/**
 * Nomes aceitos no LaTeX colado (e por integrações) para cada id do contrato.
 * A comparação ignora caixa, espaços e as formas `{.python}`, `python3` etc.
 */
const CODE_LANGUAGE_ALIASES: Record<string, CodeLanguageId> = {
  python: 'python',
  py: 'python',
  python3: 'python',
  python2: 'python',
  r: 'r',
  rscript: 'r',
  matlab: 'matlab',
  octave: 'matlab',
  julia: 'julia',
  c: 'c',
  'c++': 'cpp',
  cpp: 'cpp',
  cxx: 'cpp',
  'c++11': 'cpp',
  'c++14': 'cpp',
  'c++17': 'cpp',
  java: 'java',
  javascript: 'javascript',
  js: 'javascript',
  node: 'javascript',
  nodejs: 'javascript',
  typescript: 'typescript',
  ts: 'typescript',
  sql: 'sql',
  mysql: 'sql',
  postgresql: 'sql',
  postgres: 'sql',
  sqlite: 'sql',
  plsql: 'sql',
  bash: 'bash',
  sh: 'bash',
  shell: 'bash',
  zsh: 'bash',
  ksh: 'bash',
  console: 'bash',
  'shell-session': 'bash',
  fortran: 'fortran',
  f90: 'fortran',
  f95: 'fortran',
  f03: 'fortran',
  fortran90: 'fortran',
  fortran95: 'fortran',
  latex: 'latex',
  tex: 'latex',
  json: 'json',
  json5: 'json',
  xml: 'xml',
  html: 'xml',
  xhtml: 'xml',
  html5: 'xml',
  svg: 'xml',
  yaml: 'yaml',
  yml: 'yaml',
};

/** Remove as formas usadas em atributos (`{.python}`, `.python`, `python`) e normaliza a caixa. */
function cleanName(value: string): string {
  return value
    .trim()
    .replace(/^\{+|\}+$/g, '')
    .replace(/^\.+/, '')
    .trim()
    .toLowerCase();
}

/** `true` se o valor é um id de `CODE_LANGUAGES` (comparação exata). */
export function isCodeLanguage(value: unknown): value is CodeLanguageId {
  return typeof value === 'string' && CODE_LANGUAGE_IDS.has(value);
}

/**
 * Traduz um nome de linguagem (LaTeX, Pandoc, integrações) para o id do
 * contrato. Devolve `null` quando o nome não corresponde a nenhuma linguagem
 * oferecida — o bloco fica sem realce de sintaxe.
 */
export function normalizeCodeLanguage(value: unknown): CodeLanguageId | null {
  if (typeof value !== 'string') return null;
  const name = cleanName(value);
  if (!name) return null;
  if (CODE_LANGUAGE_IDS.has(name)) return name as CodeLanguageId;
  return CODE_LANGUAGE_ALIASES[name] ?? null;
}

/** Rótulo exibido para um id de linguagem (`null` = texto simples). */
export function codeLanguageLabel(value: unknown): string {
  const id = normalizeCodeLanguage(value);
  if (!id) return 'Texto simples';
  return CODE_LANGUAGES.find((language) => language.id === id)?.label ?? id;
}
