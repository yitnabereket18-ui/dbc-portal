import React, { useMemo, useState } from 'react';
import { Check, Save } from 'lucide-react';
import { ComputedMonthRow, MonthlyPlan, WeeklyEntry } from '../types/logistics';
import { sumNumbers } from '../utils/calculations';

interface StaggerViewProps {
  months: MonthlyPlan[];
  weeks: WeeklyEntry[];
  monthRows: ComputedMonthRow[];
  onSaveMonth: (month: MonthlyPlan) => Promise<void> | void;
}

export const StaggerView: React.FC<StaggerViewProps> = ({
  months,
  weeks,
  monthRows,
  onSaveMonth,
}) => {
  const sortedMonths = useMemo(() => [...months].sort((a, b) => a.order - b.order), [months]);
  const actualMap = useMemo(
    () => new Map(monthRows.map((r) => [r.plan.monthKey, r.actualUsed])),
    [monthRows]
  );

  const [forecastEdits, setForecastEdits] = useState<
    Record<string, Record<string, number | null>>
  >({});
  const [savingKey, setSavingKey] = useState<string | null>(null);
  const [savedKey, setSavedKey] = useState<string | null>(null);

  const handleForecastChange = (rowMonth: MonthlyPlan, colKey: string, raw: string) => {
    const val = raw === '' ? null : Number(raw);
    setForecastEdits((prev) => ({
      ...prev,
      [rowMonth.monthKey]: {
        ...(prev[rowMonth.monthKey] ?? rowMonth.staggerForecasts),
        [colKey]: val,
      },
    }));
    setSavedKey(null);
  };

  const handleSaveRow = async (rowMonth: MonthlyPlan) => {
    const nextForecasts = forecastEdits[rowMonth.monthKey];
    if (!nextForecasts) return;
    setSavingKey(rowMonth.monthKey);
    try {
      await onSaveMonth({
        ...rowMonth,
        staggerForecasts: nextForecasts,
      });
      setForecastEdits((prev) => {
        const copy = { ...prev };
        delete copy[rowMonth.monthKey];
        return copy;
      });
      setSavedKey(rowMonth.monthKey);
    } finally {
      setSavingKey(null);
    }
  };

  const activeStaggerWeeks = useMemo(
    () =>
      [...weeks]
        .sort((a, b) => a.order - b.order)
        .filter(
          (w) =>
            Object.keys(w.staggerWeeklyContainers || {}).length > 0 ||
            w.shipments.some((s) => (s.containers ?? 0) > 0)
        )
        .slice(-8),
    [weeks]
  );

  return (
    <div className="space-y-4">
      {/* Monthly Stagger Matrix */}
      <div className="bg-[var(--surface)] border border-[var(--line)] rounded-2xl overflow-hidden dbc-shadow">
        <div className="px-5 py-3.5 border-b border-[var(--line)] flex items-center justify-between flex-wrap gap-2">
          <div>
            <h3 className="text-sm font-extrabold text-[var(--fg)]">
              Monthly Container Stagger (Jul 08, 2026 – Jul 08, 2027)
            </h3>
            <p className="text-xs text-[var(--muted)] mt-0.5">
              Each row represents a review month: diagonal (*) is actual containers loaded; columns to the right track rolling forecasts.
            </p>
          </div>
          <span className="text-xs font-semibold text-[var(--brand-fg)]">* Diagonal = Actual containers loaded</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs border-collapse">
            <thead>
              <tr className="bg-[var(--soft)] border-b border-[var(--line)] font-bold text-[var(--muted)] uppercase tracking-[0.06em] text-[10.5px]">
                <th className="text-left px-3.5 py-2.5 whitespace-nowrap">Review Month</th>
                {sortedMonths.map((col) => (
                  <th key={col.monthKey} className="text-right px-2 py-2.5 whitespace-nowrap">
                    {col.shortLabel}
                  </th>
                ))}
                <th className="text-right px-3.5 py-2.5">Save</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--line)]">
              {sortedMonths.map((row) => {
                const rowForecasts = forecastEdits[row.monthKey] ?? row.staggerForecasts;
                const isDirty = Boolean(forecastEdits[row.monthKey]);
                return (
                  <tr key={row.monthKey} className="hover:bg-[var(--soft)]">
                    <td className="px-3.5 py-2 font-bold text-[var(--fg)] whitespace-nowrap">
                      {row.label}
                    </td>
                    {sortedMonths.map((col) => {
                      if (col.order < row.order) {
                        return (
                          <td
                            key={col.monthKey}
                            className="px-2 py-2 text-right text-[var(--faint)] font-mono-nums"
                          >
                            —
                          </td>
                        );
                      }
                      if (col.order === row.order) {
                        const actual = actualMap.get(row.monthKey);
                        return (
                          <td
                            key={col.monthKey}
                            className="px-2 py-2 text-right font-mono-nums font-bold bg-[var(--brand-t)] text-[var(--brand-fg)]"
                          >
                            {actual !== null && actual !== undefined ? `${actual}*` : '—'}
                          </td>
                        );
                      }
                      const fVal = rowForecasts[col.monthKey];
                      return (
                        <td key={col.monthKey} className="px-1.5 py-1.5 text-right">
                          <input
                            type="number"
                            step="0.1"
                            value={fVal ?? ''}
                            onChange={(e) =>
                              handleForecastChange(row, col.monthKey, e.target.value)
                            }
                            placeholder={col.planContainers.toFixed(0)}
                            className="w-14 px-1.5 py-1 text-right text-xs bg-[var(--bg)] border border-[var(--line2)] rounded-md font-mono-nums focus:outline-none focus:border-[var(--brand)]"
                          />
                        </td>
                      );
                    })}
                    <td className="px-3.5 py-2 text-right whitespace-nowrap">
                      {isDirty ? (
                        <button
                          type="button"
                          onClick={() => handleSaveRow(row)}
                          disabled={savingKey === row.monthKey}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[var(--brand)] text-white text-xs font-bold hover:bg-[var(--brand-d)]"
                        >
                          <Save className="w-3 h-3" />
                          Save
                        </button>
                      ) : savedKey === row.monthKey ? (
                        <Check className="w-3.5 h-3.5 text-[var(--good)] inline" />
                      ) : (
                        <span className="text-[var(--faint)]">—</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Weekly Stagger Snapshot */}
      <div className="bg-[var(--surface)] border border-[var(--line)] rounded-2xl overflow-hidden dbc-shadow">
        <div className="px-5 py-3.5 border-b border-[var(--line)]">
          <h3 className="text-sm font-extrabold text-[var(--fg)]">
            Recent Weekly Actuals &amp; Forward Pace Commitments
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs border-collapse">
            <thead>
              <tr className="bg-[var(--soft)] border-b border-[var(--line)] font-bold text-[var(--muted)] uppercase tracking-[0.06em] text-[10.5px]">
                <th className="text-left px-4 py-2.5">Week</th>
                <th className="text-left px-4 py-2.5">Meeting Date</th>
                <th className="text-right px-4 py-2.5">Actual Containers Loaded</th>
                <th className="text-left px-4 py-2.5">Next-Week Stagger Forecasts</th>
                <th className="text-left px-4 py-2.5">Horizon Note</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--line)]">
              {activeStaggerWeeks.map((w) => {
                const loaded = sumNumbers(w.shipments.map((s) => s.containers));
                const nextTargets = Object.entries(w.staggerWeeklyContainers || {})
                  .map(([wk, val]) => `Wk ${wk}: ${val}`)
                  .join(' · ');
                return (
                  <tr key={w.id} className="hover:bg-[var(--soft)]">
                    <td className="px-4 py-2.5 font-bold text-[var(--brand-fg)] font-mono-nums">
                      Wk {w.weekNo}
                    </td>
                    <td className="px-4 py-2.5 font-mono-nums text-[var(--fg)]">
                      {w.meetingDate}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono-nums font-bold text-[var(--fg)]">
                      {loaded ?? '—'}
                    </td>
                    <td className="px-4 py-2.5 font-mono-nums text-[var(--muted)]">
                      {nextTargets || '—'}
                    </td>
                    <td className="px-4 py-2.5 text-[var(--muted)]">
                      {w.horizonNotes.weeklyNote || w.horizonNotes.annualNote || '—'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
