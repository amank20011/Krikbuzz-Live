import { useState } from 'react';
import type { InningsState, MatchSnapshot } from '../types/match.ts';

interface ScorecardViewProps {
  match: MatchSnapshot;
}

function formatOvers(balls: number): string {
  return `${Math.floor(balls / 6)}.${balls % 6}`;
}

function calcSR(runs: number, balls: number): string {
  if (balls <= 0) return '—';
  return ((runs * 100) / balls).toFixed(1);
}

function calcEcon(runs: number, balls: number): string {
  if (balls <= 0) return '0.00';
  return ((runs * 6) / balls).toFixed(2);
}

function InningsTables({ inn }: { inn: InningsState }) {
  const batted = inn.batters.filter((b) => b.status !== 'yet to bat');
  const yetToBat = inn.batters.filter((b) => b.status === 'yet to bat');
  const totalExtras =
    inn.extras.wides + inn.extras.noBalls + inn.extras.byes + inn.extras.legByes;

  return (
    <div className="space-y-6">
      {/* Batting Table */}
      <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white">
        <div className="flex items-baseline justify-between border-b border-slate-200/70 px-4 py-3.5 sm:px-5">
          <h3 className="font-display text-xl font-bold text-slate-900">
            {inn.teamName} innings
          </h3>
          <span className="font-mono text-base font-bold tabular-nums text-slate-900">
            {inn.runs}/{inn.wickets}{' '}
            <span className="text-xs font-medium text-slate-500">
              ({formatOvers(inn.balls)} ov)
            </span>
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[520px] text-left text-sm">
            <thead>
              <tr className="border-b border-slate-100 bg-slate-50/70 text-[11px] font-semibold text-slate-500">
                <th className="py-2.5 pl-4 pr-3 sm:pl-5">Batter</th>
                <th className="py-2.5 pr-3">Dismissal</th>
                <th className="py-2.5 px-2.5 text-right">R</th>
                <th className="py-2.5 px-2.5 text-right">B</th>
                <th className="py-2.5 px-2.5 text-right">4s</th>
                <th className="py-2.5 px-2.5 text-right">6s</th>
                <th className="py-2.5 pl-2.5 pr-4 text-right sm:pr-5">SR</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {batted.map((b) => (
                <tr key={b.id} className="hover:bg-slate-50/50">
                  <td className="py-2.5 pl-4 pr-3 font-semibold text-slate-900 whitespace-nowrap sm:pl-5">
                    {b.name}
                    {b.status === 'not out' && (
                      <span className="ml-1 text-[#0B6E4F]">*</span>
                    )}
                  </td>
                  <td className="py-2.5 pr-3 text-xs text-slate-500">
                    {b.status === 'not out' ? 'not out' : b.dismissal}
                  </td>
                  <td className="py-2.5 px-2.5 text-right font-mono font-bold tabular-nums text-slate-900">
                    {b.runs}
                  </td>
                  <td className="py-2.5 px-2.5 text-right font-mono tabular-nums text-slate-600">
                    {b.balls}
                  </td>
                  <td className="py-2.5 px-2.5 text-right font-mono tabular-nums text-slate-500">
                    {b.fours}
                  </td>
                  <td className="py-2.5 px-2.5 text-right font-mono tabular-nums text-slate-500">
                    {b.sixes}
                  </td>
                  <td className="py-2.5 pl-2.5 pr-4 text-right font-mono tabular-nums text-slate-600 sm:pr-5">
                    {calcSR(b.runs, b.balls)}
                  </td>
                </tr>
              ))}
              <tr className="bg-slate-50/50 text-xs text-slate-600">
                <td className="py-2.5 pl-4 font-medium sm:pl-5">Extras</td>
                <td colSpan={6} className="py-2.5 pr-4 font-mono tabular-nums sm:pr-5">
                  {totalExtras} (w {inn.extras.wides}, nb {inn.extras.noBalls}, b {inn.extras.byes}, lb {inn.extras.legByes})
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        {yetToBat.length > 0 && (
          <div className="border-t border-slate-100 px-4 py-3 text-xs text-slate-600 sm:px-5">
            <span className="font-semibold text-slate-800">Yet to bat:</span>{' '}
            {yetToBat.map((b) => b.name).join(', ')}
          </div>
        )}
      </div>

      {/* Bowling Table */}
      <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white">
        <div className="border-b border-slate-200/70 px-4 py-3.5 sm:px-5">
          <h3 className="font-display text-xl font-bold text-slate-900">Bowling</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[460px] text-left text-sm">
            <thead>
              <tr className="border-b border-slate-100 bg-slate-50/70 text-[11px] font-semibold text-slate-500">
                <th className="py-2.5 pl-4 pr-3 sm:pl-5">Bowler</th>
                <th className="py-2.5 px-2.5 text-right">O</th>
                <th className="py-2.5 px-2.5 text-right">M</th>
                <th className="py-2.5 px-2.5 text-right">R</th>
                <th className="py-2.5 px-2.5 text-right">W</th>
                <th className="py-2.5 px-2.5 text-right">Dots</th>
                <th className="py-2.5 pl-2.5 pr-4 text-right sm:pr-5">Econ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {inn.bowlers.map((b) => (
                <tr key={b.id} className="hover:bg-slate-50/50">
                  <td className="py-2.5 pl-4 pr-3 font-semibold text-slate-900 whitespace-nowrap sm:pl-5">
                    {b.name}
                    {b.active && <span className="ml-1 text-[#0B6E4F]">*</span>}
                  </td>
                  <td className="py-2.5 px-2.5 text-right font-mono tabular-nums text-slate-700">
                    {formatOvers(b.oversBalls)}
                  </td>
                  <td className="py-2.5 px-2.5 text-right font-mono tabular-nums text-slate-500">
                    {b.maidens}
                  </td>
                  <td className="py-2.5 px-2.5 text-right font-mono tabular-nums text-slate-700">
                    {b.runsConceded}
                  </td>
                  <td className="py-2.5 px-2.5 text-right font-mono font-bold tabular-nums text-slate-900">
                    {b.wickets}
                  </td>
                  <td className="py-2.5 px-2.5 text-right font-mono tabular-nums text-slate-500">
                    {b.dots}
                  </td>
                  <td className="py-2.5 pl-2.5 pr-4 text-right font-mono tabular-nums text-slate-600 sm:pr-5">
                    {calcEcon(b.runsConceded, b.oversBalls)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Fall of Wickets */}
      {inn.fallOfWickets.length > 0 && (
        <div className="rounded-2xl border border-slate-200/80 bg-white px-4 py-4 sm:px-5">
          <h3 className="font-display text-lg font-bold text-slate-900">
            Fall of wickets
          </h3>
          <div className="mt-2.5 flex flex-wrap gap-x-5 gap-y-2 text-xs text-slate-600">
            {inn.fallOfWickets.map((fow) => (
              <span key={`${fow.wicketNumber}-${fow.overs}`} className="tabular-nums">
                <strong className="font-mono text-slate-900">
                  {fow.wicketNumber}-{fow.runs}
                </strong>{' '}
                ({fow.batterName}, {fow.overs})
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export function ScorecardView({ match }: ScorecardViewProps) {
  const [inningsTab, setInningsTab] = useState<'second' | 'first'>('second');
  const activeInn = inningsTab === 'second' ? match.secondInnings : match.firstInnings;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-1 rounded-xl border border-slate-200/80 bg-white p-1">
          <button
            type="button"
            onClick={() => setInningsTab('second')}
            className={`min-h-[36px] rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              inningsTab === 'second'
                ? 'bg-[#0B6E4F] text-white'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {match.secondInnings.teamCode} {match.secondInnings.runs}/{match.secondInnings.wickets}
          </button>
          <button
            type="button"
            onClick={() => setInningsTab('first')}
            className={`min-h-[36px] rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              inningsTab === 'first'
                ? 'bg-[#0B6E4F] text-white'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {match.firstInnings.teamCode} {match.firstInnings.runs}/{match.firstInnings.wickets}
          </button>
        </div>

        <span className="hidden text-xs text-slate-500 sm:inline">{match.tossText}</span>
      </div>

      <InningsTables inn={activeInn} />
    </div>
  );
}
