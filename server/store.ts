import crypto from 'crypto';
import { MongoClient, type Collection, type Db } from 'mongodb';
import type {
  AuthUser,
  ChatMessage,
  CommentaryEntry,
  MatchSnapshot,
  PredictionLeaderboardEntry,
  PredictionPickType,
  SyncEvent,
} from '../src/types/match.ts';

interface MongoUserDoc {
  _id: string;
  username: string;
  usernameLower: string;
  email: string;
  passwordHash: string;
  passwordSalt: string;
  role?: 'fan' | 'user' | 'admin';
  teamCode: string;
  points: number;
  streak: number;
  correctPicks: number;
  totalPicks: number;
  createdAt: number;
}

interface MongoSessionDoc {
  _id: string; // opaque bearer token
  userId: string;
  expiresAt: Date;
  createdAt: number;
}

interface MongoMatchDoc {
  _id: string;
  seq: number;
  cycle: number;
  state: MatchSnapshot;
  updatedAt: number;
}

interface MongoBallDoc extends CommentaryEntry {
  _id: string;
  matchId: string;
  cycle: number;
}

interface MongoPredictionDoc {
  _id: string;
  matchId: string;
  userId?: string;
  clientId: string;
  author: string;
  targetBallKey: string;
  pick: PredictionPickType;
  actual?: PredictionPickType;
  hit?: boolean;
  pointsDelta: number;
  status: 'pending' | 'resolved';
  createdAt: number;
  resolvedAt?: number;
}

interface MongoOverPredictionDoc {
  _id: string;
  matchId: string;
  cycle: number;
  userId: string;
  author: string;
  innings: number;
  over: number;
  bucket: '0-5' | '6-10' | '11+';
  actualRuns?: number;
  actualBucket?: '0-5' | '6-10' | '11+';
  hit?: boolean;
  pointsDelta: number;
  status: 'pending' | 'resolved';
  createdAt: number;
  resolvedAt?: number;
}

interface MongoChatDoc extends ChatMessage {
  _id: string;
  matchId: string;
}

interface MongoSyncEventDoc extends SyncEvent {
  _id: string;
}

function hashPassword(password: string, salt?: string): { hash: string; salt: string } {
  const useSalt = salt ?? crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, useSalt, 64).toString('hex');
  return { hash, salt: useSalt };
}

function verifyPassword(password: string, storedHash: string, storedSalt: string): boolean {
  const { hash } = hashPassword(password, storedSalt);
  const a = Buffer.from(hash, 'hex');
  const b = Buffer.from(storedHash, 'hex');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function toAuthUser(doc: MongoUserDoc): AuthUser {
  return {
    id: doc._id,
    name: doc.username,
    username: doc.username,
    email: doc.email,
    role: doc.role === 'admin' ? 'admin' : 'fan',
    teamCode: doc.teamCode,
    points: doc.points,
    streak: doc.streak,
    correctPicks: doc.correctPicks,
    totalPicks: doc.totalPicks,
    createdAt: doc.createdAt,
  };
}

/**
 * MongoDB-backed data store.
 * When `MONGODB_URI` is not configured (e.g. preview without a DB server),
 * it falls back to a pure JavaScript in-memory store with the exact same
 * collection shapes so the app can still run.
 */
class MatchStore {
  private client: MongoClient | null = null;
  private db: Db | null = null;
  private mode: 'mongodb' | 'memory' = 'memory';

  // MongoDB collections
  private users!: Collection<MongoUserDoc>;
  private sessions!: Collection<MongoSessionDoc>;
  private matchSnapshots!: Collection<MongoMatchDoc>;
  private balls!: Collection<MongoBallDoc>;
  private predictions!: Collection<MongoPredictionDoc>;
  private overPredictions!: Collection<MongoOverPredictionDoc>;
  private chatMessages!: Collection<MongoChatDoc>;
  private syncEvents!: Collection<MongoSyncEventDoc>;

  // Pure JS in-memory fallback (used only when MONGODB_URI is unset/unreachable)
  private memUsers = new Map<string, MongoUserDoc>();
  private memSessions = new Map<string, MongoSessionDoc>();
  private memMatches = new Map<string, MongoMatchDoc>();
  private memBalls = new Map<string, MongoBallDoc>();
  private memPredictions = new Map<string, MongoPredictionDoc>();
  private memOverPredictions = new Map<string, MongoOverPredictionDoc>();
  private memChat = new Map<string, MongoChatDoc>();
  private memSyncEvents = new Map<string, MongoSyncEventDoc>();

  get backend(): 'mongodb' | 'memory' {
    return this.mode;
  }

  async init(): Promise<'mongodb' | 'memory'> {
    const uri = process.env.MONGODB_URI?.trim();
    if (!uri) {
      this.mode = 'memory';
      console.log('Storage: MONGODB_URI not set — using in-memory store (set MONGODB_URI for persistent MongoDB).');
      return this.mode;
    }

    try {
      const dbName = process.env.MONGODB_DB?.trim() || 'krikbuzz_live';
      const client = new MongoClient(uri, { serverSelectionTimeoutMS: 5000 });
      await client.connect();
      const db = client.db(dbName);
      await db.command({ ping: 1 });

      this.client = client;
      this.db = db;
      this.users = db.collection<MongoUserDoc>('users');
      this.sessions = db.collection<MongoSessionDoc>('sessions');
      this.matchSnapshots = db.collection<MongoMatchDoc>('match_snapshots');
      this.balls = db.collection<MongoBallDoc>('balls');
      this.predictions = db.collection<MongoPredictionDoc>('predictions');
      this.overPredictions = db.collection<MongoOverPredictionDoc>('over_predictions');
      this.chatMessages = db.collection<MongoChatDoc>('chat_messages');
      this.syncEvents = db.collection<MongoSyncEventDoc>('sync_events');

      await Promise.all([
        this.users.createIndex({ email: 1 }, { unique: true }),
        this.users.createIndex({ usernameLower: 1 }, { unique: true }),
        this.sessions.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
        this.balls.createIndex({ matchId: 1, seq: -1 }),
        this.predictions.createIndex({ matchId: 1, targetBallKey: 1, status: 1 }),
        this.overPredictions.createIndex(
          { matchId: 1, cycle: 1, userId: 1, innings: 1, over: 1 },
          { unique: true },
        ),
        this.overPredictions.createIndex({ matchId: 1, cycle: 1, innings: 1, over: 1, status: 1 }),
        this.chatMessages.createIndex({ matchId: 1, timestamp: 1 }),
        this.syncEvents.createIndex({ matchId: 1, seq: 1 }),
      ]);

      this.mode = 'mongodb';
      console.log(`Storage: Connected to MongoDB database "${dbName}".`);
      return this.mode;
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      console.warn(`Storage: MongoDB connection failed (${message}) — using in-memory store.`);
      this.mode = 'memory';
      return this.mode;
    }
  }

  async close(): Promise<void> {
    if (this.client) {
      await this.client.close();
      this.client = null;
      this.db = null;
    }
  }

  // --- Users & Sessions ---
  async createUser(input: {
    username: string;
    email: string;
    password: string;
    teamCode: string;
    role?: 'fan' | 'admin';
  }): Promise<AuthUser> {
    const username = String(input.username).trim().slice(0, 24);
    const usernameLower = username.toLowerCase();
    const email = String(input.email).trim().toLowerCase().slice(0, 100);
    const teamCode = String(input.teamCode || 'IND').trim().slice(0, 8);
    const role = input.role === 'admin' ? 'admin' : 'fan';
    const { hash, salt } = hashPassword(input.password);
    const doc: MongoUserDoc = {
      _id: `usr-${crypto.randomUUID()}`,
      username,
      usernameLower,
      email,
      passwordHash: hash,
      passwordSalt: salt,
      role,
      teamCode,
      points: 0,
      streak: 0,
      correctPicks: 0,
      totalPicks: 0,
      createdAt: Date.now(),
    };

    if (this.mode !== 'mongodb') {
      for (const existing of this.memUsers.values()) {
        if (existing.email === email || existing.usernameLower === usernameLower) {
          throw new Error('UNIQUE constraint: email or username already exists');
        }
      }
      this.memUsers.set(doc._id, doc);
      return toAuthUser(doc);
    }

    try {
      await this.users.insertOne(doc);
    } catch (err: unknown) {
      const code = (err as { code?: number })?.code;
      if (code === 11000) {
        throw new Error('UNIQUE constraint: email or username already exists');
      }
      throw err;
    }
    return toAuthUser(doc);
  }

  async authenticateUser(email: string, password: string): Promise<AuthUser | null> {
    const safeEmail = String(email).trim().toLowerCase();
    const safePass = String(password);

    if (this.mode !== 'mongodb') {
      for (const doc of this.memUsers.values()) {
        if (doc.email === safeEmail) {
          return verifyPassword(safePass, doc.passwordHash, doc.passwordSalt)
            ? toAuthUser(doc)
            : null;
        }
      }
      return null;
    }

    const doc = await this.users.findOne({ email: safeEmail });
    if (!doc) return null;
    if (!verifyPassword(safePass, doc.passwordHash, doc.passwordSalt)) return null;
    return toAuthUser(doc);
  }

  async createSession(userId: string): Promise<string> {
    const safeUserId = String(userId);
    const token = crypto.randomBytes(32).toString('hex');
    const now = Date.now();
    const doc: MongoSessionDoc = {
      _id: token,
      userId: safeUserId,
      expiresAt: new Date(now + 1000 * 60 * 60 * 24 * 7),
      createdAt: now,
    };

    if (this.mode !== 'mongodb') {
      this.memSessions.set(token, doc);
      return token;
    }

    await this.sessions.insertOne(doc);
    return token;
  }

  async getUserBySessionToken(token?: string | null): Promise<AuthUser | null> {
    if (!token || typeof token !== 'string' || token.length < 16) return null;

    if (this.mode !== 'mongodb') {
      const session = this.memSessions.get(token);
      if (!session) return null;
      if (session.expiresAt.getTime() < Date.now()) {
        this.memSessions.delete(token);
        return null;
      }
      const userDoc = this.memUsers.get(session.userId);
      return userDoc ? toAuthUser(userDoc) : null;
    }

    const session = await this.sessions.findOne({ _id: token });
    if (!session) return null;
    if (session.expiresAt.getTime() < Date.now()) {
      await this.sessions.deleteOne({ _id: token });
      return null;
    }
    const userDoc = await this.users.findOne({ _id: session.userId });
    return userDoc ? toAuthUser(userDoc) : null;
  }

  async deleteSession(token: string): Promise<void> {
    const safeToken = String(token);
    if (this.mode !== 'mongodb') {
      this.memSessions.delete(safeToken);
      return;
    }
    await this.sessions.deleteOne({ _id: safeToken });
  }

  async getGlobalLeaderboard(limit = 15): Promise<PredictionLeaderboardEntry[]> {
    const safeLimit = Math.max(1, Math.min(50, Math.floor(Number(limit) || 15)));
    const docs =
      this.mode !== 'mongodb'
        ? Array.from(this.memUsers.values())
            .sort((a, b) => b.points - a.points || b.correctPicks - a.correctPicks || a.createdAt - b.createdAt)
            .slice(0, safeLimit)
        : await this.users
            .find({})
            .sort({ points: -1, correctPicks: -1, createdAt: 1 })
            .limit(safeLimit)
            .toArray();

    return docs.map((d) => ({
      clientId: d._id,
      userId: d._id,
      author: d.username,
      teamCode: d.teamCode,
      points: d.points,
      streak: d.streak,
      correct: d.correctPicks,
      total: d.totalPicks,
    }));
  }

  // --- Match Snapshots ---
  async loadMatchSnapshots(): Promise<Record<string, MatchSnapshot>> {
    const out: Record<string, MatchSnapshot> = {};
    if (this.mode !== 'mongodb') {
      for (const [id, doc] of this.memMatches.entries()) {
        out[id] = structuredClone(doc.state);
      }
      return out;
    }
    const docs = await this.matchSnapshots.find({}).toArray();
    for (const d of docs) out[d._id] = d.state;
    return out;
  }

  async saveMatchSnapshot(match: MatchSnapshot): Promise<void> {
    const id = String(match.id);
    if (this.mode !== 'mongodb') {
      this.memMatches.set(id, {
        _id: id,
        seq: match.seq,
        cycle: match.cycle ?? 1,
        state: structuredClone(match),
        updatedAt: match.updatedAt,
      });
      return;
    }
    await this.matchSnapshots.updateOne(
      { _id: id },
      {
        $set: {
          seq: match.seq,
          cycle: match.cycle ?? 1,
          state: match,
          updatedAt: match.updatedAt,
        },
      },
      { upsert: true },
    );
  }

  // --- Balls ---
  async insertBallRecord(matchId: string, cycle: number, entry: CommentaryEntry): Promise<void> {
    if (this.mode !== 'mongodb') {
      if (!this.memBalls.has(entry.id)) {
        this.memBalls.set(entry.id, {
          ...entry,
          _id: entry.id,
          matchId: String(matchId),
          cycle,
        });
      }
      return;
    }
    await this.balls.updateOne(
      { _id: entry.id },
      {
        $setOnInsert: {
          ...entry,
          _id: entry.id,
          matchId: String(matchId),
          cycle,
        },
      },
      { upsert: true },
    );
  }

  async updateBallCommentary(
    ballId: string,
    headline: string,
    text: string,
    aiEnhanced = true,
  ): Promise<void> {
    if (this.mode !== 'mongodb') {
      const existing = this.memBalls.get(String(ballId));
      if (existing) {
        existing.headline = headline;
        existing.text = text;
        existing.aiEnhanced = aiEnhanced;
      }
      return;
    }
    await this.balls.updateOne(
      { _id: String(ballId) },
      { $set: { headline, text, aiEnhanced } },
    );
  }

  async getPersistedBalls(matchId: string, limit = 50): Promise<CommentaryEntry[]> {
    const safeLimit = Math.max(1, Math.min(100, Math.floor(Number(limit) || 50)));
    const docs =
      this.mode !== 'mongodb'
        ? Array.from(this.memBalls.values())
            .filter((b) => b.matchId === String(matchId))
            .sort((a, b) => b.timestamp - a.timestamp || b.seq - a.seq)
            .slice(0, safeLimit)
        : await this.balls
            .find({ matchId: String(matchId) })
            .sort({ timestamp: -1, seq: -1 })
            .limit(safeLimit)
            .toArray();

    return docs.map(({ _id: _omit, matchId: _m, cycle: _c, ...rest }) => rest);
  }

  async getBallsSinceSeq(matchId: string, sinceSeq: number, limit = 200): Promise<CommentaryEntry[]> {
    const safeSeq = Number.isFinite(sinceSeq) ? sinceSeq : 0;
    const safeLimit = Math.max(1, Math.min(300, Math.floor(Number(limit) || 200)));
    const docs =
      this.mode !== 'mongodb'
        ? Array.from(this.memBalls.values())
            .filter((b) => b.matchId === String(matchId) && b.seq > safeSeq)
            .sort((a, b) => a.seq - b.seq)
            .slice(0, safeLimit)
        : await this.balls
            .find({ matchId: String(matchId), seq: { $gt: safeSeq } })
            .sort({ seq: 1 })
            .limit(safeLimit)
            .toArray();

    return docs.map(({ _id: _omit, matchId: _m, cycle: _c, ...rest }) => rest);
  }

  // --- Over Bucket Predictions ---
  async createOverPredictionRecord(input: {
    matchId: string;
    cycle: number;
    userId: string;
    author: string;
    innings: number;
    over: number;
    bucket: '0-5' | '6-10' | '11+';
  }): Promise<{
    id: string;
    matchId: string;
    innings: number;
    over: number;
    bucket: '0-5' | '6-10' | '11+';
    status: 'pending';
  }> {
    const id = `opred-${crypto.randomUUID()}`;
    const doc: MongoOverPredictionDoc = {
      _id: id,
      matchId: String(input.matchId),
      cycle: input.cycle,
      userId: String(input.userId),
      author: String(input.author),
      innings: input.innings,
      over: input.over,
      bucket: input.bucket,
      pointsDelta: 0,
      status: 'pending',
      createdAt: Date.now(),
    };

    if (this.mode !== 'mongodb') {
      for (const existing of this.memOverPredictions.values()) {
        if (
          existing.matchId === doc.matchId &&
          existing.cycle === doc.cycle &&
          existing.userId === doc.userId &&
          existing.innings === doc.innings &&
          existing.over === doc.over
        ) {
          throw new Error('DUPLICATE_OVER_PREDICTION');
        }
      }
      this.memOverPredictions.set(id, doc);
    } else {
      try {
        await this.overPredictions.insertOne(doc);
      } catch (err: unknown) {
        const code = (err as { code?: number })?.code;
        if (code === 11000) {
          throw new Error('DUPLICATE_OVER_PREDICTION');
        }
        throw err;
      }
    }

    return {
      id,
      matchId: input.matchId,
      innings: input.innings,
      over: input.over,
      bucket: input.bucket,
      status: 'pending',
    };
  }

  async getUserOverPredictions(matchId: string, cycle: number, userId: string) {
    const docs =
      this.mode !== 'mongodb'
        ? Array.from(this.memOverPredictions.values())
            .filter((d) => d.matchId === String(matchId) && d.cycle === cycle && d.userId === String(userId))
            .sort((a, b) => b.over - a.over)
            .slice(0, 20)
        : await this.overPredictions
            .find({ matchId: String(matchId), cycle, userId: String(userId) })
            .sort({ over: -1 })
            .limit(20)
            .toArray();

    return docs.map((d) => ({
      id: d._id,
      matchId: d.matchId,
      innings: d.innings,
      over: d.over,
      bucket: d.bucket,
      actualRuns: d.actualRuns,
      actualBucket: d.actualBucket,
      hit: d.hit,
      pointsDelta: d.pointsDelta,
      status: d.status,
      createdAt: d.createdAt,
      resolvedAt: d.resolvedAt,
    }));
  }

  async resolveOverPredictions(
    matchId: string,
    cycle: number,
    innings: number,
    over: number,
    actualRuns: number,
  ): Promise<
    {
      userId: string;
      over: number;
      bucket: '0-5' | '6-10' | '11+';
      actualBucket: '0-5' | '6-10' | '11+';
      actualRuns: number;
      pointsDelta: number;
      exact: boolean;
    }[]
  > {
    const bucketOrder: ('0-5' | '6-10' | '11+')[] = ['0-5', '6-10', '11+'];
    const actualBucket: '0-5' | '6-10' | '11+' = actualRuns <= 5 ? '0-5' : actualRuns <= 10 ? '6-10' : '11+';
    const actualIdx = bucketOrder.indexOf(actualBucket);

    const pending =
      this.mode !== 'mongodb'
        ? Array.from(this.memOverPredictions.values()).filter(
            (d) =>
              d.matchId === String(matchId) &&
              d.cycle === cycle &&
              d.innings === innings &&
              d.over === over &&
              d.status === 'pending',
          )
        : await this.overPredictions
            .find({ matchId: String(matchId), cycle, innings, over, status: 'pending' })
            .toArray();

    const graded: {
      userId: string;
      over: number;
      bucket: '0-5' | '6-10' | '11+';
      actualBucket: '0-5' | '6-10' | '11+';
      actualRuns: number;
      pointsDelta: number;
      exact: boolean;
    }[] = [];

    for (const doc of pending) {
      const diff = Math.abs(bucketOrder.indexOf(doc.bucket) - actualIdx);
      const exact = diff === 0;
      const pts = diff === 0 ? 10 : diff === 1 ? 3 : 0;

      if (this.mode !== 'mongodb') {
        doc.actualRuns = actualRuns;
        doc.actualBucket = actualBucket;
        doc.hit = exact;
        doc.pointsDelta = pts;
        doc.status = 'resolved';
        doc.resolvedAt = Date.now();
        const user = this.memUsers.get(doc.userId);
        if (user) {
          user.points += pts;
          user.totalPicks += 1;
          if (exact) {
            user.streak += 1;
            user.correctPicks += 1;
          } else {
            user.streak = 0;
          }
        }
      } else {
        await this.overPredictions.updateOne(
          { _id: doc._id },
          {
            $set: {
              actualRuns,
              actualBucket,
              hit: exact,
              pointsDelta: pts,
              status: 'resolved',
              resolvedAt: Date.now(),
            },
          },
        );
        if (exact) {
          await this.users.updateOne(
            { _id: doc.userId },
            { $inc: { points: pts, streak: 1, correctPicks: 1, totalPicks: 1 } },
          );
        } else if (pts > 0) {
          await this.users.updateOne(
            { _id: doc.userId },
            { $set: { streak: 0 }, $inc: { points: pts, totalPicks: 1 } },
          );
        } else {
          await this.users.updateOne(
            { _id: doc.userId },
            { $set: { streak: 0 }, $inc: { totalPicks: 1 } },
          );
        }
      }

      graded.push({
        userId: doc.userId,
        over,
        bucket: doc.bucket,
        actualBucket,
        actualRuns,
        pointsDelta: pts,
        exact,
      });
    }
    return graded;
  }

  // --- Predictions (per-ball) ---
  async upsertPredictionRecord(input: {
    matchId: string;
    userId?: string;
    clientId: string;
    author: string;
    targetBallKey: string;
    pick: PredictionPickType;
  }): Promise<void> {
    if (this.mode !== 'mongodb') {
      for (const existing of this.memPredictions.values()) {
        if (
          existing.matchId === String(input.matchId) &&
          existing.clientId === String(input.clientId) &&
          existing.targetBallKey === String(input.targetBallKey) &&
          existing.status === 'pending'
        ) {
          existing.pick = input.pick;
          existing.author = String(input.author);
          existing.userId = input.userId;
          existing.createdAt = Date.now();
          return;
        }
      }
      const id = `pred-${crypto.randomUUID()}`;
      this.memPredictions.set(id, {
        _id: id,
        matchId: String(input.matchId),
        userId: input.userId,
        clientId: String(input.clientId),
        author: String(input.author),
        targetBallKey: String(input.targetBallKey),
        pick: input.pick,
        pointsDelta: 0,
        status: 'pending',
        createdAt: Date.now(),
      });
      return;
    }

    await this.predictions.updateOne(
      {
        matchId: String(input.matchId),
        clientId: String(input.clientId),
        targetBallKey: String(input.targetBallKey),
        status: 'pending',
      },
      {
        $set: {
          pick: input.pick,
          author: String(input.author),
          userId: input.userId,
          createdAt: Date.now(),
        },
        $setOnInsert: {
          _id: `pred-${crypto.randomUUID()}`,
          pointsDelta: 0,
        },
      },
      { upsert: true },
    );
  }

  async resolvePredictionRecord(input: {
    matchId: string;
    clientId: string;
    userId?: string;
    targetBallKey: string;
    actual: PredictionPickType;
    hit: boolean;
    pointsDelta: number;
  }): Promise<void> {
    if (this.mode !== 'mongodb') {
      for (const existing of this.memPredictions.values()) {
        if (
          existing.matchId === String(input.matchId) &&
          existing.clientId === String(input.clientId) &&
          existing.targetBallKey === String(input.targetBallKey) &&
          existing.status === 'pending'
        ) {
          existing.actual = input.actual;
          existing.hit = input.hit;
          existing.pointsDelta = input.pointsDelta;
          existing.status = 'resolved';
          existing.resolvedAt = Date.now();
        }
      }
      if (input.userId) {
        const user = this.memUsers.get(String(input.userId));
        if (user) {
          user.totalPicks += 1;
          if (input.hit) {
            user.points += input.pointsDelta;
            user.streak += 1;
            user.correctPicks += 1;
          } else {
            user.streak = 0;
          }
        }
      }
      return;
    }

    await this.predictions.updateMany(
      {
        matchId: String(input.matchId),
        clientId: String(input.clientId),
        targetBallKey: String(input.targetBallKey),
        status: 'pending',
      },
      {
        $set: {
          actual: input.actual,
          hit: input.hit,
          pointsDelta: input.pointsDelta,
          status: 'resolved',
          resolvedAt: Date.now(),
        },
      },
    );

    if (input.userId) {
      if (input.hit) {
        await this.users.updateOne(
          { _id: String(input.userId) },
          {
            $inc: {
              points: input.pointsDelta,
              streak: 1,
              correctPicks: 1,
              totalPicks: 1,
            },
          },
        );
      } else {
        await this.users.updateOne(
          { _id: String(input.userId) },
          { $set: { streak: 0 }, $inc: { totalPicks: 1 } },
        );
      }
    }
  }

  async getRecentPredictions(matchId: string, limit = 25): Promise<unknown[]> {
    const safeLimit = Math.max(1, Math.min(100, Math.floor(Number(limit) || 25)));
    if (this.mode !== 'mongodb') {
      return Array.from(this.memPredictions.values())
        .filter((p) => p.matchId === String(matchId))
        .sort((a, b) => b.createdAt - a.createdAt)
        .slice(0, safeLimit);
    }
    return this.predictions
      .find({ matchId: String(matchId) })
      .sort({ createdAt: -1 })
      .limit(safeLimit)
      .toArray();
  }

  // --- Chat ---
  async insertChatRecord(matchId: string, msg: ChatMessage): Promise<void> {
    if (this.mode !== 'mongodb') {
      if (!this.memChat.has(msg.id)) {
        this.memChat.set(msg.id, { ...msg, _id: msg.id, matchId: String(matchId) });
      }
      return;
    }
    await this.chatMessages.updateOne(
      { _id: msg.id },
      { $setOnInsert: { ...msg, _id: msg.id, matchId: String(matchId) } },
      { upsert: true },
    );
  }

  async getPersistedChat(matchId: string, limit = 80): Promise<ChatMessage[]> {
    const safeLimit = Math.max(1, Math.min(200, Math.floor(Number(limit) || 80)));
    const docs =
      this.mode !== 'mongodb'
        ? Array.from(this.memChat.values())
            .filter((c) => c.matchId === String(matchId))
            .sort((a, b) => b.timestamp - a.timestamp)
            .slice(0, safeLimit)
        : await this.chatMessages
            .find({ matchId: String(matchId) })
            .sort({ timestamp: -1 })
            .limit(safeLimit)
            .toArray();

    return docs.reverse().map(({ _id: _omit, matchId: _m, ...rest }) => rest);
  }

  // --- Sync Event Ring (for lossless catch-up) ---
  async insertSyncEventRecord(event: SyncEvent): Promise<void> {
    if (this.mode !== 'mongodb') {
      if (!this.memSyncEvents.has(event.id)) {
        this.memSyncEvents.set(event.id, { ...event, _id: event.id });
      }
      const forMatch = Array.from(this.memSyncEvents.values())
        .filter((e) => e.matchId === event.matchId)
        .sort((a, b) => b.seq - a.seq);
      if (forMatch.length > 350) {
        const cutoffSeq = forMatch[300].seq;
        for (const [id, ev] of this.memSyncEvents.entries()) {
          if (ev.matchId === event.matchId && ev.seq < cutoffSeq) {
            this.memSyncEvents.delete(id);
          }
        }
      }
      return;
    }

    await this.syncEvents.updateOne(
      { _id: event.id },
      { $setOnInsert: { ...event, _id: event.id } },
      { upsert: true },
    );
    const count = await this.syncEvents.countDocuments({ matchId: event.matchId });
    if (count > 350) {
      const oldest = await this.syncEvents
        .find({ matchId: event.matchId })
        .sort({ seq: -1 })
        .skip(300)
        .limit(1)
        .toArray();
      if (oldest.length > 0) {
        await this.syncEvents.deleteMany({
          matchId: event.matchId,
          seq: { $lt: oldest[0].seq },
        });
      }
    }
  }

  async getSyncEventsSince(matchId: string, sinceSeq: number): Promise<SyncEvent[]> {
    const safeSeq = Number.isFinite(sinceSeq) ? sinceSeq : 0;
    const docs =
      this.mode !== 'mongodb'
        ? Array.from(this.memSyncEvents.values())
            .filter((e) => e.matchId === String(matchId) && e.seq > safeSeq)
            .sort((a, b) => a.seq - b.seq)
            .slice(0, 300)
        : await this.syncEvents
            .find({ matchId: String(matchId), seq: { $gt: safeSeq } })
            .sort({ seq: 1 })
            .limit(300)
            .toArray();

    return docs.map(({ _id: _omit, ...rest }) => rest);
  }

  async getStats() {
    if (this.mode !== 'mongodb') {
      return {
        users: this.memUsers.size,
        balls: this.memBalls.size,
        predictions: this.memPredictions.size,
        chatMessages: this.memChat.size,
      };
    }
    const [users, balls, predictions, chatMessages] = await Promise.all([
      this.users.countDocuments(),
      this.balls.countDocuments(),
      this.predictions.countDocuments(),
      this.chatMessages.countDocuments(),
    ]);
    return { users, balls, predictions, chatMessages };
  }
}

export const store = new MatchStore();
