import { DIRECTOR_PROFILE, TEAM_ROSTER } from '../data/initialWorkbook';
import { getAllowedProfileForEmail } from '../firebase';
import {
  ChallengeCode,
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
  source: 'shipments' | 'clue';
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
  milestones: ShipmentMilestonesMap;
}

export function extractShipments(weeks: WeeklyEntry[]): UnifiedShipmentItem[] {
  const sorted = [...weeks].sort((a, b) => a.order - b.order);
  const vesselContracts = new Set<string>();
  const sentContracts = new Set<string>();

  for (const w of sorted) {
    for (const v of w.vesselsLoaded) {
      if (v.contract.trim()) vesselContracts.add(v.contract.trim().toLowerCase());
    }
    for (const d of w.docsToSend) {
      if (d.sentDate.trim()) sentContracts.add(d.sentDate.trim().toLowerCase());
    }
  }

  const out: UnifiedShipmentItem[] = [];
  const seenShipmentContracts = new Set<string>();

  for (const w of sorted) {
    w.shipments.forEach((s, index) => {
      if (!s.contractNo.trim() && !s.buyer.trim()) return;
      const key = s.contractNo.trim().toLowerCase();
      if (key) seenShipmentContracts.add(key);

      let stage: ShipmentStage = s.stage || ((s.containers ?? 0) > 0 ? 'loaded' : 'clue');
      if (!s.stage && key) {
        if (sentContracts.has(key)) stage = 'sent';
        else if (vesselContracts.has(key)) stage = 'vessel';
      }

      out.push({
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
  }

  for (const w of sorted) {
    w.lastWeekClue.forEach((c, index) => {
      if (!c.contractNo.trim() && !c.buyer.trim()) return;
      const key = c.contractNo.trim().toLowerCase();
      if (key && seenShipmentContracts.has(key)) return;
      out.push({
        uid: `${w.id}:clue:${index}`,
        weekId: w.id,
        weekNo: w.weekNo,
        meetingDate: w.meetingDate,
        source: 'clue',
        index,
        contractNo: c.contractNo,
        buyer: c.buyer,
        certNo: c.certNo,
        containers: null,
        stage: 'clue',
        stageDate: '',
        vesselPlan: '',
        owner: c.owner || 'Chaltu',
        remark: c.remark || '',
        milestones: {},
      });
    });
  }

  return out;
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
