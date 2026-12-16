import React, { useState } from 'react';
import { BarChart3 } from 'lucide-react';
import { MonthlyPlan, PeriodReview, WeeklyEntry } from '../types/logistics';
import { DashboardComputation } from '../utils/calculations';
import { MonthlyView } from './MonthlyView';
import { PageHeader, StatTile } from './PortalPrimitives';
import { ReviewsView } from './ReviewsView';
import { StaggerView } from './StaggerView';
import { StatusLabel } from './StatusText';
import { WeeklyLogView } from './WeeklyLogView';

interface PlanTargetsViewProps {
  computed: DashboardComputation;
  months: MonthlyPlan[];
  weeks: WeeklyEntry[];
  reviews: PeriodReview[];
  onSaveMonth: (month: MonthlyPlan) => Promise<void> | void;
  onSaveReview: (review: PeriodReview) => Promise<void> | void;
  onExportReviewsPdf: (focusReviewKey?: PeriodReview['reviewKey']) => void;
  onOpenWeek: (weekId: string) => void;
}

type PlanTab = 'months' | 'stagger' | 'reviews' | 'weekly-log';

export const PlanTargetsView: React.FC<PlanTargetsViewProps> = ({
  computed,
  months,
  weeks,
  reviews,
  onSaveMonth,
  onSaveReview,
  onExportReviewsPdf,
  onOpenWeek,
}) => {
  const [tab, setTab] = useState<PlanTab>('months');

  return (
    <div className="space-y-4">
      <PageHeader
        icon={<BarChart3 className="w-3.5 h-3.5" />}
        eyebrow="Annual plan 2026/27"
        title="Plan & targets"
        subtitle="Containers and sales against the annual plan, Jul 08, 2026 to Jul 08, 2027."
      />

      {/* Sub-view chip tabs */}
      <div className="flex flex-wrap gap-1.5">
        {(
          [
            ['months', 'Month by month'],
            ['stagger', 'Stagger forecast'],
            ['reviews', 'Quarter and half-year reviews'],
            ['weekly-log', 'Full-year weekly log'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`px-3.5 py-1.5 rounded-full text-xs font-bold border transition-colors ${
              tab === id
                ? 'bg-[var(--brand)] border-[var(--brand)] text-white'
                : 'bg-[var(--surface)] border-[var(--line2)] text-[var(--muted)] hover:border-[var(--brand)] hover:text-[var(--fg)]'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === 'months' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
            {computed.periodRollups.map((r) => (
              <StatTile
                key={r.key}
                icon={<BarChart3 className="w-4 h-4" />}
                value={r.actual !== null ? r.actual.toLocaleString('en-US') : '–'}
                label={r.label}
                sub={`of ${r.plan.toFixed(1)} planned${
                  r.pct !== null ? ` · ${Math.round(r.pct)}%` : ''
                }`}
                pill={<StatusLabel status={r.status} />}
              />
            ))}
          </div>
          <MonthlyView computed={computed} onSaveMonth={onSaveMonth} />
        </div>
      )}

      {tab === 'stagger' && (
        <StaggerView
          months={months}
          weeks={weeks}
          monthRows={computed.monthRows}
          onSaveMonth={onSaveMonth}
        />
      )}

      {tab === 'reviews' && (
        <ReviewsView
          reviews={reviews}
          rollups={computed.periodRollups}
          onSaveReview={onSaveReview}
          onExportReviewsPdf={onExportReviewsPdf}
        />
      )}

      {tab === 'weekly-log' && (
        <WeeklyLogView weekSummaries={computed.weekSummaries} onOpenWeek={onOpenWeek} />
      )}
    </div>
  );
};
