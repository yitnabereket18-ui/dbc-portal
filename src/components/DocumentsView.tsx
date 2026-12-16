import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  FileText,
  Pencil,
  Plus,
} from 'lucide-react';
import { LocalDocMeta, WeeklyEntry } from '../types/logistics';
import {
  ACTION_OWNERS,
  dayDiffIso,
  defaultActiveWeekId,
  DOC_TYPE_TO_GROUP,
  DOC_TYPES,
  docMetaKey,
  DocTypeLabel,
  extractDocTasks,
  formatShortDate,
  isIsoDate,
  todayIso,
  UnifiedDocTask,
} from '../utils/portalHelpers';
import { ModalDialog, OfficerAvatar, PageHeader, StatTile } from './PortalPrimitives';
import { StatusLabel } from './StatusText';

interface DocumentsViewProps {
  weeks: WeeklyEntry[];
  docMeta: Record<string, LocalDocMeta>;
  activeOfficerName: string;
  onSaveWeek: (week: WeeklyEntry) => Promise<void> | void;
  onSaveDocMeta: (key: string, meta: LocalDocMeta) => void;
  onLogActivity: (text: string) => void;
  externalModalOpen?: boolean;
  onCloseExternalModal?: () => void;
}

type DocFilter = 'waiting' | DocTypeLabel | 'done';

export const DocumentsView: React.FC<DocumentsViewProps> = ({
  weeks,
  docMeta,
  activeOfficerName,
  onSaveWeek,
  onSaveDocMeta,
  onLogActivity,
  externalModalOpen,
  onCloseExternalModal,
}) => {
  const [filter, setFilter] = useState<DocFilter>('waiting');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<UnifiedDocTask | null>(null);
  const [formErr, setFormErr] = useState('');

  const [form, setForm] = useState<{
    contract: string;
    type: DocTypeLabel;
    owner: string;
    raised: string;
    note: string;
  }>({
    contract: '',
    type: 'Original B/L',
    owner: 'Bontu',
    raised: todayIso(),
    note: '',
  });

  const allDocs = useMemo(() => extractDocTasks(weeks, docMeta), [weeks, docMeta]);
  const waitingDocs = useMemo(() => allDocs.filter((d) => d.status === 'waiting'), [allDocs]);
  const doneDocs = useMemo(() => allDocs.filter((d) => d.status === 'done'), [allDocs]);

  const countType = (t: DocTypeLabel) => waitingDocs.filter((d) => d.type === t).length;
  const blCorrCount = countType('B/L correction');
  const today = todayIso();

  const rows = useMemo(() => {
    return allDocs
      .filter((d) => {
        if (filter === 'done') return d.status === 'done';
        return d.status === 'waiting' && (filter === 'waiting' || d.type === filter);
      })
      .sort((a, b) => a.raised.localeCompare(b.raised));
  }, [allDocs, filter]);

  const openNew = () => {
    setEditing(null);
    setFormErr('');
    setForm({
      contract: '',
      type: 'Original B/L',
      owner: activeOfficerName || 'Bontu',
      raised: todayIso(),
      note: '',
    });
    setModalOpen(true);
  };

  const openEdit = (d: UnifiedDocTask) => {
    setEditing(d);
    setFormErr('');
    setForm({
      contract: d.contract,
      type: d.type,
      owner: d.owner || 'Bontu',
      raised: isIsoDate(d.raised) ? d.raised : todayIso(),
      note: d.note || '',
    });
    setModalOpen(true);
  };

  const closeModal = () => {
    setModalOpen(false);
    setEditing(null);
    setFormErr('');
    if (onCloseExternalModal) onCloseExternalModal();
  };

  React.useEffect(() => {
    if (externalModalOpen) {
      openNew();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [externalModalOpen]);

  const getTargetWaitingWeek = (preferredWeekId?: string): WeeklyEntry | undefined => {
    if (preferredWeekId) return weeks.find((w) => w.id === preferredWeekId);
    const withWaiting = [...weeks]
      .sort((a, b) => a.order - b.order)
      .filter(
        (w) =>
          w.docsWaiting.originalBl.length > 0 ||
          w.docsWaiting.blCorrection.length > 0 ||
          w.docsWaiting.draftBl.length > 0 ||
          w.docsWaiting.icoAnnexQuality.length > 0
      );
    if (withWaiting.length > 0) return withWaiting[withWaiting.length - 1];
    return weeks.find((w) => w.id === defaultActiveWeekId(weeks)) || weeks[0];
  };

  const handleSave = async () => {
    const contract = form.contract.trim();
    if (!contract) {
      setFormErr('Enter the contract or shipment number.');
      return;
    }

    const wk = getTargetWaitingWeek(editing?.weekId);
    if (!wk) return;

    const groupKey = DOC_TYPE_TO_GROUP[form.type];
    let updatedWeek: WeeklyEntry = structuredClone(wk);

    // If editing an existing item, remove old entry first if group or source changed
    if (editing) {
      if (editing.source === 'waiting' && editing.groupKey) {
        updatedWeek.docsWaiting[editing.groupKey] = updatedWeek.docsWaiting[
          editing.groupKey
        ].filter((_, i) => i !== editing.index);
      } else if (editing.source === 'toSend') {
        updatedWeek.docsToSend = updatedWeek.docsToSend.filter((_, i) => i !== editing.index);
      }
    }

    if (groupKey) {
      updatedWeek.docsWaiting[groupKey] = [...updatedWeek.docsWaiting[groupKey], contract];
    } else {
      updatedWeek.docsToSend = [
        ...updatedWeek.docsToSend,
        {
          lastWeekPlan: contract,
          sentDate: '',
          nextWeekPlan: contract,
          status: form.note.trim() || 'Ready for bank',
          type: form.type,
          owner: form.owner,
          raised: form.raised,
          note: form.note.trim(),
        },
      ];
    }

    onSaveDocMeta(docMetaKey(contract, form.type), {
      owner: form.owner,
      raised: form.raised,
      note: form.note.trim(),
    });

    await onSaveWeek(updatedWeek);
    onLogActivity(`${activeOfficerName} ${editing ? 'updated' : 'added'} ${form.type} for ${contract}`);
    closeModal();
  };

  const handleDelete = async () => {
    if (!editing) return;
    const wk = weeks.find((w) => w.id === editing.weekId);
    if (!wk) return;

    const next = structuredClone(wk);
    if (editing.source === 'waiting' && editing.groupKey) {
      next.docsWaiting[editing.groupKey] = next.docsWaiting[editing.groupKey].filter(
        (_, i) => i !== editing.index
      );
    } else if (editing.source === 'toSend') {
      next.docsToSend = next.docsToSend.filter((_, i) => i !== editing.index);
    }
    await onSaveWeek(next);
    onLogActivity(`${activeOfficerName} removed document task ${editing.contract}`);
    closeModal();
  };

  const handleMarkDone = async (d: UnifiedDocTask) => {
    const wk = weeks.find((w) => w.id === d.weekId);
    if (!wk) return;
    const next = structuredClone(wk);
    const doneDate = todayIso();

    if (d.source === 'waiting' && d.groupKey) {
      next.docsWaiting[d.groupKey] = next.docsWaiting[d.groupKey].filter((_, i) => i !== d.index);
      next.docsToSend = [
        ...next.docsToSend,
        {
          lastWeekPlan: d.contract,
          sentDate: doneDate,
          nextWeekPlan: d.contract,
          status: 'Done',
          type: d.type,
          owner: d.owner,
          raised: d.raised,
          doneAt: doneDate,
          note: d.note,
        },
      ];
    } else if (d.source === 'toSend' && next.docsToSend[d.index]) {
      next.docsToSend[d.index] = {
        ...next.docsToSend[d.index],
        sentDate: doneDate,
        status: 'Done',
        doneAt: doneDate,
      };
    }

    onSaveDocMeta(docMetaKey(d.contract, d.type), {
      owner: d.owner,
      raised: d.raised,
      note: d.note,
      doneAt: doneDate,
    });
    await onSaveWeek(next);
    onLogActivity(`${activeOfficerName} marked ${d.type} for ${d.contract} done`);
  };

  const handleReopen = async (d: UnifiedDocTask) => {
    const targetWk = getTargetWaitingWeek(d.weekId) || weeks.find((w) => w.id === d.weekId);
    if (!targetWk) return;
    const next = structuredClone(targetWk);

    if (d.source === 'toSend' && d.weekId === targetWk.id) {
      next.docsToSend = next.docsToSend.filter((_, i) => i !== d.index);
    }
    const groupKey = DOC_TYPE_TO_GROUP[d.type];
    if (groupKey) {
      next.docsWaiting[groupKey] = [...next.docsWaiting[groupKey], d.contract];
    } else if (d.source === 'toSend' && d.weekId === targetWk.id) {
      next.docsToSend.push({
        lastWeekPlan: d.contract,
        sentDate: '',
        nextWeekPlan: d.contract,
        status: 'Ready for bank',
        type: d.type,
        owner: d.owner,
        raised: todayIso(),
        note: d.note,
      });
    }

    await onSaveWeek(next);
    onLogActivity(`${activeOfficerName} reopened ${d.type} for ${d.contract}`);
  };

  return (
    <div className="space-y-4">
      <PageHeader
        icon={<FileText className="w-3.5 h-3.5" />}
        eyebrow="Documents"
        title="Documents"
        subtitle="Everything Documentation is waiting for, and what is ready to go to the bank."
        actions={
          <button
            type="button"
            onClick={openNew}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-[10px] bg-[var(--brand)] text-white text-xs font-bold hover:bg-[var(--brand-d)]"
          >
            <Plus className="w-4 h-4" />
            Add document task
          </button>
        }
      />

      {/* 6 Filter Tiles */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <StatTile
          icon={<FileText className="w-4 h-4" />}
          value={waitingDocs.length}
          label="All waiting"
          sub="Open document tasks"
          active={filter === 'waiting'}
          onClick={() => setFilter('waiting')}
        />
        <StatTile
          icon={<FileText className="w-4 h-4" />}
          value={countType('Original B/L')}
          label="Original B/L"
          sub="Waiting on the line"
          active={filter === 'Original B/L'}
          onClick={() => setFilter('Original B/L')}
        />
        <StatTile
          icon={<Pencil className="w-4 h-4" />}
          tone={blCorrCount > 3 ? 'warn' : 'brand'}
          value={blCorrCount}
          label="B/L corrections"
          sub="Keep to 3 or fewer"
          active={filter === 'B/L correction'}
          onClick={() => setFilter('B/L correction')}
        />
        <StatTile
          icon={<FileText className="w-4 h-4" />}
          value={countType('Draft B/L')}
          label="Draft B/L"
          sub="To check"
          active={filter === 'Draft B/L'}
          onClick={() => setFilter('Draft B/L')}
        />
        <StatTile
          icon={<FileText className="w-4 h-4" />}
          value={countType('ICO / Annex / Quality')}
          label="ICO / Annex / Quality"
          sub="To prepare"
          active={filter === 'ICO / Annex / Quality'}
          onClick={() => setFilter('ICO / Annex / Quality')}
        />
        <StatTile
          icon={<CheckCircle2 className="w-4 h-4" />}
          value={doneDocs.length}
          label="Done"
          sub="Finished"
          active={filter === 'done'}
          onClick={() => setFilter('done')}
        />
      </div>

      {/* Rule of 3 Alert Banner */}
      {blCorrCount > 3 && (
        <div className="flex items-center gap-3 bg-[var(--surface)] border border-[var(--line)] rounded-[14px] px-4 py-3 dbc-shadow">
          <span className="w-[34px] h-[34px] rounded-full bg-[var(--warn-bg)] text-[var(--warn)] inline-flex items-center justify-center shrink-0">
            <AlertTriangle className="w-4 h-4" />
          </span>
          <div className="text-[13px]">
            <b className="block font-bold text-[var(--fg)]">
              {blCorrCount} B/L corrections are waiting
            </b>
            <span className="text-[var(--muted)]">
              MSC puts a shipment at the bottom of its queue after more than 3 corrections. Review
              the SI before upload.
            </span>
          </div>
        </div>
      )}

      {/* Table */}
      <div className="bg-[var(--surface)] border border-[var(--line)] rounded-2xl p-2 dbc-shadow">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[660px] border-collapse">
            <thead>
              <tr className="border-b border-[var(--line)]">
                <th className="text-left text-[10.5px] font-bold uppercase tracking-[0.1em] text-[var(--faint)] px-3 py-2.5">
                  Contract
                </th>
                <th className="text-left text-[10.5px] font-bold uppercase tracking-[0.1em] text-[var(--faint)] px-3 py-2.5">
                  What is needed
                </th>
                <th className="text-left text-[10.5px] font-bold uppercase tracking-[0.1em] text-[var(--faint)] px-3 py-2.5">
                  Who
                </th>
                <th className="text-left text-[10.5px] font-bold uppercase tracking-[0.1em] text-[var(--faint)] px-3 py-2.5">
                  {filter === 'done' ? 'Done' : 'Waiting'}
                </th>
                <th className="text-left text-[10.5px] font-bold uppercase tracking-[0.1em] text-[var(--faint)] px-3 py-2.5">
                  Note
                </th>
                <th className="px-3 py-2.5" />
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--line)]">
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-[var(--muted)]">
                    <b className="block text-[15px] text-[var(--fg)] mb-1">
                      {filter === 'done' ? 'Nothing marked done yet' : 'Nothing waiting'}
                    </b>
                    <span className="text-xs">
                      Add a document task when Documentation is waiting on something.
                    </span>
                  </td>
                </tr>
              ) : (
                rows.map((d) => {
                  const days = isIsoDate(d.raised) ? dayDiffIso(today, d.raised) : null;
                  const tone =
                    d.type === 'B/L correction'
                      ? 'warn'
                      : d.type === 'Send to bank'
                      ? 'info'
                      : 'neutral';
                  return (
                    <tr key={d.uid} className="hover:bg-[var(--soft)] transition-colors">
                      <td className="px-3 py-3">
                        <span className="mono text-[12.5px] font-semibold text-[var(--fg)]">
                          {d.contract}
                        </span>
                        <small className="block text-[11px] text-[var(--faint)]">Wk {d.weekNo}</small>
                      </td>
                      <td className="px-3 py-3">
                        <StatusLabel status={d.type} tone={tone} />
                      </td>
                      <td className="px-3 py-3">
                        <span className="inline-flex items-center gap-2 text-xs font-medium text-[var(--fg)]">
                          <OfficerAvatar name={d.owner} />
                          <span>{d.owner}</span>
                        </span>
                      </td>
                      <td className="px-3 py-3 text-[13px]">
                        {d.status === 'done' ? (
                          <span className="text-[var(--good)] font-semibold">
                            {formatShortDate(d.doneAt) || 'Done'}
                          </span>
                        ) : days === null ? (
                          '–'
                        ) : (
                          <span>
                            <span className={days >= 7 ? 'text-[var(--bad)] font-bold' : 'text-[var(--fg)]'}>
                              {days} day{days === 1 ? '' : 's'}
                            </span>
                            <small className="block text-xs text-[var(--muted)]">
                              since {formatShortDate(d.raised)}
                            </small>
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-3">
                        <small className="text-xs text-[var(--muted)]">{d.note || '—'}</small>
                      </td>
                      <td className="px-3 py-3">
                        <div className="flex items-center justify-end gap-1.5 flex-wrap">
                          {d.status === 'waiting' ? (
                            <button
                              type="button"
                              onClick={() => handleMarkDone(d)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[var(--brand-t)] border border-[var(--brand-t2)] text-[var(--brand-fg)] text-xs font-bold hover:bg-[var(--brand-t2)]"
                            >
                              <Check className="w-3.5 h-3.5" />
                              Mark done
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleReopen(d)}
                              className="px-2.5 py-1 rounded-lg border border-[var(--line2)] bg-[var(--surface)] text-[var(--fg)] text-xs font-bold hover:bg-[var(--soft)]"
                            >
                              Reopen
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => openEdit(d)}
                            aria-label="Edit document task"
                            className="p-1.5 rounded-lg text-[var(--muted)] hover:bg-[var(--soft)] hover:text-[var(--fg)]"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add / Edit Document Modal */}
      {modalOpen && (
        <ModalDialog
          icon={<FileText className="w-4 h-4" />}
          title={editing ? 'Edit document task' : 'Add document task'}
          subtitle="Something Documentation is waiting for or must send"
          onClose={closeModal}
          onSave={handleSave}
          onDelete={editing ? handleDelete : undefined}
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {formErr && (
              <div className="sm:col-span-2 px-3 py-2 rounded-lg bg-[var(--bad-bg)] text-[var(--bad)] text-xs font-bold">
                {formErr}
              </div>
            )}
            <label className="block">
              <span className="block text-xs font-bold text-[var(--muted)] mb-1">
                Contract / shipment no. *
              </span>
              <input
                type="text"
                value={form.contract}
                onChange={(e) => setForm((f) => ({ ...f, contract: e.target.value }))}
                placeholder="e.g. DBB18-0085B"
                className="w-full px-3 py-2 text-xs border border-[var(--line2)] rounded-[10px]"
              />
            </label>
            <label className="block">
              <span className="block text-xs font-bold text-[var(--muted)] mb-1">What is needed?</span>
              <select
                value={form.type}
                onChange={(e) => setForm((f) => ({ ...f, type: e.target.value as DocTypeLabel }))}
                className="w-full px-3 py-2 text-xs border border-[var(--line2)] rounded-[10px]"
              >
                {DOC_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="block text-xs font-bold text-[var(--muted)] mb-1">Who is on it?</span>
              <select
                value={form.owner}
                onChange={(e) => setForm((f) => ({ ...f, owner: e.target.value }))}
                className="w-full px-3 py-2 text-xs border border-[var(--line2)] rounded-[10px]"
              >
                {ACTION_OWNERS.map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="block text-xs font-bold text-[var(--muted)] mb-1">Waiting since</span>
              <input
                type="date"
                value={form.raised}
                onChange={(e) => setForm((f) => ({ ...f, raised: e.target.value }))}
                className="w-full px-3 py-2 text-xs border border-[var(--line2)] rounded-[10px]"
              />
            </label>
            <label className="block sm:col-span-2">
              <span className="block text-xs font-bold text-[var(--muted)] mb-1">Note</span>
              <textarea
                rows={2}
                value={form.note}
                onChange={(e) => setForm((f) => ({ ...f, note: e.target.value }))}
                className="w-full px-3 py-2 text-xs border border-[var(--line2)] rounded-[10px]"
              />
            </label>
          </div>
        </ModalDialog>
      )}
    </div>
  );
};
