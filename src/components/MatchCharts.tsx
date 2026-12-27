import { useState } from 'react';
import type { MatchSnapshot } from '../types/match.ts';

interface MatchChartsProps {
  match: MatchSnapshot;
}

export function MatchCharts({ match }: MatchChartsProps) {
  const [hoveredOver, setHoveredOver] = useState<number | null>(null);

  const first = match.firstInnings;
  const second = match.secondInnings;
  const maxOvers = second.maxOvers;

  // Include partial current over in worm chart
  const secondPoints = [...second.overHistory];
  if (second.currentOverBalls.length > 0 && second.balls % 6 !== 0) {
    const partialOverNum = Math.floor(second.balls / 6) + second.balls % 6 / 6;
    secondPoints.push({
      overNumber: partialOverNum,
      runs: second.currentOverBalls.reduce((sum, b) => sum + b.runs, 0),
      wickets: second.currentOverBalls.filter((b) => b.isWicket).length,
      cumulativeRuns: second.runs,
      bowlerName: '',
      balls: second.currentOverBalls.map((b) => b.label),
    });
  }

  const maxRuns = Math.max(
    match.target + 10,
    first.runs + 10,
    second.runs + 15,
    40,
  );

  // Worm SVG Geometry
  const W = 680;
  const H = 260;
  const padL = 44;
  const padR = 20;
  const padT = 20;
  const padB = 34;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const xOf = (over: number) => padL + (over / maxOvers) * plotW;
  const yOf = (runs: number) => padT + plotH - (runs / maxRuns) * plotH;

  const buildPath = (pts: { overNumber: number; cumulativeRuns: number }[]) => {
    const start = `M ${xOf(0).toFixed(1)} ${yOf(0).toFixed(1)}`;
    const rest = pts.map((p) => `L ${xOf(p.overNumber).toFixed(1)} ${yOf(p.cumulativeRuns).toFixed(1)}`);
    return [start, ...rest].join(' ');
  };

  const firstPath = buildPath(first.overHistory);
  const secondPath = buildPath(secondPoints);
  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((f) => Math.round((maxRuns * f) / 10) * 10);

  // Manhattan Bar Chart Data
  const manhattanMaxRuns = Math.max(
    18,
    ...first.overHistory.map((o) => o.runs),
    ...second.overHistory.map((o) => o.runs),
  );
  const barGroupW = plotW / maxOvers;

  return (
    <div className="space-y-5">
      {/* Run Rate Worm Comparison */}
      <div className="rounded-2xl border border-slate-200/80 bg-white p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-xl font-bold text-slate-900">
              Chase worm
            </h3>
            <p className="text-xs text-slate-500">
              Cumulative score progression with wicket markers
            </p>
          </div>
          <div className="flex items-center gap-4 text-xs font-medium">
            <span className="inline-flex items-center gap-1.5 text-slate-700">
              <span className="inline-block h-2.5 w-2.5 rounded-full bg-[#0B6E4F]" />
              {second.teamCode} ({second.runs}/{second.wickets})
            </span>
            <span className="inline-flex items-center gap-1.5 text-slate-700">
              <span className="inline-block h-2.5 w-2.5 rounded-full bg-[#D97706]" />
              {first.teamCode} ({first.runs}/{first.wickets})
            </span>
            <span className="inline-flex items-center gap-1.5 text-slate-600">
              <span className="inline-block h-2.5 w-2.5 rounded-full bg-[#DC2626]" />
              Wicket
            </span>
          </div>
        </div>

        <div className="mt-4 w-full overflow-x-auto">
          <svg
            viewBox={`0 0 ${W} ${H}`}
            className="h-auto w-full min-w-[460px]"
            role="img"
            aria-label="Worm chart comparing cumulative runs of both teams"
          >
            {/* Horizontal grid lines */}
            {yTicks.map((t) => (
              <g key={t}>
                <line
                  x1={padL}
                  y1={yOf(t)}
                  x2={W - padR}
                  y2={yOf(t)}
                  stroke="#E2E8F0"
                  strokeDasharray={t === 0 ? undefined : '3 3'}
                />
                <text
                  x={padL - 8}
                  y={yOf(t) + 4}
                  textAnchor="end"
                  className="fill-slate-400 font-mono text-[10px]"
                >
                  {t}
                </text>
              </g>
            ))}

            {/* X axis labels */}
            {Array.from({ length: maxOvers + 1 }, (_, i) => i)
              .filter((o) => o % (maxOvers > 20 ? 5 : 4) === 0 || o === maxOvers)
              .map((o) => (
                <text
                  key={o}
                  x={xOf(o)}
                  y={H - 10}
                  textAnchor="middle"
                  className="fill-slate-400 font-mono text-[10px]"
                >
                  {o}
                </text>
              ))}

            {/* Target reference line */}
            <line
              x1={padL}
              y1={yOf(match.target)}
              x2={W - padR}
              y2={yOf(match.target)}
              stroke="#94A3B8"
              strokeWidth="1"
              strokeDasharray="4 4"
            />
            <text
              x={W - padR}
              y={yOf(match.target) - 5}
              textAnchor="end"
              className="fill-slate-500 font-mono text-[10px] font-medium"
            >
              Target {match.target}
            </text>

            {/* 1st innings line */}
            <path
              d={firstPath}
              fill="none"
              stroke="#D97706"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />

            {/* 2nd innings line */}
            <path
              d={secondPath}
              fill="none"
              stroke="#0B6E4F"
              strokeWidth="3"
              strokeLinecap="round"
              strokeLinejoin="round"
            />

            {/* Wicket markers for 1st innings */}
            {first.overHistory
              .filter((o) => o.wickets > 0)
              .map((o) => (
                <circle
                  key={`f-w-${o.overNumber}`}
                  cx={xOf(o.overNumber)}
                  cy={yOf(o.cumulativeRuns)}
                  r={3.5}
                  fill="#F59E0B"
                  stroke="#FFFFFF"
                  strokeWidth="1.5"
                />
              ))}

            {/* Wicket markers for 2nd innings */}
            {second.overHistory
              .filter((o) => o.wickets > 0)
              .map((o) => (
                <circle
                  key={`s-w-${o.overNumber}`}
                  cx={xOf(o.overNumber)}
                  cy={yOf(o.cumulativeRuns)}
                  r={4.5}
                  fill="#DC2626"
                  stroke="#FFFFFF"
                  strokeWidth="1.5"
                />
              ))}

            {/* Live chase head dot */}
            {secondPoints.length > 0 && (
              <circle
                cx={xOf(secondPoints[secondPoints.length - 1].overNumber)}
                cy={yOf(secondPoints[secondPoints.length - 1].cumulativeRuns)}
                r={5}
                fill="#0B6E4F"
                stroke="#FFFFFF"
                strokeWidth="2"
              />
            )}
          </svg>
        </div>
      </div>

      {/* Over-by-Over Manhattan Chart */}
      <div className="rounded-2xl border border-slate-200/80 bg-white p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-display text-xl font-bold text-slate-900">
              Runs per over (Manhattan)
            </h3>
            <p className="text-xs text-slate-500">
              Hover or tap any over to inspect runs and wickets
            </p>
          </div>
          {hoveredOver !== null && (
            <div className="font-mono text-xs tabular-nums text-slate-700">
              Over {hoveredOver}:{' '}
              <strong className="text-[#0B6E4F]">
                {second.teamCode}{' '}
                {second.overHistory.find((o) => o.overNumber === hoveredOver)?.runs ?? '—'}
              </strong>{' '}
              vs{' '}
              <strong className="text-[#B45309]">
                {first.teamCode}{' '}
                {first.overHistory.find((o) => o.overNumber === hoveredOver)?.runs ?? '—'}
              </strong>
            </div>
          )}
        </div>

        <div className="mt-4 w-full overflow-x-auto">
          <svg
            viewBox={`0 0 ${W} 210`}
            className="h-auto w-full min-w-[460px]"
            role="img"
            aria-label="Manhattan chart showing runs per over for both innings"
          >
            {[0, 0.5, 1].map((frac) => {
              const val = Math.round(manhattanMaxRuns * frac);
              const y = 20 + 156 - frac * 156;
              return (
                <g key={frac}>
                  <line
                    x1={padL}
                    y1={y}
                    x2={W - padR}
                    y2={y}
                    stroke="#E2E8F0"
                    strokeDasharray={frac === 0 ? undefined : '3 3'}
                  />
                  <text
                    x={padL - 8}
                    y={y + 4}
                    textAnchor="end"
                    className="fill-slate-400 font-mono text-[10px]"
                  >
                    {val}
                  </text>
                </g>
              );
            })}

            {Array.from({ length: maxOvers }, (_, idx) => {
              const overNum = idx + 1;
              const fOver = first.overHistory.find((o) => o.overNumber === overNum);
              const sOver = second.overHistory.find((o) => o.overNumber === overNum);
              const groupX = padL + idx * barGroupW;
              const barW = Math.max(4, barGroupW * 0.36);

              const fH = fOver ? (fOver.runs / manhattanMaxRuns) * 156 : 0;
              const sH = sOver ? (sOver.runs / manhattanMaxRuns) * 156 : 0;
              const isHovered = hoveredOver === overNum;

              return (
                <g
                  key={overNum}
                  onMouseEnter={() => setHoveredOver(overNum)}
                  onMouseLeave={() => setHoveredOver(null)}
                  onClick={() => setHoveredOver(overNum)}
                  className="cursor-pointer"
                >
                  <rect
                    x={groupX}
                    y={16}
                    width={barGroupW}
                    height={162}
                    fill={isHovered ? 'rgba(11, 110, 79, 0.06)' : 'transparent'}
                  />
                  {fOver && (
                    <rect
                      x={groupX + barGroupW * 0.1}
                      y={176 - fH}
                      width={barW}
                      height={fH}
                      rx={2}
                      fill="#F59E0B"
                      opacity={isHovered ? 1 : 0.72}
                    />
                  )}
                  {sOver && (
                    <rect
                      x={groupX + barGroupW * 0.1 + barW + 1.5}
                      y={176 - sH}
                      width={barW}
                      height={sH}
                      rx={2}
                      fill="#0B6E4F"
                      opacity={isHovered ? 1 : 0.92}
                    />
                  )}
                  {sOver && sOver.wickets > 0 && (
                    <circle
                      cx={groupX + barGroupW * 0.1 + barW + 1.5 + barW / 2}
                      cy={Math.max(10, 176 - sH - 7)}
                      r={3.5}
                      fill="#DC2626"
                    />
                  )}
                  <text
                    x={groupX + barGroupW / 2}
                    y={195}
                    textAnchor="middle"
                    className={`font-mono text-[10px] ${
                      isHovered ? 'fill-slate-900 font-bold' : 'fill-slate-400'
                    }`}
                  >
                    {overNum}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>
      </div>
    </div>
  );
}
