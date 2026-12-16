import React, { useState } from 'react';
import { ComputedMonthRow } from '../types/logistics';

interface ChartsProps {
  rows: ComputedMonthRow[];
  currentMonthKey?: string;
}

export const MonthlyContainersChart: React.FC<ChartsProps> = ({ rows, currentMonthKey }) => {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const maxVal = Math.max(1, ...rows.map((r) => Math.max(r.plan.planContainers, r.actualUsed ?? 0)));
  const hovered = hoveredIdx !== null ? rows[hoveredIdx] : null;

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-4 text-xs text-[var(--muted)]">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-[3px] bg-[var(--brand-t2)]" />
            Plan
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-[3px] bg-[var(--brand)]" />
            Actual
          </span>
        </div>
        {hovered && (
          <div className="px-2.5 py-1 rounded-lg bg-[var(--soft)] border border-[var(--line)] text-xs text-[var(--fg)] font-mono-nums">
            <strong className="font-sans mr-1.5">{hovered.plan.label}:</strong>
            Plan {hovered.plan.planContainers.toFixed(1)} · Actual{' '}
            {hovered.actualUsed !== null ? hovered.actualUsed : '—'}
            {hovered.attainedPct !== null ? ` (${Math.round(hovered.attainedPct)}%)` : ''}
          </div>
        )}
      </div>

      <div
        className="grid grid-cols-12 gap-1.5 sm:gap-2 items-end"
        role="img"
        aria-label="Containers per month, plan versus actual"
      >
        {rows.map((r, i) => {
          const planPct = Math.min(100, (r.plan.planContainers / maxVal) * 100);
          const actualPct =
            r.actualUsed !== null ? Math.min(100, (r.actualUsed / maxVal) * 100) : 0;
          const isNow = currentMonthKey
            ? r.plan.monthKey === currentMonthKey
            : r.status === 'IN PROGRESS';

          return (
            <div
              key={r.plan.monthKey}
              onMouseEnter={() => setHoveredIdx(i)}
              onMouseLeave={() => setHoveredIdx(null)}
              title={`${r.plan.label}: plan ${r.plan.planContainers.toFixed(1)}, actual ${
                r.actualUsed !== null ? r.actualUsed : 'not yet'
              }`}
              className="flex flex-col items-center gap-1.5 min-w-0 cursor-pointer"
            >
              <div
                className={`relative h-[168px] w-full flex justify-center items-end ${
                  isNow ? 'border-b-2 border-[var(--brand)]' : 'border-b border-[var(--line2)]'
                }`}
              >
                <div
                  className="absolute bottom-0 w-[76%] rounded-t-[4px] bg-[var(--brand-t2)] transition-all"
                  style={{ height: `${planPct}%` }}
                />
                {r.actualUsed !== null && (
                  <div
                    className="absolute bottom-0 w-[44%] rounded-t-[4px] bg-[var(--brand)] transition-all"
                    style={{ height: `${actualPct}%` }}
                  />
                )}
                {r.actualUsed !== null && (
                  <span
                    className="absolute left-0 right-0 text-center text-[10.5px] font-bold font-mono-nums text-[var(--fg)]"
                    style={{ bottom: `calc(${Math.max(actualPct, planPct)}% + 4px)` }}
                  >
                    {r.actualUsed}
                  </span>
                )}
              </div>
              <span
                className={`text-[11px] truncate ${
                  isNow ? 'text-[var(--brand-fg)] font-extrabold' : 'text-[var(--muted)] font-semibold'
                }`}
              >
                {r.plan.shortLabel}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
};

export const CumulativeContainersChart: React.FC<ChartsProps> = ({ rows }) => {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const width = 580;
  const height = 240;
  const pad = { top: 18, right: 16, bottom: 34, left: 44 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  const yMax =
    Math.ceil(
      Math.max(700, ...rows.map((r) => Math.max(r.cumulativePlan, r.cumulativeActual ?? 0))) / 100
    ) * 100;
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((t) => Math.round(yMax * t));

  const groupW = plotW / rows.length;
  const barW = Math.min(20, groupW * 0.48);

  const linePoints = rows
    .map((r, i) => {
      const x = pad.left + i * groupW + groupW / 2;
      const y = pad.top + plotH - (r.cumulativePlan / yMax) * plotH;
      return `${x},${y}`;
    })
    .join(' ');

  const hovered = hoveredIdx !== null ? rows[hoveredIdx] : null;

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-4 text-xs text-[var(--muted)]">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-[3px] bg-[var(--brand)]" />
            Cumul. actual
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3.5 h-0.5 bg-[var(--brand-fg)]" />
            Cumul. plan
          </span>
        </div>
        {hovered && (
          <div className="px-2.5 py-1 rounded-lg bg-[var(--soft)] border border-[var(--line)] text-xs text-[var(--fg)] font-mono-nums">
            <strong className="font-sans mr-1.5">{hovered.plan.label}:</strong>
            Plan {hovered.cumulativePlan.toFixed(1)} · Actual{' '}
            {hovered.cumulativeActual !== null ? hovered.cumulativeActual : '—'}
          </div>
        )}
      </div>

      <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-auto overflow-visible">
        {ticks.map((tick) => {
          const y = pad.top + plotH - (tick / yMax) * plotH;
          return (
            <g key={tick}>
              <line
                x1={pad.left}
                x2={width - pad.right}
                y1={y}
                y2={y}
                style={{ stroke: 'var(--line)' }}
                strokeWidth={1}
              />
              <text
                x={pad.left - 8}
                y={y + 4}
                textAnchor="end"
                style={{ fill: 'var(--faint)' }}
                className="text-[10px] font-mono-nums"
              >
                {tick}
              </text>
            </g>
          );
        })}

        {rows.map((r, i) => {
          const cx = pad.left + i * groupW + groupW / 2;
          const actualVal = r.cumulativeActual;
          const actualH = actualVal !== null ? (actualVal / yMax) * plotH : 0;
          const actualY = pad.top + plotH - actualH;

          return (
            <g
              key={r.plan.monthKey}
              onMouseEnter={() => setHoveredIdx(i)}
              onMouseLeave={() => setHoveredIdx(null)}
              className="cursor-pointer"
            >
              <rect
                x={cx - groupW / 2}
                y={pad.top}
                width={groupW}
                height={plotH}
                style={{ fill: hoveredIdx === i ? 'var(--soft)' : 'transparent' }}
              />
              {actualVal !== null && (
                <rect
                  x={cx - barW / 2}
                  y={actualY}
                  width={barW}
                  height={Math.max(0, actualH)}
                  rx={3}
                  style={{ fill: 'var(--brand)' }}
                  opacity={0.88}
                />
              )}
              <text
                x={cx}
                y={height - 12}
                textAnchor="middle"
                style={{ fill: 'var(--muted)' }}
                className="text-[10.5px] font-semibold"
              >
                {r.plan.shortLabel}
              </text>
            </g>
          );
        })}

        <polyline
          fill="none"
          style={{ stroke: 'var(--brand-fg)' }}
          strokeWidth={2.5}
          strokeLinejoin="round"
          points={linePoints}
        />

        {rows.map((r, i) => {
          const cx = pad.left + i * groupW + groupW / 2;
          const cy = pad.top + plotH - (r.cumulativePlan / yMax) * plotH;
          return (
            <circle
              key={`dot-${r.plan.monthKey}`}
              cx={cx}
              cy={cy}
              r={hoveredIdx === i ? 4.5 : 3}
              style={{ fill: 'var(--brand-t2)', stroke: 'var(--brand-fg)' }}
              strokeWidth={1.75}
            />
          );
        })}
      </svg>
    </div>
  );
};
