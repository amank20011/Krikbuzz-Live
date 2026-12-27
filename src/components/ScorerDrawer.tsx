import { useEffect, useState } from 'react';
import { X, Play, Pause, SkipForward, RotateCcw, Lock } from 'lucide-react';
import type { BallOutcomeType, MatchSnapshot, WicketMethod } from '../types/match.ts';

interface ScorerDrawerProps {
  open: boolean;
  onClose: () => void;
  match: MatchSnapshot;
  isAdmin?: boolean;
  onOpenAuth?: () => void;
  onScoreBall: (
    outcome: BallOutcomeType,
    wicketMethod?: WicketMethod,
    customCommentary?: string,
  ) => void;
  onTriggerNextBall: () => void;
  onToggleAutoFeed: (enabled: boolean) => void;
  onSetPace: (intervalMs: number) => void;
  onResetMatch: () => void;
}

const BALL_BUTTONS: { outcome: BallOutcomeType; label: string; style: string }[] = [
  { outcome: '0', label: '0', style: 'bg-slate-100 text-slate-900 hover:bg-slate-200 border-slate-200' },
  { outcome: '1', label: '1', style: 'bg-white text-slate-900 hover:bg-slate-50 border-slate-300' },
  { outcome: '2', label: '2', style: 'bg-white text-slate-900 hover:bg-slate-50 border-slate-300' },
  { outcome: '3', label: '3', style: 'bg-white text-slate-900 hover:bg-slate-50 border-slate-300' },
  { outcome: '4', label: '4', style: 'bg-[#1D4ED8] text-white hover:bg-[#1E40AF] border-[#1D4ED8]' },
  { outcome: '6', label: '6', style: 'bg-[#D97706] text-white hover:bg-[#B45309] border-[#D97706]' },
  { outcome: 'W', label: 'W', style: 'bg-[#DC2626] text-white hover:bg-[#B91C1C] border-[#DC2626]' },
  { outcome: 'Wd', label: 'Wd', style: 'bg-amber-50 text-amber-900 hover:bg-amber-100 border-amber-300' },
  { outcome: 'Nb', label: 'Nb', style: 'bg-amber-50 text-amber-900 hover:bg-amber-100 border-amber-300' },
];

export function ScorerDrawer({
  open,
  onClose,
  match,
  isAdmin = false,
  onOpenAuth,
  onScoreBall,
  onTriggerNextBall,
  onToggleAutoFeed,
  onSetPace,
  onResetMatch,
}: ScorerDrawerProps) {
  const [wicketMethod, setWicketMethod] = useState<WicketMethod>('caught');
  const [note, setNote] = useState('');

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const handleScore = (outcome: BallOutcomeType) => {
    if (!isAdmin) return;
    onScoreBall(outcome, outcome === 'W' ? wicketMethod : undefined, note.trim() || undefined);
    setNote('');
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label="Scorer Desk">
      {/* Backdrop */}
      <button
        type="button"
        aria-label="Close scorer desk"
        onClick={onClose}
        className="absolute inset-0 bg-slate-950/45 backdrop-blur-[2px]"
      />

      {/* Drawer Panel */}
      <aside className="relative z-10 flex h-full w-full max-w-md flex-col bg-white shadow-2xl">
        {/* Photographic editorial header */}
        <div className="relative overflow-hidden bg-[#072B20] px-5 py-5 text-white">
          <img
            src="/src/assets/images/cricket_ball_pitch_1798365183031.jpg"
            alt="Cricket ball on pitch turf"
            referrerPolicy="no-referrer"
            className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-35"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#051F17]/95 via-[#072B20]/85 to-[#072B20]/70"
          />
          <div className="relative z-10 flex items-start justify-between gap-3">
            <div>
              <h2 className="font-display text-2xl font-bold tracking-tight text-white">
                Scorer desk
              </h2>
              <p className="mt-0.5 text-xs text-emerald-100/85">
                Broadcast balls live to every connected fan tab in under a second
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="flex h-9 w-9 items-center justify-center rounded-lg bg-white/10 text-white hover:bg-white/20"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="feed-scroll flex-1 space-y-6 overflow-y-auto p-5">
          {/* Admin Role Notice */}
          {!isAdmin && (
            <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-3 text-xs text-amber-900">
              <Lock className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
              <div className="space-y-1.5">
                <p className="font-semibold">Admin access required</p>
                <p className="text-amber-800/90">
                  Scoring controls, simulation, and resets are enforced on the server for admin accounts only.
                </p>
                {onOpenAuth && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenAuth();
                    }}
                    className="font-semibold text-[#0B6E4F] underline underline-offset-2"
                  >
                    Sign in with an admin account
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Live Score Recap */}
          <div className="flex items-baseline justify-between border-b border-slate-200 pb-4">
            <div>
              <div className="text-xs font-medium text-slate-500">{match.series}</div>
              <div className="font-display text-3xl font-bold text-slate-900 tabular-nums">
                {match.secondInnings.teamCode} {match.secondInnings.runs}/{match.secondInnings.wickets}
              </div>
            </div>
            <div className="text-right font-mono text-xs tabular-nums text-slate-600">
              <div>Target {match.target}</div>
              <div>Event seq #{match.seq}</div>
            </div>
          </div>

          {/* Server Auto-Feed Controller */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  Live broadcast feed
                </h3>
                <p className="text-xs text-slate-500">
                  {match.autoFeedEnabled
                    ? `Delivering balls every ${(match.feedIntervalMs / 1000).toFixed(1)}s`
                    : 'Paused — use the pad below to score manually'}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={!isAdmin}
                  onClick={() => onToggleAutoFeed(!match.autoFeedEnabled)}
                  className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors disabled:opacity-40 ${
                    match.autoFeedEnabled
                      ? 'bg-slate-900 text-white hover:bg-slate-800'
                      : 'bg-[#0B6E4F] text-white hover:bg-[#095940]'
                  }`}
                >
                  {match.autoFeedEnabled ? (
                    <>
                      <Pause className="h-3.5 w-3.5" />
                      Pause
                    </>
                  ) : (
                    <>
                      <Play className="h-3.5 w-3.5" />
                      Start
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={onTriggerNextBall}
                  disabled={!isAdmin || match.status === 'completed'}
                  title="Send one random ball now"
                  aria-label="Send one random ball now"
                  className="flex h-[38px] w-[38px] items-center justify-center rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 disabled:opacity-40"
                >
                  <SkipForward className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="flex items-center gap-1.5 rounded-lg bg-slate-100 p-1">
              {(match.id === 'demo'
                ? [
                    { label: 'Turbo (1.8s)', ms: 1800 },
                    { label: 'Brisk (2.4s)', ms: 2400 },
                    { label: 'Live (2.8s)', ms: 2800 },
                  ]
                : [
                    { label: 'Fast (2.5s)', ms: 2500 },
                    { label: 'Normal (5s)', ms: 5000 },
                    { label: 'Slow (8s)', ms: 8000 },
                  ]
              ).map((opt) => (
                <button
                  key={opt.ms}
                  type="button"
                  disabled={!isAdmin}
                  onClick={() => onSetPace(opt.ms)}
                  className={`min-h-[32px] flex-1 rounded-md text-xs font-medium transition-colors disabled:opacity-50 ${
                    match.feedIntervalMs === opt.ms
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Manual Ball Pad */}
          <div className="space-y-3 border-t border-slate-200 pt-5">
            <h3 className="text-sm font-semibold text-slate-900">Record a delivery</h3>
            <div className="grid grid-cols-3 gap-2.5">
              {BALL_BUTTONS.map((btn) => (
                <button
                  key={btn.outcome}
                  type="button"
                  disabled={!isAdmin || match.status === 'completed'}
                  onClick={() => handleScore(btn.outcome)}
                  className={`flex h-12 items-center justify-center rounded-xl border font-mono text-base font-bold transition-transform active:scale-[0.97] disabled:opacity-40 ${btn.style}`}
                >
                  {btn.label}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-3 pt-1">
              <div>
                <label className="mb-1 block text-[11px] font-medium text-slate-500">
                  Wicket dismissal type
                </label>
                <select
                  value={wicketMethod}
                  onChange={(e) => setWicketMethod(e.target.value as WicketMethod)}
                  className="min-h-[38px] w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-800 focus:border-[#0B6E4F] focus:outline-none"
                >
                  <option value="caught">Caught</option>
                  <option value="bowled">Bowled</option>
                  <option value="lbw">LBW</option>
                  <option value="run out">Run out</option>
                  <option value="stumped">Stumped</option>
                </select>
              </div>
              <div className="flex items-end">
                <button
                  type="button"
                  disabled={!isAdmin}
                  onClick={onResetMatch}
                  className="inline-flex min-h-[38px] w-full items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Reset Chase
                </button>
              </div>
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-medium text-slate-500">
                Optional commentary note
              </label>
              <textarea
                value={note}
                onChange={(e) => setNote(e.target.value)}
                rows={2}
                maxLength={240}
                placeholder="e.g. Carved over backward point off a slow bouncer!"
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-[#0B6E4F] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0B6E4F]/20"
              />
            </div>
          </div>
        </div>
      </aside>
    </div>
  );
}
