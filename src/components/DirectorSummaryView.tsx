import React, { useState } from 'react';
import {
  AlertTriangle,
  Box,
  CalendarDays,
  CheckCircle2,
  Coins,
  Crown,
  Download,
  FileCode2,
  Lock,
  MessageSquare,
  Moon,
  Printer,
  Sun,
  TrendingUp,
} from 'lucide-react';
import { DashboardComputation, formatMoneyM } from '../utils/calculations';
import { computeWeeklyDeltas, formatCompactUsd } from '../utils/portalHelpers';
import {
  CommentTopicTag,
  PeriodReview,
  WeekComment,
  WorkspaceConfig,
} from '../types/logistics';
import { useCountUp } from '../utils/useCountUp';
import { CumulativeContainersChart, MonthlyContainersChart } from './Charts';
import { ModalDialog, PageHeader, StatTile } from './PortalPrimitives';
import { StatusLabel } from './StatusText';
import { WeekChatSidebar } from './WeekChatSidebar';

interface DirectorSummaryViewProps {
  workspace: WorkspaceConfig;
  computed: DashboardComputation;
  reviews: PeriodReview[];
  isLockedExecutive?: boolean;
  comments: WeekComment[];
  activeOfficerName: string;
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
  onExportPdf: () => void;
  onExportHtml: () => void;
  onOpenWeekChat?: (weekId: string) => void;
  onSwitchToTeamView?: () => void;
}

export const DirectorSummaryView: React.FC<DirectorSummaryViewProps> = ({
  workspace,
  computed,
  reviews,
  isLockedExecutive = false,
  comments,
  activeOfficerName,
  isCloudMode,
  isSupervisor,
  currentUserUid,
  onAddComment,
  onToggleCommentResolved,
  onDeleteComment,
  onExportPdf,
  onExportHtml,
  onOpenWeekChat,
  onSwitchToTeamView,
}) => {
  const [execChatOpen, setExecChatOpen] = useState(false);
  const [presentationMode, setPresentationMode] = useState<'auto' | 'light' | 'dark'>('auto');
  const latestWeek = computed.latestActiveWeek;
  const minuteWeek = computed.latestMinuteWeek;
  const payWeek = computed.latestPaymentWeek;

  const sortedSummaries = [...computed.weekSummaries].sort((a, b) => a.week.order - b.week.order);
  const latestIdx = latestWeek
    ? sortedSummaries.findIndex((ws) => ws.week.id === latestWeek.week.id)
    : -1;
  const previousActiveWeek =
    latestIdx > 0 ? sortedSummaries[latestIdx - 1] : null;
  const weeklyDeltas = computeWeeklyDeltas(latestWeek, previousActiveWeek);

  const animFullYearPct = useCountUp(computed.fullYearProgressPct);
  const animYtdCont = useCountUp(computed.ytdCompletedActualContainers);
  const animYtdSales = useCountUp(computed.ytdCompletedActualSales);

  const activeEscalations = computed.weekSummaries
    .filter((ws) => ws.week.escalations.some((e) => e.decision.trim() !== ''))
    .reverse()
    .flatMap((ws) =>
      ws.week.escalations
        .filter((e) => e.decision.trim() !== '')
        .map((e, idx) => ({
          key: `${ws.week.id}-${idx}`,
          weekNo: ws.week.weekNo,
          meetingDate: ws.week.meetingDate,
          ...e,
        }))
    )
    .slice(0, 6);

  const openIssuesCount = computed.totalOpenActions;
  const populatedReviews = [...reviews]
    .sort((a, b) => a.order - b.order)
    .filter((r) => r.summary.trim() !== '');

  const remainingContainers = Math.max(
    0,
    computed.annualPlanContainers - computed.fullYearActualContainers
  );

  const modeClass =
    presentationMode === 'light'
      ? 'dbc-tv-light rounded-2xl p-4 sm:p-5 bg-[var(--bg)] border border-[var(--line)]'
      : presentationMode === 'dark'
      ? 'dbc-tv-dark rounded-2xl p-4 sm:p-5 bg-[var(--bg)] border border-[var(--line)]'
      : '';

  const formatSigned = (n: number, suffix = '') =>
    n > 0 ? `+${n}${suffix}` : n < 0 ? `${n}${suffix}` : `0${suffix}`;

  const deltaColor = (delta: number, higherIsGood: boolean) => {
    if (delta === 0) return 'text-[var(--muted)] bg-[var(--soft)]';
    const good = higherIsGood ? delta > 0 : delta < 0;
    return good
      ? 'text-[var(--good)] bg-[var(--good-bg)]'
      : 'text-[var(--bad)] bg-[var(--bad-bg)]';
  };

  return (
    <div className={`space-y-5 dbc-print-surface ${modeClass}`}>
      <PageHeader
        icon={<Crown className="w-3.5 h-3.5" />}
        eyebrow="Top management · Coffee Director (Kirubel)"
        title="Daye Bensa Export & Logistics Brief"
        subtitle={`${workspace.fiscalYear} · Target ${computed.annualPlanContainers.toFixed(
          2
        )} containers & ${formatMoneyM(computed.annualPlanSales)} sales · Updated through ${
          latestWeek ? `Wk ${latestWeek.week.weekNo} (${latestWeek.week.meetingDate})` : 'current period'
        }`}
        actions={
          <div className="flex flex-wrap items-center gap-2 no-print">
            {isLockedExecutive && (
              <span className="inline-flex items-center gap-1.5 px-3 py-2 rounded-[10px] bg-[var(--brand-t)] border border-[var(--brand-t2)] text-[var(--brand-fg)] text-xs font-bold">
                <Lock className="w-3.5 h-3.5" />
                Executive-Only View
              </span>
            )}
            <div
              className="inline-flex items-center border border-[var(--line2)] rounded-[10px] overflow-hidden bg-[var(--surface)]"
              role="group"
              aria-label="Presentation theme"
            >
              <button
                type="button"
                onClick={() => setPresentationMode((m) => (m === 'light' ? 'auto' : 'light'))}
                title="Light presentation mode"
                className={`inline-flex items-center gap-1 px-2.5 py-2 text-xs font-bold ${
                  presentationMode === 'light'
                    ? 'bg-[var(--brand)] text-white'
                    : 'text-[var(--muted)] hover:text-[var(--fg)]'
                }`}
              >
                <Sun className="w-3.5 h-3.5" />
                Light
              </button>
              <button
                type="button"
                onClick={() => setPresentationMode((m) => (m === 'dark' ? 'auto' : 'dark'))}
                title="Dark presentation mode"
                className={`inline-flex items-center gap-1 px-2.5 py-2 text-xs font-bold ${
                  presentationMode === 'dark'
                    ? 'bg-[var(--brand)] text-white'
                    : 'text-[var(--muted)] hover:text-[var(--fg)]'
                }`}
              >
                <Moon className="w-3.5 h-3.5" />
                Dark
              </button>
            </div>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-[10px] border border-[var(--line2)] bg-[var(--surface)] text-xs font-bold text-[var(--fg)] hover:bg-[var(--soft)]"
            >
              <Printer className="w-3.5 h-3.5 text-[var(--brand-fg)]" />
              Print
            </button>
            {latestWeek && (
              <button
                type="button"
                onClick={() => {
                  if (isLockedExecutive || !onOpenWeekChat) {
                    setExecChatOpen(true);
                  } else {
                    onOpenWeekChat(latestWeek.week.id);
                  }
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-[10px] border border-[var(--line2)] bg-[var(--surface)] text-xs font-bold text-[var(--fg)] hover:bg-[var(--soft)]"
              >
                <MessageSquare className="w-3.5 h-3.5 text-[var(--brand-fg)]" />
                Wk {latestWeek.week.weekNo} Chat
              </button>
            )}
            {!isLockedExecutive && onSwitchToTeamView && (
              <button
                type="button"
                onClick={onSwitchToTeamView}
                className="px-3 py-2 rounded-[10px] border border-[var(--line2)] bg-[var(--surface)] text-xs font-bold text-[var(--fg)] hover:bg-[var(--soft)]"
              >
                Team Home
              </button>
            )}
            <button
              type="button"
              onClick={onExportHtml}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-[10px] border border-[var(--line2)] bg-[var(--surface)] text-xs font-bold text-[var(--fg)] hover:bg-[var(--soft)]"
            >
              <FileCode2 className="w-3.5 h-3.5" />
              HTML
            </button>
            <button
              type="button"
              onClick={onExportPdf}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-[10px] bg-[var(--brand)] text-white text-xs font-bold hover:bg-[var(--brand-d)]"
            >
              <Download className="w-3.5 h-3.5" />
              Download PDF Report
            </button>
          </div>
        }
      />

      {/* Weekly Comparison vs. Last Week Deltas Strip */}
      {latestWeek && weeklyDeltas && (
        <div className="bg-[var(--surface)] border border-[var(--line)] rounded-2xl p-4 dbc-shadow dbc-print-card space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] font-bold uppercase tracking-[0.12em] text-[var(--brand-fg)]">
              Week {latestWeek.week.weekNo} vs. Week {weeklyDeltas.prevWeekNo} Deltas
            </span>
            <span className="text-xs text-[var(--muted)]">
              Comparing {latestWeek.week.meetingDate} against {weeklyDeltas.prevMeetingDate}
            </span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
            {(
              [
                {
                  label: 'Containers',
                  value: String(weeklyDeltas.containersLoaded.current),
                  badge: formatSigned(weeklyDeltas.containersLoaded.delta),
                  tone: deltaColor(weeklyDeltas.containersLoaded.delta, true),
                  prev: `prev ${weeklyDeltas.containersLoaded.previous}`,
                },
                {
                  label: 'Docs Sent',
                  value: String(weeklyDeltas.docsSentCount.current),
                  badge: formatSigned(weeklyDeltas.docsSentCount.delta),
                  tone: deltaColor(weeklyDeltas.docsSentCount.delta, true),
                  prev: `prev ${weeklyDeltas.docsSentCount.previous}`,
                },
                {
                  label: 'Docs Waiting',
                  value: String(weeklyDeltas.docsWaitingCount.current),
                  badge: formatSigned(weeklyDeltas.docsWaitingCount.delta),
                  tone: deltaColor(weeklyDeltas.docsWaitingCount.delta, false),
                  prev: `prev ${weeklyDeltas.docsWaitingCount.previous}`,
                },
                {
                  label: 'Paid (USD)',
                  value: formatCompactUsd(weeklyDeltas.paidTotal.current),
                  badge:
                    weeklyDeltas.paidTotal.delta === 0
                      ? 'No chg'
                      : `${weeklyDeltas.paidTotal.delta > 0 ? '+' : '-'}${formatCompactUsd(Math.abs(weeklyDeltas.paidTotal.delta))}`,
                  tone: deltaColor(weeklyDeltas.paidTotal.delta, true),
                  prev: `prev ${formatCompactUsd(weeklyDeltas.paidTotal.previous)}`,
                },
                {
                  label: 'Overdue (USD)',
                  value: formatCompactUsd(weeklyDeltas.overdueTotal.current),
                  badge:
                    weeklyDeltas.overdueTotal.delta === 0
                      ? 'No chg'
                      : `${weeklyDeltas.overdueTotal.delta > 0 ? '+' : '-'}${formatCompactUsd(Math.abs(weeklyDeltas.overdueTotal.delta))}`,
                  tone: deltaColor(weeklyDeltas.overdueTotal.delta, false),
                  prev: `prev ${formatCompactUsd(weeklyDeltas.overdueTotal.previous)}`,
                },
                {
                  label: 'Open Actions',
                  value: String(weeklyDeltas.openActionsCount.current),
                  badge: formatSigned(weeklyDeltas.openActionsCount.delta),
                  tone: deltaColor(weeklyDeltas.openActionsCount.delta, false),
                  prev: `prev ${weeklyDeltas.openActionsCount.previous}`,
                },
              ] as const
            ).map((d) => (
              <div
                key={d.label}
                className="rounded-xl border border-[var(--line)] bg-[var(--bg)] px-3 py-2.5 space-y-1"
              >
                <div className="text-[10.5px] font-bold uppercase tracking-[0.06em] text-[var(--faint)]">
                  {d.label}
                </div>
                <div className="flex items-baseline justify-between gap-1.5">
                  <span className="text-base font-extrabold font-mono-nums text-[var(--fg)]">
                    {d.value}
                  </span>
                  <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold font-mono-nums ${d.tone}`}>
                    {d.badge}
                  </span>
                </div>
                <div className="text-[10.5px] text-[var(--muted)]">{d.prev}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 6 Executive KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5 dbc-print-card">
        <div className="dbc-promo text-white rounded-[14px] p-4 flex flex-col justify-between dbc-shadow">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.1em] text-white/80">
              <TrendingUp className="w-3.5 h-3.5" />
              Full-Year Progress
            </span>
            <span className="text-xs font-bold text-white/90 font-mono-nums">
              {remainingContainers.toFixed(1)} left
            </span>
          </div>
          <div className="mt-3 text-[28px] font-extrabold font-mono-nums leading-none">
            {animFullYearPct.toFixed(1)}%
          </div>
          <p className="mt-2 text-xs text-white/85 font-mono-nums">
            {computed.fullYearActualContainers} of {computed.annualPlanContainers.toFixed(2)} containers · Need ≈
            {Math.round(computed.neededPerMonth)}/mo
          </p>
        </div>

        <StatTile
          icon={<Box className="w-4 h-4" />}
          value={Math.round(animYtdCont).toLocaleString('en-US')}
          label="Containers — Completed Months YTD"
          sub={`of ${computed.ytdCompletedPlanContainers.toFixed(2)} planned (${Math.round(
            computed.ytdContainersPct
          )}%) · Jul–Nov`}
          pill={<StatusLabel status={computed.ytdContainersStatus} />}
        />

        <StatTile
          icon={<Coins className="w-4 h-4" />}
          value={formatMoneyM(animYtdSales)}
          label="Sales — Year to Date (USD)"
          sub={`of ${formatMoneyM(computed.ytdCompletedPlanSales)} YTD plan · Goal ${formatMoneyM(
            computed.annualPlanSales
          )}`}
          pill={<StatusLabel status={computed.ytdSalesStatus} />}
        />

        <StatTile
          icon={<CalendarDays className="w-4 h-4" />}
          value={computed.currentMonthRow.actualUsed ?? 0}
          label={`Current Month (${computed.currentMonthRow.plan.label})`}
          sub={`of ${computed.currentMonthRow.plan.planContainers.toFixed(1)} planned · ${
            computed.currentMonthRow.docsSent ?? 0
          } docs sent`}
          pill={<StatusLabel status={computed.currentMonthRow.status} />}
        />

        <StatTile
          icon={<AlertTriangle className="w-4 h-4" />}
          tone={payWeek?.overdueTotal ? 'bad' : 'brand'}
          value={payWeek?.overdueTotal ? formatMoneyM(payWeek.overdueTotal) : '$0'}
          label="Overdue Receivables (USD)"
          sub={`Waiting: ${payWeek?.waitingTotal ? formatMoneyM(payWeek.waitingTotal) : '$0'} · Paid: ${
            payWeek?.paidTotal ? formatMoneyM(payWeek.paidTotal) : '$0'
          }`}
        />

        <StatTile
          icon={<CheckCircle2 className="w-4 h-4" />}
          tone={activeEscalations.length > 0 ? 'warn' : 'brand'}
          value={activeEscalations.length}
          label="Management Escalations"
          sub={`Decisions escalated · ${openIssuesCount} operational actions open`}
          pill={
            <StatusLabel
              status={activeEscalations.length > 0 ? 'ACTION NEEDED' : 'ON TRACK'}
            />
          }
        />
      </div>

      {/* Executive Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-[var(--surface)] border border-[var(--line)] rounded-2xl p-5 dbc-shadow">
          <div className="mb-3">
            <h2 className="text-base font-extrabold text-[var(--fg)]">Containers per month</h2>
            <p className="text-xs text-[var(--muted)]">Monthly plan vs actual volume (Jul 08, 2026 – Jul 08, 2027)</p>
          </div>
          <MonthlyContainersChart
            rows={computed.monthRows}
            currentMonthKey={computed.currentMonthRow.plan.monthKey}
          />
        </div>
        <div className="bg-[var(--surface)] border border-[var(--line)] rounded-2xl p-5 dbc-shadow">
          <div className="mb-3">
            <h2 className="text-base font-extrabold text-[var(--fg)]">Cumulative trajectory</h2>
            <p className="text-xs text-[var(--muted)]">
              Progress toward {computed.annualPlanContainers.toFixed(2)} annual target
            </p>
          </div>
          <CumulativeContainersChart rows={computed.monthRows} />
        </div>
      </div>

      {/* Quarter Roll-Up + Escalations */}
      <div className="grid grid-cols-1 lg:grid-cols-[1.65fr_1fr] gap-4">
        <div className="bg-[var(--surface)] border border-[var(--line)] rounded-2xl p-4 dbc-shadow overflow-hidden">
          <div className="flex items-center justify-between gap-2 mb-3 flex-wrap">
            <div>
              <h2 className="text-base font-extrabold text-[var(--fg)]">
                Quarterly &amp; Half-Year Target Roll-Up
              </h2>
              <p className="text-xs text-[var(--muted)]">
                On track ≥ {workspace.onTrackThreshold}% · At risk {workspace.atRiskThreshold}–
                {workspace.onTrackThreshold - 1}%
              </p>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse">
              <thead>
                <tr className="border-b border-[var(--line)]">
                  <th className="text-left text-[10.5px] font-bold uppercase tracking-[0.1em] text-[var(--faint)] px-3 py-2.5">
                    Period
                  </th>
                  <th className="text-right text-[10.5px] font-bold uppercase tracking-[0.1em] text-[var(--faint)] px-3 py-2.5">
                    Plan (cont.)
                  </th>
                  <th className="text-right text-[10.5px] font-bold uppercase tracking-[0.1em] text-[var(--faint)] px-3 py-2.5">
                    Actual
                  </th>
                  <th className="text-right text-[10.5px] font-bold uppercase tracking-[0.1em] text-[var(--faint)] px-3 py-2.5">
                    % Attained
                  </th>
                  <th className="text-left text-[10.5px] font-bold uppercase tracking-[0.1em] text-[var(--faint)] px-3 py-2.5">
                    Status
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--line)]">
                {computed.periodRollups.map((p) => (
                  <tr key={p.key} className="hover:bg-[var(--soft)]">
                    <td className="px-3 py-2.5 font-bold text-[var(--fg)] text-[13px]">{p.label}</td>
                    <td className="px-3 py-2.5 text-right font-mono-nums text-[var(--muted)] text-[13px]">
                      {p.plan.toFixed(1)}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono-nums font-bold text-[var(--fg)] text-[13px]">
                      {p.actual ?? '—'}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono-nums text-[13px]">
                      {p.pct !== null ? `${Math.round(p.pct)}%` : '—'}
                    </td>
                    <td className="px-3 py-2.5">
                      <StatusLabel status={p.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="bg-[var(--surface)] border border-[var(--line)] rounded-2xl p-4 sm:p-5 dbc-shadow flex flex-col justify-between">
          <div>
            <h2 className="text-base font-extrabold text-[var(--fg)]">
              Decisions Needed from Management
            </h2>
            <p className="text-xs text-[var(--muted)] mt-0.5 mb-3">
              Escalated by Emnet Girma &amp; Logistics/Documentation team
            </p>
            {activeEscalations.length === 0 ? (
              <p className="text-sm text-[var(--muted)] py-4">No active management escalations.</p>
            ) : (
              <div className="divide-y divide-[var(--line)]">
                {activeEscalations.map((esc) => (
                  <div key={esc.key} className="py-2.5 space-y-1">
                    <div className="text-[13px] font-semibold text-[var(--fg)]">{esc.decision}</div>
                    <div className="text-xs text-[var(--muted)] font-mono-nums">
                      Wk {esc.weekNo} · Needed by: {esc.neededBy || 'Immediate'}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {minuteWeek?.horizonNotes?.annualNote && (
            <div className="mt-4 pt-3 border-t border-[var(--line)] text-xs text-[var(--muted)]">
              <div className="font-bold text-[var(--fg)] mb-1">Supervisor Horizon Note</div>
              <p>{minuteWeek.horizonNotes.annualNote}</p>
            </div>
          )}
        </div>
      </div>

      {/* Period Reviews */}
      {populatedReviews.length > 0 && (
        <div className="bg-[var(--surface)] border border-[var(--line)] rounded-2xl p-5 dbc-shadow">
          <div className="mb-4">
            <h2 className="text-base font-extrabold text-[var(--fg)]">
              Executive Period Reviews &amp; Recovery Focus
            </h2>
            <p className="text-xs text-[var(--muted)]">
              Prepared by Logistics &amp; Documentation Supervisor (Emnet Girma)
            </p>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {populatedReviews.map((r) => (
              <div
                key={r.reviewKey}
                className="border border-[var(--line)] bg-[var(--bg)] rounded-xl p-4 space-y-2"
              >
                <div className="flex items-center justify-between">
                  <span className="text-sm font-extrabold text-[var(--fg)]">{r.label}</span>
                  <span className="text-xs text-[var(--muted)] font-mono-nums">{r.periodRange}</span>
                </div>
                <p className="text-xs text-[var(--fg)] leading-relaxed">{r.summary}</p>
                {r.risks && (
                  <p className="text-xs text-[var(--warn)] leading-relaxed">
                    <strong>Risk:</strong> {r.risks}
                  </p>
                )}
                {r.correctiveActions && (
                  <p className="text-xs text-[var(--brand-fg)] leading-relaxed">
                    <strong>Focus:</strong> {r.correctiveActions}
                  </p>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
      {/* Inline Executive Chat Modal for Locked Director View */}
      {execChatOpen && latestWeek && (
        <ModalDialog
          icon={<MessageSquare className="w-4 h-4" />}
          title={`Week ${latestWeek.week.weekNo} Team Bottleneck Chat`}
          subtitle="Review operational discussions and post management guidance without leaving Director View."
          hideFooter
          onClose={() => setExecChatOpen(false)}
        >
          <WeekChatSidebar
            weekId={latestWeek.week.id}
            weekNo={latestWeek.week.weekNo}
            comments={comments}
            activeOfficerName={activeOfficerName}
            isCloudMode={isCloudMode}
            isSupervisor={isSupervisor}
            currentUserUid={currentUserUid}
            onAddComment={onAddComment}
            onToggleResolved={onToggleCommentResolved}
            onDeleteComment={onDeleteComment}
          />
        </ModalDialog>
      )}
    </div>
  );
};
