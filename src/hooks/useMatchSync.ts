import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  AskMessage,
  AuthUser,
  BallOutcomeType,
  ChatMessage,
  ClientToServerMessage,
  InningsSummary,
  LivePoll,
  MatchSnapshot,
  MatchSummary,
  NextBallPredictionEntry,
  PredictionPickType,
  ReactionType,
  ServerToClientMessage,
  SyncEvent,
  WicketMethod,
} from '../types/match.ts';

export type ConnectionStatus = 'connecting' | 'live' | 'reconnecting' | 'offline';

export interface FloatingBurst {
  id: string;
  reaction: ReactionType;
  author: string;
}

export interface PredictionToast {
  id: string;
  hit: boolean;
  pick: PredictionPickType;
  actual: PredictionPickType;
  pointsDelta: number;
}

function getOrCreateClientId(): string {
  try {
    const key = 'krikbuzz_client_id';
    let id = localStorage.getItem(key);
    if (!id) {
      id = `fan-${Math.random().toString(36).slice(2, 10)}-${Date.now().toString(36)}`;
      localStorage.setItem(key, id);
    }
    return id;
  } catch {
    return `fan-${Math.random().toString(36).slice(2, 10)}`;
  }
}

const CACHE_SUMMARIES_KEY = 'krikbuzz_cached_summaries_v1';
const CACHE_SNAP_PREFIX = 'krikbuzz_cached_snap_v1_';

function readCachedSummaries(): MatchSummary[] {
  try {
    const raw = localStorage.getItem(CACHE_SUMMARIES_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? (parsed as MatchSummary[]) : [];
  } catch {
    return [];
  }
}

function readCachedSnapshot(matchId: string): MatchSnapshot | null {
  try {
    const raw = localStorage.getItem(`${CACHE_SNAP_PREFIX}${matchId}`);
    return raw ? (JSON.parse(raw) as MatchSnapshot) : null;
  } catch {
    return null;
  }
}

function writeCachedSnapshot(snap: MatchSnapshot): void {
  try {
    localStorage.setItem(`${CACHE_SNAP_PREFIX}${snap.id}`, JSON.stringify(snap));
  } catch {
    // ignore quota errors
  }
}

export function useMatchSync(
  activeMatchId: string,
  authToken: string | null,
  authUser: AuthUser | null,
  onUserStatsRefresh?: () => void,
) {
  const clientIdRef = useRef<string>(getOrCreateClientId());
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pingIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const attemptsRef = useRef<number>(0);
  const lastSeqMapRef = useRef<Record<string, number>>({});
  const seenEventIdsRef = useRef<Set<string>>(new Set());
  const activeMatchIdRef = useRef<string>(activeMatchId);
  const simulatedOfflineRef = useRef<boolean>(false);
  const authUserRef = useRef<AuthUser | null>(authUser);
  const authTokenRef = useRef<string | null>(authToken);

  const [status, setStatus] = useState<ConnectionStatus>('connecting');
  const [simulatedOffline, setSimulatedOffline] = useState<boolean>(false);
  const [latencyMs, setLatencyMs] = useState<number | null>(null);
  const [summaries, setSummaries] = useState<MatchSummary[]>(() => readCachedSummaries());
  const [snapshot, setSnapshot] = useState<MatchSnapshot | null>(() => readCachedSnapshot(activeMatchId));
  const [caughtUpNotice, setCaughtUpNotice] = useState<{
    balls: number;
    events: number;
    fromSeq: number;
    toSeq: number;
  } | null>(null);
  const [lastBallFlash, setLastBallFlash] = useState<{
    id: string;
    outcome: BallOutcomeType;
  } | null>(null);
  const [bursts, setBursts] = useState<FloatingBurst[]>([]);
  const [predictionToast, setPredictionToast] = useState<PredictionToast | null>(null);

  activeMatchIdRef.current = activeMatchId;
  simulatedOfflineRef.current = simulatedOffline;
  authUserRef.current = authUser;
  authTokenRef.current = authToken;

  const effectiveClientId = authUser?.id ?? clientIdRef.current;

  const applyEvent = useCallback(
    (event: SyncEvent, isCatchup = false): boolean => {
      if (seenEventIdsRef.current.has(event.id)) return false;
      seenEventIdsRef.current.add(event.id);
      if (seenEventIdsRef.current.size > 900) {
        const iter = seenEventIdsRef.current.values();
        for (let i = 0; i < 250; i++) {
          const val = iter.next().value;
          if (val) seenEventIdsRef.current.delete(val);
        }
      }

      const prevSeq = lastSeqMapRef.current[event.matchId] ?? 0;
      if (event.seq > prevSeq) {
        lastSeqMapRef.current[event.matchId] = event.seq;
      }

      if (event.matchId !== activeMatchIdRef.current) return false;

      let countedAsBall = false;

      switch (event.type) {
        case 'ball:recorded': {
          countedAsBall = true;
          const incomingSnap = event.payload.snapshot as MatchSnapshot | undefined;
          const outcome = event.payload.outcome as BallOutcomeType | undefined;
          const graded = (event.payload.gradedPredictions ?? []) as {
            clientId: string;
            userId?: string;
            pick: PredictionPickType;
            actual: PredictionPickType;
            hit: boolean;
            pointsDelta: number;
          }[];

          if (incomingSnap) {
            writeCachedSnapshot(incomingSnap);
            setSnapshot(incomingSnap);
          }
          if (!isCatchup && outcome) {
            setLastBallFlash({ id: event.id, outcome });
          }

          const myId = authUserRef.current?.id ?? clientIdRef.current;
          const myGrade = graded.find((g) => g.clientId === myId || (g.userId && g.userId === myId));
          if (myGrade) {
            setPredictionToast({
              id: event.id,
              hit: myGrade.hit,
              pick: myGrade.pick,
              actual: myGrade.actual,
              pointsDelta: myGrade.pointsDelta,
            });
            onUserStatsRefresh?.();
            setTimeout(() => {
              setPredictionToast((cur) => (cur?.id === event.id ? null : cur));
            }, 4400);
          }

          const gradedOvers = (event.payload.gradedOverPredictions ?? []) as {
            userId: string;
            over: number;
            bucket: string;
            actualBucket: string;
            actualRuns: number;
            pointsDelta: number;
            exact: boolean;
          }[];
          const myOverGrade = gradedOvers.find((g) => g.userId === myId);
          if (myOverGrade) {
            onUserStatsRefresh?.();
          }
          break;
        }

        case 'commentary:enhanced': {
          const ballId = event.payload.ballId as string | undefined;
          const headline = event.payload.headline as string | undefined;
          const text = event.payload.text as string | undefined;
          if (!ballId || !headline || !text) break;
          setSnapshot((prev) => {
            if (!prev || prev.id !== event.matchId) return prev;
            return {
              ...prev,
              seq: Math.max(prev.seq, event.seq),
              commentary: prev.commentary.map((c) =>
                c.id === ballId ? { ...c, headline, text, aiEnhanced: true } : c,
              ),
            };
          });
          break;
        }

        case 'innings:summary': {
          const summary = event.payload.summary as InningsSummary | undefined;
          if (!summary) break;
          setSnapshot((prev) => {
            if (!prev || prev.id !== event.matchId) return prev;
            return {
              ...prev,
              seq: Math.max(prev.seq, event.seq),
              inningsSummary: summary,
            };
          });
          break;
        }

        case 'match:reset': {
          const incomingSnap = event.payload.snapshot as MatchSnapshot | undefined;
          if (incomingSnap) {
            setSnapshot(incomingSnap);
          }
          break;
        }

        case 'chat:message': {
          const msg = event.payload.message as ChatMessage | undefined;
          if (!msg) break;
          setSnapshot((prev) => {
            if (!prev || prev.id !== event.matchId) return prev;
            if (prev.chat.some((c) => c.id === msg.id)) {
              return { ...prev, seq: Math.max(prev.seq, event.seq) };
            }
            return {
              ...prev,
              seq: Math.max(prev.seq, event.seq),
              chat: [...prev.chat, msg].slice(-80),
            };
          });
          break;
        }

        case 'poll:updated': {
          const updatedPoll = event.payload.poll as LivePoll | undefined;
          if (!updatedPoll) break;
          setSnapshot((prev) => {
            if (!prev || prev.id !== event.matchId) return prev;
            return {
              ...prev,
              seq: Math.max(prev.seq, event.seq),
              polls: prev.polls.map((p) => (p.id === updatedPoll.id ? updatedPoll : p)),
            };
          });
          break;
        }

        case 'prediction:updated': {
          const activePredictions = event.payload.activePredictions as
            | NextBallPredictionEntry[]
            | undefined;
          const nextBallKey = event.payload.nextBallKey as string | undefined;
          if (!activePredictions) break;
          setSnapshot((prev) => {
            if (!prev || prev.id !== event.matchId) return prev;
            return {
              ...prev,
              seq: Math.max(prev.seq, event.seq),
              activePredictions,
              nextBallKey: nextBallKey ?? prev.nextBallKey,
            };
          });
          break;
        }

        case 'reaction:burst': {
          const reaction = event.payload.reaction as ReactionType | undefined;
          const reactionCounts = event.payload.reactionCounts as
            | Record<ReactionType, number>
            | undefined;
          const author = (event.payload.author as string) ?? 'Fan';
          setSnapshot((prev) => {
            if (!prev || prev.id !== event.matchId) return prev;
            return {
              ...prev,
              seq: Math.max(prev.seq, event.seq),
              reactionCounts: reactionCounts ?? prev.reactionCounts,
            };
          });
          if (!isCatchup && reaction) {
            const burstId = `${event.id}-${Math.random().toString(36).slice(2, 6)}`;
            setBursts((prev) => [...prev.slice(-10), { id: burstId, reaction, author }]);
            setTimeout(() => {
              setBursts((prev) => prev.filter((b) => b.id !== burstId));
            }, 1350);
          }
          break;
        }

        case 'feed:status': {
          const enabled = Boolean(event.payload.autoFeedEnabled);
          const intervalMs = Number(event.payload.feedIntervalMs ?? 2800);
          setSnapshot((prev) => {
            if (!prev || prev.id !== event.matchId) return prev;
            return {
              ...prev,
              seq: Math.max(prev.seq, event.seq),
              autoFeedEnabled: enabled,
              feedIntervalMs: intervalMs,
            };
          });
          break;
        }

        case 'presence:update': {
          const watchers = Number(event.payload.watchers ?? 0);
          if (watchers > 0) {
            setSnapshot((prev) => {
              if (!prev || prev.id !== event.matchId) return prev;
              return { ...prev, watchers };
            });
          }
          break;
        }
      }

      return countedAsBall;
    },
    [onUserStatsRefresh],
  );

  const handleServerMessage = useCallback(
    (msg: ServerToClientMessage) => {
      switch (msg.type) {
        case 'pong': {
          if (typeof msg.clientTs === 'number') {
            setLatencyMs(Math.max(1, Math.round(Date.now() - msg.clientTs)));
          }
          return;
        }

        case 'matches:summary': {
          if (Array.isArray(msg.summaries)) {
            setSummaries(msg.summaries);
            try {
              localStorage.setItem(CACHE_SUMMARIES_KEY, JSON.stringify(msg.summaries));
            } catch {
              // ignore storage errors
            }
          }
          return;
        }

        case 'snapshot': {
          if (msg.snapshot) {
            lastSeqMapRef.current[msg.snapshot.id] = msg.snapshot.seq;
            writeCachedSnapshot(msg.snapshot);
            if (msg.snapshot.id === activeMatchIdRef.current) {
              setSnapshot(msg.snapshot);
            }
          }
          return;
        }

        case 'catchup': {
          const targetId = msg.matchId ?? activeMatchIdRef.current;
          const prevSeq = lastSeqMapRef.current[targetId] ?? 0;

          if (msg.gapTooLarge && msg.snapshot) {
            lastSeqMapRef.current[targetId] = msg.snapshot.seq;
            if (targetId === activeMatchIdRef.current) {
              setSnapshot(msg.snapshot);
              setCaughtUpNotice({
                balls: 0,
                events: Math.max(1, msg.snapshot.seq - prevSeq),
                fromSeq: prevSeq,
                toSeq: msg.snapshot.seq,
              });
              setTimeout(() => setCaughtUpNotice(null), 5000);
            }
            return;
          }

          const events = msg.events ?? [];
          if (events.length > 0) {
            let ballsCaught = 0;
            const ordered = [...events].sort((a, b) => a.seq - b.seq);
            for (const ev of ordered) {
              if (applyEvent(ev, true)) ballsCaught += 1;
            }
            const newSeq = msg.latestSeq ?? ordered[ordered.length - 1].seq;
            lastSeqMapRef.current[targetId] = Math.max(prevSeq, newSeq);

            if (targetId === activeMatchIdRef.current) {
              setCaughtUpNotice({
                balls: ballsCaught,
                events: ordered.length,
                fromSeq: prevSeq,
                toSeq: newSeq,
              });
              setTimeout(() => setCaughtUpNotice(null), 5200);
            }
          } else if (typeof msg.latestSeq === 'number') {
            lastSeqMapRef.current[targetId] = Math.max(prevSeq, msg.latestSeq);
          }
          return;
        }

        case 'ball': {
          if (msg.event) {
            applyEvent(msg.event, false);
          } else if (typeof msg.seq === 'number') {
            const targetId = msg.matchId ?? activeMatchIdRef.current;
            const prevSeq = lastSeqMapRef.current[targetId] ?? 0;
            if (msg.seq > prevSeq) lastSeqMapRef.current[targetId] = msg.seq;
          }
          return;
        }

        case 'event': {
          if (msg.event) {
            applyEvent(msg.event, false);
          }
          return;
        }
      }
    },
    [applyEvent],
  );

  const sendMessage = useCallback((payload: ClientToServerMessage): boolean => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN || simulatedOfflineRef.current) {
      return false;
    }
    ws.send(JSON.stringify(payload));
    return true;
  }, []);

  const connectSocket = useCallback(() => {
    if (simulatedOfflineRef.current) {
      setStatus('offline');
      return;
    }
    if (
      wsRef.current &&
      (wsRef.current.readyState === WebSocket.OPEN ||
        wsRef.current.readyState === WebSocket.CONNECTING)
    ) {
      return;
    }

    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const matchId = activeMatchIdRef.current;
    const lastSeq = lastSeqMapRef.current[matchId] ?? 0;
    const wsUrl = `${protocol}//${window.location.host}/ws?matchId=${encodeURIComponent(matchId)}&clientId=${encodeURIComponent(clientIdRef.current)}&since=${lastSeq}`;

    setStatus(attemptsRef.current > 0 ? 'reconnecting' : 'connecting');

    const ws = new WebSocket(wsUrl);
    wsRef.current = ws;

    ws.onopen = () => {
      attemptsRef.current = 0;
      setStatus('live');
      ws.send(
        JSON.stringify({
          type: 'ping',
          matchId: activeMatchIdRef.current,
          clientTs: Date.now(),
        }),
      );
      if (pingIntervalRef.current) clearInterval(pingIntervalRef.current);
      pingIntervalRef.current = setInterval(() => {
        if (ws.readyState === WebSocket.OPEN && !simulatedOfflineRef.current) {
          ws.send(
            JSON.stringify({
              type: 'ping',
              matchId: activeMatchIdRef.current,
              clientTs: Date.now(),
            }),
          );
        }
      }, 4000);
    };

    ws.onmessage = (ev) => {
      if (simulatedOfflineRef.current) return;
      try {
        handleServerMessage(JSON.parse(ev.data) as ServerToClientMessage);
      } catch {
        // ignore malformed packets
      }
    };

    ws.onclose = () => {
      if (pingIntervalRef.current) {
        clearInterval(pingIntervalRef.current);
        pingIntervalRef.current = null;
      }
      wsRef.current = null;
      setLatencyMs(null);

      if (simulatedOfflineRef.current) {
        setStatus('offline');
        return;
      }
      setStatus('reconnecting');
      const delay = Math.min(8000, 600 * Math.pow(1.6, attemptsRef.current));
      attemptsRef.current += 1;
      if (reconnectTimerRef.current) clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = setTimeout(connectSocket, delay);
    };
  }, [handleServerMessage]);

  useEffect(() => {
    let cancelled = false;
    fetch('/api/matches')
      .then((r) => r.json())
      .then((data) => {
        if (!cancelled && Array.isArray(data.summaries)) {
          setSummaries(data.summaries);
        }
      })
      .catch(() => {});

    fetch(`/api/matches/${encodeURIComponent(activeMatchId)}`)
      .then((r) => r.json())
      .then((data) => {
        if (!cancelled && data.snapshot) {
          lastSeqMapRef.current[data.snapshot.id] = data.snapshot.seq;
          setSnapshot(data.snapshot);
        }
      })
      .catch(() => {});

    connectSocket();

    const handleOnline = () => {
      if (!simulatedOfflineRef.current) {
        attemptsRef.current = 0;
        connectSocket();
      }
    };
    const handleOffline = () => {
      setStatus('offline');
      setLatencyMs(null);
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      cancelled = true;
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      if (reconnectTimerRef.current) clearTimeout(reconnectTimerRef.current);
      if (pingIntervalRef.current) clearInterval(pingIntervalRef.current);
      if (wsRef.current) {
        wsRef.current.onclose = null;
        wsRef.current.close();
        wsRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN && !simulatedOfflineRef.current) {
      sendMessage({
        type: 'join',
        matchId: activeMatchId,
        clientId: effectiveClientId,
        token: authTokenRef.current ?? undefined,
      });
    } else if (!simulatedOfflineRef.current) {
      fetch(`/api/matches/${encodeURIComponent(activeMatchId)}`)
        .then((r) => r.json())
        .then((data) => {
          if (data.snapshot) {
            lastSeqMapRef.current[data.snapshot.id] = data.snapshot.seq;
            setSnapshot(data.snapshot);
          }
        })
        .catch(() => {});
    }
  }, [activeMatchId, effectiveClientId, sendMessage]);

  const toggleSimulatedOffline = useCallback(() => {
    if (!simulatedOfflineRef.current) {
      simulatedOfflineRef.current = true;
      setSimulatedOffline(true);
      setStatus('offline');
      setLatencyMs(null);
      if (reconnectTimerRef.current) clearTimeout(reconnectTimerRef.current);
      if (pingIntervalRef.current) clearInterval(pingIntervalRef.current);
      if (wsRef.current) {
        wsRef.current.onclose = null;
        wsRef.current.close();
        wsRef.current = null;
      }
    } else {
      simulatedOfflineRef.current = false;
      setSimulatedOffline(false);
      attemptsRef.current = 0;
      connectSocket();
    }
  }, [connectSocket]);

  // Moderated chat via REST API (persisted in MongoDB + fanned out via WS)
  const sendChat = useCallback(
    async (text: string): Promise<{ ok: boolean; error?: string; needsAuth?: boolean }> => {
      const clean = text.trim();
      if (!clean) return { ok: false, error: 'Enter a message first.' };
      if (!authTokenRef.current) {
        return { ok: false, needsAuth: true, error: 'Please sign in to post in live fan chat.' };
      }
      try {
        const res = await fetch(
          `/api/matches/${encodeURIComponent(activeMatchIdRef.current)}/chat`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${authTokenRef.current}`,
            },
            body: JSON.stringify({ text: clean }),
          },
        );
        const data = await res.json();
        if (!res.ok) {
          return {
            ok: false,
            needsAuth: res.status === 401,
            error: data.error || 'Could not post message.',
          };
        }
        return { ok: true };
      } catch {
        return { ok: false, error: 'Network error sending message.' };
      }
    },
    [],
  );

  // Authenticated next-ball prediction persisted in MongoDB
  const placePrediction = useCallback(
    async (
      pick: PredictionPickType,
    ): Promise<{ ok: boolean; error?: string; needsAuth?: boolean }> => {
      if (!authTokenRef.current) {
        return {
          ok: false,
          needsAuth: true,
          error: 'Sign in to place predictions and climb the leaderboard.',
        };
      }
      try {
        const res = await fetch(
          `/api/matches/${encodeURIComponent(activeMatchIdRef.current)}/predictions`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${authTokenRef.current}`,
            },
            body: JSON.stringify({ pick }),
          },
        );
        const data = await res.json();
        if (!res.ok) {
          return { ok: false, needsAuth: res.status === 401, error: data.error };
        }
        return { ok: true };
      } catch {
        return { ok: false, error: 'Network error placing prediction.' };
      }
    },
    [],
  );

  const placeOverPrediction = useCallback(
    async (
      innings: 1 | 2,
      over: number,
      bucket: '0-5' | '6-10' | '11+',
    ): Promise<{ ok: boolean; error?: string; needsAuth?: boolean }> => {
      if (!authTokenRef.current) {
        return {
          ok: false,
          needsAuth: true,
          error: 'Sign in to predict over run totals.',
        };
      }
      try {
        const res = await fetch(
          `/api/matches/${encodeURIComponent(activeMatchIdRef.current)}/predictions`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${authTokenRef.current}`,
            },
            body: JSON.stringify({ innings, over, bucket }),
          },
        );
        const data = await res.json();
        if (!res.ok) {
          return { ok: false, needsAuth: res.status === 401, error: data.error };
        }
        return { ok: true };
      } catch {
        return { ok: false, error: 'Network error placing over prediction.' };
      }
    },
    [],
  );

  const askMatch = useCallback(
    async (question: string): Promise<{ ok: boolean; data?: AskMessage; error?: string }> => {
      try {
        const res = await fetch(
          `/api/matches/${encodeURIComponent(activeMatchIdRef.current)}/ask`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ question }),
          },
        );
        const data = await res.json();
        if (!res.ok) {
          return { ok: false, error: data.error || 'Could not answer right now.' };
        }
        return { ok: true, data: data as AskMessage };
      } catch {
        return { ok: false, error: 'Network error reaching Ask the Match.' };
      }
    },
    [],
  );

  const enhanceBallCommentary = useCallback(
    async (ballId: string): Promise<{ ok: boolean; error?: string }> => {
      try {
        const res = await fetch(
          `/api/matches/${encodeURIComponent(activeMatchIdRef.current)}/balls/${encodeURIComponent(ballId)}/commentary`,
          { method: 'POST' },
        );
        const data = await res.json();
        if (!res.ok) return { ok: false, error: data.error };
        return { ok: true };
      } catch {
        return { ok: false, error: 'Could not refresh commentary.' };
      }
    },
    [],
  );

  const requestInningsSummary = useCallback(async (): Promise<{ ok: boolean; error?: string }> => {
    try {
      const res = await fetch(
        `/api/matches/${encodeURIComponent(activeMatchIdRef.current)}/innings-summary`,
        { method: 'POST' },
      );
      const data = await res.json();
      if (!res.ok) return { ok: false, error: data.error || 'Could not generate innings summary.' };
      if (data.inningsSummary) {
        setSnapshot((prev) =>
          prev && prev.id === activeMatchIdRef.current
            ? { ...prev, inningsSummary: data.inningsSummary as InningsSummary }
            : prev,
        );
      }
      return { ok: true };
    } catch {
      return { ok: false, error: 'Network error generating innings summary.' };
    }
  }, []);

  const votePoll = useCallback(
    (pollId: string, optionId: string) => {
      sendMessage({
        type: 'poll:vote',
        matchId: activeMatchIdRef.current,
        clientId: effectiveClientId,
        token: authTokenRef.current ?? undefined,
        pollId,
        optionId,
      });
    },
    [effectiveClientId, sendMessage],
  );

  const sendReaction = useCallback(
    (reaction: ReactionType) => {
      sendMessage({
        type: 'reaction:send',
        matchId: activeMatchIdRef.current,
        clientId: effectiveClientId,
        author: authUserRef.current?.username ?? 'Fan',
        reaction,
      });
    },
    [effectiveClientId, sendMessage],
  );

  const scoreBall = useCallback(
    (outcome: BallOutcomeType, wicketMethod?: WicketMethod, customCommentary?: string) => {
      const token = authTokenRef.current ?? undefined;
      if (
        !sendMessage({
          type: 'scorer:ball',
          matchId: activeMatchIdRef.current,
          token,
          outcome,
          wicketMethod,
          customCommentary,
        })
      ) {
        fetch(`/api/matches/${encodeURIComponent(activeMatchIdRef.current)}/ball`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body: JSON.stringify({ outcome, wicketMethod, customCommentary }),
        }).catch(() => {});
      }
    },
    [sendMessage],
  );

  const triggerNextBall = useCallback(() => {
    sendMessage({
      type: 'scorer:nextBall',
      matchId: activeMatchIdRef.current,
      token: authTokenRef.current ?? undefined,
    });
  }, [sendMessage]);

  const toggleAutoFeed = useCallback(
    (enabled: boolean) => {
      sendMessage({
        type: 'scorer:toggleFeed',
        matchId: activeMatchIdRef.current,
        token: authTokenRef.current ?? undefined,
        enabled,
      });
    },
    [sendMessage],
  );

  const setFeedPace = useCallback(
    (intervalMs: number) => {
      sendMessage({
        type: 'scorer:setPace',
        matchId: activeMatchIdRef.current,
        token: authTokenRef.current ?? undefined,
        intervalMs,
      });
    },
    [sendMessage],
  );

  const resetCurrentMatch = useCallback(() => {
    sendMessage({
      type: 'scorer:reset',
      matchId: activeMatchIdRef.current,
      token: authTokenRef.current ?? undefined,
    });
  }, [sendMessage]);

  const dismissCaughtUp = useCallback(() => setCaughtUpNotice(null), []);

  return {
    clientId: effectiveClientId,
    status,
    simulatedOffline,
    toggleSimulatedOffline,
    latencyMs,
    summaries,
    snapshot,
    caughtUpNotice,
    dismissCaughtUp,
    lastBallFlash,
    bursts,
    predictionToast,
    sendChat,
    placePrediction,
    placeOverPrediction,
    askMatch,
    enhanceBallCommentary,
    requestInningsSummary,
    votePoll,
    sendReaction,
    scoreBall,
    triggerNextBall,
    toggleAutoFeed,
    setFeedPace,
    resetCurrentMatch,
  };
}
