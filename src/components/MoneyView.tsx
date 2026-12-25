import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Clock,
  Coins,
  Pencil,
  Plus,
  Wallet,
  X,
} from 'lucide-react';
import { WeeklyEntry } from '../types/logistics';
import { DashboardComputation } from '../utils/calculations';
import {
  dayDiffIso,
  defaultActiveWeekId,
  extractMoney,
  formatCompactUsd,
  formatDateWithYear,
  isIsoDate,
  loadCustomBanks,
  parseAnyDateToIso,
  saveCustomBank,
  STANDARD_BANKS,
  todayIso,
  UnifiedCostItem,
  UnifiedPaymentItem,
} from '../utils/portalHelpers';
import { ModalDialog, PageHeader, StatTile } from './PortalPrimitives';
import { DatePickerCell } from './DatePickerCell';

interface MoneyViewProps {
  weeks: WeeklyEntry[];
  computed: DashboardComputation;
  activeOfficerName: string;
  onSaveWeek: (week: WeeklyEntry, auditSummary?: string) => Promise<void> | void;
  onLogActivity: (text: string) => void;
  externalPayOpen?: boolean;
  externalCostOpen?: boolean;
  onCloseExternalModal?: () => void;
  customBanks?: string[];
  onAddCustomBank?: (name: string) => Promise<void> | void;
}

export const MoneyView: React.FC<MoneyViewProps> = ({
  weeks,
  computed,
  activeOfficerName,
  onSaveWeek,
  onLogActivity,
  externalPayOpen,
  externalCostOpen,
  onCloseExternalModal,
  customBanks: syncedCustomBanks,
  onAddCustomBank,
}) => {
  const money = useMemo(() => extractMoney(weeks, computed), [weeks, computed]);

  const [payModal, setPayModal] = useState(false);
  const [editPay, setEditPay] = useState<UnifiedPaymentItem | null>(null);
  const [localCustomBanks, setLocalCustomBanks] = useState<string[]>(() => loadCustomBanks());
  const customBanks = useMemo(
    () => Array.from(new Set([...(syncedCustomBanks || []), ...localCustomBanks])),
    [syncedCustomBanks, localCustomBanks]
  );
  const [customBankOpen, setCustomBankOpen] = useState(false);
  const [customBankDraft, setCustomBankDraft] = useState('');
  const [payForm, setPayForm] = useState<{
    kind: 'paid' | 'waiting' | 'overdue';
    party: string;
    amount: string;
    asOf: string;
    note: string;
  }>({
    kind: 'waiting',
    party: '',
    amount: '',
    asOf: todayIso(),
    note: '',
  });
  const [payErr, setPayErr] = useState('');

  const [costModal, setCostModal] = useState(false);
  const [editCost, setEditCost] = useState<UnifiedCostItem | null>(null);
  const [costForm, setCostForm] = useState<{
    date: string;
    contractNo: string;
    category: string;
    amount: string;
    currency: string;
    note: string;
  }>({
    date: todayIso(),
    contractNo: '',
    category: '',
    amount: '',
    currency: 'Birr',
    note: '',
  });
  const [costErr, setCostErr] = useState('');

  const openNewPay = () => {
    setEditPay(null);
    setPayErr('');
    setPayForm({
      kind: 'waiting',
      party: '',
      amount: '',
      asOf: todayIso(),
      note: '',
    });
    setPayModal(true);
  };

  const openEditPay = (p: UnifiedPaymentItem) => {
    setEditPay(p);
    setPayErr('');
    setPayForm({
      kind: p.kind,
      party: p.party,
      amount: String(p.amount),
      asOf: p.asOf || todayIso(),
      note: p.note || '',
    });
    setPayModal(true);
  };

  const openNewCost = () => {
    setEditCost(null);
    setCostErr('');
    setCostForm({
      date: todayIso(),
      contractNo: '',
      category: '',
      amount: '',
      currency: 'Birr',
      note: '',
    });
    setCostModal(true);
  };

  const openEditCost = (c: UnifiedCostItem) => {
    setEditCost(c);
    setCostErr('');
    setCostForm({
      date: c.date,
      contractNo: c.contractNo,
      category: c.category,
      amount: String(c.amount),
      currency: c.currency || 'Birr',
      note: c.note || '',
    });
    setCostModal(true);
  };

  React.useEffect(() => {
    if (externalPayOpen) openNewPay();
  }, [externalPayOpen]);

  React.useEffect(() => {
    if (externalCostOpen) openNewCost();
  }, [externalCostOpen]);

  const closeAllModals = () => {
    setPayModal(false);
    setCostModal(false);
    setEditPay(null);
    setEditCost(null);
    setPayErr('');
    setCostErr('');
    if (onCloseExternalModal) onCloseExternalModal();
  };

  const payListField = (kind: 'paid' | 'waiting' | 'overdue') =>
    kind === 'paid' ? 'paymentsPaid' : kind === 'waiting' ? 'paymentsWaiting' : 'paymentsOverdue';

  const handleSavePay = async () => {
    const party = payForm.party.trim();
    const amountNum = Number(payForm.amount);
    if (!party || payForm.amount.trim() === '' || Number.isNaN(amountNum)) {
      setPayErr('Enter the bank or buyer and the amount.');
      return;
    }

    const wk = weeks.find((w) => w.id === (editPay?.weekId || money.paymentWeekId));
    if (!wk) return;
    const next = structuredClone(wk);

    if (editPay) {
      const oldField = payListField(editPay.kind);
      next[oldField] = next[oldField].filter((_, i) => i !== editPay.index);
    }

    const newField = payListField(payForm.kind);
    next[newField] = [
      ...next[newField],
      {
        bankOrBuyer: party,
        amount: amountNum,
        asOf: payForm.asOf,
        note: payForm.note.trim(),
      },
    ];

    await onSaveWeek(next);
    onLogActivity(`${activeOfficerName} ${editPay ? 'updated' : 'added'} a ${payForm.kind} payment: ${party}`);
    closeAllModals();
  };

  const handleDeletePay = async () => {
    if (!editPay) return;
    const wk = weeks.find((w) => w.id === editPay.weekId);
    if (!wk) return;
    const next = structuredClone(wk);
    const field = payListField(editPay.kind);
    next[field] = next[field].filter((_, i) => i !== editPay.index);
    await onSaveWeek(next);
    onLogActivity(`${activeOfficerName} removed payment: ${editPay.party}`);
    closeAllModals();
  };

  const handleSaveCost = async () => {
    const cat = costForm.category.trim();
    const amountNum = Number(costForm.amount);
    if (!cat || costForm.amount.trim() === '' || Number.isNaN(amountNum)) {
      setCostErr('Enter what was paid and the amount.');
      return;
    }

    const targetWeekId = editCost?.weekId || defaultActiveWeekId(weeks);
    const wk = weeks.find((w) => w.id === targetWeekId);
    if (!wk) return;
    const next = structuredClone(wk);

    const row = {
      date: costForm.date,
      contractNo: costForm.contractNo.trim(),
      category: cat,
      amount: amountNum,
      currency: costForm.currency || 'Birr',
      note: costForm.note.trim(),
    };

    if (editCost) {
      next.costs[editCost.index] = row;
    } else {
      next.costs = [...next.costs, row];
    }

    await onSaveWeek(next);
    onLogActivity(`${activeOfficerName} logged cost: ${cat}`);
    closeAllModals();
  };

  const handleDeleteCost = async () => {
    if (!editCost) return;
    const wk = weeks.find((w) => w.id === editCost.weekId);
    if (!wk) return;
    const next = structuredClone(wk);
    next.costs = next.costs.filter((_, i) => i !== editCost.index);
    await onSaveWeek(next);
    onLogActivity(`${activeOfficerName} removed cost: ${editCost.category}`);
    closeAllModals();
  };

  const byCurrency = useMemo(() => {
    const map: Record<string, number> = {};
    money.costs.forEach((c) => {
      map[c.currency] = (map[c.currency] || 0) + c.amount;
    });
    return Object.entries(map)
      .map(([cur, total]) => `${cur} ${total.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`)
      .join(' · ');
  }, [money.costs]);

  const latestAsOf = money.payments.map((p) => p.asOf).filter(Boolean).pop();

  const renderGroup = (kind: 'paid' | 'waiting' | 'overdue', title: string, total: number) => {
    const list = money.payments.filter((p) => p.kind === kind);
    return (
      <div className="bg-[var(--surface)] border border-[var(--line)] rounded-2xl p-4 dbc-shadow">
        <div className="mb-3">
          <h2 className="text-base font-extrabold text-[var(--fg)]">{title}</h2>
          <p className="text-xs text-[var(--muted)]">{formatCompactUsd(total)} in total</p>
        </div>
        {list.length === 0 ? (
          <div className="py-6 text-center text-xs text-[var(--muted)]">None</div>
        ) : (
          <div className="divide-y divide-[var(--line)]">
            {list.map((p) => {
              const iso = parseAnyDateToIso(p.asOf);
              const ageDays = iso && isIsoDate(iso) ? dayDiffIso(todayIso(), iso) : null;
              const isAgingWaiting = kind === 'waiting' && ageDays !== null && ageDays >= 7;
              const isOverdue = kind === 'overdue';
              return (
                <div
                  key={p.uid}
                  className={`flex items-center gap-3 py-2.5 px-2 -mx-2 rounded-xl transition-colors ${
                    isOverdue
                      ? 'bg-[var(--bad-bg)]/35'
                      : isAgingWaiting
                      ? 'bg-[var(--warn-bg)]/35'
                      : ''
                  }`}
                >
                  <span
                    className={`w-[34px] h-[34px] rounded-[10px] inline-flex items-center justify-center shrink-0 ${
                      isOverdue
                        ? 'bg-[var(--bad-bg)] text-[var(--bad)]'
                        : kind === 'waiting'
                        ? 'bg-[var(--warn-bg)] text-[var(--warn)]'
                        : 'bg-[var(--brand-t)] text-[var(--brand-fg)]'
                    }`}
                  >
                    <Wallet className="w-4 h-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <b className="text-[13px] font-bold text-[var(--fg)] truncate">{p.party}</b>
                      {isOverdue && (
                        <span className="px-1.5 py-0.5 rounded bg-[var(--bad-bg)] border border-[var(--bad)]/30 text-[10px] font-bold text-[var(--bad)]">
                          Overdue
                        </span>
                      )}
                      {isAgingWaiting && (
                        <span className="px-1.5 py-0.5 rounded bg-[var(--warn-bg)] border border-[var(--warn)]/30 text-[10px] font-bold text-[var(--warn)]">
                          {ageDays}d waiting
                        </span>
                      )}
                    </div>
                    {p.note && <small className="block text-xs text-[var(--muted)] truncate">{p.note}</small>}
                  </div>
                  <b className="mono text-[12.5px] text-[var(--fg)]">
                    ${Math.round(p.amount).toLocaleString('en-US')}
                  </b>
                  <button
                    type="button"
                    onClick={() => openEditPay(p)}
                    aria-label="Edit payment"
                    className="p-1.5 rounded-lg text-[var(--muted)] hover:bg-[var(--soft)] hover:text-[var(--fg)]"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-4">
      <PageHeader
        icon={<Wallet className="w-3.5 h-3.5" />}
        eyebrow="Payments and costs"
        title="Money"
        subtitle="Buyer payments by status, and the carrier bills and costs we have paid."
        actions={
          <>
            <button
              type="button"
              onClick={openNewCost}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[10px] border border-[var(--line2)] bg-[var(--surface)] text-xs font-bold text-[var(--fg)] hover:bg-[var(--soft)]"
            >
              <Plus className="w-4 h-4" />
              Add cost
            </button>
            <button
              type="button"
              onClick={openNewPay}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-[10px] bg-[var(--brand)] text-white text-xs font-bold hover:bg-[var(--brand-d)]"
            >
              <Plus className="w-4 h-4" />
              Add payment
            </button>
          </>
        }
      />

      {/* 3 Summary Tiles */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
        <StatTile
          icon={<CheckCircle2 className="w-4 h-4" />}
          value={formatCompactUsd(money.paidTotal)}
          label="Paid"
          sub={latestAsOf ? `As of ${formatDateWithYear(latestAsOf)}` : 'Latest bank log'}
        />
        <StatTile
          icon={<Clock className="w-4 h-4" />}
          tone="warn"
          value={formatCompactUsd(money.waitingTotal)}
          label="Waiting for payment"
          sub="Pay window open"
        />
        <StatTile
          icon={<AlertTriangle className="w-4 h-4" />}
          tone={money.overdueTotal > 0 ? 'bad' : 'brand'}
          value={formatCompactUsd(money.overdueTotal)}
          label="Overdue"
          sub="Chase L/C after 7 days, CAD after 1 week"
        />
      </div>

      {/* 3 Breakdown Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {renderGroup('paid', 'Paid', money.paidTotal)}
        {renderGroup('waiting', 'Waiting', money.waitingTotal)}
        {renderGroup('overdue', 'Overdue', money.overdueTotal)}
      </div>

      {/* Costs Paid Table */}
      <div className="bg-[var(--surface)] border border-[var(--line)] rounded-2xl p-4 dbc-shadow">
        <div className="mb-3">
          <h2 className="text-base font-extrabold text-[var(--fg)]">Costs paid</h2>
          <p className="text-xs text-[var(--muted)]">{byCurrency || 'Nothing logged yet'}</p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[600px] border-collapse">
            <thead>
              <tr className="border-b border-[var(--line)]">
                <th className="text-left text-[10.5px] font-bold uppercase tracking-[0.1em] text-[var(--faint)] px-3 py-2.5">
                  Date
                </th>
                <th className="text-left text-[10.5px] font-bold uppercase tracking-[0.1em] text-[var(--faint)] px-3 py-2.5">
                  Contract
                </th>
                <th className="text-left text-[10.5px] font-bold uppercase tracking-[0.1em] text-[var(--faint)] px-3 py-2.5">
                  What
                </th>
                <th className="text-right text-[10.5px] font-bold uppercase tracking-[0.1em] text-[var(--faint)] px-3 py-2.5">
                  Amount
                </th>
                <th className="px-3 py-2.5" />
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--line)]">
              {money.costs.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-[var(--muted)]">
                    <b className="block text-sm text-[var(--fg)] mb-1">No costs yet</b>
                    <span className="text-xs">Log MSC and carrier bills here.</span>
                  </td>
                </tr>
              ) : (
                money.costs.map((c) => (
                  <tr key={c.uid} className="hover:bg-[var(--soft)] transition-colors">
                    <td className="px-3 py-3 text-[13px] text-[var(--fg)]">
                      {formatDateWithYear(c.date)}
                      {c.note && <small className="block text-xs text-[var(--muted)]">{c.note}</small>}
                    </td>
                    <td className="px-3 py-3">
                      <span className="mono text-xs text-[var(--fg)]">{c.contractNo || '–'}</span>
                    </td>
                    <td className="px-3 py-3 text-[13px] text-[var(--fg)]">
                      {c.category}
                      <small className="block text-[11px] text-[var(--faint)]">Wk {c.weekNo}</small>
                    </td>
                    <td className="px-3 py-3 text-right">
                      <span className="mono text-[12.5px] font-semibold text-[var(--fg)]">
                        {c.currency} {c.amount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </span>
                    </td>
                    <td className="px-3 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => openEditCost(c)}
                        aria-label="Edit cost"
                        className="p-1.5 rounded-lg text-[var(--muted)] hover:bg-[var(--soft)] hover:text-[var(--fg)]"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Payment Modal */}
      {payModal && (
        <ModalDialog
          icon={<Wallet className="w-4 h-4" />}
          title={editPay ? 'Edit payment' : 'Add payment'}
          subtitle="Amounts in USD"
          onClose={closeAllModals}
          onSave={handleSavePay}
          onDelete={editPay ? handleDeletePay : undefined}
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {payErr && (
              <div className="sm:col-span-2 px-3 py-2 rounded-lg bg-[var(--bad-bg)] text-[var(--bad)] text-xs font-bold">
                {payErr}
              </div>
            )}
            <label className="block">
              <span className="block text-xs font-bold text-[var(--muted)] mb-1">Status</span>
              <select
                value={payForm.kind}
                onChange={(e) =>
                  setPayForm((f) => ({
                    ...f,
                    kind: e.target.value as 'paid' | 'waiting' | 'overdue',
                  }))
                }
                className="w-full px-3 py-2 text-xs border border-[var(--line2)] rounded-[10px]"
              >
                <option value="paid">Paid</option>
                <option value="waiting">Waiting for payment</option>
                <option value="overdue">Overdue</option>
              </select>
            </label>
            <div className="block">
              <span className="block text-xs font-bold text-[var(--muted)] mb-1">Bank or buyer *</span>
              {customBankOpen ? (
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    value={customBankDraft}
                    onChange={(e) => setCustomBankDraft(e.target.value)}
                    placeholder="Enter custom bank or buyer"
                    autoFocus
                    className="w-full px-3 py-2 text-xs border border-[var(--brand)] rounded-[10px]"
                  />
                  <button
                    type="button"
                    title="Save bank"
                    onClick={() => {
                      const clean = customBankDraft.trim();
                      if (clean) {
                        setLocalCustomBanks(saveCustomBank(clean));
                        if (onAddCustomBank) {
                          void onAddCustomBank(clean);
                        }
                        setPayForm((f) => ({ ...f, party: clean }));
                      }
                      setCustomBankOpen(false);
                      setCustomBankDraft('');
                    }}
                    className="p-2 rounded-[10px] bg-[var(--brand)] text-white"
                  >
                    <Check className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    title="Cancel"
                    onClick={() => {
                      setCustomBankOpen(false);
                      setCustomBankDraft('');
                    }}
                    className="p-2 rounded-[10px] bg-[var(--soft)] text-[var(--muted)]"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              ) : (
                <div className="flex items-center gap-1.5">
                  <select
                    value={payForm.party}
                    onChange={(e) => setPayForm((f) => ({ ...f, party: e.target.value }))}
                    className="w-full px-3 py-2 text-xs border border-[var(--line2)] rounded-[10px] bg-[var(--surface)]"
                  >
                    <option value="">Select bank...</option>
                    {Array.from(new Set([...STANDARD_BANKS, ...customBanks])).map((bank) => (
                      <option key={bank} value={bank}>
                        {bank}
                      </option>
                    ))}
                    {payForm.party.trim() !== '' &&
                      !Array.from(new Set([...STANDARD_BANKS, ...customBanks])).some(
                        (b) => b.toLowerCase() === payForm.party.trim().toLowerCase()
                      ) && <option value={payForm.party}>{payForm.party}</option>}
                  </select>
                  <button
                    type="button"
                    title="Add or write custom bank not listed"
                    onClick={() => {
                      setCustomBankDraft(payForm.party || '');
                      setCustomBankOpen(true);
                    }}
                    className="p-2 rounded-[10px] border border-[var(--line2)] bg-[var(--soft)] text-[var(--muted)] hover:text-[var(--brand-fg)]"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </div>
            <label className="block">
              <span className="block text-xs font-bold text-[var(--muted)] mb-1">Amount (USD) *</span>
              <input
                type="number"
                step="any"
                value={payForm.amount}
                onChange={(e) => setPayForm((f) => ({ ...f, amount: e.target.value }))}
                className="w-full px-3 py-2 text-xs border border-[var(--line2)] rounded-[10px] font-mono-nums"
              />
            </label>
            <div className="block">
              <span className="block text-xs font-bold text-[var(--muted)] mb-1">As of date</span>
              <DatePickerCell
                fullYear
                value={payForm.asOf}
                onChange={(nextIso) => setPayForm((f) => ({ ...f, asOf: nextIso }))}
                placeholder="Pick date"
                ariaLabel="Payment as of date"
                className="px-3 py-2 border-[var(--line2)] rounded-[10px] bg-[var(--surface)]"
              />
            </div>
            <label className="block sm:col-span-2">
              <span className="block text-xs font-bold text-[var(--muted)] mb-1">Note</span>
              <input
                type="text"
                value={payForm.note}
                onChange={(e) => setPayForm((f) => ({ ...f, note: e.target.value }))}
                className="w-full px-3 py-2 text-xs border border-[var(--line2)] rounded-[10px]"
              />
            </label>
          </div>
        </ModalDialog>
      )}

      {/* Cost Modal */}
      {costModal && (
        <ModalDialog
          icon={<Coins className="w-4 h-4" />}
          title={editCost ? 'Edit cost' : 'Add cost'}
          subtitle="Carrier bills, penalties and other shipment costs"
          onClose={closeAllModals}
          onSave={handleSaveCost}
          onDelete={editCost ? handleDeleteCost : undefined}
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {costErr && (
              <div className="sm:col-span-2 px-3 py-2 rounded-lg bg-[var(--bad-bg)] text-[var(--bad)] text-xs font-bold">
                {costErr}
              </div>
            )}
            <div className="block">
              <span className="block text-xs font-bold text-[var(--muted)] mb-1">Date</span>
              <DatePickerCell
                fullYear
                value={costForm.date}
                onChange={(nextIso) => setCostForm((f) => ({ ...f, date: nextIso }))}
                placeholder="Pick date"
                ariaLabel="Cost date"
                className="px-3 py-2 border-[var(--line2)] rounded-[10px] bg-[var(--surface)]"
              />
            </div>
            <label className="block">
              <span className="block text-xs font-bold text-[var(--muted)] mb-1">
                Contract / shipment no.
              </span>
              <input
                type="text"
                value={costForm.contractNo}
                onChange={(e) => setCostForm((f) => ({ ...f, contractNo: e.target.value }))}
                className="w-full px-3 py-2 text-xs border border-[var(--line2)] rounded-[10px]"
              />
            </label>
            <label className="block">
              <span className="block text-xs font-bold text-[var(--muted)] mb-1">What was paid? *</span>
              <input
                type="text"
                value={costForm.category}
                onChange={(e) => setCostForm((f) => ({ ...f, category: e.target.value }))}
                placeholder="e.g. MSC bill payment"
                className="w-full px-3 py-2 text-xs border border-[var(--line2)] rounded-[10px]"
              />
            </label>
            <label className="block">
              <span className="block text-xs font-bold text-[var(--muted)] mb-1">Amount *</span>
              <input
                type="number"
                step="any"
                value={costForm.amount}
                onChange={(e) => setCostForm((f) => ({ ...f, amount: e.target.value }))}
                className="w-full px-3 py-2 text-xs border border-[var(--line2)] rounded-[10px] font-mono-nums"
              />
            </label>
            <label className="block">
              <span className="block text-xs font-bold text-[var(--muted)] mb-1">Currency</span>
              <select
                value={costForm.currency}
                onChange={(e) => setCostForm((f) => ({ ...f, currency: e.target.value }))}
                className="w-full px-3 py-2 text-xs border border-[var(--line2)] rounded-[10px]"
              >
                <option value="Birr">Birr</option>
                <option value="USD">USD</option>
              </select>
            </label>
            <label className="block">
              <span className="block text-xs font-bold text-[var(--muted)] mb-1">Note</span>
              <input
                type="text"
                value={costForm.note}
                onChange={(e) => setCostForm((f) => ({ ...f, note: e.target.value }))}
                className="w-full px-3 py-2 text-xs border border-[var(--line2)] rounded-[10px]"
              />
            </label>
          </div>
        </ModalDialog>
      )}
    </div>
  );
};
