import { DIRECTOR_PROFILE, TEAM_ROSTER } from '../data/initialWorkbook';
import { getAllowedProfileForEmail } from '../firebase';
import {
  AuditTrailEntry,
  ChallengeCode,
  ChallengeRow,
  ComputedWeekSummary,
  DocsWaitingGroup,
  LocalDocMeta,
  RosterOfficer,
  ShipmentMilestonesMap,
  ShipmentStage,
  WeeklyEntry,
} from '../types/logistics';
import { DashboardComputation } from './calculations';

export const ALL_PARTICIPANTS: RosterOfficer[] = [DIRECTOR_PROFILE, ...TEAM_ROSTER];
export const ACTION_OWNERS = [...ALL_PARTICIPANTS.map((p) => p.name), 'Management'];

export function findOfficer(nameOrId?: string | null): RosterOfficer | undefined {
  if (!nameOrId) return undefined;
  const norm = nameOrId.trim().toLowerCase();
  if (norm === 'ement' || norm.includes('emnet')) {
    return ALL_PARTICIPANTS.find((p) => p.id === 'emnet');
  }
  return ALL_PARTICIPANTS.find(
    (p) => p.id.toLowerCase() === norm || p.name.toLowerCase() === norm || norm.includes(p.name.toLowerCase())
  );
}

export function findOfficerByEmail(email?: string | null): RosterOfficer | undefined {
  const profile = getAllowedProfileForEmail(email);
  if (!profile || profile.isSharedAccount) return undefined;
  return findOfficer(profile.name);
}

export function officerHue(name?: string | null): number {
  return findOfficer(name)?.hue ?? 155;
}

export function officerInitials(name?: string | null): string {
  const found = findOfficer(name);
  const label = found ? found.name : (name || '?').trim();
  return label.slice(0, 2).toUpperCase();
}

export const SHIPMENT_STAGES: Array<{ key: ShipmentStage; label: string; nextCta?: string }> = [
  { key: 'clue', label: 'Upcoming', nextCta: 'Mark loaded' },
  { key: 'loaded', label: 'Loaded', nextCta: 'Mark on vessel' },
  { key: 'vessel', label: 'On vessel', nextCta: 'Mark docs sent' },
  { key: 'sent', label: 'Docs sent', nextCta: 'Mark paid' },
  { key: 'paid', label: 'Paid' },
];

export type DocTypeLabel =
  | 'Original B/L'
  | 'B/L correction'
  | 'Draft B/L'
  | 'ICO / Annex / Quality'
  | 'Send to bank';

export const DOC_TYPES: DocTypeLabel[] = [
  'Original B/L',
  'B/L correction',
  'Draft B/L',
  'ICO / Annex / Quality',
  'Send to bank',
];

export const DOC_GROUP_TO_TYPE: Record<keyof DocsWaitingGroup, DocTypeLabel> = {
  originalBl: 'Original B/L',
  blCorrection: 'B/L correction',
  draftBl: 'Draft B/L',
  icoAnnexQuality: 'ICO / Annex / Quality',
};

export const DOC_TYPE_TO_GROUP: Record<string, keyof DocsWaitingGroup> = {
  'Original B/L': 'originalBl',
  'B/L correction': 'blCorrection',
  'Draft B/L': 'draftBl',
  'ICO / Annex / Quality': 'icoAnnexQuality',
};

export const DOCS_TO_SEND_STATUSES = [
  'ICO / Annex / Quality',
  'Original B/L',
  'B/L Correction',
  'Draft B/L',
  'Docs are ready for customer',
] as const;

export const STANDARD_BANKS = [
  'BOA',
  'SKIET',
  'SIDAMA',
  'CBE',
  'AWASH',
  'DASHEN',
  'DEBUB',
] as const;

const CUSTOM_BANKS_KEY = 'dbc_custom_banks_v1';

export function loadCustomBanks(): string[] {
  try {
    const raw = localStorage.getItem(CUSTOM_BANKS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.map((s) => String(s).trim()).filter(Boolean);
  } catch {
    return [];
  }
}

export function saveCustomBank(name: string): string[] {
  const clean = name.trim();
  if (!clean) return loadCustomBanks();
  const existing = loadCustomBanks();
  const allKnown = new Set([...STANDARD_BANKS.map((b) => b.toLowerCase()), ...existing.map((b) => b.toLowerCase())]);
  if (allKnown.has(clean.toLowerCase())) {
    return existing;
  }
  const next = [...existing, clean];
  try {
    localStorage.setItem(CUSTOM_BANKS_KEY, JSON.stringify(next));
  } catch {
    // ignore storage quota failures
  }
  return next;
}

export const LOGISTICS_CONTRACT_STATUSES = [
  'Processing letter sent to warehouse',
  'Letter sent for CLU',
  'CLU approved (letter)',
  'Permit submitted to NB',
  'Waiting op. no. from transitor',
  'Booked with shipping line',
  'Booked for railway',
] as const;

const CUSTOM_LOGISTICS_STATUSES_KEY = 'dbc_custom_logistics_statuses_v1';

export function loadCustomLogisticsStatuses(): string[] {
  try {
    const raw = localStorage.getItem(CUSTOM_LOGISTICS_STATUSES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.map((s) => String(s).trim()).filter(Boolean);
  } catch {
    return [];
  }
}

export function saveCustomLogisticsStatus(status: string): string[] {
  const clean = status.trim();
  if (!clean) return loadCustomLogisticsStatuses();
  const existing = loadCustomLogisticsStatuses();
  const allKnown = new Set([
    ...LOGISTICS_CONTRACT_STATUSES.map((s) => s.toLowerCase()),
    ...existing.map((s) => s.toLowerCase()),
  ]);
  if (allKnown.has(clean.toLowerCase())) {
    return existing;
  }
  const next = [...existing, clean];
  try {
    localStorage.setItem(CUSTOM_LOGISTICS_STATUSES_KEY, JSON.stringify(next));
  } catch {
    // ignore storage errors
  }
  return next;
}

export const CHALLENGE_CODE_LABELS: Record<Exclude<ChallengeCode, ''>, string> = {
  BL: 'Bill of lading',
  DOC: 'Documents',
  BNK: 'Bank / payment',
  SHP: 'Shipping line',
  CUS: 'Customs',
  INT: 'Internal',
  EXT: 'External',
};

export function todayIso(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function isIsoDate(s?: string | null): boolean {
  return Boolean(s && /^\d{4}-\d{2}-\d{2}$/.test(s));
}

export function dayDiffIso(a: string, b: string): number {
  const parse = (iso: string) => {
    const [y, m, d] = iso.split('-').map(Number);
    return Date.UTC(y, m - 1, d);
  };
  return Math.round((parse(a) - parse(b)) / 86400000);
}

export function formatShortDate(s?: string | null): string {
  if (!s) return '';
  if (!isIsoDate(s)) return s;
  const [y, m, d] = s.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}

export function formatDateWithYear(s?: string | null): string {
  if (!s) return '';
  if (!isIsoDate(s)) return s;
  const [y, m, d] = s.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

export function parseMeetingIso(meetingDate: string): string | null {
  // Format like "Mon 14-Dec-26"
  const match = meetingDate.match(/(\d{1,2})-([A-Za-z]{3})-(\d{2})/);
  if (!match) return null;
  const day = Number(match[1]);
  const monMap: Record<string, number> = {
    jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5,
    jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11,
  };
  const m = monMap[match[2].toLowerCase()];
  if (m === undefined) return null;
  const year = 2000 + Number(match[3]);
  return `${year}-${String(m + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function parseAnyDateToIso(raw?: string | null): string {
  if (!raw) return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (isIsoDate(trimmed)) return trimmed;
  const monMap: Record<string, number> = {
    jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5,
    jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11,
  };
  // e.g. "14-Dec-26", "Mon 14-Dec-26", "14 Dec 2026"
  const m1 = trimmed.match(/(\d{1,2})[\s\-/]+([A-Za-z]{3,9})[\s\-/]+(\d{2,4})/);
  if (m1) {
    const day = Number(m1[1]);
    const mo = monMap[m1[2].slice(0, 3).toLowerCase()];
    let yr = Number(m1[3]);
    if (yr < 100) yr += 2000;
    if (mo !== undefined && day >= 1 && day <= 31) {
      return `${yr}-${String(mo + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    }
  }
  // e.g. "14/12/2026" or "2026/12/14"
  const m2 = trimmed.match(/^(\d{4})[/.-](\d{1,2})[/.-](\d{1,2})$/);
  if (m2) {
    return `${m2[1]}-${String(Number(m2[2])).padStart(2, '0')}-${String(Number(m2[3])).padStart(2, '0')}`;
  }
  const m3 = trimmed.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/);
  if (m3) {
    const a = Number(m3[1]);
    const b = Number(m3[2]);
    if (a <= 31 && b <= 12) {
      return `${m3[3]}-${String(b).padStart(2, '0')}-${String(a).padStart(2, '0')}`;
    }
  }
  return '';
}

export function formatCompactUsd(amount: number): string {
  if (Math.abs(amount) >= 1_000_000) {
    return `$${(amount / 1_000_000).toFixed(2)}M`;
  }
  return `$${Math.round(amount).toLocaleString('en-US')}`;
}

export function defaultActiveWeekId(weeks: WeeklyEntry[]): string {
  const sorted = [...weeks].sort((a, b) => a.order - b.order);
  const withData = sorted.filter(
    (w) =>
      w.shipments.length > 0 ||
      w.lastWeekClue.length > 0 ||
      w.docsWaiting.originalBl.length > 0 ||
      w.challenges.length > 0
  );
  if (withData.length > 0) return withData[withData.length - 1].id;
  return 'wk-50';
}

export interface UnifiedShipmentItem {
  uid: string;
  weekId: string;
  weekNo: number;
  meetingDate: string;
  source: 'shipments' | 'clue' | 'assignment' | 'loadTrain';
  index: number;
  contractNo: string;
  buyer: string;
  certNo: string;
  containers: number | null;
  stage: ShipmentStage;
  stageDate: string;
  vesselPlan: string;
  owner: string;
  remark: string;
  logisticsStatus?: string;
  milestones: ShipmentMilestonesMap;
}

const STAGE_RANK: Record<ShipmentStage, number> = {
  clue: 1,
  loaded: 2,
  vessel: 3,
  sent: 4,
  paid: 5,
};

export function extractShipments(weeks: WeeklyEntry[]): UnifiedShipmentItem[] {
  const sorted = [...weeks].sort((a, b) => a.order - b.order);

  // Deduplicated live tracker keyed by contract number so weekly report updates merge cleanly
  const byContract = new Map<string, UnifiedShipmentItem>();
  const unkeyed: UnifiedShipmentItem[] = [];

  const upsert = (key: string, incoming: UnifiedShipmentItem) => {
    if (!key) {
      unkeyed.push(incoming);
      return;
    }
    const existing = byContract.get(key);
    if (!existing) {
      byContract.set(key, incoming);
      return;
    }
    const keepStage: ShipmentStage =
      STAGE_RANK[incoming.stage] >= STAGE_RANK[existing.stage] ? incoming.stage : existing.stage;
    byContract.set(key, {
      ...existing,
      // Latest editable anchor wins for shipments/clue/assignment rows
      uid: incoming.source === 'shipments' || existing.source !== 'shipments' ? incoming.uid : existing.uid,
      weekId: incoming.source === 'shipments' || existing.source !== 'shipments' ? incoming.weekId : existing.weekId,
      weekNo: incoming.source === 'shipments' || existing.source !== 'shipments' ? incoming.weekNo : existing.weekNo,
      meetingDate: incoming.meetingDate || existing.meetingDate,
      source: incoming.source === 'shipments' || existing.source !== 'shipments' ? incoming.source : existing.source,
      index: incoming.source === 'shipments' || existing.source !== 'shipments' ? incoming.index : existing.index,
      contractNo: incoming.contractNo || existing.contractNo,
      buyer: incoming.buyer || existing.buyer,
      certNo: incoming.certNo || existing.certNo,
      containers: incoming.containers !== null ? incoming.containers : existing.containers,
      stage: keepStage,
      stageDate: incoming.stageDate || existing.stageDate,
      vesselPlan: incoming.vesselPlan || existing.vesselPlan,
      owner: incoming.owner || existing.owner,
      remark: incoming.remark || existing.remark,
      logisticsStatus: incoming.logisticsStatus || existing.logisticsStatus,
      milestones: { ...existing.milestones, ...incoming.milestones },
    });
  };

  for (const w of sorted) {
    // 1. C. Last Week Clue & D. Assigned Contracts (Rhobot · Bereket · Chaltu)
    w.lastWeekClue.forEach((c, index) => {
      if (!c.contractNo.trim() && !c.buyer.trim() && !c.status?.trim()) return;
      const key = c.contractNo.trim().toLowerCase();
      const isAssignment = c.entryKind === 'assignment';
      upsert(key, {
        uid: `${w.id}:clue:${index}`,
        weekId: w.id,
        weekNo: w.weekNo,
        meetingDate: w.meetingDate,
        source: isAssignment ? 'assignment' : 'clue',
        index,
        contractNo: c.contractNo,
        buyer: c.buyer,
        certNo: c.certNo,
        containers: null,
        stage: 'clue',
        stageDate: c.statusDate || '',
        vesselPlan: '',
        owner: c.owner || 'Chaltu',
        remark: c.remark || (isAssignment && c.status ? c.status : ''),
        logisticsStatus: c.status || '',
        milestones: c.statusDate ? { clue: { actual: c.statusDate } } : {},
      });
    });

    // 2. B. Load Train
    w.loadTrain.forEach((t, index) => {
      if (!t.contractNo.trim() && !t.buyer.trim()) return;
      const key = t.contractNo.trim().toLowerCase();
      if (!key) return;
      const existing = byContract.get(key);
      if (existing) {
        byContract.set(key, {
          ...existing,
          buyer: existing.buyer || t.buyer,
          certNo: existing.certNo || t.certNo,
          containers: existing.containers !== null ? existing.containers : t.containers,
          stage: STAGE_RANK[existing.stage] < STAGE_RANK.loaded && (t.containers ?? 0) > 0 ? 'loaded' : existing.stage,
          stageDate: existing.stageDate || t.trainDate || '',
        });
      }
    });

    // 3. A. Last Week Shipment
    w.shipments.forEach((s, index) => {
      if (!s.contractNo.trim() && !s.buyer.trim()) return;
      const key = s.contractNo.trim().toLowerCase();
      const stage: ShipmentStage = s.stage || ((s.containers ?? 0) > 0 ? 'loaded' : 'clue');
      upsert(key, {
        uid: `${w.id}:shipments:${index}`,
        weekId: w.id,
        weekNo: w.weekNo,
        meetingDate: w.meetingDate,
        source: 'shipments',
        index,
        contractNo: s.contractNo,
        buyer: s.buyer,
        certNo: s.certNo,
        containers: s.containers,
        stage,
        stageDate: s.stageDate || '',
        vesselPlan: s.vesselPlan || '',
        owner: s.owner || 'Rhobot',
        remark: s.remark || '',
        milestones: s.milestones || {},
      });
    });

    // 4. D1. Vessel Loaded — auto-advances matching contract to 'vessel'
    w.vesselsLoaded.forEach((v) => {
      const key = v.contract.trim().toLowerCase();
      if (!key) return;
      const existing = byContract.get(key);
      if (existing) {
        byContract.set(key, {
          ...existing,
          stage: STAGE_RANK[existing.stage] < STAGE_RANK.vessel ? 'vessel' : existing.stage,
          stageDate: v.dateLoaded || existing.stageDate,
          remark: existing.remark || v.remark || '',
          milestones: {
            ...existing.milestones,
            vessel: {
              ...existing.milestones.vessel,
              actual: v.dateLoaded || existing.milestones.vessel?.actual,
            },
          },
        });
      }
    });

    // 5. D2. Vessel Planned — attaches vessel plan date/remark
    w.vesselsPlanned.forEach((v) => {
      const key = v.shipment.trim().toLowerCase();
      if (!key) return;
      const existing = byContract.get(key);
      if (existing) {
        byContract.set(key, {
          ...existing,
          vesselPlan: existing.vesselPlan || v.plannedDate || v.remark || '',
          milestones: {
            ...existing.milestones,
            vessel: {
              ...existing.milestones.vessel,
              est: existing.milestones.vessel?.est || parseAnyDateToIso(v.plannedDate) || undefined,
            },
          },
        });
      }
    });

    // 6. F. Docs To Be Sent — auto-updates matching contract to 'sent' when marked Sent/Done or has sent date
    w.docsToSend.forEach((d) => {
      const rawContract = (d.lastWeekPlan || d.nextWeekPlan || '').trim();
      const key = rawContract.toLowerCase();
      if (!key) return;
      const statusLower = (d.status || '').trim().toLowerCase();
      const isSent =
        statusLower === 'sent' ||
        statusLower === 'done' ||
        Boolean(d.sentDate.trim() && statusLower.includes('ready'));
      const existing = byContract.get(key);
      if (existing) {
        byContract.set(key, {
          ...existing,
          stage: isSent && STAGE_RANK[existing.stage] < STAGE_RANK.sent ? 'sent' : existing.stage,
          stageDate: isSent ? (d.sentDate || existing.stageDate) : existing.stageDate,
        });
      }
    });
  }

  return [...byContract.values(), ...unkeyed];
}

export interface UnifiedDocTask {
  uid: string;
  weekId: string;
  weekNo: number;
  source: 'waiting' | 'toSend';
  groupKey?: keyof DocsWaitingGroup;
  index: number;
  contract: string;
  type: DocTypeLabel;
  owner: string;
  raised: string;
  doneAt: string;
  status: 'waiting' | 'done';
  note: string;
}

export function docMetaKey(contract: string, type: string): string {
  return `${contract.trim().toLowerCase()}::${type.trim().toLowerCase()}`;
}

export function extractDocTasks(
  weeks: WeeklyEntry[],
  docMeta: Record<string, LocalDocMeta> = {}
): UnifiedDocTask[] {
  const sorted = [...weeks].sort((a, b) => a.order - b.order);
  const waitingWeeks = sorted.filter(
    (w) =>
      w.docsWaiting.originalBl.length > 0 ||
      w.docsWaiting.blCorrection.length > 0 ||
      w.docsWaiting.draftBl.length > 0 ||
      w.docsWaiting.icoAnnexQuality.length > 0
  );
  // Use latest operational week with waiting docs as live queue (avoid double-counting past week snapshots)
  const latestWaitingWeek =
    waitingWeeks.length > 0 ? waitingWeeks[waitingWeeks.length - 1] : null;

  const items: UnifiedDocTask[] = [];

  if (latestWaitingWeek) {
    const groups: Array<keyof DocsWaitingGroup> = [
      'originalBl',
      'blCorrection',
      'draftBl',
      'icoAnnexQuality',
    ];
    for (const g of groups) {
      const typeLabel = DOC_GROUP_TO_TYPE[g];
      latestWaitingWeek.docsWaiting[g].forEach((contract, index) => {
        if (!contract.trim()) return;
        const meta = docMeta[docMetaKey(contract, typeLabel)];
        items.push({
          uid: `${latestWaitingWeek.id}:waiting:${g}:${index}`,
          weekId: latestWaitingWeek.id,
          weekNo: latestWaitingWeek.weekNo,
          source: 'waiting',
          groupKey: g,
          index,
          contract,
          type: typeLabel,
          owner: meta?.owner || (g === 'icoAnnexQuality' ? 'George' : 'Bontu'),
          raised: meta?.raised || parseMeetingIso(latestWaitingWeek.meetingDate) || '2026-12-07',
          doneAt: '',
          status: 'waiting',
          note: meta?.note || '',
        });
      });
    }
  }

  // Also include docsToSend rows (either pending 'Send to bank' or 'Done')
  const latestActiveOrder = latestWaitingWeek?.order ?? 24;
  for (const w of sorted) {
    w.docsToSend.forEach((row, index) => {
      const contract = row.lastWeekPlan || row.nextWeekPlan || row.sentDate;
      if (!contract.trim()) return;
      const isDone =
        row.status.toLowerCase() === 'sent' ||
        row.status.toLowerCase() === 'done' ||
        (w.order < latestActiveOrder && row.sentDate.trim() !== '');
      if (w.order < latestActiveOrder && !isDone) return;
      const docType = (row.type as DocTypeLabel) || 'Send to bank';
      const meta = docMeta[docMetaKey(contract, docType)];
      items.push({
        uid: `${w.id}:toSend:${index}`,
        weekId: w.id,
        weekNo: w.weekNo,
        source: 'toSend',
        index,
        contract,
        type: docType,
        owner: row.owner || meta?.owner || 'George',
        raised: row.raised || meta?.raised || parseMeetingIso(w.meetingDate) || todayIso(),
        doneAt: row.doneAt || meta?.doneAt || (isDone ? row.sentDate || w.meetingDate : ''),
        status: isDone ? 'done' : 'waiting',
        note: row.note || meta?.note || row.status || '',
      });
    });
  }

  return items;
}

export interface UnifiedPaymentItem {
  uid: string;
  weekId: string;
  weekNo: number;
  kind: 'paid' | 'waiting' | 'overdue';
  index: number;
  party: string;
  amount: number;
  asOf: string;
  note: string;
}

export interface UnifiedCostItem {
  uid: string;
  weekId: string;
  weekNo: number;
  index: number;
  date: string;
  contractNo: string;
  category: string;
  amount: number;
  currency: string;
  note: string;
}

export function extractMoney(
  weeks: WeeklyEntry[],
  computed: DashboardComputation
): {
  payments: UnifiedPaymentItem[];
  costs: UnifiedCostItem[];
  paidTotal: number;
  waitingTotal: number;
  overdueTotal: number;
  paymentWeekId: string;
} {
  const payWeek = computed.latestPaymentWeek?.week || weeks.find((w) => w.id === 'wk-50') || weeks[0];
  const payments: UnifiedPaymentItem[] = [];

  if (payWeek) {
    payWeek.paymentsPaid.forEach((p, index) => {
      if ((p.amount ?? 0) <= 0 && !p.bankOrBuyer.trim()) return;
      payments.push({
        uid: `${payWeek.id}:paid:${index}`,
        weekId: payWeek.id,
        weekNo: payWeek.weekNo,
        kind: 'paid',
        index,
        party: p.bankOrBuyer,
        amount: p.amount ?? 0,
        asOf: p.asOf || payWeek.meetingDate,
        note: p.note || '',
      });
    });
    payWeek.paymentsWaiting.forEach((p, index) => {
      if ((p.amount ?? 0) <= 0 && !p.bankOrBuyer.trim()) return;
      payments.push({
        uid: `${payWeek.id}:waiting:${index}`,
        weekId: payWeek.id,
        weekNo: payWeek.weekNo,
        kind: 'waiting',
        index,
        party: p.bankOrBuyer,
        amount: p.amount ?? 0,
        asOf: p.asOf || payWeek.meetingDate,
        note: p.note || '',
      });
    });
    payWeek.paymentsOverdue.forEach((p, index) => {
      if ((p.amount ?? 0) <= 0 && !p.bankOrBuyer.trim()) return;
      payments.push({
        uid: `${payWeek.id}:overdue:${index}`,
        weekId: payWeek.id,
        weekNo: payWeek.weekNo,
        kind: 'overdue',
        index,
        party: p.bankOrBuyer,
        amount: p.amount ?? 0,
        asOf: p.asOf || payWeek.meetingDate,
        note: p.note || '',
      });
    });
  }

  const paidTotal = payments.filter((p) => p.kind === 'paid').reduce((t, p) => t + p.amount, 0);
  const waitingTotal = payments.filter((p) => p.kind === 'waiting').reduce((t, p) => t + p.amount, 0);
  const overdueTotal = payments.filter((p) => p.kind === 'overdue').reduce((t, p) => t + p.amount, 0);

  const costs: UnifiedCostItem[] = [];
  const sorted = [...weeks].sort((a, b) => b.order - a.order);
  for (const w of sorted) {
    w.costs.forEach((c, index) => {
      if ((c.amount ?? 0) <= 0 && !c.category.trim()) return;
      costs.push({
        uid: `${w.id}:cost:${index}`,
        weekId: w.id,
        weekNo: w.weekNo,
        index,
        date: c.date,
        contractNo: c.contractNo,
        category: c.category,
        amount: c.amount ?? 0,
        currency: c.currency || 'Birr',
        note: c.note || '',
      });
    });
  }

  return {
    payments,
    costs,
    paidTotal,
    waitingTotal,
    overdueTotal,
    paymentWeekId: payWeek?.id || 'wk-50',
  };
}

export interface UnifiedActionItem {
  uid: string;
  weekId: string;
  weekNo: number;
  source: 'challenge' | 'escalation';
  index: number;
  title: string;
  action: string;
  why: string;
  code: ChallengeCode;
  owner: string;
  due: string;
  status: 'Open' | 'Closed';
  escalate: boolean;
}

export function extractActions(weeks: WeeklyEntry[]): UnifiedActionItem[] {
  const sorted = [...weeks].sort((a, b) => b.order - a.order);
  const out: UnifiedActionItem[] = [];

  for (const w of sorted) {
    w.challenges.forEach((c, index) => {
      if (!c.challenge.trim()) return;
      out.push({
        uid: `${w.id}:challenge:${index}`,
        weekId: w.id,
        weekNo: w.weekNo,
        source: 'challenge',
        index,
        title: c.challenge,
        action: c.action,
        why: c.why,
        code: c.code,
        owner: c.owner || 'Emnet Girma',
        due: c.due || '',
        status: c.status === 'Closed' ? 'Closed' : 'Open',
        escalate: Boolean(c.escalate) || c.owner.toLowerCase().includes('management'),
      });
    });

    w.escalations.forEach((e, index) => {
      if (!e.decision.trim()) return;
      out.push({
        uid: `${w.id}:escalation:${index}`,
        weekId: w.id,
        weekNo: w.weekNo,
        source: 'escalation',
        index,
        title: e.decision,
        action: 'Director decision required',
        why: `Escalated from Wk ${w.weekNo} meeting`,
        code: 'INT',
        owner: e.owner || 'Management',
        due: e.neededBy || '',
        status: 'Open',
        escalate: true,
      });
    });
  }

  return out;
}

export interface PortalAlert {
  id: string;
  title: string;
  sub: string;
  tab: 'actions' | 'documents' | 'shipments' | 'money';
}

export function computePortalAlerts(
  weeks: WeeklyEntry[],
  computed: DashboardComputation,
  docMeta: Record<string, LocalDocMeta> = {}
): PortalAlert[] {
  const today = todayIso();
  const out: PortalAlert[] = [];

  const actions = extractActions(weeks).filter((a) => a.status !== 'Closed');
  actions
    .filter((a) => isIsoDate(a.due) && a.due < today)
    .forEach((a) => {
      out.push({
        id: `al-act-${a.uid}`,
        title: `Action overdue: ${a.title}`,
        sub: `${a.owner} · due ${formatShortDate(a.due)}`,
        tab: 'actions',
      });
    });

  const docs = extractDocTasks(weeks, docMeta).filter((d) => d.status === 'waiting');
  docs
    .filter((d) => isIsoDate(d.raised) && dayDiffIso(today, d.raised) >= 7)
    .slice(0, 4)
    .forEach((d) => {
      const days = dayDiffIso(today, d.raised);
      out.push({
        id: `al-doc-${d.uid}`,
        title: `${d.type} waiting ${days} days: ${d.contract}`,
        sub: d.owner || 'Documentation',
        tab: 'documents',
      });
    });

  const ships = extractShipments(weeks);
  ships
    .filter((s) => s.stage === 'loaded' && isIsoDate(s.vesselPlan) && s.vesselPlan < today)
    .forEach((s) => {
      out.push({
        id: `al-shp-${s.uid}`,
        title: `Vessel date passed: ${s.contractNo}`,
        sub: `Planned ${formatShortDate(s.vesselPlan)} · not on vessel yet`,
        tab: 'shipments',
      });
    });

  const money = extractMoney(weeks, computed);
  if (money.overdueTotal > 0) {
    out.push({
      id: 'al-money-overdue',
      title: `Overdue buyer payments ${formatCompactUsd(money.overdueTotal)}`,
      sub: 'Open Money to track L/C & CAD collections',
      tab: 'money',
    });
  }

  return out;
}

export function exportShipmentsCsv(shipments: UnifiedShipmentItem[]): void {
  const headers = [
    'Contract',
    'Buyer',
    'Certificate',
    'Containers',
    'Stage',
    'Week',
    'Stage Date',
    'Vessel Plan',
    'Handled By',
    'Note',
  ];
  const q = (v: string | number | null) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const rows = shipments.map((s) =>
    [
      s.contractNo,
      s.buyer,
      s.certNo,
      s.containers ?? '',
      s.stage,
      `Wk ${s.weekNo}`,
      s.stageDate,
      s.vesselPlan,
      s.owner,
      s.remark,
    ]
      .map(q)
      .join(',')
  );
  const csv = [headers.join(','), ...rows].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `dbc-shipments-${todayIso()}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

export function exportWeeklySummaryCsv(params: {
  computed: DashboardComputation;
  workspaceName?: string;
  fiscalYear?: string;
  focusWeekId?: string;
}): void {
  const { computed, workspaceName, fiscalYear, focusWeekId } = params;
  const today = todayIso();
  const q = (v: string | number | null | undefined) =>
    `"${String(v ?? '').replace(/"/g, '""')}"`;

  const targetSummaries = focusWeekId
    ? computed.weekSummaries.filter((ws) => ws.week.id === focusWeekId)
    : [...computed.weekSummaries].sort((a, b) => a.week.order - b.week.order);

  const scopeLabel = focusWeekId && targetSummaries[0]
    ? `Week ${targetSummaries[0].week.weekNo} (${targetSummaries[0].week.weekRange})`
    : `All ${targetSummaries.length} Weeks`;

  const generatedAt = new Date().toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  const lines: string[] = [];
  lines.push([q(`${(workspaceName || 'Daye Bensa Business PLC').toUpperCase()} — WEEKLY SUMMARY METRICS`)].join(','));
  lines.push(
    [
      'Fiscal Year',
      fiscalYear || 'FY 2026/27',
      'Scope',
      scopeLabel,
      'Generated',
      generatedAt,
    ]
      .map(q)
      .join(',')
  );
  lines.push('');

  // FY KPI Snapshot section
  lines.push([q('YEAR-TO-DATE & FULL-YEAR SNAPSHOT'), q('VALUE'), q('DETAIL')].join(','));
  lines.push(
    [
      'Containers YTD (Completed Months)',
      computed.ytdCompletedActualContainers,
      `of ${computed.ytdCompletedPlanContainers.toFixed(2)} planned (${Math.round(computed.ytdContainersPct)}%) · ${computed.ytdContainersStatus || '—'}`,
    ]
      .map(q)
      .join(',')
  );
  lines.push(
    [
      'Full-Year Container Progress',
      `${computed.fullYearProgressPct.toFixed(1)}%`,
      `${computed.fullYearActualContainers} of ${computed.annualPlanContainers.toFixed(2)} planned · need ~${Math.round(computed.neededPerMonth)}/mo`,
    ]
      .map(q)
      .join(',')
  );
  lines.push(
    [
      'Sales YTD (USD)',
      Math.round(computed.ytdCompletedActualSales),
      `of $${Math.round(computed.ytdCompletedPlanSales).toLocaleString('en-US')} planned (${Math.round(computed.ytdSalesPct)}%)`,
    ]
      .map(q)
      .join(',')
  );
  lines.push(
    [
      'Open Actions',
      computed.totalOpenActions,
      `Current month: ${computed.currentMonthRow.plan.label}`,
    ]
      .map(q)
      .join(',')
  );
  lines.push('');

  // Weekly metrics table
  const headers = [
    'Week',
    'Month',
    'Week Range',
    'Meeting Date',
    'Containers Loaded',
    'Plan Pace (Cont/Wk)',
    '% of Pace',
    'Status',
    'Docs Waiting',
    'Docs Sent',
    'B/L Corrections',
    'Paid (USD)',
    'Waiting (USD)',
    'Overdue (USD)',
    'Costs (Birr)',
    'Open Challenges',
    'Escalations',
    'Minute Taken',
    'Chair',
    'Minute Taker',
  ];
  lines.push(headers.map(q).join(','));

  let totalLoaded = 0;
  let totalDocsSent = 0;
  let totalOpenChallenges = 0;
  let totalEscalations = 0;
  let totalCostsBirr = 0;

  targetSummaries.forEach((ws) => {
    const w = ws.week;
    const loaded = ws.containersLoaded ?? 0;
    const docsSent = ws.docsSentCount ?? 0;
    const openCh = w.challenges.filter((c) => c.challenge.trim() && c.status !== 'Closed').length;
    const escCount = w.escalations.filter((e) => e.decision.trim()).length;
    const costsBirr = w.costs
      .filter((c) => (c.currency || 'Birr').toLowerCase().includes('birr') || (c.currency || '').toLowerCase() === 'etb')
      .reduce((sum, c) => sum + (c.amount ?? 0), 0);
    const hasMinute =
      Boolean(w.minuteTaker) ||
      w.planVsActual.length > 0 ||
      w.discussions.length > 0 ||
      w.nextWeekPlan.length > 0 ||
      w.challenges.length > 0;

    totalLoaded += loaded;
    totalDocsSent += docsSent;
    totalOpenChallenges += openCh;
    totalEscalations += escCount;
    totalCostsBirr += costsBirr;

    lines.push(
      [
        `Wk ${w.weekNo}`,
        ws.monthLabel,
        w.weekRange,
        w.meetingDate,
        ws.containersLoaded !== null ? ws.containersLoaded : '',
        ws.planPace.toFixed(2),
        ws.pctOfPace !== null ? `${Math.round(ws.pctOfPace)}%` : '',
        ws.status || (hasMinute ? 'Recorded' : 'Not started'),
        ws.docsWaitingCount ?? 0,
        docsSent,
        ws.blCorrections ?? 0,
        ws.paidTotal ? Number(ws.paidTotal.toFixed(2)) : 0,
        ws.waitingTotal ? Number(ws.waitingTotal.toFixed(2)) : 0,
        ws.overdueTotal ? Number(ws.overdueTotal.toFixed(2)) : 0,
        Number(costsBirr.toFixed(2)),
        openCh,
        escCount,
        hasMinute ? 'Yes' : 'No',
        w.chair || '',
        w.minuteTaker || '',
      ]
        .map(q)
        .join(',')
    );
  });

  if (targetSummaries.length > 1) {
    lines.push(
      [
        `TOTAL (${targetSummaries.length} wks)`,
        '',
        '',
        '',
        totalLoaded,
        '',
        '',
        '',
        '',
        totalDocsSent,
        '',
        '',
        '',
        '',
        Number(totalCostsBirr.toFixed(2)),
        totalOpenChallenges,
        totalEscalations,
        '',
        '',
        '',
      ]
        .map(q)
        .join(',')
    );
  }

  const csvContent = `\uFEFF${lines.join('\r\n')}`;
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  const suffix = focusWeekId && targetSummaries[0] ? `wk${targetSummaries[0].week.weekNo}` : 'all-weeks';
  a.download = `dbc-weekly-summary-metrics-${suffix}-${today}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

export function formatWeeklyMinutesWhatsApp(params: {
  week: WeeklyEntry;
  monthLabel: string;
  summary: ComputedWeekSummary;
}): string {
  const { week, monthLabel, summary } = params;
  const lines: string[] = [];

  lines.push(`*DAYE BENSA BUSINESS PLC — MONDAY LOGISTICS & DOCS BRIEF*`);
  lines.push(`*Week ${week.weekNo}* (${week.weekRange}) · ${monthLabel}`);
  lines.push(`Meeting: ${week.meetingDate}${week.time ? ` @ ${week.time}` : ''}`);
  if (week.chair || week.attendees) {
    lines.push(`Chair: ${week.chair || 'Emnet Girma'} | Present: ${week.attendees || 'Team'}`);
  }
  lines.push('');

  lines.push(`*1. WEEKLY NUMBERS*`);
  lines.push(
    `• Containers Loaded: *${summary.containersLoaded ?? 0}* / ${summary.planPace.toFixed(1)} pace (${
      summary.pctOfPace !== null ? `${Math.round(summary.pctOfPace)}%` : '—'
    }${summary.status ? ` · ${summary.status}` : ''})`
  );
  lines.push(
    `• Docs Waiting: ${summary.docsWaitingCount ?? 0} | Docs Sent: ${summary.docsSentCount ?? 0} | B/L Corrections: ${
      summary.blCorrections ?? 0
    } (Rule of 3)`
  );
  lines.push(
    `• Payments: Paid ${formatCompactUsd(summary.paidTotal ?? 0)} | Waiting ${formatCompactUsd(
      summary.waitingTotal ?? 0
    )} | Overdue ${formatCompactUsd(summary.overdueTotal ?? 0)}`
  );

  const activeShips = week.shipments.filter((s) => s.contractNo.trim());
  if (activeShips.length > 0) {
    lines.push('');
    lines.push(`*2. SHIPMENTS LOGGED (${activeShips.length})*`);
    activeShips.slice(0, 12).forEach((s) => {
      lines.push(
        `• ${s.contractNo}${s.buyer ? ` (${s.buyer})` : ''} — ${s.containers ?? 0} cont [${
          s.stage || 'loaded'
        }]`
      );
    });
  }

  const waitingBuckets: Array<[string, string[]]> = [
    ['ICO/Annex/Quality', week.docsWaiting.icoAnnexQuality.filter(Boolean)],
    ['Original B/L', week.docsWaiting.originalBl.filter(Boolean)],
    ['B/L Correction', week.docsWaiting.blCorrection.filter(Boolean)],
    ['Draft B/L', week.docsWaiting.draftBl.filter(Boolean)],
  ].filter(([, arr]) => arr.length > 0) as Array<[string, string[]]>;

  if (waitingBuckets.length > 0) {
    lines.push('');
    lines.push(`*3. DOCS WAITING (BONTU · GEORGE)*`);
    waitingBuckets.forEach(([label, arr]) => {
      lines.push(`• ${label} (${arr.length}): ${arr.join(', ')}`);
    });
  }

  const openChallenges = week.challenges.filter((c) => c.challenge.trim() && c.status !== 'Closed');
  if (openChallenges.length > 0) {
    lines.push('');
    lines.push(`*4. CHALLENGES & ACTIONS (${openChallenges.length})*`);
    openChallenges.slice(0, 8).forEach((c) => {
      lines.push(
        `• ${c.challenge}${c.action ? ` -> ${c.action}` : ''} [${c.owner || 'Team'}${
          c.due ? ` · due ${c.due}` : ''
        }]`
      );
    });
  }

  const escalations = week.escalations.filter((e) => e.decision.trim());
  if (escalations.length > 0) {
    lines.push('');
    lines.push(`*5. ESCALATIONS TO KIRUBEL / MANAGEMENT*`);
    escalations.forEach((e) => {
      lines.push(`• ${e.decision}${e.neededBy ? ` (Needed by: ${e.neededBy})` : ''}`);
    });
  }

  const nextPlan = week.nextWeekPlan.filter((p) => p.activity.trim());
  if (nextPlan.length > 0) {
    lines.push('');
    lines.push(`*6. NEXT WEEK PRIORITIES*`);
    nextPlan.slice(0, 8).forEach((p) => {
      lines.push(`• ${p.activity} [${p.owner || 'Team'}${p.targetDate ? ` · ${p.targetDate}` : ''}]`);
    });
  }

  if (week.signOff.nextMeeting || week.signOff.preparedBy) {
    lines.push('');
    lines.push(
      `Prepared by: ${week.signOff.preparedBy || 'Emnet Girma'} | Next Meeting: ${
        week.signOff.nextMeeting || 'Next Monday 09:00'
      }`
    );
  }

  return lines.join('\n');
}

export function mergeUniqueStrings(...lists: Array<readonly string[] | undefined>): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const list of lists) {
    if (!list) continue;
    for (const raw of list) {
      const clean = String(raw ?? '').trim();
      if (!clean) continue;
      const key = clean.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(clean);
    }
  }
  return out;
}

export function isUrgentContractStatus(status: string, statusDate?: string): boolean {
  const s = (status || '').trim().toLowerCase();
  const isCompletedBooking =
    s.includes('booked with shipping line') || s.includes('booked for railway');
  if (
    s.includes('waiting') ||
    s.includes('overdue') ||
    s.includes('correction') ||
    s.includes('urgent') ||
    s.includes('permit') ||
    s.includes('hold')
  ) {
    return true;
  }
  if (!isCompletedBooking && statusDate && isIsoDate(statusDate) && statusDate < todayIso()) {
    return true;
  }
  return false;
}

export function appendAuditEntry(
  existing: AuditTrailEntry[] | undefined,
  who: string,
  summary: string
): AuditTrailEntry[] {
  const cleanWho = (who || 'Team').trim().slice(0, 60);
  const cleanSummary = (summary || 'Updated week').trim().slice(0, 140);
  const entry: AuditTrailEntry = {
    at: new Date().toISOString(),
    who: cleanWho,
    summary: cleanSummary,
  };
  return [entry, ...(Array.isArray(existing) ? existing : [])].slice(0, 25);
}

export type CarryForwardCategoryKey =
  | 'assignments'
  | 'plannedVessels'
  | 'docsWaiting'
  | 'docsToSend'
  | 'payments'
  | 'actions';

export interface CarryForwardCategoryInfo {
  key: CarryForwardCategoryKey;
  label: string;
  section: string;
  count: number;
  samples: string[];
}

export interface CarryForwardPreview {
  prevWeekId: string;
  prevWeekNo: number;
  prevMeetingDate: string;
  categories: CarryForwardCategoryInfo[];
  totalAvailable: number;
  overdueActionsCount: number;
  candidates: {
    assignments: WeeklyEntry['lastWeekClue'];
    plannedVessels: WeeklyEntry['vesselsPlanned'];
    docsWaiting: DocsWaitingGroup;
    docsToSend: WeeklyEntry['docsToSend'];
    paymentsWaiting: WeeklyEntry['paymentsWaiting'];
    paymentsOverdue: WeeklyEntry['paymentsOverdue'];
    actions: ChallengeRow[];
  };
}

export const ALL_CARRY_CATEGORIES: Record<CarryForwardCategoryKey, boolean> = {
  assignments: true,
  plannedVessels: true,
  docsWaiting: true,
  docsToSend: true,
  payments: true,
  actions: true,
};

function normKey(s?: string | null): string {
  return (s || '').trim().toLowerCase();
}

export function buildCarryForwardPreview(
  prevWeek: WeeklyEntry,
  targetWeek: WeeklyEntry
): CarryForwardPreview {
  // 1. D. Assigned Contracts not yet booked/completed & not already in target week
  const targetContracts = new Set(
    targetWeek.lastWeekClue
      .filter((r) => r.entryKind === 'assignment')
      .map((r) => normKey(r.contractNo))
      .filter(Boolean)
  );
  const paidOrShippedDone = new Set<string>();
  targetWeek.shipments.forEach((s) => {
    if (s.stage === 'paid') paidOrShippedDone.add(normKey(s.contractNo));
  });
  prevWeek.shipments.forEach((s) => {
    if (s.stage === 'paid') paidOrShippedDone.add(normKey(s.contractNo));
  });

  const assignments = prevWeek.lastWeekClue.filter((r) => {
    if (r.entryKind !== 'assignment') return false;
    const key = normKey(r.contractNo);
    if (!key || targetContracts.has(key) || paidOrShippedDone.has(key)) return false;
    const st = normKey(r.status);
    if (st.includes('booked with shipping line') || st.includes('booked for railway')) {
      return false;
    }
    return true;
  });

  // 2. E2. Planned vessels not yet loaded in either week and not already planned in target week
  const loadedContracts = new Set([
    ...prevWeek.vesselsLoaded.map((v) => normKey(v.contract)),
    ...targetWeek.vesselsLoaded.map((v) => normKey(v.contract)),
  ].filter(Boolean));
  const targetPlanned = new Set(
    targetWeek.vesselsPlanned.map((v) => normKey(v.shipment)).filter(Boolean)
  );
  const plannedVessels = prevWeek.vesselsPlanned.filter((v) => {
    const key = normKey(v.shipment);
    return Boolean(key && !loadedContracts.has(key) && !targetPlanned.has(key));
  });

  // 3. F. Docs Waiting not already listed in target week
  const filterDocList = (group: keyof DocsWaitingGroup): string[] => {
    const existing = new Set(targetWeek.docsWaiting[group].map((s) => normKey(s)).filter(Boolean));
    const seen = new Set<string>();
    const out: string[] = [];
    for (const raw of prevWeek.docsWaiting[group]) {
      const clean = raw.trim();
      const key = clean.toLowerCase();
      if (!key || existing.has(key) || seen.has(key)) continue;
      seen.add(key);
      out.push(clean);
    }
    return out;
  };
  const docsWaiting: DocsWaitingGroup = {
    icoAnnexQuality: filterDocList('icoAnnexQuality'),
    originalBl: filterDocList('originalBl'),
    blCorrection: filterDocList('blCorrection'),
    draftBl: filterDocList('draftBl'),
  };
  const docsWaitingAll = [
    ...docsWaiting.icoAnnexQuality,
    ...docsWaiting.originalBl,
    ...docsWaiting.blCorrection,
    ...docsWaiting.draftBl,
  ];

  // 4. G. Docs To Be Sent not yet marked sent/done
  const targetDocsToSend = new Set(
    targetWeek.docsToSend
      .map((d) => `${normKey(d.lastWeekPlan || d.nextWeekPlan)}::${normKey(d.status)}`)
      .filter((k) => k !== '::')
  );
  const docsToSend = prevWeek.docsToSend.filter((d) => {
    const contract = (d.nextWeekPlan || d.lastWeekPlan || '').trim();
    if (!contract) return false;
    const st = normKey(d.status);
    if (st === 'sent' || st === 'done' || d.sentDate.trim() !== '') return false;
    const key = `${normKey(contract)}::${st}`;
    return !targetDocsToSend.has(key);
  });

  // 5. H. Unpaid payments (Waiting & Overdue)
  const paymentKey = (p: { bankOrBuyer: string; amount: number | null }) =>
    `${normKey(p.bankOrBuyer)}::${Number(p.amount ?? 0).toFixed(2)}`;
  const targetWaitingPay = new Set(targetWeek.paymentsWaiting.map(paymentKey));
  const targetOverduePay = new Set(targetWeek.paymentsOverdue.map(paymentKey));
  const paymentsWaiting = prevWeek.paymentsWaiting.filter(
    (p) => (p.bankOrBuyer.trim() || (p.amount ?? 0) > 0) && !targetWaitingPay.has(paymentKey(p))
  );
  const paymentsOverdue = prevWeek.paymentsOverdue.filter(
    (p) => (p.bankOrBuyer.trim() || (p.amount ?? 0) > 0) && !targetOverduePay.has(paymentKey(p))
  );

  // 6. Open & Overdue Actions / Challenges
  const today = todayIso();
  const targetChallenges = new Set(
    targetWeek.challenges.map((c) => normKey(c.challenge)).filter(Boolean)
  );
  const actions = prevWeek.challenges.filter((c) => {
    const key = normKey(c.challenge);
    return Boolean(key && c.status !== 'Closed' && !targetChallenges.has(key));
  });
  const overdueActionsCount = actions.filter((c) => isIsoDate(c.due) && c.due < today).length;

  const categories: CarryForwardCategoryInfo[] = [
    {
      key: 'assignments',
      label: 'Assigned Contracts',
      section: 'D. Logistics',
      count: assignments.length,
      samples: assignments.slice(0, 3).map((r) => r.contractNo),
    },
    {
      key: 'plannedVessels',
      label: 'Vessel Planned',
      section: 'E2. Docs',
      count: plannedVessels.length,
      samples: plannedVessels.slice(0, 3).map((v) => v.shipment),
    },
    {
      key: 'docsWaiting',
      label: 'Docs Waiting',
      section: 'F. Docs',
      count: docsWaitingAll.length,
      samples: docsWaitingAll.slice(0, 3),
    },
    {
      key: 'docsToSend',
      label: 'Docs To Be Sent',
      section: 'G. Docs',
      count: docsToSend.length,
      samples: docsToSend.slice(0, 3).map((d) => d.nextWeekPlan || d.lastWeekPlan),
    },
    {
      key: 'payments',
      label: 'Waiting & Overdue Payments',
      section: 'H. Finance',
      count: paymentsWaiting.length + paymentsOverdue.length,
      samples: [...paymentsOverdue, ...paymentsWaiting].slice(0, 3).map((p) => p.bankOrBuyer),
    },
    {
      key: 'actions',
      label:
        overdueActionsCount > 0
          ? `Open & Overdue Actions (${overdueActionsCount} overdue)`
          : 'Open Actions / Challenges',
      section: 'Actions',
      count: actions.length,
      samples: actions.slice(0, 3).map((c) => c.challenge),
    },
  ];

  const totalAvailable = categories.reduce((sum, c) => sum + c.count, 0);

  return {
    prevWeekId: prevWeek.id,
    prevWeekNo: prevWeek.weekNo,
    prevMeetingDate: prevWeek.meetingDate,
    categories,
    totalAvailable,
    overdueActionsCount,
    candidates: {
      assignments,
      plannedVessels,
      docsWaiting,
      docsToSend,
      paymentsWaiting,
      paymentsOverdue,
      actions,
    },
  };
}

export function applyCarryForward(
  targetWeek: WeeklyEntry,
  preview: CarryForwardPreview,
  selected: Record<CarryForwardCategoryKey, boolean>
): { nextWeek: WeeklyEntry; totalAdded: number; summaryParts: string[] } {
  const next = structuredClone(targetWeek);
  const summaryParts: string[] = [];
  let totalAdded = 0;

  if (selected.assignments && preview.candidates.assignments.length > 0) {
    const room = Math.max(0, 25 - next.lastWeekClue.length);
    const slice = preview.candidates.assignments.slice(0, room).map((r) => ({ ...r }));
    if (slice.length > 0) {
      next.lastWeekClue = [...next.lastWeekClue, ...slice];
      totalAdded += slice.length;
      summaryParts.push(`${slice.length} contract${slice.length === 1 ? '' : 's'}`);
    }
  }

  if (selected.plannedVessels && preview.candidates.plannedVessels.length > 0) {
    const room = Math.max(0, 25 - next.vesselsPlanned.length);
    const slice = preview.candidates.plannedVessels.slice(0, room).map((v) => ({ ...v }));
    if (slice.length > 0) {
      next.vesselsPlanned = [...next.vesselsPlanned, ...slice];
      totalAdded += slice.length;
      summaryParts.push(`${slice.length} vessel${slice.length === 1 ? '' : 's'}`);
    }
  }

  if (selected.docsWaiting) {
    let addedDocs = 0;
    const groups: Array<keyof DocsWaitingGroup> = [
      'icoAnnexQuality',
      'originalBl',
      'blCorrection',
      'draftBl',
    ];
    for (const g of groups) {
      const room = Math.max(0, 25 - next.docsWaiting[g].length);
      const slice = preview.candidates.docsWaiting[g].slice(0, room);
      if (slice.length > 0) {
        next.docsWaiting[g] = [...next.docsWaiting[g], ...slice];
        addedDocs += slice.length;
      }
    }
    if (addedDocs > 0) {
      totalAdded += addedDocs;
      summaryParts.push(`${addedDocs} waiting doc${addedDocs === 1 ? '' : 's'}`);
    }
  }

  if (selected.docsToSend && preview.candidates.docsToSend.length > 0) {
    const room = Math.max(0, 25 - next.docsToSend.length);
    const slice = preview.candidates.docsToSend.slice(0, room).map((d) => ({
      ...d,
      lastWeekPlan: d.nextWeekPlan || d.lastWeekPlan,
      sentDate: '',
      nextWeekPlan: d.nextWeekPlan || d.lastWeekPlan,
    }));
    if (slice.length > 0) {
      next.docsToSend = [...next.docsToSend, ...slice];
      totalAdded += slice.length;
      summaryParts.push(`${slice.length} doc${slice.length === 1 ? '' : 's'} to send`);
    }
  }

  if (selected.payments) {
    let addedPay = 0;
    const waitRoom = Math.max(0, 25 - next.paymentsWaiting.length);
    const waitSlice = preview.candidates.paymentsWaiting.slice(0, waitRoom).map((p) => ({ ...p }));
    if (waitSlice.length > 0) {
      next.paymentsWaiting = [...next.paymentsWaiting, ...waitSlice];
      addedPay += waitSlice.length;
    }
    const overRoom = Math.max(0, 25 - next.paymentsOverdue.length);
    const overSlice = preview.candidates.paymentsOverdue.slice(0, overRoom).map((p) => ({ ...p }));
    if (overSlice.length > 0) {
      next.paymentsOverdue = [...next.paymentsOverdue, ...overSlice];
      addedPay += overSlice.length;
    }
    if (addedPay > 0) {
      totalAdded += addedPay;
      summaryParts.push(`${addedPay} payment${addedPay === 1 ? '' : 's'}`);
    }
  }

  if (selected.actions && preview.candidates.actions.length > 0) {
    const room = Math.max(0, 20 - next.challenges.length);
    const slice = preview.candidates.actions.slice(0, room).map((c) => ({ ...c }));
    if (slice.length > 0) {
      next.challenges = [...next.challenges, ...slice];
      totalAdded += slice.length;
      summaryParts.push(`${slice.length} action${slice.length === 1 ? '' : 's'}`);
    }
  }

  return { nextWeek: next, totalAdded, summaryParts };
}

export interface EscalationSyncResult {
  nextWeek: WeeklyEntry;
  addedLabels: string[];
  ruleOf3Count: number;
  ruleOf3Triggered: boolean;
  ruleOf3HasAction: boolean;
  urgentAssignments: Array<{ contractNo: string; owner: string; status: string }>;
  pendingActionLabels: string[];
}

export function syncEscalationActions(
  week: WeeklyEntry,
  activeOfficerName: string
): EscalationSyncResult {
  const blWaitingCount = week.docsWaiting.blCorrection.filter((s) => s.trim()).length;
  const ruleOf3Count = Math.max(week.blCorrectionsRaised ?? 0, blWaitingCount);
  const ruleOf3Triggered = ruleOf3Count >= 3;

  const urgentAssignments = week.lastWeekClue
    .filter(
      (r) =>
        r.entryKind === 'assignment' &&
        r.contractNo.trim() !== '' &&
        isUrgentContractStatus(r.status || '', r.statusDate)
    )
    .map((r) => ({
      contractNo: r.contractNo.trim(),
      owner: r.owner || 'Chaltu',
      status: (r.status || 'Urgent follow-up').trim(),
    }));

  const challenges = [...week.challenges];
  const addedLabels: string[] = [];
  const pendingActionLabels: string[] = [];

  // Match ANY existing challenge (including Closed) so intentionally closed escalations are not recreated
  const hasRuleOf3Action = challenges.some((c) => {
    const text = normKey(c.challenge);
    return c.code === 'BL' && (text.includes('rule of 3') || text.includes('b/l corrections'));
  });

  if (ruleOf3Triggered) {
    if (!hasRuleOf3Action) {
      const title = `Rule of 3 triggered: ${ruleOf3Count} B/L corrections (Wk ${week.weekNo})`;
      pendingActionLabels.push(title);
      if (challenges.length < 20) {
        challenges.push({
          challenge: title,
          code: 'BL',
          why: `MSC deprioritizes shipments at 3+ B/L corrections (currently ${ruleOf3Count}).`,
          action: 'Audit SI details with buyer & shipping line before resubmission; escalate if repeated.',
          owner: 'Bontu',
          due: parseMeetingIso(week.meetingDate) || todayIso(),
          status: 'Open',
          escalate: true,
        });
        addedLabels.push('Rule of 3 B/L escalation');
      }
    }
  }

  for (const u of urgentAssignments) {
    const key = normKey(u.contractNo);
    const alreadyExists = challenges.some((c) => {
      const text = normKey(c.challenge);
      return text.includes(key);
    });
    if (!alreadyExists) {
      const title = `Urgent contract ${u.contractNo}: ${u.status}`;
      pendingActionLabels.push(title);
      if (challenges.length < 20) {
        challenges.push({
          challenge: title,
          code: 'SHP',
          why: `Auto-flagged from D. Assigned Contracts (${u.owner}) in Wk ${week.weekNo}.`,
          action: `Follow up with ${u.owner} to clear "${u.status}" and confirm booking date.`,
          owner: u.owner || activeOfficerName || 'Chaltu',
          due: todayIso(),
          status: 'Open',
          escalate: false,
        });
        addedLabels.push(u.contractNo);
      }
    }
  }

  const nextWeek: WeeklyEntry =
    addedLabels.length > 0 ? { ...week, challenges } : week;

  return {
    nextWeek,
    addedLabels,
    ruleOf3Count,
    ruleOf3Triggered,
    ruleOf3HasAction: hasRuleOf3Action || addedLabels.includes('Rule of 3 B/L escalation'),
    urgentAssignments,
    pendingActionLabels,
  };
}

export interface ContractTimelineEvent {
  id: string;
  weekId: string;
  weekNo: number;
  date: string;
  category: 'logistics' | 'vessel' | 'docs' | 'finance' | 'action';
  title: string;
  detail: string;
  tone: 'good' | 'warn' | 'bad' | 'info' | 'neutral';
}

export interface ContractTimelineBundle {
  contractNo: string;
  shipment: UnifiedShipmentItem | null;
  relatedWeeks: Array<{ weekId: string; weekNo: number; meetingDate: string }>;
  timeline: ContractTimelineEvent[];
  docs: UnifiedDocTask[];
  costs: UnifiedCostItem[];
  payments: UnifiedPaymentItem[];
  actions: UnifiedActionItem[];
}

export function buildContractTimeline(
  contractNo: string,
  weeks: WeeklyEntry[],
  computed: DashboardComputation,
  docMeta: Record<string, LocalDocMeta> = {}
): ContractTimelineBundle {
  const clean = contractNo.trim();
  const key = clean.toLowerCase();
  const sorted = [...weeks].sort((a, b) => a.order - b.order);

  const shipments = extractShipments(weeks);
  const shipment =
    shipments.find((s) => s.contractNo.trim().toLowerCase() === key) ||
    shipments.find((s) => s.contractNo.trim().toLowerCase().includes(key)) ||
    null;

  const docsAll = extractDocTasks(weeks, docMeta);
  const docs = docsAll.filter((d) => {
    const dc = d.contract.trim().toLowerCase();
    return dc === key || (key.length >= 4 && dc.includes(key));
  });

  const money = extractMoney(weeks, computed);
  const costs = money.costs.filter((c) => {
    const cc = (c.contractNo || '').trim().toLowerCase();
    const cn = (c.note || '').trim().toLowerCase();
    return cc === key || (key.length >= 4 && (cc.includes(key) || cn.includes(key)));
  });

  const buyerKey = (shipment?.buyer || '').trim().toLowerCase();
  const payments = money.payments.filter((p) => {
    const pp = (p.party || '').trim().toLowerCase();
    const pn = (p.note || '').trim().toLowerCase();
    if (key && (pn.includes(key) || pp.includes(key))) return true;
    if (buyerKey.length >= 4 && (pp.includes(buyerKey) || pn.includes(buyerKey))) return true;
    return false;
  });

  const actionsAll = extractActions(weeks);
  const actions = actionsAll.filter((a) => {
    const hay = `${a.title} ${a.action} ${a.why}`.toLowerCase();
    return key.length >= 3 && hay.includes(key);
  });

  const timeline: ContractTimelineEvent[] = [];
  const weekMap = new Map<string, { weekId: string; weekNo: number; meetingDate: string }>();
  const touchWeek = (w: WeeklyEntry) => {
    if (!weekMap.has(w.id)) {
      weekMap.set(w.id, { weekId: w.id, weekNo: w.weekNo, meetingDate: w.meetingDate });
    }
  };

  for (const w of sorted) {
    const wkDate = parseMeetingIso(w.meetingDate) || w.meetingDate;

    w.lastWeekClue.forEach((c, idx) => {
      if (c.contractNo.trim().toLowerCase() !== key) return;
      touchWeek(w);
      const urgent = isUrgentContractStatus(c.status || '', c.statusDate);
      timeline.push({
        id: `${w.id}:clue:${idx}`,
        weekId: w.id,
        weekNo: w.weekNo,
        date: c.statusDate || wkDate,
        category: 'logistics',
        title: c.entryKind === 'assignment' ? `Assigned to ${c.owner || 'Logistics'}` : 'Clue / upcoming contract',
        detail: [c.status, c.remark, c.buyer ? `Buyer: ${c.buyer}` : ''].filter(Boolean).join(' · '),
        tone: urgent ? 'bad' : 'info',
      });
    });

    w.loadTrain.forEach((t, idx) => {
      if (t.contractNo.trim().toLowerCase() !== key) return;
      touchWeek(w);
      timeline.push({
        id: `${w.id}:train:${idx}`,
        weekId: w.id,
        weekNo: w.weekNo,
        date: t.trainDate || wkDate,
        category: 'logistics',
        title: `Load train scheduled (${t.containers ?? 0} cont)`,
        detail: [t.buyer, t.certNo ? `Cert ${t.certNo}` : ''].filter(Boolean).join(' · '),
        tone: 'info',
      });
    });

    w.shipments.forEach((s, idx) => {
      if (s.contractNo.trim().toLowerCase() !== key) return;
      touchWeek(w);
      timeline.push({
        id: `${w.id}:ship:${idx}`,
        weekId: w.id,
        weekNo: w.weekNo,
        date: s.stageDate || wkDate,
        category: 'logistics',
        title: `Shipment logged (${s.containers ?? 0} cont · ${s.stage || 'loaded'})`,
        detail: [s.buyer, s.owner ? `Owner: ${s.owner}` : '', s.remark].filter(Boolean).join(' · '),
        tone: s.stage === 'paid' ? 'good' : 'info',
      });
    });

    w.vesselsLoaded.forEach((v, idx) => {
      if (v.contract.trim().toLowerCase() !== key) return;
      touchWeek(w);
      timeline.push({
        id: `${w.id}:vload:${idx}`,
        weekId: w.id,
        weekNo: w.weekNo,
        date: v.dateLoaded || wkDate,
        category: 'vessel',
        title: 'Loaded on vessel',
        detail: v.remark || `Recorded in Week ${w.weekNo}`,
        tone: 'good',
      });
    });

    w.vesselsPlanned.forEach((v, idx) => {
      if (v.shipment.trim().toLowerCase() !== key) return;
      touchWeek(w);
      timeline.push({
        id: `${w.id}:vplan:${idx}`,
        weekId: w.id,
        weekNo: w.weekNo,
        date: v.plannedDate || wkDate,
        category: 'vessel',
        title: 'Vessel planned',
        detail: [v.plannedDate ? `Target: ${formatShortDate(v.plannedDate)}` : '', v.remark].filter(Boolean).join(' · '),
        tone: 'warn',
      });
    });

    const docGroups: Array<[keyof DocsWaitingGroup, string]> = [
      ['icoAnnexQuality', 'ICO / Annex / Quality'],
      ['originalBl', 'Original B/L'],
      ['blCorrection', 'B/L correction'],
      ['draftBl', 'Draft B/L'],
    ];
    for (const [g, label] of docGroups) {
      w.docsWaiting[g].forEach((c, idx) => {
        if (c.trim().toLowerCase() !== key) return;
        touchWeek(w);
        timeline.push({
          id: `${w.id}:dw:${g}:${idx}`,
          weekId: w.id,
          weekNo: w.weekNo,
          date: wkDate,
          category: 'docs',
          title: `Waiting: ${label}`,
          detail: `Week ${w.weekNo} documentation queue`,
          tone: g === 'blCorrection' ? 'bad' : 'warn',
        });
      });
    }

    w.docsToSend.forEach((d, idx) => {
      const ref = (d.lastWeekPlan || d.nextWeekPlan || '').trim().toLowerCase();
      if (ref !== key) return;
      touchWeek(w);
      const isDone =
        d.status.toLowerCase() === 'sent' ||
        d.status.toLowerCase() === 'done' ||
        Boolean(d.sentDate.trim());
      timeline.push({
        id: `${w.id}:ds:${idx}`,
        weekId: w.id,
        weekNo: w.weekNo,
        date: d.sentDate || d.doneAt || d.raised || wkDate,
        category: 'docs',
        title: isDone ? 'Documents sent to bank' : `Docs to send: ${d.status || d.type || 'Pending'}`,
        detail: [d.owner ? `Owner: ${d.owner}` : '', d.note].filter(Boolean).join(' · '),
        tone: isDone ? 'good' : 'warn',
      });
    });

    w.costs.forEach((c, idx) => {
      if ((c.contractNo || '').trim().toLowerCase() !== key) return;
      touchWeek(w);
      timeline.push({
        id: `${w.id}:cost:${idx}`,
        weekId: w.id,
        weekNo: w.weekNo,
        date: c.date || wkDate,
        category: 'finance',
        title: `Cost: ${c.category || 'Carrier bill'}`,
        detail: `${c.currency || 'Birr'} ${(c.amount ?? 0).toLocaleString('en-US')}${c.note ? ` · ${c.note}` : ''}`,
        tone: 'neutral',
      });
    });

    w.challenges.forEach((ch, idx) => {
      const hay = `${ch.challenge} ${ch.action} ${ch.why}`.toLowerCase();
      if (key.length < 3 || !hay.includes(key)) return;
      touchWeek(w);
      timeline.push({
        id: `${w.id}:ch:${idx}`,
        weekId: w.id,
        weekNo: w.weekNo,
        date: ch.due || wkDate,
        category: 'action',
        title: ch.challenge,
        detail: `${ch.status === 'Closed' ? 'Closed' : 'Open'} · ${ch.owner || 'Team'}${ch.action ? ` · ${ch.action}` : ''}`,
        tone: ch.status === 'Closed' ? 'good' : ch.escalate ? 'bad' : 'warn',
      });
    });
  }

  timeline.sort((a, b) => {
    const ai = parseAnyDateToIso(a.date) || '0000-00-00';
    const bi = parseAnyDateToIso(b.date) || '0000-00-00';
    return bi.localeCompare(ai) || b.weekNo - a.weekNo;
  });

  const relatedWeeks = [...weekMap.values()].sort((a, b) => b.weekNo - a.weekNo);

  return {
    contractNo: shipment?.contractNo || clean,
    shipment,
    relatedWeeks,
    timeline,
    docs,
    costs,
    payments,
    actions,
  };
}

export interface WeeklyDeltaItem {
  current: number;
  previous: number;
  delta: number;
}

export interface WeeklyDeltaMetrics {
  prevWeekNo: number;
  prevMeetingDate: string;
  containersLoaded: WeeklyDeltaItem;
  docsWaitingCount: WeeklyDeltaItem;
  docsSentCount: WeeklyDeltaItem;
  paidTotal: WeeklyDeltaItem;
  overdueTotal: WeeklyDeltaItem;
  costTotal: WeeklyDeltaItem;
  openActionsCount: WeeklyDeltaItem;
}

export function computeWeeklyDeltas(
  currentSummary: ComputedWeekSummary | null | undefined,
  previousSummary: ComputedWeekSummary | null | undefined
): WeeklyDeltaMetrics | null {
  if (!currentSummary || !previousSummary) return null;
  const pair = (curr: number | null | undefined, prev: number | null | undefined): WeeklyDeltaItem => {
    const c = Number(curr ?? 0);
    const p = Number(prev ?? 0);
    return { current: c, previous: p, delta: c - p };
  };
  return {
    prevWeekNo: previousSummary.week.weekNo,
    prevMeetingDate: previousSummary.week.meetingDate,
    containersLoaded: pair(currentSummary.containersLoaded, previousSummary.containersLoaded),
    docsWaitingCount: pair(currentSummary.docsWaitingCount, previousSummary.docsWaitingCount),
    docsSentCount: pair(currentSummary.docsSentCount, previousSummary.docsSentCount),
    paidTotal: pair(currentSummary.paidTotal, previousSummary.paidTotal),
    overdueTotal: pair(currentSummary.overdueTotal, previousSummary.overdueTotal),
    costTotal: pair(currentSummary.costTotal, previousSummary.costTotal),
    openActionsCount: pair(currentSummary.openActionsCount, previousSummary.openActionsCount),
  };
}

export function formatAgingReminderWhatsApp(params: {
  agingDocs: Array<{ contract: string; type: string; owner: string; days: number }>;
  overduePayments: Array<{ party: string; amount: number; asOf?: string }>;
  agingWaitingPayments: Array<{ party: string; amount: number; days: number }>;
  urgentContracts?: Array<{ contractNo: string; owner: string; status: string }>;
}): string {
  const { agingDocs, overduePayments, agingWaitingPayments, urgentContracts = [] } = params;
  const lines: string[] = [];
  lines.push(`*DAYE BENSA LOGISTICS — AGING & PAYMENT REMINDERS*`);
  lines.push(`Date: ${formatDateWithYear(todayIso())}`);

  if (agingDocs.length > 0) {
    lines.push('');
    lines.push(`*DOCS WAITING 7+ DAYS (${agingDocs.length})*`);
    agingDocs.slice(0, 12).forEach((d) => {
      lines.push(`• ${d.contract} — ${d.type} (*${d.days}d* waiting · ${d.owner || 'Docs'})`);
    });
  }

  if (overduePayments.length > 0) {
    const overdueSum = overduePayments.reduce((s, p) => s + p.amount, 0);
    lines.push('');
    lines.push(`*OVERDUE PAYMENTS (${formatCompactUsd(overdueSum)})*`);
    overduePayments.slice(0, 10).forEach((p) => {
      lines.push(`• ${p.party}: *${formatCompactUsd(p.amount)}*${p.asOf ? ` (as of ${formatShortDate(p.asOf)})` : ''}`);
    });
  }

  if (agingWaitingPayments.length > 0) {
    const waitSum = agingWaitingPayments.reduce((s, p) => s + p.amount, 0);
    lines.push('');
    lines.push(`*WAITING PAYMENTS 7+ DAYS (${formatCompactUsd(waitSum)})*`);
    agingWaitingPayments.slice(0, 10).forEach((p) => {
      lines.push(`• ${p.party}: ${formatCompactUsd(p.amount)} (*${p.days}d* waiting)`);
    });
  }

  if (urgentContracts.length > 0) {
    lines.push('');
    lines.push(`*URGENT ASSIGNED CONTRACTS (${urgentContracts.length})*`);
    urgentContracts.slice(0, 8).forEach((u) => {
      lines.push(`• ${u.contractNo} — ${u.status} (${u.owner})`);
    });
  }

  if (
    agingDocs.length === 0 &&
    overduePayments.length === 0 &&
    agingWaitingPayments.length === 0 &&
    urgentContracts.length === 0
  ) {
    lines.push('');
    lines.push(`All documents and buyer payments are within target windows today.`);
  }

  lines.push('');
  lines.push(`Please update status in DBC Logistics Portal before Monday's meeting.`);
  return lines.join('\n');
}

export interface OfficerScorecard {
  id: string;
  name: string;
  roleTitle: string;
  department: RosterOfficer['department'];
  activeShipments: number;
  completedShipments: number;
  totalShipments: number;
  waitingDocs: number;
  agingDocs: number;
  doneDocs: number;
  openActions: number;
  overdueActions: number;
  closedActions: number;
  completionRatePct: number;
  loadScore: number;
}

export function computeOfficerScorecards(
  weeks: WeeklyEntry[],
  docMeta: Record<string, LocalDocMeta> = {}
): OfficerScorecard[] {
  const today = todayIso();
  const shipments = extractShipments(weeks);
  const docs = extractDocTasks(weeks, docMeta);
  const actions = extractActions(weeks);

  const matchOfficer = (owner: string | undefined, name: string) => {
    const o = (owner || '').trim().toLowerCase();
    const n = name.trim().toLowerCase();
    if (!o) return false;
    if (n.includes('emnet')) return o.includes('emnet') || o.includes('ement');
    return o.includes(n);
  };

  return TEAM_ROSTER.map((person) => {
    const pShips = shipments.filter((s) => matchOfficer(s.owner, person.name));
    const completedShipments = pShips.filter((s) => s.stage === 'sent' || s.stage === 'paid').length;
    const activeShipments = pShips.length - completedShipments;

    const pDocs = docs.filter((d) => matchOfficer(d.owner, person.name));
    const waitingDocs = pDocs.filter((d) => d.status === 'waiting').length;
    const agingDocs = pDocs.filter(
      (d) => d.status === 'waiting' && isIsoDate(d.raised) && dayDiffIso(today, d.raised) >= 7
    ).length;
    const doneDocs = pDocs.filter((d) => d.status === 'done').length;

    const pActions = actions.filter((a) => matchOfficer(a.owner, person.name));
    const openActions = pActions.filter((a) => a.status !== 'Closed').length;
    const overdueActions = pActions.filter(
      (a) => a.status !== 'Closed' && isIsoDate(a.due) && a.due < today
    ).length;
    const closedActions = pActions.filter((a) => a.status === 'Closed').length;

    const totalWork = pShips.length + pDocs.length + pActions.length;
    const doneWork = completedShipments + doneDocs + closedActions;
    const completionRatePct = totalWork > 0 ? Math.round((doneWork / totalWork) * 100) : 100;
    const loadScore = activeShipments + waitingDocs + openActions;

    return {
      id: person.id,
      name: person.name,
      roleTitle: person.roleTitle,
      department: person.department,
      activeShipments,
      completedShipments,
      totalShipments: pShips.length,
      waitingDocs,
      agingDocs,
      doneDocs,
      openActions,
      overdueActions,
      closedActions,
      completionRatePct,
      loadScore,
    };
  });
}

export function formatWeeklyMinutesEmail(params: {
  week: WeeklyEntry;
  monthLabel: string;
  summary: ComputedWeekSummary;
  workspaceName?: string;
}): { subject: string; body: string } {
  const { week, monthLabel, summary, workspaceName } = params;
  const company = workspaceName || 'Daye Bensa Business PLC';
  const subject = `${company} — Week ${week.weekNo} Logistics & Documentation Brief (${week.meetingDate})`;

  const lines: string[] = [];
  lines.push(`Dear Management & Team,`);
  lines.push('');
  lines.push(
    `Please find the Week ${week.weekNo} (${week.weekRange} · ${monthLabel}) Logistics, Documentation & Finance summary from our Monday meeting on ${week.meetingDate}.`
  );
  lines.push('');
  lines.push(`WEEKLY SUMMARY METRICS`);
  lines.push(`----------------------`);
  lines.push(
    `- Containers Loaded: ${summary.containersLoaded ?? 0} / ${summary.planPace.toFixed(1)} weekly pace (${
      summary.pctOfPace !== null ? `${Math.round(summary.pctOfPace)}%` : 'N/A'
    }${summary.status ? ` — ${summary.status}` : ''})`
  );
  lines.push(
    `- Documentation Queue: ${summary.docsWaitingCount ?? 0} waiting | ${summary.docsSentCount ?? 0} sent | ${
      summary.blCorrections ?? 0
    } B/L corrections (Rule of 3)`
  );
  lines.push(
    `- Buyer Payments (USD): Paid ${formatCompactUsd(summary.paidTotal ?? 0)} | Waiting ${formatCompactUsd(
      summary.waitingTotal ?? 0
    )} | Overdue ${formatCompactUsd(summary.overdueTotal ?? 0)}`
  );
  lines.push(`- Open Actions: ${summary.openActionsCount} (${summary.overdueActionsCount} overdue)`);

  const activeShips = week.shipments.filter((s) => s.contractNo.trim());
  if (activeShips.length > 0) {
    lines.push('');
    lines.push(`SHIPMENTS LOGGED (${activeShips.length})`);
    lines.push(`-----------------`);
    activeShips.slice(0, 15).forEach((s) => {
      lines.push(
        `- ${s.contractNo}${s.buyer ? ` (${s.buyer})` : ''}: ${s.containers ?? 0} cont [${s.stage || 'loaded'}] — ${
          s.owner || 'Logistics'
        }`
      );
    });
  }

  const escalations = week.escalations.filter((e) => e.decision.trim());
  if (escalations.length > 0) {
    lines.push('');
    lines.push(`ESCALATIONS FOR MANAGEMENT DECISION`);
    lines.push(`-----------------------------------`);
    escalations.forEach((e) => {
      lines.push(`- ${e.decision}${e.neededBy ? ` (Needed by: ${e.neededBy})` : ''}`);
    });
  }

  const openChallenges = week.challenges.filter((c) => c.challenge.trim() && c.status !== 'Closed');
  if (openChallenges.length > 0) {
    lines.push('');
    lines.push(`KEY CHALLENGES & NEXT ACTIONS (${openChallenges.length})`);
    lines.push(`---------------------------------`);
    openChallenges.slice(0, 10).forEach((c) => {
      lines.push(
        `- ${c.challenge}${c.action ? ` -> ${c.action}` : ''} [${c.owner || 'Team'}${
          c.due ? `, due ${c.due}` : ''
        }]`
      );
    });
  }

  lines.push('');
  lines.push(`Prepared by: ${week.signOff.preparedBy || 'Emnet Girma'}`);
  lines.push(`Next Meeting: ${week.signOff.nextMeeting || 'Next Monday 09:00'}`);
  lines.push('');
  lines.push(`Best regards,`);
  lines.push(`${company} — Export Logistics & Documentation`);

  return { subject, body: lines.join('\n') };
}
