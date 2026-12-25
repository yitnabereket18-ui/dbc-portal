import React, { Suspense, lazy, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Box,
  CalendarDays,
  Check,
  CheckCircle2,
  Coins,
  Copy,
  Download,
  FileSpreadsheet,
  FileText,
  Home as HomeIcon,
  MessageSquarePlus,
  RotateCcw,
  Send,
  Trash2,
  TrendingUp,
} from 'lucide-react';
import { DIRECTOR_PROFILE, TEAM_ROSTER } from '../data/initialWorkbook';
import {
  ActivityLogItem,
  CommentTopicTag,
  LocalDocMeta,
  NavTab,
  WeekComment,
  WeeklyEntry,
} from '../types/logistics';
import { DashboardComputation } from '../utils/calculations';
import {
  dayDiffIso,
  exportWeeklySummaryCsv,
  extractActions,
  extractDocTasks,
  extractMoney,
  extractShipments,
  findOfficer,
  formatAgingReminderWhatsApp,
  formatCompactUsd,
  formatShortDate,
  isIsoDate,
  isUrgentContractStatus,
  parseAnyDateToIso,
  SHIPMENT_STAGES,
  todayIso,
} from '../utils/portalHelpers';
import { useCountUp } from '../utils/useCountUp';
import { MonthlyContainersChart } from './Charts';
import { OfficerAvatar, PageHeader, StatTile } from './PortalPrimitives';
import { StatusLabel } from './StatusText';
import { TeamScorecard } from './TeamScorecard';

const MilestoneProgressChart = lazy(() =>
  import('./MilestoneProgressChart').then((m) => ({ default: m.MilestoneProgressChart }))
);

const NOTE_TAGS: CommentTopicTag[] = [
  'Bottleneck',
  'B/L & Docs',
  'Bank & Pay',
  'Vessel',
  'Decision',
];

function formatNoteTimestamp(iso: string): string {
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    return d.toLocaleString('en-GB', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

interface HomeViewProps {
  activeOfficerName: string;
  computed: DashboardComputation;
  workspaceName?: string;
  fiscalYear?: string;
  weeks: WeeklyEntry[];
  docMeta: Record<string, LocalDocMeta>;
  activity: ActivityLogItem[];
  comments: WeekComment[];
  activeNoteWeekId: string;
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
  onNavigate: (tab: NavTab) => void;
  onOpenThisWeeksMeeting: () => void;
  onExportPdf: () => void;
  onInspectContract?: (contractNo: string) => void;
}

function timeAgo(ts: number): string {
  const mins = Math.max(0, Math.round((Date.now() - ts) / 60000));
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins} min ago`;
  const hrs = Math.round(mins / 60);
  if (hrs < 24) return `${hrs} h ago`;
  return `${Math.round(hrs / 24)} d ago`;
}

export const HomeView: React.FC<HomeViewProps> = ({
  activeOfficerName,
  computed,
  workspaceName,
  fiscalYear,
  weeks,
  docMeta,
  activity,
  comments,
  activeNoteWeekId,
  isCloudMode,
  isSupervisor,
  currentUserUid,
  onAddComment,
  onToggleCommentResolved,
  onDeleteComment,
  onNavigate,
  onOpenThisWeeksMeeting,
  onExportPdf,
  onInspectContract,
}) => {
  const profile = findOfficer(activeOfficerName) || TEAM_ROSTER[0];
  const [noteMessage, setNoteMessage] = useState('');
  const [noteTag, setNoteTag] = useState<CommentTopicTag>('Bottleneck');
  const [noteFilter, setNoteFilter] = useState<'open' | 'today' | 'all'>('open');
  const [postingNote, setPostingNote] = useState(false);
  const [exportingExcel, setExportingExcel] = useState(false);
  const [waReminderCopied, setWaReminderCopied] = useState(false);
  const isSup = profile.department === 'Supervisor' || profile.department === 'Management';
  const hr = new Date().getHours();
  const greeting = hr < 12 ? 'Good morning' : hr < 17 ? 'Good afternoon' : 'Good evening';
  const today = todayIso();

  const docsWaiting = useMemo(
    () => extractDocTasks(weeks, docMeta).filter((d) => d.status === 'waiting'),
    [weeks, docMeta]
  );
  const money = useMemo(() => extractMoney(weeks, computed), [weeks, computed]);
  const allShipments = useMemo(() => extractShipments(weeks), [weeks]);
  const activeShipments = useMemo(
    () => allShipments.filter((s) => s.stage !== 'paid').slice(0, 4),
    [allShipments]
  );
  const contractedSummary = useMemo(() => {
    const loggedContainers = allShipments.reduce((sum, s) => sum + (s.containers || 0), 0);
    const totalContracted = Math.max(computed.fullYearActualContainers, loggedContainers);
    const annualTarget = Math.max(0, computed.annualPlanContainers);
    const pct = annualTarget > 0 ? Math.min(100, (totalContracted / annualTarget) * 100) : 0;
    const rawPct = annualTarget > 0 ? (totalContracted / annualTarget) * 100 : 0;
    const remaining = Math.max(0, annualTarget - totalContracted);
    return {
      totalContracted,
      loggedContainers,
      activeCount: allShipments.length,
      annualTarget,
      pct,
      rawPct,
      remaining,
    };
  }, [allShipments, computed.fullYearActualContainers, computed.annualPlanContainers]);
  const openActionsCount = useMemo(
    () => extractActions(weeks).filter((a) => a.status !== 'Closed').length,
    [weeks]
  );

  const agingDigest = useMemo(() => {
    const agingDocs = docsWaiting
      .map((d) => ({
        uid: d.uid,
        contract: d.contract,
        type: d.type,
        owner: d.owner,
        days: isIsoDate(d.raised) ? dayDiffIso(today, d.raised) : -1,
      }))
      .filter((d) => d.days >= 7)
      .sort((a, b) => b.days - a.days);

    const overduePayments = money.payments
      .filter((p) => p.kind === 'overdue')
      .map((p) => ({
        uid: p.uid,
        party: p.party,
        amount: p.amount,
        asOf: p.asOf,
      }));

    const agingWaitingPayments = money.payments
      .filter((p) => p.kind === 'waiting')
      .map((p) => {
        const iso = parseAnyDateToIso(p.asOf);
        const days = iso && isIsoDate(iso) ? dayDiffIso(today, iso) : -1;
        return { uid: p.uid, party: p.party, amount: p.amount, days };
      })
      .filter((p) => p.days >= 7)
      .sort((a, b) => b.days - a.days);

    const urgentContracts = allShipments
      .filter((s) => isUrgentContractStatus(s.logisticsStatus || '', s.stageDate))
      .map((s) => ({
        contractNo: s.contractNo,
        owner: s.owner,
        status: s.logisticsStatus || 'Urgent follow-up',
      }));

    const totalItems =
      agingDocs.length + overduePayments.length + agingWaitingPayments.length;

    return {
      agingDocs,
      overduePayments,
      agingWaitingPayments,
      urgentContracts,
      totalItems,
    };
  }, [docsWaiting, money.payments, allShipments, today]);

  const handleCopyAgingWhatsApp = async () => {
    const text = formatAgingReminderWhatsApp({
      agingDocs: agingDigest.agingDocs,
      overduePayments: agingDigest.overduePayments,
      agingWaitingPayments: agingDigest.agingWaitingPayments,
      urgentContracts: agingDigest.urgentContracts,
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
    setWaReminderCopied(true);
    setTimeout(() => setWaReminderCopied(false), 2600);
  };

  // Smooth count-up values for the 6 KPI cards
  const cr = computed.currentMonthRow;
  const animContracted = useCountUp(contractedSummary.totalContracted);
  const animYtdContainers = useCountUp(computed.ytdCompletedActualContainers);
  const animFullYearPct = useCountUp(computed.fullYearProgressPct);
  const animYtdSales = useCountUp(computed.ytdCompletedActualSales);
  const animMonthContainers = useCountUp(cr?.actualUsed ?? 0);
  const animDocsWaiting = useCountUp(docsWaiting.length);
  const animOverdue = useCountUp(money.overdueTotal);

  const myQueue = useMemo(() => {
    const items: Array<{
      id: string;
      tab: NavTab;
      tone: 'bad' | 'warn' | 'brand';
      icon: 'act' | 'doc' | 'ship';
      title: string;
      sub: string;
    }> = [];

    extractActions(weeks)
      .filter(
        (a) =>
          a.status !== 'Closed' &&
          (a.owner.toLowerCase().includes(profile.name.toLowerCase()) ||
            (isSup && (a.escalate || a.owner === 'Management')))
      )
      .forEach((a) => {
        const overdue = isIsoDate(a.due) && a.due < today;
        items.push({
          id: `q-act-${a.uid}`,
          tab: 'actions',
          tone: overdue ? 'bad' : 'brand',
          icon: 'act',
          title: a.title,
          sub: `${a.owner === 'Management' ? 'Waiting on management' : 'Action'} · due ${
            a.due ? formatShortDate(a.due) : 'no date'
          }`,
        });
      });

    docsWaiting
      .filter((d) => d.owner.toLowerCase().includes(profile.name.toLowerCase()))
      .forEach((d) => {
        const days = isIsoDate(d.raised) ? dayDiffIso(today, d.raised) : null;
        items.push({
          id: `q-doc-${d.uid}`,
          tab: 'documents',
          tone: days !== null && days >= 7 ? 'warn' : 'brand',
          icon: 'doc',
          title: `${d.type}: ${d.contract}`,
          sub: `Document · waiting ${days !== null ? `${days} days` : 'release'}`,
        });
      });

    extractShipments(weeks)
      .filter(
        (s) =>
          s.owner.toLowerCase().includes(profile.name.toLowerCase()) && s.stage !== 'paid'
      )
      .forEach((s) => {
        const stLabel = SHIPMENT_STAGES.find((x) => x.key === s.stage)?.label || s.stage;
        items.push({
          id: `q-shp-${s.uid}`,
          tab: 'shipments',
          tone: 'brand',
          icon: 'ship',
          title: `${s.contractNo}${s.buyer ? ` · ${s.buyer}` : ''}`,
          sub: `Shipment · ${stLabel}`,
        });
      });

    return items;
  }, [weeks, docsWaiting, profile.name, isSup, today]);

  const origBlCount = docsWaiting.filter((d) => d.type === 'Original B/L').length;
  const blCorrCount = docsWaiting.filter((d) => d.type === 'B/L correction').length;
  const recentActivity = [...activity].sort((a, b) => b.at - a.at).slice(0, 7);

  const noteWeekObj = useMemo(
    () => weeks.find((w) => w.id === activeNoteWeekId) || computed.latestActiveWeek?.week || weeks[0],
    [weeks, activeNoteWeekId, computed.latestActiveWeek]
  );

  const sortedNotes = useMemo(
    () => [...comments].sort((a, b) => b.createdAtIso.localeCompare(a.createdAtIso)),
    [comments]
  );

  const visibleNotes = useMemo(() => {
    if (noteFilter === 'open') return sortedNotes.filter((c) => !c.resolved);
    if (noteFilter === 'today') return sortedNotes.filter((c) => c.createdAtIso.slice(0, 10) === today);
    return sortedNotes;
  }, [sortedNotes, noteFilter, today]);

  const openNotesCount = useMemo(
    () => sortedNotes.filter((c) => !c.resolved).length,
    [sortedNotes]
  );

  const todayNotesCount = useMemo(
    () => sortedNotes.filter((c) => c.createdAtIso.slice(0, 10) === today).length,
    [sortedNotes, today]
  );

  const handlePostQuickNote = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const trimmed = noteMessage.trim();
    if (!trimmed || postingNote || !noteWeekObj) return;
    setPostingNote(true);
    try {
      await onAddComment({
        weekId: noteWeekObj.id,
        authorName: profile.name,
        authorRole: profile.roleTitle,
        tag: noteTag,
        message: trimmed.slice(0, 1000),
      });
      setNoteMessage('');
    } finally {
      setPostingNote(false);
    }
  };

  const handleExportWeeklyExcel = async () => {
    if (!noteWeekObj || exportingExcel) return;
    setExportingExcel(true);
    try {
      const wkSummary = computed.weekSummaries.find((s) => s.week.id === noteWeekObj.id);
      const { exportWeeklyShipmentAndDocsExcel } = await import('../utils/excelExport');
      await exportWeeklyShipmentAndDocsExcel({
        week: noteWeekObj,
        monthLabel: wkSummary?.monthLabel || computed.currentMonthRow.plan.label,
        preparedBy: profile.name,
        planPace: wkSummary?.planPace,
      });
    } finally {
      setExportingExcel(false);
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        icon={<HomeIcon className="w-3.5 h-3.5" />}
        eyebrow="Home"
        title={`${greeting}, ${profile.name}`}
        subtitle={`${profile.roleTitle} · ${profile.focus}`}
        actions={
          <>
            <button
              type="button"
              onClick={handleExportWeeklyExcel}
              disabled={exportingExcel || !noteWeekObj}
              title={
                noteWeekObj
                  ? `Download Week ${noteWeekObj.weekNo} shipments and documentation log as an official Excel workbook`
                  : 'Download weekly Excel log'
              }
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-[10px] border border-[var(--line2)] bg-[var(--surface)] text-xs font-bold text-[var(--fg)] hover:bg-[var(--soft)] disabled:opacity-50 whitespace-nowrap"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-[var(--brand-fg)]" />
              {exportingExcel ? 'Preparing Excel...' : 'Weekly Excel'}
            </button>
            <button
              type="button"
              onClick={() =>
                exportWeeklySummaryCsv({
                  computed,
                  workspaceName,
                  fiscalYear,
                })
              }
              title="Export all weekly summary metrics to a formatted CSV file"
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-[10px] border border-[var(--line2)] bg-[var(--surface)] text-xs font-bold text-[var(--fg)] hover:bg-[var(--soft)] whitespace-nowrap"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-[var(--good)]" />
              Weekly CSV
            </button>
            <button
              type="button"
              onClick={onExportPdf}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-[10px] border border-[var(--line2)] bg-[var(--surface)] text-xs font-bold text-[var(--fg)] hover:bg-[var(--soft)] whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              Download PDF
            </button>
            <button
              type="button"
              onClick={onOpenThisWeeksMeeting}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-[10px] bg-[var(--brand)] text-white text-xs font-bold hover:bg-[var(--brand-d)] whitespace-nowrap"
            >
              <CalendarDays className="w-3.5 h-3.5" />
              Open this week&apos;s meeting
            </button>
          </>
        }
      />

      {/* Quick-Glance KPI Summary Row: Total Contracted Volume vs Annual Target */}
      <div className="bg-[var(--surface)] border border-[var(--line)] rounded-2xl p-4 sm:p-5 dbc-shadow space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="text-[10.5px] font-bold uppercase tracking-[0.12em] text-[var(--brand-fg)]">
              Annual Contracted Volume vs Target
            </div>
            <p className="text-xs text-[var(--muted)]">
              Quick-glance position across {contractedSummary.activeCount} tracked contracts · {fiscalYear || 'FY 2026/27'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('plan')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--line2)] bg-[var(--bg)] text-xs font-bold text-[var(--fg)] hover:border-[var(--brand)]"
          >
            View annual plan
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="p-3 rounded-xl bg-[var(--bg)] border border-[var(--line)]">
            <div className="text-[11px] font-semibold text-[var(--muted)]">Total contracted</div>
            <div className="text-xl font-extrabold font-mono-nums text-[var(--fg)] mt-0.5">
              {Math.round(animContracted).toLocaleString('en-US')}
              <span className="text-xs font-semibold text-[var(--muted)] ml-1">cont</span>
            </div>
            <div className="text-[11px] text-[var(--faint)]">
              {computed.fullYearActualContainers} shipped/closed so far
            </div>
          </div>

          <div className="p-3 rounded-xl bg-[var(--bg)] border border-[var(--line)]">
            <div className="text-[11px] font-semibold text-[var(--muted)]">Annual target</div>
            <div className="text-xl font-extrabold font-mono-nums text-[var(--fg)] mt-0.5">
              {contractedSummary.annualTarget.toLocaleString('en-US', { maximumFractionDigits: 1 })}
              <span className="text-xs font-semibold text-[var(--muted)] ml-1">cont</span>
            </div>
            <div className="text-[11px] text-[var(--faint)]">Full-year container goal</div>
          </div>

          <div className="p-3 rounded-xl bg-[var(--brand-t)]/55 border border-[var(--brand)]/25">
            <div className="text-[11px] font-semibold text-[var(--brand-fg)]">Attainment</div>
            <div className="text-xl font-extrabold font-mono-nums text-[var(--brand-fg)] mt-0.5">
              {contractedSummary.rawPct.toFixed(1)}%
            </div>
            <div className="text-[11px] text-[var(--muted)]">Contracted vs annual plan</div>
          </div>

          <div className="p-3 rounded-xl bg-[var(--bg)] border border-[var(--line)]">
            <div className="text-[11px] font-semibold text-[var(--muted)]">Remaining to target</div>
            <div className="text-xl font-extrabold font-mono-nums text-[var(--fg)] mt-0.5">
              {contractedSummary.remaining.toLocaleString('en-US', { maximumFractionDigits: 1 })}
              <span className="text-xs font-semibold text-[var(--muted)] ml-1">cont</span>
            </div>
            <div className="text-[11px] text-[var(--faint)]">
              Need ≈{Math.round(computed.neededPerMonth)}/mo pace
            </div>
          </div>
        </div>

        <div className="space-y-1">
          <div className="h-2.5 w-full rounded-full bg-[var(--soft)] border border-[var(--line)] overflow-hidden">
            <div
              className="h-full rounded-full bg-[var(--brand)] transition-all duration-700"
              style={{ width: `${contractedSummary.pct}%` }}
            />
          </div>
          <div className="flex items-center justify-between text-[11px] text-[var(--muted)] font-mono-nums">
            <span>0</span>
            <span className="font-sans font-semibold text-[var(--fg)]">
              {Math.round(contractedSummary.totalContracted)} / {contractedSummary.annualTarget.toFixed(1)} containers ({contractedSummary.rawPct.toFixed(1)}%)
            </span>
            <span>{Math.round(contractedSummary.annualTarget)}</span>
          </div>
        </div>
      </div>

      {/* 6 Primary KPI Tiles with smooth count-up */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
        <StatTile
          icon={<Box className="w-4 h-4" />}
          value={Math.round(animYtdContainers).toLocaleString('en-US')}
          label="Containers, year to date"
          sub={`of ${computed.ytdCompletedPlanContainers.toFixed(1)} planned (${Math.round(
            computed.ytdContainersPct
          )}%) · Jul–Nov closed`}
          pill={<StatusLabel status={computed.ytdContainersStatus} />}
        />

        <StatTile
          icon={<TrendingUp className="w-4 h-4" />}
          tone="info"
          value={`${animFullYearPct.toFixed(1)}%`}
          label="Full-year progress"
          sub={`${computed.fullYearActualContainers} of ${computed.annualPlanContainers.toFixed(
            2
          )} containers · need ≈${Math.round(computed.neededPerMonth)}/mo`}
        />

        <StatTile
          icon={<Coins className="w-4 h-4" />}
          value={formatCompactUsd(animYtdSales)}
          label="Sales, year to date"
          sub={`of ${formatCompactUsd(computed.ytdCompletedPlanSales)} planned (${Math.round(
            computed.ytdSalesPct
          )}%) · Jul–Nov`}
          pill={<StatusLabel status={computed.ytdSalesStatus} />}
        />

        <StatTile
          icon={<CalendarDays className="w-4 h-4" />}
          value={Math.round(animMonthContainers).toLocaleString('en-US')}
          label={`This month so far (${cr ? cr.plan.shortLabel : ''})`}
          sub={
            cr
              ? `of ${cr.plan.planContainers.toFixed(1)} planned (${
                  cr.attainedPct !== null ? Math.round(cr.attainedPct) : 0
                }%)`
              : ''
          }
          pill={cr ? <StatusLabel status={cr.status} /> : undefined}
        />

        <StatTile
          icon={<FileText className="w-4 h-4" />}
          tone={docsWaiting.length > 0 ? 'warn' : 'brand'}
          value={Math.round(animDocsWaiting).toLocaleString('en-US')}
          label="Documents waiting"
          sub={`${origBlCount} Original B/L · ${blCorrCount} B/L corrections`}
          onClick={() => onNavigate('documents')}
        />

        <StatTile
          icon={<AlertTriangle className="w-4 h-4" />}
          tone={money.overdueTotal > 0 ? 'bad' : 'brand'}
          value={formatCompactUsd(animOverdue)}
          label="Overdue payments"
          sub={`Still waiting: ${formatCompactUsd(money.waitingTotal)}`}
          onClick={() => onNavigate('money')}
        />
      </div>

      {/* Aging & Reminders Digest Card (Docs 7d+, Overdue & Aging Payments + Copyable WhatsApp Summary) */}
      <div className="bg-[var(--surface)] border border-[var(--line)] rounded-2xl p-4 sm:p-5 dbc-shadow space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <span
              className={`w-9 h-9 rounded-[10px] inline-flex items-center justify-center shrink-0 ${
                agingDigest.totalItems > 0
                  ? 'bg-[var(--bad-bg)] text-[var(--bad)]'
                  : 'bg-[var(--good-bg)] text-[var(--good)]'
              }`}
            >
              {agingDigest.totalItems > 0 ? (
                <AlertTriangle className="w-4 h-4" />
              ) : (
                <CheckCircle2 className="w-4 h-4" />
              )}
            </span>
            <div className="min-w-0">
              <h2 className="text-base font-extrabold text-[var(--fg)] leading-tight">
                Aging &amp; Payment Reminders Digest
              </h2>
              <p className="text-xs text-[var(--muted)]">
                {agingDigest.agingDocs.length} docs waiting 7+ days ·{' '}
                {agingDigest.overduePayments.length} overdue payments (
                {formatCompactUsd(money.overdueTotal)}) ·{' '}
                {agingDigest.agingWaitingPayments.length} aging waiting
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleCopyAgingWhatsApp}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[10px] bg-[var(--brand)] text-white text-xs font-bold hover:bg-[var(--brand-d)] whitespace-nowrap shrink-0"
          >
            {waReminderCopied ? (
              <>
                <Check className="w-3.5 h-3.5" />
                Copied WhatsApp Reminder!
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" />
                Copy WhatsApp Reminder
              </>
            )}
          </button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
          {/* Aging Docs (7+ days) */}
          <div className="rounded-xl border border-[var(--line)] bg-[var(--bg)] p-3.5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-extrabold text-[var(--fg)]">
                Docs Waiting 7+ Days ({agingDigest.agingDocs.length})
              </span>
              <button
                type="button"
                onClick={() => onNavigate('documents')}
                className="text-[11px] font-bold text-[var(--brand-fg)] hover:underline"
              >
                Open Documents
              </button>
            </div>
            {agingDigest.agingDocs.length === 0 ? (
              <div className="text-xs text-[var(--muted)] py-2">
                No documents waiting 7+ days right now.
              </div>
            ) : (
              <div className="divide-y divide-[var(--line)]">
                {agingDigest.agingDocs.slice(0, 4).map((d) => (
                  <div
                    key={d.uid}
                    className="py-2 flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      {onInspectContract ? (
                        <button
                          type="button"
                          onClick={() => onInspectContract(d.contract)}
                          className="mono font-bold text-[var(--brand-fg)] hover:underline"
                        >
                          {d.contract}
                        </button>
                      ) : (
                        <span className="mono font-bold text-[var(--fg)]">{d.contract}</span>
                      )}
                      <span className="ml-1.5 text-[var(--muted)]">
                        {d.type} · {d.owner || 'Docs'}
                      </span>
                    </div>
                    <span className="px-1.5 py-0.5 rounded bg-[var(--bad-bg)] border border-[var(--bad)]/30 text-[10.5px] font-bold text-[var(--bad)] shrink-0">
                      {d.days}d
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Overdue & Aging Payments */}
          <div className="rounded-xl border border-[var(--line)] bg-[var(--bg)] p-3.5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-extrabold text-[var(--fg)]">
                Overdue &amp; Aging Payments (
                {agingDigest.overduePayments.length + agingDigest.agingWaitingPayments.length})
              </span>
              <button
                type="button"
                onClick={() => onNavigate('money')}
                className="text-[11px] font-bold text-[var(--brand-fg)] hover:underline"
              >
                Open Money
              </button>
            </div>
            {agingDigest.overduePayments.length === 0 &&
            agingDigest.agingWaitingPayments.length === 0 ? (
              <div className="text-xs text-[var(--muted)] py-2">
                No overdue or 7+ day aging buyer payments.
              </div>
            ) : (
              <div className="divide-y divide-[var(--line)]">
                {agingDigest.overduePayments.slice(0, 3).map((p) => (
                  <div
                    key={p.uid}
                    className="py-2 flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0 truncate">
                      <span className="font-bold text-[var(--fg)]">{p.party}</span>
                      <span className="ml-1.5 px-1.5 py-0.5 rounded bg-[var(--bad-bg)] text-[var(--bad)] text-[10px] font-bold">
                        Overdue
                      </span>
                    </div>
                    <span className="font-mono-nums font-bold text-[var(--bad)] shrink-0">
                      {formatCompactUsd(p.amount)}
                    </span>
                  </div>
                ))}
                {agingDigest.agingWaitingPayments.slice(0, 3).map((p) => (
                  <div
                    key={p.uid}
                    className="py-2 flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0 truncate">
                      <span className="font-bold text-[var(--fg)]">{p.party}</span>
                      <span className="ml-1.5 px-1.5 py-0.5 rounded bg-[var(--warn-bg)] text-[var(--warn)] text-[10px] font-bold">
                        {p.days}d waiting
                      </span>
                    </div>
                    <span className="font-mono-nums font-bold text-[var(--fg)] shrink-0">
                      {formatCompactUsd(p.amount)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* EDR-Style Attention Strip */}
      {(docsWaiting.length > 0 || money.overdueTotal > 0 || openActionsCount > 0) && (
        <div className="bg-[var(--surface)] border border-[var(--line)] rounded-[14px] px-4 py-3 dbc-shadow flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-3 min-w-0">
            <span className="w-9 h-9 rounded-[10px] bg-[var(--warn-bg)] text-[var(--warn)] inline-flex items-center justify-center shrink-0">
              <AlertTriangle className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <div className="text-[13px] font-extrabold text-[var(--fg)]">
                Items waiting on the team right now
              </div>
              <div className="text-xs text-[var(--muted)]">
                {docsWaiting.length} documents awaiting release · {openActionsCount} open actions ·{' '}
                {formatCompactUsd(money.overdueTotal)} overdue buyer payments
              </div>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {docsWaiting.length > 0 && (
              <button
                type="button"
                onClick={() => onNavigate('documents')}
                className="px-3 py-1.5 rounded-lg border border-[var(--line2)] bg-[var(--soft)] text-xs font-bold text-[var(--fg)] hover:border-[var(--brand)]"
              >
                Open Documents
              </button>
            )}
            {money.overdueTotal > 0 && (
              <button
                type="button"
                onClick={() => onNavigate('money')}
                className="px-3 py-1.5 rounded-lg border border-[var(--line2)] bg-[var(--soft)] text-xs font-bold text-[var(--fg)] hover:border-[var(--brand)]"
              >
                Check Money
              </button>
            )}
          </div>
        </div>
      )}

      {/* Chart + Needs You */}
      <div className="grid grid-cols-1 lg:grid-cols-[1.65fr_1fr] gap-4">
        <div className="bg-[var(--surface)] border border-[var(--line)] rounded-2xl p-4 sm:p-5 dbc-shadow min-w-0">
          <div className="flex items-center justify-between gap-3 flex-wrap mb-3">
            <div>
              <h2 className="text-base font-extrabold text-[var(--fg)]">Containers per month</h2>
              <p className="text-xs text-[var(--muted)]">Annual plan Jul 08, 2026 – Jul 08, 2027</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('plan')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--line2)] bg-[var(--surface)] text-xs font-bold text-[var(--fg)] hover:bg-[var(--soft)]"
            >
              Plan &amp; targets
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <MonthlyContainersChart
            rows={computed.monthRows}
            currentMonthKey={computed.currentMonthRow.plan.monthKey}
          />
        </div>

        <div className="bg-[var(--surface)] border border-[var(--line)] rounded-2xl p-4 sm:p-5 dbc-shadow min-w-0">
          <div className="mb-3">
            <h2 className="text-base font-extrabold text-[var(--fg)]">Needs you</h2>
            <p className="text-xs text-[var(--muted)]">{profile.name}&apos;s open items</p>
          </div>
          {myQueue.length === 0 ? (
            <div className="py-8 text-center text-[var(--muted)]">
              <b className="block text-sm text-[var(--fg)] mb-1">You are all caught up</b>
              <span className="text-xs">Nothing urgent is assigned to you right now.</span>
            </div>
          ) : (
            <div className="divide-y divide-[var(--line)]">
              {myQueue.slice(0, 6).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onNavigate(item.tab)}
                  className="w-full text-left flex items-center gap-3 py-2.5 hover:bg-[var(--soft)] rounded-lg px-1.5 -mx-1.5 transition-colors"
                >
                  <span
                    className={`w-[34px] h-[34px] rounded-[10px] inline-flex items-center justify-center shrink-0 ${
                      item.tone === 'bad'
                        ? 'bg-[var(--bad-bg)] text-[var(--bad)]'
                        : item.tone === 'warn'
                        ? 'bg-[var(--warn-bg)] text-[var(--warn)]'
                        : 'bg-[var(--brand-t)] text-[var(--brand-fg)]'
                    }`}
                  >
                    {item.icon === 'act' ? (
                      <CheckCircle2 className="w-4 h-4" />
                    ) : item.icon === 'doc' ? (
                      <FileText className="w-4 h-4" />
                    ) : (
                      <Box className="w-4 h-4" />
                    )}
                  </span>
                  <span className="min-w-0 flex-1">
                    <b className="block text-[13px] font-bold text-[var(--fg)] truncate">
                      {item.title}
                    </b>
                    <small className="block text-xs text-[var(--muted)] truncate">{item.sub}</small>
                  </span>
                  <ArrowRight className="w-4 h-4 text-[var(--faint)] shrink-0" />
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Recharts Week-over-Week Milestone Progress */}
      <div className="bg-[var(--surface)] border border-[var(--line)] rounded-2xl p-4 sm:p-5 dbc-shadow min-w-0">
        <div className="flex items-center justify-between gap-3 flex-wrap mb-3">
          <div>
            <h2 className="text-base font-extrabold text-[var(--fg)]">
              Shipment milestone progress (week over week)
            </h2>
            <p className="text-xs text-[var(--muted)]">
              Completed stages (Loaded, On vessel, Docs sent, Paid) vs. pending upcoming contracts
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('shipments')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--line2)] bg-[var(--surface)] text-xs font-bold text-[var(--fg)] hover:bg-[var(--soft)]"
          >
            Open Shipments
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
        <Suspense
          fallback={
            <div className="h-[250px] flex items-center justify-center text-xs font-semibold text-[var(--muted)]">
              Loading milestone chart...
            </div>
          }
        >
          <MilestoneProgressChart weeks={weeks} />
        </Suspense>
      </div>

      {/* EDR-Style Active Shipments Milestones Strip */}
      {activeShipments.length > 0 && (
        <div className="bg-[var(--surface)] border border-[var(--line)] rounded-2xl p-4 sm:p-5 dbc-shadow">
          <div className="flex items-center justify-between gap-3 flex-wrap mb-3">
            <div>
              <h2 className="text-base font-extrabold text-[var(--fg)]">Active shipments</h2>
              <p className="text-xs text-[var(--muted)]">
                Quick view of current contracts moving from loading to bank settlement
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('shipments')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--line2)] bg-[var(--surface)] text-xs font-bold text-[var(--fg)] hover:bg-[var(--soft)]"
            >
              All shipments
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {activeShipments.map((s) => {
              const stageIdx = Math.max(
                0,
                SHIPMENT_STAGES.findIndex((x) => x.key === s.stage)
              );
              const stageInfo = SHIPMENT_STAGES[stageIdx] || SHIPMENT_STAGES[0];
              const pct = ((stageIdx + 1) / SHIPMENT_STAGES.length) * 100;

              return (
                <button
                  key={s.uid}
                  type="button"
                  onClick={() => onNavigate('shipments')}
                  className="text-left p-3.5 rounded-xl border border-[var(--line)] bg-[var(--bg)] hover:border-[var(--brand)] transition-colors"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[13px] font-extrabold text-[var(--fg)] truncate">
                      {s.contractNo}
                    </span>
                    <span className="font-mono-nums text-[11px] font-bold text-[var(--brand-fg)] shrink-0">
                      {s.containers ?? 0} cont
                    </span>
                  </div>
                  <div className="text-xs text-[var(--muted)] truncate mt-0.5">
                    {s.buyer || 'Buyer pending'}
                  </div>
                  <div className="mt-3 h-1.5 w-full rounded-full bg-[var(--line)] overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[var(--brand)] transition-all"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                  <div className="mt-1.5 flex items-center justify-between text-[11px] text-[var(--muted)]">
                    <span className="font-semibold text-[var(--fg)]">{stageInfo.label}</span>
                    <span>{s.owner}</span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Quick Team Notes + Recent Activity */}
      <div className="grid grid-cols-1 lg:grid-cols-[1.65fr_1fr] gap-4">
        <div className="bg-[var(--surface)] border border-[var(--line)] rounded-2xl p-4 sm:p-5 dbc-shadow min-w-0 flex flex-col gap-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="w-9 h-9 rounded-[10px] bg-[var(--brand-t)] text-[var(--brand-fg)] inline-flex items-center justify-center shrink-0">
                <MessageSquarePlus className="w-4 h-4" />
              </span>
              <div className="min-w-0">
                <h2 className="text-base font-extrabold text-[var(--fg)] leading-tight">
                  Quick team notes
                </h2>
                <p className="text-xs text-[var(--muted)] truncate">
                  Fast daily operational annotations · {noteWeekObj ? `Linked to Wk ${noteWeekObj.weekNo}` : 'Operations log'} · {isCloudMode ? 'Live sync' : 'Local PC'}
                </p>
              </div>
            </div>

            <div className="flex items-center border border-[var(--line2)] rounded-lg overflow-hidden bg-[var(--bg)] shrink-0">
              {(
                [
                  ['open', `Open (${openNotesCount})`],
                  ['today', `Today (${todayNotesCount})`],
                  ['all', `All (${sortedNotes.length})`],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setNoteFilter(key)}
                  className={`px-2.5 py-1 text-[11px] font-bold transition-colors ${
                    noteFilter === key
                      ? 'bg-[var(--brand)] text-white'
                      : 'text-[var(--muted)] hover:text-[var(--fg)]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <form onSubmit={handlePostQuickNote} className="flex flex-col sm:flex-row gap-2">
            <select
              aria-label="Note category"
              value={noteTag}
              onChange={(e) => setNoteTag(e.target.value as CommentTopicTag)}
              className="sm:w-[138px] px-2.5 py-2 text-xs font-semibold bg-[var(--bg)] border border-[var(--line2)] rounded-[10px] text-[var(--fg)] focus:outline-none focus:border-[var(--brand)] shrink-0"
            >
              {NOTE_TAGS.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
            <input
              type="text"
              value={noteMessage}
              onChange={(e) => setNoteMessage(e.target.value.slice(0, 1000))}
              placeholder={`Add a quick operational note as ${profile.name}...`}
              className="flex-1 min-w-0 px-3 py-2 text-xs bg-[var(--bg)] border border-[var(--line2)] rounded-[10px] text-[var(--fg)] focus:outline-none focus:border-[var(--brand)]"
            />
            <button
              type="submit"
              disabled={!noteMessage.trim() || postingNote}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-[10px] bg-[var(--brand)] text-white text-xs font-bold hover:bg-[var(--brand-d)] disabled:opacity-40 whitespace-nowrap shrink-0"
            >
              <Send className="w-3.5 h-3.5" />
              {postingNote ? 'Posting...' : 'Post note'}
            </button>
          </form>

          {visibleNotes.length === 0 ? (
            <div className="py-6 text-center rounded-xl border border-dashed border-[var(--line)] bg-[var(--bg)]">
              <b className="block text-sm text-[var(--fg)] mb-0.5">
                {noteFilter === 'today'
                  ? 'No daily notes logged today'
                  : noteFilter === 'open'
                  ? 'No open operational notes'
                  : 'No team notes yet'}
              </b>
              <span className="text-xs text-[var(--muted)]">
                Post a quick update on containers, B/L holds, carrier delays, or bank follow-ups above.
              </span>
            </div>
          ) : (
            <div className="max-h-[280px] overflow-y-auto space-y-2 pr-0.5">
              {visibleNotes.slice(0, 12).map((note) => {
                const canDelete =
                  isSupervisor ||
                  !isCloudMode ||
                  (currentUserUid !== null && note.authorUid === currentUserUid);
                const weekLabel = note.weekId.startsWith('wk-')
                  ? `Wk ${note.weekId.replace('wk-', '')}`
                  : note.weekId;
                return (
                  <div
                    key={note.id}
                    className={`flex items-start gap-2.5 p-3 rounded-xl border transition-colors ${
                      note.resolved
                        ? 'bg-[var(--soft)] border-[var(--line2)] opacity-75'
                        : 'bg-[var(--bg)] border-[var(--line)]'
                    }`}
                  >
                    <OfficerAvatar name={note.authorName} />
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[var(--muted)]">
                        <strong className="text-xs text-[var(--fg)]">{note.authorName}</strong>
                        <StatusLabel
                          status={note.tag}
                          tone={
                            note.tag === 'Bottleneck'
                              ? 'bad'
                              : note.tag === 'Bank & Pay' || note.tag === 'Decision'
                              ? 'warn'
                              : 'info'
                          }
                        />
                        <span className="font-mono-nums">{weekLabel}</span>
                        <span>· {formatNoteTimestamp(note.createdAtIso)}</span>
                      </div>
                      <p className="text-xs text-[var(--fg)] leading-relaxed whitespace-pre-wrap">
                        {note.message}
                      </p>
                      <div className="flex items-center gap-3 pt-0.5">
                        <button
                          type="button"
                          onClick={() => onToggleCommentResolved(note)}
                          className={`inline-flex items-center gap-1 text-[11px] font-bold hover:underline ${
                            note.resolved ? 'text-[var(--muted)]' : 'text-[var(--brand-fg)]'
                          }`}
                        >
                          {note.resolved ? (
                            <>
                              <RotateCcw className="w-3 h-3" /> Reopen
                            </>
                          ) : (
                            <>
                              <CheckCircle2 className="w-3 h-3" /> Done
                            </>
                          )}
                        </button>
                        {canDelete && (
                          <button
                            type="button"
                            onClick={() => onDeleteComment(note.id)}
                            className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--faint)] hover:text-[var(--bad)]"
                            aria-label="Delete note"
                          >
                            <Trash2 className="w-3 h-3" /> Delete
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="bg-[var(--surface)] border border-[var(--line)] rounded-2xl p-4 sm:p-5 dbc-shadow min-w-0">
          <div className="mb-3">
            <h2 className="text-base font-extrabold text-[var(--fg)]">Recent activity</h2>
          </div>
          {recentActivity.length === 0 ? (
            <div className="py-8 text-center text-[var(--muted)]">
              <b className="block text-sm text-[var(--fg)] mb-1">No activity yet</b>
              <span className="text-xs">Changes the team makes will show here.</span>
            </div>
          ) : (
            <div className="divide-y divide-[var(--line)]">
              {recentActivity.map((act) => (
                <div key={act.id} className="flex items-center gap-3 py-2.5">
                  <OfficerAvatar name={act.who} />
                  <div className="min-w-0 flex-1">
                    <div className="text-[13px] font-semibold text-[var(--fg)] leading-snug">
                      {act.text}
                    </div>
                    <small className="text-xs text-[var(--muted)]">{timeAgo(act.at)}</small>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Team Workload & Completion Scorecard */}
      <TeamScorecard
        weeks={weeks}
        docMeta={docMeta}
        compact
        onOpenTeam={() => onNavigate('team')}
      />

      {/* Team Directory */}
      <div className="bg-[var(--surface)] border border-[var(--line)] rounded-2xl p-4 sm:p-5 dbc-shadow min-w-0">
        <div className="flex items-center justify-between gap-3 flex-wrap mb-4">
          <div>
            <h2 className="text-base font-extrabold text-[var(--fg)]">Team</h2>
            <p className="text-xs text-[var(--muted)]">Who is doing what</p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('team')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--line2)] bg-[var(--surface)] text-xs font-bold text-[var(--fg)] hover:bg-[var(--soft)]"
          >
            Open team
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[DIRECTOR_PROFILE, ...TEAM_ROSTER].map((member) => (
            <div key={member.id} className="flex items-start gap-3">
              <OfficerAvatar name={member.name} size="lg" />
              <div className="min-w-0">
                <h3 className="text-sm font-extrabold text-[var(--fg)] truncate">{member.name}</h3>
                <small className="block text-xs text-[var(--muted)] leading-snug">
                  {member.roleTitle}
                </small>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
