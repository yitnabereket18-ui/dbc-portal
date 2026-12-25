import React, { useMemo } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { WeeklyEntry } from '../types/logistics';
import { extractShipments } from '../utils/portalHelpers';

interface MilestoneProgressChartProps {
  weeks: WeeklyEntry[];
}

interface WeekStageDatum {
  weekLabel: string;
  weekNo: number;
  range: string;
  completed: number;
  pending: number;
  total: number;
}

export const MilestoneProgressChart: React.FC<MilestoneProgressChartProps> = ({ weeks }) => {
  const data = useMemo<WeekStageDatum[]>(() => {
    const shipments = extractShipments(weeks);
    const byWeek = new Map<number, { completed: number; pending: number; range: string }>();

    weeks.forEach((w) => {
      const hasActivity =
        w.shipments.length > 0 ||
        w.lastWeekClue.length > 0 ||
        w.vesselsLoaded.length > 0 ||
        w.docsToSend.length > 0 ||
        w.docsWaiting.icoAnnexQuality.length > 0 ||
        w.docsWaiting.originalBl.length > 0 ||
        w.docsWaiting.blCorrection.length > 0 ||
        w.docsWaiting.draftBl.length > 0;
      if (hasActivity) {
        byWeek.set(w.weekNo, { completed: 0, pending: 0, range: w.weekRange });
      }
    });

    shipments.forEach((s) => {
      const bucket = byWeek.get(s.weekNo) || {
        completed: 0,
        pending: 0,
        range: s.meetingDate || '',
      };
      // Completed stages: loaded on train, on vessel, docs sent to bank, or paid.
      // Pending stages: upcoming clues or waiting-to-load assignments.
      if (s.stage === 'loaded' || s.stage === 'vessel' || s.stage === 'sent' || s.stage === 'paid') {
        bucket.completed += 1;
      } else {
        bucket.pending += 1;
      }
      byWeek.set(s.weekNo, bucket);
    });

    return Array.from(byWeek.entries())
      .sort((a, b) => a[0] - b[0])
      .slice(-10)
      .map(([weekNo, b]) => ({
        weekNo,
        weekLabel: `Wk ${weekNo}`,
        range: b.range,
        completed: b.completed,
        pending: b.pending,
        total: b.completed + b.pending,
      }));
  }, [weeks]);

  const totals = useMemo(() => {
    return data.reduce(
      (acc, d) => ({
        completed: acc.completed + d.completed,
        pending: acc.pending + d.pending,
      }),
      { completed: 0, pending: 0 }
    );
  }, [data]);

  if (data.length === 0) {
    return (
      <div className="py-10 text-center rounded-xl border border-dashed border-[var(--line)] bg-[var(--bg)]">
        <b className="block text-sm text-[var(--fg)] mb-0.5">No weekly milestone data yet</b>
        <span className="text-xs text-[var(--muted)]">
          Add shipments or clues in a weekly meeting to chart progress week over week.
        </span>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-3 text-[var(--muted)]">
          <span>
            Completed stages (Loaded / Vessel / Sent / Paid):{' '}
            <strong className="font-mono-nums text-[var(--brand-fg)]">{totals.completed}</strong>
          </span>
          <span>
            Pending stages (Upcoming / Assigned):{' '}
            <strong className="font-mono-nums text-[var(--warn)]">{totals.pending}</strong>
          </span>
        </div>
        <span className="text-[11px] font-semibold text-[var(--faint)]">
          Last {data.length} active weeks
        </span>
      </div>

      <div className="w-full h-[250px] min-w-0">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 8, right: 12, left: -12, bottom: 2 }} barGap={4}>
            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--line)" />
            <XAxis
              dataKey="weekLabel"
              tick={{ fill: 'var(--muted)', fontSize: 11, fontWeight: 600 }}
              axisLine={{ stroke: 'var(--line2)' }}
              tickLine={false}
            />
            <YAxis
              allowDecimals={false}
              tick={{ fill: 'var(--faint)', fontSize: 11 }}
              axisLine={false}
              tickLine={false}
            />
            <Tooltip
              cursor={{ fill: 'var(--soft)' }}
              contentStyle={{
                backgroundColor: 'var(--surface)',
                borderColor: 'var(--line2)',
                borderRadius: 12,
                fontSize: 12,
                color: 'var(--fg)',
                boxShadow: '0 8px 24px rgba(0,0,0,0.08)',
              }}
              labelFormatter={(label, payload) => {
                const row = payload?.[0]?.payload as WeekStageDatum | undefined;
                return row?.range ? `${label} (${row.range})` : String(label);
              }}
            />
            <Legend
              wrapperStyle={{ fontSize: 12, paddingTop: 6 }}
              iconType="circle"
            />
            <Bar
              dataKey="completed"
              name="Completed stages"
              stackId="stages"
              fill="var(--brand)"
              radius={[0, 0, 4, 4]}
              maxBarSize={42}
            />
            <Bar
              dataKey="pending"
              name="Pending stages"
              stackId="stages"
              fill="var(--warn)"
              radius={[5, 5, 0, 0]}
              maxBarSize={42}
            />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
};
