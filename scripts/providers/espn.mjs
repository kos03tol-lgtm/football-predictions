import { buildMatchSlug, isTopMatch } from '../utils.mjs';

const SITE_BASE = 'https://site.api.espn.com/apis/site/v2/sports/soccer';
const V2_BASE = 'https://site.api.espn.com/apis/v2/sports/soccer';

function ymdToEspnDate(ymd) {
  return String(ymd || '').slice(0, 10).replace(/-/g, '');
}

async function espnFetch(url) {
  const res = await fetch(url, {
    headers: { 'User-Agent': 'Mozilla/5.0' },
    signal: AbortSignal.timeout(10000),
  });
  if (!res.ok) {
    throw new Error(`ESPN HTTP ${res.status} for ${url}`);
  }
  return res.json();
}

function parseStandingMap(standingsJson) {
  const map = new Map();
  const entries = standingsJson?.children?.[0]?.standings?.entries || [];
  for (const entry of entries) {
    const teamId = String(entry?.team?.id || '');
    const teamName = String(entry?.team?.displayName || '');
    const stat = (name) => {
      const found = (entry.stats || []).find((s) => s.name === name);
      return typeof found?.value === 'number' ? found.value : 0;
    };
    const row = {
      position: stat('rank'),
      points: stat('points'),
      played: stat('gamesPlayed'),
      won: stat('wins'),
      draw: stat('ties'),
      lost: stat('losses'),
      goalsFor: stat('pointsFor'),
      goalsAgainst: stat('pointsAgainst'),
    };
    if (teamId) map.set(teamId, row);
    if (teamName) map.set(teamName.toLowerCase(), row);
  }
  return map;
}

function formStringToLast5(formStr) {
  if (!formStr || typeof formStr !== 'string') return [];
  return formStr
    .trim()
    .toUpperCase()
    .split('')
    .filter((ch) => ch === 'W' || ch === 'D' || ch === 'L')
    .slice(0, 5)
    .map((res, idx) => ({
      date: '',
      opponent: `Матч ${idx + 1}`,
      score: res === 'W' ? 'Победа' : res === 'L' ? 'Поражение' : 'Ничья',
      result: res,
      isHome: false,
    }));
}

/**
 * Fetch upcoming matches from ESPN's free public JSON endpoints (e.g. rus.1 for RPL).
 */
export async function fetchEspnLeagueMatches({ dateYmd, leaguesConfig, maxMatches = 6 }) {
  const leagues = leaguesConfig.espnLeagues || [];
  if (leagues.length === 0) return [];

  const espnDate = ymdToEspnDate(dateYmd);
  const results = [];

  for (const league of leagues) {
    let scoreboard;
    try {
      scoreboard = await espnFetch(`${SITE_BASE}/${league.slug}/scoreboard?dates=${espnDate}`);
    } catch (err) {
      console.warn(`[espn] Failed to fetch ${league.code} (${league.slug}): ${err.message}`);
      continue;
    }

    const upcoming = (scoreboard.events || [])
      .filter((ev) => ev?.status?.type?.state === 'pre')
      .slice(0, maxMatches);

    if (upcoming.length === 0) continue;

    let standingsMap = new Map();
    try {
      const stJson = await espnFetch(`${V2_BASE}/${league.slug}/standings`);
      standingsMap = parseStandingMap(stJson);
    } catch {
      // standings optional
    }

    for (const ev of upcoming) {
      const comp = ev.competitions?.[0];
      const homeComp = comp?.competitors?.find((c) => c.homeAway === 'home');
      const awayComp = comp?.competitors?.find((c) => c.homeAway === 'away');
      if (!homeComp || !awayComp) continue;

      const homeName = homeComp.team?.displayName || 'Home';
      const awayName = awayComp.team?.displayName || 'Away';
      const homeShort = homeComp.team?.shortDisplayName || homeName;
      const awayShort = awayComp.team?.shortDisplayName || awayName;
      const kickoffUtc = ev.date;

      results.push({
        slug: buildMatchSlug(kickoffUtc, homeName, awayName),
        source: 'espn',
        externalId: String(ev.id),
        espnLeagueSlug: league.slug,
        apiFootballFixtureId: null,
        league: {
          code: league.code,
          name: league.name,
          country: league.country,
        },
        kickoffUtc,
        isTopMatch: isTopMatch(homeName, awayName, league.code, leaguesConfig.topTeamsKeywords),
        status: 'scheduled',
        home: {
          name: homeName,
          shortName: homeShort,
          standing: standingsMap.get(String(homeComp.team?.id || '')) || standingsMap.get(homeName.toLowerCase()) || null,
          last5: formStringToLast5(homeComp.form),
          injuries: [],
        },
        away: {
          name: awayName,
          shortName: awayShort,
          standing: standingsMap.get(String(awayComp.team?.id || '')) || standingsMap.get(awayName.toLowerCase()) || null,
          last5: formStringToLast5(awayComp.form),
          injuries: [],
        },
        h2h: [],
        odds: null,
      });
    }
  }

  return results;
}

/**
 * Fetch final match score & status from ESPN for settlement.
 */
export async function getEspnMatchResult(externalId, kickoffUtc, leagueSlug = 'rus.1') {
  const espnDate = ymdToEspnDate(kickoffUtc);
  const scoreboard = await espnFetch(`${SITE_BASE}/${leagueSlug}/scoreboard?dates=${espnDate}`);
  const ev = (scoreboard.events || []).find((e) => String(e.id) === String(externalId));
  if (!ev) return null;

  const st = ev.status?.type;
  const name = String(st?.name || '');

  if (st?.completed || st?.state === 'post') {
    const comp = ev.competitions?.[0];
    const homeComp = comp?.competitors?.find((c) => c.homeAway === 'home');
    const awayComp = comp?.competitors?.find((c) => c.homeAway === 'away');
    return {
      status: 'finished',
      homeScore: Number(homeComp?.score ?? 0),
      awayScore: Number(awayComp?.score ?? 0),
    };
  }
  if (name.includes('POSTPONED')) {
    return { status: 'postponed', homeScore: null, awayScore: null };
  }
  if (name.includes('CANCEL')) {
    return { status: 'cancelled', homeScore: null, awayScore: null };
  }
  return { status: 'scheduled', homeScore: null, awayScore: null };
}
