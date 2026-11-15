/**
 * Criptografia da chave da API guardada no banco.
 *
 * AES-256-GCM com IV aleatório por gravação; o token inclui a versão do
 * formato, o IV, a tag de autenticação e o texto cifrado. A chave de
 * criptografia nunca sai do servidor.
 */
import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
} from 'node:crypto';

const ALGORITHM = 'aes-256-gcm';
const FORMAT_VERSION = 'v1';
const IV_BYTES = 12;

/** Deriva 32 bytes determinísticos a partir do segredo do servidor. */
export function deriveEncryptionKey(secret: Buffer | string): Buffer {
  return createHash('sha256').update(secret).digest();
}

function toBase64Url(value: Buffer): string {
  return value.toString('base64url');
}

/** Criptografa um texto e devolve um token autocontido (`v1.iv.tag.dados`). */
export function encryptSecret(secret: Buffer | string, plaintext: string): string {
  const key = deriveEncryptionKey(secret);
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv(ALGORITHM, key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();

  return [
    FORMAT_VERSION,
    toBase64Url(iv),
    toBase64Url(tag),
    toBase64Url(encrypted),
  ].join('.');
}

/** Descriptografa um token gerado por `encryptSecret`. */
export function decryptSecret(secret: Buffer | string, token: string): string {
  const parts = token.split('.');
  if (parts.length !== 4 || parts[0] !== FORMAT_VERSION) {
    throw new Error('Formato de segredo desconhecido.');
  }

  const iv = Buffer.from(parts[1] ?? '', 'base64url');
  const tag = Buffer.from(parts[2] ?? '', 'base64url');
  const data = Buffer.from(parts[3] ?? '', 'base64url');
  if (iv.length !== IV_BYTES || tag.length === 0 || data.length === 0) {
    throw new Error('Segredo inválido.');
  }

  const decipher = createDecipheriv(ALGORITHM, deriveEncryptionKey(secret), iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
}

/** Dica da chave exibida ao administrador: 3 primeiros + … + 4 últimos. */
export function apiKeyHint(apiKey: string): string {
  const trimmed = apiKey.trim();
  if (trimmed.length <= 7) return '…';
  return `${trimmed.slice(0, 3)}…${trimmed.slice(-4)}`;
}
