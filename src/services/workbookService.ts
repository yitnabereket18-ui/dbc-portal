import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { User } from 'firebase/auth';
import {
  db,
  getAllowedProfileForEmail,
  handleFirestoreError,
  isAllowedEmail,
  normalizeEmail,
  OperationType,
} from '../firebase';
import {
  DEFAULT_WORKSPACE_ID,
  INITIAL_ACTIVITY,
  INITIAL_COMMENTS,
  INITIAL_MONTHS,
  INITIAL_REVIEWS,
  INITIAL_WEEKS,
  INITIAL_WORKSPACE,
} from '../data/initialWorkbook';
import {
  ActivityLogItem,
  CommentTopicTag,
  LocalDocMeta,
  MonthlyPlan,
  PeriodReview,
  TeamDepartment,
  TeamRoleTitle,
  WeekComment,
  WeeklyEntry,
  WorkspaceConfig,
  WorkspaceInvite,
  WorkspaceMember,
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

export function isSupervisorEmail(email: string | null | undefined): boolean {
  const lower = normalizeEmail(email);
  return lower === 'operations@dayebensacoffee.com' || lower === 'docs@dayebensacoffee.com';
}

export function isCompanyEmail(email: string | null | undefined): boolean {
  return isAllowedEmail(email);
}

export async function ensureWorkspaceAndMembership(
  user: User,
  officerChoice?: { name: string; roleTitle: TeamRoleTitle; department: TeamDepartment }
): Promise<{ hasAccess: boolean; isSupervisor: boolean; reason?: string }> {
  const wsId = DEFAULT_WORKSPACE_ID;
  const wsRef = doc(db, 'workspaces', wsId);
  const emailLower = normalizeEmail(user.email);
  const supervisor = isSupervisorEmail(emailLower);

  if (!isAllowedEmail(emailLower)) {
    return {
      hasAccess: false,
      isSupervisor: false,
      reason: 'Access denied: your email is not authorized for DBC Logistics Portal',
    };
  }

  try {
    // Ensure admin registry doc for supervisor email
    if (supervisor) {
      const adminRef = doc(db, 'admins', user.uid);
      const adminSnap = await getDoc(adminRef);
      if (!adminSnap.exists()) {
        await setDoc(adminRef, {
          uid: user.uid,
          createdAt: serverTimestamp(),
        });
      }
    }

    let wsSnap;
    try {
      wsSnap = await getDoc(wsRef);
    } catch {
      return {
        hasAccess: false,
        isSupervisor: false,
        reason:
          'Unable to connect to Firestore. Verify your Firebase config and Firestore security rules.',
      };
    }

    if (!wsSnap.exists()) {
      // Initialize workspace + seed months, weeks, reviews on first authorized login
      await setDoc(wsRef, {
        name: INITIAL_WORKSPACE.name,
        fiscalYear: INITIAL_WORKSPACE.fiscalYear,
        onTrackThreshold: INITIAL_WORKSPACE.onTrackThreshold,
        atRiskThreshold: INITIAL_WORKSPACE.atRiskThreshold,
        ownerId: user.uid,
        seeded: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      await seedInitialWorkbookData(user.uid);
    } else {
      const data = wsSnap.data();
      if (!data?.seeded) {
        await seedInitialWorkbookData(user.uid);
        await updateDoc(wsRef, { seeded: true, updatedAt: serverTimestamp() });
      }
    }

    // Check/create member profile
    const memberRef = doc(db, 'workspaces', wsId, 'members', user.uid);
    const memberSnap = await getDoc(memberRef);

    if (!memberSnap.exists()) {
      const matched = getAllowedProfileForEmail(emailLower);
      const useChoice = matched?.isSharedAccount && officerChoice;

      const displayName =
        (useChoice ? officerChoice.name : matched?.name) ||
        officerChoice?.name ||
        user.displayName ||
        'Team Member';
      const teamRole: TeamRoleTitle =
        (useChoice ? officerChoice.roleTitle : matched?.roleTitle) ||
        officerChoice?.roleTitle ||
        'Junior Documentation Officer';
      const department: TeamDepartment =
        (useChoice ? officerChoice.department : matched?.department) ||
        officerChoice?.department ||
        'Documentation';

      await setDoc(memberRef, {
        uid: user.uid,
        displayName,
        teamRole,
        department,
        role: supervisor ? 'supervisor' : 'member',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      if (user.email) {
        await setDoc(doc(db, 'workspaces', wsId, 'members', user.uid, 'private', 'contact'), {
          email: user.email,
          updatedAt: serverTimestamp(),
        });
      }
    }

    return { hasAccess: true, isSupervisor: supervisor };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `workspaces/${wsId}`);
  }
}

export async function seedInitialWorkbookData(uid: string): Promise<void> {
  const wsId = DEFAULT_WORKSPACE_ID;

  // Batch 1: 12 months + 6 reviews (18 writes)
  const batch1 = writeBatch(db);
  for (const m of INITIAL_MONTHS) {
    batch1.set(doc(db, 'workspaces', wsId, 'months', m.monthKey), {
      ...m,
      updatedBy: uid,
      updatedAt: serverTimestamp(),
    });
  }
  for (const r of INITIAL_REVIEWS) {
    batch1.set(doc(db, 'workspaces', wsId, 'reviews', r.reviewKey), {
      ...r,
      updatedBy: uid,
      updatedAt: serverTimestamp(),
    });
  }
  await batch1.commit();

  // Batch 2 & 3: 52 weeks (split into two batches of 26)
  const batch2 = writeBatch(db);
  for (const w of INITIAL_WEEKS.slice(0, 26)) {
    const { id: _id, ...rest } = w;
    batch2.set(doc(db, 'workspaces', wsId, 'weeks', w.id), {
      ...rest,
      updatedBy: uid,
      updatedAt: serverTimestamp(),
    });
  }
  await batch2.commit();

  const batch3 = writeBatch(db);
  for (const w of INITIAL_WEEKS.slice(26)) {
    const { id: _id, ...rest } = w;
    batch3.set(doc(db, 'workspaces', wsId, 'weeks', w.id), {
      ...rest,
      updatedBy: uid,
      updatedAt: serverTimestamp(),
    });
  }
  await batch3.commit();
}

export function subscribeWorkbook(
  wsId: string,
  callbacks: {
    onWorkspace: (ws: WorkspaceConfig) => void;
    onMonths: (months: MonthlyPlan[]) => void;
    onWeeks: (weeks: WeeklyEntry[]) => void;
    onReviews: (reviews: PeriodReview[]) => void;
    onMembers: (members: WorkspaceMember[]) => void;
    onInvites: (invites: WorkspaceInvite[]) => void;
  }
): () => void {
  const unsubWs = onSnapshot(
    doc(db, 'workspaces', wsId),
    (snap) => {
      if (snap.exists()) {
        const d = snap.data();
        callbacks.onWorkspace({
          id: snap.id,
          name: d.name,
          fiscalYear: d.fiscalYear,
          onTrackThreshold: d.onTrackThreshold,
          atRiskThreshold: d.atRiskThreshold,
          ownerId: d.ownerId,
          seeded: Boolean(d.seeded),
        });
      }
    },
    (err) => handleFirestoreError(err, OperationType.GET, `workspaces/${wsId}`)
  );

  const unsubMonths = onSnapshot(
    query(collection(db, 'workspaces', wsId, 'months'), limit(20)),
    (snap) => {
      const list: MonthlyPlan[] = snap.docs.map((d) => {
        const data = d.data();
        return {
          monthKey: data.monthKey,
          label: data.label,
          shortLabel: data.shortLabel,
          order: data.order,
          quarter: data.quarter,
          half: data.half,
          planContainers: data.planContainers,
          manualActualContainers: data.manualActualContainers ?? null,
          planSalesUsd: data.planSalesUsd,
          manualActualSalesUsd: data.manualActualSalesUsd ?? null,
          staggerForecasts: data.staggerForecasts || {},
          specialReview: data.specialReview || {
            summary: '',
            keyWins: '',
            bottlenecks: '',
            nextMonthFocus: '',
            preparedBy: '',
            reviewedBy: '',
          },
          updatedBy: data.updatedBy || '',
        };
      });
      if (list.length > 0) callbacks.onMonths(list);
    },
    (err) => handleFirestoreError(err, OperationType.LIST, `workspaces/${wsId}/months`)
  );

  const unsubWeeks = onSnapshot(
    query(collection(db, 'workspaces', wsId, 'weeks'), limit(60)),
    (snap) => {
      const list: WeeklyEntry[] = snap.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          weekNo: data.weekNo,
          monthKey: data.monthKey,
          meetingDate: data.meetingDate,
          weekRange: data.weekRange,
          order: data.order,
          time: data.time || '',
          chair: data.chair || '',
          minuteTaker: data.minuteTaker || '',
          attendees: data.attendees || '',
          absent: data.absent || '',
          planVsActual: data.planVsActual || [],
          discussions: data.discussions || [],
          challenges: data.challenges || [],
          nextWeekPlan: data.nextWeekPlan || [],
          escalations: data.escalations || [],
          horizonNotes: data.horizonNotes || { weeklyNote: '', monthlyNote: '', annualNote: '' },
          signOff: data.signOff || { preparedBy: '', reviewedBy: '', nextMeeting: '' },
          shipments: data.shipments || [],
          loadTrain: data.loadTrain || [],
          lastWeekClue: data.lastWeekClue || [],
          vesselsLoaded: data.vesselsLoaded || [],
          vesselsPlanned: data.vesselsPlanned || [],
          docsWaiting: data.docsWaiting || {
            icoAnnexQuality: [],
            originalBl: [],
            blCorrection: [],
            draftBl: [],
          },
          blCorrectionsRaised: data.blCorrectionsRaised ?? null,
          docsToSend: data.docsToSend || [],
          paymentsPaid: data.paymentsPaid || [],
          paymentsWaiting: data.paymentsWaiting || [],
          paymentsOverdue: data.paymentsOverdue || [],
          costs: data.costs || [],
          staggerWeeklyContainers: data.staggerWeeklyContainers || {},
          staggerWeeklyDocs: data.staggerWeeklyDocs || {},
          updatedBy: data.updatedBy || '',
        };
      });
      if (list.length > 0) callbacks.onWeeks(list);
    },
    (err) => handleFirestoreError(err, OperationType.LIST, `workspaces/${wsId}/weeks`)
  );

  const unsubReviews = onSnapshot(
    query(collection(db, 'workspaces', wsId, 'reviews'), limit(12)),
    (snap) => {
      const list: PeriodReview[] = snap.docs.map((d) => {
        const data = d.data();
        return {
          reviewKey: data.reviewKey,
          label: data.label,
          periodRange: data.periodRange,
          order: data.order,
          summary: data.summary || '',
          highlights: data.highlights || '',
          risks: data.risks || '',
          correctiveActions: data.correctiveActions || '',
          supervisorSignOff: data.supervisorSignOff || '',
          updatedBy: data.updatedBy || '',
        };
      });
      if (list.length > 0) callbacks.onReviews(list);
    },
    (err) => handleFirestoreError(err, OperationType.LIST, `workspaces/${wsId}/reviews`)
  );

  const unsubMembers = onSnapshot(
    query(collection(db, 'workspaces', wsId, 'members'), limit(30)),
    (snap) => {
      const list: WorkspaceMember[] = snap.docs.map((d) => {
        const data = d.data();
        return {
          uid: data.uid,
          displayName: data.displayName,
          teamRole: data.teamRole,
          department: data.department,
          role: data.role,
        };
      });
      callbacks.onMembers(list);
    },
    (err) => handleFirestoreError(err, OperationType.LIST, `workspaces/${wsId}/members`)
  );

  let unsubInvites = () => {};
  unsubInvites = onSnapshot(
    query(collection(db, 'workspaces', wsId, 'invites'), limit(30)),
    (snap) => {
      const list: WorkspaceInvite[] = snap.docs.map((d) => {
        const data = d.data();
        return {
          emailLower: data.emailLower,
          teamMemberName: data.teamMemberName,
          teamRole: data.teamRole,
          invitedBy: data.invitedBy,
        };
      });
      callbacks.onInvites(list);
    },
    () => {
      // Non-admin members only see invites matching their own email; swallow empty list noise
      callbacks.onInvites([]);
    }
  );

  return () => {
    unsubWs();
    unsubMonths();
    unsubWeeks();
    unsubReviews();
    unsubMembers();
    unsubInvites();
  };
}

export async function saveWeeklyEntryCloud(
  wsId: string,
  week: WeeklyEntry,
  uid: string
): Promise<void> {
  const path = `workspaces/${wsId}/weeks/${week.id}`;
  try {
    const { id: _id, ...rest } = week;
    await setDoc(doc(db, 'workspaces', wsId, 'weeks', week.id), {
      ...rest,
      updatedBy: uid,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function saveMonthlyPlanCloud(
  wsId: string,
  month: MonthlyPlan,
  uid: string
): Promise<void> {
  const path = `workspaces/${wsId}/months/${month.monthKey}`;
  try {
    await updateDoc(doc(db, 'workspaces', wsId, 'months', month.monthKey), {
      manualActualContainers: month.manualActualContainers,
      manualActualSalesUsd: month.manualActualSalesUsd,
      staggerForecasts: month.staggerForecasts,
      specialReview: month.specialReview,
      updatedBy: uid,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function savePeriodReviewCloud(
  wsId: string,
  review: PeriodReview,
  uid: string
): Promise<void> {
  const path = `workspaces/${wsId}/reviews/${review.reviewKey}`;
  try {
    await updateDoc(doc(db, 'workspaces', wsId, 'reviews', review.reviewKey), {
      summary: review.summary,
      highlights: review.highlights,
      risks: review.risks,
      correctiveActions: review.correctiveActions,
      supervisorSignOff: review.supervisorSignOff,
      updatedBy: uid,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function saveThresholdsCloud(
  wsId: string,
  onTrackThreshold: number,
  atRiskThreshold: number
): Promise<void> {
  const path = `workspaces/${wsId}`;
  try {
    await updateDoc(doc(db, 'workspaces', wsId), {
      onTrackThreshold,
      atRiskThreshold,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateMyMemberProfileCloud(
  wsId: string,
  uid: string,
  displayName: string,
  teamRole: TeamRoleTitle,
  department: TeamDepartment
): Promise<void> {
  const path = `workspaces/${wsId}/members/${uid}`;
  try {
    await updateDoc(doc(db, 'workspaces', wsId, 'members', uid), {
      displayName,
      teamRole,
      department,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function createInviteCloud(
  wsId: string,
  email: string,
  teamMemberName: string,
  teamRole: string,
  invitedByUid: string
): Promise<void> {
  const emailLower = email.trim().toLowerCase();
  const path = `workspaces/${wsId}/invites/${emailLower}`;
  try {
    await setDoc(doc(db, 'workspaces', wsId, 'invites', emailLower), {
      emailLower,
      teamMemberName: teamMemberName.trim(),
      teamRole,
      invitedBy: invitedByUid,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteInviteCloud(wsId: string, emailLower: string): Promise<void> {
  const path = `workspaces/${wsId}/invites/${emailLower}`;
  try {
    await deleteDoc(doc(db, 'workspaces', wsId, 'invites', emailLower));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function importWorkbookSnapshotToCloud(
  wsId: string,
  snapshot: LocalWorkbookSnapshot,
  uid: string
): Promise<void> {
  const path = `workspaces/${wsId}`;
  try {
    const existingMonthsSnap = await getDocs(query(collection(db, 'workspaces', wsId, 'months'), limit(20)));
    const batch1 = writeBatch(db);
    if (existingMonthsSnap.size >= 0) {
      for (const m of snapshot.months) {
        batch1.set(doc(db, 'workspaces', wsId, 'months', m.monthKey), {
          ...m,
          updatedBy: uid,
          updatedAt: serverTimestamp(),
        });
      }
      for (const r of snapshot.reviews) {
        batch1.set(doc(db, 'workspaces', wsId, 'reviews', r.reviewKey), {
          ...r,
          updatedBy: uid,
          updatedAt: serverTimestamp(),
        });
      }
      await batch1.commit();
    }

    const batch2 = writeBatch(db);
    for (const w of snapshot.weeks.slice(0, 26)) {
      const { id: _id, ...rest } = w;
      batch2.set(doc(db, 'workspaces', wsId, 'weeks', w.id), {
        ...rest,
        updatedBy: uid,
        updatedAt: serverTimestamp(),
      });
    }
    await batch2.commit();

    const batch3 = writeBatch(db);
    for (const w of snapshot.weeks.slice(26)) {
      const { id: _id, ...rest } = w;
      batch3.set(doc(db, 'workspaces', wsId, 'weeks', w.id), {
        ...rest,
        updatedBy: uid,
        updatedAt: serverTimestamp(),
      });
    }
    await batch3.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export function subscribeWeekComments(
  wsId: string,
  onComments: (comments: WeekComment[]) => void
): () => void {
  const q = query(
    collection(db, 'workspaces', wsId, 'comments'),
    orderBy('createdAt', 'asc'),
    limit(150)
  );
  return onSnapshot(
    q,
    (snap) => {
      const list: WeekComment[] = snap.docs.map((d) => {
        const data = d.data();
        const ts = data.createdAt;
        const iso =
          ts instanceof Timestamp
            ? ts.toDate().toISOString()
            : typeof data.createdAt === 'string'
            ? data.createdAt
            : new Date().toISOString();
        return {
          id: d.id,
          weekId: data.weekId,
          authorUid: data.authorUid,
          authorName: data.authorName || 'Team',
          authorRole: data.authorRole || '',
          tag: (data.tag as CommentTopicTag) || 'Bottleneck',
          message: data.message || '',
          resolved: Boolean(data.resolved),
          createdAtIso: iso,
        };
      });
      onComments(list);
    },
    (err) => handleFirestoreError(err, OperationType.LIST, `workspaces/${wsId}/comments`)
  );
}

export async function addWeekCommentCloud(
  wsId: string,
  commentId: string,
  input: {
    weekId: string;
    authorUid: string;
    authorName: string;
    authorRole: string;
    tag: CommentTopicTag;
    message: string;
  }
): Promise<void> {
  const path = `workspaces/${wsId}/comments/${commentId}`;
  try {
    await setDoc(doc(db, 'workspaces', wsId, 'comments', commentId), {
      weekId: input.weekId,
      authorUid: input.authorUid,
      authorName: input.authorName.trim().slice(0, 80),
      authorRole: input.authorRole.trim().slice(0, 80),
      tag: input.tag,
      message: input.message.trim().slice(0, 1000),
      resolved: false,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function toggleCommentResolvedCloud(
  wsId: string,
  commentId: string,
  resolved: boolean
): Promise<void> {
  const path = `workspaces/${wsId}/comments/${commentId}`;
  try {
    await updateDoc(doc(db, 'workspaces', wsId, 'comments', commentId), {
      resolved,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteWeekCommentCloud(
  wsId: string,
  commentId: string
): Promise<void> {
  const path = `workspaces/${wsId}/comments/${commentId}`;
  try {
    await deleteDoc(doc(db, 'workspaces', wsId, 'comments', commentId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
