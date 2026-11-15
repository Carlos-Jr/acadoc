/** Extração incremental do campo principal de um JSON que ainda está chegando. */

export const MAIN_FIELDS = {
  edit: 'text',
  continue: 'text',
  caption: 'caption',
  equation: 'latex',
} as const;

/**
 * Decodifica o prefixo de uma string JSON (sem as aspas iniciais).
 *
 * Para no fechamento da string ou em uma sequência de escape incompleta, que
 * será completada pelo próximo pedaço do stream.
 */
export function decodeJsonStringPrefix(raw: string): string {
  let output = '';

  for (let index = 0; index < raw.length; index += 1) {
    const character = raw[index];
    if (character === undefined) break;
    if (character === '"') break;

    if (character !== '\\') {
      output += character;
      continue;
    }

    const escaped = raw[index + 1];
    if (escaped === undefined) break;

    switch (escaped) {
      case '"':
        output += '"';
        index += 1;
        break;
      case '\\':
        output += '\\';
        index += 1;
        break;
      case '/':
        output += '/';
        index += 1;
        break;
      case 'b':
        output += '\b';
        index += 1;
        break;
      case 'f':
        output += '\f';
        index += 1;
        break;
      case 'n':
        output += '\n';
        index += 1;
        break;
      case 'r':
        output += '\r';
        index += 1;
        break;
      case 't':
        output += '\t';
        index += 1;
        break;
      case 'u': {
        const hex = raw.slice(index + 2, index + 6);
        if (!/^[0-9a-fA-F]{4}$/.test(hex)) return output;
        output += String.fromCharCode(Number.parseInt(hex, 16));
        index += 5;
        break;
      }
      default:
        // Escape inválido: mantém o caractere para não perder conteúdo.
        output += escaped;
        index += 1;
        break;
    }
  }

  return output;
}

export interface FieldExtractor {
  /** Alimenta um pedaço bruto e devolve apenas o texto novo já decodificado. */
  feed(chunk: string): string;
}

/**
 * Extrator tolerante a JSON cercado por texto: localiza o campo principal e
 * emite o valor conforme ele é decodificado.
 */
function findFieldStart(buffer: string, field: string): number {
  const pattern = new RegExp(`"${field}"\\s*:\\s*"`, 'g');

  for (const match of buffer.matchAll(pattern)) {
    const index = match.index;
    if (index === undefined) continue;
    // `\"campo\":` dentro de outra string JSON está escapado e não é a chave.
    if (index > 0 && buffer[index - 1] === '\\') continue;
    return index + match[0].length;
  }

  return -1;
}

export function createFieldExtractor(field: string): FieldExtractor {
  let buffer = '';
  let start = -1;
  let emitted = '';

  return {
    feed(chunk: string): string {
      buffer += chunk;

      if (start === -1) {
        start = findFieldStart(buffer, field);
        if (start === -1) return '';
      }

      const decoded = decodeJsonStringPrefix(buffer.slice(start));
      if (decoded.length <= emitted.length) return '';

      const delta = decoded.slice(emitted.length);
      emitted = decoded;
      return delta;
    },
  };
}
