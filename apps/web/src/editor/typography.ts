/**
 * Substituições tipográficas automáticas.
 *
 * Aspas curvas e apóstrofo seguem a convenção do texto acadêmico em português;
 * `--` vira travessão e `...` vira reticências. As regras não valem dentro de
 * código (o bloco de código não existe no editor) nem para o texto colado.
 */

const OPENING_CONTEXT = /[\s([{«“—–-]$/;

/** Aspa (ou apóstrofo) curva adequada ao contexto anterior. */
export function smartQuote(char: '"' | "'", previousChar: string): string {
  const opening = previousChar.length === 0 || OPENING_CONTEXT.test(previousChar);
  if (char === '"') return opening ? '“' : '”';
  return opening ? '‘' : '’';
}

/** Aplica as substituições a um texto já digitado. */
export function applyTypography(text: string): string {
  return text
    .replace(/--/g, '—')
    .replace(/\.\.\./g, '…');
}
