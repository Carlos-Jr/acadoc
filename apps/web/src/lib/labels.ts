/**
 * Rótulos (labels) de figuras, tabelas e equações.
 *
 * A geração e a validação vêm de `@editmytex/shared`; aqui ficam apenas os
 * utilitários de interface (prefixo, tipo do rótulo e chave de citação).
 */
import {
  isValidLabel as sharedIsValidLabel,
  slugLabel as sharedSlugLabel,
  type LabelPrefix as SharedLabelPrefix,
} from '@editmytex/shared';

/** Prefixos de rótulo; `qua` identifica quadros (ABNT separa quadro de tabela). */
export type LabelPrefix = SharedLabelPrefix | 'qua';
export type ReferenceKind = 'figure' | 'table' | 'chart' | 'equation';

export const LABEL_PREFIXES: Record<ReferenceKind, LabelPrefix> = {
  figure: 'fig',
  table: 'tab',
  chart: 'qua',
  equation: 'eq',
};

const PREFIX_TO_KIND: Record<LabelPrefix, ReferenceKind> = {
  fig: 'figure',
  tab: 'table',
  qua: 'chart',
  eq: 'equation',
};

/** Remove acentos e caracteres que não pertencem a um rótulo. */
export function slugify(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .replace(/-{2,}/g, '-');
}

/** Gera um rótulo com o prefixo do tipo usando a regra do pacote compartilhado. */
export function slugLabel(prefix: LabelPrefix, value: string): string {
  if (prefix === 'qua') return `qua-${slugify(value) || 'sem-titulo'}`;
  return sharedSlugLabel(prefix, value);
}

/** Garante que o valor tenha o prefixo esperado, sem duplicá-lo. */
export function ensureLabelPrefix(value: string, prefix: LabelPrefix): string {
  const trimmed = value.trim().toLowerCase();
  if (!trimmed) return '';
  const withoutPrefix = trimmed.startsWith(`${prefix}-`) ? trimmed.slice(prefix.length + 1) : trimmed;
  const slug = slugify(withoutPrefix);
  return slug ? `${prefix}-${slug}` : '';
}

/** Normaliza um rótulo digitado pelo usuário. */
export function normalizeLabel(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, '-');
}

/** `true` quando o rótulo segue o formato `fig-…`, `tab-…`, `qua-…` ou `eq-…`. */
export function isValidLabel(value: string): boolean {
  return sharedIsValidLabel(value) || /^qua-[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value);
}

/** Troca o prefixo de um rótulo de tabela/quadro (`tab-x` ↔ `qua-x`). */
export function swapTablePrefix(label: string, to: 'tab' | 'qua'): string {
  const match = /^(tab|qua)-(.+)$/.exec(label.trim());
  return match ? `${to}-${match[2]}` : ensureLabelPrefix(label, to);
}

/** Tipo de referência indicado pelo prefixo do rótulo. */
export function labelKind(label: string): ReferenceKind | null {
  const match = /^(fig|tab|qua|eq)-/.exec(label.trim().toLowerCase());
  if (!match) return null;
  const prefix = match[1] as LabelPrefix | undefined;
  return prefix ? PREFIX_TO_KIND[prefix] : null;
}

/** Nome do arquivo sem extensão, convertido em rótulo. */
export function labelFromFilename(filename: string, prefix: LabelPrefix = 'fig'): string {
  const base = filename.replace(/\.[^.]+$/, '');
  return slugLabel(prefix, base);
}

/** Chave BibTeX sugerida a partir do primeiro autor, ano e título. */
export function citationKey(author: string, year: string, title = ''): string {
  const firstAuthor = author.split(/\s+and\s+/i)[0] ?? '';
  const surname = firstAuthor.includes(',')
    ? (firstAuthor.split(',')[0] ?? '')
    : (firstAuthor.trim().split(/\s+/).pop() ?? '');
  const titleWord = title.trim().split(/\s+/)[0] ?? '';
  const parts = [slugify(surname), slugify(year), slugify(titleWord)].filter(Boolean);
  return parts.join('') || 'referencia';
}
