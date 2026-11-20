/**
 * Regras da expansão de siglas, compartilhadas pelo editor e pela compilação.
 *
 * Na primeira ocorrência, a sigla sai como "Forma longa (SIGLA)". Quando o
 * próprio autor já escreveu a definição no texto — "*Computational Fluid
 * Dynamics* (CFD)", "denominado ROM (*Run of Mine*)" — expandir de novo
 * duplicaria a forma longa ("Computational Fluid Dynamics (Computational Fluid
 * Dynamics (CFD))"). Nesses casos a sigla sai só como "CFD" e conta como já
 * apresentada.
 */

/** Quantos caracteres ao redor da sigla são examinados em busca da forma longa. */
const CONTEXT_CHARS = 160;

function normalize(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[*_]/g, '')
    .replace(/[‐‑‒–—-]/g, '-')
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

/**
 * A sigla já está definida no texto em volta dela?
 *
 * - a sigla está logo após um "(" (o autor escreveu a forma longa antes e pôs a
 *   sigla entre parênteses, como em "rotações por minuto (RPM)");
 * - ou a forma longa aparece no mesmo parágrafo, logo antes ou logo depois.
 *
 * `before` e `after` são o texto do parágrafo antes e depois da sigla.
 */
export function acronymDefinedInContext(before: string, after: string, long: string): boolean {
  if (/\(\s*$/.test(before)) return true;
  const target = normalize(long).trim();
  if (!target) return false;
  const near = normalize(`${before.slice(-CONTEXT_CHARS)} ${after.slice(0, CONTEXT_CHARS)}`);
  return near.includes(target);
}
