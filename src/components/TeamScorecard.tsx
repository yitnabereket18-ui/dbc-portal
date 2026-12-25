import React, { useMemo } from 'react';
import { ArrowRight, Users } from 'lucide-react';
import { LocalDocMeta, WeeklyEntry } from '../types/logistics';
import { computeOfficerScorecards } from '../utils/portalHelpers';
import { OfficerAvatar } from './PortalPrimitives';

interface TeamScorecardProps {
  weeks: WeeklyEntry[];
  docMeta: Record<string, LocalDocMeta>;
  compact?: boolean;
  onOpenTeam?: () => void;
}

export const TeamScorecard: React.FC<TeamScorecardProps> = ({
  weeks,
  docMeta,
  compact = false,
  onOpenTeam,
}) => {
  const scorecards = useMemo(() => computeOfficerScorecards(weeks, docMeta), [weeks, docMeta]);

  const totalOpen = useMemo(
    () => scorecards.reduce((sum, s) => sum + s.loadScore, 0),
    [scorecards]
  );
  const avgCompletion = useMemo(() => {
    if (scorecards.length === 0) return 100;
    return Math.round(
      scorecards.reduce((sum, s) => sum + s.completionRatePct, 0) / scorecards.length
    );
  }, [scorecards]);

  return (
    <div className="bg-[var(--surface)] border border-[var(--line)] rounded-2xl p-4 sm:p-5 dbc-shadow space-y-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="w-9 h-9 rounded-[10px] bg-[var(--brand-t)] text-[var(--brand-fg)] inline-flex items-center justify-center shrink-0">
            <Users className="w-4 h-4" />
          </span>
          <div className="min-w-0">
            <h2 className="text-base font-extrabold text-[var(--fg)] leading-tight">
              Team Workload &amp; Completion Scorecard
            </h2>
            <p className="text-xs text-[var(--muted)]">
              {totalOpen} active items across {scorecards.length} officers · {avgCompletion}% average completion rate
            </p>
          </div>
        </div>
        {onOpenTeam && (
          <button
            type="button"
            onClick={onOpenTeam}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--line2)] bg-[var(--bg)] text-xs font-bold text-[var(--fg)] hover:border-[var(--brand)] shrink-0"
          >
            Open Team
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      <div
        className={`grid gap-3 ${
          compact
            ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3'
            : 'grid-cols-1 md:grid-cols-2 lg:grid-cols-3'
        }`}
      >
        {scorecards.map((sc) => {
          const barTone =
            sc.completionRatePct >= 80
              ? 'bg-[var(--good)]'
              : sc.completionRatePct >= 50
              ? 'bg-[var(--warn)]'
              : 'bg-[var(--bad)]';
          const hasRisk = sc.overdueActions > 0 || sc.agingDocs > 0;
          return (
            <div
              key={sc.id}
              className={`rounded-xl border p-3.5 space-y-2.5 ${
                hasRisk
                  ? 'border-[var(--bad)]/25 bg-[var(--bad-bg)]/20'
                  : 'border-[var(--line)] bg-[var(--bg)]'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <OfficerAvatar name={sc.name} />
                  <div className="min-w-0">
                    <div className="text-xs font-extrabold text-[var(--fg)] truncate">{sc.name}</div>
                    <div className="text-[10.5px] text-[var(--muted)] truncate">{sc.roleTitle}</div>
                  </div>
                </div>
                <span className="font-mono-nums text-sm font-extrabold text-[var(--fg)] shrink-0">
                  {sc.completionRatePct}%
                </span>
              </div>

              <div className="h-1.5 w-full rounded-full bg-[var(--line)] overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-500 ${barTone}`}
                  style={{ width: `${Math.min(100, Math.max(0, sc.completionRatePct))}%` }}
                />
              </div>

              <div className="grid grid-cols-3 gap-1.5 text-center text-[11px]">
                <div className="rounded-lg bg-[var(--surface)] border border-[var(--line)] py-1.5 px-1">
                  <div className="font-mono-nums font-extrabold text-[var(--fg)]">
                    {sc.activeShipments}
                  </div>
                  <div className="text-[10px] text-[var(--muted)]">Ships</div>
                </div>
                <div className="rounded-lg bg-[var(--surface)] border border-[var(--line)] py-1.5 px-1">
                  <div
                    className={`font-mono-nums font-extrabold ${
                      sc.agingDocs > 0 ? 'text-[var(--bad)]' : 'text-[var(--fg)]'
                    }`}
                  >
                    {sc.waitingDocs}
                  </div>
                  <div className="text-[10px] text-[var(--muted)]">
                    Docs{sc.agingDocs > 0 ? ` (${sc.agingDocs}!)` : ''}
                  </div>
                </div>
                <div className="rounded-lg bg-[var(--surface)] border border-[var(--line)] py-1.5 px-1">
                  <div
                    className={`font-mono-nums font-extrabold ${
                      sc.overdueActions > 0 ? 'text-[var(--bad)]' : 'text-[var(--fg)]'
                    }`}
                  >
                    {sc.openActions}
                  </div>
                  <div className="text-[10px] text-[var(--muted)]">
                    Acts{sc.overdueActions > 0 ? ` (${sc.overdueActions}!)` : ''}
                  </div>
                </div>
              </div>

              {!compact && (
                <div className="flex items-center justify-between text-[10.5px] text-[var(--muted)] pt-1 border-t border-[var(--line)]">
                  <span>
                    Done: <strong className="text-[var(--fg)]">{sc.completedShipments}</strong> ships ·{' '}
                    <strong className="text-[var(--fg)]">{sc.doneDocs}</strong> docs ·{' '}
                    <strong className="text-[var(--fg)]">{sc.closedActions}</strong> acts
                  </span>
                  <span className="font-semibold text-[var(--brand-fg)]">
                    {sc.loadScore} open
                  </span>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};
