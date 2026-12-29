#!/usr/bin/env node
// Regenerates data/pricing.json from the constants app.moshcode.sh charges by.
// The app lives in the moshcode repo (apps/pwa), not here, so the pricing page
// cannot import them: this reads the three source files that hold them and
// writes the numbers down, the same way sync-commands.mjs reads the README.
//
//   PACKS            apps/pwa/src/routes/credits.mjs   what POST /credits/buy sells
//   CHANNEL_COST     apps/pwa/src/lib/credits.mjs      credits per delivered notification
//   SIGNUP_BONUS     apps/pwa/src/lib/credits.mjs      credits a new account starts with
//
// It also confirms the purchase path the page's button leads to is still there
// (GET /dashboard behind sign-in, carrying the form that posts to /credits/buy),
// and fails if it is not: the page must not offer a checkout that is gone.
//
//   node scripts/sync-pricing.mjs            # rewrite data/pricing.json
//   node scripts/sync-pricing.mjs --check    # exit 1 if it would change
//   MOSHCODE_REPO=../moshcode …              # read a local checkout instead

import { readFile, writeFile } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = resolve(ROOT, 'data/pricing.json');
const REMOTE = 'https://raw.githubusercontent.com/moshcoder/moshcode/main';

export const SOURCES = {
  packs: 'apps/pwa/src/routes/credits.mjs',
  credits: 'apps/pwa/src/lib/credits.mjs',
  pages: 'apps/pwa/src/routes/pages.mjs',
};

/**
 * The object literal assigned to `export const <name>`, parsed.
 *
 * Only literals are understood: bare or quoted keys, numbers, nested objects.
 * Anything else (a call, a variable, arithmetic) is not valid JSON once the
 * keys are quoted, so it throws instead of publishing a guessed price.
 */
export function readConstObject(source, name) {
  const start = source.search(new RegExp(`export\\s+const\\s+${name}\\s*=\\s*\\{`));
  if (start === -1) throw new Error(`no \`export const ${name} = {\` found`);
  const open = source.indexOf('{', start);
  let depth = 0;
  let end = -1;
  for (let i = open; i < source.length; i++) {
    if (source[i] === '{') depth++;
    else if (source[i] === '}' && --depth === 0) {
      end = i;
      break;
    }
  }
  if (end === -1) throw new Error(`${name}: unbalanced braces`);
  const literal = source
    .slice(open, end + 1)
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\/\/[^\n]*/g, '')
    .replace(/([{,]\s*)([A-Za-z_$][\w$]*)\s*:/g, '$1"$2":')
    .replace(/,(\s*})/g, '$1');
  try {
    return JSON.parse(literal);
  } catch {
    throw new Error(`${name} is not a plain object literal any more: ${literal.replace(/\s+/g, ' ').slice(0, 160)}`);
  }
}

const isCount = (n) => Number.isInteger(n) && n >= 0;

/** `{ starter: { credits: 1000, usd: 5 }, … }` → `[{ id, credits, usd }, …]`, in source order. */
export function parsePacks(source) {
  const raw = readConstObject(source, 'PACKS');
  const packs = Object.entries(raw).map(([id, p]) => {
    const keys = p && typeof p === 'object' ? Object.keys(p).sort().join(',') : '';
    if (keys !== 'credits,usd') throw new Error(`pack ${id}: expected { credits, usd }, got { ${keys} }`);
    if (!isCount(p.credits) || p.credits === 0) throw new Error(`pack ${id}: credits must be a positive integer`);
    if (typeof p.usd !== 'number' || !Number.isFinite(p.usd) || p.usd <= 0)
      throw new Error(`pack ${id}: usd must be a positive number`);
    return { id, credits: p.credits, usd: p.usd };
  });
  if (!packs.length) throw new Error('PACKS is empty');
  return packs;
}

/** `{ push: 0, email: 1, … }`, every value a whole number of credits. */
export function parseChannelCost(source) {
  const raw = readConstObject(source, 'CHANNEL_COST');
  const kinds = Object.keys(raw);
  if (!kinds.length) throw new Error('CHANNEL_COST is empty');
  for (const kind of kinds)
    if (!isCount(raw[kind])) throw new Error(`CHANNEL_COST.${kind} must be a whole number of credits`);
  return raw;
}

export function parseSignupBonus(source) {
  const m = /export\s+const\s+SIGNUP_BONUS\s*=\s*(\d+)\s*;/.exec(source);
  if (!m) throw new Error('no `export const SIGNUP_BONUS = <integer>;` found');
  return Number(m[1]);
}

/**
 * Where a purchase starts: the signed-in page carrying the pack buttons, and
 * the route they post to. Both are read from the app's routes, not assumed.
 */
export function parseBuyPath({ packs, pages }) {
  const action = '/credits/buy';
  const page = '/dashboard';
  if (!new RegExp(`creditsRouter\\.post\\(\\s*["']${action}["']\\s*,\\s*requireAuth\\b`).test(packs))
    throw new Error(`the app no longer serves POST ${action} behind sign-in`);
  if (!new RegExp(`pagesRouter\\.get\\(\\s*["']${page}["']\\s*,\\s*requireAuth\\b`).test(pages))
    throw new Error(`the app no longer serves GET ${page} behind sign-in`);
  if (!new RegExp(`<form[^>]*\\baction=["']${action}["']`).test(pages))
    throw new Error(`the app's pages no longer carry the form that posts to ${action}`);
  return { page, action };
}

/** Everything the pricing page shows, from the three source texts. */
export function buildPricing({ packs, credits, pages }) {
  return {
    source: Object.fromEntries(Object.entries(SOURCES).map(([k, path]) => [k, `${REMOTE}/${path}`])),
    signupBonus: parseSignupBonus(credits),
    channelCost: parseChannelCost(credits),
    packs: parsePacks(packs),
    buy: parseBuyPath({ packs, pages }),
  };
}

async function readSource(path) {
  const local = process.env.MOSHCODE_REPO;
  if (local) return readFile(resolve(local, path), 'utf8');
  const res = await fetch(`${REMOTE}/${path}`);
  if (!res.ok) throw new Error(`GET ${REMOTE}/${path} → ${res.status}`);
  return res.text();
}

async function main() {
  const [packs, credits, pages] = await Promise.all([
    readSource(SOURCES.packs),
    readSource(SOURCES.credits),
    readSource(SOURCES.pages),
  ]);
  const pricing = buildPricing({ packs, credits, pages });
  const next = `${JSON.stringify(pricing, null, 2)}\n`;
  if (process.argv.includes('--check')) {
    const current = await readFile(OUT, 'utf8').catch(() => '');
    if (current !== next) {
      console.error('data/pricing.json is stale: run `bun run sync:pricing`');
      process.exit(1);
    }
    console.log(`pricing.json is current (${pricing.packs.length} packs)`);
    return;
  }
  await writeFile(OUT, next);
  console.log(`wrote ${pricing.packs.length} packs and ${Object.keys(pricing.channelCost).length} channel costs`);
}

if (import.meta.url === `file://${process.argv[1]}`) await main();
