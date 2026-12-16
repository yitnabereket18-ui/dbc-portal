import React, { useMemo } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Box,
  CalendarDays,
  CheckCircle2,
  Coins,
  Download,
  FileText,
  Home as HomeIcon,
  TrendingUp,
} from 'lucide-react';
import { DIRECTOR_PROFILE, TEAM_ROSTER } from '../data/initialWorkbook';
import { ActivityLogItem, LocalDocMeta, NavTab, WeeklyEntry } from '../types/logistics';
import { DashboardComputation } from '../utils/calculations';
import {
  dayDiffIso,
  extractActions,
  extractDocTasks,
  extractMoney,
  extractShipments,
  findOfficer,
  formatCompactUsd,
  formatShortDate,
  isIsoDate,
  SHIPMENT_STAGES,
  todayIso,
} from '../utils/portalHelpers';
import { useCountUp } from '../utils/useCountUp';
import { MonthlyContainersChart } from './Charts';
import { OfficerAvatar, PageHeader, StatTile } from './PortalPrimitives';
import { StatusLabel } from './StatusText';

interface HomeViewProps {
  activeOfficerName: string;
  computed: DashboardComputation;
  weeks: WeeklyEntry[];
  docMeta: Record<string, LocalDocMeta>;
  activity: ActivityLogItem[];
  onNavigate: (tab: NavTab) => void;
  onOpenThisWeeksMeeting: () => void;
  onExportPdf: () => void;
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
  weeks,
  docMeta,
  activity,
  onNavigate,
  onOpenThisWeeksMeeting,
  onExportPdf,
}) => {
  const profile = findOfficer(activeOfficerName) || TEAM_ROSTER[0];
  const isSup = profile.department === 'Supervisor' || profile.department === 'Management';
  const hr = new Date().getHours();
  const greeting = hr < 12 ? 'Good morning' : hr < 17 ? 'Good afternoon' : 'Good evening';
  const today = todayIso();

  const docsWaiting = useMemo(
    () => extractDocTasks(weeks, docMeta).filter((d) => d.status === 'waiting'),
    [weeks, docMeta]
  );
  const money = useMemo(() => extractMoney(weeks, computed), [weeks, computed]);
  const activeShipments = useMemo(
    () => extractShipments(weeks).filter((s) => s.stage !== 'paid').slice(0, 4),
    [weeks]
  );
  const openActionsCount = useMemo(
    () => extractActions(weeks).filter((a) => a.status !== 'Closed').length,
    [weeks]
  );

  // Smooth count-up values for the 6 KPI cards
  const cr = computed.currentMonthRow;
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
              onClick={onExportPdf}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-[10px] border border-[var(--line2)] bg-[var(--surface)] text-xs font-bold text-[var(--fg)] hover:bg-[var(--soft)]"
            >
              <Download className="w-3.5 h-3.5" />
              Download PDF
            </button>
            <button
              type="button"
              onClick={onOpenThisWeeksMeeting}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-[10px] bg-[var(--brand)] text-white text-xs font-bold hover:bg-[var(--brand-d)]"
            >
              <CalendarDays className="w-3.5 h-3.5" />
              Open this week&apos;s meeting
            </button>
          </>
        }
      />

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

      {/* Team + Recent Activity */}
      <div className="grid grid-cols-1 lg:grid-cols-[1.65fr_1fr] gap-4">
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
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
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
    </div>
  );
};
