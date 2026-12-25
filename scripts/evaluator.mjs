export const VALID_MARKETS = new Set([
  '1',
  'X',
  '2',
  '1X',
  'X2',
  '12',
  'BTTS_YES',
  'BTTS_NO',
  'OVER_2_5',
  'UNDER_2_5',
]);

/**
 * Deterministically evaluates whether a structured prediction hit or missed
 * based on full-time score (homeScore, awayScore).
 *
 * @param {string} market
 * @param {number} homeScore
 * @param {number} awayScore
 * @param {string} [matchStatus='finished']
 * @returns {'hit' | 'miss' | 'void' | 'pending'}
 */
export function evaluatePrediction(market, homeScore, awayScore, matchStatus = 'finished') {
  if (matchStatus === 'postponed' || matchStatus === 'cancelled') {
    return 'void';
  }
  if (matchStatus !== 'finished') {
    return 'pending';
  }
  if (typeof homeScore !== 'number' || typeof awayScore !== 'number' || Number.isNaN(homeScore) || Number.isNaN(awayScore)) {
    return 'pending';
  }

  const total = homeScore + awayScore;

  switch (market) {
    case '1':
      return homeScore > awayScore ? 'hit' : 'miss';
    case 'X':
      return homeScore === awayScore ? 'hit' : 'miss';
    case '2':
      return awayScore > homeScore ? 'hit' : 'miss';
    case '1X':
      return homeScore >= awayScore ? 'hit' : 'miss';
    case 'X2':
      return awayScore >= homeScore ? 'hit' : 'miss';
    case '12':
      return homeScore !== awayScore ? 'hit' : 'miss';
    case 'BTTS_YES':
      return homeScore > 0 && awayScore > 0 ? 'hit' : 'miss';
    case 'BTTS_NO':
      return homeScore === 0 || awayScore === 0 ? 'hit' : 'miss';
    case 'OVER_2_5':
      return total >= 3 ? 'hit' : 'miss';
    case 'UNDER_2_5':
      return total <= 2 ? 'hit' : 'miss';
    default:
      return 'void';
  }
}

export function normalizeMarket(market) {
  const clean = String(market || '').trim().toUpperCase();
  return VALID_MARKETS.has(clean) ? clean : '1X';
}
