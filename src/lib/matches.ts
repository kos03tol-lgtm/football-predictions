import fs from 'node:fs';
import path from 'node:path';
import type { MatchRecord, PredictionOutcome } from './types';

const MATCHES_DIR = path.resolve(process.cwd(), 'src', 'data', 'matches');

export function getAllMatches(): MatchRecord[] {
  if (!fs.existsSync(MATCHES_DIR)) return [];
  const files = fs.readdirSync(MATCHES_DIR).filter((f) => f.endsWith('.json'));
  const records = files.map((file) => {
    const raw = fs.readFileSync(path.join(MATCHES_DIR, file), 'utf8');
    return JSON.parse(raw) as MatchRecord;
  });

  return records.sort((a, b) => Date.parse(b.kickoffUtc) - Date.parse(a.kickoffUtc));
}

export function getSortedMatchesForHome(matches: MatchRecord[]): MatchRecord[] {
  const upcoming = matches
    .filter((m) => m.status === 'scheduled')
    .sort((a, b) => Date.parse(a.kickoffUtc) - Date.parse(b.kickoffUtc));
  const finished = matches
    .filter((m) => m.status !== 'scheduled')
    .sort((a, b) => Date.parse(b.kickoffUtc) - Date.parse(a.kickoffUtc));
  return [...upcoming, ...finished];
}

export function getUniqueLeagues(matches: MatchRecord[]): { code: string; name: string }[] {
  const map = new Map<string, string>();
  for (const m of matches) {
    if (!map.has(m.league.code)) {
      map.set(m.league.code, m.league.name);
    }
  }
  return Array.from(map.entries()).map(([code, name]) => ({ code, name }));
}

export function formatKickoffRu(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat('ru-RU', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Europe/Moscow',
  }).format(d) + ' МСК';
}

export function formatShortDateRu(ymd: string): string {
  const d = new Date(`${ymd}T12:00:00Z`);
  if (Number.isNaN(d.getTime())) return ymd;
  return new Intl.DateTimeFormat('ru-RU', {
    day: '2-digit',
    month: '2-digit',
    year: '2-digit',
  }).format(d);
}

export function getStatusMeta(status?: string | null): {
  label: string;
  className: string;
} {
  switch (status) {
    case 'finished':
      return { label: 'Завершён', className: 'badge-pending' };
    case 'postponed':
      return { label: 'Перенесён', className: 'badge-void' };
    case 'cancelled':
      return { label: 'Отменён', className: 'badge-void' };
    default:
      return { label: 'Скоро', className: 'badge-pending' };
  }
}

export function getOutcomeMeta(outcome?: PredictionOutcome | null): {
  label: string;
  className: string;
} {
  switch (outcome) {
    case 'hit':
      return { label: 'Зашёл', className: 'badge-hit' };
    case 'miss':
      return { label: 'Не зашёл', className: 'badge-miss' };
    case 'void':
      return { label: 'Возврат', className: 'badge-void' };
    default:
      return { label: 'Ожидается', className: 'badge-pending' };
  }
}

export function formResultRu(res: 'W' | 'D' | 'L'): string {
  if (res === 'W') return 'В';
  if (res === 'L') return 'П';
  return 'Н';
}

export function withBase(subpath = ''): string {
  const base = (import.meta.env.BASE_URL || '/').replace(/\/$/, '');
  const clean = subpath.replace(/^\/+/, '');
  return clean ? `${base}/${clean}` : `${base}/`;
}
