import crypto from 'crypto';
import dotenv from 'dotenv';
import express, { type Request, type Response } from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocket, WebSocketServer } from 'ws';
import { createServer as createViteServer } from 'vite';
import {
  answerMatchQuestion,
  generateBallCommentary,
  generateInningsSummary,
  generateOneLineBallCommentary,
  getGeminiStatus,
  moderateChatMessage,
} from './server/aiService.ts';
import { pubsub } from './server/pubsub.ts';
import { store } from './server/store.ts';
import {
  applyBallDelivery,
  getMatchSummary,
} from './server/matchEngine.ts';
import {
  createSeedMatches,
  pickWeightedOutcome,
} from './server/seedMatches.ts';
import type {
  AuthUser,
  BallOutcomeType,
  ChatMessage,
  ClientToServerMessage,
  CommentaryEntry,
  InningsSummary,
  MatchSnapshot,
  MatchSummary,
  OverBucket,
  PredictionLeaderboardEntry,
  PredictionPickType,
  ReactionType,
  ServerToClientMessage,
  SyncEvent,
  WicketMethod,
} from './src/types/match.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT ?? 3000);
const DEMO_MATCH_ID = 'demo';
const DEMO_INTERVAL_MS = 2800; // Always <= 3s for demo match
const MAX_EVENT_LOG = 300;

// -----------------------------------------------------------------------------
// Authoritative Store Bootstrapped from MongoDB (or in-memory fallback)
// -----------------------------------------------------------------------------

const matches: Record<string, MatchSnapshot> = {};
let cachedLeaderboard: PredictionLeaderboardEntry[] = [];

async function refreshLeaderboard(): Promise<PredictionLeaderboardEntry[]> {
  cachedLeaderboard = await store.getGlobalLeaderboard(20);
  return cachedLeaderboard;
}

function serializeBall(matchId: string, entry: CommentaryEntry) {
  return {
    id: entry.id,
    matchId,
    seq: entry.seq,
    innings: 2,
    over: Number(entry.overLabel.split('.')[0] ?? 0) + 1,
    overLabel: entry.overLabel,
    ballIndex: entry.ballIndex,
    outcome: entry.outcome,
    runs: entry.runs,
    wicket: entry.isWicket,
    isWicket: entry.isWicket,
    extra: entry.isExtra,
    isExtra: entry.isExtra,
    bowler: entry.bowler,
    batter: entry.batter,
    headline: entry.headline,
    commentary: entry.text,
    text: entry.text,
    aiEnhanced: Boolean(entry.aiEnhanced),
    speedKph: entry.speedKph,
    timestamp: entry.timestamp,
  };
}

async function bootstrapMatches(): Promise<void> {
  const seeds = createSeedMatches();
  const saved = await store.loadMatchSnapshots();
  await refreshLeaderboard();

  for (const [id, seed] of Object.entries(seeds)) {
    const existing = saved[id];
    if (existing) {
      const persistedChat = await store.getPersistedChat(id, 80);
      existing.chat = persistedChat.length > 0 ? persistedChat : seed.chat;
      if (persistedChat.length === 0) {
        for (const msg of seed.chat) await store.insertChatRecord(id, msg);
      }
      existing.leaderboard = cachedLeaderboard;
      if (id === DEMO_MATCH_ID) {
        existing.autoFeedEnabled = true;
        existing.feedIntervalMs = Math.min(existing.feedIntervalMs || DEMO_INTERVAL_MS, 3000);
        existing.cycle = existing.cycle ?? 1;
      }
      matches[id] = existing;
    } else {
      matches[id] = seed;
      await store.saveMatchSnapshot(seed);
      for (const c of seed.commentary) {
        if (!c.isOverSummary) await store.insertBallRecord(id, seed.cycle ?? 1, c);
      }
      for (const msg of seed.chat) {
        await store.insertChatRecord(id, msg);
      }
    }
  }
}

// -----------------------------------------------------------------------------
// WebSocket Hub (`ws`) + Redis Pub/Sub Fan-Out
// -----------------------------------------------------------------------------

interface ClientMeta {
  ws: WebSocket;
  matchId: string;
  clientId: string;
  userId?: string;
  replaying: boolean;
  pendingLiveQueue: { seq?: number; raw: string }[];
}

const clients = new Set<ClientMeta>();

function roomWatcherBonus(matchId: string): number {
  let count = 0;
  for (const c of clients) {
    if (c.matchId === matchId && c.ws.readyState === WebSocket.OPEN) count += 1;
  }
  return count;
}

function sendJson(ws: WebSocket, msg: ServerToClientMessage): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(msg));
  }
}

function deliverRoomEventLocally(matchId: string, event: SyncEvent, isRemote = false): void {
  // G1: Keep secondary WebSocket nodes' in-memory snapshots synchronized with remote Redis events
  if (isRemote) {
    const incomingSnap = event.payload.snapshot as MatchSnapshot | undefined;
    if ((event.type === 'ball:recorded' || event.type === 'match:reset') && incomingSnap) {
      matches[matchId] = { ...incomingSnap, watchers: Math.max(incomingSnap.watchers, matches[matchId]?.watchers ?? 0) };
    } else if (matches[matchId]) {
      const m = matches[matchId];
      if (event.seq > m.seq) m.seq = event.seq;
      if (event.type === 'innings:summary' && event.payload.summary) {
        m.inningsSummary = event.payload.summary as InningsSummary;
      } else if (event.type === 'chat:message' && event.payload.message) {
        const msg = event.payload.message as ChatMessage;
        if (!m.chat.some((c) => c.id === msg.id)) {
          m.chat = [...m.chat, msg].slice(-80);
        }
      } else if (event.type === 'commentary:enhanced') {
        const ballId = event.payload.ballId as string | undefined;
        const target = ballId ? m.commentary.find((c) => c.id === ballId) : undefined;
        if (target && typeof event.payload.headline === 'string' && typeof event.payload.text === 'string') {
          target.headline = event.payload.headline;
          target.text = event.payload.text;
          target.aiEnhanced = true;
        }
      }
    }
  }

  // Emit contract-compliant `{ type: "ball", seq, ball, ... }` directly for balls
  const message: ServerToClientMessage =
    event.type === 'ball:recorded' && event.payload.ball
      ? {
          type: 'ball',
          matchId,
          seq: event.seq,
          ball: event.payload.ball as Record<string, unknown>,
          event,
        }
      : {
          type: 'event',
          matchId,
          seq: event.seq,
          event,
        };

  const payload = JSON.stringify(message);
  for (const client of clients) {
    if (client.matchId === matchId && client.ws.readyState === WebSocket.OPEN) {
      if (client.replaying) {
        // Buffer live packets until missed replay balls finish sending in order
        client.pendingLiveQueue.push({ seq: event.seq, raw: payload });
      } else {
        client.ws.send(payload);
      }
    }
  }
}

function deliverSummariesLocally(summaries: MatchSummary[]): void {
  const payload = JSON.stringify({
    type: 'matches:summary',
    summaries,
  } satisfies ServerToClientMessage);
  for (const client of clients) {
    if (client.ws.readyState === WebSocket.OPEN) {
      client.ws.send(payload);
    }
  }
}

function buildSummaries(): MatchSummary[] {
  return Object.values(matches).map((m) => ({
    ...getMatchSummary(m),
    watchers: m.watchers + roomWatcherBonus(m.id),
  }));
}

function broadcastSummaries(): void {
  pubsub.publishSummaries(buildSummaries());
}

async function appendEvent(
  match: MatchSnapshot,
  type: SyncEvent['type'],
  payload: Record<string, unknown>,
  incrementSeq = true,
): Promise<SyncEvent> {
  if (incrementSeq) {
    match.seq += 1;
  }
  const event: SyncEvent = {
    id: `${match.id}-evt-${match.seq}-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
    matchId: match.id,
    seq: match.seq,
    type,
    timestamp: Date.now(),
    payload,
  };
  await Promise.all([
    store.saveMatchSnapshot(match),
    store.insertSyncEventRecord(event),
  ]);
  return event;
}

function sanitizedSnapshot(match: MatchSnapshot): MatchSnapshot {
  return {
    ...match,
    leaderboard: cachedLeaderboard,
    watchers: match.watchers + roomWatcherBonus(match.id),
  };
}

// G2: Fire-and-forget AI innings summary with 3 highlights when an innings completes.
// Never blocks match completion broadcast or demo loop timing.
function scheduleInningsSummary(matchId: string, cycle: number): void {
  const match = matches[matchId];
  if (!match) return;
  const aiStatus = getGeminiStatus();
  if (!aiStatus.configured || aiStatus.coolingDown) return;

  void generateInningsSummary(match)
    .then(async (generated) => {
      const current = matches[matchId];
      if (!current || (current.cycle ?? 1) !== cycle) return;
      const inn = current.secondInnings;
      const summary: InningsSummary = {
        innings: 2,
        teamCode: inn.teamCode,
        teamName: inn.teamName,
        finalScore: `${inn.runs}/${inn.wickets}`,
        overs: `${Math.floor(inn.balls / 6)}.${inn.balls % 6}`,
        headline: generated.headline,
        summary: generated.summary,
        highlights: generated.highlights,
        resultText: current.resultText,
        generatedAt: Date.now(),
        aiGenerated: true,
      };
      current.inningsSummary = summary;
      const event = await appendEvent(current, 'innings:summary', { summary });
      pubsub.publishRoomEvent(matchId, event);
    })
    .catch(() => {
      // Non-blocking: quota/upstream issues never stall the match loop
    });
}

// M6(a): Fire-and-forget one-line AI commentary generated from the ball data ONLY.
// Never awaits or blocks the live WebSocket broadcast.
function scheduleBallAiCommentary(matchId: string, entry: CommentaryEntry): void {
  void generateOneLineBallCommentary({
    overLabel: entry.overLabel,
    bowler: entry.bowler,
    batter: entry.batter,
    outcome: entry.outcome,
    runs: entry.runs,
    isWicket: entry.isWicket,
    isExtra: entry.isExtra,
    speedKph: entry.speedKph,
  })
    .then(async (enhanced) => {
      if (!enhanced) return;
      const current = matches[matchId];
      if (!current) return;
      const target = current.commentary.find((c) => c.id === entry.id);
      if (target) {
        target.headline = enhanced.headline;
        target.text = enhanced.text;
        target.aiEnhanced = true;
      }
      await store.updateBallCommentary(entry.id, enhanced.headline, enhanced.text, true);
      const event = await appendEvent(current, 'commentary:enhanced', {
        ballId: entry.id,
        headline: enhanced.headline,
        text: enhanced.text,
        aiEnhanced: true,
      });
      pubsub.publishRoomEvent(matchId, event);
    })
    .catch(() => {
      // Non-blocking: never fail or stall ball delivery
    });
}

async function scoreBallAndBroadcast(
  matchId: string,
  outcome: BallOutcomeType,
  options?: { wicketMethod?: WicketMethod; customCommentary?: string; skipAi?: boolean },
): Promise<{ event: SyncEvent; ball: Record<string, unknown> } | null> {
  const match = matches[matchId];
  if (!match || match.status === 'completed') return null;

  const result = applyBallDelivery(match, outcome, options);
  const cycle = match.cycle ?? 1;

  let ballEntry: CommentaryEntry | undefined;
  let gradedOverPredictions: {
    userId: string;
    over: number;
    bucket: OverBucket;
    actualBucket: OverBucket;
    actualRuns: number;
    pointsDelta: number;
    exact: boolean;
  }[] = [];

  for (const entry of result.commentaryEntries) {
    if (!entry.isOverSummary) {
      ballEntry = entry;
      await store.insertBallRecord(matchId, cycle, entry);
    } else if (entry.overSummaryData) {
      // M4: Grade pending over-bucket predictions (10 exact, 3 adjacent, 0 otherwise)
      const graded = await store.resolveOverPredictions(
        matchId,
        cycle,
        2,
        entry.overSummaryData.overNumber,
        entry.overSummaryData.overRuns,
      );
      gradedOverPredictions = gradedOverPredictions.concat(graded);
    }
  }

  for (const graded of result.gradedPredictions) {
    await store.resolvePredictionRecord({
      matchId,
      clientId: graded.clientId,
      userId: graded.userId,
      targetBallKey: graded.targetBallKey,
      actual: graded.actual,
      hit: graded.hit,
      pointsDelta: graded.pointsDelta,
    });
  }

  match.leaderboard = await refreshLeaderboard();
  const ballPayload = ballEntry ? serializeBall(matchId, ballEntry) : undefined;

  const event = await appendEvent(
    match,
    'ball:recorded',
    {
      ball: ballPayload,
      snapshot: sanitizedSnapshot(match),
      commentaryEntries: result.commentaryEntries,
      gradedPredictions: result.gradedPredictions,
      gradedOverPredictions,
      outcome,
      matchCompleted: result.matchCompleted,
    },
    false,
  );

  pubsub.publishRoomEvent(matchId, event);
  broadcastSummaries();

  // M6(a): Trigger async AI one-line commentary strictly after live broadcast
  if (!options?.skipAi && ballEntry) {
    scheduleBallAiCommentary(matchId, ballEntry);
  }

  if (result.matchCompleted) {
    scheduleInningsSummary(matchId, cycle);
    if (matchId === DEMO_MATCH_ID) {
      scheduleDemoLoopReset();
    }
  } else {
    syncFeedTimer(matchId);
  }

  return ballPayload ? { event, ball: ballPayload } : null;
}

async function resetMatch(matchId: string, preserveChatAndCycle = true): Promise<MatchSnapshot | null> {
  const fresh = createSeedMatches()[matchId];
  if (!fresh) return null;
  const prev = matches[matchId];
  fresh.seq = (prev?.seq ?? 0) + 1;
  fresh.cycle = preserveChatAndCycle ? (prev?.cycle ?? 1) + 1 : 1;
  fresh.chat = preserveChatAndCycle ? await store.getPersistedChat(matchId, 80) : fresh.chat;
  fresh.leaderboard = await refreshLeaderboard();
  fresh.autoFeedEnabled = matchId === DEMO_MATCH_ID ? true : prev?.autoFeedEnabled ?? false;
  fresh.feedIntervalMs = matchId === DEMO_MATCH_ID ? DEMO_INTERVAL_MS : prev?.feedIntervalMs ?? 5000;
  fresh.updatedAt = Date.now();
  fresh.commentary = fresh.commentary.map((c, idx) => ({
    ...c,
    id: `${matchId}-c${fresh.cycle}-seed-${idx}-${Date.now()}`,
  }));

  matches[matchId] = fresh;
  await store.saveMatchSnapshot(fresh);

  const event = await appendEvent(
    fresh,
    'match:reset',
    { snapshot: sanitizedSnapshot(fresh), cycle: fresh.cycle },
    false,
  );
  pubsub.publishRoomEvent(matchId, event);
  broadcastSummaries();
  syncFeedTimer(matchId);
  return fresh;
}

// -----------------------------------------------------------------------------
// Always-Live Ball Simulator (drives `demo` <= 3s forever!)
// -----------------------------------------------------------------------------

const feedTimers = new Map<string, ReturnType<typeof setInterval>>();
let demoResetTimer: ReturnType<typeof setTimeout> | null = null;

const SKIP_SIMULATOR = process.env.SKIP_SIMULATOR === 'true';

function scheduleDemoLoopReset(): void {
  if (SKIP_SIMULATOR) return;
  if (demoResetTimer) clearTimeout(demoResetTimer);
  demoResetTimer = setTimeout(() => {
    demoResetTimer = null;
    void resetMatch(DEMO_MATCH_ID, true);
  }, 5600);
}

function syncFeedTimer(matchId: string): void {
  if (SKIP_SIMULATOR) return;
  const existing = feedTimers.get(matchId);
  if (existing) {
    clearInterval(existing);
    feedTimers.delete(matchId);
  }
  const match = matches[matchId];
  if (!match) return;

  if (match.status === 'completed') {
    if (matchId === DEMO_MATCH_ID && !demoResetTimer) {
      scheduleDemoLoopReset();
    }
    return;
  }
  if (!match.autoFeedEnabled) return;

  const maxInterval = matchId === DEMO_MATCH_ID ? 3000 : 12000;
  const intervalMs = Math.max(1500, Math.min(maxInterval, match.feedIntervalMs || DEMO_INTERVAL_MS));

  const timer = setInterval(() => {
    const current = matches[matchId];
    if (!current || !current.autoFeedEnabled) {
      syncFeedTimer(matchId);
      return;
    }
    if (current.status === 'completed') {
      if (matchId === DEMO_MATCH_ID) syncFeedTimer(matchId);
      return;
    }
    void scoreBallAndBroadcast(matchId, pickWeightedOutcome());
  }, intervalMs);

  feedTimers.set(matchId, timer);
}

// -----------------------------------------------------------------------------
// Auth & Admin Helpers
// -----------------------------------------------------------------------------

function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return null;
  return header.slice(7).trim() || null;
}

async function getRequestUser(req: Request): Promise<AuthUser | null> {
  return store.getUserBySessionToken(extractBearerToken(req));
}

function verifyAdminKeyHeader(req: Request): boolean {
  const expected = process.env.ADMIN_API_KEY?.trim();
  const provided = typeof req.headers['x-admin-key'] === 'string'
    ? req.headers['x-admin-key'].trim()
    : '';
  if (!expected || !provided) return false;
  const a = Buffer.from(provided, 'utf-8');
  const b = Buffer.from(expected, 'utf-8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

async function requireAdmin(req: Request, res: Response): Promise<boolean> {
  if (verifyAdminKeyHeader(req)) return true;
  const user = await getRequestUser(req);
  if (!user) {
    res.status(401).json({ error: 'Authentication required.' });
    return false;
  }
  if (user.role !== 'admin') {
    res.status(403).json({ error: 'Admin access required.' });
    return false;
  }
  return true;
}

// M5: Sliding-window chat rate limit — max 5 messages per 10 seconds per user/match
const CHAT_RATE_LIMIT = 5;
const CHAT_RATE_WINDOW_MS = 10_000;
const chatRateBuckets = new Map<string, number[]>();

function checkChatRateLimit(key: string): { allowed: boolean; retryAfterSec: number } {
  const now = Date.now();
  const timestamps = (chatRateBuckets.get(key) ?? []).filter((t) => now - t < CHAT_RATE_WINDOW_MS);
  if (timestamps.length >= CHAT_RATE_LIMIT) {
    const oldest = timestamps[0];
    const retryAfterSec = Math.max(1, Math.ceil((CHAT_RATE_WINDOW_MS - (now - oldest)) / 1000));
    chatRateBuckets.set(key, timestamps);
    return { allowed: false, retryAfterSec };
  }
  timestamps.push(now);
  chatRateBuckets.set(key, timestamps);
  return { allowed: true, retryAfterSec: 0 };
}

// -----------------------------------------------------------------------------
// Express REST API (Required Contract + Full App Routes)
// -----------------------------------------------------------------------------

const app = express();
app.use(express.json({ limit: '256kb' }));

// Contract: GET /api/health -> { "status": "ok" }
app.get('/api/health', async (_req, res) => {
  const aiStatus = getGeminiStatus();
  res.json({
    status: 'ok',
    ok: true,
    nodeId: pubsub.nodeId,
    storage: store.backend,
    pubsub: pubsub.backend,
    ws: 'ws',
    connectedClients: clients.size,
    geminiConfigured: aiStatus.configured,
    geminiCoolingDown: aiStatus.coolingDown,
    db: await store.getStats(),
    demoSeq: matches[DEMO_MATCH_ID]?.seq ?? 0,
    demoCycle: matches[DEMO_MATCH_ID]?.cycle ?? 1,
  });
});

// Shared handler for POST /api/auth/signup and /api/auth/register
async function handleSignup(req: Request, res: Response): Promise<void> {
  const rawName = req.body?.name ?? req.body?.username ?? '';
  const username = String(rawName).trim().slice(0, 24);
  const email = String(req.body?.email ?? '').trim().toLowerCase().slice(0, 100);
  const password = String(req.body?.password ?? '');
  const teamCode = String(req.body?.teamCode ?? 'IND').trim().slice(0, 8) || 'IND';

  if (username.length < 2) {
    res.status(400).json({ error: 'Name must be at least 2 characters.' });
    return;
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    res.status(400).json({ error: 'Please enter a valid email address.' });
    return;
  }
  if (password.length < 6) {
    res.status(400).json({ error: 'Password must be at least 6 characters.' });
    return;
  }

  const adminEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const role: 'fan' | 'admin' = adminEmail && email === adminEmail ? 'admin' : 'fan';

  try {
    const user = await store.createUser({ username, email, password, teamCode, role });
    const token = await store.createSession(user.id);
    await refreshLeaderboard();
    res.status(201).json({ token, user });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : '';
    if (message.includes('UNIQUE')) {
      res.status(409).json({ error: 'An account with that email or name already exists.' });
      return;
    }
    res.status(500).json({ error: 'Could not create account.' });
  }
}

app.post('/api/auth/signup', handleSignup);
app.post('/api/auth/register', handleSignup);

app.post('/api/auth/login', async (req: Request, res: Response) => {
  const email = String(req.body?.email ?? '').trim().toLowerCase();
  const password = String(req.body?.password ?? '');
  if (!email || !password) {
    res.status(400).json({ error: 'Email and password are required.' });
    return;
  }
  const user = await store.authenticateUser(email, password);
  if (!user) {
    res.status(401).json({ error: 'Invalid email or password.' });
    return;
  }
  const token = await store.createSession(user.id);
  res.json({ token, user });
});

app.post('/api/auth/logout', async (req: Request, res: Response) => {
  const token = extractBearerToken(req);
  if (token) await store.deleteSession(token);
  res.json({ ok: true });
});

app.get('/api/auth/me', async (req: Request, res: Response) => {
  const user = await getRequestUser(req);
  if (!user) {
    res.status(401).json({ error: 'Not signed in.' });
    return;
  }
  res.json({ user });
});

// --- Matches & Catch-Up Routes ---
app.get('/api/matches', (_req, res) => {
  const list = buildSummaries();
  res.json({ matches: list, summaries: list });
});

app.get('/api/matches/:matchId', (req, res) => {
  const match = matches[req.params.matchId];
  if (!match) {
    res.status(404).json({ error: 'Match not found.' });
    return;
  }
  res.json({ snapshot: sanitizedSnapshot(match) });
});

app.get('/api/matches/:matchId/events', async (req, res) => {
  const match = matches[req.params.matchId];
  if (!match) {
    res.status(404).json({ error: 'Match not found.' });
    return;
  }
  const sinceSeq = Number(req.query.since ?? req.query.sinceSeq ?? 0);
  const events = Number.isFinite(sinceSeq)
    ? await store.getSyncEventsSince(match.id, sinceSeq)
    : [];
  const gapTooLarge = sinceSeq > 0 && events.length >= MAX_EVENT_LOG - 1;

  res.json({
    matchId: match.id,
    latestSeq: match.seq,
    gapTooLarge,
    events,
    snapshot: gapTooLarge || sinceSeq === 0 ? sanitizedSnapshot(match) : undefined,
  });
});

// Contract: GET /api/matches/:id/balls?since=<seq> -> { "balls": [...] } every ball after seq
app.get('/api/matches/:matchId/balls', async (req, res) => {
  const match = matches[req.params.matchId];
  if (!match) {
    res.status(404).json({ error: 'Match not found.' });
    return;
  }
  if (req.query.since !== undefined) {
    const since = Number(req.query.since);
    if (!Number.isFinite(since) || since < 0) {
      res.status(400).json({ error: 'Invalid since sequence number.' });
      return;
    }
    const balls = await store.getBallsSinceSeq(match.id, Math.floor(since), 300);
    res.json({ balls: balls.map((b) => serializeBall(match.id, b)) });
    return;
  }
  const limit = Math.max(1, Math.min(100, Number(req.query.limit ?? 40)));
  const balls = await store.getPersistedBalls(match.id, limit);
  res.json({ balls: balls.map((b) => serializeBall(match.id, b)) });
});

// Contract: POST /api/matches/:id/simulate (admin only)
app.post('/api/matches/:matchId/simulate', async (req: Request, res: Response) => {
  const match = matches[req.params.matchId];
  if (!match) {
    res.status(404).json({ error: 'Match not found.' });
    return;
  }
  if (!(await requireAdmin(req, res))) return;

  const validOutcomes: BallOutcomeType[] = ['0', '1', '2', '3', '4', '6', 'W', 'Wd', 'Nb'];
  const requestedOutcome = req.body?.outcome as BallOutcomeType | undefined;
  const count = Math.max(1, Math.min(6, Math.floor(Number(req.body?.count ?? 1) || 1)));
  const createdBalls: Record<string, unknown>[] = [];

  for (let i = 0; i < count; i++) {
    if (matches[match.id].status === 'completed') break;
    const outcome =
      requestedOutcome && validOutcomes.includes(requestedOutcome)
        ? requestedOutcome
        : pickWeightedOutcome();
    const resBall = await scoreBallAndBroadcast(match.id, outcome, {
      wicketMethod: req.body?.wicketMethod as WicketMethod | undefined,
      customCommentary:
        typeof req.body?.customCommentary === 'string'
          ? req.body.customCommentary.slice(0, 280)
          : undefined,
    });
    if (resBall) createdBalls.push(resBall.ball);
  }

  res.json({ ok: true, seq: matches[match.id].seq, balls: createdBalls });
});

app.post('/api/matches/:matchId/ball', async (req: Request, res: Response) => {
  const match = matches[req.params.matchId];
  if (!match) {
    res.status(404).json({ error: 'Match not found.' });
    return;
  }
  if (!(await requireAdmin(req, res))) return;
  const validOutcomes: BallOutcomeType[] = ['0', '1', '2', '3', '4', '6', 'W', 'Wd', 'Nb'];
  const outcome = req.body?.outcome as BallOutcomeType;
  if (!validOutcomes.includes(outcome)) {
    res.status(400).json({ error: 'Invalid ball outcome.' });
    return;
  }
  const result = await scoreBallAndBroadcast(match.id, outcome, {
    wicketMethod: req.body?.wicketMethod as WicketMethod | undefined,
    customCommentary:
      typeof req.body?.customCommentary === 'string'
        ? req.body.customCommentary.slice(0, 280)
        : undefined,
  });
  res.json({ ok: true, seq: match.seq, event: result?.event, ball: result?.ball });
});

app.post('/api/matches/:matchId/balls/:ballId/commentary', async (req, res) => {
  const match = matches[req.params.matchId];
  if (!match) {
    res.status(404).json({ error: 'Match not found.' });
    return;
  }
  const entry = match.commentary.find((c) => c.id === req.params.ballId && !c.isOverSummary);
  if (!entry) {
    res.status(404).json({ error: 'Ball entry not found.' });
    return;
  }
  try {
    const enhanced = await generateBallCommentary(match, entry);
    entry.headline = enhanced.headline;
    entry.text = enhanced.text;
    entry.aiEnhanced = true;
    await store.updateBallCommentary(entry.id, enhanced.headline, enhanced.text, true);
    const event = await appendEvent(match, 'commentary:enhanced', {
      ballId: entry.id,
      headline: enhanced.headline,
      text: enhanced.text,
      aiEnhanced: true,
    });
    pubsub.publishRoomEvent(match.id, event);
    res.json({ ok: true, ballId: entry.id, ...enhanced });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Gemini commentary failed.';
    res.status(502).json({ error: message });
  }
});

// G2: Retrieve or generate on-demand AI innings summary with 3 highlights
app.get('/api/matches/:matchId/innings-summary', (req: Request, res: Response) => {
  const match = matches[req.params.matchId];
  if (!match) {
    res.status(404).json({ error: 'Match not found.' });
    return;
  }
  res.json({
    matchId: match.id,
    status: match.status,
    inningsSummary: match.inningsSummary ?? null,
  });
});

app.post('/api/matches/:matchId/innings-summary', async (req: Request, res: Response) => {
  const match = matches[req.params.matchId];
  if (!match) {
    res.status(404).json({ error: 'Match not found.' });
    return;
  }
  if (match.status !== 'completed') {
    res.status(409).json({ error: 'Innings is still in progress. Summary unlocks when the innings ends.' });
    return;
  }
  try {
    const generated = await generateInningsSummary(match);
    const inn = match.secondInnings;
    const summary: InningsSummary = {
      innings: 2,
      teamCode: inn.teamCode,
      teamName: inn.teamName,
      finalScore: `${inn.runs}/${inn.wickets}`,
      overs: `${Math.floor(inn.balls / 6)}.${inn.balls % 6}`,
      headline: generated.headline,
      summary: generated.summary,
      highlights: generated.highlights,
      resultText: match.resultText,
      generatedAt: Date.now(),
      aiGenerated: true,
    };
    match.inningsSummary = summary;
    const event = await appendEvent(match, 'innings:summary', { summary });
    pubsub.publishRoomEvent(match.id, event);
    res.json({ ok: true, inningsSummary: summary });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Could not generate innings summary right now.';
    res.status(502).json({ error: message });
  }
});

app.post('/api/matches/:matchId/reset', async (req: Request, res: Response) => {
  if (!(await requireAdmin(req, res))) return;
  const updated = await resetMatch(req.params.matchId, true);
  if (!updated) {
    res.status(404).json({ error: 'Match not found.' });
    return;
  }
  res.json({ ok: true, snapshot: sanitizedSnapshot(updated) });
});

// --- Predictions & Leaderboard Routes ---
app.get('/api/leaderboard', async (_req, res) => {
  res.json({ leaderboard: await refreshLeaderboard() });
});

// Contract: GET /api/matches/:id/leaderboard
app.get('/api/matches/:matchId/leaderboard', async (req, res) => {
  const match = matches[req.params.matchId];
  if (!match) {
    res.status(404).json({ error: 'Match not found.' });
    return;
  }
  res.json({
    matchId: match.id,
    leaderboard: await refreshLeaderboard(),
  });
});

function getNextOpenOver(match: MatchSnapshot): number | null {
  if (match.status === 'completed') return null;
  const balls = match.secondInnings.balls;
  const currentOverStarted = balls % 6 > 0;
  const nextOpen = currentOverStarted
    ? Math.floor(balls / 6) + 2
    : Math.floor(balls / 6) + 1;
  return nextOpen <= match.secondInnings.maxOvers ? nextOpen : null;
}

app.get('/api/matches/:matchId/predictions', async (req: Request, res: Response) => {
  const match = matches[req.params.matchId];
  if (!match) {
    res.status(404).json({ error: 'Match not found.' });
    return;
  }
  const user = await getRequestUser(req);
  const myOverPredictions = user
    ? await store.getUserOverPredictions(match.id, match.cycle ?? 1, user.id)
    : [];
  res.json({
    nextBallKey: match.nextBallKey,
    nextOpenOver: getNextOpenOver(match),
    myOverPredictions,
    activePredictions: match.activePredictions,
    recent: await store.getRecentPredictions(match.id, 25),
    leaderboard: await refreshLeaderboard(),
  });
});

// Contract: POST /api/matches/:id/predictions {innings, over, bucket} ("0-5", "6-10", "11+")
// M4: Locked once the over starts, one prediction per fan per over, scored 10 exact / 3 adjacent.
// Also supports UI next-ball `{ pick }` format.
app.post('/api/matches/:matchId/predictions', async (req: Request, res: Response) => {
  const match = matches[req.params.matchId];
  if (!match) {
    res.status(404).json({ error: 'Match not found.' });
    return;
  }
  const user = await getRequestUser(req);
  if (!user) {
    res.status(401).json({ error: 'Please sign in to place a prediction and earn leaderboard points.' });
    return;
  }

  // Contract over-bucket prediction: { innings, over, bucket }
  if (req.body?.bucket !== undefined || req.body?.over !== undefined) {
    const innings = Number(req.body?.innings);
    const over = Number(req.body?.over);
    const bucket = String(req.body?.bucket ?? '') as OverBucket;
    const validBuckets: OverBucket[] = ['0-5', '6-10', '11+'];

    if (!Number.isInteger(innings) || (innings !== 1 && innings !== 2)) {
      res.status(400).json({ error: 'innings must be 1 or 2.' });
      return;
    }
    if (!Number.isInteger(over) || over < 1 || over > match.secondInnings.maxOvers) {
      res.status(400).json({ error: `over must be an integer between 1 and ${match.secondInnings.maxOvers}.` });
      return;
    }
    if (!validBuckets.includes(bucket)) {
      res.status(400).json({ error: 'bucket must be one of "0-5", "6-10", or "11+".' });
      return;
    }
    if (match.status === 'completed') {
      res.status(409).json({ error: 'Match has ended — predictions are locked.' });
      return;
    }
    if (innings === 1) {
      res.status(409).json({ error: 'First innings is already complete — predictions are locked.' });
      return;
    }

    // Lock when the over starts: over N starts once legal balls > (N - 1) * 6
    const overStartBalls = (over - 1) * 6;
    if (match.secondInnings.balls > overStartBalls) {
      res.status(409).json({
        error: `Over ${over} has already started and is locked. Predict the next upcoming over.`,
        locked: true,
        nextOpenOver: getNextOpenOver(match),
      });
      return;
    }

    try {
      const saved = await store.createOverPredictionRecord({
        matchId: match.id,
        cycle: match.cycle ?? 1,
        userId: user.id,
        author: user.username,
        innings,
        over,
        bucket,
      });
      res.status(201).json({ ok: true, prediction: saved });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.includes('DUPLICATE_OVER_PREDICTION')) {
        res.status(409).json({
          error: `You have already locked a prediction for Over ${over} (one per fan per over).`,
          duplicate: true,
        });
        return;
      }
      res.status(500).json({ error: 'Could not save prediction.' });
    }
    return;
  }

  // UI next-ball micro-prediction: { pick }
  const validPicks: PredictionPickType[] = ['dot', 'runs', 'boundary', 'wicket'];
  const pick = req.body?.pick as PredictionPickType;
  if (!validPicks.includes(pick)) {
    res.status(400).json({ error: 'Invalid prediction payload.' });
    return;
  }

  const entry = {
    clientId: user.id,
    userId: user.id,
    author: user.username,
    pick,
    targetBallKey: match.nextBallKey,
    placedAt: Date.now(),
  };

  const idx = match.activePredictions.findIndex(
    (p) => p.clientId === user.id && p.targetBallKey === match.nextBallKey,
  );
  if (idx >= 0) match.activePredictions[idx] = entry;
  else match.activePredictions.push(entry);

  await store.upsertPredictionRecord({
    matchId: match.id,
    userId: user.id,
    clientId: user.id,
    author: user.username,
    targetBallKey: match.nextBallKey,
    pick,
  });

  const event = await appendEvent(match, 'prediction:updated', {
    activePredictions: match.activePredictions,
    nextBallKey: match.nextBallKey,
  });
  pubsub.publishRoomEvent(match.id, event);
  res.json({ ok: true, prediction: entry });
});

// --- Chat Routes (with Gemini Moderation) ---
app.get('/api/matches/:matchId/chat', async (req, res) => {
  const match = matches[req.params.matchId];
  if (!match) {
    res.status(404).json({ error: 'Match not found.' });
    return;
  }
  res.json({ messages: await store.getPersistedChat(match.id, 80) });
});

// Contract: POST /api/matches/:id/chat { text }
app.post('/api/matches/:matchId/chat', async (req: Request, res: Response) => {
  const match = matches[req.params.matchId];
  if (!match) {
    res.status(404).json({ error: 'Match not found.' });
    return;
  }
  const user = await getRequestUser(req);
  if (!user) {
    res.status(401).json({ error: 'Sign in to post in live fan chat.' });
    return;
  }
  const text = String(req.body?.text ?? '').trim().slice(0, 260);
  if (!text) {
    res.status(400).json({ error: 'Message cannot be empty.' });
    return;
  }

  // M5: Rate limit 5 messages per 10 seconds per fan per match
  const limit = checkChatRateLimit(`${match.id}:${user.id}`);
  if (!limit.allowed) {
    res.setHeader('Retry-After', String(limit.retryAfterSec));
    res.status(429).json({
      error: `Slow down — limit is 5 messages per 10 seconds. Try again in ${limit.retryAfterSec}s.`,
      retryAfterSec: limit.retryAfterSec,
    });
    return;
  }

  try {
    const mod = await moderateChatMessage(text, match.title);
    if (!mod.allowed) {
      res.status(422).json({
        error: `Message held by moderation: ${mod.reason}`,
        moderated: true,
        reason: mod.reason,
      });
      return;
    }
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Moderation service unavailable.';
    res.status(502).json({ error: `Unable to moderate chat message right now: ${message}` });
    return;
  }

  const lastBall = match.commentary.find((c) => !c.isOverSummary);
  const chatMsg: ChatMessage = {
    id: `chat-${match.id}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    seq: match.seq + 1,
    clientId: user.id,
    userId: user.id,
    author: user.username,
    teamCode: user.teamCode,
    text,
    timestamp: Date.now(),
    replyToBall: lastBall?.overLabel,
    moderated: true,
  };

  match.chat.push(chatMsg);
  if (match.chat.length > 80) match.chat = match.chat.slice(-80);
  await store.insertChatRecord(match.id, chatMsg);

  const event = await appendEvent(match, 'chat:message', { message: chatMsg });
  pubsub.publishRoomEvent(match.id, event);
  res.status(201).json({ ok: true, message: chatMsg });
});

// Contract: POST /api/matches/:id/ask { question } -> { "answer": "..." }
app.post('/api/matches/:matchId/ask', async (req: Request, res: Response) => {
  const match = matches[req.params.matchId];
  if (!match) {
    res.status(404).json({ error: 'Match not found.' });
    return;
  }
  const question = String(req.body?.question ?? '').trim().slice(0, 300);
  if (!question) {
    res.status(400).json({ error: 'Ask a question about the match first.' });
    return;
  }

  try {
    const result = await answerMatchQuestion(match, question);
    res.json({
      id: `ask-${Date.now()}`,
      question,
      answer: result.answer,
      model: result.model,
      overLabel: result.overLabel,
      timestamp: Date.now(),
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Gemini Q&A failed.';
    res.status(502).json({ error: message });
  }
});

// -----------------------------------------------------------------------------
// HTTP + WebSocket Server on Port 3000
// Contract: /ws?matchId=<id>&since=<seq>
// -----------------------------------------------------------------------------

const server = http.createServer(app);
const wss = new WebSocketServer({ noServer: true });

server.on('upgrade', (req, socket, head) => {
  let pathname = '/';
  try {
    pathname = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`).pathname;
  } catch {
    socket.destroy();
    return;
  }
  if (pathname === '/ws') {
    wss.handleUpgrade(req, socket, head, (ws) => {
      wss.emit('connection', ws, req);
    });
    return;
  }
  if (process.env.NODE_ENV === 'production' || pathname !== '/__vite_hmr') {
    socket.destroy();
  }
});

async function handleClientMessage(meta: ClientMeta, msg: ClientToServerMessage): Promise<void> {
  const matchId = msg.matchId && matches[msg.matchId] ? msg.matchId : meta.matchId;
  const match = matches[matchId];
  if (!match) {
    sendJson(meta.ws, { type: 'error', message: 'Match not found.' });
    return;
  }

  switch (msg.type) {
    case 'ping': {
      sendJson(meta.ws, { type: 'pong', clientTs: msg.clientTs, serverTs: Date.now() });
      return;
    }

    case 'join': {
      const prevRoom = meta.matchId;
      meta.matchId = matchId;
      if (msg.clientId) meta.clientId = msg.clientId.slice(0, 64);
      if (msg.token) {
        const user = await store.getUserBySessionToken(msg.token);
        meta.userId = user?.id;
      }

      sendJson(meta.ws, {
        type: 'snapshot',
        matchId,
        snapshot: sanitizedSnapshot(match),
      });

      if (prevRoom !== matchId) {
        const prevMatch = matches[prevRoom];
        if (prevMatch) {
          deliverRoomEventLocally(prevRoom, {
            id: `presence-${prevRoom}-${Date.now()}`,
            matchId: prevRoom,
            seq: prevMatch.seq,
            type: 'presence:update',
            timestamp: Date.now(),
            payload: { watchers: prevMatch.watchers + roomWatcherBonus(prevRoom) },
          });
        }
      }
      broadcastSummaries();
      return;
    }

    case 'sync:catchup': {
      const sinceSeq = Number(msg.lastSeq ?? 0);
      const events = await store.getSyncEventsSince(matchId, sinceSeq);
      const gapTooLarge = sinceSeq > 0 && events.length >= MAX_EVENT_LOG - 1;
      sendJson(meta.ws, {
        type: 'catchup',
        matchId,
        latestSeq: match.seq,
        gapTooLarge,
        events,
        snapshot: gapTooLarge ? sanitizedSnapshot(match) : undefined,
      });
      return;
    }

    case 'poll:vote': {
      const poll = match.polls.find((p) => p.id === msg.pollId);
      if (!poll || poll.status !== 'open' || !msg.optionId) return;
      const option = poll.options.find((o) => o.id === msg.optionId);
      if (!option) return;

      const user = msg.token ? await store.getUserBySessionToken(msg.token) : null;
      const voterId = user?.id || msg.clientId?.slice(0, 64) || meta.clientId;
      const prevVote = poll.voters[voterId];
      if (prevVote === option.id) return;

      if (prevVote) {
        const prevOpt = poll.options.find((o) => o.id === prevVote);
        if (prevOpt && prevOpt.votes > 0) prevOpt.votes -= 1;
      }
      option.votes += 1;
      poll.voters[voterId] = option.id;

      const event = await appendEvent(match, 'poll:updated', { poll });
      pubsub.publishRoomEvent(matchId, event);
      return;
    }

    case 'reaction:send': {
      const validReactions: ReactionType[] = ['four', 'six', 'wicket', 'nerve'];
      if (!msg.reaction || !validReactions.includes(msg.reaction)) return;
      match.reactionCounts[msg.reaction] = (match.reactionCounts[msg.reaction] ?? 0) + 1;
      const event = await appendEvent(match, 'reaction:burst', {
        reaction: msg.reaction,
        reactionCounts: match.reactionCounts,
        author: (msg.author ?? 'Fan').trim().slice(0, 24) || 'Fan',
      });
      pubsub.publishRoomEvent(matchId, event);
      return;
    }

    case 'scorer:ball': {
      const user = await store.getUserBySessionToken(msg.token);
      if (!user || user.role !== 'admin') {
        sendJson(meta.ws, { type: 'error', message: 'Admin role required to record deliveries.' });
        return;
      }
      const validOutcomes: BallOutcomeType[] = ['0', '1', '2', '3', '4', '6', 'W', 'Wd', 'Nb'];
      if (!msg.outcome || !validOutcomes.includes(msg.outcome)) return;
      await scoreBallAndBroadcast(matchId, msg.outcome, {
        wicketMethod: msg.wicketMethod,
        customCommentary: msg.customCommentary?.slice(0, 280),
      });
      return;
    }

    case 'scorer:nextBall': {
      const user = await store.getUserBySessionToken(msg.token);
      if (!user || user.role !== 'admin') {
        sendJson(meta.ws, { type: 'error', message: 'Admin role required.' });
        return;
      }
      if (match.status === 'completed') return;
      await scoreBallAndBroadcast(matchId, pickWeightedOutcome());
      return;
    }

    case 'scorer:toggleFeed': {
      const user = await store.getUserBySessionToken(msg.token);
      if (!user || user.role !== 'admin') {
        sendJson(meta.ws, { type: 'error', message: 'Admin role required.' });
        return;
      }
      match.autoFeedEnabled = Boolean(msg.enabled);
      syncFeedTimer(matchId);
      const event = await appendEvent(match, 'feed:status', {
        autoFeedEnabled: match.autoFeedEnabled,
        feedIntervalMs: match.feedIntervalMs,
      });
      pubsub.publishRoomEvent(matchId, event);
      broadcastSummaries();
      return;
    }

    case 'scorer:setPace': {
      const user = await store.getUserBySessionToken(msg.token);
      if (!user || user.role !== 'admin') {
        sendJson(meta.ws, { type: 'error', message: 'Admin role required.' });
        return;
      }
      const cap = matchId === DEMO_MATCH_ID ? 3000 : 12000;
      const intervalMs = Math.max(1500, Math.min(cap, Number(msg.intervalMs ?? DEMO_INTERVAL_MS)));
      match.feedIntervalMs = intervalMs;
      syncFeedTimer(matchId);
      const event = await appendEvent(match, 'feed:status', {
        autoFeedEnabled: match.autoFeedEnabled,
        feedIntervalMs: match.feedIntervalMs,
      });
      pubsub.publishRoomEvent(matchId, event);
      return;
    }

    case 'scorer:reset': {
      const user = await store.getUserBySessionToken(msg.token);
      if (!user || user.role !== 'admin') {
        sendJson(meta.ws, { type: 'error', message: 'Admin role required.' });
        return;
      }
      await resetMatch(matchId, true);
      return;
    }
  }
}

wss.on('connection', (ws, req) => {
  const url = new URL(req.url ?? '/ws', `http://${req.headers.host ?? 'localhost'}`);
  const requestedMatchId = url.searchParams.get('matchId') ?? DEMO_MATCH_ID;
  const matchId = matches[requestedMatchId] ? requestedMatchId : DEMO_MATCH_ID;
  const clientId =
    url.searchParams.get('clientId')?.slice(0, 64) ??
    `fan-${Math.random().toString(36).slice(2, 10)}`;

  // Support both `since=<seq>` (required contract) and `lastSeq=<seq>`
  const sinceRaw = url.searchParams.get('since') ?? url.searchParams.get('lastSeq');
  const hasSince = sinceRaw !== null;
  const sinceSeq = Number(sinceRaw ?? 0);
  const needsReplay = hasSince && Number.isFinite(sinceSeq) && sinceSeq >= 0;

  const meta: ClientMeta = {
    ws,
    matchId,
    clientId,
    replaying: needsReplay,
    pendingLiveQueue: [],
  };
  clients.add(meta);

  const match = matches[matchId];
  if (needsReplay) {
    Promise.all([
      store.getBallsSinceSeq(matchId, sinceSeq, 300),
      store.getSyncEventsSince(matchId, sinceSeq),
    ])
      .then(([missedBalls, missedEvents]) => {
        let lastReplayedSeq = sinceSeq;
        // M3: Replay every missed ball strictly in order BEFORE any live messages
        for (const entry of missedBalls) {
          if (entry.seq > lastReplayedSeq) lastReplayedSeq = entry.seq;
          sendJson(ws, {
            type: 'ball',
            matchId,
            seq: entry.seq,
            ball: serializeBall(matchId, entry),
          });
        }
        sendJson(ws, {
          type: 'catchup',
          matchId,
          latestSeq: match.seq,
          gapTooLarge: missedEvents.length >= MAX_EVENT_LOG - 1,
          events: missedEvents,
          snapshot: sanitizedSnapshot(match),
        });

        // Flush any live events queued during replay (skipping duplicates already sent)
        const queued = meta.pendingLiveQueue.splice(0);
        meta.replaying = false;
        const maxQueuedBase = Math.max(
          lastReplayedSeq,
          missedEvents.length > 0 ? missedEvents[missedEvents.length - 1].seq : 0,
        );
        for (const item of queued) {
          if (ws.readyState === WebSocket.OPEN) {
            if (typeof item.seq === 'number' && item.seq <= maxQueuedBase) continue;
            ws.send(item.raw);
          }
        }
      })
      .catch(() => {
        meta.replaying = false;
        meta.pendingLiveQueue = [];
        sendJson(ws, { type: 'snapshot', matchId, snapshot: sanitizedSnapshot(match) });
      });
  } else {
    sendJson(ws, { type: 'snapshot', matchId, snapshot: sanitizedSnapshot(match) });
  }

  sendJson(ws, { type: 'matches:summary', summaries: buildSummaries() });

  ws.on('message', (data) => {
    try {
      const parsed = JSON.parse(data.toString()) as ClientToServerMessage;
      void handleClientMessage(meta, parsed);
    } catch {
      sendJson(ws, { type: 'error', message: 'Invalid JSON payload' });
    }
  });

  ws.on('close', () => {
    clients.delete(meta);
  });
});

// -----------------------------------------------------------------------------
// Bootstrap Storage (MongoDB) -> Pub/Sub (Redis) -> Simulator -> HTTP/WS
// -----------------------------------------------------------------------------

async function bootstrap(): Promise<void> {
  await store.init();
  await pubsub.init({
    onRoomEvent: deliverRoomEventLocally,
    onSummaries: deliverSummariesLocally,
  });
  await bootstrapMatches();

  for (const id of Object.keys(matches)) {
    syncFeedTimer(id);
  }

  if (process.env.NODE_ENV === 'production') {
    const distDir = path.join(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        allowedHosts: ['.run.app', 'localhost', '127.0.0.1'],
        hmr: false,
        ws: {
          server,
          path: '/__vite_hmr',
        },
        watch: null,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(
      `Krikbuzz Live on http://localhost:${PORT} [storage=${store.backend}, pubsub=${pubsub.backend}, ws=ws]`,
    );
  });
}

let shuttingDown = false;
async function gracefulShutdown(): Promise<void> {
  if (shuttingDown) return;
  shuttingDown = true;
  await Promise.all([pubsub.close(), store.close()]);
  process.exit(0);
}

process.on('SIGINT', () => {
  void gracefulShutdown();
});
process.on('SIGTERM', () => {
  void gracefulShutdown();
});

bootstrap().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
