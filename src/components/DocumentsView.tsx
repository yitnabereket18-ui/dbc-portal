import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  FileText,
  Pencil,
  Plus,
  Save,
  Ship,
  Trash2,
} from 'lucide-react';
import { LocalDocMeta, ShipmentStage, WeeklyEntry } from '../types/logistics';
import {
  ACTION_OWNERS,
  dayDiffIso,
  defaultActiveWeekId,
  DOC_TYPE_TO_GROUP,
  DOC_TYPES,
  DOCS_TO_SEND_STATUSES,
  docMetaKey,
  DocTypeLabel,
  extractDocTasks,
  extractShipments,
  findOfficer,
  formatShortDate,
  isIsoDate,
  todayIso,
  UnifiedDocTask,
  UnifiedShipmentItem,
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
type DocStageFilter = 'all' | 'vessel' | 'sent' | 'paid';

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
  const [stageFilter, setStageFilter] = useState<DocStageFilter>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<UnifiedDocTask | null>(null);
  const [formErr, setFormErr] = useState('');

  // Week selector & draft state for Documentation Team Operations (Bontu · George)
  const sortedWeeks = useMemo(() => [...weeks].sort((a, b) => a.order - b.order), [weeks]);
  const [opsWeekId, setOpsWeekId] = useState<string>(() => defaultActiveWeekId(weeks));
  const opsSourceWeek = useMemo(
    () => sortedWeeks.find((w) => w.id === opsWeekId) || sortedWeeks[0],
    [sortedWeeks, opsWeekId]
  );
  const [opsDraft, setOpsDraft] = useState<WeeklyEntry>(opsSourceWeek);
  const [opsDirty, setOpsDirty] = useState(false);
  const [opsSaving, setOpsSaving] = useState(false);
  const [opsSavedMsg, setOpsSavedMsg] = useState('');

  useEffect(() => {
    if (opsSourceWeek) {
      setOpsDraft(structuredClone(opsSourceWeek));
      setOpsDirty(false);
    }
  }, [opsSourceWeek]);

  const updateOpsDraft = (updater: (w: WeeklyEntry) => WeeklyEntry) => {
    setOpsDraft((prev) => updater(prev));
    setOpsDirty(true);
    setOpsSavedMsg('');
  };

  const handleSaveOpsWeek = async () => {
    if (!opsDraft) return;
    setOpsSaving(true);
    try {
      const cleaned: WeeklyEntry = {
        ...opsDraft,
        docsWaiting: {
          icoAnnexQuality: opsDraft.docsWaiting.icoAnnexQuality
            .map((s) => s.trim())
            .filter(Boolean)
            .slice(0, 25),
          originalBl: opsDraft.docsWaiting.originalBl
            .map((s) => s.trim())
            .filter(Boolean)
            .slice(0, 25),
          blCorrection: opsDraft.docsWaiting.blCorrection
            .map((s) => s.trim())
            .filter(Boolean)
            .slice(0, 25),
          draftBl: opsDraft.docsWaiting.draftBl
            .map((s) => s.trim())
            .filter(Boolean)
            .slice(0, 25),
        },
      };
      await onSaveWeek(cleaned);
      setOpsDirty(false);
      setOpsSavedMsg(`Saved Wk ${cleaned.weekNo}`);
      onLogActivity(`${activeOfficerName} saved Documentation Ops for Wk ${cleaned.weekNo}`);
    } finally {
      setOpsSaving(false);
    }
  };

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

  // Documentation Shipment Status rows (On vessel, Docs sent, Paid — moved from ShipmentsView)
  const allShipments = useMemo(() => extractShipments(weeks), [weeks]);
  const docPipelineShipments = useMemo(
    () =>
      allShipments.filter((s) => s.stage === 'vessel' || s.stage === 'sent' || s.stage === 'paid'),
    [allShipments]
  );
  const filteredPipelineShipments = useMemo(() => {
    if (stageFilter === 'all') return docPipelineShipments;
    return docPipelineShipments.filter((s) => s.stage === stageFilter);
  }, [docPipelineShipments, stageFilter]);

  const countDocStage = (st: Extract<ShipmentStage, 'vessel' | 'sent' | 'paid'>) =>
    allShipments.filter((s) => s.stage === st).length;

  const handleAdvanceDocShipment = async (item: UnifiedShipmentItem) => {
    const nextStage: ShipmentStage | null =
      item.stage === 'vessel' ? 'sent' : item.stage === 'sent' ? 'paid' : null;
    if (!nextStage) return;
    const wk = weeks.find((w) => w.id === item.weekId);
    if (!wk || item.source !== 'shipments') return;
    const nextShipments = [...wk.shipments];
    const row = nextShipments[item.index];
    if (!row) return;
    const todayDate = todayIso();
    nextShipments[item.index] = {
      ...row,
      stage: nextStage,
      stageDate: todayDate,
      milestones: {
        ...(row.milestones || {}),
        [nextStage]: {
          ...(row.milestones?.[nextStage] || {}),
          actual: todayDate,
        },
      },
    };
    await onSaveWeek({ ...wk, shipments: nextShipments });
    onLogActivity(
      `${activeOfficerName} marked ${item.contractNo} as "${
        nextStage === 'sent' ? 'Docs sent' : 'Paid'
      }"`
    );
  };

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
    const updatedWeek: WeeklyEntry = structuredClone(wk);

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
    <div className="space-y-5">
      <PageHeader
        icon={<FileText className="w-3.5 h-3.5" />}
        eyebrow="Documentation team"
        title="Documents"
        subtitle="Vessel status, pending B/L & ICO certificates, bank dispatches, and weekly documentation operations."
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

      {/* Documentation Shipment Status Cards (On vessel, Docs sent, Paid) */}
      <div className="space-y-2.5">
        <div className="text-[11px] font-bold uppercase tracking-[0.12em] text-[var(--faint)] px-0.5">
          Documentation Shipment Status
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <StatTile
            icon={<Ship className="w-4 h-4" />}
            value={countDocStage('vessel')}
            label="On vessel"
            sub="Waiting for documents"
            active={stageFilter === 'vessel'}
            onClick={() => setStageFilter((prev) => (prev === 'vessel' ? 'all' : 'vessel'))}
          />
          <StatTile
            icon={<FileText className="w-4 h-4" />}
            value={countDocStage('sent')}
            label="Docs sent"
            sub="With the bank"
            active={stageFilter === 'sent'}
            onClick={() => setStageFilter((prev) => (prev === 'sent' ? 'all' : 'sent'))}
          />
          <StatTile
            icon={<CheckCircle2 className="w-4 h-4" />}
            value={countDocStage('paid')}
            label="Paid"
            sub="Closed"
            active={stageFilter === 'paid'}
            onClick={() => setStageFilter((prev) => (prev === 'paid' ? 'all' : 'paid'))}
          />
        </div>

        {/* Documentation Pipeline Shipments Table */}
        <div className="bg-[var(--surface)] border border-[var(--line)] rounded-2xl p-3 dbc-shadow">
          <div className="flex flex-wrap items-center justify-between gap-2 px-2 pb-2 border-b border-[var(--line)]">
            <span className="text-xs font-extrabold text-[var(--fg)]">
              Shipments in Documentation ({filteredPipelineShipments.length})
            </span>
            {stageFilter !== 'all' && (
              <button
                type="button"
                onClick={() => setStageFilter('all')}
                className="text-xs font-bold text-[var(--brand-fg)] hover:underline"
              >
                Show all ({docPipelineShipments.length})
              </button>
            )}
          </div>
          {filteredPipelineShipments.length === 0 ? (
            <div className="py-5 text-center text-xs text-[var(--muted)]">
              No shipments currently in this documentation stage.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[620px] text-xs border-collapse">
                <thead>
                  <tr className="border-b border-[var(--line)] text-[10.5px] font-bold uppercase tracking-[0.08em] text-[var(--faint)]">
                    <th className="text-left px-3 py-2">Contract</th>
                    <th className="text-left px-3 py-2">Buyer</th>
                    <th className="text-right px-3 py-2">Cont.</th>
                    <th className="text-left px-3 py-2">Status</th>
                    <th className="text-left px-3 py-2">Owner</th>
                    <th className="text-right px-3 py-2">Next Step</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--line)]">
                  {filteredPipelineShipments.map((s) => (
                    <tr key={s.uid} className="hover:bg-[var(--soft)]">
                      <td className="px-3 py-2.5 mono font-semibold text-[var(--fg)]">
                        {s.contractNo}
                      </td>
                      <td className="px-3 py-2.5 text-[var(--muted)]">{s.buyer || '—'}</td>
                      <td className="px-3 py-2.5 text-right font-mono-nums font-bold">
                        {s.containers ?? '—'}
                      </td>
                      <td className="px-3 py-2.5">
                        <StatusLabel
                          status={
                            s.stage === 'vessel'
                              ? 'On vessel'
                              : s.stage === 'sent'
                              ? 'Docs sent'
                              : 'Paid'
                          }
                          tone={s.stage === 'paid' ? 'good' : s.stage === 'sent' ? 'info' : 'warn'}
                        />
                        {s.stageDate && (
                          <span className="ml-2 text-[11px] text-[var(--muted)]">
                            {formatShortDate(s.stageDate)}
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-2.5">
                        <span className="inline-flex items-center gap-1.5">
                          <OfficerAvatar name={s.owner} />
                          <span>{findOfficer(s.owner)?.name || s.owner}</span>
                        </span>
                      </td>
                      <td className="px-3 py-2.5 text-right">
                        {s.stage === 'vessel' && (
                          <button
                            type="button"
                            onClick={() => handleAdvanceDocShipment(s)}
                            className="px-2.5 py-1 rounded-lg bg-[var(--brand-t)] border border-[var(--brand-t2)] text-[var(--brand-fg)] text-xs font-bold hover:bg-[var(--brand-t2)]"
                          >
                            Mark docs sent
                          </button>
                        )}
                        {s.stage === 'sent' && (
                          <button
                            type="button"
                            onClick={() => handleAdvanceDocShipment(s)}
                            className="px-2.5 py-1 rounded-lg bg-[var(--brand-t)] border border-[var(--brand-t2)] text-[var(--brand-fg)] text-xs font-bold hover:bg-[var(--brand-t2)]"
                          >
                            Mark paid
                          </button>
                        )}
                        {s.stage === 'paid' && (
                          <span className="text-[11px] font-bold text-[var(--good)]">Closed</span>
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

      {/* Pending Document Filter Tiles */}
      <div className="space-y-2.5">
        <div className="text-[11px] font-bold uppercase tracking-[0.12em] text-[var(--faint)] px-0.5">
          Pending Document Queue
        </div>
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

      {/* Waiting Docs Table */}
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

      {/* Documentation Team Operations (Bontu · George) — D · E · F Panel */}
      {opsDraft && (
        <div className="bg-[var(--surface)] border border-[var(--line)] rounded-2xl p-5 space-y-4 dbc-shadow">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--line)] pb-3">
            <div>
              <h3 className="text-sm font-extrabold text-[var(--fg)]">
                Documentation Team Operations (Bontu · George)
              </h3>
              <p className="text-xs text-[var(--muted)]">
                D. Vessel Status · E. Docs Waiting · F. Docs To Be Sent
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <select
                aria-label="Select week for Documentation Team Operations"
                value={opsWeekId}
                onChange={(e) => setOpsWeekId(e.target.value)}
                className="px-2.5 py-1.5 text-xs font-semibold bg-[var(--bg)] border border-[var(--line2)] rounded-lg text-[var(--fg)]"
              >
                {sortedWeeks.map((w) => (
                  <option key={w.id} value={w.id}>
                    Wk {w.weekNo} · {w.meetingDate}
                  </option>
                ))}
              </select>
              <label className="flex items-center gap-1.5 text-xs">
                <span className="text-[var(--muted)]">B/L Corrections Raised (Rule of 3):</span>
                <input
                  type="number"
                  value={opsDraft.blCorrectionsRaised ?? ''}
                  onChange={(e) =>
                    updateOpsDraft((w) => ({
                      ...w,
                      blCorrectionsRaised: e.target.value === '' ? null : Number(e.target.value),
                    }))
                  }
                  placeholder="0"
                  className="w-16 px-2 py-1 text-xs bg-[var(--bg)] border border-[var(--line)] rounded-md font-mono-nums"
                />
              </label>
              <button
                type="button"
                disabled={opsSaving}
                onClick={handleSaveOpsWeek}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                  opsDirty
                    ? 'bg-[var(--brand)] text-white hover:bg-[var(--brand-d)]'
                    : 'bg-[var(--soft)] text-[var(--fg)] border border-[var(--line)]'
                }`}
              >
                <Save className="w-3.5 h-3.5" />
                {opsSaving ? 'Saving...' : opsDirty ? 'Save Week Ops' : 'Saved'}
              </button>
              {opsSavedMsg && (
                <span className="text-xs font-bold text-[var(--good)]">{opsSavedMsg}</span>
              )}
            </div>
          </div>

          {/* D1 & D2 Vessels */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-[var(--fg)]">D1. Vessel Loaded</span>
                <button
                  type="button"
                  disabled={opsDraft.vesselsLoaded.length >= 25}
                  onClick={() =>
                    updateOpsDraft((w) => ({
                      ...w,
                      vesselsLoaded: [
                        ...w.vesselsLoaded,
                        { contract: '', dateLoaded: '', remark: '' },
                      ],
                    }))
                  }
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-[var(--soft)] border border-[var(--line)] text-xs font-medium text-[var(--fg)]"
                >
                  <Plus className="w-3 h-3" /> Add
                </button>
              </div>
              {opsDraft.vesselsLoaded.map((row, idx) => (
                <div key={idx} className="grid grid-cols-12 gap-1.5 items-center">
                  <input
                    type="text"
                    value={row.contract}
                    onChange={(e) =>
                      updateOpsDraft((w) => {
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
                      updateOpsDraft((w) => {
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
                      updateOpsDraft((w) => {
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
                      updateOpsDraft((w) => ({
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
                  disabled={opsDraft.vesselsPlanned.length >= 25}
                  onClick={() =>
                    updateOpsDraft((w) => ({
                      ...w,
                      vesselsPlanned: [
                        ...w.vesselsPlanned,
                        { shipment: '', plannedDate: '', remark: '' },
                      ],
                    }))
                  }
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-[var(--soft)] border border-[var(--line)] text-xs font-medium text-[var(--fg)]"
                >
                  <Plus className="w-3 h-3" /> Add
                </button>
              </div>
              {opsDraft.vesselsPlanned.map((row, idx) => (
                <div key={idx} className="grid grid-cols-12 gap-1.5 items-center">
                  <input
                    type="text"
                    value={row.shipment}
                    onChange={(e) =>
                      updateOpsDraft((w) => {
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
                      updateOpsDraft((w) => {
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
                      updateOpsDraft((w) => {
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
                      updateOpsDraft((w) => ({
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

          {/* E. Docs Waiting (Individual contract inputs with + Add button) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 pt-3 border-t border-[var(--line)]">
            {(
              [
                ['icoAnnexQuality', 'ICO / Annex / Quality'],
                ['originalBl', 'Original B/L'],
                ['blCorrection', 'B/L Correction'],
                ['draftBl', 'Draft B/L'],
              ] as const
            ).map(([field, label]) => {
              const items = opsDraft.docsWaiting[field];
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
                        updateOpsDraft((w) => ({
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
                              updateOpsDraft((w) => {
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
                              updateOpsDraft((w) => ({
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
                  disabled={opsDraft.docsToSend.length >= 25}
                  onClick={() =>
                    updateOpsDraft((w) => ({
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
              {opsDraft.docsToSend.length > 0 && (
                <div className="hidden lg:grid lg:grid-cols-12 gap-2 px-1 text-[10px] font-bold uppercase tracking-[0.08em] text-[var(--faint)]">
                  <span className="col-span-3">Last Week Plan</span>
                  <span className="col-span-2">Sent Date / Doc</span>
                  <span className="col-span-3">Next Week Plan</span>
                  <span className="col-span-4">Status</span>
                </div>
              )}
              {opsDraft.docsToSend.map((row, idx) => {
                const hasCustomStatus =
                  row.status.trim() !== '' &&
                  !(DOCS_TO_SEND_STATUSES as readonly string[]).includes(row.status);
                return (
                  <div key={idx} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                    <input
                      type="text"
                      value={row.lastWeekPlan}
                      onChange={(e) =>
                        updateOpsDraft((w) => {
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
                        updateOpsDraft((w) => {
                          const next = [...w.docsToSend];
                          next[idx] = { ...next[idx], sentDate: e.target.value };
                          return { ...w, docsToSend: next };
                        })
                      }
                      placeholder="Sent date / doc"
                      className="sm:col-span-2 px-2.5 py-1.5 text-xs bg-[var(--bg)] border border-[var(--line)] rounded-lg"
                    />
                    <input
                      type="text"
                      value={row.nextWeekPlan}
                      onChange={(e) =>
                        updateOpsDraft((w) => {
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
                          updateOpsDraft((w) => {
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
                          updateOpsDraft((w) => ({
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
