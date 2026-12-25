import { buildMatchSlug, isTopMatch, sleep } from '../utils.mjs';

const BASE_URL = 'https://api.football-data.org/v4';

async function fdFetch(endpoint, apiKey, retries = 2) {
  for (let attempt = 0; attempt <= retries; attempt++) {
    const res = await fetch(`${BASE_URL}${endpoint}`, {
      headers: { 'X-Auth-Token': apiKey },
    });
    if (res.status === 429 && attempt < retries) {
      // Free tier is 10 requests/minute — wait politely and retry
      await sleep(15000);
      continue;
    }
    if (!res.ok) {
      throw new Error(`football-data.org ${endpoint} HTTP ${res.status}`);
    }
    return res.json();
  }
}

function addDaysYmd(ymd, days) {
  const d = new Date(`${ymd}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function mapStandingRow(row) {
  if (!row) return null;
  return {
    position: row.position,
    points: row.points,
    played: row.playedGames,
    won: row.won,
    draw: row.draw,
    lost: row.lost,
    goalsFor: row.goalsFor,
    goalsAgainst: row.goalsAgainst,
  };
}

function mapTeamLast5(matches, teamId) {
  return (matches || []).slice(0, 5).map((m) => {
    const isHome = m.homeTeam?.id === teamId;
    const myScore = isHome ? m.score?.fullTime?.home : m.score?.fullTime?.away;
    const oppScore = isHome ? m.score?.fullTime?.away : m.score?.fullTime?.home;
    const opponent = isHome
      ? (m.awayTeam?.shortName || m.awayTeam?.name || 'Соперник')
      : (m.homeTeam?.shortName || m.homeTeam?.name || 'Соперник');

    let result = 'D';
    if (typeof myScore === 'number' && typeof oppScore === 'number') {
      if (myScore > oppScore) result = 'W';
      else if (myScore < oppScore) result = 'L';
    }

    return {
      date: String(m.utcDate || '').slice(0, 10),
      opponent,
      score: `${myScore ?? '-'}:${oppScore ?? '-'}`,
      result,
      isHome,
    };
  });
}

/**
 * Fetch scheduled matches for a given YYYY-MM-DD date from football-data.org.
 */
export async function fetchFootballDataMatches({ dateYmd, leaguesConfig, apiKey, maxMatches = 8 }) {
  if (!apiKey) return [];

  const leagueByCode = new Map(leaguesConfig.footballDataLeagues.map((l) => [l.code, l]));
  const codes = leaguesConfig.footballDataLeagues.map((l) => l.code).join(',');
  // football-data.org v4 treats dateTo as exclusive
  const dateToExclusive = addDaysYmd(dateYmd, 1);

  const data = await fdFetch(`/matches?competitions=${codes}&dateFrom=${dateYmd}&dateTo=${dateToExclusive}`, apiKey);
  const rawMatches = (data.matches || [])
    .filter((m) => (m.status === 'SCHEDULED' || m.status === 'TIMED') && String(m.utcDate || '').startsWith(dateYmd))
    .slice(0, maxMatches);

  const standingsCache = new Map();
  const teamFormCache = new Map();
  const results = [];

  for (const m of rawMatches) {
    const compCode = m.competition?.code;
    const leagueMeta = leagueByCode.get(compCode) || {
      code: compCode || 'EU',
      name: m.competition?.name || 'Европа',
      country: 'Европа',
    };

    // Standings per competition (cached)
    if (!standingsCache.has(compCode)) {
      try {
        await sleep(650);
        const stData = await fdFetch(`/competitions/${compCode}/standings`, apiKey);
        const totalTable = (stData.standings || []).find((s) => s.type === 'TOTAL')?.table || [];
        const byTeamId = new Map(totalTable.map((row) => [row.team?.id, mapStandingRow(row)]));
        standingsCache.set(compCode, byTeamId);
      } catch {
        standingsCache.set(compCode, new Map());
      }
    }

    const tableMap = standingsCache.get(compCode);
    const homeId = m.homeTeam?.id;
    const awayId = m.awayTeam?.id;

    // Last 5 matches for each team
    for (const tid of [homeId, awayId]) {
      if (tid && !teamFormCache.has(tid)) {
        try {
          await sleep(650);
          const formRes = await fdFetch(`/teams/${tid}/matches?status=FINISHED&limit=5`, apiKey);
          teamFormCache.set(tid, mapTeamLast5(formRes.matches, tid));
        } catch {
          teamFormCache.set(tid, []);
        }
      }
    }

    // H2H
    let h2h = [];
    try {
      await sleep(650);
      const h2hRes = await fdFetch(`/matches/${m.id}/head2head?limit=5`, apiKey);
      h2h = (h2hRes.matches || [])
        .filter((hm) => hm.status === 'FINISHED')
        .slice(0, 5)
        .map((hm) => ({
          date: String(hm.utcDate || '').slice(0, 10),
          homeTeam: hm.homeTeam?.shortName || hm.homeTeam?.name || '',
          awayTeam: hm.awayTeam?.shortName || hm.awayTeam?.name || '',
          homeScore: hm.score?.fullTime?.home ?? 0,
          awayScore: hm.score?.fullTime?.away ?? 0,
        }));
    } catch {
      h2h = [];
    }

    const homeName = m.homeTeam?.name || 'Home';
    const awayName = m.awayTeam?.name || 'Away';

    results.push({
      slug: buildMatchSlug(m.utcDate, homeName, awayName),
      source: 'football-data',
      externalId: String(m.id),
      apiFootballFixtureId: null,
      league: {
        code: leagueMeta.code,
        name: leagueMeta.name,
        country: leagueMeta.country,
      },
      kickoffUtc: m.utcDate,
      isTopMatch: isTopMatch(homeName, awayName, leagueMeta.code, leaguesConfig.topTeamsKeywords),
      status: 'scheduled',
      home: {
        name: homeName,
        shortName: m.homeTeam?.shortName || homeName,
        standing: tableMap.get(homeId) || null,
        last5: teamFormCache.get(homeId) || [],
        injuries: [],
      },
      away: {
        name: awayName,
        shortName: m.awayTeam?.shortName || awayName,
        standing: tableMap.get(awayId) || null,
        last5: teamFormCache.get(awayId) || [],
        injuries: [],
      },
      h2h,
      odds: null,
    });
  }

  return results;
}

/**
 * Fetch final match status & score from football-data.org for settlement.
 */
export async function getFootballDataMatchResult(externalId, apiKey) {
  if (!apiKey) return null;
  const m = await fdFetch(`/matches/${externalId}`, apiKey);

  if (m.status === 'FINISHED') {
    return {
      status: 'finished',
      homeScore: m.score?.fullTime?.home,
      awayScore: m.score?.fullTime?.away,
    };
  }
  if (m.status === 'POSTPONED') {
    return { status: 'postponed', homeScore: null, awayScore: null };
  }
  if (m.status === 'CANCELLED') {
    return { status: 'cancelled', homeScore: null, awayScore: null };
  }
  return { status: 'scheduled', homeScore: null, awayScore: null };
}
