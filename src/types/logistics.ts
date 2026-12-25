export type TeamDepartment = 'Management' | 'Supervisor' | 'Logistics' | 'Documentation';

export type TeamRoleTitle =
  | 'Coffee Director'
  | 'Logistics & Documentation Supervisor'
  | 'Senior Logistics'
  | 'Junior Logistics'
  | 'Senior Documentation'
  | 'Junior Documentation Officer';

export interface RosterOfficer {
  id: string;
  name: string;
  roleTitle: TeamRoleTitle;
  department: TeamDepartment;
  email?: string;
  focus: string;
  hue?: number;
}

export interface WorkspaceConfig {
  id: string;
  name: string;
  fiscalYear: string;
  onTrackThreshold: number;
  atRiskThreshold: number;
  ownerId: string;
  seeded: boolean;
  customBanks?: string[];
  customLogisticsStatuses?: string[];
}

export interface AuditTrailEntry {
  at: string;
  who: string;
  summary: string;
}

export interface WorkspaceMember {
  uid: string;
  displayName: string;
  teamRole: TeamRoleTitle;
  department: TeamDepartment;
  role: 'supervisor' | 'member';
}

export interface WorkspaceInvite {
  emailLower: string;
  teamMemberName: string;
  teamRole: string;
  invitedBy: string;
}

export interface MonthlySpecialReview {
  summary: string;
  keyWins: string;
  bottlenecks: string;
  nextMonthFocus: string;
  preparedBy: string;
  reviewedBy: string;
}

export interface MonthlyPlan {
  monthKey: string;
  label: string;
  shortLabel: string;
  order: number;
  quarter: 'Q1' | 'Q2' | 'Q3' | 'Q4';
  half: 'H1' | 'H2';
  planContainers: number;
  manualActualContainers: number | null;
  planSalesUsd: number;
  manualActualSalesUsd: number | null;
  staggerForecasts: Record<string, number | null>;
  specialReview: MonthlySpecialReview;
  updatedBy: string;
}

export interface PlanVsActualRow {
  item: string;
  done: 'Y' | 'Partly' | 'N' | '';
  rootCause: string;
  shiftedTo: string;
  owner: string;
}

export interface DiscussionRow {
  point: string;
  decision: string;
  owner: string;
  due: string;
}

export type ChallengeCode = 'BL' | 'DOC' | 'BNK' | 'SHP' | 'CUS' | 'INT' | 'EXT' | '';

export interface ChallengeRow {
  challenge: string;
  code: ChallengeCode;
  why: string;
  action: string;
  owner: string;
  due: string;
  status: 'Open' | 'Closed' | '';
  escalate?: boolean;
  closedAt?: string;
}

export interface NextWeekPlanRow {
  activity: string;
  targetDate: string;
  supportNeeded: string;
  owner: string;
  risk: 'H' | 'M' | 'L' | '';
}

export interface EscalationRow {
  decision: string;
  owner: string;
  neededBy: string;
}

export type ShipmentStage = 'clue' | 'loaded' | 'vessel' | 'sent' | 'paid';

export interface ShipmentMilestoneDates {
  est?: string;
  actual?: string;
}

export type ShipmentMilestonesMap = Partial<Record<ShipmentStage, ShipmentMilestoneDates>>;

export interface ShipmentRow {
  contractNo: string;
  buyer: string;
  certNo: string;
  containers: number | null;
  remark: string;
  stage?: ShipmentStage;
  stageDate?: string;
  vesselPlan?: string;
  owner?: string;
  milestones?: ShipmentMilestonesMap;
}

export interface LoadTrainRow {
  contractNo: string;
  buyer: string;
  certNo: string;
  containers: number | null;
  trainDate: string;
}

export interface ClueRow {
  contractNo: string;
  buyer: string;
  certNo: string;
  remark: string;
  owner?: string;
  entryKind?: 'clue' | 'assignment';
  status?: string;
  statusDate?: string;
}

export interface VesselLoadedRow {
  contract: string;
  dateLoaded: string;
  remark: string;
}

export interface VesselPlannedRow {
  shipment: string;
  plannedDate: string;
  remark: string;
}

export interface DocsWaitingGroup {
  icoAnnexQuality: string[];
  originalBl: string[];
  blCorrection: string[];
  draftBl: string[];
}

export interface DocsToSendRow {
  lastWeekPlan: string;
  sentDate: string;
  nextWeekPlan: string;
  status: string;
  type?: string;
  owner?: string;
  raised?: string;
  note?: string;
  doneAt?: string;
}

export interface PaymentEntry {
  amount: number | null;
  bankOrBuyer: string;
  asOf?: string;
  note?: string;
}

export interface CostEntry {
  date: string;
  contractNo: string;
  category: string;
  amount: number | null;
  currency: string;
  note?: string;
}

export interface WeeklyEntry {
  id: string;
  weekNo: number;
  monthKey: string;
  meetingDate: string;
  weekRange: string;
  order: number;
  time: string;
  chair: string;
  minuteTaker: string;
  attendees: string;
  absent: string;
  planVsActual: PlanVsActualRow[];
  discussions: DiscussionRow[];
  challenges: ChallengeRow[];
  nextWeekPlan: NextWeekPlanRow[];
  escalations: EscalationRow[];
  horizonNotes: {
    weeklyNote: string;
    monthlyNote: string;
    annualNote: string;
  };
  signOff: {
    preparedBy: string;
    reviewedBy: string;
    nextMeeting: string;
  };
  shipments: ShipmentRow[];
  loadTrain: LoadTrainRow[];
  lastWeekClue: ClueRow[];
  vesselsLoaded: VesselLoadedRow[];
  vesselsPlanned: VesselPlannedRow[];
  docsWaiting: DocsWaitingGroup;
  blCorrectionsRaised: number | null;
  docsToSend: DocsToSendRow[];
  paymentsPaid: PaymentEntry[];
  paymentsWaiting: PaymentEntry[];
  paymentsOverdue: PaymentEntry[];
  costs: CostEntry[];
  staggerWeeklyContainers: Record<string, number | null>;
  staggerWeeklyDocs: Record<string, number | null>;
  auditTrail?: AuditTrailEntry[];
  updatedBy: string;
}

export interface PeriodReview {
  reviewKey: 'Q1' | 'Q2' | 'H1' | 'Q3' | 'Q4' | 'H2';
  label: string;
  periodRange: string;
  order: number;
  summary: string;
  highlights: string;
  risks: string;
  correctiveActions: string;
  supervisorSignOff: string;
  updatedBy: string;
}

export type HealthStatus = 'ON TRACK' | 'AT RISK' | 'BEHIND' | 'IN PROGRESS' | '';

export interface ComputedMonthRow {
  plan: MonthlyPlan;
  weeklyContainers: number | null;
  actualUsed: number | null;
  attainedPct: number | null;
  status: HealthStatus;
  salesActual: number | null;
  salesPct: number | null;
  salesStatus: HealthStatus;
  docsSent: number | null;
  blCorrections: number | null;
  cumulativePlan: number;
  cumulativeActual: number | null;
  cumulativePct: number | null;
  mondaysCount: number;
  weeklyPace: number;
}

export interface ComputedPeriodRollup {
  key: 'Q1' | 'Q2' | 'Q3' | 'Q4' | 'H1' | 'H2' | 'Year';
  label: string;
  plan: number;
  actual: number | null;
  pct: number | null;
  status: HealthStatus;
  lastMonth: string;
}

export interface ComputedWeekSummary {
  week: WeeklyEntry;
  monthLabel: string;
  planPace: number;
  containersLoaded: number | null;
  pctOfPace: number | null;
  status: HealthStatus;
  docsSentCount: number | null;
  docsWaitingCount: number | null;
  blCorrections: number | null;
  paidTotal: number | null;
  waitingTotal: number | null;
  overdueTotal: number | null;
  costTotal: number | null;
  openActionsCount: number;
  overdueActionsCount: number;
  keyIssue: string;
  keyAction: string;
}

export type NavTab =
  | 'home'
  | 'director'
  | 'shipments'
  | 'documents'
  | 'money'
  | 'actions'
  | 'meetings'
  | 'plan'
  | 'team';

export type CommentTopicTag =
  | 'Bottleneck'
  | 'B/L & Docs'
  | 'Bank & Pay'
  | 'Vessel'
  | 'Decision';

export interface WeekComment {
  id: string;
  weekId: string;
  authorUid: string;
  authorName: string;
  authorRole: string;
  tag: CommentTopicTag;
  message: string;
  resolved: boolean;
  createdAtIso: string;
}

export interface ActivityLogItem {
  id: string;
  who: string;
  text: string;
  at: number;
}

export interface LocalDocMeta {
  owner?: string;
  raised?: string;
  note?: string;
  doneAt?: string;
}
