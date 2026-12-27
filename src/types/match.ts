export type MatchFormat = 'T20I' | 'T20' | 'ODI';

export type BallOutcomeType =
  | '0'
  | '1'
  | '2'
  | '3'
  | '4'
  | '6'
  | 'W'
  | 'Wd'
  | 'Nb';

export type WicketMethod =
  | 'caught'
  | 'bowled'
  | 'lbw'
  | 'run out'
  | 'stumped';

export type PredictionPickType = 'dot' | 'runs' | 'boundary' | 'wicket';

export type ReactionType = 'four' | 'six' | 'wicket' | 'nerve';

export type OverBucket = '0-5' | '6-10' | '11+';

export type UserRole = 'fan' | 'admin';

export interface OverPredictionEntry {
  id: string;
  matchId: string;
  innings: number;
  over: number;
  bucket: OverBucket;
  actualRuns?: number;
  actualBucket?: OverBucket;
  hit?: boolean;
  pointsDelta?: number;
  status: 'pending' | 'resolved';
  createdAt?: number;
  resolvedAt?: number;
}

export interface AuthUser {
  id: string;
  name: string;
  username: string;
  email: string;
  role: UserRole;
  teamCode: string;
  points: number;
  streak: number;
  correctPicks: number;
  totalPicks: number;
  createdAt: number;
}

export interface BatterStat {
  id: string;
  name: string;
  shortName: string;
  role: string;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  status: 'not out' | 'out' | 'yet to bat';
  dismissal?: string;
  onStrike?: boolean;
}

export interface BowlerStat {
  id: string;
  name: string;
  shortName: string;
  oversBalls: number;
  maidens: number;
  runsConceded: number;
  wickets: number;
  dots: number;
  wides: number;
  noBalls: number;
  active?: boolean;
}

export interface FallOfWicket {
  wicketNumber: number;
  runs: number;
  overs: string;
  batterName: string;
  dismissal: string;
}

export interface OverRecord {
  overNumber: number;
  runs: number;
  wickets: number;
  cumulativeRuns: number;
  bowlerName: string;
  balls: string[];
}

export interface InningsState {
  teamCode: string;
  teamName: string;
  runs: number;
  wickets: number;
  balls: number;
  maxOvers: number;
  extras: {
    wides: number;
    noBalls: number;
    byes: number;
    legByes: number;
  };
  batters: BatterStat[];
  bowlers: BowlerStat[];
  fallOfWickets: FallOfWicket[];
  overHistory: OverRecord[];
  currentOverBalls: {
    label: string;
    outcome: BallOutcomeType;
    runs: number;
    isExtra: boolean;
    isWicket: boolean;
  }[];
  partnershipRuns: number;
  partnershipBalls: number;
  lastWicketText?: string;
}

export interface CommentaryEntry {
  id: string;
  seq: number;
  overLabel: string;
  ballIndex: number;
  outcome: BallOutcomeType;
  runs: number;
  isBoundary: boolean;
  isWicket: boolean;
  isExtra: boolean;
  isOverSummary?: boolean;
  aiEnhanced?: boolean;
  bowler: string;
  batter: string;
  headline: string;
  text: string;
  speedKph?: number;
  timestamp: number;
  overSummaryData?: {
    overNumber: number;
    overRuns: number;
    overWickets: number;
    teamCode: string;
    totalScore: string;
    crr: string;
    battersSummary: string;
    bowlerSummary: string;
  };
}

export interface InningsSummary {
  innings: 1 | 2;
  teamCode: string;
  teamName: string;
  finalScore: string;
  overs: string;
  headline: string;
  summary: string;
  highlights: [string, string, string];
  resultText?: string;
  generatedAt: number;
  aiGenerated: boolean;
}

export interface ChatMessage {
  id: string;
  seq: number;
  clientId: string;
  userId?: string;
  author: string;
  teamCode: string;
  text: string;
  timestamp: number;
  replyToBall?: string;
  moderated?: boolean;
}

export interface PollOption {
  id: string;
  label: string;
  votes: number;
}

export interface LivePoll {
  id: string;
  question: string;
  subtitle: string;
  status: 'open' | 'closed';
  options: PollOption[];
  voters: Record<string, string>;
}

export interface NextBallPredictionEntry {
  clientId: string;
  userId?: string;
  author: string;
  pick: PredictionPickType;
  targetBallKey: string;
  placedAt: number;
}

export interface PredictionLeaderboardEntry {
  clientId: string;
  userId?: string;
  author: string;
  teamCode?: string;
  points: number;
  streak: number;
  correct: number;
  total: number;
  lastResult?: 'hit' | 'miss';
  lastPickLabel?: string;
}

export interface AskMessage {
  id: string;
  question: string;
  answer: string;
  model: string;
  overLabel: string;
  timestamp: number;
}

export interface TeamInfo {
  code: string;
  name: string;
  primaryColor: string;
  accentColor: string;
}

export interface MatchSummary {
  id: string;
  series: string;
  title: string;
  format: MatchFormat;
  venue: string;
  city: string;
  status: 'live' | 'completed';
  resultText?: string;
  tossText: string;
  seq: number;
  cycle?: number;
  teamA: TeamInfo;
  teamB: TeamInfo;
  firstInnings: {
    teamCode: string;
    runs: number;
    wickets: number;
    overs: string;
  };
  secondInnings: {
    teamCode: string;
    runs: number;
    wickets: number;
    overs: string;
  };
  target: number;
  winProbTeamB: number;
  watchers: number;
  autoFeedEnabled: boolean;
  feedIntervalMs: number;
  lastBallLabel?: string;
  lastOutcome?: BallOutcomeType;
  updatedAt: number;
}

export interface MatchSnapshot {
  id: string;
  series: string;
  title: string;
  format: MatchFormat;
  venue: string;
  city: string;
  status: 'live' | 'completed';
  resultText?: string;
  tossText: string;
  seq: number;
  cycle?: number;
  teamA: TeamInfo;
  teamB: TeamInfo;
  firstInnings: InningsState;
  secondInnings: InningsState;
  target: number;
  winProbTeamB: number;
  commentary: CommentaryEntry[];
  chat: ChatMessage[];
  polls: LivePoll[];
  activePredictions: NextBallPredictionEntry[];
  leaderboard: PredictionLeaderboardEntry[];
  watchers: number;
  reactionCounts: Record<ReactionType, number>;
  autoFeedEnabled: boolean;
  feedIntervalMs: number;
  nextBallKey: string;
  inningsSummary?: InningsSummary;
  updatedAt: number;
}

export type SyncEventType =
  | 'ball:recorded'
  | 'commentary:enhanced'
  | 'innings:summary'
  | 'chat:message'
  | 'poll:updated'
  | 'prediction:updated'
  | 'reaction:burst'
  | 'feed:status'
  | 'match:reset'
  | 'presence:update';

export interface SyncEvent {
  id: string;
  matchId: string;
  seq: number;
  type: SyncEventType;
  timestamp: number;
  payload: Record<string, unknown>;
}

export interface ServerToClientMessage {
  type:
    | 'snapshot'
    | 'ball'
    | 'event'
    | 'catchup'
    | 'matches:summary'
    | 'pong'
    | 'error';
  matchId?: string;
  seq?: number;
  ball?: Record<string, unknown>;
  snapshot?: MatchSnapshot;
  event?: SyncEvent;
  events?: SyncEvent[];
  latestSeq?: number;
  gapTooLarge?: boolean;
  summaries?: MatchSummary[];
  clientTs?: number;
  serverTs?: number;
  message?: string;
}

export interface ClientToServerMessage {
  type:
    | 'join'
    | 'sync:catchup'
    | 'chat:send'
    | 'poll:vote'
    | 'prediction:pick'
    | 'reaction:send'
    | 'scorer:ball'
    | 'scorer:toggleFeed'
    | 'scorer:setPace'
    | 'scorer:nextBall'
    | 'scorer:reset'
    | 'ping';
  matchId: string;
  token?: string;
  clientId?: string;
  author?: string;
  teamCode?: string;
  lastSeq?: number;
  text?: string;
  pollId?: string;
  optionId?: string;
  pick?: PredictionPickType;
  reaction?: ReactionType;
  outcome?: BallOutcomeType;
  wicketMethod?: WicketMethod;
  customCommentary?: string;
  enabled?: boolean;
  intervalMs?: number;
  clientTs?: number;
  clientMsgId?: string;
}
