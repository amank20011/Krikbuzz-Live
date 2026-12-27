import { Wifi, WifiOff, RefreshCw, Users, CheckCircle2, X, Bell, BellOff } from 'lucide-react';
import type { ConnectionStatus } from '../hooks/useMatchSync.ts';
import type { BallOutcomeType, MatchSnapshot } from '../types/match.ts';
import { PWAInstallButton } from './PWAInstallButton.tsx';

interface HeroScoreboardProps {
  match: MatchSnapshot;
  status: ConnectionStatus;
  simulatedOffline: boolean;
  onToggleOffline: () => void;
  latencyMs: number | null;
  lastBallFlash: { id: string; outcome: BallOutcomeType } | null;
  caughtUpNotice: {
    balls: number;
    events: number;
    fromSeq: number;
    toSeq: number;
  } | null;
  onDismissCaughtUp: () => void;
  onOpenScorer: () => void;
  alertsEnabled?: boolean;
  onToggleAlerts?: () => void;
  alertNotice?: string | null;
  onDismissAlertNotice?: () => void;
}

function formatOvers(balls: number): string {
  return `${Math.floor(balls / 6)}.${balls % 6}`;
}

function formatWatchers(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 1_000) return `${Math.round(n / 1_000)}K`;
  return String(n);
}

function outcomeChipClasses(outcome: BallOutcomeType): string {
  if (outcome === 'W') {
    return 'bg-[#DC2626] text-white border-[#F87171]/60';
  }
  if (outcome === '6') {
    return 'bg-[#D97706] text-white border-[#FCD34D]/60';
  }
  if (outcome === '4') {
    return 'bg-[#2563EB] text-white border-[#93C5FD]/60';
  }
  if (outcome === 'Wd' || outcome === 'Nb') {
    return 'bg-white/15 text-amber-200 border-amber-300/40';
  }
  return 'bg-white/12 text-white/95 border-white/20';
}

function flashBannerMeta(outcome: BallOutcomeType): { label: string; tone: string } | null {
  if (outcome === 'W') return { label: 'Wicket!', tone: 'bg-[#DC2626] text-white' };
  if (outcome === '6') return { label: 'Six!', tone: 'bg-[#D97706] text-white' };
  if (outcome === '4') return { label: 'Four!', tone: 'bg-[#2563EB] text-white' };
  return null;
}

export function HeroScoreboard({
  match,
  status,
  simulatedOffline,
  onToggleOffline,
  latencyMs,
  lastBallFlash,
  caughtUpNotice,
  onDismissCaughtUp,
  onOpenScorer,
  alertsEnabled = false,
  onToggleAlerts,
  alertNotice,
  onDismissAlertNotice,
}: HeroScoreboardProps) {
  const inn = match.secondInnings;
  const first = match.firstInnings;
  const maxBalls = inn.maxOvers * 6;
  const ballsLeft = Math.max(0, maxBalls - inn.balls);
  const runsNeeded = Math.max(0, match.target - inn.runs);
  const crr = inn.balls > 0 ? ((inn.runs * 6) / inn.balls).toFixed(2) : '0.00';
  const rrr = ballsLeft > 0 ? ((runsNeeded * 6) / ballsLeft).toFixed(2) : '0.00';
  const winProbB = match.winProbTeamB;
  const winProbA = 100 - winProbB;
  const flashMeta = lastBallFlash ? flashBannerMeta(lastBallFlash.outcome) : null;

  return (
    <section className="mx-auto max-w-[1360px] px-4 pt-4 sm:px-6 sm:pt-5">
      {/* Caught-up confirmation banner after reconnect */}
      {caughtUpNotice && (
        <div
          role="status"
          className="animate-banner-in mb-3 flex items-center justify-between gap-3 rounded-xl border border-[#0B6E4F]/30 bg-[#0B6E4F]/[0.08] px-4 py-2.5 text-sm text-[#072B20]"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-[#0B6E4F]" />
            <span className="truncate font-medium">
              {caughtUpNotice.balls > 0
                ? `Caught up ${caughtUpNotice.balls} missed ball${caughtUpNotice.balls === 1 ? '' : 's'} without a gap.`
                : `Synced ${caughtUpNotice.events} missed update${caughtUpNotice.events === 1 ? '' : 's'} since you were away.`}
            </span>
          </div>
          <button
            type="button"
            onClick={onDismissCaughtUp}
            aria-label="Dismiss catch-up notice"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[#072B20]/70 hover:bg-[#0B6E4F]/10 hover:text-[#072B20]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {alertNotice && (
        <div
          role="alert"
          className="mb-3 flex items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2 text-xs font-medium text-amber-900"
        >
          <span>{alertNotice}</span>
          {onDismissAlertNotice && (
            <button
              type="button"
              onClick={onDismissAlertNotice}
              aria-label="Dismiss notification notice"
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg hover:bg-amber-200/50"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      )}

      {/* Primary Hero Scoreboard */}
      <div className="relative overflow-hidden rounded-2xl bg-[#072B20] text-white shadow-sm">
        {/* Background Stadium Photograph with measured scrim */}
        <img
          src="/src/assets/images/stadium_hero_night_1798365182833.jpg"
          alt={`${match.venue} floodlit stadium`}
          referrerPolicy="no-referrer"
          className="pointer-events-none absolute inset-0 h-full w-full object-cover object-center opacity-40"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#051F17]/95 via-[#072B20]/85 to-[#0B3D2E]/78"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#051F17]/92 via-transparent to-[#051F17]/55"
        />

        <div className="relative z-10 p-4 sm:p-6">
          {/* Top Metadata Line & Real-Time Connection Controls */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/12 pb-3.5">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs font-medium text-emerald-100/85">
              <span className="text-white font-semibold">{match.series}</span>
              <span aria-hidden="true">·</span>
              <span>
                {match.venue}, {match.city}
              </span>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1 tabular-nums">
                <Users className="h-3.5 w-3.5 text-emerald-200/80" />
                {formatWatchers(match.watchers)} watching
              </span>
            </div>

            {/* Real WebSocket connection & catch-up test control */}
            <div className="flex items-center gap-2">
              <div className="flex items-center gap-1.5 text-xs font-medium text-white/90">
                {status === 'live' && (
                  <>
                    <span className="inline-block h-2 w-2 rounded-full bg-emerald-400" aria-hidden="true" />
                    <Wifi className="h-3.5 w-3.5 text-emerald-300" />
                    <span className="whitespace-nowrap">Live</span>
                    {latencyMs !== null && (
                      <span className="hidden sm:inline font-mono text-[11px] tabular-nums text-emerald-100/75">
                        · {latencyMs} ms
                      </span>
                    )}
                  </>
                )}
                {status === 'reconnecting' && (
                  <>
                    <RefreshCw className="h-3.5 w-3.5 animate-spin text-amber-300" />
                    <span className="whitespace-nowrap text-amber-200">Reconnecting</span>
                  </>
                )}
                {status === 'connecting' && (
                  <>
                    <RefreshCw className="h-3.5 w-3.5 animate-spin text-emerald-200" />
                    <span className="whitespace-nowrap">Connecting</span>
                  </>
                )}
                {status === 'offline' && (
                  <>
                    <WifiOff className="h-3.5 w-3.5 text-rose-300" />
                    <span className="whitespace-nowrap text-rose-200">Offline</span>
                  </>
                )}
              </div>

              <span aria-hidden="true" className="text-white/25">|</span>

              <PWAInstallButton />

              {onToggleAlerts && (
                <button
                  type="button"
                  onClick={onToggleAlerts}
                  aria-pressed={alertsEnabled}
                  aria-label={alertsEnabled ? 'Disable wicket alerts' : 'Enable wicket push alerts'}
                  title={alertsEnabled ? 'Wicket alerts on' : 'Get push alerts on wickets'}
                  className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300 ${
                    alertsEnabled
                      ? 'border-emerald-300/60 bg-emerald-500/25 text-white hover:bg-emerald-500/35'
                      : 'border-white/20 bg-white/10 text-emerald-50 hover:bg-white/20'
                  }`}
                >
                  {alertsEnabled ? (
                    <Bell className="h-3.5 w-3.5 text-emerald-200" />
                  ) : (
                    <BellOff className="h-3.5 w-3.5" />
                  )}
                  <span className="hidden sm:inline">{alertsEnabled ? 'Alerts on' : 'Alerts'}</span>
                </button>
              )}

              <button
                type="button"
                onClick={onOpenScorer}
                className="min-h-[34px] rounded-lg border border-white/20 bg-white/10 px-2.5 py-1 text-xs font-medium text-emerald-50 transition-colors hover:bg-white/20 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300"
              >
                Scorer Desk
              </button>

              <button
                type="button"
                onClick={onToggleOffline}
                className={`min-h-[34px] rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300 ${
                  simulatedOffline
                    ? 'border-emerald-300/60 bg-emerald-500/25 text-white hover:bg-emerald-500/35'
                    : 'border-white/20 bg-white/10 text-emerald-50 hover:bg-white/20'
                }`}
              >
                {simulatedOffline ? 'Reconnect & Catch Up' : 'Test Offline'}
              </button>
            </div>
          </div>

          {/* Main Score Row */}
          <div className="mt-4 grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-end">
            {/* Left: Primary Chasing Score */}
            <div className="lg:col-span-7">
              <div className="flex flex-wrap items-center gap-3">
                <span className="font-display text-2xl font-bold tracking-wide text-emerald-200 sm:text-3xl">
                  {inn.teamName}
                </span>
                {flashMeta && (
                  <span
                    key={lastBallFlash?.id}
                    className={`animate-score-pop rounded-md px-2 py-0.5 font-display text-base font-bold tracking-wide ${flashMeta.tone}`}
                  >
                    {flashMeta.label}
                  </span>
                )}
              </div>

              <div className="mt-1 flex flex-wrap items-baseline gap-x-4 gap-y-1">
                <span
                  key={`${inn.runs}-${inn.wickets}`}
                  className="animate-score-pop font-display text-6xl font-bold leading-none tracking-tight text-white tabular-nums sm:text-7xl"
                >
                  {inn.runs}/{inn.wickets}
                </span>
                <span className="font-mono text-xl font-semibold text-emerald-100/90 tabular-nums sm:text-2xl">
                  ({formatOvers(inn.balls)} / {inn.maxOvers})
                </span>
                <span className="text-sm font-medium text-emerald-100/80 tabular-nums">
                  {first.teamCode} {first.runs}/{first.wickets} ({formatOvers(first.balls)})
                </span>
              </div>

              <p className="mt-2.5 text-sm font-medium text-amber-200 sm:text-[15px]">
                {match.status === 'completed'
                  ? match.resultText
                  : `${inn.teamCode} need ${runsNeeded} run${runsNeeded === 1 ? '' : 's'} in ${ballsLeft} ball${ballsLeft === 1 ? '' : 's'} · Target ${match.target}`}
              </p>
            </div>

            {/* Right: Rate Metrics + This Over Strip */}
            <div className="flex flex-col gap-4 lg:col-span-5 lg:items-end">
              <div className="flex flex-wrap items-center gap-x-6 gap-y-2 border-t border-white/10 pt-3 lg:border-t-0 lg:pt-0">
                <div>
                  <div className="text-[11px] font-medium text-emerald-100/70">CRR</div>
                  <div className="font-mono text-lg font-bold text-white tabular-nums">{crr}</div>
                </div>
                <div>
                  <div className="text-[11px] font-medium text-emerald-100/70">RRR</div>
                  <div className="font-mono text-lg font-bold text-amber-200 tabular-nums">
                    {match.status === 'completed' ? '—' : rrr}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] font-medium text-emerald-100/70">Partnership</div>
                  <div className="font-mono text-lg font-bold text-white tabular-nums">
                    {inn.partnershipRuns} ({inn.partnershipBalls})
                  </div>
                </div>
                <div className="hidden sm:block">
                  <div className="text-[11px] font-medium text-emerald-100/70">Feed</div>
                  <button
                    type="button"
                    onClick={onOpenScorer}
                    className="font-mono text-sm font-semibold text-emerald-200 underline decoration-emerald-300/50 underline-offset-4 hover:text-white"
                  >
                    {match.autoFeedEnabled ? 'Auto live' : 'Manual'}
                  </button>
                </div>
              </div>

              {/* This Over Ball Tokens */}
              <div className="flex flex-wrap items-center gap-2 lg:justify-end">
                <span className="mr-1 text-xs font-medium text-emerald-100/75">This over</span>
                {inn.currentOverBalls.length === 0 ? (
                  <span className="text-xs text-emerald-100/60">New over starting</span>
                ) : (
                  inn.currentOverBalls.map((ball, idx) => (
                    <span
                      key={`${inn.balls}-${idx}-${ball.label}`}
                      title={`${ball.outcome} (${ball.runs} run${ball.runs === 1 ? '' : 's'})`}
                      className={`inline-flex h-8 min-w-[32px] items-center justify-center rounded-lg border px-1.5 font-mono text-xs font-bold tabular-nums ${outcomeChipClasses(
                        ball.outcome,
                      )}`}
                    >
                      {ball.label}
                    </span>
                  ))
                )}
              </div>
            </div>
          </div>

          {/* Win Probability Bar */}
          <div className="mt-5 pt-3.5 border-t border-white/12">
            <div className="flex items-center justify-between text-xs font-medium">
              <span className="text-emerald-100">
                {match.teamB.name}{' '}
                <strong className="ml-1 font-mono font-bold text-white tabular-nums">
                  {winProbB}%
                </strong>
              </span>
              <span className="text-[11px] text-emerald-100/65">Live win probability</span>
              <span className="text-emerald-100">
                <strong className="mr-1 font-mono font-bold text-white tabular-nums">
                  {winProbA}%
                </strong>{' '}
                {match.teamA.name}
              </span>
            </div>
            <div
              className="mt-1.5 flex h-2 w-full overflow-hidden rounded-full bg-white/15"
              role="img"
              aria-label={`Win probability: ${match.teamB.name} ${winProbB}%, ${match.teamA.name} ${winProbA}%`}
            >
              <div
                className="h-full bg-emerald-400 transition-transform duration-300 ease-out origin-left"
                style={{ width: `${winProbB}%` }}
              />
              <div
                className="h-full bg-amber-400/90 transition-transform duration-300 ease-out origin-right"
                style={{ width: `${winProbA}%` }}
              />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
