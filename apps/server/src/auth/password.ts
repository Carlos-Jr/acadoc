import { randomBytes, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const scrypt = promisify(scryptCallback) as (
  password: string,
  salt: string,
  keylen: number,
) => Promise<Buffer>;

const SALT_BYTES = 16;
const KEY_LENGTH = 64;

export interface PasswordHash {
  hash: string;
  salt: string;
}

/** Gera o hash scrypt de uma senha com salt aleatório. */
export async function hashPassword(password: string): Promise<PasswordHash> {
  const salt = randomBytes(SALT_BYTES).toString('hex');
  const derived = await scrypt(password, salt, KEY_LENGTH);
  return { hash: derived.toString('hex'), salt };
}

/** Compara a senha informada com o hash armazenado em tempo constante. */
export async function verifyPassword(
  password: string,
  hash: string,
  salt: string,
): Promise<boolean> {
  const expected = Buffer.from(hash, 'hex');
  if (expected.length === 0) return false;

  const derived = await scrypt(password, salt, expected.length);
  if (derived.length !== expected.length) return false;
  return timingSafeEqual(derived, expected);
}

/** Hash descartável usado para manter o tempo de resposta quando o usuário não existe. */
export const DUMMY_PASSWORD_HASH = '00'.repeat(KEY_LENGTH);
export const DUMMY_PASSWORD_SALT = '00'.repeat(SALT_BYTES);
