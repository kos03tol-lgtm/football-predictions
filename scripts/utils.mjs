import fs from 'node:fs';
import path from 'node:path';

export const PROJECT_ROOT = path.resolve(import.meta.dirname, '..');
export const MATCHES_DIR = path.join(PROJECT_ROOT, 'src', 'data', 'matches');
export const CONFIG_PATH = path.join(PROJECT_ROOT, 'config', 'leagues.json');

/**
 * Load .env file into process.env without external dependencies.
 */
export function loadEnv() {
  const envPath = path.join(PROJECT_ROOT, '.env');
  if (!fs.existsSync(envPath)) return;
  const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
  for (const raw of lines) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq === -1) continue;
    const key = line.slice(0, eq).trim();
    let val = line.slice(eq + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (!process.env[key]) {
      process.env[key] = val;
    }
  }
}

export function loadLeaguesConfig() {
  return JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8'));
}

const CYRILLIC_MAP = {
  а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'e', ж: 'zh', з: 'z',
  и: 'i', й: 'y', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r',
  с: 's', т: 't', у: 'u', ф: 'f', х: 'h', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'sch',
  ъ: '', ы: 'y', ь: '', э: 'e', ю: 'yu', я: 'ya',
};

export function slugify(text) {
  return String(text || '')
    .toLowerCase()
    .split('')
    .map((ch) => (CYRILLIC_MAP[ch] !== undefined ? CYRILLIC_MAP[ch] : ch))
    .join('')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
}

export function buildMatchSlug(dateIso, homeName, awayName) {
  const datePart = String(dateIso).slice(0, 10);
  return `${datePart}-${slugify(homeName)}-vs-${slugify(awayName)}`;
}

export function getDateOffsetYmd(offsetDays = 1) {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + offsetDays);
  return d.toISOString().slice(0, 10);
}

export function isTopMatch(homeName, awayName, leagueCode, keywords) {
  if (leagueCode === 'CL') return true;
  const hay = `${homeName} ${awayName}`.toLowerCase();
  let hits = 0;
  for (const kw of keywords || []) {
    if (hay.includes(kw.toLowerCase())) hits += 1;
  }
  return hits >= 1;
}

export function ensureMatchesDir() {
  fs.mkdirSync(MATCHES_DIR, { recursive: true });
}

export function readAllMatches() {
  ensureMatchesDir();
  const files = fs.readdirSync(MATCHES_DIR).filter((f) => f.endsWith('.json'));
  return files.map((file) => {
    const fullPath = path.join(MATCHES_DIR, file);
    return JSON.parse(fs.readFileSync(fullPath, 'utf8'));
  });
}

export function writeMatch(record) {
  ensureMatchesDir();
  const filePath = path.join(MATCHES_DIR, `${record.slug}.json`);
  fs.writeFileSync(filePath, JSON.stringify(record, null, 2) + '\n', 'utf8');
  return filePath;
}

export function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
