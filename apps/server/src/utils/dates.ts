/** Data local no formato AAAA-MM-DD (fuso do servidor). */
export function isoDate(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/** Data local `days` dias atrás (0 = hoje). */
export function daysAgo(days: number, from: Date = new Date()): string {
  const date = new Date(from.getFullYear(), from.getMonth(), from.getDate());
  date.setDate(date.getDate() - days);
  return isoDate(date);
}

/** Data local anterior a `date` (AAAA-MM-DD) em um dia. */
export function previousDate(date: string): string {
  const [year, month, day] = date.split('-').map(Number);
  const parsed = new Date(year ?? 1970, (month ?? 1) - 1, day ?? 1);
  parsed.setDate(parsed.getDate() - 1);
  return isoDate(parsed);
}
