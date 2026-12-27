import crypto from 'crypto';
import { createClient, type RedisClientType } from 'redis';
import type { MatchSummary, SyncEvent } from '../src/types/match.ts';

type RoomEventHandler = (matchId: string, event: SyncEvent, isRemote: boolean) => void;
type SummariesHandler = (summaries: MatchSummary[]) => void;

const CHANNEL_ROOM_PREFIX = 'krikbuzz:room:';
const CHANNEL_SUMMARIES = 'krikbuzz:summaries';

interface PubSubEnvelope<T> {
  originId: string;
  payload: T;
}

/**
 * Redis Pub/Sub adapter for horizontal WebSocket scale-out across multiple instances.
 * Automatically activates when `REDIS_URL` is configured; otherwise operates
 * in zero-latency single-node in-process mode with the exact same interface.
 */
class MatchPubSubBus {
  private readonly instanceId = process.env.WS_NODE_ID?.trim() || crypto.randomUUID();
  private pub: RedisClientType | null = null;
  private sub: RedisClientType | null = null;
  private mode: 'redis' | 'in-process' = 'in-process';
  private onRoomEvent: RoomEventHandler | null = null;
  private onSummaries: SummariesHandler | null = null;

  get backend(): 'redis' | 'in-process' {
    return this.mode;
  }

  get nodeId(): string {
    return this.instanceId.slice(0, 12);
  }

  async init(handlers: {
    onRoomEvent: RoomEventHandler;
    onSummaries: SummariesHandler;
  }): Promise<'redis' | 'in-process'> {
    this.onRoomEvent = handlers.onRoomEvent;
    this.onSummaries = handlers.onSummaries;

    const url = process.env.REDIS_URL?.trim();
    if (!url) {
      this.mode = 'in-process';
      console.log(`Pub/Sub [${this.nodeId}]: REDIS_URL not set — using single-node in-process WebSocket fan-out.`);
      return this.mode;
    }

    try {
      const pub = createClient({ url, socket: { connectTimeout: 5000 } });
      const sub = pub.duplicate();

      pub.on('error', (err) => console.warn(`Redis pub error [${this.nodeId}]:`, err?.message ?? err));
      sub.on('error', (err) => console.warn(`Redis sub error [${this.nodeId}]:`, err?.message ?? err));

      await Promise.all([pub.connect(), sub.connect()]);

      await sub.pSubscribe(`${CHANNEL_ROOM_PREFIX}*`, (raw, channel) => {
        try {
          const env = JSON.parse(raw) as PubSubEnvelope<SyncEvent>;
          if (env.originId === this.instanceId) return; // already fanned out locally
          const matchId = channel.slice(CHANNEL_ROOM_PREFIX.length);
          this.onRoomEvent?.(matchId, env.payload, true);
        } catch {
          // ignore malformed pub/sub message
        }
      });

      await sub.subscribe(CHANNEL_SUMMARIES, (raw) => {
        try {
          const env = JSON.parse(raw) as PubSubEnvelope<MatchSummary[]>;
          if (env.originId === this.instanceId) return;
          this.onSummaries?.(env.payload);
        } catch {
          // ignore malformed pub/sub message
        }
      });

      this.pub = pub;
      this.sub = sub;
      this.mode = 'redis';
      console.log(`Pub/Sub [${this.nodeId}]: Connected to Redis for multi-instance WebSocket scale-out.`);
      return this.mode;
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      console.warn(`Pub/Sub [${this.nodeId}]: Redis connection failed (${message}) — falling back to in-process fan-out.`);
      this.mode = 'in-process';
      return this.mode;
    }
  }

  publishRoomEvent(matchId: string, event: SyncEvent): void {
    // Immediate local fan-out (<1ms)
    this.onRoomEvent?.(matchId, event, false);

    // Replicate to peer WebSocket instances when Redis is enabled
    if (this.mode === 'redis' && this.pub) {
      const env: PubSubEnvelope<SyncEvent> = {
        originId: this.instanceId,
        payload: event,
      };
      this.pub
        .publish(`${CHANNEL_ROOM_PREFIX}${matchId}`, JSON.stringify(env))
        .catch((err) => console.warn(`Redis publish room event failed [${this.nodeId}]:`, err?.message ?? err));
    }
  }

  publishSummaries(summaries: MatchSummary[]): void {
    this.onSummaries?.(summaries);

    if (this.mode === 'redis' && this.pub) {
      const env: PubSubEnvelope<MatchSummary[]> = {
        originId: this.instanceId,
        payload: summaries,
      };
      this.pub
        .publish(CHANNEL_SUMMARIES, JSON.stringify(env))
        .catch((err) => console.warn('Redis publish summaries failed:', err?.message ?? err));
    }
  }

  async close(): Promise<void> {
    await Promise.all([
      this.sub?.quit().catch(() => {}),
      this.pub?.quit().catch(() => {}),
    ]);
    this.sub = null;
    this.pub = null;
  }
}

export const pubsub = new MatchPubSubBus();
