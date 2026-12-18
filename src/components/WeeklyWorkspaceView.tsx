import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  FileText,
  MessageSquare,
  Plus,
  Save,
  Trash2,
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
  formatMoneyFull,
  weekHasAnyData,
} from '../utils/calculations';
import { formatWeeklyMinutesWhatsApp } from '../utils/portalHelpers';
import { exportWeeklyMinutesPdf } from '../utils/pdfExport';
import { TEAM_ROSTER } from '../data/initialWorkbook';
import { StatusLabel } from './StatusText';
import { WeekChatSidebar } from './WeekChatSidebar';

interface WeeklyWorkspaceViewProps {
  months: MonthlyPlan[];
  weeks: WeeklyEntry[];
  selectedWeekId: string;
  onSelectWeek: (weekId: string) => void;
  activeOfficerName: string;
  onSaveWeek: (week: WeeklyEntry) => Promise<void> | void;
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
}

type SubViewMode = 'minute' | 'dashboard' | 'monthly-special';

const CHALLENGE_CODES: ChallengeCode[] = ['BL', 'DOC', 'BNK', 'SHP', 'CUS', 'INT', 'EXT', ''];

export const WeeklyWorkspaceView: React.FC<WeeklyWorkspaceViewProps> = ({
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
}) => {
  const sortedMonths = useMemo(() => [...months].sort((a, b) => a.order - b.order), [months]);
  const sortedWeeks = useMemo(() => [...weeks].sort((a, b) => a.order - b.order), [weeks]);

  const currentWeekSource = useMemo(
    () => sortedWeeks.find((w) => w.id === selectedWeekId) || sortedWeeks[0],
    [sortedWeeks, selectedWeekId]
  );

  const [subView, setSubView] = useState<SubViewMode>('minute');
  const [chatOpen, setChatOpen] = useState(true);
  const [draftWeek, setDraftWeek] = useState<WeeklyEntry>(currentWeekSource);
  const [isDirty, setIsDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState('');
  const [waCopied, setWaCopied] = useState(false);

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
      await onSaveWeek(normalized);
      setIsDirty(false);
      setSavedNotice(`Saved Wk ${draftWeek.weekNo}`);
    } finally {
      setSaving(false);
    }
  };

  const handleExportMinutesPdf = () => {
    exportWeeklyMinutesPdf({
      week: draftWeek,
      monthLabel: currentMonthSource.label,
      summary: liveSummary,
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
              2. Weekly Dashboard (A–H)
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
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {savedNotice && (
            <span className="inline-flex items-center gap-1 text-xs font-medium text-[var(--good)]">
              <Check className="w-3.5 h-3.5" />
              {savedNotice}
            </span>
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

      {/* Main Editor + Real-Time Team Chat Sidebar */}
      <div
        className={
          chatOpen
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
                      <input
                        type="text"
                        value={row.due}
                        onChange={(e) =>
                          updateWeekDraft((w) => {
                            const next = [...w.discussions];
                            next[idx] = { ...next[idx], due: e.target.value };
                            return { ...w, discussions: next };
                          })
                        }
                        placeholder="Due date"
                        className="w-full px-2.5 py-1.5 text-xs bg-[var(--bg)] border border-[var(--line)] rounded-lg"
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
                    <input
                      type="text"
                      value={row.due}
                      onChange={(e) =>
                        updateWeekDraft((w) => {
                          const next = [...w.challenges];
                          next[idx] = { ...next[idx], due: e.target.value };
                          return { ...w, challenges: next };
                        })
                      }
                      placeholder="Due"
                      className="lg:col-span-1 px-2 py-1.5 text-xs bg-[var(--bg)] border border-[var(--line)] rounded-lg"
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
                      <input
                        type="text"
                        value={row.targetDate}
                        onChange={(e) =>
                          updateWeekDraft((w) => {
                            const next = [...w.nextWeekPlan];
                            next[idx] = { ...next[idx], targetDate: e.target.value };
                            return { ...w, nextWeekPlan: next };
                          })
                        }
                        placeholder="Date"
                        className="sm:col-span-2 px-2 py-1.5 text-xs bg-[var(--bg)] border border-[var(--line)] rounded-lg"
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
                        <input
                          type="text"
                          value={row.neededBy}
                          onChange={(e) =>
                            updateWeekDraft((w) => {
                              const next = [...w.escalations];
                              next[idx] = { ...next[idx], neededBy: e.target.value };
                              return { ...w, escalations: next };
                            })
                          }
                          placeholder="Needed by"
                          className="w-full px-2 py-1.5 text-xs bg-[var(--bg)] border border-[var(--line)] rounded-lg"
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
              <label className="block space-y-1">
                <span className="text-xs font-medium text-[var(--muted)]">Next Monday Meeting</span>
                <input
                  type="text"
                  value={draftWeek.signOff.nextMeeting}
                  onChange={(e) =>
                    updateWeekDraft((w) => ({
                      ...w,
                      signOff: { ...w.signOff, nextMeeting: e.target.value },
                    }))
                  }
                  className="w-full px-3 py-2 text-xs bg-[var(--bg)] border border-[var(--line)] rounded-lg"
                />
              </label>
            </div>
          </div>
        </div>
      )}

      {/* SUBVIEW 2: WEEKLY OPERATIONAL DASHBOARD (A–H) */}
      {subView === 'dashboard' && (
        <div className="space-y-5">
          {/* LOGISTICS TEAM: A, B, C */}
          <div className="bg-[var(--surface)] border border-[var(--line)] rounded-xl p-5 space-y-5">
            <div className="border-b border-[var(--line)] pb-3 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-[var(--fg)]">
                  Logistics Team Operations (Rhobot · Bereket · Chaltu)
                </h3>
                <p className="text-xs text-[var(--muted)]">
                  A. Last Week Shipment · B. Load Train · C. Last Week Clue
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
                      className="col-span-4 px-2 py-1 text-xs bg-[var(--bg)] border border-[var(--line)] rounded-md"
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
                      className="col-span-4 px-2 py-1 text-xs bg-[var(--bg)] border border-[var(--line)] rounded-md"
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
                    <button
                      type="button"
                      onClick={() =>
                        updateWeekDraft((w) => ({
                          ...w,
                          loadTrain: w.loadTrain.filter((_, i) => i !== idx),
                        }))
                      }
                      className="col-span-2 p-1 text-[var(--faint)] hover:text-[var(--bad)] justify-self-end"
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
                          { contractNo: '', buyer: '', certNo: '', remark: '' },
                        ],
                      }))
                    }
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-[var(--soft)] border border-[var(--line)] text-xs font-medium text-[var(--fg)]"
                  >
                    <Plus className="w-3 h-3" /> Add
                  </button>
                </div>
                {draftWeek.lastWeekClue.map((row, idx) => (
                  <div key={idx} className="grid grid-cols-12 gap-1.5 items-center">
                    <input
                      type="text"
                      value={row.contractNo}
                      onChange={(e) =>
                        updateWeekDraft((w) => {
                          const next = [...w.lastWeekClue];
                          next[idx] = { ...next[idx], contractNo: e.target.value };
                          return { ...w, lastWeekClue: next };
                        })
                      }
                      placeholder="Contract"
                      className="col-span-4 px-2 py-1 text-xs bg-[var(--bg)] border border-[var(--line)] rounded-md"
                    />
                    <input
                      type="text"
                      value={row.buyer}
                      onChange={(e) =>
                        updateWeekDraft((w) => {
                          const next = [...w.lastWeekClue];
                          next[idx] = { ...next[idx], buyer: e.target.value };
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
                          next[idx] = { ...next[idx], certNo: e.target.value };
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
                          lastWeekClue: w.lastWeekClue.filter((_, i) => i !== idx),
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
          </div>

          {/* DOCUMENTATION TEAM: D, E, F */}
          <div className="bg-[var(--surface)] border border-[var(--line)] rounded-xl p-5 space-y-5">
            <div className="border-b border-[var(--line)] pb-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-[var(--fg)]">
                  Documentation Team Operations (Bontu · George)
                </h3>
                <p className="text-xs text-[var(--muted)]">
                  D. Vessel Status · E. Docs Waiting · F. Docs To Be Sent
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

            {/* D. Vessels Loaded & Planned */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[var(--fg)]">D1. Vessel Loaded</span>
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
                    <input
                      type="text"
                      value={row.dateLoaded}
                      onChange={(e) =>
                        updateWeekDraft((w) => {
                          const next = [...w.vesselsLoaded];
                          next[idx] = { ...next[idx], dateLoaded: e.target.value };
                          return { ...w, vesselsLoaded: next };
                        })
                      }
                      placeholder="Date loaded"
                      className="col-span-3 px-2 py-1 text-xs bg-[var(--bg)] border border-[var(--line)] rounded-md"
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
                  <span className="text-xs font-semibold text-[var(--fg)]">D2. Vessel Planned</span>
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
                    <input
                      type="text"
                      value={row.plannedDate}
                      onChange={(e) =>
                        updateWeekDraft((w) => {
                          const next = [...w.vesselsPlanned];
                          next[idx] = { ...next[idx], plannedDate: e.target.value };
                          return { ...w, vesselsPlanned: next };
                        })
                      }
                      placeholder="Planned date"
                      className="col-span-3 px-2 py-1 text-xs bg-[var(--bg)] border border-[var(--line)] rounded-md"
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

            {/* E. Docs Waiting On (Add button + individual contract inputs matching D1/D2) */}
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

            {/* F. Docs To Be Sent */}
            <div className="space-y-2 pt-3 border-t border-[var(--line)]">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-[var(--fg)]">F. Docs To Be Sent</span>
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
              {draftWeek.docsToSend.map((row, idx) => (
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
                  <input
                    type="text"
                    value={row.sentDate}
                    onChange={(e) =>
                      updateWeekDraft((w) => {
                        const next = [...w.docsToSend];
                        next[idx] = { ...next[idx], sentDate: e.target.value };
                        return { ...w, docsToSend: next };
                      })
                    }
                    placeholder="Sent date / doc"
                    className="sm:col-span-3 px-2.5 py-1.5 text-xs bg-[var(--bg)] border border-[var(--line)] rounded-lg"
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
                  <div className="sm:col-span-3 flex items-center gap-1">
                    <input
                      type="text"
                      value={row.status}
                      onChange={(e) =>
                        updateWeekDraft((w) => {
                          const next = [...w.docsToSend];
                          next[idx] = { ...next[idx], status: e.target.value };
                          return { ...w, docsToSend: next };
                        })
                      }
                      placeholder="Status"
                      className="w-full px-2.5 py-1.5 text-xs bg-[var(--bg)] border border-[var(--line)] rounded-lg"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        updateWeekDraft((w) => ({
                          ...w,
                          docsToSend: w.docsToSend.filter((_, i) => i !== idx),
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
          </div>

          {/* G. PAYMENT STATUS & H. COST */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="bg-[var(--surface)] border border-[var(--line)] rounded-xl p-5 space-y-4">
              <div className="flex items-center justify-between border-b border-[var(--line)] pb-2">
                <h3 className="text-sm font-bold text-[var(--fg)]">G. Payment Status (USD)</h3>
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
                  {draftWeek[field].map((row, idx) => (
                    <div key={idx} className="grid grid-cols-12 gap-1.5 items-center">
                      <input
                        type="text"
                        value={row.bankOrBuyer}
                        onChange={(e) =>
                          updateWeekDraft((w) => {
                            const next = [...w[field]];
                            next[idx] = { ...next[idx], bankOrBuyer: e.target.value };
                            return { ...w, [field]: next };
                          })
                        }
                        placeholder="Bank / Buyer"
                        className="col-span-6 px-2 py-1 text-xs bg-[var(--bg)] border border-[var(--line)] rounded-md"
                      />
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
                        className="col-span-5 px-2 py-1 text-xs bg-[var(--bg)] border border-[var(--line)] rounded-md font-mono-nums"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          updateWeekDraft((w) => ({
                            ...w,
                            [field]: w[field].filter((_, i) => i !== idx),
                          }))
                        }
                        className="col-span-1 p-1 text-[var(--faint)] hover:text-[var(--bad)]"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              ))}
            </div>

            <div className="bg-[var(--surface)] border border-[var(--line)] rounded-xl p-5 space-y-3">
              <div className="flex items-center justify-between border-b border-[var(--line)] pb-2">
                <h3 className="text-sm font-bold text-[var(--fg)]">H. Logistics &amp; Carrier Costs</h3>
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
                  {draftWeek.costs.map((row, idx) => (
                    <div key={idx} className="grid grid-cols-12 gap-1.5 items-center">
                      <input
                        type="text"
                        value={row.date}
                        onChange={(e) =>
                          updateWeekDraft((w) => {
                            const next = [...w.costs];
                            next[idx] = { ...next[idx], date: e.target.value };
                            return { ...w, costs: next };
                          })
                        }
                        placeholder="Date"
                        className="col-span-3 px-2 py-1 text-xs bg-[var(--bg)] border border-[var(--line)] rounded-md"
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
                        className="col-span-3 px-2 py-1 text-xs bg-[var(--bg)] border border-[var(--line)] rounded-md"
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
                        className="col-span-3 px-2 py-1 text-xs bg-[var(--bg)] border border-[var(--line)] rounded-md"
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
                        className="col-span-2 px-2 py-1 text-xs bg-[var(--bg)] border border-[var(--line)] rounded-md font-mono-nums"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          updateWeekDraft((w) => ({
                            ...w,
                            costs: w.costs.filter((_, i) => i !== idx),
                          }))
                        }
                        className="col-span-1 p-1 text-[var(--faint)] hover:text-[var(--bad)]"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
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

        {chatOpen && (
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
    </div>
  );
};
