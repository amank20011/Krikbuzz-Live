import { useState } from 'react';
import { Trophy, CheckCircle2, XCircle, AlertCircle } from 'lucide-react';
import type { ConnectionStatus, PredictionToast } from '../hooks/useMatchSync.ts';
import type { AuthUser, MatchSnapshot, PredictionPickType } from '../types/match.ts';

interface PredictionsPanelProps {
  match: MatchSnapshot;
  clientId: string;
  user: AuthUser | null;
  onOpenAuth: () => void;
  status: ConnectionStatus;
  predictionToast: PredictionToast | null;
  onPlacePrediction: (
    pick: PredictionPickType,
  ) => Promise<{ ok: boolean; error?: string; needsAuth?: boolean }>;
  onPlaceOverPrediction?: (
    innings: 1 | 2,
    over: number,
    bucket: '0-5' | '6-10' | '11+',
  ) => Promise<{ ok: boolean; error?: string; needsAuth?: boolean }>;
  onVotePoll: (pollId: string, optionId: string) => void;
}

const PICK_OPTIONS: {
  key: PredictionPickType;
  label: string;
  pts: string;
  activeClass: string;
}[] = [
  { key: 'dot', label: 'Dot ball', pts: '+10', activeClass: 'border-slate-700 bg-slate-800 text-white' },
  { key: 'runs', label: '1–3 runs', pts: '+10', activeClass: 'border-[#0B6E4F] bg-[#0B6E4F] text-white' },
  { key: 'boundary', label: 'Boundary (4/6)', pts: '+15', activeClass: 'border-[#1D4ED8] bg-[#1D4ED8] text-white' },
  { key: 'wicket', label: 'Wicket', pts: '+25', activeClass: 'border-[#DC2626] bg-[#DC2626] text-white' },
];

export function PredictionsPanel({
  match,
  clientId,
  user,
  onOpenAuth,
  status,
  predictionToast,
  onPlacePrediction,
  onPlaceOverPrediction,
  onVotePoll,
}: PredictionsPanelProps) {
  const [predError, setPredError] = useState<string | null>(null);
  const [savingPick, setSavingPick] = useState(false);
  const [lockedOverBucket, setLockedOverBucket] = useState<{ over: number; bucket: '0-5' | '6-10' | '11+' } | null>(null);
  const [overStatusMsg, setOverStatusMsg] = useState<string | null>(null);

  const isOffline = status !== 'live';
  const myPick = match.activePredictions.find(
    (p) => p.clientId === clientId && p.targetBallKey === match.nextBallKey,
  );
  const nextBallNumber = match.secondInnings.balls + 1;
  const nextOverLabel = `${Math.floor((nextBallNumber - 1) / 6)}.${((nextBallNumber - 1) % 6) + 1}`;
  const currentOverStarted = match.secondInnings.balls % 6 > 0;
  const nextOpenOver =
    match.status === 'completed'
      ? null
      : currentOverStarted
        ? Math.floor(match.secondInnings.balls / 6) + 2
        : Math.floor(match.secondInnings.balls / 6) + 1;
  const upcomingOverNum =
    nextOpenOver !== null && nextOpenOver <= match.secondInnings.maxOvers
      ? nextOpenOver
      : null;

  const alreadyLockedUpcoming =
    upcomingOverNum !== null && lockedOverBucket?.over === upcomingOverNum;

  const handleOverBucket = async (bucket: '0-5' | '6-10' | '11+') => {
    if (!onPlaceOverPrediction || upcomingOverNum === null) return;
    setOverStatusMsg(null);
    setPredError(null);
    if (!user) {
      onOpenAuth();
      return;
    }
    const res = await onPlaceOverPrediction(2, upcomingOverNum, bucket);
    if (!res.ok) {
      setPredError(res.error || 'Could not save over prediction.');
      if (res.needsAuth) onOpenAuth();
      return;
    }
    setLockedOverBucket({ over: upcomingOverNum, bucket });
    setOverStatusMsg(`Locked ${bucket} runs for Over ${upcomingOverNum} (10 exact · 3 adjacent)`);
  };

  const handlePick = async (pick: PredictionPickType) => {
    setPredError(null);
    if (!user) {
      onOpenAuth();
      return;
    }
    setSavingPick(true);
    const res = await onPlacePrediction(pick);
    setSavingPick(false);
    if (!res.ok) {
      setPredError(res.error || 'Could not save prediction.');
      if (res.needsAuth) onOpenAuth();
    }
  };

  return (
    <div className="space-y-4">
      {predictionToast && (
        <div
          role="status"
          aria-live="polite"
          className={`animate-banner-in flex items-center gap-2.5 rounded-xl border px-3.5 py-2.5 text-xs font-medium ${
            predictionToast.hit
              ? 'border-[#0B6E4F]/30 bg-[#0B6E4F]/[0.08] text-[#072B20]'
              : 'border-slate-200 bg-slate-50 text-slate-700'
          }`}
        >
          {predictionToast.hit ? (
            <CheckCircle2 className="h-4 w-4 shrink-0 text-[#0B6E4F]" />
          ) : (
            <XCircle className="h-4 w-4 shrink-0 text-slate-400" />
          )}
          <span>
            {predictionToast.hit
              ? `Called it! +${predictionToast.pointsDelta} pts (${predictionToast.actual})`
              : `Missed — ball was ${predictionToast.actual}. Lock your next pick!`}
          </span>
        </div>
      )}

      {/* Next-Ball Micro-Prediction Card */}
      <section
        aria-label="Predictions"
        className="rounded-2xl border border-slate-200/80 bg-white p-4"
      >
        <div className="flex items-start justify-between gap-2">
          <div>
            <h3 className="font-display text-lg font-bold text-slate-900">
              Call ball {nextOverLabel}
            </h3>
            <p className="text-xs text-slate-500">
              {match.status === 'completed'
                ? 'Innings completed — next demo cycle starts shortly'
                : 'Auto-graded & saved to your account'}
            </p>
          </div>
          {user && (
            <div className="text-right font-mono text-xs tabular-nums">
              <div className="font-bold text-[#0B6E4F]">{user.points} pts</div>
              <div className="text-[11px] text-slate-500">Streak {user.streak}</div>
            </div>
          )}
        </div>

        <div className="mt-3.5 grid grid-cols-2 gap-2">
          {PICK_OPTIONS.map((opt) => {
            const selected = myPick?.pick === opt.key;
            return (
              <button
                key={opt.key}
                type="button"
                aria-pressed={selected}
                disabled={isOffline || savingPick || match.status === 'completed'}
                onClick={() => void handlePick(opt.key)}
                className={`flex min-h-[44px] items-center justify-between rounded-xl border px-3 py-2 text-left text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0B6E4F] disabled:opacity-50 ${
                  selected
                    ? opt.activeClass
                    : 'border-slate-200 bg-slate-50/70 text-slate-800 hover:border-slate-300 hover:bg-slate-100/80'
                }`}
              >
                <span className="truncate">{opt.label}</span>
                <span
                  className={`ml-1.5 font-mono text-[11px] tabular-nums ${
                    selected ? 'text-white/90' : 'text-slate-400'
                  }`}
                >
                  {opt.pts}
                </span>
              </button>
            );
          })}
        </div>

        {predError && (
          <div
            role="alert"
            className="mt-2.5 flex items-center gap-1.5 rounded-lg bg-rose-50 px-2.5 py-2 text-xs text-rose-800"
          >
            <AlertCircle className="h-3.5 w-3.5 shrink-0" />
            <span>{predError}</span>
          </div>
        )}

        <p className="mt-2.5 text-[11px] text-slate-500">
          {!user
            ? 'Tap any outcome to sign in and compete on the live leaderboard.'
            : myPick
              ? `Locked: ${PICK_OPTIONS.find((o) => o.key === myPick.pick)?.label} · Waiting for delivery`
              : `${match.activePredictions.length} live pick${match.activePredictions.length === 1 ? '' : 's'} queued for this ball`}
        </p>

        {/* Over-Runs Bucket Prediction (0-5, 6-10, 11+) */}
        {onPlaceOverPrediction && match.status === 'live' && (
          <div className="mt-4 border-t border-slate-100 pt-3.5">
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-xs font-semibold text-slate-900">
                {upcomingOverNum !== null
                  ? `Over ${upcomingOverNum} runs (next over)`
                  : 'All overs started — predictions locked'}
              </span>
              <span className="shrink-0 font-mono text-[11px] text-slate-500">
                10 exact · 3 next
              </span>
            </div>
            {upcomingOverNum !== null && (
              <>
                <div className="mt-2 grid grid-cols-3 gap-2">
                  {(['0-5', '6-10', '11+'] as const).map((bucket) => {
                    const isLocked =
                      lockedOverBucket?.over === upcomingOverNum &&
                      lockedOverBucket?.bucket === bucket;
                    return (
                      <button
                        key={bucket}
                        type="button"
                        aria-pressed={isLocked}
                        disabled={isOffline || (alreadyLockedUpcoming && !isLocked)}
                        onClick={() => void handleOverBucket(bucket)}
                        className={`min-h-[38px] rounded-xl border font-mono text-xs font-bold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0B6E4F] disabled:opacity-50 ${
                          isLocked
                            ? 'border-[#0B6E4F] bg-[#0B6E4F] text-white'
                            : 'border-slate-200 bg-slate-50/70 text-slate-800 hover:border-slate-300 hover:bg-slate-100'
                        }`}
                      >
                        {bucket}
                      </button>
                    );
                  })}
                </div>
                <p className="mt-1.5 text-[11px] text-slate-500">
                  {overStatusMsg && lockedOverBucket?.over === upcomingOverNum
                    ? overStatusMsg
                    : 'One pick per over · Locks as soon as the first ball is bowled.'}
                </p>
              </>
            )}
          </div>
        )}
      </section>

      {/* Persistent Global Leaderboard */}
      <div className="rounded-2xl border border-slate-200/80 bg-white p-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5">
            <Trophy className="h-4 w-4 text-[#B45309]" />
            <h3 className="font-display text-lg font-bold text-slate-900">
              Leaderboard
            </h3>
          </div>
          <span className="text-[11px] text-slate-500">All-time saved</span>
        </div>

        {match.leaderboard.length === 0 ? (
          <p className="mt-3 text-xs text-slate-500">
            No ranked fans yet. Create an account and call the next ball to claim #1.
          </p>
        ) : (
          <div className="mt-3 divide-y divide-slate-100">
            {match.leaderboard.slice(0, 8).map((entry, idx) => (
              <div
                key={entry.clientId}
                className={`flex items-center justify-between py-2 text-xs ${
                  entry.userId === user?.id
                    ? 'font-semibold text-[#0B6E4F]'
                    : 'text-slate-800'
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span className="w-5 font-mono text-slate-400 tabular-nums">
                    {idx + 1}.
                  </span>
                  <span className="truncate">{entry.author}</span>
                  {entry.teamCode && (
                    <span className="text-[11px] text-slate-400">{entry.teamCode}</span>
                  )}
                </div>
                <span className="shrink-0 font-mono tabular-nums text-slate-700">
                  <strong>{entry.points}</strong> pts · {entry.correct}/{entry.total}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Live Fan Polls */}
      {match.polls.map((poll) => {
        const totalVotes = poll.options.reduce((sum, o) => sum + o.votes, 0);
        const myVote = poll.voters[clientId];

        return (
          <div
            key={poll.id}
            className="rounded-2xl border border-slate-200/80 bg-white p-4"
          >
            <h3 className="font-display text-lg font-bold leading-tight text-slate-900">
              {poll.question}
            </h3>
            <p className="mt-0.5 text-xs text-slate-500">
              {poll.subtitle} ·{' '}
              <span className="font-mono tabular-nums">
                {totalVotes.toLocaleString()} votes
              </span>
            </p>

            <div className="mt-3.5 space-y-2">
              {poll.options.map((opt) => {
                const pct = totalVotes > 0 ? Math.round((opt.votes / totalVotes) * 100) : 0;
                const isSelected = myVote === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={isOffline || poll.status !== 'open'}
                    onClick={() => onVotePoll(poll.id, opt.id)}
                    className={`relative w-full overflow-hidden rounded-xl border px-3 py-2.5 text-left transition-colors disabled:opacity-60 ${
                      isSelected
                        ? 'border-[#0B6E4F]/50 bg-[#0B6E4F]/[0.04]'
                        : 'border-slate-200 bg-white hover:border-slate-300'
                    }`}
                  >
                    <div
                      aria-hidden="true"
                      className={`absolute inset-y-0 left-0 transition-all duration-300 ${
                        isSelected ? 'bg-[#0B6E4F]/15' : 'bg-slate-100'
                      }`}
                      style={{ width: `${pct}%` }}
                    />
                    <div className="relative z-10 flex items-center justify-between gap-2 text-xs font-medium text-slate-900">
                      <span className="truncate">
                        {opt.label}
                        {isSelected && (
                          <span className="ml-1.5 font-semibold text-[#0B6E4F]">(Voted)</span>
                        )}
                      </span>
                      <span className="shrink-0 font-mono font-bold tabular-nums text-slate-700">
                        {pct}%
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}
