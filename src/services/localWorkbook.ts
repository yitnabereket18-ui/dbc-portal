import {
  INITIAL_ACTIVITY,
  INITIAL_COMMENTS,
  INITIAL_MONTHS,
  INITIAL_REVIEWS,
  INITIAL_WEEKS,
  INITIAL_WORKSPACE,
} from '../data/initialWorkbook';
import type {
  ActivityLogItem,
  LocalDocMeta,
  MonthlyPlan,
  PeriodReview,
  WeekComment,
  WeeklyEntry,
  WorkspaceConfig,
} from '../types/logistics';

const LOCAL_STORAGE_KEY = 'daye_bensa_logistics_local_v1';
const LOCAL_SYNC_FLAG_KEY = 'daye_bensa_data_sync_v3';

export interface LocalWorkbookSnapshot {
  workspace: WorkspaceConfig;
  months: MonthlyPlan[];
  weeks: WeeklyEntry[];
  reviews: PeriodReview[];
  comments?: WeekComment[];
  activity?: ActivityLogItem[];
  docMeta?: Record<string, LocalDocMeta>;
  activeOfficerName: string;
  savedAt: string;
}

export function loadLocalWorkbook(): LocalWorkbookSnapshot {
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as LocalWorkbookSnapshot;
      if (parsed?.months?.length && parsed?.weeks?.length && parsed?.reviews?.length) {
        let migrated: LocalWorkbookSnapshot = {
          ...parsed,
          comments: Array.isArray(parsed.comments) ? parsed.comments : INITIAL_COMMENTS,
          activity: Array.isArray(parsed.activity) ? parsed.activity : INITIAL_ACTIVITY,
          docMeta: parsed.docMeta || {},
        };

        if (!localStorage.getItem(LOCAL_SYNC_FLAG_KEY)) {
          const initialMonthMap = new Map(INITIAL_MONTHS.map((m) => [m.monthKey, m]));
          const initialReviewMap = new Map(INITIAL_REVIEWS.map((r) => [r.reviewKey, r]));
          const syncKeys = new Set(['jul-26', 'aug-26', 'sep-26', 'oct-26', 'nov-26']);

          const normalizedOfficer =
            migrated.activeOfficerName === 'Ement' ? 'Emnet Girma' : migrated.activeOfficerName;

          migrated = {
            ...migrated,
            activeOfficerName: normalizedOfficer,
            workspace: {
              ...migrated.workspace,
              fiscalYear: INITIAL_WORKSPACE.fiscalYear,
            },
            months: migrated.months.map((m) => {
              const seed = initialMonthMap.get(m.monthKey);
              if (!seed || !syncKeys.has(m.monthKey)) return m;
              return {
                ...m,
                manualActualContainers: seed.manualActualContainers,
                manualActualSalesUsd: seed.manualActualSalesUsd,
                specialReview:
                  m.monthKey === 'nov-26' ? seed.specialReview : m.specialReview,
              };
            }),
            weeks: migrated.weeks.some((w) => w.id === 'wk-26')
              ? migrated.weeks
              : [
                  ...migrated.weeks,
                  ...INITIAL_WEEKS.filter((w) => w.id === 'wk-26'),
                ],
            reviews: migrated.reviews.map((r) => {
              const seed = initialReviewMap.get(r.reviewKey);
              if (!seed) return r;
              return {
                ...r,
                periodRange: seed.periodRange,
                summary:
                  (r.reviewKey === 'Q2' || r.reviewKey === 'H1') &&
                  r.summary.includes('November logged 4')
                    ? seed.summary
                    : r.summary,
              };
            }),
          };
          localStorage.setItem(LOCAL_SYNC_FLAG_KEY, '1');
        }

        return migrated;
      }
    }
  } catch {
    // ignore storage errors
  }
  return {
    workspace: INITIAL_WORKSPACE,
    months: INITIAL_MONTHS,
    weeks: INITIAL_WEEKS,
    reviews: INITIAL_REVIEWS,
    comments: INITIAL_COMMENTS,
    activity: INITIAL_ACTIVITY,
    docMeta: {},
    activeOfficerName: 'Emnet Girma',
    savedAt: new Date().toISOString(),
  };
}

export function saveLocalWorkbook(snapshot: LocalWorkbookSnapshot): void {
  try {
    localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(snapshot));
  } catch {
    // ignore storage quota issues
  }
}
