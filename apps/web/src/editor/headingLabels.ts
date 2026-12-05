/**
 * Rótulos estáveis de seções (`sec-<slug>`).
 *
 * Cada título recebe um rótulo único no projeto inteiro na criação (ou na
 * primeira carga de um documento antigo). O rótulo NÃO muda quando o título é
 * renomeado: referências cruzadas continuam apontando para a mesma seção.
 */
import type { DocNode } from '@editmytex/shared';
import type { Node as ProseMirrorNode } from '@tiptap/pm/model';
import { slugify } from '../lib/labels';

/** Rótulo de seção a partir do texto do título. */
export function headingLabelBase(title: string): string {
  const slug = slugify(title);
  return `sec-${slug || 'secao'}`;
}

/** Acrescenta -2, -3… até o rótulo ficar livre. */
export function uniqueHeadingLabel(base: string, taken: ReadonlySet<string>): string {
  if (!taken.has(base)) return base;
  let suffix = 2;
  while (taken.has(`${base}-${suffix}`)) suffix += 1;
  return `${base}-${suffix}`;
}

function headingText(node: ProseMirrorNode): string {
  return node.textBetween(0, node.content.size, ' ', ' ').replace(/\s+/g, ' ').trim();
}

export interface HeadingLabelChange {
  pos: number;
  label: string;
}

/**
 * Calcula os rótulos que faltam no documento aberto.
 *
 * `taken` deve conter os rótulos já usados no projeto (inclusive os do próprio
 * documento); assim o mesmo título em capítulos diferentes recebe `-2`.
 */
export function planHeadingLabels(
  doc: ProseMirrorNode,
  taken: ReadonlySet<string>,
): HeadingLabelChange[] {
  const used = new Set(taken);
  const changes: HeadingLabelChange[] = [];

  doc.descendants((node, pos) => {
    if (node.type.name !== 'heading') return true;
    const current = typeof node.attrs.label === 'string' ? node.attrs.label.trim() : '';
    if (current) {
      used.add(current);
      return true;
    }
    const title = headingText(node);
    if (!title) return false; // Título ainda vazio: espera o texto existir.
    const label = uniqueHeadingLabel(headingLabelBase(title), used);
    used.add(label);
    changes.push({ pos, label });
    return false;
  });

  return changes;
}

/** Todas as posições de título de um documento JSON (para testes e verificação). */
export function collectSectionLabels(doc: DocNode): string[] {
  const labels: string[] = [];
  const visit = (node: DocNode) => {
    if (node.type === 'heading') {
      const label = typeof node.attrs?.label === 'string' ? node.attrs.label.trim() : '';
      if (label) labels.push(label);
    }
    node.content?.forEach(visit);
  };
  visit(doc);
  return labels;
}
