import { createHash } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';

/**
 * Armazenamento endereçado por conteúdo.
 *
 * Todo objeto do histórico (conteúdo de capítulo, configurações, bibliografia,
 * siglas e a árvore do projeto) é serializado em JSON canônico — chaves de
 * objeto ordenadas, arrays preservados — e identificado pelo SHA-256 desse
 * texto. Objetos iguais produzem o mesmo hash e nunca são gravados duas vezes.
 */

type JsonValue =
  | string
  | number
  | boolean
  | null
  | JsonValue[]
  | { [key: string]: JsonValue };

function sortValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortValue);
  if (value !== null && typeof value === 'object') {
    const sorted: Record<string, unknown> = {};
    for (const key of Object.keys(value as Record<string, unknown>).sort()) {
      sorted[key] = sortValue((value as Record<string, unknown>)[key]);
    }
    return sorted;
  }
  return value;
}

/** JSON canônico: mesmas chaves sempre na mesma ordem. */
export function canonicalJson(value: unknown): string {
  return JSON.stringify(sortValue(value) as JsonValue);
}

/** SHA-256 (hexadecimal) de um texto já canônico. */
export function hashContent(canonical: string): string {
  return createHash('sha256').update(canonical, 'utf8').digest('hex');
}

/** Identificador de conteúdo de um valor qualquer. */
export function contentHash(value: unknown): string {
  return hashContent(canonicalJson(value));
}

interface BlobRow {
  hash: string;
  data: string;
  size: number;
  created_at: string;
}

/**
 * Grava o valor como blob e devolve o hash. Se o mesmo conteúdo já existir,
 * o registro antigo é reaproveitado (nada é duplicado).
 */
export function storeBlob(
  db: DatabaseSync,
  value: unknown,
  createdAt: string,
): string {
  const data = canonicalJson(value);
  const hash = hashContent(data);
  db.prepare(
    `INSERT OR IGNORE INTO blobs (hash, data, size, created_at) VALUES (?, ?, ?, ?)`,
  ).run(hash, data, Buffer.byteLength(data, 'utf8'), createdAt);
  return hash;
}

/** Lê e desserializa o blob; `null` quando ele não existe (ou está corrompido). */
export function readBlob<T>(db: DatabaseSync, hash: string): T | null {
  const row = db.prepare('SELECT data FROM blobs WHERE hash = ?').get(hash) as
    | Pick<BlobRow, 'data'>
    | undefined;
  if (!row) return null;
  try {
    return JSON.parse(row.data) as T;
  } catch {
    return null;
  }
}

/** Lista os hashes gravados (usado pela poda e pelos testes). */
export function listBlobHashes(db: DatabaseSync): string[] {
  const rows = db.prepare('SELECT hash FROM blobs').all() as unknown as { hash: string }[];
  return rows.map((row) => row.hash);
}

/** Soma dos tamanhos gravados, em bytes (usada para medir o crescimento do banco). */
export function totalBlobBytes(db: DatabaseSync): number {
  const row = db.prepare('SELECT COALESCE(SUM(size), 0) AS total FROM blobs').get() as {
    total: number;
  };
  return Number(row.total);
}
