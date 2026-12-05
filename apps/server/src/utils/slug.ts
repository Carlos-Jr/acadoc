/**
 * Slug local simples: remove acentos, troca sequências não alfanuméricas por
 * hífen e garante um resultado não vazio. Usado em rótulos de figura e nomes
 * de arquivo; a validação de labels do editor fica em @editmytex/shared.
 */
export function slugify(value: string): string {
  const normalized = value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return normalized || 'imagem';
}
