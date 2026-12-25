import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, Box, Search, Wallet, X } from 'lucide-react';
import { LocalDocMeta, WeeklyEntry } from '../types/logistics';
import { DashboardComputation } from '../utils/calculations';
import {
  extractDocTasks,
  extractMoney,
  extractShipments,
  formatCompactUsd,
  isUrgentContractStatus,
  SHIPMENT_STAGES,
} from '../utils/portalHelpers';
import { StatusLabel } from './StatusText';

interface GlobalContractSearchProps {
  open: boolean;
  weeks: WeeklyEntry[];
  computed: DashboardComputation;
  docMeta: Record<string, LocalDocMeta>;
  onClose: () => void;
  onSelectContract: (contractNo: string) => void;
}

export const GlobalContractSearch: React.FC<GlobalContractSearchProps> = ({
  open,
  weeks,
  computed,
  docMeta,
  onClose,
  onSelectContract,
}) => {
  const [query, setQuery] = useState('');
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (open) {
      setQuery('');
      setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const shipments = useMemo(() => extractShipments(weeks), [weeks]);
  const docs = useMemo(() => extractDocTasks(weeks, docMeta), [weeks, docMeta]);
  const money = useMemo(() => extractMoney(weeks, computed), [weeks, computed]);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    const matchedContracts = shipments
      .filter((s) => {
        if (!q) return true;
        const hay = `${s.contractNo} ${s.buyer} ${s.certNo} ${s.owner} ${s.vesselPlan} ${s.remark} ${s.logisticsStatus || ''}`.toLowerCase();
        return hay.includes(q);
      })
      .slice(0, q ? 18 : 8);

    const matchedBanks = q
      ? money.payments
          .filter((p) => `${p.party} ${p.note}`.toLowerCase().includes(q))
          .slice(0, 5)
      : [];

    return { matchedContracts, matchedBanks };
  }, [query, shipments, money.payments]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-[10vh] px-4 no-print"
      role="dialog"
      aria-modal="true"
      aria-label="Global contract search"
    >
      <button
        type="button"
        aria-label="Close search"
        onClick={onClose}
        className="fixed inset-0 bg-[var(--overlay)] backdrop-blur-[1px]"
      />
      <div className="relative w-full max-w-xl bg-[var(--surface)] border border-[var(--line2)] rounded-2xl shadow-2xl overflow-hidden dbc-tab-enter">
        <div className="flex items-center gap-2.5 px-4 py-3 border-b border-[var(--line)]">
          <Search className="w-4 h-4 text-[var(--brand-fg)] shrink-0" />
          <input
            ref={inputRef}
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search contract no., buyer, vessel, port, status, or bank..."
            className="flex-1 bg-transparent text-sm text-[var(--fg)] placeholder:text-[var(--faint)] focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close search modal"
            className="p-1 rounded-lg text-[var(--muted)] hover:text-[var(--fg)] hover:bg-[var(--soft)]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="max-h-[58vh] overflow-y-auto p-2 space-y-2">
          <div className="px-2.5 pt-1 text-[10.5px] font-bold uppercase tracking-[0.1em] text-[var(--faint)]">
            Contracts across all weeks ({results.matchedContracts.length})
          </div>

          {results.matchedContracts.length === 0 ? (
            <div className="py-8 text-center text-xs text-[var(--muted)]">
              No matching contracts found for &ldquo;{query}&rdquo;.
            </div>
          ) : (
            <div className="space-y-0.5">
              {results.matchedContracts.map((s) => {
                const stageLabel = SHIPMENT_STAGES.find((x) => x.key === s.stage)?.label || s.stage;
                const docCount = docs.filter(
                  (d) =>
                    d.contract.trim().toLowerCase() === s.contractNo.trim().toLowerCase() &&
                    d.status === 'waiting'
                ).length;
                const urgent = isUrgentContractStatus(s.logisticsStatus || '', s.stageDate);
                return (
                  <button
                    key={s.uid}
                    type="button"
                    onClick={() => {
                      onSelectContract(s.contractNo);
                      onClose();
                    }}
                    className="w-full text-left flex items-center gap-3 px-3 py-2.5 rounded-xl hover:bg-[var(--soft)] transition-colors"
                  >
                    <span className="w-8 h-8 rounded-lg bg-[var(--brand-t)] text-[var(--brand-fg)] inline-flex items-center justify-center shrink-0">
                      <Box className="w-4 h-4" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="mono text-xs font-extrabold text-[var(--fg)]">
                          {s.contractNo}
                        </span>
                        <StatusLabel
                          status={stageLabel}
                          tone={s.stage === 'paid' ? 'good' : s.stage === 'vessel' || s.stage === 'sent' ? 'info' : 'warn'}
                        />
                        {urgent && (
                          <span className="px-1.5 py-0.5 rounded bg-[var(--bad-bg)] text-[var(--bad)] text-[10px] font-bold">
                            Urgent
                          </span>
                        )}
                        {docCount > 0 && (
                          <span className="px-1.5 py-0.5 rounded bg-[var(--warn-bg)] text-[var(--warn)] text-[10px] font-bold">
                            {docCount} doc{docCount === 1 ? '' : 's'} waiting
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-[var(--muted)] truncate mt-0.5">
                        {s.buyer || 'Buyer pending'} · Wk {s.weekNo} · {s.owner}
                        {s.vesselPlan ? ` · ${s.vesselPlan}` : ''}
                      </div>
                    </div>
                    <ArrowRight className="w-4 h-4 text-[var(--faint)] shrink-0" />
                  </button>
                );
              })}
            </div>
          )}

          {results.matchedBanks.length > 0 && (
            <div className="pt-2 border-t border-[var(--line)] space-y-1">
              <div className="px-2.5 text-[10.5px] font-bold uppercase tracking-[0.1em] text-[var(--faint)]">
                Matching Banks &amp; Payments
              </div>
              {results.matchedBanks.map((p) => (
                <div
                  key={p.uid}
                  className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-[var(--bg)] text-xs"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <Wallet className="w-3.5 h-3.5 text-[var(--brand-fg)] shrink-0" />
                    <span className="font-bold text-[var(--fg)] truncate">{p.party}</span>
                    <span className="text-[11px] text-[var(--muted)] uppercase">({p.kind})</span>
                  </div>
                  <span className="font-mono-nums font-bold text-[var(--fg)] shrink-0">
                    {formatCompactUsd(p.amount)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="px-4 py-2 border-t border-[var(--line)] bg-[var(--bg)]/60 flex items-center justify-between text-[11px] text-[var(--faint)]">
          <span>Click any contract to open full timeline drawer</span>
          <span className="font-mono">ESC to close</span>
        </div>
      </div>
    </div>
  );
};
