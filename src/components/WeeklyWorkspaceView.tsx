import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  Columns2,
  Copy,
  Download,
  FileSpreadsheet,
  FileText,
  History,
  Mail,
  Maximize2,
  MessageSquare,
  Minimize2,
  Moon,
  Pencil,
  Plus,
  Printer,
  Save,
  Ship,
  Sun,
  Trash2,
  Truck,
  Wallet,
  X,
} from 'lucide-react';
import {
  ChallengeCode,
  CommentTopicTag,
  MonthlyPlan,
  WeekComment,
  WeeklyEntry,
} from '../types/logistics';
import {
  computeWeekSummary,
  DashboardComputation,
  formatMoneyFull,
  weekHasAnyData,
} from '../utils/calculations';
import {
  applyCarryForward,
  buildCarryForwardPreview,
  CarryForwardCategoryKey,
  computeWeeklyDeltas,
  DOCS_TO_SEND_STATUSES,
  exportWeeklySummaryCsv,
  formatCompactUsd,
  formatShortDate,
  formatWeeklyMinutesEmail,
  formatWeeklyMinutesWhatsApp,
  isIsoDate,
  isUrgentContractStatus,
  loadCustomBanks,
  loadCustomLogisticsStatuses,
  LOGISTICS_CONTRACT_STATUSES,
  saveCustomBank,
  saveCustomLogisticsStatus,
  STANDARD_BANKS,
  syncEscalationActions,
  todayIso,
} from '../utils/portalHelpers';
import { TEAM_ROSTER } from '../data/initialWorkbook';
import { BrandLogo } from './BrandLogo';
import { DatePickerCell } from './DatePickerCell';
import { ModalDialog, OfficerAvatar } from './PortalPrimitives';
import { StatusLabel } from './StatusText';
import { WeekChatSidebar } from './WeekChatSidebar';

interface WeeklyWorkspaceViewProps {
  computed: DashboardComputation;
  months: MonthlyPlan[];
  weeks: WeeklyEntry[];
  selectedWeekId: string;
  onSelectWeek: (weekId: string) => void;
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

type SubViewMode = 'minute' | 'dashboard' | 'monthly-special' | 'report';
type DashboardSectionFilter = 'all' | 'logistics' | 'documentation' | 'finance';

const CHALLENGE_CODES: ChallengeCode[] = ['BL', 'DOC', 'BNK', 'SHP', 'CUS', 'INT', 'EXT', ''];

export const WeeklyWorkspaceView: React.FC<WeeklyWorkspaceViewProps> = ({
  computed,
  months,
  weeks,
  selectedWeekId,
  onSelectWeek,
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
  customBanks: syncedCustomBanks,
  customLogisticsStatuses: syncedCustomLogStatuses,
  onAddCustomBank,
  onAddCustomLogisticsStatus,
  onOpenActions,
}) => {
  const sortedMonths = useMemo(() => [...months].sort((a, b) => a.order - b.order), [months]);
  const sortedWeeks = useMemo(() => [...weeks].sort((a, b) => a.order - b.order), [weeks]);

  const currentWeekSource = useMemo(
    () => sortedWeeks.find((w) => w.id === selectedWeekId) || sortedWeeks[0],
    [sortedWeeks, selectedWeekId]
  );

  const previousWeek = useMemo(() => {
    const idx = sortedWeeks.findIndex((w) => w.id === currentWeekSource?.id);
    if (idx <= 0) return null;
    // Prefer the closest preceding week chronologically
    return sortedWeeks[idx - 1];
  }, [sortedWeeks, currentWeekSource]);

  const [subView, setSubView] = useState<SubViewMode>('minute');
  const [dashboardSection, setDashboardSection] = useState<DashboardSectionFilter>('all');
  const [chatOpen, setChatOpen] = useState(true);
  const [tvReportOpen, setTvReportOpen] = useState(false);
  const [tvPresentationMode, setTvPresentationMode] = useState<'auto' | 'light' | 'dark'>('auto');
  const [draftWeek, setDraftWeek] = useState<WeeklyEntry>(currentWeekSource);
  const [isDirty, setIsDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState('');
  const [waCopied, setWaCopied] = useState(false);
  const [shareBriefOpen, setShareBriefOpen] = useState(false);
  const [shareBriefTab, setShareBriefTab] = useState<'whatsapp' | 'email'>('whatsapp');
  const [emailCopied, setEmailCopied] = useState(false);
  const [reportSections, setReportSections] = useState({
    kpis: true,
    logistics: true,
    docs: true,
    payments: true,
    costs: true,
    signoff: true,
  });
  const [auditOpen, setAuditOpen] = useState(false);
  const [carryModalOpen, setCarryModalOpen] = useState(false);
  const [carrySelection, setCarrySelection] = useState<Record<CarryForwardCategoryKey, boolean>>({
    assignments: true,
    plannedVessels: true,
    docsWaiting: true,
    docsToSend: true,
    payments: true,
    actions: true,
  });

  // Custom bank manager for H. Payment Status (synced via Firestore + localStorage fallback)
  const [localCustomBanks, setLocalCustomBanks] = useState<string[]>(() => loadCustomBanks());
  const customBanks = useMemo(
    () => Array.from(new Set([...(syncedCustomBanks || []), ...localCustomBanks])),
    [syncedCustomBanks, localCustomBanks]
  );
  const [editingBankKey, setEditingBankKey] = useState<string | null>(null);
  const [customBankInput, setCustomBankInput] = useState('');

  // Custom status manager for Logistics D. Assigned Contracts (synced via Firestore + localStorage fallback)
  const [localCustomLogStatuses, setLocalCustomLogStatuses] = useState<string[]>(() =>
    loadCustomLogisticsStatuses()
  );
  const customLogStatuses = useMemo(
    () => Array.from(new Set([...(syncedCustomLogStatuses || []), ...localCustomLogStatuses])),
    [syncedCustomLogStatuses, localCustomLogStatuses]
  );
  const [editingLogStatusIdx, setEditingLogStatusIdx] = useState<number | null>(null);
  const [customLogStatusInput, setCustomLogStatusInput] = useState('');

  const availableBanks = useMemo(() => {
    const merged = [...STANDARD_BANKS, ...customBanks];
    return Array.from(new Set(merged));
  }, [customBanks]);

  const availableLogStatuses = useMemo(() => {
    const merged = [...LOGISTICS_CONTRACT_STATUSES, ...customLogStatuses];
    return Array.from(new Set(merged));
  }, [customLogStatuses]);

  const carryPreview = useMemo(
    () => (previousWeek ? buildCarryForwardPreview(previousWeek, draftWeek) : null),
    [previousWeek, draftWeek]
  );

  const escalationCheck = useMemo(
    () => syncEscalationActions(draftWeek, activeOfficerName),
    [draftWeek, activeOfficerName]
  );

  // Directly auto-add newly triggered Rule of 3 & urgent assigned contracts to Actions tab
  const lastAutoEscalationRef = React.useRef<string>('');
  useEffect(() => {
    if (escalationCheck.addedLabels.length === 0) return;
    // Wait until contract numbers look complete (at least 3 chars) so partial typing isn't escalated
    const hasPartialUrgent = escalationCheck.urgentAssignments.some(
      (u) => u.contractNo.trim().length > 0 && u.contractNo.trim().length < 3
    );
    if (hasPartialUrgent && !escalationCheck.ruleOf3Triggered) return;

    const sig = `${draftWeek.id}::${escalationCheck.addedLabels.slice().sort().join('|')}`;
    if (lastAutoEscalationRef.current === sig) return;

    const timer = setTimeout(() => {
      lastAutoEscalationRef.current = sig;
      const summary = `Auto-escalated to Actions: ${escalationCheck.addedLabels.join(', ')}`;
      void onSaveWeek(escalationCheck.nextWeek, summary);
      setDraftWeek(structuredClone(escalationCheck.nextWeek));
      setSavedNotice(
        `Auto-added ${escalationCheck.addedLabels.length} alert${
          escalationCheck.addedLabels.length === 1 ? '' : 's'
        } to Actions`
      );
    }, 650);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    draftWeek.id,
    escalationCheck.ruleOf3Triggered,
    escalationCheck.ruleOf3Count,
    escalationCheck.addedLabels.join('|'),
  ]);

  const auditEntries = useMemo(
    () => (Array.isArray(draftWeek.auditTrail) ? draftWeek.auditTrail : []),
    [draftWeek.auditTrail]
  );
  const latestAudit = auditEntries[0] || null;

  const formatAuditTime = (iso: string): string => {
    try {
      const dt = new Date(iso);
      if (Number.isNaN(dt.getTime())) return iso;
      return dt.toLocaleString('en-GB', {
        day: 'numeric',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return iso;
    }
  };

  const clueRows = useMemo(
    () =>
      draftWeek.lastWeekClue
        .map((row, rawIndex) => ({ row, rawIndex }))
        .filter(({ row }) => row.entryKind !== 'assignment'),
    [draftWeek.lastWeekClue]
  );

  const assignmentRows = useMemo(
    () =>
      draftWeek.lastWeekClue
        .map((row, rawIndex) => ({ row, rawIndex }))
        .filter(({ row }) => row.entryKind === 'assignment'),
    [draftWeek.lastWeekClue]
  );

  // Show chat sidebar automatically except on the full-width Weekly Report view unless user reopens it
  const effectiveChatOpen = chatOpen && subView !== 'report';

  const openChatCount = useMemo(
    () => comments.filter((c) => c.weekId === draftWeek.id && !c.resolved).length,
    [comments, draftWeek.id]
  );

  const currentMonthSource = useMemo(
    () => sortedMonths.find((m) => m.monthKey === currentWeekSource?.monthKey) || sortedMonths[0],
    [sortedMonths, currentWeekSource]
  );

  const [draftMonth, setDraftMonth] = useState<MonthlyPlan>(currentMonthSource);
  const [monthDirty, setMonthDirty] = useState(false);
  const [savingMonth, setSavingMonth] = useState(false);

  useEffect(() => {
    if (currentWeekSource) {
      setDraftWeek(structuredClone(currentWeekSource));
      setIsDirty(false);
    }
  }, [currentWeekSource]);

  useEffect(() => {
    if (currentMonthSource) {
      setDraftMonth(structuredClone(currentMonthSource));
      setMonthDirty(false);
    }
  }, [currentMonthSource]);

  const monthWeeks = useMemo(
    () => sortedWeeks.filter((w) => w.monthKey === currentWeekSource?.monthKey),
    [sortedWeeks, currentWeekSource]
  );

  const liveSummary = useMemo(
    () =>
      computeWeekSummary(
        draftWeek,
        currentMonthSource,
        monthWeeks.length || 4,
        onTrackThreshold,
        atRiskThreshold
      ),
    [draftWeek, currentMonthSource, monthWeeks.length, onTrackThreshold, atRiskThreshold]
  );

  const prevWeekDeltas = useMemo(() => {
    if (!previousWeek) return null;
    const prevSummary = computed.weekSummaries.find((ws) => ws.week.id === previousWeek.id);
    return computeWeeklyDeltas(liveSummary, prevSummary);
  }, [previousWeek, computed.weekSummaries, liveSummary]);

  const updateWeekDraft = (updater: (prev: WeeklyEntry) => WeeklyEntry) => {
    setDraftWeek((prev) => updater(prev));
    setIsDirty(true);
    setSavedNotice('');
  };

  const handleSaveWeekClick = async () => {
    setSaving(true);
    try {
      const normalized: WeeklyEntry = {
        ...draftWeek,
        attendees: draftWeek.attendees.slice(0, 300),
        docsWaiting: {
          icoAnnexQuality: draftWeek.docsWaiting.icoAnnexQuality
            .map((s) => s.trim())
            .filter(Boolean)
            .slice(0, 25),
          originalBl: draftWeek.docsWaiting.originalBl
            .map((s) => s.trim())
            .filter(Boolean)
            .slice(0, 25),
          blCorrection: draftWeek.docsWaiting.blCorrection
            .map((s) => s.trim())
            .filter(Boolean)
            .slice(0, 25),
          draftBl: draftWeek.docsWaiting.draftBl
            .map((s) => s.trim())
            .filter(Boolean)
            .slice(0, 25),
        },
        signOff: {
          ...draftWeek.signOff,
          preparedBy: draftWeek.signOff.preparedBy || activeOfficerName,
        },
      };
      const { nextWeek, addedLabels } = syncEscalationActions(normalized, activeOfficerName);
      const summary =
        addedLabels.length > 0
          ? `Saved Week ${draftWeek.weekNo} + escalated ${addedLabels.join(', ')}`
          : `Saved Week ${draftWeek.weekNo}`;
      await onSaveWeek(nextWeek, summary);
      setIsDirty(false);
      setSavedNotice(
        addedLabels.length > 0
          ? `Saved Wk ${draftWeek.weekNo} · Escalated ${addedLabels.length} to Actions`
          : `Saved Wk ${draftWeek.weekNo}`
      );
    } finally {
      setSaving(false);
    }
  };

  const handleOpenCarryModal = () => {
    if (!carryPreview) return;
    setCarrySelection({
      assignments: carryPreview.candidates.assignments.length > 0,
      plannedVessels: carryPreview.candidates.plannedVessels.length > 0,
      docsWaiting:
        carryPreview.candidates.docsWaiting.icoAnnexQuality.length +
          carryPreview.candidates.docsWaiting.originalBl.length +
          carryPreview.candidates.docsWaiting.blCorrection.length +
          carryPreview.candidates.docsWaiting.draftBl.length >
        0,
      docsToSend: carryPreview.candidates.docsToSend.length > 0,
      payments:
        carryPreview.candidates.paymentsWaiting.length +
          carryPreview.candidates.paymentsOverdue.length >
        0,
      actions: carryPreview.candidates.actions.length > 0,
    });
    setCarryModalOpen(true);
  };

  const handleConfirmCarryForward = async () => {
    if (!carryPreview) return;
    const { nextWeek, totalAdded, summaryParts } = applyCarryForward(
      draftWeek,
      carryPreview,
      carrySelection
    );
    if (totalAdded === 0) {
      setCarryModalOpen(false);
      return;
    }
    const { nextWeek: escalatedWeek, addedLabels } = syncEscalationActions(
      nextWeek,
      activeOfficerName
    );
    const summary = `Carried forward from Wk ${carryPreview.prevWeekNo}: ${summaryParts.join(', ')}${
      addedLabels.length > 0 ? ` (+ escalated ${addedLabels.join(', ')})` : ''
    }`;
    setSaving(true);
    try {
      await onSaveWeek(escalatedWeek, summary);
      setDraftWeek(structuredClone(escalatedWeek));
      setIsDirty(false);
      setCarryModalOpen(false);
      setSavedNotice(`Carried ${totalAdded} item${totalAdded === 1 ? '' : 's'} from Wk ${carryPreview.prevWeekNo}`);
    } finally {
      setSaving(false);
    }
  };

  const handleSyncEscalationsNow = async () => {
    const { nextWeek, addedLabels } = syncEscalationActions(draftWeek, activeOfficerName);
    if (addedLabels.length === 0) return;
    setSaving(true);
    try {
      await onSaveWeek(
        nextWeek,
        `Auto-escalated to Actions: ${addedLabels.join(', ')}`
      );
      setDraftWeek(structuredClone(nextWeek));
      setIsDirty(false);
      setSavedNotice(`Added ${addedLabels.length} alert${addedLabels.length === 1 ? '' : 's'} to Actions`);
    } finally {
      setSaving(false);
    }
  };

  const handleExportMinutesPdf = async () => {
    const { exportWeeklyMinutesPdf } = await import('../utils/pdfExport');
    exportWeeklyMinutesPdf({
      week: draftWeek,
      monthLabel: currentMonthSource.label,
      summary: liveSummary,
    });
  };

  const handleExportWeekCsv = () => {
    exportWeeklySummaryCsv({
      computed: {
        ...computed,
        weekSummaries: computed.weekSummaries.map((ws) =>
          ws.week.id === draftWeek.id ? liveSummary : ws
        ),
      },
      focusWeekId: draftWeek.id,
    });
  };

  const handleExportWeekExcel = async () => {
    const { exportWeeklyShipmentAndDocsExcel } = await import('../utils/excelExport');
    await exportWeeklyShipmentAndDocsExcel({
      week: draftWeek,
      monthLabel: currentMonthSource.label,
      preparedBy: activeOfficerName,
      planPace: liveSummary.planPace,
    });
  };

  const handleCopyWhatsApp = async () => {
    const text = formatWeeklyMinutesWhatsApp({
      week: draftWeek,
      monthLabel: currentMonthSource.label,
      summary: liveSummary,
    });
    try {
      await navigator.clipboard.writeText(text);
      setWaCopied(true);
      setTimeout(() => setWaCopied(false), 2200);
    } catch {
      // Fallback via temporary textarea if clipboard permission is restricted
      const ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      setWaCopied(true);
      setTimeout(() => setWaCopied(false), 2200);
    }
  };

  const whatsappBriefText = useMemo(
    () =>
      formatWeeklyMinutesWhatsApp({
        week: draftWeek,
        monthLabel: currentMonthSource.label,
        summary: liveSummary,
      }),
    [draftWeek, currentMonthSource.label, liveSummary]
  );

  const emailBrief = useMemo(
    () =>
      formatWeeklyMinutesEmail({
        week: draftWeek,
        monthLabel: currentMonthSource.label,
        summary: liveSummary,
      }),
    [draftWeek, currentMonthSource.label, liveSummary]
  );

  const handleCopyTextFallback = async (text: string, onDone: () => void) => {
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
    onDone();
  };

  // Keyboard shortcut: Ctrl+S / Cmd+S saves current week draft when dirty
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        if (isDirty && !saving) {
          void handleSaveWeekClick();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  const handleSaveMonthClick = async () => {
    setSavingMonth(true);
    try {
      await onSaveMonth(draftMonth);
      setMonthDirty(false);
      setSavedNotice(`Saved ${draftMonth.label} Special Review`);
    } finally {
      setSavingMonth(false);
    }
  };

  const handleSelectMonth = (monthKey: string) => {
    const firstWeek = sortedWeeks.find((w) => w.monthKey === monthKey);
    if (firstWeek) {
      onSelectWeek(firstWeek.id);
    }
  };

  const toggleAttendee = (name: string) => {
    const current = draftWeek.attendees
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const exists = current.includes(name);
    const next = exists ? current.filter((n) => n !== name) : [...current, name];
    updateWeekDraft((w) => ({ ...w, attendees: next.join(', ').slice(0, 300) }));
  };

  const docCode =
    subView === 'minute'
      ? `DBC/LOG/MM/WK-W${String(draftWeek.weekNo).padStart(2, '0')}`
      : subView === 'dashboard'
      ? `DBC/LOG/MM/WD-W${String(draftWeek.weekNo).padStart(2, '0')}`
      : subView === 'report'
      ? `DBC/LOG/MM/WR-W${String(draftWeek.weekNo).padStart(2, '0')}`
      : `DBC/LOG/MM/MS-${draftMonth.shortLabel.toUpperCase()}`;

  return (
    <div className="space-y-5">
      {/* Month & Week Selector Strip */}
      <div className="bg-[var(--surface)] border border-[var(--line)] rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {sortedMonths.map((m) => {
            const active = m.monthKey === currentMonthSource.monthKey;
            return (
              <button
                key={m.monthKey}
                type="button"
                onClick={() => handleSelectMonth(m.monthKey)}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-[var(--brand)] text-white'
                    : 'bg-[var(--soft)] text-[var(--muted)] hover:bg-[var(--line)]'
                }`}
              >
                {m.shortLabel}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[var(--line)]">
          <div className="flex flex-wrap items-center gap-1.5">
            {monthWeeks.map((w) => {
              const active = w.id === draftWeek.id;
              const populated = weekHasAnyData(w);
              return (
                <button
                  key={w.id}
                  type="button"
                  onClick={() => onSelectWeek(w.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-[var(--fg)] text-white border-[var(--fg)]'
                      : populated
                      ? 'bg-[var(--surface)] text-[var(--brand-fg)] border-[var(--brand)] hover:bg-[var(--soft)]'
                      : 'bg-[var(--bg)] text-[var(--muted)] border-[var(--line)] hover:bg-[var(--soft)]'
                  }`}
                >
                  Wk {w.weekNo} · {w.meetingDate.replace('Mon ', '')}
                </button>
              );
            })}
          </div>

          <div className="text-xs text-[var(--muted)] font-mono-nums">
            {docCode}
          </div>
        </div>
      </div>

      {/* Active Week Summary & Save Bar */}
      <div className="bg-[var(--surface)] border border-[var(--line)] rounded-xl p-4 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--muted)]">
            <span className="font-semibold text-[var(--fg)]">
              Week {draftWeek.weekNo} ({draftWeek.weekRange})
            </span>
            <span>·</span>
            <span>{currentMonthSource.label}</span>
            <span>·</span>
            <span className="font-mono-nums">
              Loaded: <strong className="text-[var(--fg)]">{liveSummary.containersLoaded ?? 0}</strong> /{' '}
              {liveSummary.planPace.toFixed(1)} pace
            </span>
            <span>·</span>
            <StatusLabel status={liveSummary.status} />
            <div className="relative">
              <button
                type="button"
                onClick={() => setAuditOpen((v) => !v)}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-[var(--line)] bg-[var(--bg)] text-[11px] font-medium text-[var(--muted)] hover:text-[var(--fg)] hover:border-[var(--brand)] transition-colors"
                title="View recent officer edit history for this week"
              >
                <History className="w-3 h-3 text-[var(--brand-fg)]" />
                {latestAudit ? (
                  <span>
                    Last edited by <strong className="text-[var(--fg)]">{latestAudit.who}</strong> ·{' '}
                    {formatAuditTime(latestAudit.at)}
                  </span>
                ) : (
                  <span>History ({auditEntries.length})</span>
                )}
              </button>
              {auditOpen && (
                <div className="absolute left-0 top-[calc(100%+6px)] w-80 max-w-[90vw] bg-[var(--surface)] border border-[var(--line)] rounded-xl shadow-xl p-3 z-40 space-y-2">
                  <div className="flex items-center justify-between border-b border-[var(--line)] pb-1.5">
                    <span className="text-xs font-bold text-[var(--fg)]">
                      Week {draftWeek.weekNo} Edit History
                    </span>
                    <button
                      type="button"
                      onClick={() => setAuditOpen(false)}
                      className="p-0.5 text-[var(--muted)] hover:text-[var(--fg)]"
                      aria-label="Close history"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  {auditEntries.length === 0 ? (
                    <div className="py-3 text-center text-[11px] text-[var(--muted)]">
                      No edits logged yet. Saving this week will record who updated it.
                    </div>
                  ) : (
                    <div className="max-h-56 overflow-y-auto divide-y divide-[var(--line)]">
                      {auditEntries.map((entry, i) => (
                        <div key={`${entry.at}-${i}`} className="py-2 text-[11px] space-y-0.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-bold text-[var(--fg)]">{entry.who}</span>
                            <span className="text-[10px] text-[var(--faint)] font-mono-nums">
                              {formatAuditTime(entry.at)}
                            </span>
                          </div>
                          <div className="text-[var(--muted)] leading-snug">{entry.summary}</div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1 pt-1">
            <button
              type="button"
              onClick={() => setSubView('minute')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                subView === 'minute'
                  ? 'bg-[var(--brand)] text-white'
                  : 'text-[var(--muted)] hover:bg-[var(--soft)]'
              }`}
            >
              1. Weekly Meeting Minute
            </button>
            <button
              type="button"
              onClick={() => setSubView('dashboard')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                subView === 'dashboard'
                  ? 'bg-[var(--brand)] text-white'
                  : 'text-[var(--muted)] hover:bg-[var(--soft)]'
              }`}
            >
              2. Weekly Dashboard (A–I)
            </button>
            <button
              type="button"
              onClick={() => setSubView('monthly-special')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                subView === 'monthly-special'
                  ? 'bg-[var(--brand)] text-white'
                  : 'text-[var(--muted)] hover:bg-[var(--soft)]'
              }`}
            >
              3. Monthly Special ({currentMonthSource.shortLabel})
            </button>
            <button
              type="button"
              onClick={() => setSubView('report')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                subView === 'report'
                  ? 'bg-[var(--brand)] text-white'
                  : 'text-[var(--muted)] hover:bg-[var(--soft)]'
              }`}
            >
              <Columns2 className="w-3.5 h-3.5" />
              4. Weekly Report (Together)
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {savedNotice && (
            <span className="inline-flex items-center gap-1 text-xs font-medium text-[var(--good)]">
              <Check className="w-3.5 h-3.5" />
              {savedNotice}
            </span>
          )}
          {previousWeek && subView !== 'monthly-special' && (
            <button
              type="button"
              onClick={handleOpenCarryModal}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[var(--line)] bg-[var(--surface)] text-xs font-semibold text-[var(--fg)] hover:bg-[var(--brand-t)] hover:border-[var(--brand)] whitespace-nowrap shrink-0 transition-colors"
              title={`Carry unfinished items from Week ${previousWeek.weekNo} into Week ${draftWeek.weekNo}`}
            >
              <ArrowRight className="w-3.5 h-3.5 text-[var(--brand-fg)]" />
              Carry from Wk {previousWeek.weekNo}
              {carryPreview && carryPreview.totalAvailable > 0 && (
                <span className="px-1.5 py-0.5 rounded bg-[var(--brand-t)] text-[var(--brand-fg)] text-[10px] font-bold font-mono-nums">
                  {carryPreview.totalAvailable}
                </span>
              )}
            </button>
          )}
          <button
            type="button"
            onClick={handleCopyWhatsApp}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[var(--line)] bg-[var(--surface)] text-xs font-semibold text-[var(--fg)] hover:bg-[var(--soft)] whitespace-nowrap shrink-0 transition-colors"
            title="Copy formatted Monday meeting summary for WhatsApp"
          >
            {waCopied ? (
              <Check className="w-3.5 h-3.5 text-[var(--good)]" />
            ) : (
              <Copy className="w-3.5 h-3.5 text-[var(--brand-fg)]" />
            )}
            {waCopied ? 'Copied!' : 'Copy WhatsApp'}
          </button>
          <button
            type="button"
            onClick={handleExportWeekExcel}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[var(--line)] bg-[var(--surface)] text-xs font-semibold text-[var(--fg)] hover:bg-[var(--soft)] whitespace-nowrap shrink-0 transition-colors"
            title={`Download Week ${draftWeek.weekNo} shipments and documentation logs as formatted Excel (.xlsx)`}
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-[var(--brand-fg)]" />
            Weekly Excel
          </button>
          <button
            type="button"
            onClick={handleExportWeekCsv}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[var(--line)] bg-[var(--surface)] text-xs font-semibold text-[var(--fg)] hover:bg-[var(--soft)] whitespace-nowrap shrink-0 transition-colors"
            title={`Export Week ${draftWeek.weekNo} summary metrics as CSV`}
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-[var(--good)]" />
            Weekly CSV
          </button>
          <button
            type="button"
            onClick={handleExportMinutesPdf}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[var(--line)] bg-[var(--surface)] text-xs font-semibold text-[var(--fg)] hover:bg-[var(--soft)] whitespace-nowrap shrink-0 transition-colors"
            title="Download formatted Monday meeting minutes PDF"
          >
            <Download className="w-3.5 h-3.5 text-[var(--brand-fg)]" />
            Minutes PDF
          </button>
          <button
            type="button"
            onClick={() => setChatOpen((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
              chatOpen
                ? 'bg-[var(--brand-t)] text-[var(--brand-fg)] border-[var(--brand)]'
                : 'bg-[var(--surface)] text-[var(--fg)] border-[var(--line)] hover:bg-[var(--soft)]'
            }`}
          >
            <MessageSquare className="w-3.5 h-3.5" />
            Team Chat ({openChatCount})
          </button>
          {subView !== 'monthly-special' ? (
            <button
              type="button"
              onClick={handleSaveWeekClick}
              disabled={saving}
              className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                isDirty
                  ? 'bg-[var(--brand)] text-white hover:bg-[var(--brand-d)]'
                  : 'bg-[var(--soft)] text-[var(--fg)] hover:bg-[var(--line)]'
              }`}
            >
              <Save className="w-3.5 h-3.5" />
              {saving ? 'Saving...' : isDirty ? 'Save Week Changes' : 'Save Week'}
            </button>
          ) : (
            <button
              type="button"
              onClick={handleSaveMonthClick}
              disabled={savingMonth}
              className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                monthDirty
                  ? 'bg-[var(--brand)] text-white hover:bg-[var(--brand-d)]'
                  : 'bg-[var(--soft)] text-[var(--fg)] hover:bg-[var(--line)]'
              }`}
            >
              <Save className="w-3.5 h-3.5" />
              {savingMonth ? 'Saving...' : monthDirty ? 'Save Monthly Special' : 'Save Review'}
            </button>
          )}
        </div>
      </div>

      {/* Automatic Escalation Alert Banner (Rule of 3 B/L corrections & urgent assigned contracts) */}
      {(escalationCheck.ruleOf3Triggered || escalationCheck.urgentAssignments.length > 0) && (
        <div className="bg-[var(--bad-bg)] border border-[var(--bad)]/30 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 min-w-0">
            <AlertTriangle className="w-4 h-4 text-[var(--bad)] shrink-0 mt-0.5" />
            <div className="text-xs space-y-0.5">
              <div className="font-bold text-[var(--bad)]">
                {escalationCheck.ruleOf3Triggered &&
                  `Rule of 3 Triggered: ${escalationCheck.ruleOf3Count} B/L corrections`}
                {escalationCheck.ruleOf3Triggered &&
                  escalationCheck.urgentAssignments.length > 0 &&
                  ' · '}
                {escalationCheck.urgentAssignments.length > 0 &&
                  `${escalationCheck.urgentAssignments.length} Urgent Assigned Contract${
                    escalationCheck.urgentAssignments.length === 1 ? '' : 's'
                  }`}
              </div>
              <div className="text-[var(--fg)]/80">
                {escalationCheck.pendingActionLabels.length > 0 ? (
                  <>
                    {escalationCheck.pendingActionLabels.length} alert
                    {escalationCheck.pendingActionLabels.length === 1 ? '' : 's'} auto-adding to
                    Actions...
                  </>
                ) : (
                  'All active triggers are automatically tracked in the Actions tab.'
                )}
                {escalationCheck.urgentAssignments.length > 0 && (
                  <span className="ml-1.5 text-[var(--muted)]">
                    [{escalationCheck.urgentAssignments.map((u) => u.contractNo).slice(0, 4).join(', ')}
                    {escalationCheck.urgentAssignments.length > 4 ? '…' : ''}]
                  </span>
                )}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {escalationCheck.pendingActionLabels.length > 0 && (
              <button
                type="button"
                disabled={saving}
                onClick={handleSyncEscalationsNow}
                className="px-3 py-1.5 rounded-lg bg-[var(--bad)] text-white text-xs font-bold hover:opacity-90 disabled:opacity-60 whitespace-nowrap"
              >
                Sync to Actions ({escalationCheck.pendingActionLabels.length})
              </button>
            )}
            {onOpenActions && (
              <button
                type="button"
                onClick={onOpenActions}
                className="px-3 py-1.5 rounded-lg border border-[var(--bad)]/40 bg-[var(--surface)] text-xs font-bold text-[var(--fg)] hover:bg-[var(--soft)] whitespace-nowrap"
              >
                View Actions
              </button>
            )}
          </div>
        </div>
      )}

      {/* Main Editor + Real-Time Team Chat Sidebar */}
      <div
        className={
          effectiveChatOpen
            ? 'grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_340px] gap-5 items-start'
            : ''
        }
      >
        <div className="min-w-0">
      {/* SUBVIEW 1: WEEKLY MEETING MINUTE */}
      {subView === 'minute' && (
        <div className="space-y-5">
          {/* Meeting Header */}
          <div className="bg-[var(--surface)] border border-[var(--line)] rounded-xl p-5 space-y-4">
            <h3 className="text-sm font-semibold text-[var(--fg)]">Meeting Header &amp; Attendance</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <label className="block space-y-1">
                <span className="text-xs font-medium text-[var(--muted)]">Time</span>
                <input
                  type="text"
                  value={draftWeek.time}
                  onChange={(e) => updateWeekDraft((w) => ({ ...w, time: e.target.value }))}
                  placeholder="e.g. 09:00 AM"
                  className="w-full px-3 py-2 text-xs bg-[var(--bg)] border border-[var(--line)] rounded-lg focus:outline-none focus:border-[var(--brand)]"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs font-medium text-[var(--muted)]">Chair</span>
                <input
                  type="text"
                  value={draftWeek.chair}
                  onChange={(e) => updateWeekDraft((w) => ({ ...w, chair: e.target.value }))}
                  placeholder="Emnet Girma"
                  className="w-full px-3 py-2 text-xs bg-[var(--bg)] border border-[var(--line)] rounded-lg focus:outline-none focus:border-[var(--brand)]"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs font-medium text-[var(--muted)]">Minute Taker</span>
                <input
                  type="text"
                  value={draftWeek.minuteTaker}
                  onChange={(e) => updateWeekDraft((w) => ({ ...w, minuteTaker: e.target.value }))}
                  placeholder="Bontu / George"
                  className="w-full px-3 py-2 text-xs bg-[var(--bg)] border border-[var(--line)] rounded-lg focus:outline-none focus:border-[var(--brand)]"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs font-medium text-[var(--muted)]">Absent</span>
                <input
                  type="text"
                  value={draftWeek.absent}
                  onChange={(e) => updateWeekDraft((w) => ({ ...w, absent: e.target.value }))}
                  placeholder="None"
                  className="w-full px-3 py-2 text-xs bg-[var(--bg)] border border-[var(--line)] rounded-lg focus:outline-none focus:border-[var(--brand)]"
                />
              </label>
            </div>

            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-medium text-[var(--muted)]">
                  Attendees (click team officer to toggle)
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {TEAM_ROSTER.map((member) => {
                    const active = draftWeek.attendees.includes(member.name);
                    return (
                      <button
                        key={member.id}
                        type="button"
                        onClick={() => toggleAttendee(member.name)}
                        className={`px-2.5 py-1 rounded-md text-xs font-medium border transition-colors ${
                          active
                            ? 'bg-[var(--brand)] text-white border-[var(--brand)]'
                            : 'bg-[var(--bg)] text-[var(--muted)] border-[var(--line)] hover:bg-[var(--line)]'
                        }`}
                      >
                        {member.name}
                      </button>
                    );
                  })}
                </div>
              </div>
              <input
                type="text"
                value={draftWeek.attendees}
                onChange={(e) =>
                  updateWeekDraft((w) => ({ ...w, attendees: e.target.value.slice(0, 300) }))
                }
                placeholder="Emnet Girma, Rhobot, Bereket, Chaltu, Bontu, George"
                className="w-full px-3 py-2 text-xs bg-[var(--bg)] border border-[var(--line)] rounded-lg focus:outline-none focus:border-[var(--brand)]"
              />
            </div>
          </div>

          {/* 1. Plan vs Actual */}
          <div className="bg-[var(--surface)] border border-[var(--line)] rounded-xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-[var(--fg)]">1. Last Week Plan vs Actual</h3>
              <button
                type="button"
                disabled={draftWeek.planVsActual.length >= 20}
                onClick={() =>
                  updateWeekDraft((w) => ({
                    ...w,
                    planVsActual: [
                      ...w.planVsActual,
                      { item: '', done: '', rootCause: '', shiftedTo: '', owner: '' },
                    ],
                  }))
                }
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[var(--soft)] border border-[var(--line)] text-xs font-medium text-[var(--fg)] hover:bg-[var(--line)] disabled:opacity-40"
              >
                <Plus className="w-3.5 h-3.5" /> Add Item
              </button>
            </div>
            {draftWeek.planVsActual.length === 0 ? (
              <p className="text-xs text-[var(--faint)] py-2">No plan vs actual rows logged yet.</p>
            ) : (
              <div className="space-y-2">
                {draftWeek.planVsActual.map((row, idx) => (
                  <div key={idx} className="grid grid-cols-1 lg:grid-cols-12 gap-2 items-center border-b border-[var(--soft)] pb-2">
                    <input
                      type="text"
                      value={row.item}
                      onChange={(e) =>
                        updateWeekDraft((w) => {
                          const next = [...w.planVsActual];
                          next[idx] = { ...next[idx], item: e.target.value };
                          return { ...w, planVsActual: next };
                        })
                      }
                      placeholder="Planned activity"
                      className="lg:col-span-4 px-2.5 py-1.5 text-xs bg-[var(--bg)] border border-[var(--line)] rounded-lg"
                    />
                    <select
                      value={row.done}
                      onChange={(e) =>
                        updateWeekDraft((w) => {
                          const next = [...w.planVsActual];
                          next[idx] = { ...next[idx], done: e.target.value as typeof row.done };
                          return { ...w, planVsActual: next };
                        })
                      }
                      className="lg:col-span-1 px-2 py-1.5 text-xs bg-[var(--bg)] border border-[var(--line)] rounded-lg"
                    >
                      <option value="">Status</option>
                      <option value="Y">Y</option>
                      <option value="Partly">Partly</option>
                      <option value="N">N</option>
                    </select>
                    <input
                      type="text"
                      value={row.rootCause}
                      onChange={(e) =>
                        updateWeekDraft((w) => {
                          const next = [...w.planVsActual];
                          next[idx] = { ...next[idx], rootCause: e.target.value };
                          return { ...w, planVsActual: next };
                        })
                      }
                      placeholder="Root cause / note"
                      className="lg:col-span-3 px-2.5 py-1.5 text-xs bg-[var(--bg)] border border-[var(--line)] rounded-lg"
                    />
                    <input
                      type="text"
                      value={row.shiftedTo}
                      onChange={(e) =>
                        updateWeekDraft((w) => {
                          const next = [...w.planVsActual];
                          next[idx] = { ...next[idx], shiftedTo: e.target.value };
                          return { ...w, planVsActual: next };
                        })
                      }
                      placeholder="Shifted to"
                      className="lg:col-span-2 px-2.5 py-1.5 text-xs bg-[var(--bg)] border border-[var(--line)] rounded-lg"
                    />
                    <div className="lg:col-span-2 flex items-center gap-1">
                      <input
                        type="text"
                        value={row.owner}
                        onChange={(e) =>
                          updateWeekDraft((w) => {
                            const next = [...w.planVsActual];
                            next[idx] = { ...next[idx], owner: e.target.value };
                            return { ...w, planVsActual: next };
                          })
                        }
                        placeholder="Owner"
                        className="w-full px-2.5 py-1.5 text-xs bg-[var(--bg)] border border-[var(--line)] rounded-lg"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          updateWeekDraft((w) => ({
                            ...w,
                            planVsActual: w.planVsActual.filter((_, i) => i !== idx),
                          }))
                        }
                        className="p-1.5 text-[var(--faint)] hover:text-[var(--bad)]"
                        aria-label="Remove row"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* 2. Key Discussions */}
          <div className="bg-[var(--surface)] border border-[var(--line)] rounded-xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-[var(--fg)]">2. Key Discussions &amp; Decisions</h3>
              <button
                type="button"
                disabled={draftWeek.discussions.length >= 20}
                onClick={() =>
                  updateWeekDraft((w) => ({
                    ...w,
                    discussions: [...w.discussions, { point: '', decision: '', owner: '', due: '' }],
                  }))
                }
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[var(--soft)] border border-[var(--line)] text-xs font-medium text-[var(--fg)] hover:bg-[var(--line)] disabled:opacity-40"
              >
                <Plus className="w-3.5 h-3.5" /> Add Point
              </button>
            </div>
            {draftWeek.discussions.length === 0 ? (
              <p className="text-xs text-[var(--faint)] py-2">No discussion points recorded yet.</p>
            ) : (
              <div className="space-y-2">
                {draftWeek.discussions.map((row, idx) => (
                  <div key={idx} className="grid grid-cols-1 lg:grid-cols-12 gap-2 items-center border-b border-[var(--soft)] pb-2">
                    <input
                      type="text"
                      value={row.point}
                      onChange={(e) =>
                        updateWeekDraft((w) => {
                          const next = [...w.discussions];
                          next[idx] = { ...next[idx], point: e.target.value };
                          return { ...w, discussions: next };
                        })
                      }
                      placeholder="Discussion point"
                      className="lg:col-span-4 px-2.5 py-1.5 text-xs bg-[var(--bg)] border border-[var(--line)] rounded-lg"
                    />
                    <input
                      type="text"
                      value={row.decision}
                      onChange={(e) =>
                        updateWeekDraft((w) => {
                          const next = [...w.discussions];
                          next[idx] = { ...next[idx], decision: e.target.value };
                          return { ...w, discussions: next };
                        })
                      }
                      placeholder="Decision agreed"
                      className="lg:col-span-4 px-2.5 py-1.5 text-xs bg-[var(--bg)] border border-[var(--line)] rounded-lg"
                    />
                    <input
                      type="text"
                      value={row.owner}
                      onChange={(e) =>
                        updateWeekDraft((w) => {
                          const next = [...w.discussions];
                          next[idx] = { ...next[idx], owner: e.target.value };
                          return { ...w, discussions: next };
                        })
                      }
                      placeholder="Owner"
                      className="lg:col-span-2 px-2.5 py-1.5 text-xs bg-[var(--bg)] border border-[var(--line)] rounded-lg"
                    />
                    <div className="lg:col-span-2 flex items-center gap-1">
                      <DatePickerCell
                        value={row.due}
                        onChange={(nextIso) =>
                          updateWeekDraft((w) => {
                            const next = [...w.discussions];
                            next[idx] = { ...next[idx], due: nextIso };
                            return { ...w, discussions: next };
                          })
                        }
                        placeholder="Due date"
                        ariaLabel="Discussion due date"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          updateWeekDraft((w) => ({
                            ...w,
                            discussions: w.discussions.filter((_, i) => i !== idx),
                          }))
                        }
                        className="p-1.5 text-[var(--faint)] hover:text-[var(--bad)]"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* 3. Challenges & Actions */}
          <div className="bg-[var(--surface)] border border-[var(--line)] rounded-xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-[var(--fg)]">3. Challenges &amp; Corrective Actions</h3>
              <button
                type="button"
                disabled={draftWeek.challenges.length >= 20}
                onClick={() =>
                  updateWeekDraft((w) => ({
                    ...w,
                    challenges: [
                      ...w.challenges,
                      { challenge: '', code: 'DOC', why: '', action: '', owner: '', due: '', status: 'Open' },
                    ],
                  }))
                }
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[var(--soft)] border border-[var(--line)] text-xs font-medium text-[var(--fg)] hover:bg-[var(--line)] disabled:opacity-40"
              >
                <Plus className="w-3.5 h-3.5" /> Add Challenge
              </button>
            </div>
            {draftWeek.challenges.length === 0 ? (
              <p className="text-xs text-[var(--faint)] py-2">No challenges logged for this week.</p>
            ) : (
              <div className="space-y-2">
                {draftWeek.challenges.map((row, idx) => (
                  <div key={idx} className="grid grid-cols-1 lg:grid-cols-12 gap-2 items-center border-b border-[var(--soft)] pb-2">
                    <input
                      type="text"
                      value={row.challenge}
                      onChange={(e) =>
                        updateWeekDraft((w) => {
                          const next = [...w.challenges];
                          next[idx] = { ...next[idx], challenge: e.target.value };
                          return { ...w, challenges: next };
                        })
                      }
                      placeholder="Challenge"
                      className="lg:col-span-3 px-2.5 py-1.5 text-xs bg-[var(--bg)] border border-[var(--line)] rounded-lg"
                    />
                    <select
                      value={row.code}
                      onChange={(e) =>
                        updateWeekDraft((w) => {
                          const next = [...w.challenges];
                          next[idx] = { ...next[idx], code: e.target.value as ChallengeCode };
                          return { ...w, challenges: next };
                        })
                      }
                      className="lg:col-span-1 px-2 py-1.5 text-xs bg-[var(--bg)] border border-[var(--line)] rounded-lg"
                    >
                      {CHALLENGE_CODES.map((c) => (
                        <option key={c || 'none'} value={c}>
                          {c || 'Code'}
                        </option>
                      ))}
                    </select>
                    <input
                      type="text"
                      value={row.why}
                      onChange={(e) =>
                        updateWeekDraft((w) => {
                          const next = [...w.challenges];
                          next[idx] = { ...next[idx], why: e.target.value };
                          return { ...w, challenges: next };
                        })
                      }
                      placeholder="Root cause"
                      className="lg:col-span-2 px-2.5 py-1.5 text-xs bg-[var(--bg)] border border-[var(--line)] rounded-lg"
                    />
                    <input
                      type="text"
                      value={row.action}
                      onChange={(e) =>
                        updateWeekDraft((w) => {
                          const next = [...w.challenges];
                          next[idx] = { ...next[idx], action: e.target.value };
                          return { ...w, challenges: next };
                        })
                      }
                      placeholder="Action"
                      className="lg:col-span-2 px-2.5 py-1.5 text-xs bg-[var(--bg)] border border-[var(--line)] rounded-lg"
                    />
                    <input
                      type="text"
                      value={row.owner}
                      onChange={(e) =>
                        updateWeekDraft((w) => {
                          const next = [...w.challenges];
                          next[idx] = { ...next[idx], owner: e.target.value };
                          return { ...w, challenges: next };
                        })
                      }
                      placeholder="Owner"
                      className="lg:col-span-1 px-2 py-1.5 text-xs bg-[var(--bg)] border border-[var(--line)] rounded-lg"
                    />
                    <DatePickerCell
                      value={row.due}
                      onChange={(nextIso) =>
                        updateWeekDraft((w) => {
                          const next = [...w.challenges];
                          next[idx] = { ...next[idx], due: nextIso };
                          return { ...w, challenges: next };
                        })
                      }
                      placeholder="Due"
                      ariaLabel="Challenge due date"
                      className="lg:col-span-1"
                    />
                    <div className="lg:col-span-2 flex items-center gap-1">
                      <select
                        value={row.status}
                        onChange={(e) =>
                          updateWeekDraft((w) => {
                            const next = [...w.challenges];
                            next[idx] = { ...next[idx], status: e.target.value as 'Open' | 'Closed' | '' };
                            return { ...w, challenges: next };
                          })
                        }
                        className="w-full px-2 py-1.5 text-xs bg-[var(--bg)] border border-[var(--line)] rounded-lg"
                      >
                        <option value="Open">Open</option>
                        <option value="Closed">Closed</option>
                      </select>
                      <button
                        type="button"
                        onClick={() =>
                          updateWeekDraft((w) => ({
                            ...w,
                            challenges: w.challenges.filter((_, i) => i !== idx),
                          }))
                        }
                        className="p-1.5 text-[var(--faint)] hover:text-[var(--bad)]"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* 4. Next Week Plan & 5. Escalations */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="bg-[var(--surface)] border border-[var(--line)] rounded-xl p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-[var(--fg)]">4. Next Week Plan</h3>
                <button
                  type="button"
                  disabled={draftWeek.nextWeekPlan.length >= 20}
                  onClick={() =>
                    updateWeekDraft((w) => ({
                      ...w,
                      nextWeekPlan: [
                        ...w.nextWeekPlan,
                        { activity: '', targetDate: '', supportNeeded: '', owner: '', risk: 'M' },
                      ],
                    }))
                  }
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[var(--soft)] border border-[var(--line)] text-xs font-medium text-[var(--fg)] hover:bg-[var(--line)]"
                >
                  <Plus className="w-3.5 h-3.5" /> Add
                </button>
              </div>
              {draftWeek.nextWeekPlan.length === 0 ? (
                <p className="text-xs text-[var(--faint)]">No next-week tasks added yet.</p>
              ) : (
                <div className="space-y-2">
                  {draftWeek.nextWeekPlan.map((row, idx) => (
                    <div key={idx} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center border-b border-[var(--soft)] pb-2">
                      <input
                        type="text"
                        value={row.activity}
                        onChange={(e) =>
                          updateWeekDraft((w) => {
                            const next = [...w.nextWeekPlan];
                            next[idx] = { ...next[idx], activity: e.target.value };
                            return { ...w, nextWeekPlan: next };
                          })
                        }
                        placeholder="Activity"
                        className="sm:col-span-5 px-2.5 py-1.5 text-xs bg-[var(--bg)] border border-[var(--line)] rounded-lg"
                      />
                      <DatePickerCell
                        value={row.targetDate}
                        onChange={(nextIso) =>
                          updateWeekDraft((w) => {
                            const next = [...w.nextWeekPlan];
                            next[idx] = { ...next[idx], targetDate: nextIso };
                            return { ...w, nextWeekPlan: next };
                          })
                        }
                        placeholder="Date"
                        ariaLabel="Next week target date"
                        className="sm:col-span-2"
                      />
                      <input
                        type="text"
                        value={row.owner}
                        onChange={(e) =>
                          updateWeekDraft((w) => {
                            const next = [...w.nextWeekPlan];
                            next[idx] = { ...next[idx], owner: e.target.value };
                            return { ...w, nextWeekPlan: next };
                          })
                        }
                        placeholder="Owner"
                        className="sm:col-span-2 px-2 py-1.5 text-xs bg-[var(--bg)] border border-[var(--line)] rounded-lg"
                      />
                      <div className="sm:col-span-3 flex items-center gap-1">
                        <select
                          value={row.risk}
                          onChange={(e) =>
                            updateWeekDraft((w) => {
                              const next = [...w.nextWeekPlan];
                              next[idx] = { ...next[idx], risk: e.target.value as 'H' | 'M' | 'L' | '' };
                              return { ...w, nextWeekPlan: next };
                            })
                          }
                          className="w-full px-2 py-1.5 text-xs bg-[var(--bg)] border border-[var(--line)] rounded-lg"
                        >
                          <option value="L">Low</option>
                          <option value="M">Med</option>
                          <option value="H">High</option>
                        </select>
                        <button
                          type="button"
                          onClick={() =>
                            updateWeekDraft((w) => ({
                              ...w,
                              nextWeekPlan: w.nextWeekPlan.filter((_, i) => i !== idx),
                            }))
                          }
                          className="p-1.5 text-[var(--faint)] hover:text-[var(--bad)]"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="bg-[var(--surface)] border border-[var(--line)] rounded-xl p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-[var(--fg)]">
                  5. Escalate to Top Management (Kirubel)
                </h3>
                <button
                  type="button"
                  disabled={draftWeek.escalations.length >= 20}
                  onClick={() =>
                    updateWeekDraft((w) => ({
                      ...w,
                      escalations: [
                        ...w.escalations,
                        { decision: '', owner: 'Management', neededBy: '' },
                      ],
                    }))
                  }
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[var(--soft)] border border-[var(--line)] text-xs font-medium text-[var(--fg)] hover:bg-[var(--line)]"
                >
                  <Plus className="w-3.5 h-3.5" /> Add
                </button>
              </div>
              {draftWeek.escalations.length === 0 ? (
                <p className="text-xs text-[var(--faint)]">No escalations logged this week.</p>
              ) : (
                <div className="space-y-2">
                  {draftWeek.escalations.map((row, idx) => (
                    <div key={idx} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center border-b border-[var(--soft)] pb-2">
                      <input
                        type="text"
                        value={row.decision}
                        onChange={(e) =>
                          updateWeekDraft((w) => {
                            const next = [...w.escalations];
                            next[idx] = { ...next[idx], decision: e.target.value };
                            return { ...w, escalations: next };
                          })
                        }
                        placeholder="Decision needed from Director"
                        className="sm:col-span-7 px-2.5 py-1.5 text-xs bg-[var(--bg)] border border-[var(--line)] rounded-lg"
                      />
                      <input
                        type="text"
                        value={row.owner}
                        onChange={(e) =>
                          updateWeekDraft((w) => {
                            const next = [...w.escalations];
                            next[idx] = { ...next[idx], owner: e.target.value };
                            return { ...w, escalations: next };
                          })
                        }
                        placeholder="Owner"
                        className="sm:col-span-2 px-2 py-1.5 text-xs bg-[var(--bg)] border border-[var(--line)] rounded-lg"
                      />
                      <div className="sm:col-span-3 flex items-center gap-1">
                        <DatePickerCell
                          value={row.neededBy}
                          onChange={(nextIso) =>
                            updateWeekDraft((w) => {
                              const next = [...w.escalations];
                              next[idx] = { ...next[idx], neededBy: nextIso };
                              return { ...w, escalations: next };
                            })
                          }
                          placeholder="Needed by"
                          ariaLabel="Escalation needed by date"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            updateWeekDraft((w) => ({
                              ...w,
                              escalations: w.escalations.filter((_, i) => i !== idx),
                            }))
                          }
                          className="p-1.5 text-[var(--faint)] hover:text-[var(--bad)]"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Horizon Notes & Sign-Off */}
          <div className="bg-[var(--surface)] border border-[var(--line)] rounded-xl p-5 space-y-4">
            <h3 className="text-sm font-semibold text-[var(--fg)]">Horizon Notes &amp; Sign-Off</h3>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <label className="block space-y-1">
                <span className="text-xs font-medium text-[var(--muted)]">Weekly Focus Note</span>
                <input
                  type="text"
                  value={draftWeek.horizonNotes.weeklyNote}
                  onChange={(e) =>
                    updateWeekDraft((w) => ({
                      ...w,
                      horizonNotes: { ...w.horizonNotes, weeklyNote: e.target.value },
                    }))
                  }
                  className="w-full px-3 py-2 text-xs bg-[var(--bg)] border border-[var(--line)] rounded-lg"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs font-medium text-[var(--muted)]">Monthly Outlook Note</span>
                <input
                  type="text"
                  value={draftWeek.horizonNotes.monthlyNote}
                  onChange={(e) =>
                    updateWeekDraft((w) => ({
                      ...w,
                      horizonNotes: { ...w.horizonNotes, monthlyNote: e.target.value },
                    }))
                  }
                  className="w-full px-3 py-2 text-xs bg-[var(--bg)] border border-[var(--line)] rounded-lg"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs font-medium text-[var(--muted)]">Annual Target Note</span>
                <input
                  type="text"
                  value={draftWeek.horizonNotes.annualNote}
                  onChange={(e) =>
                    updateWeekDraft((w) => ({
                      ...w,
                      horizonNotes: { ...w.horizonNotes, annualNote: e.target.value },
                    }))
                  }
                  className="w-full px-3 py-2 text-xs bg-[var(--bg)] border border-[var(--line)] rounded-lg"
                />
              </label>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-2 border-t border-[var(--line)]">
              <label className="block space-y-1">
                <span className="text-xs font-medium text-[var(--muted)]">Prepared By</span>
                <input
                  type="text"
                  value={draftWeek.signOff.preparedBy}
                  onChange={(e) =>
                    updateWeekDraft((w) => ({
                      ...w,
                      signOff: { ...w.signOff, preparedBy: e.target.value },
                    }))
                  }
                  className="w-full px-3 py-2 text-xs bg-[var(--bg)] border border-[var(--line)] rounded-lg"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs font-medium text-[var(--muted)]">Reviewed By (Supervisor)</span>
                <input
                  type="text"
                  value={draftWeek.signOff.reviewedBy}
                  onChange={(e) =>
                    updateWeekDraft((w) => ({
                      ...w,
                      signOff: { ...w.signOff, reviewedBy: e.target.value },
                    }))
                  }
                  className="w-full px-3 py-2 text-xs bg-[var(--bg)] border border-[var(--line)] rounded-lg"
                />
              </label>
              <div className="block space-y-1">
                <span className="text-xs font-medium text-[var(--muted)]">Next Monday Meeting</span>
                <DatePickerCell
                  value={draftWeek.signOff.nextMeeting}
                  onChange={(nextIso) =>
                    updateWeekDraft((w) => ({
                      ...w,
                      signOff: { ...w.signOff, nextMeeting: nextIso },
                    }))
                  }
                  placeholder="Pick meeting date"
                  ariaLabel="Next Monday meeting date"
                  fullYear
                  className="py-2"
                />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* SUBVIEW 2: WEEKLY OPERATIONAL DASHBOARD (A–I) */}
      {subView === 'dashboard' && (
        <div className="space-y-5">
          {/* Team Section Switcher Bar */}
          <div className="bg-[var(--surface)] border border-[var(--line)] rounded-xl p-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'all', label: 'All Sections (A–I)', icon: null },
                  { id: 'logistics', label: 'Logistics Team (A–D)', icon: <Truck className="w-3.5 h-3.5" /> },
                  { id: 'documentation', label: 'Documentation Team (E–G)', icon: <Ship className="w-3.5 h-3.5" /> },
                  { id: 'finance', label: 'Payments & Costs (H–I)', icon: <Wallet className="w-3.5 h-3.5" /> },
                ] as const
              ).map((tab) => {
                const active = dashboardSection === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setDashboardSection(tab.id)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-[var(--brand)] text-white'
                        : 'bg-[var(--soft)] text-[var(--muted)] hover:text-[var(--fg)] hover:bg-[var(--line)]'
                    }`}
                  >
                    {tab.icon}
                    {tab.label}
                  </button>
                );
              })}
            </div>
            <button
              type="button"
              onClick={() => setSubView('report')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--brand)]/40 bg-[var(--brand-t)] text-[var(--brand-fg)] text-xs font-bold hover:bg-[var(--brand-t2)] whitespace-nowrap transition-colors"
            >
              <Columns2 className="w-3.5 h-3.5" />
              View Combined Report (A–I Together)
            </button>
          </div>

          {/* LOGISTICS TEAM: A, B, C */}
          {(dashboardSection === 'all' || dashboardSection === 'logistics') && (
          <div className="bg-[var(--surface)] border border-[var(--line)] rounded-xl p-5 space-y-5">
            <div className="border-b border-[var(--line)] pb-3 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-[var(--fg)]">
                  Logistics Team Operations (Rhobot · Bereket · Chaltu)
                </h3>
                <p className="text-xs text-[var(--muted)]">
                  A. Last Week Shipment · B. Load Train · C. Last Week Clue · D. Assigned Contracts
                </p>
              </div>
              <span className="text-xs font-mono-nums font-semibold text-[var(--brand-fg)]">
                Total Containers: {liveSummary.containersLoaded ?? 0}
              </span>
            </div>

            {/* A. Shipments */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-[var(--fg)]">A. Last Week Shipment</span>
                <button
                  type="button"
                  disabled={draftWeek.shipments.length >= 25}
                  onClick={() =>
                    updateWeekDraft((w) => ({
                      ...w,
                      shipments: [
                        ...w.shipments,
                        { contractNo: '', buyer: '', certNo: '', containers: 1, remark: '' },
                      ],
                    }))
                  }
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[var(--soft)] border border-[var(--line)] text-xs font-medium text-[var(--fg)] hover:bg-[var(--line)]"
                >
                  <Plus className="w-3.5 h-3.5" /> Add Shipment
                </button>
              </div>
              {draftWeek.shipments.map((row, idx) => (
                <div key={idx} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                  <input
                    type="text"
                    value={row.contractNo}
                    onChange={(e) =>
                      updateWeekDraft((w) => {
                        const next = [...w.shipments];
                        next[idx] = { ...next[idx], contractNo: e.target.value };
                        return { ...w, shipments: next };
                      })
                    }
                    placeholder="Contract No"
                    className="sm:col-span-3 px-2.5 py-1.5 text-xs bg-[var(--bg)] border border-[var(--line)] rounded-lg"
                  />
                  <input
                    type="text"
                    value={row.buyer}
                    onChange={(e) =>
                      updateWeekDraft((w) => {
                        const next = [...w.shipments];
                        next[idx] = { ...next[idx], buyer: e.target.value };
                        return { ...w, shipments: next };
                      })
                    }
                    placeholder="Buyer"
                    className="sm:col-span-3 px-2.5 py-1.5 text-xs bg-[var(--bg)] border border-[var(--line)] rounded-lg"
                  />
                  <input
                    type="text"
                    value={row.certNo}
                    onChange={(e) =>
                      updateWeekDraft((w) => {
                        const next = [...w.shipments];
                        next[idx] = { ...next[idx], certNo: e.target.value };
                        return { ...w, shipments: next };
                      })
                    }
                    placeholder="Cert No"
                    className="sm:col-span-2 px-2.5 py-1.5 text-xs bg-[var(--bg)] border border-[var(--line)] rounded-lg"
                  />
                  <input
                    type="number"
                    value={row.containers ?? ''}
                    onChange={(e) =>
                      updateWeekDraft((w) => {
                        const next = [...w.shipments];
                        next[idx] = {
                          ...next[idx],
                          containers: e.target.value === '' ? null : Number(e.target.value),
                        };
                        return { ...w, shipments: next };
                      })
                    }
                    placeholder="Cont."
                    className="sm:col-span-2 px-2.5 py-1.5 text-xs bg-[var(--bg)] border border-[var(--line)] rounded-lg font-mono-nums"
                  />
                  <div className="sm:col-span-2 flex items-center gap-1">
                    <input
                      type="text"
                      value={row.remark}
                      onChange={(e) =>
                        updateWeekDraft((w) => {
                          const next = [...w.shipments];
                          next[idx] = { ...next[idx], remark: e.target.value };
                          return { ...w, shipments: next };
                        })
                      }
                      placeholder="Remark"
                      className="w-full px-2.5 py-1.5 text-xs bg-[var(--bg)] border border-[var(--line)] rounded-lg"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        updateWeekDraft((w) => ({
                          ...w,
                          shipments: w.shipments.filter((_, i) => i !== idx),
                        }))
                      }
                      className="p-1.5 text-[var(--faint)] hover:text-[var(--bad)]"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            {/* B. Load Train & C. Clue */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-3 border-t border-[var(--line)]">
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[var(--fg)]">B. Load Train</span>
                  <button
                    type="button"
                    disabled={draftWeek.loadTrain.length >= 25}
                    onClick={() =>
                      updateWeekDraft((w) => ({
                        ...w,
                        loadTrain: [
                          ...w.loadTrain,
                          { contractNo: '', buyer: '', certNo: '', containers: 1, trainDate: '' },
                        ],
                      }))
                    }
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-[var(--soft)] border border-[var(--line)] text-xs font-medium text-[var(--fg)]"
                  >
                    <Plus className="w-3 h-3" /> Add
                  </button>
                </div>
                {draftWeek.loadTrain.map((row, idx) => (
                  <div key={idx} className="grid grid-cols-12 gap-1.5 items-center">
                    <input
                      type="text"
                      value={row.contractNo}
                      onChange={(e) =>
                        updateWeekDraft((w) => {
                          const next = [...w.loadTrain];
                          next[idx] = { ...next[idx], contractNo: e.target.value };
                          return { ...w, loadTrain: next };
                        })
                      }
                      placeholder="Contract"
                      className="col-span-3 px-2 py-1 text-xs bg-[var(--bg)] border border-[var(--line)] rounded-md mono"
                    />
                    <input
                      type="text"
                      value={row.buyer}
                      onChange={(e) =>
                        updateWeekDraft((w) => {
                          const next = [...w.loadTrain];
                          next[idx] = { ...next[idx], buyer: e.target.value };
                          return { ...w, loadTrain: next };
                        })
                      }
                      placeholder="Buyer"
                      className="col-span-3 px-2 py-1 text-xs bg-[var(--bg)] border border-[var(--line)] rounded-md"
                    />
                    <input
                      type="number"
                      value={row.containers ?? ''}
                      onChange={(e) =>
                        updateWeekDraft((w) => {
                          const next = [...w.loadTrain];
                          next[idx] = {
                            ...next[idx],
                            containers: e.target.value === '' ? null : Number(e.target.value),
                          };
                          return { ...w, loadTrain: next };
                        })
                      }
                      placeholder="Qty"
                      className="col-span-2 px-2 py-1 text-xs bg-[var(--bg)] border border-[var(--line)] rounded-md font-mono-nums"
                    />
                    <DatePickerCell
                      value={row.trainDate}
                      onChange={(nextIso) =>
                        updateWeekDraft((w) => {
                          const next = [...w.loadTrain];
                          next[idx] = { ...next[idx], trainDate: nextIso };
                          return { ...w, loadTrain: next };
                        })
                      }
                      placeholder="Date"
                      ariaLabel="Train loading date"
                      compact
                      clearable={false}
                      className="col-span-3"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        updateWeekDraft((w) => ({
                          ...w,
                          loadTrain: w.loadTrain.filter((_, i) => i !== idx),
                        }))
                      }
                      className="col-span-1 p-1 text-[var(--faint)] hover:text-[var(--bad)] justify-self-end"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[var(--fg)]">C. Last Week Clue</span>
                  <button
                    type="button"
                    disabled={draftWeek.lastWeekClue.length >= 25}
                    onClick={() =>
                      updateWeekDraft((w) => ({
                        ...w,
                        lastWeekClue: [
                          ...w.lastWeekClue,
                          { contractNo: '', buyer: '', certNo: '', remark: '', entryKind: 'clue' },
                        ],
                      }))
                    }
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-[var(--soft)] border border-[var(--line)] text-xs font-medium text-[var(--fg)]"
                  >
                    <Plus className="w-3 h-3" /> Add
                  </button>
                </div>
                {clueRows.map(({ row, rawIndex }) => (
                  <div key={rawIndex} className="grid grid-cols-12 gap-1.5 items-center">
                    <input
                      type="text"
                      value={row.contractNo}
                      onChange={(e) =>
                        updateWeekDraft((w) => {
                          const next = [...w.lastWeekClue];
                          next[rawIndex] = { ...next[rawIndex], contractNo: e.target.value };
                          return { ...w, lastWeekClue: next };
                        })
                      }
                      placeholder="Contract"
                      className="col-span-4 px-2 py-1 text-xs bg-[var(--bg)] border border-[var(--line)] rounded-md mono"
                    />
                    <input
                      type="text"
                      value={row.buyer}
                      onChange={(e) =>
                        updateWeekDraft((w) => {
                          const next = [...w.lastWeekClue];
                          next[rawIndex] = { ...next[rawIndex], buyer: e.target.value };
                          return { ...w, lastWeekClue: next };
                        })
                      }
                      placeholder="Buyer"
                      className="col-span-4 px-2 py-1 text-xs bg-[var(--bg)] border border-[var(--line)] rounded-md"
                    />
                    <input
                      type="text"
                      value={row.certNo}
                      onChange={(e) =>
                        updateWeekDraft((w) => {
                          const next = [...w.lastWeekClue];
                          next[rawIndex] = { ...next[rawIndex], certNo: e.target.value };
                          return { ...w, lastWeekClue: next };
                        })
                      }
                      placeholder="Cert"
                      className="col-span-3 px-2 py-1 text-xs bg-[var(--bg)] border border-[var(--line)] rounded-md"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        updateWeekDraft((w) => ({
                          ...w,
                          lastWeekClue: w.lastWeekClue.filter((_, i) => i !== rawIndex),
                        }))
                      }
                      className="col-span-1 p-1 text-[var(--faint)] hover:text-[var(--bad)]"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>

            {/* D. Assigned Contracts & Status (Rhobot · Bereket · Chaltu) */}
            <div className="space-y-2.5 pt-4 border-t border-[var(--line)]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="text-xs font-semibold text-[var(--fg)]">
                    D. Assigned Contracts &amp; Status ({assignmentRows.length})
                  </span>
                  <p className="text-[11px] text-[var(--muted)]">
                    Assign contracts to Rhobot, Bereket, or Chaltu and track their live status — automatically synced to Shipments.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={draftWeek.lastWeekClue.length >= 25}
                  onClick={() =>
                    updateWeekDraft((w) => ({
                      ...w,
                      lastWeekClue: [
                        ...w.lastWeekClue,
                        {
                          contractNo: '',
                          buyer: '',
                          certNo: '',
                          remark: '',
                          owner: 'Chaltu',
                          entryKind: 'assignment',
                          status: LOGISTICS_CONTRACT_STATUSES[0],
                          statusDate: '',
                        },
                      ],
                    }))
                  }
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[var(--soft)] border border-[var(--line)] text-xs font-semibold text-[var(--fg)] hover:border-[var(--brand)] disabled:opacity-40 whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" /> Add Assigned Contract
                </button>
              </div>

              {assignmentRows.length === 0 ? (
                <div className="px-3 py-3 rounded-lg border border-dashed border-[var(--line)] text-xs text-[var(--faint)]">
                  No assigned contracts yet for this week. Click <strong className="text-[var(--muted)]">+ Add Assigned Contract</strong> to assign one to Rhobot, Bereket, or Chaltu.
                </div>
              ) : (
                <div className="space-y-2">
                  <div className="hidden lg:grid lg:grid-cols-[minmax(120px,1fr)_125px_minmax(220px,1.7fr)_135px_minmax(110px,1fr)_28px] gap-2 px-1 text-[10px] font-bold uppercase tracking-[0.08em] text-[var(--faint)]">
                    <span>Contract No.</span>
                    <span>Assigned To</span>
                    <span>Current Status</span>
                    <span>Date</span>
                    <span>Note / Remark</span>
                    <span />
                  </div>
                  {assignmentRows.map(({ row, rawIndex }) => {
                    const isEditingStatus = editingLogStatusIdx === rawIndex;
                    const currentStatus = row.status || '';
                    const urgent = isUrgentContractStatus(currentStatus, row.statusDate);
                    const hasCustomStatusOption =
                      currentStatus.trim() !== '' &&
                      !availableLogStatuses.some(
                        (s) => s.toLowerCase() === currentStatus.trim().toLowerCase()
                      );

                    return (
                      <div
                        key={rawIndex}
                        className="grid grid-cols-1 lg:grid-cols-[minmax(120px,1fr)_125px_minmax(220px,1.7fr)_135px_minmax(110px,1fr)_28px] gap-2 items-center bg-[var(--bg)]/50 lg:bg-transparent p-2.5 lg:p-0 rounded-lg border lg:border-0 border-[var(--line)]"
                      >
                        <input
                          type="text"
                          value={row.contractNo}
                          onChange={(e) =>
                            updateWeekDraft((w) => {
                              const next = [...w.lastWeekClue];
                              next[rawIndex] = { ...next[rawIndex], contractNo: e.target.value };
                              return { ...w, lastWeekClue: next };
                            })
                          }
                          placeholder="e.g. DBB18-0092"
                          className="w-full px-2.5 py-1.5 text-xs bg-[var(--bg)] border border-[var(--line)] rounded-lg mono font-medium"
                        />

                        <select
                          aria-label="Assigned logistics officer"
                          value={row.owner || 'Chaltu'}
                          onChange={(e) =>
                            updateWeekDraft((w) => {
                              const next = [...w.lastWeekClue];
                              next[rawIndex] = { ...next[rawIndex], owner: e.target.value };
                              return { ...w, lastWeekClue: next };
                            })
                          }
                          className="w-full px-2.5 py-1.5 text-xs bg-[var(--bg)] border border-[var(--line)] rounded-lg font-medium text-[var(--fg)]"
                        >
                          <option value="Rhobot">Rhobot</option>
                          <option value="Bereket">Bereket</option>
                          <option value="Chaltu">Chaltu</option>
                        </select>

                        <div className="flex items-center gap-1 min-w-0">
                          {isEditingStatus ? (
                            <>
                              <input
                                type="text"
                                value={customLogStatusInput}
                                onChange={(e) => setCustomLogStatusInput(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') {
                                    e.preventDefault();
                                    const clean = customLogStatusInput.trim();
                                    if (clean) {
                                      setLocalCustomLogStatuses(saveCustomLogisticsStatus(clean));
                                      if (onAddCustomLogisticsStatus) {
                                        void onAddCustomLogisticsStatus(clean);
                                      }
                                      updateWeekDraft((w) => {
                                        const next = [...w.lastWeekClue];
                                        next[rawIndex] = { ...next[rawIndex], status: clean };
                                        return { ...w, lastWeekClue: next };
                                      });
                                    }
                                    setEditingLogStatusIdx(null);
                                    setCustomLogStatusInput('');
                                  }
                                }}
                                placeholder="New status..."
                                autoFocus
                                className="w-full min-w-0 px-2.5 py-1.5 text-xs bg-[var(--bg)] border border-[var(--brand)] rounded-lg text-[var(--fg)]"
                              />
                              <button
                                type="button"
                                title="Save custom status"
                                onClick={() => {
                                  const clean = customLogStatusInput.trim();
                                  if (clean) {
                                    setLocalCustomLogStatuses(saveCustomLogisticsStatus(clean));
                                    if (onAddCustomLogisticsStatus) {
                                      void onAddCustomLogisticsStatus(clean);
                                    }
                                    updateWeekDraft((w) => {
                                      const next = [...w.lastWeekClue];
                                      next[rawIndex] = { ...next[rawIndex], status: clean };
                                      return { ...w, lastWeekClue: next };
                                    });
                                  }
                                  setEditingLogStatusIdx(null);
                                  setCustomLogStatusInput('');
                                }}
                                className="p-1.5 rounded-lg bg-[var(--brand)] text-white hover:bg-[var(--brand-d)] shrink-0"
                              >
                                <Check className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                title="Cancel"
                                onClick={() => {
                                  setEditingLogStatusIdx(null);
                                  setCustomLogStatusInput('');
                                }}
                                className="p-1.5 rounded-lg bg-[var(--soft)] text-[var(--muted)] hover:text-[var(--fg)] shrink-0"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </>
                          ) : (
                            <>
                              <select
                                aria-label="Contract logistics status"
                                value={currentStatus}
                                onChange={(e) =>
                                  updateWeekDraft((w) => {
                                    const next = [...w.lastWeekClue];
                                    next[rawIndex] = { ...next[rawIndex], status: e.target.value };
                                    return { ...w, lastWeekClue: next };
                                  })
                                }
                                className={`w-full min-w-0 px-2.5 py-1.5 text-xs bg-[var(--bg)] border rounded-lg text-[var(--fg)] transition-colors ${
                                  urgent
                                    ? 'border-[var(--bad)]/60 font-semibold'
                                    : 'border-[var(--line)]'
                                }`}
                              >
                                <option value="">Select status...</option>
                                {availableLogStatuses.map((st) => (
                                  <option key={st} value={st}>
                                    {st}
                                  </option>
                                ))}
                                {hasCustomStatusOption && (
                                  <option value={currentStatus}>{currentStatus}</option>
                                )}
                              </select>
                              <button
                                type="button"
                                title="Add custom status not listed"
                                aria-label="Add new logistics status"
                                onClick={() => {
                                  setEditingLogStatusIdx(rawIndex);
                                  setCustomLogStatusInput('');
                                }}
                                className="p-1.5 rounded-lg border border-[var(--line)] bg-[var(--soft)] text-[var(--muted)] hover:text-[var(--brand-fg)] hover:border-[var(--brand)] shrink-0"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                            </>
                          )}
                        </div>

                        <DatePickerCell
                          value={row.statusDate || ''}
                          onChange={(nextIso) =>
                            updateWeekDraft((w) => {
                              const next = [...w.lastWeekClue];
                              next[rawIndex] = { ...next[rawIndex], statusDate: nextIso };
                              return { ...w, lastWeekClue: next };
                            })
                          }
                          placeholder="Pick date"
                          ariaLabel="Contract assignment status date"
                        />

                        <input
                          type="text"
                          value={row.remark}
                          onChange={(e) =>
                            updateWeekDraft((w) => {
                              const next = [...w.lastWeekClue];
                              next[rawIndex] = { ...next[rawIndex], remark: e.target.value };
                              return { ...w, lastWeekClue: next };
                            })
                          }
                          placeholder="Note / next step"
                          className="w-full px-2.5 py-1.5 text-xs bg-[var(--bg)] border border-[var(--line)] rounded-lg"
                        />

                        <button
                          type="button"
                          onClick={() =>
                            updateWeekDraft((w) => ({
                              ...w,
                              lastWeekClue: w.lastWeekClue.filter((_, i) => i !== rawIndex),
                            }))
                          }
                          className="p-1 text-[var(--faint)] hover:text-[var(--bad)] justify-self-end"
                          aria-label="Remove assigned contract"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>

                        {urgent && (
                          <div className="lg:col-span-6 -mt-0.5 flex flex-wrap items-center gap-2 pl-0.5">
                            <span className="dbc-urgent-pulse inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[var(--bad-bg)] border border-[var(--bad)]/30 text-[10.5px] font-bold text-[var(--bad)]">
                              <span className="dbc-urgent-dot relative w-1.5 h-1.5 rounded-full bg-[var(--bad)]" />
                              Urgent follow-up: {currentStatus || 'Past target date'}
                            </span>
                            {row.statusDate && isIsoDate(row.statusDate) && row.statusDate < todayIso() && (
                              <span className="text-[10.5px] font-semibold text-[var(--bad)] font-mono-nums">
                                Target date passed ({formatShortDate(row.statusDate)})
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
          )}

          {/* DOCUMENTATION TEAM: E, F, G */}
          {(dashboardSection === 'all' || dashboardSection === 'documentation') && (
          <div className="bg-[var(--surface)] border border-[var(--line)] rounded-xl p-5 space-y-5">
            <div className="border-b border-[var(--line)] pb-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-[var(--fg)]">
                  Documentation Team Operations (Bontu · George)
                </h3>
                <p className="text-xs text-[var(--muted)]">
                  E. Vessel Status · F. Docs Waiting · G. Docs To Be Sent
                </p>
              </div>
              <label className="flex items-center gap-2 text-xs text-[var(--fg)]">
                <span>B/L Corrections Raised (Rule of 3):</span>
                <input
                  type="number"
                  value={draftWeek.blCorrectionsRaised ?? ''}
                  onChange={(e) =>
                    updateWeekDraft((w) => ({
                      ...w,
                      blCorrectionsRaised: e.target.value === '' ? null : Number(e.target.value),
                    }))
                  }
                  placeholder="0"
                  className="w-16 px-2 py-1 text-xs bg-[var(--bg)] border border-[var(--line)] rounded-md font-mono-nums"
                />
              </label>
            </div>

            {/* E. Vessels Loaded & Planned */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[var(--fg)]">E1. Vessel Loaded</span>
                  <button
                    type="button"
                    disabled={draftWeek.vesselsLoaded.length >= 25}
                    onClick={() =>
                      updateWeekDraft((w) => ({
                        ...w,
                        vesselsLoaded: [
                          ...w.vesselsLoaded,
                          { contract: '', dateLoaded: '', remark: '' },
                        ],
                      }))
                    }
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-[var(--soft)] border border-[var(--line)] text-xs"
                  >
                    <Plus className="w-3 h-3" /> Add
                  </button>
                </div>
                {draftWeek.vesselsLoaded.map((row, idx) => (
                  <div key={idx} className="grid grid-cols-12 gap-1.5 items-center">
                    <input
                      type="text"
                      value={row.contract}
                      onChange={(e) =>
                        updateWeekDraft((w) => {
                          const next = [...w.vesselsLoaded];
                          next[idx] = { ...next[idx], contract: e.target.value };
                          return { ...w, vesselsLoaded: next };
                        })
                      }
                      placeholder="Contract"
                      className="col-span-5 px-2 py-1 text-xs bg-[var(--bg)] border border-[var(--line)] rounded-md"
                    />
                    <DatePickerCell
                      value={row.dateLoaded}
                      onChange={(nextIso) =>
                        updateWeekDraft((w) => {
                          const next = [...w.vesselsLoaded];
                          next[idx] = { ...next[idx], dateLoaded: nextIso };
                          return { ...w, vesselsLoaded: next };
                        })
                      }
                      placeholder="Date loaded"
                      ariaLabel="Vessel loaded date"
                      compact
                      clearable={false}
                      className="col-span-3"
                    />
                    <input
                      type="text"
                      value={row.remark}
                      onChange={(e) =>
                        updateWeekDraft((w) => {
                          const next = [...w.vesselsLoaded];
                          next[idx] = { ...next[idx], remark: e.target.value };
                          return { ...w, vesselsLoaded: next };
                        })
                      }
                      placeholder="Remark"
                      className="col-span-3 px-2 py-1 text-xs bg-[var(--bg)] border border-[var(--line)] rounded-md"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        updateWeekDraft((w) => ({
                          ...w,
                          vesselsLoaded: w.vesselsLoaded.filter((_, i) => i !== idx),
                        }))
                      }
                      className="col-span-1 p-1 text-[var(--faint)] hover:text-[var(--bad)]"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[var(--fg)]">E2. Vessel Planned</span>
                  <button
                    type="button"
                    disabled={draftWeek.vesselsPlanned.length >= 25}
                    onClick={() =>
                      updateWeekDraft((w) => ({
                        ...w,
                        vesselsPlanned: [
                          ...w.vesselsPlanned,
                          { shipment: '', plannedDate: '', remark: '' },
                        ],
                      }))
                    }
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-[var(--soft)] border border-[var(--line)] text-xs"
                  >
                    <Plus className="w-3 h-3" /> Add
                  </button>
                </div>
                {draftWeek.vesselsPlanned.map((row, idx) => (
                  <div key={idx} className="grid grid-cols-12 gap-1.5 items-center">
                    <input
                      type="text"
                      value={row.shipment}
                      onChange={(e) =>
                        updateWeekDraft((w) => {
                          const next = [...w.vesselsPlanned];
                          next[idx] = { ...next[idx], shipment: e.target.value };
                          return { ...w, vesselsPlanned: next };
                        })
                      }
                      placeholder="Shipment"
                      className="col-span-5 px-2 py-1 text-xs bg-[var(--bg)] border border-[var(--line)] rounded-md"
                    />
                    <DatePickerCell
                      value={row.plannedDate}
                      onChange={(nextIso) =>
                        updateWeekDraft((w) => {
                          const next = [...w.vesselsPlanned];
                          next[idx] = { ...next[idx], plannedDate: nextIso };
                          return { ...w, vesselsPlanned: next };
                        })
                      }
                      placeholder="Planned date"
                      ariaLabel="Vessel planned date"
                      compact
                      clearable={false}
                      className="col-span-3"
                    />
                    <input
                      type="text"
                      value={row.remark}
                      onChange={(e) =>
                        updateWeekDraft((w) => {
                          const next = [...w.vesselsPlanned];
                          next[idx] = { ...next[idx], remark: e.target.value };
                          return { ...w, vesselsPlanned: next };
                        })
                      }
                      placeholder="Remark"
                      className="col-span-3 px-2 py-1 text-xs bg-[var(--bg)] border border-[var(--line)] rounded-md"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        updateWeekDraft((w) => ({
                          ...w,
                          vesselsPlanned: w.vesselsPlanned.filter((_, i) => i !== idx),
                        }))
                      }
                      className="col-span-1 p-1 text-[var(--faint)] hover:text-[var(--bad)]"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>

            {/* F. Docs Waiting On (Add button + individual contract inputs matching E1/E2) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 pt-3 border-t border-[var(--line)]">
              {(
                [
                  ['icoAnnexQuality', 'ICO / Annex / Quality'],
                  ['originalBl', 'Original B/L'],
                  ['blCorrection', 'B/L Correction'],
                  ['draftBl', 'Draft B/L'],
                ] as const
              ).map(([field, label]) => {
                const items = draftWeek.docsWaiting[field];
                const nonEmptyCount = items.filter((s) => s.trim() !== '').length;
                return (
                  <div key={field} className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-[var(--fg)]">
                        {label} ({nonEmptyCount})
                      </span>
                      <button
                        type="button"
                        disabled={items.length >= 25}
                        onClick={() =>
                          updateWeekDraft((w) => ({
                            ...w,
                            docsWaiting: {
                              ...w.docsWaiting,
                              [field]: [...w.docsWaiting[field], ''],
                            },
                          }))
                        }
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-[var(--soft)] border border-[var(--line)] text-xs font-medium text-[var(--fg)] hover:border-[var(--brand)] disabled:opacity-40"
                      >
                        <Plus className="w-3 h-3" /> Add
                      </button>
                    </div>
                    {items.length === 0 ? (
                      <div className="px-2.5 py-2 rounded-lg border border-dashed border-[var(--line)] text-[11px] text-[var(--faint)]">
                        Click + Add to enter contract no.
                      </div>
                    ) : (
                      <div className="space-y-1.5">
                        {items.map((contractVal, idx) => (
                          <div key={idx} className="flex items-center gap-1.5">
                            <input
                              type="text"
                              value={contractVal}
                              onChange={(e) =>
                                updateWeekDraft((w) => {
                                  const next = [...w.docsWaiting[field]];
                                  next[idx] = e.target.value;
                                  return {
                                    ...w,
                                    docsWaiting: { ...w.docsWaiting, [field]: next },
                                  };
                                })
                              }
                              placeholder="Contract no."
                              className="w-full px-2.5 py-1.5 text-xs bg-[var(--bg)] border border-[var(--line)] rounded-md mono"
                            />
                            <button
                              type="button"
                              aria-label={`Remove ${label} contract`}
                              onClick={() =>
                                updateWeekDraft((w) => ({
                                  ...w,
                                  docsWaiting: {
                                    ...w.docsWaiting,
                                    [field]: w.docsWaiting[field].filter((_, i) => i !== idx),
                                  },
                                }))
                              }
                              className="p-1 text-[var(--faint)] hover:text-[var(--bad)] shrink-0"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* G. Docs To Be Sent */}
            <div className="space-y-2 pt-3 border-t border-[var(--line)]">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-[var(--fg)]">G. Docs To Be Sent</span>
                <button
                  type="button"
                  disabled={draftWeek.docsToSend.length >= 25}
                  onClick={() =>
                    updateWeekDraft((w) => ({
                      ...w,
                      docsToSend: [
                        ...w.docsToSend,
                        { lastWeekPlan: '', sentDate: '', nextWeekPlan: '', status: '' },
                      ],
                    }))
                  }
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[var(--soft)] border border-[var(--line)] text-xs font-medium text-[var(--fg)]"
                >
                  <Plus className="w-3.5 h-3.5" /> Add Doc
                </button>
              </div>
              {draftWeek.docsToSend.length > 0 && (
                <div className="hidden sm:grid sm:grid-cols-12 gap-2 px-1 text-[10px] font-bold uppercase tracking-[0.08em] text-[var(--faint)]">
                  <span className="col-span-3">Last Week Plan</span>
                  <span className="col-span-2">Sent Date / Doc</span>
                  <span className="col-span-3">Next Week Plan</span>
                  <span className="col-span-4">Status</span>
                </div>
              )}
              {draftWeek.docsToSend.map((row, idx) => {
                const hasCustomStatus =
                  row.status.trim() !== '' &&
                  !(DOCS_TO_SEND_STATUSES as readonly string[]).includes(row.status);
                return (
                  <div key={idx} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                    <input
                      type="text"
                      value={row.lastWeekPlan}
                      onChange={(e) =>
                        updateWeekDraft((w) => {
                          const next = [...w.docsToSend];
                          next[idx] = { ...next[idx], lastWeekPlan: e.target.value };
                          return { ...w, docsToSend: next };
                        })
                      }
                      placeholder="Last week plan"
                      className="sm:col-span-3 px-2.5 py-1.5 text-xs bg-[var(--bg)] border border-[var(--line)] rounded-lg"
                    />
                    <DatePickerCell
                      value={row.sentDate}
                      onChange={(nextIso) =>
                        updateWeekDraft((w) => {
                          const next = [...w.docsToSend];
                          next[idx] = { ...next[idx], sentDate: nextIso };
                          return { ...w, docsToSend: next };
                        })
                      }
                      placeholder="Sent date"
                      ariaLabel="Document sent date"
                      className="sm:col-span-2"
                    />
                    <input
                      type="text"
                      value={row.nextWeekPlan}
                      onChange={(e) =>
                        updateWeekDraft((w) => {
                          const next = [...w.docsToSend];
                          next[idx] = { ...next[idx], nextWeekPlan: e.target.value };
                          return { ...w, docsToSend: next };
                        })
                      }
                      placeholder="Next week plan"
                      className="sm:col-span-3 px-2.5 py-1.5 text-xs bg-[var(--bg)] border border-[var(--line)] rounded-lg"
                    />
                    <div className="sm:col-span-4 flex items-center gap-1.5">
                      <select
                        value={row.status}
                        onChange={(e) =>
                          updateWeekDraft((w) => {
                            const next = [...w.docsToSend];
                            next[idx] = { ...next[idx], status: e.target.value };
                            return { ...w, docsToSend: next };
                          })
                        }
                        aria-label="Document sending status"
                        className="w-full min-w-0 px-2.5 py-1.5 text-xs bg-[var(--bg)] border border-[var(--line)] rounded-lg text-[var(--fg)]"
                      >
                        <option value="">Select status...</option>
                        {DOCS_TO_SEND_STATUSES.map((st) => (
                          <option key={st} value={st}>
                            {st}
                          </option>
                        ))}
                        {hasCustomStatus && (
                          <option value={row.status}>{row.status}</option>
                        )}
                      </select>
                      <button
                        type="button"
                        onClick={() =>
                          updateWeekDraft((w) => ({
                            ...w,
                            docsToSend: w.docsToSend.filter((_, i) => i !== idx),
                          }))
                        }
                        className="p-1.5 text-[var(--faint)] hover:text-[var(--bad)] shrink-0"
                        aria-label="Remove document row"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
          )}

          {/* G. PAYMENT STATUS & H. COST */}
          {(dashboardSection === 'all' || dashboardSection === 'finance') && (
          <div className={`grid grid-cols-1 ${chatOpen && dashboardSection === 'all' ? '' : 'xl:grid-cols-2'} gap-4`}>
            <div className="bg-[var(--surface)] border border-[var(--line)] rounded-xl p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--line)] pb-2">
                <h3 className="text-sm font-bold text-[var(--fg)]">H. Payment Status (USD)</h3>
                <span className="text-xs font-mono-nums text-[var(--muted)]">
                  Paid {formatMoneyFull(liveSummary.paidTotal)} · Overdue {formatMoneyFull(liveSummary.overdueTotal)}
                </span>
              </div>

              {(
                [
                  ['paymentsPaid', 'Paid', 'var(--good)'],
                  ['paymentsWaiting', 'Waiting Collection', 'var(--warn)'],
                  ['paymentsOverdue', 'Overdue', 'var(--bad)'],
                ] as const
              ).map(([field, title, color]) => (
                <div key={field} className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold" style={{ color }}>
                      {title}
                    </span>
                    <button
                      type="button"
                      disabled={draftWeek[field].length >= 25}
                      onClick={() =>
                        updateWeekDraft((w) => ({
                          ...w,
                          [field]: [...w[field], { amount: null, bankOrBuyer: '' }],
                        }))
                      }
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[var(--soft)] border border-[var(--line)] text-[11px]"
                    >
                      <Plus className="w-3 h-3" /> Add
                    </button>
                  </div>
                  {draftWeek[field].map((row, idx) => {
                    const rowKey = `${field}-${idx}`;
                    const isEditingCustom = editingBankKey === rowKey;
                    const currentBank = row.bankOrBuyer;
                    const hasCustomOption =
                      currentBank.trim() !== '' &&
                      !availableBanks.some((b) => b.toLowerCase() === currentBank.trim().toLowerCase());

                    return (
                      <div key={idx} className="grid grid-cols-12 gap-1.5 items-center">
                        <div className="col-span-7 flex items-center gap-1 min-w-0">
                          {isEditingCustom ? (
                            <>
                              <input
                                type="text"
                                value={customBankInput}
                                onChange={(e) => setCustomBankInput(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') {
                                    e.preventDefault();
                                    const clean = customBankInput.trim();
                                    if (clean) {
                                      setLocalCustomBanks(saveCustomBank(clean));
                                      if (onAddCustomBank) {
                                        void onAddCustomBank(clean);
                                      }
                                      updateWeekDraft((w) => {
                                        const next = [...w[field]];
                                        next[idx] = { ...next[idx], bankOrBuyer: clean };
                                        return { ...w, [field]: next };
                                      });
                                    }
                                    setEditingBankKey(null);
                                    setCustomBankInput('');
                                  }
                                }}
                                placeholder="Enter bank or buyer name"
                                autoFocus
                                className="w-full min-w-0 px-2 py-1 text-xs bg-[var(--bg)] border border-[var(--brand)] rounded-md text-[var(--fg)]"
                              />
                              <button
                                type="button"
                                title="Save bank to dropdown"
                                onClick={() => {
                                  const clean = customBankInput.trim();
                                  if (clean) {
                                    setLocalCustomBanks(saveCustomBank(clean));
                                    if (onAddCustomBank) {
                                      void onAddCustomBank(clean);
                                    }
                                    updateWeekDraft((w) => {
                                      const next = [...w[field]];
                                      next[idx] = { ...next[idx], bankOrBuyer: clean };
                                      return { ...w, [field]: next };
                                    });
                                  }
                                  setEditingBankKey(null);
                                  setCustomBankInput('');
                                }}
                                className="p-1.5 rounded-md bg-[var(--brand)] text-white hover:bg-[var(--brand-d)] shrink-0"
                              >
                                <Check className="w-3 h-3" />
                              </button>
                              <button
                                type="button"
                                title="Cancel"
                                onClick={() => {
                                  setEditingBankKey(null);
                                  setCustomBankInput('');
                                }}
                                className="p-1.5 rounded-md bg-[var(--soft)] text-[var(--muted)] hover:text-[var(--fg)] shrink-0"
                              >
                                <X className="w-3 h-3" />
                              </button>
                            </>
                          ) : (
                            <>
                              <select
                                value={currentBank}
                                onChange={(e) =>
                                  updateWeekDraft((w) => {
                                    const next = [...w[field]];
                                    next[idx] = { ...next[idx], bankOrBuyer: e.target.value };
                                    return { ...w, [field]: next };
                                  })
                                }
                                aria-label="Select Bank"
                                className="w-full min-w-0 px-2 py-1 text-xs bg-[var(--bg)] border border-[var(--line)] rounded-md text-[var(--fg)]"
                              >
                                <option value="">Select bank...</option>
                                {availableBanks.map((bank) => (
                                  <option key={bank} value={bank}>
                                    {bank}
                                  </option>
                                ))}
                                {hasCustomOption && (
                                  <option value={currentBank}>{currentBank}</option>
                                )}
                              </select>
                              <button
                                type="button"
                                title="Add or write custom bank not listed"
                                aria-label="Add or edit bank name"
                                onClick={() => {
                                  setEditingBankKey(rowKey);
                                  setCustomBankInput(currentBank || '');
                                }}
                                className="p-1.5 rounded-md border border-[var(--line)] bg-[var(--soft)] text-[var(--muted)] hover:text-[var(--brand-fg)] hover:border-[var(--brand)] shrink-0"
                              >
                                <Pencil className="w-3 h-3" />
                              </button>
                            </>
                          )}
                        </div>
                        <input
                          type="number"
                          step="0.01"
                          value={row.amount ?? ''}
                          onChange={(e) =>
                            updateWeekDraft((w) => {
                              const next = [...w[field]];
                              next[idx] = {
                                ...next[idx],
                                amount: e.target.value === '' ? null : Number(e.target.value),
                              };
                              return { ...w, [field]: next };
                            })
                          }
                          placeholder="Amount USD"
                          className="col-span-4 px-2 py-1 text-xs bg-[var(--bg)] border border-[var(--line)] rounded-md font-mono-nums text-right"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            updateWeekDraft((w) => ({
                              ...w,
                              [field]: w[field].filter((_, i) => i !== idx),
                            }))
                          }
                          className="col-span-1 p-1 text-[var(--faint)] hover:text-[var(--bad)] justify-self-end"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              ))}
            </div>

            <div className="bg-[var(--surface)] border border-[var(--line)] rounded-xl p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--line)] pb-2">
                <h3 className="text-sm font-bold text-[var(--fg)]">I. Logistics &amp; Carrier Costs</h3>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-mono-nums font-semibold text-[var(--fg)]">
                    {formatMoneyFull(liveSummary.costTotal, '')} Birr
                  </span>
                  <button
                    type="button"
                    disabled={draftWeek.costs.length >= 25}
                    onClick={() =>
                      updateWeekDraft((w) => ({
                        ...w,
                        costs: [
                          ...w.costs,
                          { date: '', contractNo: '', category: 'MSC bill payment', amount: null, currency: 'Birr' },
                        ],
                      }))
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[var(--soft)] border border-[var(--line)] text-xs font-medium text-[var(--fg)]"
                  >
                    <Plus className="w-3.5 h-3.5" /> Add Cost
                  </button>
                </div>
              </div>
              {draftWeek.costs.length === 0 ? (
                <p className="text-xs text-[var(--faint)] py-4">No carrier or handling costs logged this week.</p>
              ) : (
                <div className="space-y-2">
                  <div className="hidden sm:grid sm:grid-cols-[96px_minmax(100px,1fr)_minmax(120px,1.2fr)_135px_28px] gap-2 px-1 text-[10px] font-bold uppercase tracking-[0.08em] text-[var(--faint)]">
                    <span>Date</span>
                    <span>Contract</span>
                    <span>Category</span>
                    <span className="text-right">Amount (Birr)</span>
                    <span />
                  </div>
                  {draftWeek.costs.map((row, idx) => (
                    <div
                      key={idx}
                      className="grid grid-cols-1 sm:grid-cols-[96px_minmax(100px,1fr)_minmax(120px,1.2fr)_135px_28px] gap-2 items-center bg-[var(--bg)]/50 sm:bg-transparent p-2 sm:p-0 rounded-lg border sm:border-0 border-[var(--line)]"
                    >
                      <DatePickerCell
                        value={row.date}
                        onChange={(nextIso) =>
                          updateWeekDraft((w) => {
                            const next = [...w.costs];
                            next[idx] = { ...next[idx], date: nextIso };
                            return { ...w, costs: next };
                          })
                        }
                        placeholder="Date"
                        ariaLabel="Cost entry date"
                      />
                      <input
                        type="text"
                        value={row.contractNo}
                        onChange={(e) =>
                          updateWeekDraft((w) => {
                            const next = [...w.costs];
                            next[idx] = { ...next[idx], contractNo: e.target.value };
                            return { ...w, costs: next };
                          })
                        }
                        placeholder="Contract"
                        className="w-full px-2.5 py-1.5 text-xs bg-[var(--bg)] border border-[var(--line)] rounded-md mono"
                      />
                      <input
                        type="text"
                        value={row.category}
                        onChange={(e) =>
                          updateWeekDraft((w) => {
                            const next = [...w.costs];
                            next[idx] = { ...next[idx], category: e.target.value };
                            return { ...w, costs: next };
                          })
                        }
                        placeholder="Category"
                        className="w-full px-2.5 py-1.5 text-xs bg-[var(--bg)] border border-[var(--line)] rounded-md"
                      />
                      <input
                        type="number"
                        step="0.01"
                        value={row.amount ?? ''}
                        onChange={(e) =>
                          updateWeekDraft((w) => {
                            const next = [...w.costs];
                            next[idx] = {
                              ...next[idx],
                              amount: e.target.value === '' ? null : Number(e.target.value),
                            };
                            return { ...w, costs: next };
                          })
                        }
                        placeholder="Amount"
                        className="w-full min-w-[115px] px-2.5 py-1.5 text-xs bg-[var(--bg)] border border-[var(--line)] rounded-md font-mono-nums font-semibold text-right text-[var(--fg)]"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          updateWeekDraft((w) => ({
                            ...w,
                            costs: w.costs.filter((_, i) => i !== idx),
                          }))
                        }
                        className="p-1 text-[var(--faint)] hover:text-[var(--bad)] justify-self-end"
                        aria-label="Remove cost row"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
          )}
        </div>
      )}

      {/* SUBVIEW 4: ELEGANT FULL TV / EXECUTIVE WEEKLY REPORT */}
      {subView === 'report' && (
        <div
          className={`${
            tvPresentationMode === 'light'
              ? 'dbc-tv-light'
              : tvPresentationMode === 'dark'
              ? 'dbc-tv-dark'
              : ''
          } dbc-print-surface ${
            tvReportOpen
              ? 'fixed inset-0 z-50 overflow-y-auto bg-[var(--bg)] p-4 sm:p-8'
              : 'space-y-5'
          }`}
        >
          <div className={tvReportOpen ? 'max-w-[1520px] mx-auto space-y-5' : 'space-y-5'}>
            {/* Official Daye Bensa Letterhead / Report Masthead */}
            <div className="bg-[var(--surface)] border border-[var(--line)] rounded-2xl overflow-hidden dbc-shadow dbc-print-card">
              <div className="h-1.5 w-full bg-[var(--brand)]" />
              <div className="p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-5">
                <div className="flex items-start sm:items-center gap-4 min-w-0">
                  <BrandLogo />
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold uppercase tracking-[0.12em] text-[var(--brand-fg)]">
                      <span>Daye Bensa Business PLC</span>
                      <span className="text-[var(--faint)]">·</span>
                      <span className="font-mono-nums">{docCode}</span>
                    </div>
                    <h2 className="text-xl sm:text-2xl font-extrabold text-[var(--fg)] tracking-[-0.02em] mt-0.5">
                      Week {draftWeek.weekNo} — Export Logistics, Documentation &amp; Finance Report
                    </h2>
                    <p className="text-xs text-[var(--muted)] mt-1">
                      Meeting: <strong className="text-[var(--fg)]">{draftWeek.meetingDate}</strong> · Period:{' '}
                      <strong className="text-[var(--fg)]">{draftWeek.weekRange}</strong> ({currentMonthSource.label}) · Chair:{' '}
                      <strong className="text-[var(--fg)]">{draftWeek.chair || 'Emnet Girma'}</strong> · Minute Taker:{' '}
                      <strong className="text-[var(--fg)]">{draftWeek.minuteTaker || 'Bontu / George'}</strong>
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0 no-print">
                  <StatusLabel status={liveSummary.status} />
                  <div
                    className="inline-flex items-center border border-[var(--line)] rounded-lg overflow-hidden bg-[var(--surface)]"
                    role="group"
                    aria-label="TV report theme"
                  >
                    <button
                      type="button"
                      onClick={() => setTvPresentationMode((m) => (m === 'light' ? 'auto' : 'light'))}
                      className={`inline-flex items-center gap-1 px-2.5 py-2 text-xs font-bold ${
                        tvPresentationMode === 'light'
                          ? 'bg-[var(--brand)] text-white'
                          : 'text-[var(--muted)] hover:text-[var(--fg)]'
                      }`}
                    >
                      <Sun className="w-3.5 h-3.5" />
                      Light
                    </button>
                    <button
                      type="button"
                      onClick={() => setTvPresentationMode((m) => (m === 'dark' ? 'auto' : 'dark'))}
                      className={`inline-flex items-center gap-1 px-2.5 py-2 text-xs font-bold ${
                        tvPresentationMode === 'dark'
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
                    onClick={() => setShareBriefOpen(true)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[var(--line)] bg-[var(--surface)] text-xs font-semibold text-[var(--fg)] hover:bg-[var(--soft)] whitespace-nowrap"
                  >
                    <Mail className="w-3.5 h-3.5 text-[var(--brand-fg)]" />
                    Share Brief
                  </button>
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[var(--line)] bg-[var(--surface)] text-xs font-semibold text-[var(--fg)] hover:bg-[var(--soft)] whitespace-nowrap"
                  >
                    <Printer className="w-3.5 h-3.5 text-[var(--brand-fg)]" />
                    Print Report
                  </button>
                  <button
                    type="button"
                    onClick={handleExportMinutesPdf}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[var(--line)] bg-[var(--surface)] text-xs font-semibold text-[var(--fg)] hover:bg-[var(--soft)] whitespace-nowrap"
                  >
                    <Download className="w-3.5 h-3.5 text-[var(--brand-fg)]" />
                    Export PDF
                  </button>
                  <button
                    type="button"
                    onClick={() => setTvReportOpen((v) => !v)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[var(--brand)] text-white text-xs font-bold hover:bg-[var(--brand-d)] whitespace-nowrap"
                  >
                    {tvReportOpen ? (
                      <>
                        <Minimize2 className="w-3.5 h-3.5" />
                        Exit TV View
                      </>
                    ) : (
                      <>
                        <Maximize2 className="w-3.5 h-3.5" />
                        Full TV View
                      </>
                    )}
                  </button>
                </div>
              </div>

              {/* Customizable Report & Print Section Toggles */}
              <div className="no-print px-5 sm:px-6 py-2.5 border-t border-[var(--line)] bg-[var(--bg)]/50 flex flex-wrap items-center gap-2 text-[11px]">
                <span className="font-bold uppercase tracking-[0.08em] text-[var(--faint)] mr-1">
                  Report &amp; Print Sections:
                </span>
                {(
                  [
                    ['kpis', 'KPI Strip'],
                    ['logistics', 'Logistics (A–D)'],
                    ['docs', 'Docs (E–G)'],
                    ['payments', 'Payments (H)'],
                    ['costs', 'Costs (I)'],
                    ['signoff', 'Sign-Off'],
                  ] as const
                ).map(([key, label]) => {
                  const active = reportSections[key];
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() =>
                        setReportSections((prev) => ({ ...prev, [key]: !prev[key] }))
                      }
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md border font-semibold transition-colors ${
                        active
                          ? 'bg-[var(--brand-t)] border-[var(--brand)]/40 text-[var(--brand-fg)]'
                          : 'bg-[var(--surface)] border-[var(--line)] text-[var(--faint)] line-through'
                      }`}
                    >
                      {active && <Check className="w-3 h-3" />}
                      {label}
                    </button>
                  );
                })}
              </div>

              {/* Executive KPI Strip with vs. Last Week Deltas */}
              {reportSections.kpis && (
              <div className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-7 gap-px bg-[var(--line)] border-t border-[var(--line)]">
                {[
                  {
                    label: 'Containers Loaded',
                    value: String(liveSummary.containersLoaded ?? 0),
                    sub: `${liveSummary.planPace.toFixed(1)} wk pace`,
                    cls: 'text-[var(--fg)]',
                    delta: prevWeekDeltas ? prevWeekDeltas.containersLoaded.delta : null,
                    higherGood: true,
                    usd: false,
                  },
                  {
                    label: 'Assigned Contracts',
                    value: String(assignmentRows.length),
                    sub: 'Rhobot · Bereket · Chaltu',
                    cls: 'text-[var(--brand-fg)]',
                    delta: null,
                    higherGood: true,
                    usd: false,
                  },
                  {
                    label: 'Vessels Loaded',
                    value: String(draftWeek.vesselsLoaded.length),
                    sub: `${draftWeek.vesselsPlanned.length} planned`,
                    cls: 'text-[var(--fg)]',
                    delta: null,
                    higherGood: true,
                    usd: false,
                  },
                  {
                    label: 'Docs Waiting',
                    value: String(liveSummary.docsWaitingCount ?? 0),
                    sub: `${draftWeek.blCorrectionsRaised ?? 0} B/L corr.`,
                    cls: 'text-[var(--warn)]',
                    delta: prevWeekDeltas ? prevWeekDeltas.docsWaitingCount.delta : null,
                    higherGood: false,
                    usd: false,
                  },
                  {
                    label: 'Paid (USD)',
                    value: formatMoneyFull(liveSummary.paidTotal),
                    sub: `${draftWeek.paymentsPaid.length} entries`,
                    cls: 'text-[var(--good)]',
                    delta: prevWeekDeltas ? prevWeekDeltas.paidTotal.delta : null,
                    higherGood: true,
                    usd: true,
                  },
                  {
                    label: 'Overdue (USD)',
                    value: formatMoneyFull(liveSummary.overdueTotal),
                    sub: `${formatMoneyFull(liveSummary.waitingTotal)} waiting`,
                    cls: 'text-[var(--bad)]',
                    delta: prevWeekDeltas ? prevWeekDeltas.overdueTotal.delta : null,
                    higherGood: false,
                    usd: true,
                  },
                  {
                    label: 'Carrier Costs',
                    value: `${formatMoneyFull(liveSummary.costTotal, '')}`,
                    sub: 'Birr total',
                    cls: 'text-[var(--fg)]',
                    delta: prevWeekDeltas ? prevWeekDeltas.costTotal.delta : null,
                    higherGood: false,
                    usd: false,
                  },
                ].map((kpi) => {
                  const hasDelta = kpi.delta !== null && prevWeekDeltas;
                  const deltaText =
                    kpi.delta === null
                      ? ''
                      : kpi.delta === 0
                      ? '0'
                      : kpi.usd
                      ? `${kpi.delta > 0 ? '+' : '-'}${formatCompactUsd(Math.abs(kpi.delta))}`
                      : `${kpi.delta > 0 ? '+' : ''}${Math.round(kpi.delta).toLocaleString('en-US')}`;
                  const deltaTone =
                    kpi.delta === null || kpi.delta === 0
                      ? 'bg-[var(--soft)] text-[var(--muted)]'
                      : (kpi.higherGood ? kpi.delta > 0 : kpi.delta < 0)
                      ? 'bg-[var(--good-bg)] text-[var(--good)]'
                      : 'bg-[var(--bad-bg)] text-[var(--bad)]';
                  return (
                    <div key={kpi.label} className="bg-[var(--bg)]/60 px-4 py-3">
                      <div className="flex items-center justify-between gap-1">
                        <div className="text-[10px] font-bold uppercase tracking-[0.08em] text-[var(--faint)] truncate">
                          {kpi.label}
                        </div>
                        {hasDelta && (
                          <span
                            title={`vs Wk ${prevWeekDeltas.prevWeekNo}`}
                            className={`px-1 py-0.5 rounded text-[9.5px] font-bold font-mono-nums shrink-0 ${deltaTone}`}
                          >
                            {deltaText}
                          </span>
                        )}
                      </div>
                      <div className={`text-base sm:text-lg font-extrabold font-mono-nums mt-0.5 ${kpi.cls}`}>
                        {kpi.value}
                      </div>
                      <div className="text-[11px] text-[var(--muted)]">
                        {kpi.sub}
                        {hasDelta ? ` · vs Wk ${prevWeekDeltas.prevWeekNo}` : ''}
                      </div>
                    </div>
                  );
                })}
              </div>
              )}
            </div>

            {/* 2-Column Executive Grid: Logistics (Left) & Documentation (Right) */}
            {(reportSections.logistics || reportSections.docs) && (
            <div
              className={`grid grid-cols-1 gap-5 items-start ${
                reportSections.logistics && reportSections.docs ? 'lg:grid-cols-2' : ''
              }`}
            >
              {/* LEFT COLUMN: LOGISTICS TEAM (A–D) */}
              {reportSections.logistics && (
              <div className="bg-[var(--surface)] border border-[var(--line)] rounded-2xl p-5 space-y-5 dbc-shadow">
                <div className="flex items-center justify-between gap-3 border-b border-[var(--line)] pb-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-9 h-9 rounded-xl bg-[var(--brand-t)] text-[var(--brand-fg)] flex items-center justify-center shrink-0">
                      <Truck className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <h4 className="text-sm font-extrabold text-[var(--fg)] truncate">
                        Logistics Team Operations (A–D)
                      </h4>
                      <p className="text-[11px] text-[var(--muted)]">Rhobot · Bereket · Chaltu</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setTvReportOpen(false);
                      setDashboardSection('logistics');
                      setSubView('dashboard');
                    }}
                    className="no-print inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[var(--soft)] border border-[var(--line)] text-xs font-semibold text-[var(--fg)] hover:border-[var(--brand)] whitespace-nowrap shrink-0"
                  >
                    <Pencil className="w-3 h-3" /> Edit A–D
                  </button>
                </div>

                {/* A. Last Week Shipment */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs font-bold text-[var(--fg)]">
                    <span>A. Last Week Shipment ({draftWeek.shipments.length})</span>
                    <span className="font-mono-nums text-[var(--brand-fg)]">
                      {liveSummary.containersLoaded ?? 0} containers
                    </span>
                  </div>
                  {draftWeek.shipments.length === 0 ? (
                    <p className="text-xs text-[var(--faint)] bg-[var(--bg)] rounded-lg px-3 py-2 border border-dashed border-[var(--line)]">
                      No shipments filled for this week.
                    </p>
                  ) : (
                    <div className="overflow-x-auto border border-[var(--line)] rounded-xl">
                      <table className="w-full text-xs border-collapse">
                        <thead className="bg-[var(--bg)] text-[10px] uppercase tracking-[0.06em] text-[var(--faint)]">
                          <tr>
                            <th className="text-left px-3 py-2">Contract</th>
                            <th className="text-left px-3 py-2">Buyer</th>
                            <th className="text-left px-3 py-2">Cert</th>
                            <th className="text-right px-3 py-2">Cont.</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[var(--line)]">
                          {draftWeek.shipments.map((s, i) => (
                            <tr key={i}>
                              <td className="px-3 py-2 font-semibold mono text-[var(--fg)]">
                                {s.contractNo || '—'}
                              </td>
                              <td className="px-3 py-2 text-[var(--muted)]">{s.buyer || '—'}</td>
                              <td className="px-3 py-2 text-[var(--muted)]">{s.certNo || '—'}</td>
                              <td className="px-3 py-2 text-right font-mono-nums font-bold text-[var(--fg)]">
                                {s.containers ?? '—'}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>

                {/* D. Assigned Contracts & Current Status */}
                <div className="space-y-2 pt-3 border-t border-[var(--line)]">
                  <div className="flex items-center justify-between text-xs font-bold text-[var(--fg)]">
                    <span>D. Assigned Contracts &amp; Status ({assignmentRows.length})</span>
                    <span className="text-[11px] font-medium text-[var(--muted)]">Live synced to Shipments</span>
                  </div>
                  {assignmentRows.length === 0 ? (
                    <p className="text-xs text-[var(--faint)] bg-[var(--bg)] rounded-lg px-3 py-2 border border-dashed border-[var(--line)]">
                      No assigned contracts logged yet for this week.
                    </p>
                  ) : (
                    <div className="overflow-x-auto border border-[var(--line)] rounded-xl">
                      <table className="w-full text-xs border-collapse">
                        <thead className="bg-[var(--bg)] text-[10px] uppercase tracking-[0.06em] text-[var(--faint)]">
                          <tr>
                            <th className="text-left px-3 py-2">Contract</th>
                            <th className="text-left px-3 py-2">Assigned</th>
                            <th className="text-left px-3 py-2">Current Status</th>
                            <th className="text-right px-3 py-2">Date</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[var(--line)]">
                          {assignmentRows.map(({ row, rawIndex }) => (
                            <tr key={rawIndex}>
                              <td className="px-3 py-2 font-semibold mono text-[var(--fg)]">
                                {row.contractNo || '—'}
                                {row.remark && (
                                  <span className="block text-[10px] font-sans font-normal text-[var(--muted)]">
                                    {row.remark}
                                  </span>
                                )}
                              </td>
                              <td className="px-3 py-2 whitespace-nowrap">
                                <span className="inline-flex items-center gap-1.5 font-medium text-[var(--fg)]">
                                  <OfficerAvatar name={row.owner || 'Chaltu'} />
                                  {row.owner || 'Chaltu'}
                                </span>
                              </td>
                              <td className="px-3 py-2">
                                {row.status ? (
                                  (() => {
                                    const urgent = isUrgentContractStatus(row.status, row.statusDate);
                                    return (
                                      <span
                                        className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${
                                          urgent
                                            ? 'dbc-urgent-pulse bg-[var(--bad-bg)] text-[var(--bad)] border border-[var(--bad)]/30'
                                            : 'bg-[var(--brand-t)] text-[var(--brand-fg)]'
                                        }`}
                                      >
                                        {urgent && (
                                          <span className="dbc-urgent-dot relative w-1.5 h-1.5 rounded-full bg-[var(--bad)]" />
                                        )}
                                        {row.status}
                                      </span>
                                    );
                                  })()
                                ) : (
                                  <span className="text-[var(--faint)]">—</span>
                                )}
                              </td>
                              <td className="px-3 py-2 text-right font-mono-nums text-[var(--muted)] whitespace-nowrap">
                                {formatShortDate(row.statusDate) || '—'}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>

                {/* B. Load Train & C. Last Week Clue */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-3 border-t border-[var(--line)]">
                  <div className="space-y-1.5">
                    <div className="text-xs font-bold text-[var(--fg)]">
                      B. Load Train ({draftWeek.loadTrain.length})
                    </div>
                    {draftWeek.loadTrain.length === 0 ? (
                      <p className="text-[11px] text-[var(--faint)] bg-[var(--bg)] rounded-lg px-2.5 py-2 border border-dashed border-[var(--line)]">
                        No train loading entries.
                      </p>
                    ) : (
                      draftWeek.loadTrain.map((t, i) => (
                        <div
                          key={i}
                          className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-[var(--bg)] border border-[var(--line)] text-xs"
                        >
                          <div>
                            <span className="font-semibold mono text-[var(--fg)]">{t.contractNo || '—'}</span>
                            {t.buyer && <span className="text-[var(--muted)]"> · {t.buyer}</span>}
                          </div>
                          <span className="font-mono-nums font-semibold text-[var(--fg)]">
                            {t.containers ?? 0} cont.{t.trainDate ? ` · ${formatShortDate(t.trainDate)}` : ''}
                          </span>
                        </div>
                      ))
                    )}
                  </div>
                  <div className="space-y-1.5">
                    <div className="text-xs font-bold text-[var(--fg)]">
                      C. Last Week Clue ({clueRows.length})
                    </div>
                    {clueRows.length === 0 ? (
                      <p className="text-[11px] text-[var(--faint)] bg-[var(--bg)] rounded-lg px-2.5 py-2 border border-dashed border-[var(--line)]">
                        No upcoming clues logged.
                      </p>
                    ) : (
                      clueRows.map(({ row: c, rawIndex }) => (
                        <div
                          key={rawIndex}
                          className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-[var(--bg)] border border-[var(--line)] text-xs"
                        >
                          <div>
                            <span className="font-semibold mono text-[var(--fg)]">{c.contractNo || '—'}</span>
                            {c.buyer && <span className="text-[var(--muted)]"> · {c.buyer}</span>}
                          </div>
                          <span className="text-[11px] text-[var(--muted)]">
                            {[c.certNo, c.remark].filter(Boolean).join(' · ') || 'Upcoming'}
                          </span>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>
              )}

              {/* RIGHT COLUMN: DOCUMENTATION TEAM (E–G) */}
              {reportSections.docs && (
              <div className="bg-[var(--surface)] border border-[var(--line)] rounded-2xl p-5 space-y-5 dbc-shadow">
                <div className="flex items-center justify-between gap-3 border-b border-[var(--line)] pb-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-9 h-9 rounded-xl bg-[var(--brand-t)] text-[var(--brand-fg)] flex items-center justify-center shrink-0">
                      <Ship className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <h4 className="text-sm font-extrabold text-[var(--fg)] truncate">
                        Documentation Team Operations (E–G)
                      </h4>
                      <p className="text-[11px] text-[var(--muted)]">Bontu · George</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setTvReportOpen(false);
                      setDashboardSection('documentation');
                      setSubView('dashboard');
                    }}
                    className="no-print inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[var(--soft)] border border-[var(--line)] text-xs font-semibold text-[var(--fg)] hover:border-[var(--brand)] whitespace-nowrap shrink-0"
                  >
                    <Pencil className="w-3 h-3" /> Edit E–G
                  </button>
                </div>

                {/* E. Vessel Loaded & Planned */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <div className="text-xs font-bold text-[var(--fg)]">
                      E1. Vessel Loaded ({draftWeek.vesselsLoaded.length})
                    </div>
                    {draftWeek.vesselsLoaded.length === 0 ? (
                      <p className="text-[11px] text-[var(--faint)] bg-[var(--bg)] rounded-lg px-2.5 py-2 border border-dashed border-[var(--line)]">
                        None logged
                      </p>
                    ) : (
                      draftWeek.vesselsLoaded.map((v, i) => (
                        <div key={i} className="px-2.5 py-1.5 rounded-lg bg-[var(--bg)] border border-[var(--line)] text-xs">
                          <div className="font-semibold mono text-[var(--fg)]">{v.contract || '—'}</div>
                          <div className="text-[11px] text-[var(--muted)]">
                            {[formatShortDate(v.dateLoaded), v.remark].filter(Boolean).join(' · ') || 'Loaded'}
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                  <div className="space-y-1.5">
                    <div className="text-xs font-bold text-[var(--fg)]">
                      E2. Vessel Planned ({draftWeek.vesselsPlanned.length})
                    </div>
                    {draftWeek.vesselsPlanned.length === 0 ? (
                      <p className="text-[11px] text-[var(--faint)] bg-[var(--bg)] rounded-lg px-2.5 py-2 border border-dashed border-[var(--line)]">
                        None logged
                      </p>
                    ) : (
                      draftWeek.vesselsPlanned.map((v, i) => (
                        <div key={i} className="px-2.5 py-1.5 rounded-lg bg-[var(--bg)] border border-[var(--line)] text-xs">
                          <div className="font-semibold mono text-[var(--fg)]">{v.shipment || '—'}</div>
                          <div className="text-[11px] text-[var(--muted)]">
                            {[formatShortDate(v.plannedDate), v.remark].filter(Boolean).join(' · ') || 'Planned'}
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>

                {/* F. Docs Waiting */}
                <div className="space-y-2 pt-3 border-t border-[var(--line)]">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-[var(--fg)]">F. Docs Waiting</span>
                    <span className="text-[11px] font-mono-nums text-[var(--muted)]">
                      B/L Corrections Raised (Rule of 3):{' '}
                      <strong className="text-[var(--fg)]">{draftWeek.blCorrectionsRaised ?? 0}</strong>
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {(
                      [
                        ['icoAnnexQuality', 'ICO / Annex / Quality'],
                        ['originalBl', 'Original B/L'],
                        ['blCorrection', 'B/L Correction'],
                        ['draftBl', 'Draft B/L'],
                      ] as const
                    ).map(([field, label]) => {
                      const items = draftWeek.docsWaiting[field].filter((s) => s.trim() !== '');
                      return (
                        <div key={field} className="p-2.5 rounded-lg bg-[var(--bg)] border border-[var(--line)] space-y-1.5">
                          <div className="flex items-center justify-between text-[11px] font-bold text-[var(--fg)]">
                            <span>{label}</span>
                            <span className="px-1.5 py-0.5 rounded bg-[var(--surface)] border border-[var(--line)] font-mono-nums">
                              {items.length}
                            </span>
                          </div>
                          {items.length === 0 ? (
                            <span className="block text-[11px] text-[var(--faint)]">None waiting</span>
                          ) : (
                            <div className="flex flex-wrap gap-1">
                              {items.map((c, idx) => (
                                <span
                                  key={idx}
                                  className="px-2 py-0.5 rounded bg-[var(--surface)] border border-[var(--line)] text-[11px] mono font-semibold text-[var(--fg)]"
                                >
                                  {c}
                                </span>
                              ))}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* G. Docs To Be Sent */}
                <div className="space-y-2 pt-3 border-t border-[var(--line)]">
                  <div className="text-xs font-bold text-[var(--fg)]">
                    G. Docs To Be Sent ({draftWeek.docsToSend.length})
                  </div>
                  {draftWeek.docsToSend.length === 0 ? (
                    <p className="text-xs text-[var(--faint)] bg-[var(--bg)] rounded-lg px-3 py-2 border border-dashed border-[var(--line)]">
                      No document dispatch items logged.
                    </p>
                  ) : (
                    <div className="overflow-x-auto border border-[var(--line)] rounded-xl">
                      <table className="w-full text-xs border-collapse">
                        <thead className="bg-[var(--bg)] text-[10px] uppercase tracking-[0.06em] text-[var(--faint)]">
                          <tr>
                            <th className="text-left px-3 py-2">Last Plan</th>
                            <th className="text-left px-3 py-2">Sent</th>
                            <th className="text-left px-3 py-2">Next Plan</th>
                            <th className="text-left px-3 py-2">Status</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[var(--line)]">
                          {draftWeek.docsToSend.map((d, i) => (
                            <tr key={i}>
                              <td className="px-3 py-2 mono font-medium text-[var(--fg)]">
                                {d.lastWeekPlan || '—'}
                              </td>
                              <td className="px-3 py-2 font-mono-nums text-[var(--muted)] whitespace-nowrap">
                                {formatShortDate(d.sentDate) || '—'}
                              </td>
                              <td className="px-3 py-2 mono text-[var(--fg)]">{d.nextWeekPlan || '—'}</td>
                              <td className="px-3 py-2">
                                {d.status ? (
                                  <span className="inline-block px-2 py-0.5 rounded-full bg-[var(--brand-t)] text-[var(--brand-fg)] text-[11px] font-semibold">
                                    {d.status}
                                  </span>
                                ) : (
                                  <span className="text-[var(--faint)]">—</span>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>
              )}
            </div>
            )}

            {/* BOTTOM: MONEY & CARRIER COSTS (H & I) */}
            {(reportSections.payments || reportSections.costs) && (
            <div
              className={`grid grid-cols-1 gap-5 ${
                reportSections.payments && reportSections.costs ? 'lg:grid-cols-2' : ''
              }`}
            >
              {reportSections.payments && (
              <div className="bg-[var(--surface)] border border-[var(--line)] rounded-2xl p-5 space-y-3 dbc-shadow">
                <div className="flex items-center justify-between gap-2 border-b border-[var(--line)] pb-3">
                  <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-lg bg-[var(--good-bg)] text-[var(--good)] flex items-center justify-center shrink-0">
                      <Wallet className="w-4 h-4" />
                    </div>
                    <div>
                      <h4 className="text-sm font-extrabold text-[var(--fg)]">H. Payment Status (USD)</h4>
                      <p className="text-[11px] font-mono-nums text-[var(--muted)]">
                        Paid {formatMoneyFull(liveSummary.paidTotal)} · Waiting {formatMoneyFull(liveSummary.waitingTotal)} · Overdue {formatMoneyFull(liveSummary.overdueTotal)}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setTvReportOpen(false);
                      setDashboardSection('finance');
                      setSubView('dashboard');
                    }}
                    className="no-print inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[var(--soft)] border border-[var(--line)] text-xs font-semibold text-[var(--fg)] hover:border-[var(--brand)] whitespace-nowrap shrink-0"
                  >
                    <Pencil className="w-3 h-3" /> Edit H
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                  {(
                    [
                      ['paymentsPaid', 'Paid', 'var(--good)', 'var(--good-bg)'],
                      ['paymentsWaiting', 'Waiting', 'var(--warn)', 'var(--warn-bg)'],
                      ['paymentsOverdue', 'Overdue', 'var(--bad)', 'var(--bad-bg)'],
                    ] as const
                  ).map(([field, label, color, bg]) => (
                    <div key={field} className="rounded-xl border border-[var(--line)] p-3 space-y-1.5 bg-[var(--bg)]/50">
                      <div className="flex items-center justify-between">
                        <span className="font-bold" style={{ color }}>
                          {label}
                        </span>
                        <span
                          className="text-[10px] font-bold px-1.5 py-0.5 rounded-full font-mono-nums"
                          style={{ color, backgroundColor: bg }}
                        >
                          {draftWeek[field].length}
                        </span>
                      </div>
                      {draftWeek[field].length === 0 ? (
                        <div className="text-[11px] text-[var(--faint)]">None</div>
                      ) : (
                        draftWeek[field].map((p, idx) => (
                          <div
                            key={idx}
                            className="flex flex-col gap-0.5 px-2 py-1.5 rounded-lg bg-[var(--surface)] border border-[var(--line)]"
                          >
                            <span className="font-medium text-[var(--fg)] truncate">
                              {p.bankOrBuyer || 'Unspecified'}
                            </span>
                            <span className="font-mono-nums font-bold text-[var(--fg)] text-right">
                              {p.amount !== null ? formatMoneyFull(p.amount) : '—'}
                            </span>
                          </div>
                        ))
                      )}
                    </div>
                  ))}
                </div>
              </div>
              )}

              {reportSections.costs && (
              <div className="bg-[var(--surface)] border border-[var(--line)] rounded-2xl p-5 space-y-3 dbc-shadow">
                <div className="flex items-center justify-between gap-2 border-b border-[var(--line)] pb-3">
                  <div>
                    <h4 className="text-sm font-extrabold text-[var(--fg)]">I. Logistics &amp; Carrier Costs</h4>
                    <p className="text-[11px] font-mono-nums text-[var(--muted)]">
                      Total: <strong className="text-[var(--fg)]">{formatMoneyFull(liveSummary.costTotal, '')} Birr</strong>
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setTvReportOpen(false);
                      setDashboardSection('finance');
                      setSubView('dashboard');
                    }}
                    className="no-print inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[var(--soft)] border border-[var(--line)] text-xs font-semibold text-[var(--fg)] hover:border-[var(--brand)] whitespace-nowrap shrink-0"
                  >
                    <Pencil className="w-3 h-3" /> Edit I
                  </button>
                </div>
                {draftWeek.costs.length === 0 ? (
                  <p className="text-xs text-[var(--faint)] py-3">No carrier costs logged this week.</p>
                ) : (
                  <div className="overflow-x-auto border border-[var(--line)] rounded-xl">
                    <table className="w-full text-xs border-collapse">
                      <thead className="bg-[var(--bg)] text-[10px] uppercase tracking-[0.06em] text-[var(--faint)]">
                        <tr>
                          <th className="text-left px-3 py-2">Date</th>
                          <th className="text-left px-3 py-2">Contract</th>
                          <th className="text-left px-3 py-2">Category</th>
                          <th className="text-right px-3 py-2">Amount</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--line)]">
                        {draftWeek.costs.map((c, idx) => (
                          <tr key={idx}>
                            <td className="px-3 py-2 font-mono-nums text-[var(--muted)] whitespace-nowrap">
                              {formatShortDate(c.date) || '—'}
                            </td>
                            <td className="px-3 py-2 mono font-semibold text-[var(--fg)]">
                              {c.contractNo || '—'}
                            </td>
                            <td className="px-3 py-2 text-[var(--fg)]">{c.category || '—'}</td>
                            <td className="px-3 py-2 text-right font-mono-nums font-bold text-[var(--fg)] whitespace-nowrap">
                              {c.amount !== null ? `${formatMoneyFull(c.amount, '')} ${c.currency || 'Birr'}` : '—'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
              )}
            </div>
            )}

            {/* Sign-Off & Notes Footer */}
            {reportSections.signoff && (
            <div className="bg-[var(--surface)] border border-[var(--line)] rounded-2xl px-5 py-4 flex flex-wrap items-center justify-between gap-4 text-xs dbc-shadow">
              <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-[var(--muted)]">
                <span>
                  Prepared by: <strong className="text-[var(--fg)]">{draftWeek.signOff.preparedBy || activeOfficerName}</strong>
                </span>
                <span>
                  Reviewed by: <strong className="text-[var(--fg)]">{draftWeek.signOff.reviewedBy || 'Emnet Girma'}</strong>
                </span>
                <span>
                  Next Meeting: <strong className="text-[var(--fg)] font-mono-nums">{formatShortDate(draftWeek.signOff.nextMeeting) || 'Next Monday'}</strong>
                </span>
                <span>
                  Challenges: <strong className="text-[var(--fg)]">{draftWeek.challenges.length}</strong> · Escalations:{' '}
                  <strong className="text-[var(--fg)]">{draftWeek.escalations.length}</strong>
                </span>
              </div>
              <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--brand-fg)]">
                Daye Bensa Export Operations
              </span>
            </div>
            )}
          </div>
        </div>
      )}

      {/* SUBVIEW 3: MONTHLY SPECIAL REVIEW */}
      {subView === 'monthly-special' && (
        <div className="bg-[var(--surface)] border border-[var(--line)] rounded-xl p-5 space-y-4">
          <div className="flex items-center gap-2 border-b border-[var(--line)] pb-3">
            <FileText className="w-4 h-4 text-[var(--brand-fg)]" />
            <div>
              <h3 className="text-sm font-bold text-[var(--fg)]">
                Monthly Special Meeting Review — {draftMonth.label} ({draftMonth.quarter})
              </h3>
              <p className="text-xs text-[var(--muted)] font-mono-nums">
                Container Plan: {draftMonth.planContainers.toFixed(2)} · Sales Plan: $
                {draftMonth.planSalesUsd.toLocaleString('en-US')}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <label className="block space-y-1">
              <span className="text-xs font-semibold text-[var(--fg)]">Executive Summary</span>
              <textarea
                rows={3}
                value={draftMonth.specialReview.summary}
                onChange={(e) => {
                  setDraftMonth((m) => ({
                    ...m,
                    specialReview: { ...m.specialReview, summary: e.target.value },
                  }));
                  setMonthDirty(true);
                }}
                className="w-full px-3 py-2 text-xs bg-[var(--bg)] border border-[var(--line)] rounded-lg"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-semibold text-[var(--fg)]">Key Wins</span>
              <textarea
                rows={3}
                value={draftMonth.specialReview.keyWins}
                onChange={(e) => {
                  setDraftMonth((m) => ({
                    ...m,
                    specialReview: { ...m.specialReview, keyWins: e.target.value },
                  }));
                  setMonthDirty(true);
                }}
                className="w-full px-3 py-2 text-xs bg-[var(--bg)] border border-[var(--line)] rounded-lg"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-semibold text-[var(--fg)]">Repeat Challenges &amp; Bottlenecks</span>
              <textarea
                rows={3}
                value={draftMonth.specialReview.bottlenecks}
                onChange={(e) => {
                  setDraftMonth((m) => ({
                    ...m,
                    specialReview: { ...m.specialReview, bottlenecks: e.target.value },
                  }));
                  setMonthDirty(true);
                }}
                className="w-full px-3 py-2 text-xs bg-[var(--bg)] border border-[var(--line)] rounded-lg"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-semibold text-[var(--fg)]">Next Month Focus</span>
              <textarea
                rows={3}
                value={draftMonth.specialReview.nextMonthFocus}
                onChange={(e) => {
                  setDraftMonth((m) => ({
                    ...m,
                    specialReview: { ...m.specialReview, nextMonthFocus: e.target.value },
                  }));
                  setMonthDirty(true);
                }}
                className="w-full px-3 py-2 text-xs bg-[var(--bg)] border border-[var(--line)] rounded-lg"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-[var(--line)]">
            <label className="block space-y-1">
              <span className="text-xs font-medium text-[var(--muted)]">Prepared By</span>
              <input
                type="text"
                value={draftMonth.specialReview.preparedBy}
                onChange={(e) => {
                  setDraftMonth((m) => ({
                    ...m,
                    specialReview: { ...m.specialReview, preparedBy: e.target.value },
                  }));
                  setMonthDirty(true);
                }}
                className="w-full px-3 py-2 text-xs bg-[var(--bg)] border border-[var(--line)] rounded-lg"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-[var(--muted)]">Reviewed By</span>
              <input
                type="text"
                value={draftMonth.specialReview.reviewedBy}
                onChange={(e) => {
                  setDraftMonth((m) => ({
                    ...m,
                    specialReview: { ...m.specialReview, reviewedBy: e.target.value },
                  }));
                  setMonthDirty(true);
                }}
                className="w-full px-3 py-2 text-xs bg-[var(--bg)] border border-[var(--line)] rounded-lg"
              />
            </label>
          </div>
        </div>
      )}
        </div>

        {effectiveChatOpen && (
          <WeekChatSidebar
            weekId={draftWeek.id}
            weekNo={draftWeek.weekNo}
            comments={comments}
            activeOfficerName={activeOfficerName}
            isCloudMode={isCloudMode}
            isSupervisor={isSupervisor}
            currentUserUid={currentUserUid}
            onAddComment={onAddComment}
            onToggleResolved={onToggleCommentResolved}
            onDeleteComment={onDeleteComment}
          />
        )}
      </div>

      {carryModalOpen && carryPreview && (
        <ModalDialog
          icon={<ArrowRight className="w-4 h-4" />}
          title={`Carry forward from Week ${carryPreview.prevWeekNo} to Week ${draftWeek.weekNo}`}
          subtitle="Select which unfinished items to copy. Duplicates and completed bookings are skipped automatically."
          saveLabel={
            saving
              ? 'Carrying...'
              : `Carry selected (${carryPreview.categories
                  .filter((c) => carrySelection[c.key])
                  .reduce((sum, c) => sum + c.count, 0)})`
          }
          onClose={() => setCarryModalOpen(false)}
          onSave={handleConfirmCarryForward}
        >
          {carryPreview.totalAvailable === 0 ? (
            <div className="py-6 text-center text-xs text-[var(--muted)]">
              No unfinished items left to carry over from Week {carryPreview.prevWeekNo}. Everything is either completed or already in Week {draftWeek.weekNo}.
            </div>
          ) : (
            <div className="space-y-2">
              {carryPreview.categories.map((cat) => {
                const disabled = cat.count === 0;
                const checked = !disabled && carrySelection[cat.key];
                return (
                  <label
                    key={cat.key}
                    className={`flex items-start gap-3 p-3 rounded-xl border transition-colors ${
                      disabled
                        ? 'opacity-50 bg-[var(--bg)] border-[var(--line)] cursor-not-allowed'
                        : checked
                        ? 'bg-[var(--brand-t)]/50 border-[var(--brand)] cursor-pointer'
                        : 'bg-[var(--surface)] border-[var(--line)] hover:border-[var(--line2)] cursor-pointer'
                    }`}
                  >
                    <input
                      type="checkbox"
                      disabled={disabled}
                      checked={checked}
                      onChange={(e) =>
                        setCarrySelection((prev) => ({ ...prev, [cat.key]: e.target.checked }))
                      }
                      className="mt-0.5 accent-[var(--brand)]"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-[var(--fg)]">
                          {cat.label}{' '}
                          <span className="text-[11px] font-medium text-[var(--muted)]">
                            · {cat.section}
                          </span>
                        </span>
                        <span className="text-xs font-bold font-mono-nums text-[var(--brand-fg)]">
                          {cat.count}
                        </span>
                      </div>
                      {cat.samples.length > 0 && (
                        <div className="text-[11px] text-[var(--muted)] truncate mt-0.5">
                          {cat.samples.join(', ')}
                          {cat.count > cat.samples.length ? ` +${cat.count - cat.samples.length} more` : ''}
                        </div>
                      )}
                    </div>
                  </label>
                );
              })}
            </div>
          )}
        </ModalDialog>
      )}

      {/* Share Monday Meeting Brief Preview Modal (WhatsApp & Email) */}
      {shareBriefOpen && (
        <ModalDialog
          icon={<Mail className="w-4 h-4" />}
          title={`Share Week ${draftWeek.weekNo} Brief`}
          subtitle="Auto-formatted WhatsApp & Email summaries ready to copy or open in your mail client"
          onClose={() => setShareBriefOpen(false)}
        >
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="inline-flex rounded-lg border border-[var(--line2)] bg-[var(--bg)] p-0.5">
                <button
                  type="button"
                  onClick={() => setShareBriefTab('whatsapp')}
                  className={`px-3 py-1.5 rounded-md text-xs font-bold transition-colors ${
                    shareBriefTab === 'whatsapp'
                      ? 'bg-[var(--brand)] text-white'
                      : 'text-[var(--muted)] hover:text-[var(--fg)]'
                  }`}
                >
                  WhatsApp Brief
                </button>
                <button
                  type="button"
                  onClick={() => setShareBriefTab('email')}
                  className={`px-3 py-1.5 rounded-md text-xs font-bold transition-colors ${
                    shareBriefTab === 'email'
                      ? 'bg-[var(--brand)] text-white'
                      : 'text-[var(--muted)] hover:text-[var(--fg)]'
                  }`}
                >
                  Email Brief
                </button>
              </div>

              {shareBriefTab === 'whatsapp' ? (
                <button
                  type="button"
                  onClick={() =>
                    handleCopyTextFallback(whatsappBriefText, () => {
                      setWaCopied(true);
                      setTimeout(() => setWaCopied(false), 2200);
                    })
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--brand)] text-white text-xs font-bold hover:bg-[var(--brand-d)]"
                >
                  {waCopied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {waCopied ? 'Copied WhatsApp Brief!' : 'Copy WhatsApp Brief'}
                </button>
              ) : (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      handleCopyTextFallback(
                        `Subject: ${emailBrief.subject}\n\n${emailBrief.body}`,
                        () => {
                          setEmailCopied(true);
                          setTimeout(() => setEmailCopied(false), 2200);
                        }
                      )
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--brand)] text-white text-xs font-bold hover:bg-[var(--brand-d)]"
                  >
                    {emailCopied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    {emailCopied ? 'Copied Email!' : 'Copy Email'}
                  </button>
                  <a
                    href={`mailto:?subject=${encodeURIComponent(emailBrief.subject)}&body=${encodeURIComponent(emailBrief.body)}`}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--line2)] bg-[var(--surface)] text-xs font-bold text-[var(--fg)] hover:border-[var(--brand)]"
                  >
                    <Mail className="w-3.5 h-3.5 text-[var(--brand-fg)]" />
                    Open Mail App
                  </a>
                </div>
              )}
            </div>

            {shareBriefTab === 'email' && (
              <div className="px-3 py-2 rounded-lg bg-[var(--bg)] border border-[var(--line)] text-xs">
                <span className="font-bold text-[var(--muted)]">Subject: </span>
                <span className="font-semibold text-[var(--fg)]">{emailBrief.subject}</span>
              </div>
            )}

            <textarea
              readOnly
              rows={13}
              value={shareBriefTab === 'whatsapp' ? whatsappBriefText : emailBrief.body}
              className="w-full px-3 py-2.5 text-xs font-mono leading-relaxed bg-[var(--bg)] border border-[var(--line2)] rounded-xl text-[var(--fg)] focus:outline-none focus:border-[var(--brand)]"
            />
          </div>
        </ModalDialog>
      )}
    </div>
  );
};
