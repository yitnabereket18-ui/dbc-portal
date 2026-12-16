import React, { useState } from 'react';
import { Check, Save } from 'lucide-react';
import { MonthlyPlan } from '../types/logistics';
import { DashboardComputation, formatMoneyFull, formatMoneyM } from '../utils/calculations';
import { StatusLabel } from './StatusText';

interface MonthlyViewProps {
  computed: DashboardComputation;
  onSaveMonth: (month: MonthlyPlan) => Promise<void> | void;
}

export const MonthlyView: React.FC<MonthlyViewProps> = ({ computed, onSaveMonth }) => {
  const [edits, setEdits] = useState<
    Record<string, { manualActualContainers: number | null; manualActualSalesUsd: number | null }>
  >({});
  const [savingKey, setSavingKey] = useState<string | null>(null);
  const [savedKey, setSavedKey] = useState<string | null>(null);

  const handleEdit = (
    plan: MonthlyPlan,
    field: 'manualActualContainers' | 'manualActualSalesUsd',
    raw: string
  ) => {
    const val = raw === '' ? null : Number(raw);
    setEdits((prev) => ({
      ...prev,
      [plan.monthKey]: {
        manualActualContainers:
          field === 'manualActualContainers'
            ? val
            : prev[plan.monthKey]?.manualActualContainers ?? plan.manualActualContainers,
        manualActualSalesUsd:
          field === 'manualActualSalesUsd'
            ? val
            : prev[plan.monthKey]?.manualActualSalesUsd ?? plan.manualActualSalesUsd,
      },
    }));
    setSavedKey(null);
  };

  const handleSaveRow = async (plan: MonthlyPlan) => {
    const rowEdit = edits[plan.monthKey];
    if (!rowEdit) return;
    setSavingKey(plan.monthKey);
    try {
      await onSaveMonth({
        ...plan,
        manualActualContainers: rowEdit.manualActualContainers,
        manualActualSalesUsd: rowEdit.manualActualSalesUsd,
      });
      setEdits((prev) => {
        const copy = { ...prev };
        delete copy[plan.monthKey];
        return copy;
      });
      setSavedKey(plan.monthKey);
    } finally {
      setSavingKey(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="bg-[var(--surface)] border border-[var(--line)] rounded-2xl overflow-hidden dbc-shadow">
        <div className="px-5 py-4 border-b border-[var(--line)] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div>
            <h2 className="text-base font-extrabold text-[var(--fg)]">
              Monthly Plan vs Actual (2026/27)
            </h2>
            <p className="text-xs text-[var(--muted)] mt-0.5">
              Containers auto-sum from weekly shipments unless a manual override is set (Jul–Nov achieved: 134 containers · $18.95M USD).
            </p>
          </div>
          <div className="text-xs text-[var(--muted)] font-mono-nums shrink-0">
            Annual Plan: <strong className="text-[var(--fg)]">{computed.annualPlanContainers.toFixed(2)}</strong> cont ·{' '}
            <strong className="text-[var(--fg)]">{formatMoneyM(computed.annualPlanSales)}</strong> sales
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs border-collapse">
            <thead>
              <tr className="bg-[var(--soft)] border-b border-[var(--line)] font-bold text-[var(--muted)] uppercase tracking-[0.06em] text-[10.5px]">
                <th className="text-left px-3.5 py-2.5">Month</th>
                <th className="text-right px-2.5 py-2.5">Plan (cont.)</th>
                <th className="text-right px-2.5 py-2.5">Weekly Auto</th>
                <th className="text-right px-2.5 py-2.5">Manual Override</th>
                <th className="text-right px-2.5 py-2.5">Actual Used</th>
                <th className="text-right px-2.5 py-2.5">%</th>
                <th className="text-left px-3 py-2.5">Status</th>
                <th className="text-right px-2.5 py-2.5">Sales Plan</th>
                <th className="text-right px-2.5 py-2.5">Sales Actual (USD)</th>
                <th className="text-right px-2.5 py-2.5">Sales %</th>
                <th className="text-right px-2.5 py-2.5">Docs Sent</th>
                <th className="text-right px-2.5 py-2.5">Cumul. %</th>
                <th className="text-right px-3.5 py-2.5">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--line)]">
              {computed.monthRows.map((r) => {
                const edit = edits[r.plan.monthKey];
                const isDirty = Boolean(edit);
                const contVal =
                  edit !== undefined ? edit.manualActualContainers : r.plan.manualActualContainers;
                const salesVal =
                  edit !== undefined ? edit.manualActualSalesUsd : r.plan.manualActualSalesUsd;

                return (
                  <tr key={r.plan.monthKey} className="hover:bg-[var(--soft)] transition-colors">
                    <td className="px-3.5 py-2.5 font-bold text-[var(--fg)] whitespace-nowrap">
                      {r.plan.label}
                    </td>
                    <td className="px-2.5 py-2.5 text-right font-mono-nums text-[var(--muted)]">
                      {r.plan.planContainers.toFixed(2)}
                    </td>
                    <td className="px-2.5 py-2.5 text-right font-mono-nums text-[var(--muted)]">
                      {r.weeklyContainers ?? '—'}
                    </td>
                    <td className="px-2.5 py-2 text-right">
                      <input
                        type="number"
                        step="0.01"
                        value={contVal ?? ''}
                        onChange={(e) =>
                          handleEdit(r.plan, 'manualActualContainers', e.target.value)
                        }
                        placeholder="Auto"
                        className="w-20 px-2 py-1 text-right text-xs bg-[var(--bg)] border border-[var(--line2)] rounded-lg font-mono-nums focus:outline-none focus:border-[var(--brand)]"
                      />
                    </td>
                    <td className="px-2.5 py-2.5 text-right font-mono-nums font-bold text-[var(--fg)]">
                      {r.actualUsed ?? '—'}
                    </td>
                    <td className="px-2.5 py-2.5 text-right font-mono-nums">
                      {r.attainedPct !== null ? `${Math.round(r.attainedPct)}%` : '—'}
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap">
                      <StatusLabel status={r.status} />
                    </td>
                    <td className="px-2.5 py-2.5 text-right font-mono-nums text-[var(--muted)]">
                      {formatMoneyFull(r.plan.planSalesUsd)}
                    </td>
                    <td className="px-2.5 py-2 text-right">
                      <input
                        type="number"
                        value={salesVal ?? ''}
                        onChange={(e) =>
                          handleEdit(r.plan, 'manualActualSalesUsd', e.target.value)
                        }
                        placeholder="USD"
                        className="w-28 px-2 py-1 text-right text-xs bg-[var(--bg)] border border-[var(--line2)] rounded-lg font-mono-nums focus:outline-none focus:border-[var(--brand)]"
                      />
                    </td>
                    <td className="px-2.5 py-2.5 text-right font-mono-nums">
                      {r.salesPct !== null ? `${Math.round(r.salesPct)}%` : '—'}
                    </td>
                    <td className="px-2.5 py-2.5 text-right font-mono-nums">
                      {r.docsSent ?? '—'}
                    </td>
                    <td className="px-2.5 py-2.5 text-right font-mono-nums font-semibold text-[var(--fg)]">
                      {r.cumulativePct !== null ? `${Math.round(r.cumulativePct)}%` : '—'}
                    </td>
                    <td className="px-3.5 py-2 text-right whitespace-nowrap">
                      {isDirty ? (
                        <button
                          type="button"
                          onClick={() => handleSaveRow(r.plan)}
                          disabled={savingKey === r.plan.monthKey}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[var(--brand)] text-white text-xs font-bold hover:bg-[var(--brand-d)]"
                        >
                          <Save className="w-3 h-3" />
                          {savingKey === r.plan.monthKey ? '...' : 'Save'}
                        </button>
                      ) : savedKey === r.plan.monthKey ? (
                        <span className="inline-flex items-center gap-1 text-xs font-bold text-[var(--good)]">
                          <Check className="w-3.5 h-3.5" /> Saved
                        </span>
                      ) : (
                        <span className="text-[var(--faint)]">—</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="bg-[var(--soft)] border-t-2 border-[var(--line2)] font-bold text-[var(--fg)]">
                <td className="px-3.5 py-2.5">Total · Annual</td>
                <td className="px-2.5 py-2.5 text-right font-mono-nums">
                  {computed.annualPlanContainers.toFixed(2)}
                </td>
                <td className="px-2.5 py-2.5 text-right font-mono-nums text-[var(--muted)]">—</td>
                <td className="px-2.5 py-2.5 text-right font-mono-nums text-[var(--muted)]">—</td>
                <td className="px-2.5 py-2.5 text-right font-mono-nums">
                  {computed.fullYearActualContainers}
                </td>
                <td className="px-2.5 py-2.5 text-right font-mono-nums">
                  {Math.round(computed.fullYearProgressPct)}%
                </td>
                <td className="px-3 py-2.5">
                  <StatusLabel status={computed.ytdContainersStatus} />
                </td>
                <td className="px-2.5 py-2.5 text-right font-mono-nums">
                  {formatMoneyFull(computed.annualPlanSales)}
                </td>
                <td className="px-2.5 py-2.5 text-right font-mono-nums">
                  {formatMoneyFull(computed.ytdCompletedActualSales)}
                </td>
                <td className="px-2.5 py-2.5 text-right font-mono-nums">
                  {Math.round(computed.ytdSalesPct)}%
                </td>
                <td colSpan={3} className="px-3.5 py-2.5 text-right text-xs text-[var(--muted)] font-normal">
                  Annual plan 2026/27
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>

      {/* Quarter & Half Year Roll-Up */}
      <div className="bg-[var(--surface)] border border-[var(--line)] rounded-2xl overflow-hidden dbc-shadow">
        <div className="px-5 py-3.5 border-b border-[var(--line)]">
          <h3 className="text-sm font-extrabold text-[var(--fg)]">Quarter &amp; Half-Year Totals</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs border-collapse">
            <thead>
              <tr className="bg-[var(--soft)] border-b border-[var(--line)] font-bold text-[var(--muted)] uppercase tracking-[0.06em] text-[10.5px]">
                <th className="text-left px-4 py-2.5">Period</th>
                <th className="text-right px-4 py-2.5">Plan (containers)</th>
                <th className="text-right px-4 py-2.5">Actual</th>
                <th className="text-right px-4 py-2.5">% Attained</th>
                <th className="text-left px-4 py-2.5">Status</th>
                <th className="text-left px-4 py-2.5">Period End</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--line)]">
              {computed.periodRollups.map((p) => (
                <tr key={p.key} className="hover:bg-[var(--soft)]">
                  <td className="px-4 py-2.5 font-bold text-[var(--fg)]">{p.label}</td>
                  <td className="px-4 py-2.5 text-right font-mono-nums text-[var(--muted)]">
                    {p.plan.toFixed(2)}
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono-nums font-bold text-[var(--fg)]">
                    {p.actual ?? '—'}
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono-nums">
                    {p.pct !== null ? `${Math.round(p.pct)}%` : '—'}
                  </td>
                  <td className="px-4 py-2.5">
                    <StatusLabel status={p.status} />
                  </td>
                  <td className="px-4 py-2.5 text-[var(--muted)]">{p.lastMonth}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
