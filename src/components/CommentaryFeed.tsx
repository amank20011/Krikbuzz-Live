import { useState } from 'react';
import type { CommentaryEntry, MatchSnapshot } from '../types/match.ts';

interface CommentaryFeedProps {
  match: MatchSnapshot;
  onEnhanceCommentary?: (ballId: string) => Promise<{ ok: boolean; error?: string }>;
  onRequestInningsSummary?: () => Promise<{ ok: boolean; error?: string }>;
}

type CommentaryFilter = 'all' | 'boundaries' | 'wickets' | 'overs';

function formatOvers(balls: number): string {
  return `${Math.floor(balls / 6)}.${balls % 6}`;
}

function calcSR(runs: number, balls: number): string {
  if (balls <= 0) return '0.0';
  return ((runs * 100) / balls).toFixed(1);
}

function calcEcon(runs: number, balls: number): string {
  if (balls <= 0) return '0.00';
  return ((runs * 6) / balls).toFixed(2);
}

function markerStyle(entry: CommentaryEntry): string {
  if (entry.isWicket) return 'bg-[#DC2626] text-white';
  if (entry.outcome === '6') return 'bg-[#D97706] text-white';
  if (entry.outcome === '4') return 'bg-[#2563EB] text-white';
  if (entry.isExtra) return 'bg-amber-100 text-amber-900 border border-amber-300';
  if (entry.outcome === '0') return 'bg-slate-100 text-slate-500';
  return 'bg-[#0B6E4F]/12 text-[#072B20]';
}

export function CommentaryFeed({
  match,
  onEnhanceCommentary,
  onRequestInningsSummary,
}: CommentaryFeedProps) {
  const [filter, setFilter] = useState<CommentaryFilter>('all');
  const [enhancingId, setEnhancingId] = useState<string | null>(null);
  const [enhanceError, setEnhanceError] = useState<string | null>(null);
  const [loadingSummary, setLoadingSummary] = useState(false);
  const [summaryError, setSummaryError] = useState<string | null>(null);

  const handleRequestSummary = async () => {
    if (!onRequestInningsSummary || loadingSummary) return;
    setLoadingSummary(true);
    setSummaryError(null);
    const res = await onRequestInningsSummary();
    setLoadingSummary(false);
    if (!res.ok) setSummaryError(res.error || 'Could not generate innings summary.');
  };

  const handleEnhance = async (ballId: string) => {
    if (!onEnhanceCommentary || enhancingId) return;
    setEnhancingId(ballId);
    setEnhanceError(null);
    const res = await onEnhanceCommentary(ballId);
    setEnhancingId(null);
    if (!res.ok) setEnhanceError(res.error || 'Could not refresh commentary.');
  };

  const inn = match.secondInnings;
  const activeBatters = inn.batters.filter((b) => b.status === 'not out');
  const activeBowler = inn.bowlers.find((b) => b.active) ?? inn.bowlers[0];

  const filtered = match.commentary.filter((entry) => {
    if (filter === 'all') return true;
    if (filter === 'boundaries') return !entry.isOverSummary && entry.isBoundary;
    if (filter === 'wickets') return !entry.isOverSummary && entry.isWicket;
    if (filter === 'overs') return Boolean(entry.isOverSummary);
    return true;
  });

  return (
    <div className="space-y-5">
      {/* Live Crease Table: Batters & Current Bowler */}
      <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white">
        <div className="grid grid-cols-1 divide-y divide-slate-200/70 md:grid-cols-12 md:divide-x md:divide-y-0">
          {/* Active Batters */}
          <div className="p-4 md:col-span-7">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="text-[11px] font-medium text-slate-500">
                  <th className="pb-2 font-medium">Batter</th>
                  <th className="pb-2 text-right font-medium">R</th>
                  <th className="pb-2 text-right font-medium">B</th>
                  <th className="pb-2 text-right font-medium">4s</th>
                  <th className="pb-2 text-right font-medium">6s</th>
                  <th className="pb-2 text-right font-medium">SR</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {activeBatters.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-3 text-xs text-slate-500">
                      Innings complete
                    </td>
                  </tr>
                ) : (
                  activeBatters.map((b) => (
                    <tr key={b.id} className="text-slate-800">
                      <td className="py-2 pr-2 font-semibold text-slate-900">
                        {b.shortName}
                        {b.onStrike && (
                          <span className="ml-1 text-[#0B6E4F]" title="On strike">
                            *
                          </span>
                        )}
                      </td>
                      <td className="py-2 text-right font-mono font-bold tabular-nums text-slate-900">
                        {b.runs}
                      </td>
                      <td className="py-2 text-right font-mono tabular-nums text-slate-600">
                        {b.balls}
                      </td>
                      <td className="py-2 text-right font-mono tabular-nums text-slate-500">
                        {b.fours}
                      </td>
                      <td className="py-2 text-right font-mono tabular-nums text-slate-500">
                        {b.sixes}
                      </td>
                      <td className="py-2 text-right font-mono tabular-nums text-slate-600">
                        {calcSR(b.runs, b.balls)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {/* Active Bowler */}
          <div className="p-4 md:col-span-5">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="text-[11px] font-medium text-slate-500">
                  <th className="pb-2 font-medium">Bowler</th>
                  <th className="pb-2 text-right font-medium">O</th>
                  <th className="pb-2 text-right font-medium">R</th>
                  <th className="pb-2 text-right font-medium">W</th>
                  <th className="pb-2 text-right font-medium">Econ</th>
                </tr>
              </thead>
              <tbody>
                {activeBowler && (
                  <tr className="text-slate-800">
                    <td className="py-2 pr-2 font-semibold text-slate-900">
                      {activeBowler.shortName}*
                    </td>
                    <td className="py-2 text-right font-mono tabular-nums text-slate-700">
                      {formatOvers(activeBowler.oversBalls)}
                    </td>
                    <td className="py-2 text-right font-mono tabular-nums text-slate-700">
                      {activeBowler.runsConceded}
                    </td>
                    <td className="py-2 text-right font-mono font-bold tabular-nums text-slate-900">
                      {activeBowler.wickets}
                    </td>
                    <td className="py-2 text-right font-mono tabular-nums text-slate-600">
                      {calcEcon(activeBowler.runsConceded, activeBowler.oversBalls)}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
            {inn.lastWicketText && (
              <p className="mt-2.5 truncate border-t border-slate-100 pt-2 text-xs text-slate-500">
                Last wkt: <span className="font-medium text-slate-700">{inn.lastWicketText}</span>
              </p>
            )}
          </div>
        </div>
      </div>

      {/* G2: AI Innings Summary with 3 Highlights */}
      {match.inningsSummary ? (
        <section
          aria-label="Innings summary"
          className="rounded-2xl border border-[#0B6E4F]/25 bg-[#072B20] p-4 text-white sm:p-5"
        >
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <p className="font-mono text-[11px] font-semibold uppercase tracking-wider text-emerald-300">
                AI Innings Summary · {match.inningsSummary.teamCode} {match.inningsSummary.finalScore} ({match.inningsSummary.overs} ov)
              </p>
              <h2 className="mt-1 font-display text-2xl font-bold tracking-tight text-white">
                {match.inningsSummary.headline}
              </h2>
            </div>
          </div>
          <p className="mt-2 text-sm leading-relaxed text-emerald-50/90">
            {match.inningsSummary.summary}
          </p>
          <ol className="mt-3.5 space-y-2 border-t border-white/15 pt-3.5">
            {match.inningsSummary.highlights.map((item, i) => (
              <li key={i} className="flex items-start gap-2.5 text-sm text-white/95">
                <span className="mt-0.5 font-mono text-xs font-bold tabular-nums text-emerald-300">
                  0{i + 1}
                </span>
                <span>{item}</span>
              </li>
            ))}
          </ol>
        </section>
      ) : match.status === 'completed' && onRequestInningsSummary ? (
        <section
          aria-label="Innings summary"
          className="rounded-2xl border border-slate-200/80 bg-white p-4 sm:p-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-lg font-bold text-slate-900">
                Innings complete — get 3 AI highlights
              </h2>
              <p className="text-xs text-slate-500">
                Generated strictly from the stored scorecard for {match.secondInnings.teamCode} {match.secondInnings.runs}/{match.secondInnings.wickets}
              </p>
            </div>
            <button
              type="button"
              disabled={loadingSummary}
              onClick={() => void handleRequestSummary()}
              className="min-h-[38px] rounded-lg bg-[#0B6E4F] px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#095940] disabled:opacity-50"
            >
              {loadingSummary ? 'Generating...' : 'Generate summary'}
            </button>
          </div>
          {summaryError && (
            <p role="alert" className="mt-2.5 rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-800">
              {summaryError}
            </p>
          )}
        </section>
      ) : null}

      {/* Ball-by-Ball Commentary Stream */}
      <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/70 px-4 py-3 sm:px-5">
          <h2 className="font-display text-xl font-bold tracking-tight text-slate-900">
            Ball-by-ball commentary
          </h2>

          {/* Interactive Filter Segmented Control */}
          <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
            {(
              [
                ['all', 'All'],
                ['boundaries', 'Boundaries'],
                ['wickets', 'Wickets'],
                ['overs', 'Overs'],
              ] as [CommentaryFilter, string][]
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setFilter(key)}
                className={`min-h-[32px] rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B6E4F] ${
                  filter === key
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {enhanceError && (
          <div className="border-b border-rose-200 bg-rose-50 px-4 py-2 text-xs text-rose-800 sm:px-5">
            {enhanceError}
          </div>
        )}

        <div className="divide-y divide-slate-100">
          {filtered.length === 0 ? (
            <div className="px-5 py-10 text-center text-sm text-slate-500">
              No deliveries match this filter yet. Switch back to All to follow every ball.
            </div>
          ) : (
            filtered.map((entry) => {
              if (entry.isOverSummary && entry.overSummaryData) {
                const s = entry.overSummaryData;
                return (
                  <div
                    key={entry.id}
                    className="bg-[#0B6E4F]/[0.04] px-4 py-3.5 sm:px-5"
                  >
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        <span className="font-mono text-xs font-bold tabular-nums text-[#0B6E4F]">
                          END OF OVER {s.overNumber}
                        </span>
                        <span className="text-xs text-slate-600">
                          {s.overRuns} run{s.overRuns === 1 ? '' : 's'} · {s.overWickets} wkt
                        </span>
                      </div>
                      <div className="font-mono text-sm font-bold tabular-nums text-slate-900">
                        {s.teamCode} {s.totalScore}
                        <span className="ml-2 text-xs font-medium text-slate-500">
                          CRR {s.crr}
                        </span>
                      </div>
                    </div>
                    <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
                      <span>{s.battersSummary}</span>
                      <span className="font-mono tabular-nums">{s.bowlerSummary}</span>
                    </div>
                  </div>
                );
              }

              return (
                <article
                  key={entry.id}
                  className="flex gap-3.5 px-4 py-3.5 transition-colors hover:bg-slate-50/70 sm:gap-4 sm:px-5"
                >
                  <div className="flex w-11 shrink-0 flex-col items-center pt-0.5">
                    <span className="font-mono text-xs font-semibold tabular-nums text-slate-500">
                      {entry.overLabel}
                    </span>
                    <span
                      className={`mt-1.5 inline-flex h-7 min-w-[28px] items-center justify-center rounded-md px-1 font-mono text-xs font-bold tabular-nums ${markerStyle(
                        entry,
                      )}`}
                    >
                      {entry.outcome === '0' ? '•' : entry.outcome}
                    </span>
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                      <span className="text-sm font-semibold text-slate-900">
                        {entry.bowler} to {entry.batter}
                      </span>
                      <span aria-hidden="true" className="text-slate-300">
                        ·
                      </span>
                      <span
                        className={`text-sm font-semibold ${
                          entry.isWicket
                            ? 'text-[#DC2626]'
                            : entry.outcome === '6'
                              ? 'text-[#B45309]'
                              : entry.outcome === '4'
                                ? 'text-[#1D4ED8]'
                                : 'text-slate-700'
                        }`}
                      >
                        {entry.headline}
                      </span>
                    </div>
                    <p className="mt-1 text-[14px] leading-relaxed text-slate-600">
                      {entry.text}
                    </p>
                    <div className="mt-1 flex items-center gap-2.5 text-[11px] text-slate-400">
                      {entry.speedKph && (
                        <span className="font-mono tabular-nums">{entry.speedKph} kph</span>
                      )}
                      {entry.aiEnhanced && (
                        <span className="font-medium text-[#0B6E4F]">AI commentary</span>
                      )}
                      {onEnhanceCommentary && !entry.aiEnhanced && (
                        <button
                          type="button"
                          disabled={enhancingId === entry.id}
                          onClick={() => void handleEnhance(entry.id)}
                          className="font-medium text-slate-500 underline decoration-slate-300 underline-offset-2 hover:text-[#0B6E4F] disabled:opacity-50"
                        >
                          {enhancingId === entry.id ? 'Polishing...' : 'Enhance'}
                        </button>
                      )}
                    </div>
                  </div>
                </article>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
