import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  FileText,
  Pencil,
  Plus,
  Save,
  Ship,
  Trash2,
  X,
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
  syncEscalationActions,
  todayIso,
  UnifiedDocTask,
  UnifiedShipmentItem,
} from '../utils/portalHelpers';
import { ModalDialog, OfficerAvatar, PageHeader, StatTile } from './PortalPrimitives';
import { DatePickerCell } from './DatePickerCell';
import { StatusLabel } from './StatusText';

interface DocumentsViewProps {
  weeks: WeeklyEntry[];
  docMeta: Record<string, LocalDocMeta>;
  activeOfficerName: string;
  onSaveWeek: (week: WeeklyEntry, auditSummary?: string) => Promise<void> | void;
  onSaveDocMeta: (key: string, meta: LocalDocMeta) => void;
  onLogActivity: (text: string) => void;
  externalModalOpen?: boolean;
  onCloseExternalModal?: () => void;
  onOpenActions?: () => void;
  onInspectContract?: (contractNo: string) => void;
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
  onOpenActions,
  onInspectContract,
}) => {
  const [filter, setFilter] = useState<DocFilter>('waiting');
  const [stageFilter, setStageFilter] = useState<DocStageFilter>('all');
  const [agingOnly, setAgingOnly] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<UnifiedDocTask | null>(null);
  const [formErr, setFormErr] = useState('');

  // Multi-select bulk actions & inline note quick-edit
  const [selectedUids, setSelectedUids] = useState<Set<string>>(() => new Set());
  const [bulkOwner, setBulkOwner] = useState('');
  const [bulkBusy, setBulkBusy] = useState(false);
  const [inlineNoteEdit, setInlineNoteEdit] = useState<{ uid: string; value: string } | null>(null);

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
      const { nextWeek, addedLabels } = syncEscalationActions(cleaned, activeOfficerName);
      const summary =
        addedLabels.length > 0
          ? `Saved Documentation Ops (Wk ${cleaned.weekNo}) + escalated ${addedLabels.join(', ')}`
          : `Saved Documentation Ops (Wk ${cleaned.weekNo})`;
      await onSaveWeek(nextWeek, summary);
      setOpsDirty(false);
      setOpsSavedMsg(
        addedLabels.length > 0
          ? `Saved Wk ${cleaned.weekNo} · Added to Actions`
          : `Saved Wk ${cleaned.weekNo}`
      );
      onLogActivity(`${activeOfficerName} saved Documentation Ops for Wk ${cleaned.weekNo}`);
    } finally {
      setOpsSaving(false);
    }
  };

  const opsRuleOf3Check = useMemo(
    () => (opsDraft ? syncEscalationActions(opsDraft, activeOfficerName) : null),
    [opsDraft, activeOfficerName]
  );

  // Directly auto-add Rule of 3 escalation to Actions as soon as B/L corrections hit 3+
  const autoRule3Ref = React.useRef<string>('');
  useEffect(() => {
    if (!opsDraft || !opsRuleOf3Check?.ruleOf3Triggered) return;
    if (opsRuleOf3Check.addedLabels.includes('Rule of 3 B/L escalation')) {
      const signature = `${opsDraft.id}:r3:${opsRuleOf3Check.ruleOf3Count}`;
      if (autoRule3Ref.current === signature) return;
      autoRule3Ref.current = signature;
      const timer = setTimeout(() => {
        void onSaveWeek(
          opsRuleOf3Check.nextWeek,
          `Auto-escalated Rule of 3 (${opsRuleOf3Check.ruleOf3Count} B/L corrections in Wk ${opsDraft.weekNo})`
        );
        setOpsDraft(structuredClone(opsRuleOf3Check.nextWeek));
        setOpsSavedMsg(`Rule of 3 auto-added to Actions`);
        onLogActivity(
          `Rule of 3 auto-added to Actions (${opsRuleOf3Check.ruleOf3Count} B/L corrections, Wk ${opsDraft.weekNo})`
        );
      }, 450);
      return () => clearTimeout(timer);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [opsDraft?.id, opsRuleOf3Check?.ruleOf3Triggered, opsRuleOf3Check?.ruleOf3Count]);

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

  const agingCount = useMemo(
    () =>
      waitingDocs.filter((d) => isIsoDate(d.raised) && dayDiffIso(today, d.raised) >= 7).length,
    [waitingDocs, today]
  );

  const rows = useMemo(() => {
    return allDocs
      .filter((d) => {
        if (filter === 'done') return d.status === 'done';
        if (d.status !== 'waiting') return false;
        if (filter !== 'waiting' && d.type !== filter) return false;
        if (agingOnly && (!isIsoDate(d.raised) || dayDiffIso(today, d.raised) < 7)) return false;
        return true;
      })
      .sort((a, b) => a.raised.localeCompare(b.raised));
  }, [allDocs, filter, agingOnly, today]);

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

  const handleCopyPreviousTask = () => {
    const latest = [...allDocs].reverse().find((d) => d.contract.trim()) || allDocs[allDocs.length - 1];
    if (!latest) return;
    setForm((f) => ({
      ...f,
      type: latest.type,
      owner: latest.owner || f.owner,
      note: latest.note || '',
    }));
  };

  // Multi-select helpers (only for waiting docs)
  const visibleWaitingRows = useMemo(
    () => rows.filter((d) => d.status === 'waiting'),
    [rows]
  );
  const allVisibleWaitingSelected =
    visibleWaitingRows.length > 0 && visibleWaitingRows.every((d) => selectedUids.has(d.uid));

  const toggleSelectAllWaiting = () => {
    if (allVisibleWaitingSelected) {
      setSelectedUids(new Set());
    } else {
      setSelectedUids(new Set(visibleWaitingRows.map((d) => d.uid)));
    }
  };

  const toggleSelectOneDoc = (uid: string) => {
    setSelectedUids((prev) => {
      const next = new Set(prev);
      if (next.has(uid)) next.delete(uid);
      else next.add(uid);
      return next;
    });
  };

  const handleBulkMarkDone = async () => {
    const targets = waitingDocs.filter((d) => selectedUids.has(d.uid));
    if (targets.length === 0 || bulkBusy) return;
    setBulkBusy(true);
    try {
      const byWeek = new Map<string, UnifiedDocTask[]>();
      targets.forEach((d) => {
        const list = byWeek.get(d.weekId) || [];
        list.push(d);
        byWeek.set(d.weekId, list);
      });

      const doneDate = todayIso();
      for (const [weekId, items] of byWeek.entries()) {
        const wk = weeks.find((w) => w.id === weekId);
        if (!wk) continue;
        const next = structuredClone(wk);

        // Remove waiting items from highest index to lowest per groupKey to avoid index shift
        const waitingItems = items
          .filter((d) => d.source === 'waiting' && d.groupKey)
          .sort((a, b) => b.index - a.index);
        for (const d of waitingItems) {
          const gKey = d.groupKey!;
          if (next.docsWaiting[gKey]?.[d.index] !== undefined) {
            next.docsWaiting[gKey].splice(d.index, 1);
            next.docsToSend.push({
              lastWeekPlan: d.contract,
              sentDate: doneDate,
              nextWeekPlan: d.contract,
              status: 'Done',
              type: d.type,
              owner: d.owner,
              raised: d.raised,
              doneAt: doneDate,
              note: d.note,
            });
          }
          onSaveDocMeta(docMetaKey(d.contract, d.type), {
            owner: d.owner,
            raised: d.raised,
            note: d.note,
            doneAt: doneDate,
          });
        }

        // Mark toSend rows as Done in-place
        items
          .filter((d) => d.source === 'toSend')
          .forEach((d) => {
            if (next.docsToSend[d.index]) {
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
          });

        await onSaveWeek(next);
      }

      onLogActivity(`${activeOfficerName} bulk marked ${targets.length} document task(s) done`);
      setSelectedUids(new Set());
    } finally {
      setBulkBusy(false);
    }
  };

  const handleBulkAssignOwner = async () => {
    if (!bulkOwner) return;
    const targets = waitingDocs.filter((d) => selectedUids.has(d.uid));
    if (targets.length === 0 || bulkBusy) return;
    setBulkBusy(true);
    try {
      const byWeek = new Map<string, UnifiedDocTask[]>();
      targets.forEach((d) => {
        onSaveDocMeta(docMetaKey(d.contract, d.type), {
          owner: bulkOwner,
          raised: d.raised,
          note: d.note,
        });
        if (d.source === 'toSend') {
          const list = byWeek.get(d.weekId) || [];
          list.push(d);
          byWeek.set(d.weekId, list);
        }
      });

      for (const [weekId, items] of byWeek.entries()) {
        const wk = weeks.find((w) => w.id === weekId);
        if (!wk) continue;
        const next = structuredClone(wk);
        items.forEach((d) => {
          if (next.docsToSend[d.index]) {
            next.docsToSend[d.index] = { ...next.docsToSend[d.index], owner: bulkOwner };
          }
        });
        await onSaveWeek(next);
      }

      onLogActivity(`${activeOfficerName} bulk assigned ${targets.length} document task(s) to ${bulkOwner}`);
      setBulkOwner('');
      setSelectedUids(new Set());
    } finally {
      setBulkBusy(false);
    }
  };

  const commitInlineNote = async (d: UnifiedDocTask) => {
    if (!inlineNoteEdit || inlineNoteEdit.uid !== d.uid) return;
    const nextNote = inlineNoteEdit.value.trim();
    setInlineNoteEdit(null);
    if ((d.note || '') === nextNote) return;

    onSaveDocMeta(docMetaKey(d.contract, d.type), {
      owner: d.owner,
      raised: d.raised,
      note: nextNote,
      ...(d.doneAt ? { doneAt: d.doneAt } : {}),
    });

    if (d.source === 'toSend') {
      const wk = weeks.find((w) => w.id === d.weekId);
      if (wk && wk.docsToSend[d.index]) {
        const next = structuredClone(wk);
        next.docsToSend[d.index] = { ...next.docsToSend[d.index], note: nextNote };
        await onSaveWeek(next);
      }
    }
    onLogActivity(`${activeOfficerName} updated note for ${d.contract} (${d.type})`);
  };

  // Keyboard shortcut: Ctrl+S / Cmd+S saves open modal or dirty Documentation Ops week
  React.useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        if (modalOpen) {
          void handleSave();
        } else if (opsDirty && !opsSaving) {
          void handleSaveOpsWeek();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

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

      {/* Contextual Bulk Action Bar for Waiting Docs */}
      {selectedUids.size > 0 && filter !== 'done' && (
        <div className="bg-[var(--brand-t)] border border-[var(--brand)]/35 rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 dbc-shadow">
          <div className="flex items-center gap-2 text-xs font-extrabold text-[var(--brand-fg)]">
            <Check className="w-4 h-4" />
            <span>
              {selectedUids.size} document task{selectedUids.size === 1 ? '' : 's'} selected
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={bulkBusy}
              onClick={handleBulkMarkDone}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--good)] text-white text-xs font-bold hover:opacity-90 disabled:opacity-50"
            >
              <Check className="w-3.5 h-3.5" />
              Mark All Done ({selectedUids.size})
            </button>
            <div className="inline-flex items-center gap-1.5 pl-1 border-l border-[var(--brand)]/25">
              <select
                aria-label="Bulk assign document owner"
                value={bulkOwner}
                onChange={(e) => setBulkOwner(e.target.value)}
                className="px-2.5 py-1.5 rounded-lg bg-[var(--surface)] border border-[var(--line2)] text-xs font-semibold text-[var(--fg)]"
              >
                <option value="">Assign owner...</option>
                {ACTION_OWNERS.map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={!bulkOwner || bulkBusy}
                onClick={handleBulkAssignOwner}
                className="px-2.5 py-1.5 rounded-lg bg-[var(--brand)] text-white text-xs font-bold hover:bg-[var(--brand-d)] disabled:opacity-40"
              >
                Apply
              </button>
            </div>
            <button
              type="button"
              onClick={() => setSelectedUids(new Set())}
              className="p-1.5 rounded-lg text-[var(--muted)] hover:bg-[var(--surface)] hover:text-[var(--fg)]"
              aria-label="Clear selection"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Waiting Docs Table */}
      <div className="bg-[var(--surface)] border border-[var(--line)] rounded-2xl p-2 dbc-shadow">
        {agingCount > 0 && filter !== 'done' && (
          <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 mb-1 rounded-xl bg-[var(--bad-bg)]/45 border border-[var(--bad)]/25 text-xs">
            <span className="font-bold text-[var(--bad)] inline-flex items-center gap-1.5">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              {agingCount} document{agingCount === 1 ? '' : 's'} waiting 7+ days — highlighted below
            </span>
            <button
              type="button"
              onClick={() => setAgingOnly((v) => !v)}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-colors ${
                agingOnly
                  ? 'bg-[var(--bad)] text-white border-[var(--bad)]'
                  : 'bg-[var(--surface)] text-[var(--fg)] border-[var(--bad)]/35 hover:bg-[var(--soft)]'
              }`}
            >
              {agingOnly ? 'Showing 7d+ only · Show all' : `Filter Aging 7d+ (${agingCount})`}
            </button>
          </div>
        )}
        <div className="overflow-x-auto">
          <table className="w-full min-w-[700px] border-collapse">
            <thead>
              <tr className="border-b border-[var(--line)]">
                {filter !== 'done' && (
                  <th className="w-9 px-2.5 py-2.5 text-center">
                    <input
                      type="checkbox"
                      checked={allVisibleWaitingSelected}
                      onChange={toggleSelectAllWaiting}
                      aria-label="Select all waiting documents"
                      className="accent-[var(--brand)] cursor-pointer"
                    />
                  </th>
                )}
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
                  <td colSpan={filter !== 'done' ? 7 : 6} className="py-10 text-center text-[var(--muted)]">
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
                  const isAging = d.status === 'waiting' && days !== null && days >= 7;
                  const tone =
                    d.type === 'B/L correction'
                      ? 'warn'
                      : d.type === 'Send to bank'
                      ? 'info'
                      : 'neutral';
                  const isSelected = selectedUids.has(d.uid);
                  return (
                    <tr
                      key={d.uid}
                      className={`transition-colors ${
                        isSelected
                          ? 'bg-[var(--brand-t)]/35'
                          : isAging
                          ? 'bg-[var(--bad-bg)]/35 hover:bg-[var(--bad-bg)]/50'
                          : 'hover:bg-[var(--soft)]'
                      }`}
                    >
                      {filter !== 'done' && (
                        <td className="px-2.5 py-3 text-center">
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={() => toggleSelectOneDoc(d.uid)}
                            aria-label={`Select document task ${d.contract}`}
                            className="accent-[var(--brand)] cursor-pointer"
                          />
                        </td>
                      )}
                      <td className="px-3 py-3">
                        {onInspectContract ? (
                          <button
                            type="button"
                            onClick={() => onInspectContract(d.contract)}
                            className="mono text-[12.5px] font-semibold text-[var(--brand-fg)] hover:underline text-left"
                            title="Open unified contract timeline drawer"
                          >
                            {d.contract}
                          </button>
                        ) : (
                          <span className="mono text-[12.5px] font-semibold text-[var(--fg)]">
                            {d.contract}
                          </span>
                        )}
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
                            <span className={isAging ? 'text-[var(--bad)] font-bold inline-flex items-center gap-1.5 flex-wrap' : 'text-[var(--fg)]'}>
                              {days} day{days === 1 ? '' : 's'}
                              {isAging && (
                                <span className="px-1.5 py-0.5 rounded bg-[var(--bad-bg)] border border-[var(--bad)]/30 text-[10px] font-bold text-[var(--bad)]">
                                  Aging
                                </span>
                              )}
                            </span>
                            <small className="block text-xs text-[var(--muted)]">
                              since {formatShortDate(d.raised)}
                            </small>
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-3">
                        {inlineNoteEdit?.uid === d.uid ? (
                          <input
                            autoFocus
                            type="text"
                            value={inlineNoteEdit.value}
                            placeholder="Add quick note..."
                            onChange={(e) =>
                              setInlineNoteEdit({ uid: d.uid, value: e.target.value })
                            }
                            onBlur={() => void commitInlineNote(d)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') void commitInlineNote(d);
                              if (e.key === 'Escape') setInlineNoteEdit(null);
                            }}
                            className="w-full min-w-[140px] max-w-[220px] px-2 py-1 text-xs border border-[var(--brand)] rounded bg-[var(--surface)] focus:outline-none"
                          />
                        ) : (
                          <button
                            type="button"
                            onClick={() =>
                              setInlineNoteEdit({ uid: d.uid, value: d.note || '' })
                            }
                            className="text-left text-xs text-[var(--muted)] hover:text-[var(--brand-fg)] hover:underline max-w-[220px] truncate block"
                            title="Click to quick-edit note"
                          >
                            {d.note || '+ Add note'}
                          </button>
                        )}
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
                E. Vessel Status · F. Docs Waiting · G. Docs To Be Sent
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

          {opsRuleOf3Check?.ruleOf3Triggered && (
            <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-[var(--bad-bg)] border border-[var(--bad)]/30 text-xs">
              <div className="flex items-center gap-2 text-[var(--bad)] font-bold">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>
                  Rule of 3 Alert: {opsRuleOf3Check.ruleOf3Count} B/L corrections in Week{' '}
                  {opsDraft.weekNo}.{' '}
                  {opsRuleOf3Check.ruleOf3HasAction
                    ? 'Automatically added to Actions tab.'
                    : 'Auto-adding to Actions...'}
                </span>
              </div>
              {onOpenActions && (
                <button
                  type="button"
                  onClick={onOpenActions}
                  className="px-2.5 py-1 rounded-lg border border-[var(--bad)]/40 bg-[var(--surface)] text-xs font-bold text-[var(--fg)] hover:bg-[var(--soft)] whitespace-nowrap"
                >
                  View Actions
                </button>
              )}
            </div>
          )}

          {/* E1 & E2 Vessels */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-[var(--fg)]">E1. Vessel Loaded</span>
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
                  <DatePickerCell
                    compact
                    value={row.dateLoaded}
                    onChange={(nextIso) =>
                      updateOpsDraft((w) => {
                        const next = [...w.vesselsLoaded];
                        next[idx] = { ...next[idx], dateLoaded: nextIso };
                        return { ...w, vesselsLoaded: next };
                      })
                    }
                    placeholder="Date loaded"
                    ariaLabel="Vessel date loaded"
                    className="col-span-3 rounded-md"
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
                <span className="text-xs font-semibold text-[var(--fg)]">E2. Vessel Planned</span>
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
                  <DatePickerCell
                    compact
                    value={row.plannedDate}
                    onChange={(nextIso) =>
                      updateOpsDraft((w) => {
                        const next = [...w.vesselsPlanned];
                        next[idx] = { ...next[idx], plannedDate: nextIso };
                        return { ...w, vesselsPlanned: next };
                      })
                    }
                    placeholder="Planned date"
                    ariaLabel="Vessel planned date"
                    className="col-span-3 rounded-md"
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

          {/* F. Docs Waiting (Individual contract inputs with + Add button) */}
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

            {/* G. Docs To Be Sent */}
            <div className="space-y-2 pt-3 border-t border-[var(--line)]">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-[var(--fg)]">G. Docs To Be Sent</span>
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
                    <DatePickerCell
                      value={row.sentDate}
                      onChange={(nextIso) =>
                        updateOpsDraft((w) => {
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
            {!editing && allDocs.length > 0 && (
              <div className="sm:col-span-2 flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-[var(--bg)] border border-[var(--line)]">
                <span className="text-[11px] text-[var(--muted)]">
                  Copy document type, owner &amp; note from the previous task.
                </span>
                <button
                  type="button"
                  onClick={handleCopyPreviousTask}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[var(--surface)] border border-[var(--line2)] text-xs font-bold text-[var(--brand-fg)] hover:border-[var(--brand)] shrink-0"
                >
                  <Copy className="w-3.5 h-3.5" />
                  Copy previous task
                </button>
              </div>
            )}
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
            <div className="block">
              <span className="block text-xs font-bold text-[var(--muted)] mb-1">Waiting since</span>
              <DatePickerCell
                fullYear
                value={form.raised}
                onChange={(nextIso) => setForm((f) => ({ ...f, raised: nextIso }))}
                placeholder="Pick date"
                ariaLabel="Waiting since date"
                className="px-3 py-2 border-[var(--line2)] rounded-[10px] bg-[var(--surface)]"
              />
            </div>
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
