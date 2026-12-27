import type { MatchSummary } from '../types/match.ts';

interface MatchStripProps {
  summaries: MatchSummary[];
  activeMatchId: string;
  onSelectMatch: (id: string) => void;
}

function formatCompactWatchers(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 1_000) return `${Math.round(n / 1_000)}K`;
  return String(n);
}

export function MatchStrip({ summaries, activeMatchId, onSelectMatch }: MatchStripProps) {
  if (summaries.length === 0) return null;

  return (
    <section
      aria-label="Live matches"
      className="border-b border-slate-200/80 bg-white"
    >
      <div className="mx-auto flex max-w-[1360px] items-stretch gap-2 overflow-x-auto px-4 py-2.5 sm:px-6 feed-scroll">
        {summaries.map((m) => {
          const isActive = m.id === activeMatchId;
          return (
            <button
              key={m.id}
              type="button"
              onClick={() => onSelectMatch(m.id)}
              className={`group flex min-w-[238px] shrink-0 flex-col justify-between rounded-xl border px-3.5 py-2.5 text-left transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B6E4F] ${
                isActive
                  ? 'border-[#0B6E4F]/40 bg-[#0B6E4F]/[0.05] text-slate-900'
                  : 'border-slate-200/80 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50/70'
              }`}
            >
              <div className="flex items-center justify-between gap-3 text-[11px] font-medium text-slate-500">
                <span className="truncate">{m.series}</span>
                <span
                  className={`shrink-0 whitespace-nowrap font-semibold ${
                    m.status === 'live' ? 'text-[#B91C1C]' : 'text-slate-500'
                  }`}
                >
                  {m.status === 'live' ? 'Live' : 'Result'}
                </span>
              </div>

              <div className="mt-1.5 flex items-baseline justify-between gap-4">
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                  <span>{m.secondInnings.teamCode}</span>
                  <span className="font-mono text-sm font-bold tabular-nums text-slate-900">
                    {m.secondInnings.runs}/{m.secondInnings.wickets}
                  </span>
                  <span className="font-mono text-xs tabular-nums text-slate-500">
                    ({m.secondInnings.overs})
                  </span>
                </div>
                <div className="text-right font-mono text-xs tabular-nums text-slate-500 whitespace-nowrap">
                  {m.firstInnings.teamCode} {m.firstInnings.runs}/{m.firstInnings.wickets}
                </div>
              </div>

              <div className="mt-1 flex items-center justify-between gap-2 text-[11px] text-slate-500">
                <span className="truncate">
                  {m.status === 'completed'
                    ? m.resultText ?? 'Completed'
                    : `Target ${m.target} · ${m.city}`}
                </span>
                <span className="shrink-0 font-mono tabular-nums text-slate-400">
                  {formatCompactWatchers(m.watchers)}
                </span>
              </div>
            </button>
          );
        })}
      </div>
    </section>
  );
}
