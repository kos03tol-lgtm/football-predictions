import { buildMatchSlug, isTopMatch, sleep } from '../utils.mjs';

const BASE_URL = 'https://v3.football.api-sports.io';

function getCurrentSeasonYear(dateYmd) {
  const [yearStr, monthStr] = dateYmd.split('-');
  const year = Number(yearStr);
  const month = Number(monthStr);
  return month >= 7 ? year : year - 1;
}

async function afFetch(endpoint, apiKey) {
  const res = await fetch(`${BASE_URL}${endpoint}`, {
    headers: { 'x-apisports-key': apiKey },
  });
  if (!res.ok) {
    throw new Error(`API-Football ${endpoint} HTTP ${res.status}`);
  }
  const json = await res.json();
  if (json.errors && Object.keys(json.errors).length > 0) {
    throw new Error(`API-Football error: ${JSON.stringify(json.errors)}`);
  }
  return json.response || [];
}

function parseOddsResponse(oddsResponse) {
  const first = oddsResponse?.[0];
  const bookmaker = first?.bookmakers?.[0];
  if (!bookmaker) return null;

  const odds = {
    home: null,
    draw: null,
    away: null,
    over25: null,
    under25: null,
    bttsYes: null,
    bookmaker: bookmaker.name || null,
  };

  for (const bet of bookmaker.bets || []) {
    const name = String(bet.name || '').toLowerCase();
    if (name === 'match winner') {
      for (const v of bet.values || []) {
        if (v.value === 'Home') odds.home = Number(v.odd);
        if (v.value === 'Draw') odds.draw = Number(v.odd);
        if (v.value === 'Away') odds.away = Number(v.odd);
      }
    } else if (name.includes('goals over/under')) {
      for (const v of bet.values || []) {
        if (v.value === 'Over 2.5') odds.over25 = Number(v.odd);
        if (v.value === 'Under 2.5') odds.under25 = Number(v.odd);
      }
    } else if (name.includes('both teams score')) {
      for (const v of bet.values || []) {
        if (v.value === 'Yes') odds.bttsYes = Number(v.odd);
      }
    }
  }

  return odds;
}

function mapAfLast5(fixtures, teamId) {
  return (fixtures || []).slice(0, 5).map((f) => {
    const isHome = f.teams?.home?.id === teamId;
    const myScore = isHome ? f.goals?.home : f.goals?.away;
    const oppScore = isHome ? f.goals?.away : f.goals?.home;
    const opponent = isHome ? f.teams?.away?.name : f.teams?.home?.name;

    let result = 'D';
    if (typeof myScore === 'number' && typeof oppScore === 'number') {
      if (myScore > oppScore) result = 'W';
      else if (myScore < oppScore) result = 'L';
    }

    return {
      date: String(f.fixture?.date || '').slice(0, 10),
      opponent: opponent || 'Соперник',
      score: `${myScore ?? '-'}:${oppScore ?? '-'}`,
      result,
      isHome,
    };
  });
}

async function fetchFixtureInjuries(fixtureId, homeTeamId, awayTeamId, apiKey) {
  try {
    await sleep(300);
    const rows = await afFetch(`/injuries?fixture=${fixtureId}`, apiKey);
    const home = [];
    const away = [];
    for (const r of rows) {
      const label = `${r.player?.name || 'Игрок'} (${r.player?.reason || 'травма'})`;
      if (r.team?.id === homeTeamId && home.length < 5) home.push(label);
      if (r.team?.id === awayTeamId && away.length < 5) away.push(label);
    }
    return { home, away };
  } catch {
    return { home: [], away: [] };
  }
}

async function fetchFixtureOdds(fixtureId, apiKey) {
  try {
    await sleep(300);
    const rows = await afFetch(`/odds?fixture=${fixtureId}`, apiKey);
    return parseOddsResponse(rows);
  } catch {
    return null;
  }
}

/**
 * Fetch scheduled matches for API-Football leagues (e.g. RPL league 235).
 */
export async function fetchApiFootballLeagueMatches({ dateYmd, leaguesConfig, apiKey, maxMatches = 6 }) {
  if (!apiKey) return [];

  const season = getCurrentSeasonYear(dateYmd);
  const results = [];

  for (const league of leaguesConfig.apiFootballLeagues || []) {
    let fixtures = [];
    try {
      fixtures = await afFetch(`/fixtures?league=${league.id}&season=${season}&date=${dateYmd}`, apiKey);
    } catch (err) {
      console.warn(`[api-football] Failed to fetch league ${league.code}: ${err.message}`);
      continue;
    }

    const scheduled = fixtures
      .filter((f) => ['NS', 'TBD'].includes(f.fixture?.status?.short))
      .slice(0, maxMatches);

    if (scheduled.length === 0) continue;

    // Fetch league standings once
    const standingsMap = new Map();
    try {
      await sleep(300);
      const st = await afFetch(`/standings?league=${league.id}&season=${season}`, apiKey);
      const table = st?.[0]?.league?.standings?.[0] || [];
      for (const row of table) {
        standingsMap.set(row.team?.id, {
          position: row.rank,
          points: row.points,
          played: row.all?.played ?? 0,
          won: row.all?.win ?? 0,
          draw: row.all?.draw ?? 0,
          lost: row.all?.lose ?? 0,
          goalsFor: row.all?.goals?.for ?? 0,
          goalsAgainst: row.all?.goals?.against ?? 0,
        });
      }
    } catch {
      // ignore standings failure
    }

    for (const f of scheduled) {
      const fixtureId = f.fixture?.id;
      const homeId = f.teams?.home?.id;
      const awayId = f.teams?.away?.id;
      const homeName = f.teams?.home?.name || 'Home';
      const awayName = f.teams?.away?.name || 'Away';

      let homeLast5 = [];
      let awayLast5 = [];
      let h2h = [];

      try {
        await sleep(300);
        const hFix = await afFetch(`/fixtures?team=${homeId}&last=5`, apiKey);
        homeLast5 = mapAfLast5(hFix, homeId);
      } catch { /* noop */ }

      try {
        await sleep(300);
        const aFix = await afFetch(`/fixtures?team=${awayId}&last=5`, apiKey);
        awayLast5 = mapAfLast5(aFix, awayId);
      } catch { /* noop */ }

      try {
        await sleep(300);
        const h2hFix = await afFetch(`/fixtures/headtohead?h2h=${homeId}-${awayId}&last=5`, apiKey);
        h2h = h2hFix.slice(0, 5).map((hm) => ({
          date: String(hm.fixture?.date || '').slice(0, 10),
          homeTeam: hm.teams?.home?.name || '',
          awayTeam: hm.teams?.away?.name || '',
          homeScore: hm.goals?.home ?? 0,
          awayScore: hm.goals?.away ?? 0,
        }));
      } catch { /* noop */ }

      const injuries = await fetchFixtureInjuries(fixtureId, homeId, awayId, apiKey);
      const odds = await fetchFixtureOdds(fixtureId, apiKey);

      results.push({
        slug: buildMatchSlug(f.fixture?.date, homeName, awayName),
        source: 'api-football',
        externalId: String(fixtureId),
        apiFootballFixtureId: fixtureId,
        league: {
          code: league.code,
          name: league.name,
          country: league.country,
        },
        kickoffUtc: f.fixture?.date,
        isTopMatch: isTopMatch(homeName, awayName, league.code, leaguesConfig.topTeamsKeywords),
        status: 'scheduled',
        home: {
          name: homeName,
          shortName: homeName,
          standing: standingsMap.get(homeId) || null,
          last5: homeLast5,
          injuries: injuries.home,
        },
        away: {
          name: awayName,
          shortName: awayName,
          standing: standingsMap.get(awayId) || null,
          last5: awayLast5,
          injuries: injuries.away,
        },
        h2h,
        odds,
      });
    }
  }

  return results;
}

/**
 * Enrich top matches sourced from football-data.org with injuries & odds from API-Football.
 * Uses 1 daily fixtures lookup + up to 2 requests per top match (injuries + odds).
 */
export async function enrichTopMatchesWithApiFootball({ matches, dateYmd, apiKey, maxEnrichments = 3 }) {
  if (!apiKey || maxEnrichments <= 0) return matches;

  const candidates = matches.filter((m) => m.source === 'football-data' && m.isTopMatch).slice(0, maxEnrichments);
  if (candidates.length === 0) return matches;

  let dayFixtures = [];
  try {
    dayFixtures = await afFetch(`/fixtures?date=${dateYmd}`, apiKey);
  } catch (err) {
    console.warn(`[api-football] Enrich lookup failed: ${err.message}`);
    return matches;
  }

  const normalize = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');

  for (const match of candidates) {
    const hKey = normalize(match.home.shortName || match.home.name).slice(0, 6);
    const aKey = normalize(match.away.shortName || match.away.name).slice(0, 6);

    const found = dayFixtures.find((f) => {
      const fh = normalize(f.teams?.home?.name);
      const fa = normalize(f.teams?.away?.name);
      return fh.includes(hKey) && fa.includes(aKey);
    });

    if (!found) continue;

    const fixtureId = found.fixture?.id;
    match.apiFootballFixtureId = fixtureId;

    const injuries = await fetchFixtureInjuries(fixtureId, found.teams?.home?.id, found.teams?.away?.id, apiKey);
    match.home.injuries = injuries.home;
    match.away.injuries = injuries.away;

    const odds = await fetchFixtureOdds(fixtureId, apiKey);
    if (odds) match.odds = odds;
  }

  return matches;
}

/**
 * Fetch final match status & score from API-Football for settlement.
 */
export async function getApiFootballMatchResult(fixtureId, apiKey) {
  if (!apiKey) return null;
  const rows = await afFetch(`/fixtures?id=${fixtureId}`, apiKey);
  const f = rows?.[0];
  if (!f) return null;

  const code = f.fixture?.status?.short;
  if (['FT', 'AET', 'PEN'].includes(code)) {
    return {
      status: 'finished',
      homeScore: f.goals?.home,
      awayScore: f.goals?.away,
    };
  }
  if (['PST', 'SUSP', 'INT'].includes(code)) {
    return { status: 'postponed', homeScore: null, awayScore: null };
  }
  if (['CANC', 'ABD', 'AWD', 'WO'].includes(code)) {
    return { status: 'cancelled', homeScore: null, awayScore: null };
  }
  return { status: 'scheduled', homeScore: null, awayScore: null };
}
