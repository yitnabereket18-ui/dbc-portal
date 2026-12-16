import React, { useMemo, useState } from 'react';
import { Download, Search } from 'lucide-react';
import { ComputedWeekSummary } from '../types/logistics';
import {
  exportWeeklyLogCsv,
  formatMoneyFull,
  weekHasAnyData,
} from '../utils/calculations';
import { StatusLabel } from './StatusText';

interface WeeklyLogViewProps {
  weekSummaries: ComputedWeekSummary[];
  onOpenWeek: (weekId: string) => void;
}

export const WeeklyLogView: React.FC<WeeklyLogViewProps> = ({
  weekSummaries,
  onOpenWeek,
}) => {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'ON TRACK' | 'AT RISK' | 'BEHIND'>('ALL');
  const [monthFilter, setMonthFilter] = useState<string>('ALL');

  const monthOptions = useMemo(() => {
    const seen = new Map<string, string>();
    for (const ws of weekSummaries) {
      if (!seen.has(ws.week.monthKey)) {
        seen.set(ws.week.monthKey, ws.monthLabel);
      }
    }
    return Array.from(seen.entries());
  }, [weekSummaries]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return weekSummaries.filter((ws) => {
      if (monthFilter !== 'ALL' && ws.week.monthKey !== monthFilter) return false;
      if (statusFilter === 'ACTIVE' && !weekHasAnyData(ws.week)) return false;
      if (
        (statusFilter === 'ON TRACK' || statusFilter === 'AT RISK' || statusFilter === 'BEHIND') &&
        ws.status !== statusFilter
      ) {
        return false;
      }
      if (!q) return true;
      const haystack = [
        `wk ${ws.week.weekNo}`,
        ws.week.meetingDate,
        ws.week.weekRange,
        ws.monthLabel,
        ws.keyIssue,
        ws.keyAction,
        ...ws.week.shipments.map((s) => `${s.contractNo} ${s.buyer}`),
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [weekSummaries, search, statusFilter, monthFilter]);

  const activeCount = useMemo(
    () => weekSummaries.filter((ws) => weekHasAnyData(ws.week)).length,
    [weekSummaries]
  );

  return (
    <div className="space-y-4">
      {/* Filters & Export */}
      <div className="bg-[var(--surface)] border border-[var(--line)] rounded-2xl p-4 dbc-shadow flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 flex-1">
          <div className="relative flex-1 min-w-[200px] max-w-sm">
            <Search className="w-4 h-4 text-[var(--faint)] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search contract, buyer, week, or issue..."
              className="w-full pl-9 pr-3 py-2 text-xs bg-[var(--bg)] border border-[var(--line2)] rounded-[10px] focus:outline-none focus:border-[var(--brand)]"
            />
          </div>

          <select
            value={monthFilter}
            onChange={(e) => setMonthFilter(e.target.value)}
            className="px-3 py-2 text-xs bg-[var(--bg)] border border-[var(--line2)] rounded-[10px] text-[var(--fg)] font-semibold focus:outline-none focus:border-[var(--brand)]"
          >
            <option value="ALL">All 12 Months</option>
            {monthOptions.map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>

          <div className="flex items-center border border-[var(--line2)] rounded-[10px] overflow-hidden bg-[var(--bg)]">
            {(['ALL', 'ACTIVE', 'ON TRACK', 'AT RISK', 'BEHIND'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setStatusFilter(tab)}
                className={`px-2.5 py-1.5 text-xs font-bold whitespace-nowrap transition-colors ${
                  statusFilter === tab
                    ? 'bg-[var(--brand)] text-white'
                    : 'text-[var(--muted)] hover:bg-[var(--brand-t)]'
                }`}
              >
                {tab === 'ALL' ? `All ${weekSummaries.length}` : tab === 'ACTIVE' ? `Has Data (${activeCount})` : tab}
              </button>
            ))}
          </div>
        </div>

        <button
          type="button"
          onClick={() => exportWeeklyLogCsv(filtered)}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-[10px] bg-[var(--brand)] text-white text-xs font-bold hover:bg-[var(--brand-d)] whitespace-nowrap shrink-0 self-start lg:self-auto"
        >
          <Download className="w-3.5 h-3.5" />
          Export CSV ({filtered.length} rows)
        </button>
      </div>

      {/* Master Log Table */}
      <div className="bg-[var(--surface)] border border-[var(--line)] rounded-2xl overflow-hidden dbc-shadow">
        <div className="overflow-x-auto">
          <table className="w-full text-xs border-collapse">
            <thead>
              <tr className="bg-[var(--soft)] border-b border-[var(--line)] font-bold text-[var(--muted)] uppercase tracking-[0.06em] text-[10.5px]">
                <th className="text-left px-3 py-2.5 whitespace-nowrap">Meeting (Mon)</th>
                <th className="text-right px-2.5 py-2.5">Wk</th>
                <th className="text-left px-3 py-2.5 whitespace-nowrap">Range</th>
                <th className="text-left px-3 py-2.5">Month</th>
                <th className="text-right px-2.5 py-2.5">Pace</th>
                <th className="text-right px-2.5 py-2.5">Loaded</th>
                <th className="text-right px-2.5 py-2.5">%</th>
                <th className="text-left px-3 py-2.5">Status</th>
                <th className="text-right px-2.5 py-2.5">Sent</th>
                <th className="text-right px-2.5 py-2.5">Waiting</th>
                <th className="text-right px-3 py-2.5">Paid (USD)</th>
                <th className="text-right px-3 py-2.5">Overdue (USD)</th>
                <th className="text-right px-3 py-2.5">Cost (Birr)</th>
                <th className="text-left px-3 py-2.5 min-w-[180px]">Key Issue &amp; Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--line)]">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={14} className="px-4 py-8 text-center text-[var(--muted)]">
                    No weeks match your current filter.
                  </td>
                </tr>
              ) : (
                filtered.map((ws) => {
                  const hasData = weekHasAnyData(ws.week);
                  return (
                    <tr
                      key={ws.week.id}
                      onClick={() => onOpenWeek(ws.week.id)}
                      className={`cursor-pointer transition-colors ${
                        hasData
                          ? 'bg-[var(--surface)] hover:bg-[var(--soft)]'
                          : 'bg-[var(--bg)] hover:bg-[var(--soft)] text-[var(--faint)]'
                      }`}
                    >
                      <td className="px-3 py-2.5 font-semibold text-[var(--fg)] whitespace-nowrap font-mono-nums">
                        {ws.week.meetingDate}
                      </td>
                      <td className="px-2.5 py-2.5 text-right font-mono-nums font-bold text-[var(--brand-fg)]">
                        {ws.week.weekNo}
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap font-mono-nums">
                        {ws.week.weekRange}
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap">{ws.monthLabel}</td>
                      <td className="px-2.5 py-2.5 text-right font-mono-nums">
                        {ws.planPace.toFixed(1)}
                      </td>
                      <td className="px-2.5 py-2.5 text-right font-mono-nums font-bold text-[var(--fg)]">
                        {ws.containersLoaded ?? '—'}
                      </td>
                      <td className="px-2.5 py-2.5 text-right font-mono-nums">
                        {ws.pctOfPace !== null ? `${Math.round(ws.pctOfPace)}%` : '—'}
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        <StatusLabel status={ws.status} />
                      </td>
                      <td className="px-2.5 py-2.5 text-right font-mono-nums">
                        {ws.docsSentCount ?? '—'}
                      </td>
                      <td className="px-2.5 py-2.5 text-right font-mono-nums">
                        {ws.docsWaitingCount ?? '—'}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono-nums">
                        {ws.paidTotal !== null ? formatMoneyFull(ws.paidTotal) : '—'}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono-nums text-[var(--bad)] font-semibold">
                        {ws.overdueTotal !== null ? formatMoneyFull(ws.overdueTotal) : '—'}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono-nums">
                        {ws.costTotal !== null ? formatMoneyFull(ws.costTotal, '') : '—'}
                      </td>
                      <td className="px-3 py-2.5">
                        {ws.keyIssue ? (
                          <div className="line-clamp-2">
                            <span className="font-semibold text-[var(--fg)]">{ws.keyIssue}</span>
                            {ws.keyAction ? ` → ${ws.keyAction}` : ''}
                          </div>
                        ) : (
                          '—'
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
