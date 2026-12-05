/**
 * Configuração do Assistente guardada no banco (`app_settings`).
 *
 * Precedência: valores salvos pelo administrador > variáveis de ambiente >
 * padrões. A chave da API fica criptografada (AES-256-GCM) e nunca é devolvida
 * pela API: só a dica (primeiros 3 e últimos 4 caracteres).
 */
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import type {
  AdminSettings,
  AssistantAdminSettings,
  UpdateAdminSettingsRequest,
} from '@editmytex/shared';

import { appSecretFile, type Config as ServerConfig } from '../config.js';
import { getAssistantConfig, type AssistantConfig } from './config.js';
import { apiKeyHint, decryptSecret, encryptSecret } from './crypto.js';

const SETTINGS_ROW = 'assistant.settings';
const API_KEY_ROW = 'assistant.api_key';
const SECRET_BYTES = 32;

export type AssistantSettingsPatch = NonNullable<UpdateAdminSettingsRequest['assistant']>;

interface StoredAssistantSettings {
  enabled?: boolean;
  baseUrl?: string;
  model?: string;
  visionModel?: string;
  ratePerHour?: number;
}

/** Remove a barra final para o endpoint ser sempre `${baseUrl}/chat/completions`. */
export function normalizeBaseUrl(value: string): string {
  return value.trim().replace(/\/+$/, '');
}

/**
 * Segredo usado na criptografia: APP_SECRET do ambiente ou 32 bytes
 * aleatórios salvos em DATA_DIR/secret.key (permissão 0600).
 */
export function resolveAppSecret(
  config: ServerConfig,
  env: NodeJS.ProcessEnv = process.env,
): Buffer {
  const fromEnv = env.APP_SECRET?.trim() || config.appSecret;
  if (fromEnv) return Buffer.from(fromEnv, 'utf8');

  const file = appSecretFile(config);
  try {
    if (existsSync(file)) {
      const saved = readFileSync(file);
      if (saved.length > 0) return saved;
    }
  } catch {
    // Arquivo ilegível: gera um novo segredo abaixo.
  }

  const secret = randomBytes(SECRET_BYTES);
  mkdirSync(config.dataDir, { recursive: true });
  writeFileSync(file, secret, { mode: 0o600 });
  try {
    chmodSync(file, 0o600);
  } catch {
    // Sistemas sem permissões POSIX: o arquivo herda as do diretório.
  }
  return secret;
}

function isBoolean(value: unknown): value is boolean {
  return typeof value === 'boolean';
}

function nonEmptyString(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : undefined;
}

function validRate(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 1000
    ? value
    : undefined;
}

export interface AssistantSettingsStoreOptions {
  db: DatabaseSync;
  config: ServerConfig;
  env?: NodeJS.ProcessEnv;
}

export class AssistantSettingsStore {
  private readonly db: DatabaseSync;
  private readonly serverConfig: ServerConfig;
  private readonly env: NodeJS.ProcessEnv;
  private readonly encryptionSecret: Buffer;
  private cached: AssistantConfig | null = null;

  constructor(options: AssistantSettingsStoreOptions) {
    this.db = options.db;
    this.serverConfig = options.config;
    this.env = options.env ?? process.env;
    // Segredo pronto na inicialização: APP_SECRET ou DATA_DIR/secret.key.
    this.encryptionSecret = resolveAppSecret(this.serverConfig, this.env);
  }

  /** Configuração efetiva, com cache invalidado a cada alteração. */
  getEffective(): AssistantConfig {
    if (this.cached) return this.cached;

    const defaults = getAssistantConfig(this.env);
    const stored = this.readStoredSettings();
    const apiKey = this.readApiKey() ?? defaults.apiKey;

    const config: AssistantConfig = {
      enabled: stored.enabled ?? defaults.enabled,
      apiKey,
      baseUrl: stored.baseUrl ?? defaults.baseUrl,
      model: stored.model ?? defaults.model,
      visionModel: stored.visionModel ?? defaults.visionModel,
      ratePerHour: stored.ratePerHour ?? defaults.ratePerHour,
      timeoutMs: defaults.timeoutMs,
    };
    this.cached = config;
    return config;
  }

  /** Formato público do contrato: sem a chave, apenas `hasApiKey`/`apiKeyHint`. */
  getAdminSettings(): AdminSettings {
    const effective = this.getEffective();
    const assistant: AssistantAdminSettings = {
      enabled: effective.enabled,
      hasApiKey: effective.apiKey !== null,
      apiKeyHint: effective.apiKey ? apiKeyHint(effective.apiKey) : null,
      baseUrl: effective.baseUrl,
      model: effective.model,
      visionModel: effective.visionModel,
      ratePerHour: effective.ratePerHour,
    };
    return { assistant };
  }

  /** Aplica um conjunto parcial de configurações e devolve o estado público. */
  update(patch: AssistantSettingsPatch): AdminSettings {
    const stored = this.readStoredSettings();

    if (patch.enabled !== undefined) stored.enabled = patch.enabled;
    if (patch.baseUrl !== undefined) stored.baseUrl = normalizeBaseUrl(patch.baseUrl);
    if (patch.model !== undefined) stored.model = patch.model.trim();
    if (patch.visionModel !== undefined) stored.visionModel = patch.visionModel.trim();
    if (patch.ratePerHour !== undefined) stored.ratePerHour = patch.ratePerHour;

    if (Object.keys(stored).length > 0) {
      this.writeSetting(SETTINGS_ROW, JSON.stringify(stored));
    }

    if (patch.apiKey !== undefined) {
      if (patch.apiKey === null) {
        this.deleteSetting(API_KEY_ROW);
      } else {
        this.writeSetting(API_KEY_ROW, encryptSecret(this.secret(), patch.apiKey.trim()));
      }
    }

    this.cached = null;
    return this.getAdminSettings();
  }

  /** Esquece o cache (usado ao trocar variáveis de ambiente em testes). */
  invalidate(): void {
    this.cached = null;
  }

  private secret(): Buffer {
    return this.encryptionSecret;
  }

  private readSetting(key: string): string | null {
    const row = this.db
      .prepare('SELECT value FROM app_settings WHERE key = ?')
      .get(key) as { value: string | null } | undefined;
    return row?.value ?? null;
  }

  private writeSetting(key: string, value: string): void {
    this.db
      .prepare(
        `INSERT INTO app_settings (key, value, updated_at) VALUES (?, ?, ?)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
      )
      .run(key, value, new Date().toISOString());
  }

  private deleteSetting(key: string): void {
    this.db.prepare('DELETE FROM app_settings WHERE key = ?').run(key);
  }

  private readStoredSettings(): StoredAssistantSettings {
    const raw = this.readSetting(SETTINGS_ROW);
    if (!raw) return {};

    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      return {};
    }
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return {};

    const record = parsed as Record<string, unknown>;
    const stored: StoredAssistantSettings = {};
    if (isBoolean(record['enabled'])) stored.enabled = record['enabled'];

    const baseUrl = nonEmptyString(record['baseUrl']);
    if (baseUrl) stored.baseUrl = normalizeBaseUrl(baseUrl);

    const model = nonEmptyString(record['model']);
    if (model) stored.model = model;

    const visionModel = nonEmptyString(record['visionModel']);
    if (visionModel) stored.visionModel = visionModel;

    const ratePerHour = validRate(record['ratePerHour']);
    if (ratePerHour !== undefined) stored.ratePerHour = ratePerHour;

    return stored;
  }

  private readApiKey(): string | null {
    const token = this.readSetting(API_KEY_ROW);
    if (!token) return null;

    try {
      const decrypted = decryptSecret(this.secret(), token).trim();
      return decrypted === '' ? null : decrypted;
    } catch {
      // Segredo trocado ou token corrompido: comporta-se como chave ausente.
      return null;
    }
  }
}

export function createAssistantSettingsStore(
  options: AssistantSettingsStoreOptions,
): AssistantSettingsStore {
  return new AssistantSettingsStore(options);
}
