import fs from 'node:fs';
import path from 'node:path';
import {
  MATCHES_DIR,
  ensureMatchesDir,
  getDateOffsetYmd,
  loadEnv,
  loadLeaguesConfig,
  writeMatch,
} from './utils.mjs';
import { fetchFootballDataMatches } from './providers/footballData.mjs';
import {
  enrichTopMatchesWithApiFootball,
  fetchApiFootballLeagueMatches,
} from './providers/apiFootball.mjs';
import { fetchEspnLeagueMatches } from './providers/espn.mjs';
import { fetchFootballRssItems, findMatchNewsContext } from './providers/rssContext.mjs';
import { generatePredictionWithDeepSeek } from './deepseek.mjs';
import { buildMockMatches } from './mockData.mjs';

loadEnv();

const args = process.argv.slice(2);
const isMock = args.includes('--mock');
const dateArg = args.find((a) => a.startsWith('--date='));
const targetDate = dateArg ? dateArg.split('=')[1] : getDateOffsetYmd(1);

async function run() {
  ensureMatchesDir();

  if (isMock) {
    console.log('[generate] Running in --mock mode...');
    const mocks = buildMockMatches();
    for (const record of mocks) {
      const file = writeMatch(record);
      console.log(`  + wrote ${path.basename(file)} (${record.league.name}: ${record.home.name} — ${record.away.name})`);
    }
    console.log(`[generate] Done. Generated ${mocks.length} mock matches.`);
    return;
  }

  const deepseekKey = process.env.DEEPSEEK_API_KEY;
  const footballDataKey = process.env.FOOTBALL_DATA_API_KEY;
  const apiFootballKey = process.env.API_FOOTBALL_KEY;
  const maxMatches = Number(process.env.MAX_MATCHES_PER_RUN || 12);
  const maxTopEnrichments = Number(process.env.MAX_TOP_ENRICHMENTS || 3);

  if (!deepseekKey) {
    console.error('[generate] ERROR: DEEPSEEK_API_KEY is not set. Use --mock for local testing without keys.');
    process.exit(1);
  }

  const leaguesConfig = loadLeaguesConfig();
  console.log(`[generate] Fetching matches for ${targetDate}...`);

  const [fdMatches, afMatches, espnMatches, rssItems] = await Promise.all([
    fetchFootballDataMatches({
      dateYmd: targetDate,
      leaguesConfig,
      apiKey: footballDataKey,
      maxMatches,
    }),
    fetchApiFootballLeagueMatches({
      dateYmd: targetDate,
      leaguesConfig,
      apiKey: apiFootballKey,
      maxMatches: Math.max(4, Math.floor(maxMatches / 2)),
    }),
    fetchEspnLeagueMatches({
      dateYmd: targetDate,
      leaguesConfig,
      maxMatches: Math.max(4, Math.floor(maxMatches / 2)),
    }),
    fetchFootballRssItems(),
  ]);

  // Deduplicate by slug (prefer API-Football if paid/active, else free ESPN for RPL)
  const seenSlugs = new Set();
  let combined = [];
  for (const m of [...afMatches, ...espnMatches, ...fdMatches]) {
    if (seenSlugs.has(m.slug)) continue;
    seenSlugs.add(m.slug);
    combined.push(m);
  }
  combined = combined.slice(0, maxMatches);

  console.log(
    `[generate] Found ${combined.length} matches (API-Football: ${afMatches.length}, ESPN: ${espnMatches.length}, football-data: ${fdMatches.length}; RSS items loaded: ${rssItems.length}).`,
  );

  if (apiFootballKey && fdMatches.length > 0) {
    console.log(`[generate] Enriching up to ${maxTopEnrichments} top European matches via API-Football (injuries + odds)...`);
    combined = await enrichTopMatchesWithApiFootball({
      matches: combined,
      dateYmd: targetDate,
      apiKey: apiFootballKey,
      maxEnrichments: maxTopEnrichments,
    });
  }

  let created = 0;
  let skipped = 0;

  for (const match of combined) {
    const outPath = path.join(MATCHES_DIR, `${match.slug}.json`);
    if (fs.existsSync(outPath)) {
      skipped += 1;
      console.log(`  = skip existing ${match.slug}`);
      continue;
    }

    try {
      const newsContext = findMatchNewsContext(match, rssItems, 4);
      if (newsContext.length > 0) {
        console.log(`  + attached ${newsContext.length} RSS context item(s) for ${match.home.shortName || match.home.name} vs ${match.away.shortName || match.away.name}`);
      }
      console.log(`  * DeepSeek analyzing: ${match.league.name} | ${match.home.name} vs ${match.away.name}`);
      const ai = await generatePredictionWithDeepSeek(
        { ...match, newsContext },
        {
          apiKey: deepseekKey,
          model: process.env.DEEPSEEK_MODEL || 'deepseek-chat',
          baseUrl: process.env.DEEPSEEK_BASE_URL || 'https://api.deepseek.com',
        },
      );

      const nowIso = new Date().toISOString();
      const record = {
        ...match,
        ai,
        result: null,
        generatedAt: nowIso,
        updatedAt: nowIso,
      };
      writeMatch(record);
      created += 1;
    } catch (err) {
      console.error(`  ! failed for ${match.slug}: ${err.message}`);
    }
  }

  console.log(`[generate] Done. Created: ${created}, skipped: ${skipped}.`);
}

run().catch((err) => {
  console.error('[generate] Fatal error:', err);
  process.exit(1);
});
