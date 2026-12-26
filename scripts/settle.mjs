import { loadEnv, readAllMatches, sleep, writeMatch } from './utils.mjs';
import { evaluatePrediction } from './evaluator.mjs';
import { getFootballDataMatchResult } from './providers/footballData.mjs';
import { getApiFootballMatchResult } from './providers/apiFootball.mjs';
import { getEspnMatchResult } from './providers/espn.mjs';

loadEnv();

const args = process.argv.slice(2);
const isMock = args.includes('--mock');

async function run() {
  const matches = readAllMatches();
  const nowMs = Date.now();
  const twoHoursMs = 2 * 60 * 60 * 1000;

  if (isMock) {
    const finishedCount = matches.filter((m) => m.status === 'finished').length;
    console.log(`[settle] --mock mode: verified ${finishedCount} finished matches out of ${matches.length} total.`);
    for (const m of matches.filter((x) => x.status === 'finished' && x.result)) {
      const recalc = evaluatePrediction(m.ai.market, m.result.homeScore, m.result.awayScore, m.status);
      if (recalc !== m.result.outcome) {
        m.result.outcome = recalc;
        m.updatedAt = new Date().toISOString();
        writeMatch(m);
        console.log(`  ~ updated outcome for ${m.slug} -> ${recalc}`);
      }
    }
    return;
  }

  const footballDataKey = process.env.FOOTBALL_DATA_API_KEY;
  const apiFootballKey = process.env.API_FOOTBALL_KEY;

  const pending = matches.filter((m) => {
    if (m.status !== 'scheduled') return false;
    const kickoffMs = Date.parse(m.kickoffUtc);
    return !Number.isNaN(kickoffMs) && nowMs - kickoffMs >= twoHoursMs;
  });

  console.log(`[settle] Checking ${pending.length} pending matches past kickoff...`);
  let updated = 0;

  for (const m of pending) {
    try {
      let fetched = null;
      if (m.source === 'football-data' && footballDataKey) {
        await sleep(650);
        fetched = await getFootballDataMatchResult(m.externalId, footballDataKey);
      } else if (m.source === 'api-football' && apiFootballKey) {
        await sleep(300);
        fetched = await getApiFootballMatchResult(m.externalId, apiFootballKey);
      } else if (m.source === 'espn') {
        await sleep(250);
        fetched = await getEspnMatchResult(m.externalId, m.kickoffUtc, m.espnLeagueSlug || 'rus.1');
      }

      if (!fetched || fetched.status === 'scheduled') {
        continue;
      }

      const outcome = evaluatePrediction(
        m.ai.market,
        fetched.homeScore,
        fetched.awayScore,
        fetched.status,
      );

      const nowIso = new Date().toISOString();
      m.status = fetched.status;
      m.result = {
        homeScore: fetched.homeScore ?? 0,
        awayScore: fetched.awayScore ?? 0,
        outcome,
        settledAt: nowIso,
      };
      m.updatedAt = nowIso;

      writeMatch(m);
      updated += 1;
      console.log(
        `  + settled ${m.slug}: ${fetched.homeScore}:${fetched.awayScore} (${m.ai.market}) => ${outcome.toUpperCase()}`,
      );
    } catch (err) {
      console.error(`  ! failed to settle ${m.slug}: ${err.message}`);
    }
  }

  console.log(`[settle] Done. Settled ${updated} matches.`);
}

run().catch((err) => {
  console.error('[settle] Fatal error:', err);
  process.exit(1);
});
