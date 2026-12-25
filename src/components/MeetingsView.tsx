import React, { useMemo, useState } from 'react';
import { ArrowLeft, CalendarDays, Check, Copy, Download, FileSpreadsheet } from 'lucide-react';
import {
  CommentTopicTag,
  MonthlyPlan,
  WeekComment,
  WeeklyEntry,
} from '../types/logistics';
import { DashboardComputation } from '../utils/calculations';
import {
  exportWeeklySummaryCsv,
  formatWeeklyMinutesWhatsApp,
  parseMeetingIso,
  todayIso,
} from '../utils/portalHelpers';
import { PageHeader } from './PortalPrimitives';
import { StatusLabel } from './StatusText';
import { WeeklyWorkspaceView } from './WeeklyWorkspaceView';

interface MeetingsViewProps {
  computed: DashboardComputation;
  months: MonthlyPlan[];
  weeks: WeeklyEntry[];
  selectedWeekId: string;
  editorOpen: boolean;
  onSelectWeek: (weekId: string) => void;
  onSetEditorOpen: (open: boolean) => void;
  activeOfficerName: string;
  onSaveWeek: (week: WeeklyEntry, auditSummary?: string) => Promise<void> | void;
  onSaveMonth: (month: MonthlyPlan) => Promise<void> | void;
  onTrackThreshold: number;
  atRiskThreshold: number;
  comments: WeekComment[];
  isCloudMode: boolean;
  isSupervisor: boolean;
  currentUserUid: string | null;
  onAddComment: (input: {
    weekId: string;
    authorName: string;
    authorRole: string;
    tag: CommentTopicTag;
    message: string;
  }) => Promise<void> | void;
  onToggleCommentResolved: (comment: WeekComment) => Promise<void> | void;
  onDeleteComment: (commentId: string) => Promise<void> | void;
  customBanks?: string[];
  customLogisticsStatuses?: string[];
  onAddCustomBank?: (name: string) => Promise<void> | void;
  onAddCustomLogisticsStatus?: (status: string) => Promise<void> | void;
  onOpenActions?: () => void;
}

export const MeetingsView: React.FC<MeetingsViewProps> = ({
  computed,
  months,
  weeks,
  selectedWeekId,
  editorOpen,
  onSelectWeek,
  onSetEditorOpen,
  activeOfficerName,
  onSaveWeek,
  onSaveMonth,
  onTrackThreshold,
  atRiskThreshold,
  comments,
  isCloudMode,
  isSupervisor,
  currentUserUid,
  onAddComment,
  onToggleCommentResolved,
  onDeleteComment,
  customBanks,
  customLogisticsStatuses,
  onAddCustomBank,
  onAddCustomLogisticsStatus,
  onOpenActions,
}) => {
  const defaultMonth =
    computed.latestActiveWeek?.week.monthKey || computed.currentMonthRow.plan.monthKey || 'dec-26';
  const [selectedMonthKey, setSelectedMonthKey] = useState<string>(defaultMonth);
  const [copiedWeekId, setCopiedWeekId] = useState<string | null>(null);
  const today = todayIso();

  const sortedMonths = useMemo(() => [...months].sort((a, b) => a.order - b.order), [months]);
  const monthWeeks = useMemo(
    () =>
      computed.weekSummaries.filter((ws) => ws.week.monthKey === selectedMonthKey),
    [computed.weekSummaries, selectedMonthKey]
  );

  const handleQuickWhatsApp = async (ws: (typeof monthWeeks)[number]) => {
    const text = formatWeeklyMinutesWhatsApp({
      week: ws.week,
      monthLabel: ws.monthLabel,
      summary: ws,
    });
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    setCopiedWeekId(ws.week.id);
    setTimeout(() => setCopiedWeekId(null), 2000);
  };

  if (editorOpen) {
    return (
      <div className="space-y-4">
        <button
          type="button"
          onClick={() => onSetEditorOpen(false)}
          className="inline-flex items-center gap-1.5 text-xs font-bold text-[var(--muted)] hover:text-[var(--brand-fg)]"
        >
          <ArrowLeft className="w-4 h-4" />
          All meetings
        </button>

        <WeeklyWorkspaceView
          computed={computed}
          months={months}
          weeks={weeks}
          selectedWeekId={selectedWeekId}
          onSelectWeek={onSelectWeek}
          activeOfficerName={activeOfficerName}
          onSaveWeek={onSaveWeek}
          onSaveMonth={onSaveMonth}
          onTrackThreshold={onTrackThreshold}
          atRiskThreshold={atRiskThreshold}
          comments={comments}
          isCloudMode={isCloudMode}
          isSupervisor={isSupervisor}
          currentUserUid={currentUserUid}
          onAddComment={onAddComment}
          onToggleCommentResolved={onToggleCommentResolved}
          onDeleteComment={onDeleteComment}
          customBanks={customBanks}
          customLogisticsStatuses={customLogisticsStatuses}
          onAddCustomBank={onAddCustomBank}
          onAddCustomLogisticsStatus={onAddCustomLogisticsStatus}
          onOpenActions={onOpenActions}
        />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <PageHeader
        icon={<CalendarDays className="w-3.5 h-3.5" />}
        eyebrow="Monday meetings"
        title="Meetings"
        subtitle="One minute per Monday. Open a week to fill it in, export PDF/CSV summaries, or copy for WhatsApp."
        actions={
          <button
            type="button"
            onClick={() => exportWeeklySummaryCsv({ computed })}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-[10px] border border-[var(--line2)] bg-[var(--surface)] text-xs font-bold text-[var(--fg)] hover:bg-[var(--soft)] whitespace-nowrap"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-[var(--good)]" />
            Export Weekly CSV
          </button>
        }
      />

      {/* Month Chip Tabs */}
      <div className="flex flex-wrap gap-1.5" role="tablist">
        {sortedMonths.map((m) => {
          const active = m.monthKey === selectedMonthKey;
          return (
            <button
              key={m.monthKey}
              type="button"
              onClick={() => setSelectedMonthKey(m.monthKey)}
              className={`px-3.5 py-1.5 rounded-full text-xs font-bold border transition-colors ${
                active
                  ? 'bg-[var(--brand)] border-[var(--brand)] text-white'
                  : 'bg-[var(--surface)] border-[var(--line2)] text-[var(--muted)] hover:border-[var(--brand)] hover:text-[var(--fg)]'
              }`}
            >
              {m.shortLabel}
            </button>
          );
        })}
      </div>

      {/* Week Card Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5 pt-1">
        {monthWeeks.map((ws) => {
          const w = ws.week;
          const hasMinute =
            Boolean(w.minuteTaker) ||
            w.planVsActual.length > 0 ||
            w.discussions.length > 0 ||
            w.nextWeekPlan.length > 0 ||
            w.challenges.length > 0;
          const iso = parseMeetingIso(w.meetingDate);
          const isFuture = iso ? iso > today : false;
          const weekCommentsCount = comments.filter(
            (c) => c.weekId === w.id && !c.resolved
          ).length;

          return (
            <div
              key={w.id}
              className="flex flex-col justify-between gap-2.5 p-4 bg-[var(--surface)] border border-[var(--line)] rounded-[14px] dbc-shadow hover:border-[var(--brand)] transition-colors"
            >
              <button
                type="button"
                onClick={() => {
                  onSelectWeek(w.id);
                  onSetEditorOpen(true);
                }}
                className="text-left flex flex-col gap-2.5 cursor-pointer"
              >
                <div>
                  <b className="block text-base font-extrabold text-[var(--fg)]">Week {w.weekNo}</b>
                  <small className="block text-xs text-[var(--muted)]">Reviews {w.weekRange}</small>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  <StatusLabel status={w.meetingDate} tone="neutral" />
                  {hasMinute ? (
                    <StatusLabel status="Minute taken" tone="good" />
                  ) : isFuture ? (
                    <StatusLabel status="Upcoming" tone="info" />
                  ) : (
                    <StatusLabel status="Not started" tone="warn" />
                  )}
                  {weekCommentsCount > 0 && (
                    <StatusLabel status={`${weekCommentsCount} chat`} tone="info" />
                  )}
                </div>

                <small className="text-xs text-[var(--muted)] font-mono-nums">
                  {ws.containersLoaded
                    ? `${ws.containersLoaded} containers loaded · pace ${ws.planPace.toFixed(1)} a week`
                    : `Pace ${ws.planPace.toFixed(1)} containers a week`}
                </small>

                {ws.status && (
                  <div>
                    <StatusLabel status={ws.status} />
                  </div>
                )}
              </button>

              <div className="pt-2.5 border-t border-[var(--line)] flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={async () => {
                    const { exportWeeklyShipmentAndDocsExcel } = await import('../utils/excelExport');
                    await exportWeeklyShipmentAndDocsExcel({
                      week: w,
                      monthLabel: ws.monthLabel,
                      preparedBy: activeOfficerName,
                      planPace: ws.planPace,
                    });
                  }}
                  title={`Download Week ${w.weekNo} shipments and documentation log (.xlsx)`}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[var(--line2)] bg-[var(--bg)] text-[11px] font-bold text-[var(--fg)] hover:bg-[var(--soft)]"
                >
                  <FileSpreadsheet className="w-3 h-3 text-[var(--good)]" />
                  Excel
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    const { exportWeeklyMinutesPdf } = await import('../utils/pdfExport');
                    exportWeeklyMinutesPdf({
                      week: w,
                      monthLabel: ws.monthLabel,
                      summary: ws,
                    });
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[var(--line2)] bg-[var(--bg)] text-[11px] font-bold text-[var(--fg)] hover:bg-[var(--soft)]"
                >
                  <Download className="w-3 h-3 text-[var(--brand-fg)]" />
                  Minutes PDF
                </button>
                <button
                  type="button"
                  onClick={() => handleQuickWhatsApp(ws)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[var(--line2)] bg-[var(--bg)] text-[11px] font-bold text-[var(--fg)] hover:bg-[var(--soft)]"
                >
                  {copiedWeekId === w.id ? (
                    <Check className="w-3 h-3 text-[var(--good)]" />
                  ) : (
                    <Copy className="w-3 h-3 text-[var(--brand-fg)]" />
                  )}
                  {copiedWeekId === w.id ? 'Copied' : 'WhatsApp'}
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
