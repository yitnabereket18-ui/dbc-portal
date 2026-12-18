import React, { useMemo, useRef, useState } from 'react';
import {
  Box,
  ChevronDown,
  ChevronUp,
  Clock,
  Download,
  FileSpreadsheet,
  GitCommitHorizontal,
  Pencil,
  Plus,
  Search,
  Train,
  Upload,
  Users,
} from 'lucide-react';
import {
  ActivityLogItem,
  ShipmentMilestonesMap,
  ShipmentRow,
  ShipmentStage,
  WeeklyEntry,
} from '../types/logistics';
import {
  ACTION_OWNERS,
  dayDiffIso,
  defaultActiveWeekId,
  extractShipments,
  findOfficer,
  formatShortDate,
  isIsoDate,
  SHIPMENT_STAGES,
  todayIso,
  UnifiedShipmentItem,
} from '../utils/portalHelpers';
import { ModalDialog, OfficerAvatar, PageHeader, StatTile } from './PortalPrimitives';
import { StatusLabel } from './StatusText';
import {
  exportFullHistoryCsv,
  exportFullHistoryReportExcel,
  exportShipmentsExcel,
  ImportedShipmentCandidate,
  parseShipmentsFromExcelFile,
} from '../utils/excelExport';

interface ShipmentsViewProps {
  weeks: WeeklyEntry[];
  activity: ActivityLogItem[];
  activeOfficerName: string;
  onSaveWeek: (week: WeeklyEntry) => Promise<void> | void;
  onLogActivity: (text: string) => void;
  externalModalOpen?: boolean;
  onCloseExternalModal?: () => void;
}

type LogisticsTileFilter = 'all' | 'clue' | 'loaded';

type OfficerFilterKey =
  | 'all'
  | 'logistics'
  | 'documentation'
  | 'emnet'
  | 'Rhobot'
  | 'Bereket'
  | 'Chaltu'
  | 'Bontu'
  | 'George';

const OFFICER_FILTER_LABELS: Record<OfficerFilterKey, string> = {
  all: 'All officers (Logistics & Docs)',
  logistics: 'Logistics Team (Rhobot, Bereket, Chaltu)',
  documentation: 'Documentation Team (Bontu, George)',
  emnet: 'Emnet Girma — Supervisor (Both Teams)',
  Rhobot: 'Rhobot — Senior Logistics',
  Bereket: 'Bereket — Junior Logistics',
  Chaltu: 'Chaltu — Junior Logistics',
  Bontu: 'Bontu — Senior Documentation',
  George: 'George — Junior Documentation Officer',
};

function matchesOfficerFilter(ownerName: string, key: OfficerFilterKey): boolean {
  if (key === 'all') return true;
  const o = (ownerName || '').trim().toLowerCase();
  const isEmnet = o.includes('emnet') || o.includes('ement');
  if (key === 'emnet') return isEmnet;
  if (key === 'logistics') {
    return o.includes('rhobot') || o.includes('bereket') || o.includes('chaltu') || o.includes('logistics');
  }
  if (key === 'documentation') {
    return o.includes('bontu') || o.includes('george') || o.includes('doc');
  }
  return o.includes(key.toLowerCase());
}

function getStageVariance(est?: string, actual?: string): {
  label: string;
  tone: 'good' | 'warn' | 'bad' | 'neutral';
} {
  if (isIsoDate(est) && isIsoDate(actual)) {
    const diff = dayDiffIso(actual!, est!);
    if (diff === 0) return { label: 'On time', tone: 'good' };
    if (diff < 0) return { label: `${Math.abs(diff)}d early`, tone: 'good' };
    return { label: `+${diff}d late`, tone: 'bad' };
  }
  if (isIsoDate(actual)) return { label: 'Completed', tone: 'good' };
  if (isIsoDate(est)) {
    const today = todayIso();
    if (est! < today) return { label: `${dayDiffIso(today, est!)}d overdue`, tone: 'warn' };
    return { label: 'Scheduled', tone: 'neutral' };
  }
  return { label: 'Pending', tone: 'neutral' };
}

export const ShipmentsView: React.FC<ShipmentsViewProps> = ({
  weeks,
  activity,
  activeOfficerName,
  onSaveWeek,
  onLogActivity,
  externalModalOpen,
  onCloseExternalModal,
}) => {
  const [filter, setFilter] = useState<LogisticsTileFilter>('all');
  const [officerFilter, setOfficerFilter] = useState<OfficerFilterKey>('all');
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState<UnifiedShipmentItem | null>(null);
  const [creating, setCreating] = useState(false);
  const [exportingExcel, setExportingExcel] = useState(false);
  const [exportingHistory, setExportingHistory] = useState(false);

  // Expandable interactive milestone timeline state
  const [expandedTimelineUid, setExpandedTimelineUid] = useState<string | null>(null);
  const [timelineDraft, setTimelineDraft] = useState<ShipmentMilestonesMap>({});
  const [savingTimeline, setSavingTimeline] = useState(false);

  // Excel import modal state
  const importInputRef = useRef<HTMLInputElement | null>(null);
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [importCandidates, setImportCandidates] = useState<ImportedShipmentCandidate[]>([]);
  const [importWarnings, setImportWarnings] = useState<string[]>([]);
  const [importWeekId, setImportWeekId] = useState<string>(() => defaultActiveWeekId(weeks));
  const [importingBusy, setImportingBusy] = useState(false);

  const [form, setForm] = useState<{
    contractNo: string;
    buyer: string;
    stage: ShipmentStage;
    containers: string;
    weekId: string;
    certNo: string;
    stageDate: string;
    vesselPlan: string;
    owner: string;
    remark: string;
  }>({
    contractNo: '',
    buyer: '',
    stage: 'clue',
    containers: '',
    weekId: defaultActiveWeekId(weeks),
    certNo: '',
    stageDate: todayIso(),
    vesselPlan: '',
    owner: activeOfficerName || 'Rhobot',
    remark: '',
  });
  const [formErr, setFormErr] = useState('');

  const allShipments = useMemo(() => extractShipments(weeks), [weeks]);
  const sortedWeeks = useMemo(() => [...weeks].sort((a, b) => a.order - b.order), [weeks]);
  const today = todayIso();

  const totalLoadedContainers = useMemo(
    () => allShipments.reduce((acc, s) => acc + (s.containers || 0), 0),
    [allShipments]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allShipments
      .filter((s) => {
        if (filter !== 'all' && s.stage !== filter) return false;
        if (!matchesOfficerFilter(s.owner, officerFilter)) return false;
        if (!q) return true;
        return `${s.contractNo} ${s.buyer} ${s.certNo} ${s.owner}`.toLowerCase().includes(q);
      })
      .sort((a, b) => {
        const ai = SHIPMENT_STAGES.findIndex((x) => x.key === a.stage);
        const bi = SHIPMENT_STAGES.findIndex((x) => x.key === b.stage);
        return ai - bi || a.contractNo.localeCompare(b.contractNo);
      });
  }, [allShipments, filter, officerFilter, search]);

  const filteredContainers = useMemo(
    () => filtered.reduce((acc, s) => acc + (s.containers || 0), 0),
    [filtered]
  );

  const openNew = () => {
    setEditing(null);
    setFormErr('');
    setForm({
      contractNo: '',
      buyer: '',
      stage: 'clue',
      containers: '',
      weekId: defaultActiveWeekId(weeks),
      certNo: '',
      stageDate: todayIso(),
      vesselPlan: '',
      owner: activeOfficerName || 'Rhobot',
      remark: '',
    });
    setCreating(true);
  };

  const openEdit = (item: UnifiedShipmentItem, overrideStage?: ShipmentStage) => {
    setEditing(item);
    setFormErr('');
    setForm({
      contractNo: item.contractNo,
      buyer: item.buyer,
      stage: overrideStage || item.stage,
      containers: item.containers !== null ? String(item.containers) : '',
      weekId: item.weekId || defaultActiveWeekId(weeks),
      certNo: item.certNo,
      stageDate: item.stageDate || todayIso(),
      vesselPlan: item.vesselPlan || '',
      owner: findOfficer(item.owner)?.name || item.owner || 'Rhobot',
      remark: item.remark || '',
    });
    setCreating(true);
  };

  const closeModal = () => {
    setCreating(false);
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

  const handleSave = async () => {
    const contract = form.contractNo.trim();
    if (!contract) {
      setFormErr('Enter the contract number.');
      return;
    }

    const containersNum = form.containers.trim() === '' ? null : Number(form.containers);
    const targetWeekId = form.weekId || defaultActiveWeekId(weeks);
    const targetWeek = weeks.find((w) => w.id === targetWeekId);
    if (!targetWeek) return;

    if (editing && (editing.weekId !== targetWeekId || editing.source === 'clue')) {
      const oldWeek = weeks.find((w) => w.id === editing.weekId);
      if (oldWeek) {
        if (editing.source === 'clue') {
          await onSaveWeek({
            ...oldWeek,
            lastWeekClue: oldWeek.lastWeekClue.filter((_, idx) => idx !== editing.index),
          });
        } else {
          await onSaveWeek({
            ...oldWeek,
            shipments: oldWeek.shipments.filter((_, idx) => idx !== editing.index),
          });
        }
      }
    }

    const latestTarget =
      editing && editing.weekId === targetWeekId && editing.source === 'clue'
        ? {
            ...targetWeek,
            lastWeekClue: targetWeek.lastWeekClue.filter((_, idx) => idx !== editing.index),
          }
        : targetWeek;

    const existingMilestones: ShipmentMilestonesMap = editing?.milestones ? { ...editing.milestones } : {};
    if (form.stageDate) {
      existingMilestones[form.stage] = {
        ...existingMilestones[form.stage],
        actual: existingMilestones[form.stage]?.actual || form.stageDate,
      };
    }
    if (form.vesselPlan) {
      existingMilestones.vessel = {
        ...existingMilestones.vessel,
        est: existingMilestones.vessel?.est || form.vesselPlan,
      };
    }

    const newRow: ShipmentRow = {
      contractNo: contract,
      buyer: form.buyer.trim(),
      certNo: form.certNo.trim(),
      containers: containersNum,
      remark: form.remark.trim(),
      stage: form.stage,
      stageDate: form.stageDate,
      vesselPlan: form.vesselPlan,
      owner: form.owner,
      milestones: existingMilestones,
    };

    const nextShipments = [...latestTarget.shipments];
    if (editing && editing.source === 'shipments' && editing.weekId === targetWeekId) {
      nextShipments[editing.index] = newRow;
    } else {
      if (nextShipments.length >= 25) {
        setFormErr('This week already has 25 shipment rows. Pick a newer week.');
        return;
      }
      nextShipments.push(newRow);
    }

    await onSaveWeek({ ...latestTarget, shipments: nextShipments });
    onLogActivity(`${activeOfficerName} ${editing ? 'updated' : 'added'} shipment ${contract}`);
    closeModal();
  };

  const handleDelete = async () => {
    if (!editing) return;
    const wk = weeks.find((w) => w.id === editing.weekId);
    if (!wk) return;
    if (editing.source === 'clue') {
      await onSaveWeek({
        ...wk,
        lastWeekClue: wk.lastWeekClue.filter((_, idx) => idx !== editing.index),
      });
    } else {
      await onSaveWeek({
        ...wk,
        shipments: wk.shipments.filter((_, idx) => idx !== editing.index),
      });
    }
    onLogActivity(`${activeOfficerName} removed shipment ${editing.contractNo}`);
    closeModal();
  };

  const handleAdvanceLogistics = async (item: UnifiedShipmentItem) => {
    if (item.stage === 'clue') {
      openEdit(item, 'loaded');
      return;
    }
    if (item.stage !== 'loaded') return;

    const wk = weeks.find((w) => w.id === item.weekId);
    if (!wk || item.source !== 'shipments') return;
    const nextShipments = [...wk.shipments];
    const row = nextShipments[item.index];
    if (!row) return;
    const todayDate = todayIso();
    nextShipments[item.index] = {
      ...row,
      stage: 'vessel',
      stageDate: todayDate,
      milestones: {
        ...(row.milestones || {}),
        vessel: {
          ...(row.milestones?.vessel || {}),
          est: row.milestones?.vessel?.est || row.vesselPlan || '',
          actual: todayDate,
        },
      },
    };
    await onSaveWeek({ ...wk, shipments: nextShipments });
    onLogActivity(`${activeOfficerName} handed ${item.contractNo} to Documentation ("On vessel")`);
  };

  const toggleTimeline = (item: UnifiedShipmentItem) => {
    if (expandedTimelineUid === item.uid) {
      setExpandedTimelineUid(null);
      return;
    }
    const base: ShipmentMilestonesMap = structuredClone(item.milestones || {});
    if (item.vesselPlan && !base.vessel?.est) {
      base.vessel = { ...(base.vessel || {}), est: item.vesselPlan };
    }
    if (item.stageDate && !base[item.stage]?.actual) {
      base[item.stage] = { ...(base[item.stage] || {}), actual: item.stageDate };
    }
    setTimelineDraft(base);
    setExpandedTimelineUid(item.uid);
  };

  const saveMilestoneTimeline = async (item: UnifiedShipmentItem) => {
    const wk = weeks.find((w) => w.id === item.weekId);
    if (!wk) return;
    setSavingTimeline(true);
    try {
      const next = structuredClone(wk);
      if (item.source === 'clue') {
        // Promote clue into shipments row when milestone timeline is edited
        const clueRow = next.lastWeekClue[item.index];
        if (!clueRow || next.shipments.length >= 25) return;
        next.lastWeekClue = next.lastWeekClue.filter((_, i) => i !== item.index);
        next.shipments.push({
          contractNo: clueRow.contractNo,
          buyer: clueRow.buyer,
          certNo: clueRow.certNo,
          containers: null,
          remark: clueRow.remark,
          stage: 'clue',
          stageDate: timelineDraft.clue?.actual || todayIso(),
          vesselPlan: timelineDraft.vessel?.est || '',
          owner: clueRow.owner || 'Chaltu',
          milestones: timelineDraft,
        });
      } else if (next.shipments[item.index]) {
        next.shipments[item.index] = {
          ...next.shipments[item.index],
          vesselPlan: timelineDraft.vessel?.est || next.shipments[item.index].vesselPlan || '',
          milestones: timelineDraft,
        };
      }
      await onSaveWeek(next);
      onLogActivity(`${activeOfficerName} updated milestone timeline for ${item.contractNo}`);
      setExpandedTimelineUid(null);
    } finally {
      setSavingTimeline(false);
    }
  };

  const countStage = (st: ShipmentStage) => allShipments.filter((s) => s.stage === st).length;

  const handleExportExcel = async () => {
    setExportingExcel(true);
    try {
      await exportShipmentsExcel({
        shipments: filtered,
        activeFilter: filter,
        officerFilterLabel: OFFICER_FILTER_LABELS[officerFilter],
        searchQuery: search,
        preparedBy: activeOfficerName,
      });
      onLogActivity(
        `${activeOfficerName} exported ${filtered.length} filtered shipments to Excel (.xlsx)`
      );
    } finally {
      setExportingExcel(false);
    }
  };

  const handleExportFullHistoryExcel = async () => {
    setExportingHistory(true);
    try {
      await exportFullHistoryReportExcel({
        weeks,
        activity,
        preparedBy: activeOfficerName,
      });
      onLogActivity(`${activeOfficerName} exported complete activity log & shipment history (.xlsx)`);
    } finally {
      setExportingHistory(false);
    }
  };

  const handlePickImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const parsed = await parseShipmentsFromExcelFile(file);
      setImportCandidates(parsed.items);
      setImportWarnings(parsed.warnings);
      setImportWeekId(defaultActiveWeekId(weeks));
      setImportModalOpen(true);
    } finally {
      if (importInputRef.current) importInputRef.current.value = '';
    }
  };

  const handleConfirmImport = async () => {
    if (importCandidates.length === 0) return;
    const wk = weeks.find((w) => w.id === importWeekId);
    if (!wk) return;
    setImportingBusy(true);
    try {
      const remainingSlots = Math.max(0, 25 - wk.shipments.length);
      const toInsert = importCandidates.slice(0, remainingSlots).map((c) => c.row);
      await onSaveWeek({
        ...wk,
        shipments: [...wk.shipments, ...toInsert],
      });
      onLogActivity(
        `${activeOfficerName} imported ${toInsert.length} shipments from Excel into Wk ${wk.weekNo}`
      );
      setImportModalOpen(false);
      setImportCandidates([]);
    } finally {
      setImportingBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <PageHeader
        icon={<Box className="w-3.5 h-3.5" />}
        eyebrow="Logistics operations"
        title="Shipments"
        subtitle="Manage cargo from initial clue to loading & vessel handoff. Documentation stages live in Documents."
        actions={
          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => importInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-[10px] border border-[var(--line2)] bg-[var(--surface)] text-xs font-bold text-[var(--fg)] hover:bg-[var(--soft)]"
            >
              <Upload className="w-3.5 h-3.5 text-[var(--brand-fg)]" />
              Import Excel
            </button>
            <input
              ref={importInputRef}
              type="file"
              accept=".xlsx,.xls,.csv"
              onChange={handlePickImportFile}
              className="hidden"
            />
            <button
              type="button"
              onClick={handleExportFullHistoryExcel}
              disabled={exportingHistory}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-[10px] border border-[var(--line2)] bg-[var(--surface)] text-xs font-bold text-[var(--fg)] hover:bg-[var(--soft)] disabled:opacity-50"
              title="Download full multi-sheet Shipment History & Activity Log Excel workbook"
            >
              <Download className="w-3.5 h-3.5 text-[var(--brand-fg)]" />
              {exportingHistory ? 'Building...' : 'Full History .xlsx'}
            </button>
            <button
              type="button"
              onClick={() => {
                exportFullHistoryCsv({ weeks, activity });
                onLogActivity(`${activeOfficerName} exported full activity log & shipment history (.csv)`);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-[10px] border border-[var(--line2)] bg-[var(--surface)] text-xs font-bold text-[var(--fg)] hover:bg-[var(--soft)]"
              title="Download full Shipment History & Activity Log CSV"
            >
              <Download className="w-3.5 h-3.5" />
              History .csv
            </button>
            <button
              type="button"
              onClick={handleExportExcel}
              disabled={exportingExcel || filtered.length === 0}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[10px] border border-[var(--line2)] bg-[var(--surface)] text-xs font-bold text-[var(--fg)] hover:bg-[var(--soft)] disabled:opacity-50"
            >
              <FileSpreadsheet className="w-4 h-4 text-[var(--good)]" />
              {exportingExcel
                ? 'Exporting...'
                : `Export Excel (${filtered.length})`}
            </button>
            <button
              type="button"
              onClick={openNew}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-[10px] bg-[var(--brand)] text-white text-xs font-bold hover:bg-[var(--brand-d)]"
            >
              <Plus className="w-4 h-4" />
              Add shipment
            </button>
          </div>
        }
      />

      {/* Strictly 3 Logistics Status Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <StatTile
          icon={<Box className="w-4 h-4" />}
          value={allShipments.length}
          label="All shipments"
          sub="Full contract log"
          active={filter === 'all'}
          onClick={() => setFilter('all')}
        />
        <StatTile
          icon={<Clock className="w-4 h-4" />}
          value={countStage('clue')}
          label="Upcoming"
          sub="Waiting to load (Clue)"
          active={filter === 'clue'}
          onClick={() => setFilter('clue')}
        />
        <StatTile
          icon={<Train className="w-4 h-4" />}
          value={countStage('loaded')}
          label="Loaded"
          sub="Loaded, ready for vessel"
          active={filter === 'loaded'}
          onClick={() => setFilter('loaded')}
        />
      </div>

      {/* Search & Officer Quick-Filter Bar */}
      <div className="flex items-center gap-3 flex-wrap pt-1">
        <div className="relative flex-1 min-w-[220px] max-w-[340px]">
          <Search className="w-4 h-4 text-[var(--faint)] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search contract, buyer, cert, or officer"
            className="w-full pl-9 pr-3 py-2 text-[13px] bg-[var(--surface)] border border-[var(--line2)] rounded-[10px] text-[var(--fg)] focus:outline-none focus:border-[var(--brand)]"
          />
        </div>

        <div className="relative min-w-[240px]">
          <Users className="w-4 h-4 text-[var(--brand-fg)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <select
            aria-label="Filter by responsible officer"
            value={officerFilter}
            onChange={(e) => setOfficerFilter(e.target.value as OfficerFilterKey)}
            className="w-full pl-9 pr-8 py-2 text-[13px] font-semibold bg-[var(--surface)] border border-[var(--line2)] rounded-[10px] text-[var(--fg)] focus:outline-none focus:border-[var(--brand)] cursor-pointer"
          >
            <option value="all">{OFFICER_FILTER_LABELS.all}</option>
            <optgroup label="Team & Supervisor">
              <option value="emnet">{OFFICER_FILTER_LABELS.emnet}</option>
              <option value="logistics">{OFFICER_FILTER_LABELS.logistics}</option>
              <option value="documentation">{OFFICER_FILTER_LABELS.documentation}</option>
            </optgroup>
            <optgroup label="Logistics Officers">
              <option value="Rhobot">{OFFICER_FILTER_LABELS.Rhobot}</option>
              <option value="Bereket">{OFFICER_FILTER_LABELS.Bereket}</option>
              <option value="Chaltu">{OFFICER_FILTER_LABELS.Chaltu}</option>
            </optgroup>
            <optgroup label="Documentation Officers">
              <option value="Bontu">{OFFICER_FILTER_LABELS.Bontu}</option>
              <option value="George">{OFFICER_FILTER_LABELS.George}</option>
            </optgroup>
          </select>
        </div>

        {(filter !== 'all' || officerFilter !== 'all' || search.trim() !== '') && (
          <button
            type="button"
            onClick={() => {
              setFilter('all');
              setOfficerFilter('all');
              setSearch('');
            }}
            className="px-2.5 py-1.5 rounded-lg border border-[var(--line2)] bg-[var(--soft)] text-xs font-bold text-[var(--muted)] hover:text-[var(--fg)]"
          >
            Reset filters
          </button>
        )}

        <span className="text-xs text-[var(--muted)]">
          {filtered.length === allShipments.length
            ? `${totalLoadedContainers.toLocaleString('en-US')} containers loaded across the year so far`
            : `Showing ${filtered.length} of ${allShipments.length} shipments · ${filteredContainers.toLocaleString('en-US')} containers`}
        </span>
      </div>

      {/* Table */}
      <div className="bg-[var(--surface)] border border-[var(--line)] rounded-2xl p-2 dbc-shadow">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[740px] border-collapse">
            <thead>
              <tr className="border-b border-[var(--line)]">
                <th className="text-left text-[10.5px] font-bold uppercase tracking-[0.1em] text-[var(--faint)] px-3 py-2.5">
                  Contract
                </th>
                <th className="text-right text-[10.5px] font-bold uppercase tracking-[0.1em] text-[var(--faint)] px-3 py-2.5">
                  Containers
                </th>
                <th className="text-left text-[10.5px] font-bold uppercase tracking-[0.1em] text-[var(--faint)] px-3 py-2.5">
                  Certificate
                </th>
                <th className="text-left text-[10.5px] font-bold uppercase tracking-[0.1em] text-[var(--faint)] px-3 py-2.5">
                  Progress
                </th>
                <th className="text-left text-[10.5px] font-bold uppercase tracking-[0.1em] text-[var(--faint)] px-3 py-2.5">
                  Where it is
                </th>
                <th className="text-left text-[10.5px] font-bold uppercase tracking-[0.1em] text-[var(--faint)] px-3 py-2.5">
                  Handled by
                </th>
                <th className="px-3 py-2.5" />
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--line)]">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-[var(--muted)]">
                    <b className="block text-[15px] text-[var(--fg)] mb-1">No shipments here</b>
                    <span className="text-xs">Try another filter or add a shipment.</span>
                  </td>
                </tr>
              ) : (
                filtered.map((s) => {
                  const stageIdx = SHIPMENT_STAGES.findIndex((x) => x.key === s.stage);
                  const vesselLate =
                    s.stage === 'loaded' && isIsoDate(s.vesselPlan) && s.vesselPlan < today;
                  const isTimelineOpen = expandedTimelineUid === s.uid;
                  const isLogisticsStage = s.stage === 'clue' || s.stage === 'loaded';

                  return (
                    <React.Fragment key={s.uid}>
                      <tr className="hover:bg-[var(--soft)] transition-colors">
                        <td className="px-3 py-3">
                          <span className="mono text-[12.5px] font-semibold text-[var(--fg)]">
                            {s.contractNo}
                          </span>
                          <small className="block text-xs text-[var(--muted)]">{s.buyer || '—'}</small>
                        </td>
                        <td className="px-3 py-3 text-right font-mono-nums font-bold text-[var(--fg)]">
                          {s.containers ?? '–'}
                        </td>
                        <td className="px-3 py-3">
                          <span className="mono text-xs text-[var(--fg)]">{s.certNo || '–'}</span>
                        </td>
                        <td className="px-3 py-3">
                          <div
                            className="flex gap-1 w-[92px]"
                            title={SHIPMENT_STAGES[stageIdx]?.label || s.stage}
                          >
                            {SHIPMENT_STAGES.map((st, idx) => (
                              <i
                                key={st.key}
                                className={`flex-1 h-[5px] rounded-[3px] ${
                                  idx <= stageIdx && stageIdx > 0 ? 'bg-[var(--brand)]' : 'bg-[var(--line)]'
                                }`}
                              />
                            ))}
                          </div>
                        </td>
                        <td className="px-3 py-3 text-[13px] text-[var(--fg)]">
                          {s.stage === 'clue' && (
                            <span>
                              Waiting to load
                              <small className="block text-xs text-[var(--muted)]">Wk {s.weekNo} clue</small>
                            </span>
                          )}
                          {s.stage === 'loaded' && (
                            <span>
                              Loaded · Wk {s.weekNo}
                              {isIsoDate(s.vesselPlan) && (
                                <small
                                  className={`block text-xs ${
                                    vesselLate ? 'text-[var(--bad)] font-bold' : 'text-[var(--muted)]'
                                  }`}
                                >
                                  Vessel planned {formatShortDate(s.vesselPlan)}
                                  {vesselLate ? ' · date passed' : ''}
                                </small>
                              )}
                            </span>
                          )}
                          {s.stage === 'vessel' && (
                            <span>
                              On vessel <small className="text-[11px] text-[var(--muted)]">(Docs)</small>
                              {s.stageDate && (
                                <small className="block text-xs text-[var(--muted)]">
                                  {formatShortDate(s.stageDate)}
                                </small>
                              )}
                            </span>
                          )}
                          {s.stage === 'sent' && (
                            <span>
                              Docs sent <small className="text-[11px] text-[var(--muted)]">(Docs)</small>
                              {s.stageDate && (
                                <small className="block text-xs text-[var(--muted)]">
                                  {formatShortDate(s.stageDate)}
                                </small>
                              )}
                            </span>
                          )}
                          {s.stage === 'paid' && (
                            <span>
                              Paid <small className="text-[11px] text-[var(--good)]">(Closed)</small>
                              {s.stageDate && (
                                <small className="block text-xs text-[var(--muted)]">
                                  {formatShortDate(s.stageDate)}
                                </small>
                              )}
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-3">
                          <span className="inline-flex items-center gap-2 text-xs font-medium text-[var(--fg)]">
                            <OfficerAvatar name={s.owner} />
                            <span>{findOfficer(s.owner)?.name || s.owner}</span>
                          </span>
                        </td>
                        <td className="px-3 py-3">
                          <div className="flex items-center justify-end gap-1.5 flex-wrap">
                            <button
                              type="button"
                              onClick={() => toggleTimeline(s)}
                              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-xs font-bold transition-colors ${
                                isTimelineOpen
                                  ? 'bg-[var(--brand)] border-[var(--brand)] text-white'
                                  : 'bg-[var(--bg)] border-[var(--line2)] text-[var(--fg)] hover:bg-[var(--soft)]'
                              }`}
                              title="View & edit estimated vs actual milestone timeline"
                            >
                              <GitCommitHorizontal className="w-3.5 h-3.5" />
                              Timeline
                              {isTimelineOpen ? (
                                <ChevronUp className="w-3 h-3" />
                              ) : (
                                <ChevronDown className="w-3 h-3" />
                              )}
                            </button>

                            {isLogisticsStage ? (
                              <button
                                type="button"
                                onClick={() => handleAdvanceLogistics(s)}
                                className="px-2.5 py-1 rounded-lg bg-[var(--brand-t)] border border-[var(--brand-t2)] text-[var(--brand-fg)] text-xs font-bold hover:bg-[var(--brand-t2)]"
                              >
                                {s.stage === 'clue' ? 'Mark loaded' : 'Mark on vessel'}
                              </button>
                            ) : (
                              <StatusLabel
                                status={SHIPMENT_STAGES[stageIdx]?.label || s.stage}
                                tone={s.stage === 'paid' ? 'good' : 'info'}
                              />
                            )}

                            <button
                              type="button"
                              onClick={() => openEdit(s)}
                              aria-label="Edit shipment"
                              className="p-1.5 rounded-lg text-[var(--muted)] hover:bg-[var(--soft)] hover:text-[var(--fg)]"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>

                      {isTimelineOpen && (
                        <tr className="bg-[var(--bg)]">
                          <td colSpan={7} className="p-4">
                            <div className="bg-[var(--surface)] border border-[var(--line2)] rounded-xl p-4 space-y-3">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div>
                                  <div className="text-xs font-extrabold text-[var(--fg)]">
                                    Milestone Timeline · {s.contractNo} ({s.buyer || 'Export Contract'})
                                  </div>
                                  <div className="text-[11px] text-[var(--muted)]">
                                    Compare Estimated (Planned) vs Actual completion dates across all 5 transit milestones.
                                  </div>
                                </div>
                                <div className="flex items-center gap-2">
                                  <button
                                    type="button"
                                    onClick={() => setExpandedTimelineUid(null)}
                                    className="px-2.5 py-1 rounded-lg border border-[var(--line2)] text-xs font-semibold text-[var(--muted)] hover:text-[var(--fg)]"
                                  >
                                    Cancel
                                  </button>
                                  <button
                                    type="button"
                                    disabled={savingTimeline}
                                    onClick={() => saveMilestoneTimeline(s)}
                                    className="px-3 py-1 rounded-lg bg-[var(--brand)] text-white text-xs font-bold hover:bg-[var(--brand-d)] disabled:opacity-50"
                                  >
                                    {savingTimeline ? 'Saving...' : 'Save Timeline'}
                                  </button>
                                </div>
                              </div>

                              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                                {SHIPMENT_STAGES.map((st, idx) => {
                                  const reached = idx <= stageIdx;
                                  const isCurrent = idx === stageIdx;
                                  const m = timelineDraft[st.key] || {};
                                  const variance = getStageVariance(m.est, m.actual);

                                  return (
                                    <div
                                      key={st.key}
                                      className={`rounded-xl border p-3 space-y-2 ${
                                        isCurrent
                                          ? 'border-[var(--brand)] bg-[var(--brand-t)]/30'
                                          : reached
                                          ? 'border-[var(--line2)] bg-[var(--bg)]'
                                          : 'border-[var(--line)] bg-[var(--bg)] opacity-85'
                                      }`}
                                    >
                                      <div className="flex items-center justify-between gap-1">
                                        <span className="text-xs font-extrabold text-[var(--fg)]">
                                          {idx + 1}. {st.label}
                                        </span>
                                        <StatusLabel status={variance.label} tone={variance.tone} />
                                      </div>
                                      <label className="block space-y-0.5">
                                        <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--faint)]">
                                          Est. Date
                                        </span>
                                        <input
                                          type="date"
                                          value={m.est || ''}
                                          onChange={(e) =>
                                            setTimelineDraft((prev) => ({
                                              ...prev,
                                              [st.key]: { ...prev[st.key], est: e.target.value },
                                            }))
                                          }
                                          className="w-full px-2 py-1 text-[11px] bg-[var(--surface)] border border-[var(--line2)] rounded-md font-mono-nums"
                                        />
                                      </label>
                                      <label className="block space-y-0.5">
                                        <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--faint)]">
                                          Actual Date
                                        </span>
                                        <input
                                          type="date"
                                          value={m.actual || ''}
                                          onChange={(e) =>
                                            setTimelineDraft((prev) => ({
                                              ...prev,
                                              [st.key]: { ...prev[st.key], actual: e.target.value },
                                            }))
                                          }
                                          className="w-full px-2 py-1 text-[11px] bg-[var(--surface)] border border-[var(--line2)] rounded-md font-mono-nums"
                                        />
                                      </label>
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add / Edit Shipment Modal */}
      {creating && (
        <ModalDialog
          icon={<Box className="w-4 h-4" />}
          title={editing ? 'Edit shipment' : 'Add shipment'}
          subtitle="One row per contract or shipment"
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
                value={form.contractNo}
                onChange={(e) => setForm((f) => ({ ...f, contractNo: e.target.value }))}
                placeholder="e.g. DBB18-0100"
                className="w-full px-3 py-2 text-xs border border-[var(--line2)] rounded-[10px]"
              />
            </label>
            <label className="block">
              <span className="block text-xs font-bold text-[var(--muted)] mb-1">Buyer</span>
              <input
                type="text"
                value={form.buyer}
                onChange={(e) => setForm((f) => ({ ...f, buyer: e.target.value }))}
                placeholder="Buyer name"
                className="w-full px-3 py-2 text-xs border border-[var(--line2)] rounded-[10px]"
              />
            </label>
            <label className="block">
              <span className="block text-xs font-bold text-[var(--muted)] mb-1">Where is it now?</span>
              <select
                value={form.stage}
                onChange={(e) => setForm((f) => ({ ...f, stage: e.target.value as ShipmentStage }))}
                className="w-full px-3 py-2 text-xs border border-[var(--line2)] rounded-[10px]"
              >
                {SHIPMENT_STAGES.map((st) => (
                  <option key={st.key} value={st.key}>
                    {st.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="block text-xs font-bold text-[var(--muted)] mb-1">Containers loaded</span>
              <input
                type="number"
                step="any"
                value={form.containers}
                onChange={(e) => setForm((f) => ({ ...f, containers: e.target.value }))}
                placeholder="0"
                className="w-full px-3 py-2 text-xs border border-[var(--line2)] rounded-[10px] font-mono-nums"
              />
            </label>
            <label className="block">
              <span className="block text-xs font-bold text-[var(--muted)] mb-1">Loaded in week</span>
              <select
                value={form.weekId}
                onChange={(e) => setForm((f) => ({ ...f, weekId: e.target.value }))}
                className="w-full px-3 py-2 text-xs border border-[var(--line2)] rounded-[10px]"
              >
                {sortedWeeks.map((w) => (
                  <option key={w.id} value={w.id}>
                    Wk {w.weekNo} · {w.weekRange} ({w.meetingDate})
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="block text-xs font-bold text-[var(--muted)] mb-1">Certificate no.</span>
              <input
                type="text"
                value={form.certNo}
                onChange={(e) => setForm((f) => ({ ...f, certNo: e.target.value }))}
                placeholder="e.g. 0692"
                className="w-full px-3 py-2 text-xs border border-[var(--line2)] rounded-[10px]"
              />
            </label>
            <label className="block">
              <span className="block text-xs font-bold text-[var(--muted)] mb-1">Date of this stage</span>
              <input
                type="date"
                value={form.stageDate}
                onChange={(e) => setForm((f) => ({ ...f, stageDate: e.target.value }))}
                className="w-full px-3 py-2 text-xs border border-[var(--line2)] rounded-[10px]"
              />
            </label>
            <label className="block">
              <span className="block text-xs font-bold text-[var(--muted)] mb-1">
                Vessel planned for
              </span>
              <input
                type="date"
                value={form.vesselPlan}
                onChange={(e) => setForm((f) => ({ ...f, vesselPlan: e.target.value }))}
                className="w-full px-3 py-2 text-xs border border-[var(--line2)] rounded-[10px]"
              />
            </label>
            <label className="block sm:col-span-2">
              <span className="block text-xs font-bold text-[var(--muted)] mb-1">Handled by</span>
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
            <label className="block sm:col-span-2">
              <span className="block text-xs font-bold text-[var(--muted)] mb-1">Note</span>
              <textarea
                rows={2}
                value={form.remark}
                onChange={(e) => setForm((f) => ({ ...f, remark: e.target.value }))}
                className="w-full px-3 py-2 text-xs border border-[var(--line2)] rounded-[10px]"
              />
            </label>
          </div>
        </ModalDialog>
      )}

      {/* Excel Import Preview Modal */}
      {importModalOpen && (
        <ModalDialog
          icon={<FileSpreadsheet className="w-4 h-4" />}
          title="Import shipments from Excel"
          subtitle={`${importCandidates.length} shipment rows detected`}
          saveLabel={importingBusy ? 'Importing...' : `Import ${importCandidates.length} Shipments`}
          onClose={() => {
            setImportModalOpen(false);
            setImportCandidates([]);
          }}
          onSave={handleConfirmImport}
        >
          <div className="space-y-3">
            {importWarnings.map((w, idx) => (
              <div
                key={idx}
                className="px-3 py-2 rounded-lg bg-[var(--warn-bg)] text-[var(--warn)] text-xs font-semibold"
              >
                {w}
              </div>
            ))}
            <label className="block">
              <span className="block text-xs font-bold text-[var(--muted)] mb-1">
                Target week to add these shipments
              </span>
              <select
                value={importWeekId}
                onChange={(e) => setImportWeekId(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-[var(--line2)] rounded-[10px]"
              >
                {sortedWeeks.map((w) => (
                  <option key={w.id} value={w.id}>
                    Wk {w.weekNo} · {w.weekRange} ({w.shipments.length}/25 rows used)
                  </option>
                ))}
              </select>
            </label>
            <div className="max-h-64 overflow-y-auto border border-[var(--line)] rounded-xl">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="bg-[var(--soft)] border-b border-[var(--line)] text-left text-[10px] uppercase text-[var(--muted)]">
                    <th className="px-2.5 py-2">Contract</th>
                    <th className="px-2.5 py-2">Buyer</th>
                    <th className="px-2.5 py-2 text-right">Cont.</th>
                    <th className="px-2.5 py-2">Stage</th>
                    <th className="px-2.5 py-2">Owner</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--line)]">
                  {importCandidates.map((c, idx) => (
                    <tr key={idx}>
                      <td className="px-2.5 py-1.5 mono font-semibold">{c.row.contractNo}</td>
                      <td className="px-2.5 py-1.5">{c.row.buyer || '—'}</td>
                      <td className="px-2.5 py-1.5 text-right font-mono-nums">
                        {c.row.containers ?? '—'}
                      </td>
                      <td className="px-2.5 py-1.5">{c.row.stage}</td>
                      <td className="px-2.5 py-1.5">{c.row.owner}</td>
                    </tr>
                  ))}
                  {importCandidates.length === 0 && (
                    <tr>
                      <td colSpan={5} className="px-3 py-6 text-center text-[var(--muted)]">
                        No valid shipment rows found in this file.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </ModalDialog>
      )}
    </div>
  );
};
