import React, { useRef, useState } from 'react';
import { BarChart3, FileSpreadsheet, Upload } from 'lucide-react';
import { MonthlyPlan, PeriodReview, WeeklyEntry } from '../types/logistics';
import { DashboardComputation, formatMoneyFull } from '../utils/calculations';
import {
  ImportedMonthlyActualCandidate,
  parseMonthlyActualsFromExcelFile,
} from '../utils/excelExport';
import { MonthlyView } from './MonthlyView';
import { ModalDialog, PageHeader, StatTile } from './PortalPrimitives';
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
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [matchedRows, setMatchedRows] = useState<ImportedMonthlyActualCandidate[]>([]);
  const [unmatchedLabels, setUnmatchedLabels] = useState<string[]>([]);
  const [importingBusy, setImportingBusy] = useState(false);

  const handlePickActualsFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const parsed = await parseMonthlyActualsFromExcelFile(file, months);
      setMatchedRows(parsed.matched);
      setUnmatchedLabels(parsed.unmatched);
      setImportModalOpen(true);
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleApplyActualsImport = async () => {
    if (matchedRows.length === 0) return;
    setImportingBusy(true);
    try {
      for (const item of matchedRows) {
        const existing = months.find((m) => m.monthKey === item.monthKey);
        if (!existing) continue;
        await onSaveMonth({
          ...existing,
          manualActualContainers:
            item.actualContainers !== null
              ? item.actualContainers
              : existing.manualActualContainers,
          manualActualSalesUsd:
            item.actualSalesUsd !== null
              ? item.actualSalesUsd
              : existing.manualActualSalesUsd,
        });
      }
      setImportModalOpen(false);
      setMatchedRows([]);
    } finally {
      setImportingBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <PageHeader
        icon={<BarChart3 className="w-3.5 h-3.5" />}
        eyebrow="Annual plan 2026/27"
        title="Plan & targets"
        subtitle="Containers and sales against the annual plan, Jul 08, 2026 to Jul 08, 2027."
        actions={
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[10px] border border-[var(--line2)] bg-[var(--surface)] text-xs font-bold text-[var(--fg)] hover:bg-[var(--soft)]"
            >
              <Upload className="w-3.5 h-3.5 text-[var(--brand-fg)]" />
              Import Actuals (Excel)
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".xlsx,.xls,.csv"
              onChange={handlePickActualsFile}
              className="hidden"
            />
          </div>
        }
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

      {importModalOpen && (
        <ModalDialog
          icon={<FileSpreadsheet className="w-4 h-4" />}
          title="Import monthly actuals from Excel"
          subtitle={`${matchedRows.length} month rows matched`}
          saveLabel={importingBusy ? 'Applying...' : `Update ${matchedRows.length} Months`}
          onClose={() => {
            setImportModalOpen(false);
            setMatchedRows([]);
          }}
          onSave={handleApplyActualsImport}
        >
          <div className="space-y-3">
            {unmatchedLabels.length > 0 && (
              <div className="px-3 py-2 rounded-lg bg-[var(--warn-bg)] text-[var(--warn)] text-xs font-semibold">
                Skipped unrecognized rows: {unmatchedLabels.join(', ')}
              </div>
            )}
            <div className="max-h-64 overflow-y-auto border border-[var(--line)] rounded-xl">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="bg-[var(--soft)] border-b border-[var(--line)] text-left text-[10px] uppercase text-[var(--muted)]">
                    <th className="px-3 py-2">Month</th>
                    <th className="px-3 py-2 text-right">Imported Containers</th>
                    <th className="px-3 py-2 text-right">Imported Sales (USD)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--line)]">
                  {matchedRows.map((m) => (
                    <tr key={m.monthKey}>
                      <td className="px-3 py-2 font-bold">{m.monthLabel}</td>
                      <td className="px-3 py-2 text-right font-mono-nums">
                        {m.actualContainers !== null ? m.actualContainers : 'Unchanged'}
                      </td>
                      <td className="px-3 py-2 text-right font-mono-nums">
                        {m.actualSalesUsd !== null ? formatMoneyFull(m.actualSalesUsd) : 'Unchanged'}
                      </td>
                    </tr>
                  ))}
                  {matchedRows.length === 0 && (
                    <tr>
                      <td colSpan={3} className="px-3 py-6 text-center text-[var(--muted)]">
                        No matching monthly actual columns found. Include columns named &ldquo;Month&rdquo;, &ldquo;Actual Containers&rdquo;, and/or &ldquo;Actual Value (USD)&rdquo;.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </ModalDialog>
      )}
    </div>
  );
};
