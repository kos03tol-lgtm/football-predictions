export type MarketCode =
  | '1'
  | 'X'
  | '2'
  | '1X'
  | 'X2'
  | '12'
  | 'BTTS_YES'
  | 'BTTS_NO'
  | 'OVER_2_5'
  | 'UNDER_2_5';

export type PredictionOutcome = 'pending' | 'hit' | 'miss' | 'void';

export type MatchStatus = 'scheduled' | 'finished' | 'postponed' | 'cancelled';

export interface FormMatch {
  date: string;
  opponent: string;
  score: string;
  result: 'W' | 'D' | 'L';
  isHome: boolean;
}

export interface TeamStanding {
  position: number;
  points: number;
  played: number;
  won: number;
  draw: number;
  lost: number;
  goalsFor: number;
  goalsAgainst: number;
}

export interface H2HMatch {
  date: string;
  homeTeam: string;
  awayTeam: string;
  homeScore: number;
  awayScore: number;
}

export interface MatchOdds {
  home?: number | null;
  draw?: number | null;
  away?: number | null;
  over25?: number | null;
  under25?: number | null;
  bttsYes?: number | null;
  bookmaker?: string | null;
}

export interface TeamInfo {
  name: string;
  shortName?: string;
  standing?: TeamStanding | null;
  last5: FormMatch[];
  injuries: string[];
}

export interface AiPrediction {
  summary: string;
  formAnalysis: string;
  injuriesAndContext: string;
  trends: string[];
  market: MarketCode;
  label: string;
  probability: number;
  odds?: number | null;
  reasoning: string;
}

export interface MatchResult {
  homeScore: number;
  awayScore: number;
  outcome: PredictionOutcome;
  settledAt: string;
}

export interface NewsContextItem {
  source: string;
  title: string;
  snippet: string;
}

export interface MatchRecord {
  slug: string;
  source: 'football-data' | 'api-football' | 'espn' | 'mock';
  externalId: string;
  espnLeagueSlug?: string | null;
  apiFootballFixtureId?: number | null;
  league: {
    code: string;
    name: string;
    country: string;
  };
  kickoffUtc: string;
  isTopMatch: boolean;
  status: MatchStatus;
  home: TeamInfo;
  away: TeamInfo;
  h2h: H2HMatch[];
  odds?: MatchOdds | null;
  ai: AiPrediction;
  result?: MatchResult | null;
  generatedAt: string;
  updatedAt: string;
}
