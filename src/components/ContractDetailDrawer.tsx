import React, { useEffect, useMemo } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  Box,
  CalendarDays,
  CheckCircle2,
  Coins,
  FileText,
  GitCommitHorizontal,
  Ship,
  X,
} from 'lucide-react';
import { LocalDocMeta, NavTab, WeeklyEntry } from '../types/logistics';
import { DashboardComputation } from '../utils/calculations';
import {
  buildContractTimeline,
  dayDiffIso,
  formatCompactUsd,
  formatShortDate,
  isIsoDate,
  isUrgentContractStatus,
  SHIPMENT_STAGES,
  todayIso,
} from '../utils/portalHelpers';
import { OfficerAvatar } from './PortalPrimitives';
import { StatusLabel } from './StatusText';

interface ContractDetailDrawerProps {
  contractNo: string | null;
  weeks: WeeklyEntry[];
  computed: DashboardComputation;
  docMeta: Record<string, LocalDocMeta>;
  onClose: () => void;
  onNavigate: (tab: NavTab) => void;
  onOpenWeek: (weekId: string) => void;
}

export const ContractDetailDrawer: React.FC<ContractDetailDrawerProps> = ({
  contractNo,
  weeks,
  computed,
  docMeta,
  onClose,
  onNavigate,
  onOpenWeek,
}) => {
  useEffect(() => {
    if (!contractNo) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [contractNo, onClose]);

  const bundle = useMemo(() => {
    if (!contractNo) return null;
    return buildContractTimeline(contractNo, weeks, computed, docMeta);
  }, [contractNo, weeks, computed, docMeta]);

  if (!contractNo || !bundle) return null;

  const s = bundle.shipment;
  const stageIdx = s ? Math.max(0, SHIPMENT_STAGES.findIndex((x) => x.key === s.stage)) : 0;
  const isUrgent = s ? isUrgentContractStatus(s.logisticsStatus || '', s.stageDate) : false;
  const today = todayIso();

  const jumpTo = (tab: NavTab) => {
    onClose();
    onNavigate(tab);
  };

  const jumpWeek = (weekId: string) => {
    onClose();
    onOpenWeek(weekId);
  };

  const categoryIcon = (cat: string) => {
    if (cat === 'vessel') return <Ship className="w-3.5 h-3.5 text-[var(--brand-fg)]" />;
    if (cat === 'docs') return <FileText className="w-3.5 h-3.5 text-[var(--warn)]" />;
    if (cat === 'finance') return <Coins className="w-3.5 h-3.5 text-[var(--good)]" />;
    if (cat === 'action') return <AlertTriangle className="w-3.5 h-3.5 text-[var(--bad)]" />;
    return <Box className="w-3.5 h-3.5 text-[var(--info)]" />;
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end no-print" role="dialog" aria-modal="true" aria-label={`Contract details for ${bundle.contractNo}`}>
      <button
        type="button"
        aria-label="Close contract drawer"
        onClick={onClose}
        className="flex-1 bg-[var(--overlay)] backdrop-blur-[1px]"
      />
      <aside className="relative w-full max-w-[540px] h-full bg-[var(--surface)] border-l border-[var(--line)] shadow-2xl flex flex-col dbc-tab-enter">
        {/* Header */}
        <div className="px-5 py-4 border-b border-[var(--line)] flex items-start justify-between gap-3 bg-[var(--bg)]/60">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[10.5px] font-bold uppercase tracking-[0.12em] text-[var(--brand-fg)]">
                Contract Unified View
              </span>
              {s && (
                <StatusLabel
                  status={SHIPMENT_STAGES[stageIdx]?.label || s.stage}
                  tone={s.stage === 'paid' ? 'good' : s.stage === 'vessel' || s.stage === 'sent' ? 'info' : 'warn'}
                />
              )}
              {isUrgent && s?.logisticsStatus && (
                <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-[var(--bad-bg)] border border-[var(--bad)]/30 text-[10.5px] font-bold text-[var(--bad)] dbc-urgent-pulse">
                  <span className="relative w-1.5 h-1.5 rounded-full bg-[var(--bad)] dbc-urgent-dot" />
                  Urgent
                </span>
              )}
            </div>
            <h2 className="text-xl font-extrabold font-mono text-[var(--fg)] tracking-tight truncate">
              {bundle.contractNo}
            </h2>
            <p className="text-xs text-[var(--muted)] truncate">
              {s?.buyer || 'Buyer not recorded'}
              {s?.certNo ? ` · Cert ${s.certNo}` : ''}
              {s?.containers !== null && s?.containers !== undefined ? ` · ${s.containers} containers` : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close drawer"
            className="w-8 h-8 rounded-full border border-[var(--line2)] bg-[var(--surface)] inline-flex items-center justify-center text-[var(--muted)] hover:text-[var(--fg)] hover:bg-[var(--soft)] shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {/* Quick Snapshot & Owner */}
          {s && (
            <div className="rounded-2xl border border-[var(--line)] bg-[var(--bg)] p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-semibold text-[var(--fg)]">
                  <OfficerAvatar name={s.owner} />
                  <div>
                    <div className="font-bold">{s.owner || 'Unassigned'}</div>
                    <div className="text-[11px] text-[var(--muted)]">
                      Latest anchor: Week {s.weekNo} ({s.meetingDate})
                    </div>
                  </div>
                </div>
                {s.vesselPlan && (
                  <div className="text-right text-[11px]">
                    <div className="text-[var(--faint)] uppercase font-bold tracking-wider">Vessel / Port</div>
                    <div className="font-semibold text-[var(--fg)]">{s.vesselPlan}</div>
                  </div>
                )}
              </div>

              {s.logisticsStatus && (
                <div className="text-xs px-3 py-2 rounded-lg bg-[var(--surface)] border border-[var(--line)]">
                  <span className="text-[var(--muted)] font-semibold">Logistics status: </span>
                  <strong className={isUrgent ? 'text-[var(--bad)]' : 'text-[var(--fg)]'}>
                    {s.logisticsStatus}
                  </strong>
                </div>
              )}

              {/* 5-Stage Progress Strip */}
              <div className="grid grid-cols-5 gap-1.5 pt-1">
                {SHIPMENT_STAGES.map((st, idx) => {
                  const done = idx <= stageIdx;
                  return (
                    <div key={st.key} className="space-y-1">
                      <div
                        className={`h-1.5 rounded-full ${
                          done ? 'bg-[var(--brand)]' : 'bg-[var(--line)]'
                        }`}
                      />
                      <div
                        className={`text-[10px] font-bold text-center truncate ${
                          idx === stageIdx
                            ? 'text-[var(--brand-fg)]'
                            : done
                            ? 'text-[var(--fg)]'
                            : 'text-[var(--faint)]'
                        }`}
                      >
                        {st.label}
                      </div>
                    </div>
                  );
                })}
              </div>

              {s.remark && (
                <div className="text-xs text-[var(--muted)] pt-1 border-t border-[var(--line)]">
                  <strong className="text-[var(--fg)]">Note:</strong> {s.remark}
                </div>
              )}
            </div>
          )}

          {/* Quick Jump Buttons */}
          <div className="flex flex-wrap gap-2">
            {bundle.relatedWeeks[0] && (
              <button
                type="button"
                onClick={() => jumpWeek(bundle.relatedWeeks[0].weekId)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--brand)] text-white text-xs font-bold hover:bg-[var(--brand-d)]"
              >
                <CalendarDays className="w-3.5 h-3.5" />
                Open Meetings (Wk {bundle.relatedWeeks[0].weekNo})
              </button>
            )}
            <button
              type="button"
              onClick={() => jumpTo('shipments')}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[var(--line2)] bg-[var(--surface)] text-xs font-bold text-[var(--fg)] hover:bg-[var(--soft)]"
            >
              Shipments <ArrowUpRight className="w-3 h-3" />
            </button>
            <button
              type="button"
              onClick={() => jumpTo('documents')}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[var(--line2)] bg-[var(--surface)] text-xs font-bold text-[var(--fg)] hover:bg-[var(--soft)]"
            >
              Documents ({bundle.docs.length}) <ArrowUpRight className="w-3 h-3" />
            </button>
            <button
              type="button"
              onClick={() => jumpTo('money')}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[var(--line2)] bg-[var(--surface)] text-xs font-bold text-[var(--fg)] hover:bg-[var(--soft)]"
            >
              Money ({bundle.costs.length + bundle.payments.length}) <ArrowUpRight className="w-3 h-3" />
            </button>
            <button
              type="button"
              onClick={() => jumpTo('actions')}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[var(--line2)] bg-[var(--surface)] text-xs font-bold text-[var(--fg)] hover:bg-[var(--soft)]"
            >
              Actions ({bundle.actions.length}) <ArrowUpRight className="w-3 h-3" />
            </button>
          </div>

          {/* Linked Documents */}
          <section className="space-y-2">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-extrabold uppercase tracking-[0.08em] text-[var(--faint)]">
                Linked Documents ({bundle.docs.length})
              </h3>
            </div>
            {bundle.docs.length === 0 ? (
              <div className="text-xs text-[var(--muted)] px-3 py-2.5 rounded-xl border border-dashed border-[var(--line)]">
                No waiting or sent documents linked to this contract yet.
              </div>
            ) : (
              <div className="space-y-1.5">
                {bundle.docs.map((d) => {
                  const days = d.status === 'waiting' && isIsoDate(d.raised) ? dayDiffIso(today, d.raised) : null;
                  const aging = days !== null && days >= 7;
                  return (
                    <div
                      key={d.uid}
                      className={`px-3 py-2.5 rounded-xl border flex items-center justify-between gap-2 text-xs ${
                        aging
                          ? 'bg-[var(--bad-bg)]/45 border-[var(--bad)]/30'
                          : 'bg-[var(--bg)] border-[var(--line)]'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="font-bold text-[var(--fg)]">{d.type}</div>
                        <div className="text-[11px] text-[var(--muted)]">
                          Wk {d.weekNo} · {d.owner || 'Docs'}
                          {d.note ? ` · ${d.note}` : ''}
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        {d.status === 'done' ? (
                          <span className="text-[var(--good)] font-bold">Done</span>
                        ) : (
                          <span className={aging ? 'text-[var(--bad)] font-bold' : 'text-[var(--warn)] font-bold'}>
                            {days !== null ? `${days}d waiting` : 'Waiting'}
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Linked Costs & Payments */}
          <section className="space-y-2">
            <h3 className="text-xs font-extrabold uppercase tracking-[0.08em] text-[var(--faint)]">
              Linked Costs &amp; Payments ({bundle.costs.length + bundle.payments.length})
            </h3>
            {bundle.costs.length === 0 && bundle.payments.length === 0 ? (
              <div className="text-xs text-[var(--muted)] px-3 py-2.5 rounded-xl border border-dashed border-[var(--line)]">
                No direct costs or matching buyer/bank payments recorded.
              </div>
            ) : (
              <div className="space-y-1.5">
                {bundle.payments.map((p) => (
                  <div
                    key={p.uid}
                    className={`px-3 py-2.5 rounded-xl border flex items-center justify-between gap-2 text-xs ${
                      p.kind === 'overdue'
                        ? 'bg-[var(--bad-bg)]/40 border-[var(--bad)]/30'
                        : p.kind === 'waiting'
                        ? 'bg-[var(--warn-bg)]/40 border-[var(--warn)]/30'
                        : 'bg-[var(--bg)] border-[var(--line)]'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="font-bold text-[var(--fg)]">Payment · {p.party}</div>
                      <div className="text-[11px] text-[var(--muted)]">
                        {p.kind.toUpperCase()} · Wk {p.weekNo}
                        {p.note ? ` · ${p.note}` : ''}
                      </div>
                    </div>
                    <span className="font-mono-nums font-bold text-[var(--fg)] shrink-0">
                      {formatCompactUsd(p.amount)}
                    </span>
                  </div>
                ))}
                {bundle.costs.map((c) => (
                  <div
                    key={c.uid}
                    className="px-3 py-2.5 rounded-xl border border-[var(--line)] bg-[var(--bg)] flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-bold text-[var(--fg)]">{c.category}</div>
                      <div className="text-[11px] text-[var(--muted)]">
                        {formatShortDate(c.date)} · Wk {c.weekNo}
                        {c.note ? ` · ${c.note}` : ''}
                      </div>
                    </div>
                    <span className="font-mono-nums font-bold text-[var(--fg)] shrink-0">
                      {c.currency} {c.amount.toLocaleString('en-US')}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Linked Actions */}
          <section className="space-y-2">
            <h3 className="text-xs font-extrabold uppercase tracking-[0.08em] text-[var(--faint)]">
              Linked Actions &amp; Escalations ({bundle.actions.length})
            </h3>
            {bundle.actions.length === 0 ? (
              <div className="text-xs text-[var(--muted)] px-3 py-2.5 rounded-xl border border-dashed border-[var(--line)]">
                No open or past actions mention this contract.
              </div>
            ) : (
              <div className="space-y-1.5">
                {bundle.actions.map((a) => (
                  <div
                    key={a.uid}
                    className="px-3 py-2.5 rounded-xl border border-[var(--line)] bg-[var(--bg)] flex items-start justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-bold text-[var(--fg)]">{a.title}</div>
                      <div className="text-[11px] text-[var(--muted)] mt-0.5">
                        {a.owner} · Wk {a.weekNo}
                        {a.due ? ` · due ${formatShortDate(a.due)}` : ''}
                      </div>
                    </div>
                    <StatusLabel
                      status={a.status}
                      tone={a.status === 'Closed' ? 'good' : a.escalate ? 'bad' : 'warn'}
                    />
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Unified Chronological Timeline */}
          <section className="space-y-2">
            <div className="flex items-center gap-1.5">
              <GitCommitHorizontal className="w-3.5 h-3.5 text-[var(--brand-fg)]" />
              <h3 className="text-xs font-extrabold uppercase tracking-[0.08em] text-[var(--faint)]">
                Unified History Timeline ({bundle.timeline.length})
              </h3>
            </div>
            {bundle.timeline.length === 0 ? (
              <div className="text-xs text-[var(--muted)] px-3 py-2.5 rounded-xl border border-dashed border-[var(--line)]">
                No timeline entries recorded yet.
              </div>
            ) : (
              <div className="relative pl-5 space-y-3 before:absolute before:left-[7px] before:top-2 before:bottom-2 before:w-px before:bg-[var(--line2)]">
                {bundle.timeline.map((ev) => (
                  <div key={ev.id} className="relative">
                    <span className="absolute -left-5 top-1 w-3.5 h-3.5 rounded-full bg-[var(--surface)] border border-[var(--line2)] inline-flex items-center justify-center">
                      {categoryIcon(ev.category)}
                    </span>
                    <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3 py-2 space-y-0.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-[var(--fg)]">{ev.title}</span>
                        <span className="text-[10.5px] font-mono-nums text-[var(--faint)] shrink-0">
                          Wk {ev.weekNo} · {formatShortDate(ev.date)}
                        </span>
                      </div>
                      {ev.detail && (
                        <div className="text-[11px] text-[var(--muted)]">{ev.detail}</div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {bundle.relatedWeeks.length > 0 && (
            <section className="pt-2 border-t border-[var(--line)]">
              <div className="text-[11px] font-bold text-[var(--faint)] uppercase tracking-wider mb-2">
                Appears in Meeting Weeks
              </div>
              <div className="flex flex-wrap gap-1.5">
                {bundle.relatedWeeks.map((rw) => (
                  <button
                    key={rw.weekId}
                    type="button"
                    onClick={() => jumpWeek(rw.weekId)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[var(--soft)] border border-[var(--line)] text-xs font-semibold text-[var(--fg)] hover:border-[var(--brand)]"
                  >
                    <CheckCircle2 className="w-3 h-3 text-[var(--brand-fg)]" />
                    Wk {rw.weekNo}
                  </button>
                ))}
              </div>
            </section>
          )}
        </div>
      </aside>
    </div>
  );
};
