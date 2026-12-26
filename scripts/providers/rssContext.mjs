const RSS_FEEDS = [
  { name: 'Спорт-Экспресс', url: 'https://www.sport-express.ru/services/materials/news/football/se/' },
  { name: 'BBC Sport', url: 'https://feeds.bbci.co.uk/sport/football/rss.xml' },
];

const CLUB_ALIASES = {
  arsenal: ['арсенал'],
  liverpool: ['ливерпуль'],
  'manchester city': ['манчестер сити', 'ман сити'],
  'manchester united': ['манчестер юнайтед', 'мю'],
  chelsea: ['челси'],
  tottenham: ['тоттенхэм'],
  newcastle: ['ньюкасл'],
  'aston villa': ['астон вилла'],
  brighton: ['брайтон'],
  fulham: ['фулхэм'],
  everton: ['эвертон'],
  brentford: ['брентфорд'],
  leeds: ['лидс'],
  bournemouth: ['борнмут'],
  sunderland: ['сандерленд'],
  ipswich: ['ипсвич'],
  hull: ['халл'],
  'real madrid': ['реал мадрид', 'реал'],
  barcelona: ['барселона', 'барселон'],
  atletico: ['атлетико'],
  inter: ['интер'],
  milan: ['милан'],
  juventus: ['ювентус'],
  napoli: ['наполи'],
  bayern: ['бавария', 'бавари'],
  dortmund: ['боруссия'],
  leverkusen: ['байер'],
  'paris saint-germain': ['псж'],
  zenit: ['зенит'],
  spartak: ['спартак'],
  cska: ['цска'],
  krasnodar: ['краснодар'],
  dinamo: ['динамо'],
  dynamo: ['динамо'],
  lokomotiv: ['локомотив'],
  rostov: ['ростов'],
  rubin: ['рубин'],
  fakel: ['факел'],
  akhmat: ['ахмат'],
};

function decodeXml(str) {
  return String(str || '')
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ')
    .trim();
}

function parseRssXml(xml, sourceName) {
  const items = [];
  const itemRegex = /<item\b[^>]*>([\s\S]*?)<\/item>/gi;
  let match;
  while ((match = itemRegex.exec(xml)) !== null) {
    const block = match[1];
    const titleMatch = block.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i);
    const descMatch = block.match(/<description\b[^>]*>([\s\S]*?)<\/description>/i);
    const title = decodeXml(titleMatch?.[1] || '');
    const snippet = decodeXml(descMatch?.[1] || '').slice(0, 260);
    if (title) {
      items.push({ source: sourceName, title, snippet });
    }
  }
  return items;
}

/**
 * Fetch fresh football headlines from open RSS feeds once per pipeline run.
 */
export async function fetchFootballRssItems() {
  const all = [];
  await Promise.all(
    RSS_FEEDS.map(async (feed) => {
      try {
        const res = await fetch(feed.url, {
          headers: { 'User-Agent': 'Mozilla/5.0' },
          signal: AbortSignal.timeout(6000),
        });
        if (!res.ok) return;
        const xml = await res.text();
        all.push(...parseRssXml(xml, feed.name));
      } catch {
        // RSS enrichment is best-effort and must never fail the pipeline
      }
    }),
  );
  return all;
}

function extractTeamKeywords(team) {
  const rawNames = [team?.name, team?.shortName].filter(Boolean);
  const keywords = new Set();

  for (const raw of rawNames) {
    const cleaned = String(raw)
      .toLowerCase()
      .replace(/\b(fc|afc|cf|sc|ac|as|ssc|rc|cd|fk|pfk)\b/g, '')
      .replace(/[^a-zа-яё0-9\s-]/gi, ' ')
      .replace(/\s+/g, ' ')
      .trim();

    if (cleaned.length >= 4) keywords.add(cleaned);

    // First significant word (e.g. "Liverpool", "Newcastle", "Arsenal")
    const firstWord = cleaned.split(' ').find((w) => w.length >= 4 && !['real', 'sporting', 'united', 'city', 'town', 'athletic'].includes(w));
    if (firstWord) keywords.add(firstWord);

    // Add Russian aliases for English club names
    for (const [enKey, ruList] of Object.entries(CLUB_ALIASES)) {
      if (cleaned.includes(enKey)) {
        for (const ru of ruList) keywords.add(ru);
      }
    }
  }

  return Array.from(keywords);
}

/**
 * Find up to `maxItems` relevant RSS news headlines/snippets for a given match.
 */
export function findMatchNewsContext(match, rssItems, maxItems = 4) {
  if (!Array.isArray(rssItems) || rssItems.length === 0) return [];

  const homeKeys = extractTeamKeywords(match.home);
  const awayKeys = extractTeamKeywords(match.away);
  const allKeys = [...new Set([...homeKeys, ...awayKeys])];
  if (allKeys.length === 0) return [];

  const scored = [];
  for (const item of rssItems) {
    const hay = `${item.title} ${item.snippet}`.toLowerCase();
    let score = 0;
    const hitHome = homeKeys.some((k) => hay.includes(k));
    const hitAway = awayKeys.some((k) => hay.includes(k));
    if (hitHome) score += 1;
    if (hitAway) score += 1;
    if (hitHome && hitAway) score += 2; // Direct match preview/news!
    if (score > 0) {
      scored.push({ score, item });
    }
  }

  return scored
    .sort((a, b) => b.score - a.score)
    .slice(0, maxItems)
    .map((s) => s.item);
}
