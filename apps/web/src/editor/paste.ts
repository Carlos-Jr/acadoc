/**
 * Colagem de dados tabulares vindos do Excel, do Planilhas ou de um CSV.
 *
 * A primeira linha vira o cabeçalho da tabela. Colunas são completadas para
 * ficarem do mesmo tamanho da linha mais longa.
 */
import type { DocNode } from '@editmytex/shared';

export interface TabularData {
  rows: string[][];
}

function splitTsv(text: string): string[][] {
  return text
    .replace(/\r\n/g, '\n')
    .replace(/\n+$/, '')
    .split('\n')
    .map((line) => line.split('\t'));
}

/** Divide CSV simples (com suporte a campos entre aspas). */
function splitCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;

  const pushField = () => {
    row.push(field.trim());
    field = '';
  };
  const pushRow = () => {
    pushField();
    if (row.some((cell) => cell.length > 0)) rows.push(row);
    row = [];
  };

  for (let index = 0; index < text.length; index += 1) {
    const char = text[index]!;
    if (quoted) {
      if (char === '"' && text[index + 1] === '"') {
        field += '"';
        index += 1;
      } else if (char === '"') {
        quoted = false;
      } else {
        field += char;
      }
      continue;
    }
    if (char === '"' && field.length === 0) {
      quoted = true;
    } else if (char === ',' || char === ';') {
      pushField();
    } else if (char === '\n') {
      pushRow();
    } else if (char !== '\r') {
      field += char;
    }
  }
  if (field.length > 0 || row.length > 0) pushRow();
  return rows;
}

function balance(rows: string[][]): string[][] {
  const columns = Math.max(0, ...rows.map((row) => row.length));
  return rows.map((row) => {
    const cells = row.map((cell) => cell.trim());
    while (cells.length < columns) cells.push('');
    return cells;
  });
}

/** Interpreta o texto colado como tabela; `null` quando não parece tabular. */
export function parseTabularData(text: string): TabularData | null {
  const trimmed = text.trim();
  if (!trimmed) return null;

  const lines = trimmed.split('\n').filter((line) => line.trim().length > 0);
  if (lines.length < 2) return null;

  const usesTabs = lines.some((line) => line.includes('\t'));
  const rawRows = usesTabs ? splitTsv(trimmed) : splitCsv(trimmed);
  const rows = rawRows.map((row) => {
    const cells = [...row];
    while (cells.length > 1 && (cells[cells.length - 1] ?? '').trim() === '') cells.pop();
    return cells;
  });
  if (rows.length < 2) return null;

  const columns = rows[0]?.length ?? 0;
  if (columns < 2) return null;
  // Todas as linhas precisam ter o mesmo número de colunas: texto corrido com
  // vírgulas não deve virar tabela por engano.
  if (rows.some((row) => row.length !== columns)) return null;

  if (!usesTabs) {
    // CSV digitado ou colado costuma ter células curtas; frases terminadas em
    // ponto e com muitas palavras são texto corrido, não dados.
    const looksLikeProse = rows.some((row) =>
      row.some((cell) => /[.!?]$/.test(cell.trim()) || cell.trim().split(/\s+/).length > 8),
    );
    if (looksLikeProse) return null;
  }

  return { rows: balance(rows) };
}

/** Nó `table` do TipTap com a primeira linha como cabeçalho. */
export function tabularDataToTable(data: TabularData, attrs: { label?: string | null; caption?: string; source?: string } = {}): DocNode {
  const [header, ...body] = data.rows;
  const toCell = (text: string, type: 'tableHeader' | 'tableCell'): DocNode => ({
    type,
    content: [{ type: 'paragraph', content: text ? [{ type: 'text', text }] : [] }],
  });

  return {
    type: 'table',
    attrs: {
      caption: attrs.caption ?? '',
      label: attrs.label ?? null,
      source: attrs.source ?? '',
    },
    content: [
      {
        type: 'tableRow',
        content: (header ?? []).map((cell) => toCell(cell, 'tableHeader')),
      },
      ...body.map((row) => ({
        type: 'tableRow',
        content: row.map((cell) => toCell(cell, 'tableCell')),
      })),
    ],
  };
}
