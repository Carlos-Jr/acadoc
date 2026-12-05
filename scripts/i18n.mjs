#!/usr/bin/env node
/**
 * Catálogo de textos da interface do editMytex.
 *
 * Todos os textos ficam em um único arquivo por idioma:
 * packages/shared/src/i18n/locales/<idioma>.json, com o texto em português
 * como chave e a tradução como valor. Para criar outro idioma, copie en.json
 * e traduza os valores.
 *
 *   node scripts/i18n.mjs sync    acrescenta os textos novos do código (com
 *                                 tradução vazia) e remove os que saíram
 *   node scripts/i18n.mjs check   falha se algum texto do código estiver sem
 *                                 tradução
 *
 * Os textos são as chamadas t('…') e tx('…') em apps/web/src, apps/server/src
 * e packages/shared/src.
 */
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SOURCES = ['apps/web/src', 'apps/server/src', 'packages/shared/src'];
const LOCALES_DIR = path.join(root, 'packages/shared/src/i18n/locales');

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) walk(full, out);
    else if (/\.(ts|tsx)$/.test(name) && !/\.test\.tsx?$/.test(name)) out.push(full);
  }
  return out;
}

function unescape(raw) {
  return raw.replace(/\\(u\{[0-9a-fA-F]+\}|u[0-9a-fA-F]{4}|x[0-9a-fA-F]{2}|.)/g, (_, seq) => {
    if (seq[0] === 'u') return String.fromCodePoint(parseInt(seq.replace(/[u{}]/g, ''), 16));
    if (seq[0] === 'x') return String.fromCharCode(parseInt(seq.slice(1), 16));
    return { n: '\n', r: '\r', t: '\t', 0: '\0' }[seq] ?? seq;
  });
}

/** Textos usados no código, na ordem em que aparecem. */
export function collectKeys() {
  const keys = new Map();
  const pattern = /\b(?:t|tx)\(\s*(?:'((?:\\.|[^'\\])*)'|"((?:\\.|[^"\\])*)")/g;
  for (const source of SOURCES) {
    for (const file of walk(path.join(root, source)).sort()) {
      const text = readFileSync(file, 'utf8');
      for (const match of text.matchAll(pattern)) {
        const key = unescape(match[1] ?? match[2]);
        if (!keys.has(key)) keys.set(key, path.relative(root, file));
      }
    }
  }
  return keys;
}

function localeFiles() {
  return readdirSync(LOCALES_DIR).filter((name) => name.endsWith('.json'));
}

/** Textos do código sem tradução num catálogo. */
export function missingTranslations(catalog) {
  return [...collectKeys().keys()].filter((key) => !catalog[key]);
}

function main(command) {
  const keys = collectKeys();

  if (command === 'sync') {
    for (const name of localeFiles()) {
      const file = path.join(LOCALES_DIR, name);
      const current = JSON.parse(readFileSync(file, 'utf8'));
      const next = {};
      for (const key of keys.keys()) next[key] = current[key] ?? '';
      const added = [...keys.keys()].filter((key) => !(key in current)).length;
      const removed = Object.keys(current).filter((key) => !keys.has(key)).length;
      writeFileSync(file, JSON.stringify(next, null, 2) + '\n');
      console.log(`${name}: ${keys.size} textos (${added} novos, ${removed} removidos)`);
    }
  } else if (command === 'check') {
    let failed = false;
    for (const name of localeFiles()) {
      const current = JSON.parse(readFileSync(path.join(LOCALES_DIR, name), 'utf8'));
      const missing = [...keys.keys()].filter((key) => !current[key]);
      if (missing.length) {
        failed = true;
        console.log(`${name}: ${missing.length} textos sem tradução`);
        for (const key of missing.slice(0, 30)) console.log(`  ${JSON.stringify(key)}  (${keys.get(key)})`);
      } else {
        console.log(`${name}: todos os ${keys.size} textos traduzidos`);
      }
    }
    process.exit(failed ? 1 : 0);
  } else {
    console.error('Uso: node scripts/i18n.mjs <sync|check>');
    process.exit(2);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv[2] ?? 'check');
}
