/**
 * Configuração do servidor, derivada de variáveis de ambiente.
 * Todos os valores têm padrões seguros para desenvolvimento local.
 */
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/** Raiz do repositório (apps/server/src/config.ts -> ../../../). */
export const REPO_ROOT = fileURLToPath(new URL('../../../', import.meta.url));

export type NodeEnv = 'development' | 'production' | 'test';
/**
 * Motores aceitos: `pdflatex` (TeX Live do Docker), `xelatex` (TeX Live) e
 * `tectonic` (desenvolvimento local, que compila com XeTeX).
 */
export type PdfEngine = 'pdflatex' | 'xelatex' | 'tectonic';

export interface Config {
  nodeEnv: NodeEnv;
  isProduction: boolean;
  host: string;
  port: number;
  /** Diretório de dados persistentes (banco, imagens, builds). */
  dataDir: string;
  /** Diretório com academic.latex e csl/. */
  templatesDir: string;
  /** Diretório do build do frontend; null quando não deve servir estáticos. */
  webDist: string | null;
  adminUsername: string;
  adminPassword: string | null;
  /** Segredo do servidor (APP_SECRET); quando ausente, é gerado em DATA_DIR. */
  appSecret: string | null;
  /** Envia o cookie de sessão apenas por HTTPS. */
  cookieSecure: boolean;
  pandocBin: string;
  pdfEngine: PdfEngine;
  tectonicBin: string;
  /** pdftoppm (poppler-utils), usado nas pré-visualizações de figuras em PDF. */
  pdftoppmBin?: string;
  /** Tempo máximo de uma compilação em ms. */
  compileTimeoutMs: number;
}

function parseInteger(value: string | undefined, fallback: number): number {
  if (value === undefined || value.trim() === '') return fallback;
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function parsePort(value: string | undefined, fallback: number): number {
  if (value === undefined || value.trim() === '') return fallback;
  const parsed = Number.parseInt(value, 10);
  return Number.isInteger(parsed) && parsed >= 0 && parsed <= 65_535 ? parsed : fallback;
}

function parseBoolean(value: string | undefined): boolean | null {
  if (value === undefined) return null;
  const normalized = value.trim().toLowerCase();
  if (['1', 'true', 'sim', 'yes', 'on'].includes(normalized)) return true;
  if (['0', 'false', 'nao', 'não', 'no', 'off'].includes(normalized)) return false;
  return null;
}

function resolveNodeEnv(value: string | undefined): NodeEnv {
  if (value === 'production' || value === 'test') return value;
  return 'development';
}

function parsePdfEngine(value: string | undefined, isProduction: boolean): PdfEngine {
  const normalized = value?.trim().toLowerCase();
  if (normalized === 'pdflatex' || normalized === 'xelatex' || normalized === 'tectonic') {
    return normalized;
  }
  // Sem PDF_ENGINE: pdflatex em produção (TeX Live da imagem) e Tectonic no
  // desenvolvimento local.
  return isProduction ? 'pdflatex' : 'tectonic';
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const nodeEnv = resolveNodeEnv(env.NODE_ENV);
  const isProduction = nodeEnv === 'production';

  const dataDir = path.resolve(env.DATA_DIR?.trim() || './data');
  const templatesDir = path.resolve(env.TEMPLATES_DIR?.trim() || path.join(REPO_ROOT, 'templates'));

  const webDistEnv = env.WEB_DIST?.trim();
  const webDist = webDistEnv
    ? path.resolve(webDistEnv)
    : isProduction
      ? path.join(REPO_ROOT, 'apps', 'web', 'dist')
      : null;

  const cookieSecure = parseBoolean(env.COOKIE_SECURE) ?? isProduction;

  return {
    nodeEnv,
    isProduction,
    host: env.HOST?.trim() || '0.0.0.0',
    port: parsePort(env.PORT, 3000),
    dataDir,
    templatesDir,
    webDist,
    adminUsername: env.ADMIN_USERNAME?.trim() || 'admin',
    adminPassword: env.ADMIN_PASSWORD?.trim() || null,
    appSecret: env.APP_SECRET?.trim() || null,
    cookieSecure,
    pandocBin: env.PANDOC_BIN?.trim() || 'pandoc',
    pdfEngine: parsePdfEngine(env.PDF_ENGINE, isProduction),
    tectonicBin: env.TECTONIC_BIN?.trim() || 'tectonic',
    pdftoppmBin: env.PDFTOPPM_BIN?.trim() || 'pdftoppm',
    compileTimeoutMs: parseInteger(env.COMPILE_TIMEOUT_MS, 180_000),
  };
}

/**
 * Caminho padrão do arquivo do banco dentro de DATA_DIR. Instalações criadas
 * antes da troca do nome do projeto continuam usando o arquivo `acadoc.db`.
 */
export function databaseFile(config: Config): string {
  const current = path.join(config.dataDir, 'editmytex.db');
  const legacy = path.join(config.dataDir, 'acadoc.db');
  if (!existsSync(current) && existsSync(legacy)) return legacy;
  return current;
}

/** Diretório de arquivos de um projeto. */
export function projectDataDir(config: Config, projectId: string): string {
  return path.join(config.dataDir, 'projects', projectId);
}

/** Diretório de imagens de um projeto. */
export function projectImagesDir(config: Config, projectId: string): string {
  return path.join(projectDataDir(config, projectId), 'images');
}

/** Diretório exclusivo de um build de compilação. */
export function projectBuildDir(config: Config, projectId: string, jobId: string): string {
  return path.join(projectDataDir(config, projectId), 'builds', jobId);
}

/** Arquivo com o segredo gerado quando APP_SECRET não está definido. */
export function appSecretFile(config: Config): string {
  return path.join(config.dataDir, 'secret.key');
}
