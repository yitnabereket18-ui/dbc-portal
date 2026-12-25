import React, { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  Bell,
  Box,
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronDown,
  Coins,
  Crown,
  Download,
  FileSpreadsheet,
  FileText,
  HelpCircle,
  Home as HomeIcon,
  LogIn,
  LogOut,
  Menu,
  Moon,
  Palette,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  Sun,
  Users,
  X,
} from 'lucide-react';
import { onAuthStateChanged, signInWithPopup, signOut, User } from 'firebase/auth';
import {
  auth,
  getAllowedProfileForEmail,
  googleProvider,
  isAllowedEmail,
  isFirebaseConfigured,
  normalizeEmail,
} from './firebase';
import {
  DEFAULT_WORKSPACE_ID,
  DIRECTOR_PROFILE,
  INITIAL_ACTIVITY,
  INITIAL_COMMENTS,
  INITIAL_MONTHS,
  INITIAL_REVIEWS,
  INITIAL_WEEKS,
  INITIAL_WORKSPACE,
  TEAM_ROSTER,
} from './data/initialWorkbook';
import {
  ActivityLogItem,
  CommentTopicTag,
  LocalDocMeta,
  MonthlyPlan,
  NavTab,
  PeriodReview,
  RosterOfficer,
  WeekComment,
  WeeklyEntry,
  WorkspaceConfig,
  WorkspaceInvite,
  WorkspaceMember,
} from './types/logistics';
import {
  computeDashboard,
  exportStandaloneHtmlReport,
} from './utils/calculations';
import {
  ALL_PARTICIPANTS,
  appendAuditEntry,
  computePortalAlerts,
  dayDiffIso,
  exportShipmentsCsv,
  extractActions,
  extractDocTasks,
  extractShipments,
  findOfficer,
  findOfficerByEmail,
  isIsoDate,
  loadCustomBanks,
  loadCustomLogisticsStatuses,
  mergeUniqueStrings,
  parseMeetingIso,
  saveCustomBank,
  saveCustomLogisticsStatus,
  syncEscalationActions,
  todayIso,
} from './utils/portalHelpers';
import {
  loadLocalWorkbook,
  saveLocalWorkbook,
  type LocalWorkbookSnapshot,
} from './services/localWorkbook';
import { ErrorBoundary } from './components/ErrorBoundary';
import { BrandLogo } from './components/BrandLogo';
import { ContractDetailDrawer } from './components/ContractDetailDrawer';
import { GlobalContractSearch } from './components/GlobalContractSearch';
import { ModalDialog, OfficerAvatar } from './components/PortalPrimitives';

const DirectorSummaryView = lazy(() =>
  import('./components/DirectorSummaryView').then((m) => ({ default: m.DirectorSummaryView }))
);
const HomeView = lazy(() =>
  import('./components/HomeView').then((m) => ({ default: m.HomeView }))
);
const ShipmentsView = lazy(() =>
  import('./components/ShipmentsView').then((m) => ({ default: m.ShipmentsView }))
);
const DocumentsView = lazy(() =>
  import('./components/DocumentsView').then((m) => ({ default: m.DocumentsView }))
);
const MoneyView = lazy(() =>
  import('./components/MoneyView').then((m) => ({ default: m.MoneyView }))
);
const ActionsView = lazy(() =>
  import('./components/ActionsView').then((m) => ({ default: m.ActionsView }))
);
const MeetingsView = lazy(() =>
  import('./components/MeetingsView').then((m) => ({ default: m.MeetingsView }))
);
const PlanTargetsView = lazy(() =>
  import('./components/PlanTargetsView').then((m) => ({ default: m.PlanTargetsView }))
);
const TeamGuideView = lazy(() =>
  import('./components/TeamGuideView').then((m) => ({ default: m.TeamGuideView }))
);
import {
  applyThemeToDocument,
  ColorThemeId,
  loadThemePreferences,
  saveThemePreferences,
  THEME_OPTIONS,
  ThemePreferences,
} from './utils/theme';

function getInitialNavFromUrl(): { tab: NavTab; weekId: string; openEditor: boolean } {
  try {
    const params = new URLSearchParams(window.location.search);
    const view = params.get('view');
    const week = params.get('week');
    if (view === 'director') {
      return { tab: 'director', weekId: week || 'wk-50', openEditor: false };
    }
    if (week) {
      return { tab: 'meetings', weekId: week, openEditor: true };
    }
    return { tab: 'home', weekId: 'wk-50', openEditor: false };
  } catch {
    return { tab: 'home', weekId: 'wk-50', openEditor: false };
  }
}

const NAV_LABELS: Record<NavTab, string> = {
  director: 'Director View (Kirubel)',
  home: 'Home',
  shipments: 'Shipments',
  documents: 'Documents',
  money: 'Money',
  actions: 'Actions',
  meetings: 'Meetings',
  plan: 'Plan & targets',
  team: 'Team',
};

type QuickAddTarget = 'ship' | 'doc' | 'act' | 'pay' | 'cost' | null;

function AppShell() {
  const initialUrl = useMemo(() => getInitialNavFromUrl(), []);
  const initialLocal = useMemo(() => loadLocalWorkbook(), []);

  const [activeTab, setActiveTab] = useState<NavTab>(initialUrl.tab);
  const [selectedWeekId, setSelectedWeekId] = useState<string>(initialUrl.weekId);
  const [meetingEditorOpen, setMeetingEditorOpen] = useState<boolean>(initialUrl.openEditor);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [workspace, setWorkspace] = useState<WorkspaceConfig>(
    initialLocal.workspace || INITIAL_WORKSPACE
  );
  const [months, setMonths] = useState<MonthlyPlan[]>(
    initialLocal.months || INITIAL_MONTHS
  );
  const [weeks, setWeeks] = useState<WeeklyEntry[]>(
    initialLocal.weeks || INITIAL_WEEKS
  );
  const [reviews, setReviews] = useState<PeriodReview[]>(
    initialLocal.reviews || INITIAL_REVIEWS
  );
  const [comments, setComments] = useState<WeekComment[]>(
    initialLocal.comments || INITIAL_COMMENTS
  );
  const [activity, setActivity] = useState<ActivityLogItem[]>(
    initialLocal.activity || INITIAL_ACTIVITY
  );
  const [docMeta, setDocMeta] = useState<Record<string, LocalDocMeta>>(
    initialLocal.docMeta || {}
  );
  const [activeOfficerName, setActiveOfficerName] = useState<string>(
    initialLocal.activeOfficerName || 'Emnet Girma'
  );

  // Topbar popovers & global modals
  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [alertsOpen, setAlertsOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [themeMenuOpen, setThemeMenuOpen] = useState(false);
  const [quickAddTarget, setQuickAddTarget] = useState<QuickAddTarget>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [globalSearchOpen, setGlobalSearchOpen] = useState(false);
  const [contractDrawerNo, setContractDrawerNo] = useState<string | null>(null);
  const [themePrefs, setThemePrefs] = useState<ThemePreferences>(() => loadThemePreferences());
  const topbarRef = useRef<HTMLDivElement | null>(null);

  // Preview host check — strictly limited to local dev & AI Studio *.run.app preview
  const isPreviewHost =
    typeof window !== 'undefined' &&
    (window.location.hostname === 'localhost' ||
      window.location.hostname === '127.0.0.1' ||
      window.location.hostname.endsWith('.run.app'));

  // Firebase Auth + Cloud Sync State
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [authChecking, setAuthChecking] = useState(true);
  const [previewMode, setPreviewMode] = useState(false);
  const [authError, setAuthError] = useState('');
  const [isCloudMode, setIsCloudMode] = useState(false);
  const [isSupervisor, setIsSupervisor] = useState(false);
  const [cloudBanner, setCloudBanner] = useState('');
  const [dismissedEscalationKey, setDismissedEscalationKey] = useState('');
  const [authBusy, setAuthBusy] = useState(false);
  const [members, setMembers] = useState<WorkspaceMember[]>([]);
  const [invites, setInvites] = useState<WorkspaceInvite[]>([]);

  const activeOfficer = useMemo(
    () => findOfficer(activeOfficerName) || TEAM_ROSTER[0],
    [activeOfficerName]
  );

  const isDirectorLocked = normalizeEmail(authUser?.email) === 'kirubel@dayebensacoffee.com';
  const effectiveTab: NavTab = isDirectorLocked ? 'director' : activeTab;

  // Persist local PC snapshot whenever core state changes
  useEffect(() => {
    saveLocalWorkbook({
      workspace,
      months,
      weeks,
      reviews,
      comments,
      activity,
      docMeta,
      activeOfficerName,
      savedAt: new Date().toISOString(),
    });
  }, [workspace, months, weeks, reviews, comments, activity, docMeta, activeOfficerName]);

  // Apply & persist theme preferences
  useEffect(() => {
    applyThemeToDocument(themePrefs);
    saveThemePreferences(themePrefs);
  }, [themePrefs]);

  // Close topbar popovers on outside click or Escape
  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (topbarRef.current && !topbarRef.current.contains(e.target as Node)) {
        setQuickAddOpen(false);
        setAlertsOpen(false);
        setUserMenuOpen(false);
        setThemeMenuOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        if (!isDirectorLocked) {
          e.preventDefault();
          setGlobalSearchOpen((v) => !v);
          setQuickAddOpen(false);
          setAlertsOpen(false);
          setUserMenuOpen(false);
          setThemeMenuOpen(false);
        }
        return;
      }
      if (e.key === 'Escape') {
        setQuickAddOpen(false);
        setAlertsOpen(false);
        setUserMenuOpen(false);
        setThemeMenuOpen(false);
        setPickerOpen(false);
        setHelpOpen(false);
        setGlobalSearchOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [isDirectorLocked]);

  // Listen to Firebase Auth state (Firestore is lazy-loaded ONLY after authorized sign-in)
  useEffect(() => {
    let unsubFirestore: (() => void) | null = null;
    let unsubComments: (() => void) | null = null;
    let activeSession = true;

    let unsubAuth: () => void = () => {};
    try {
      unsubAuth = onAuthStateChanged(auth, async (user) => {
        if (unsubFirestore) {
          unsubFirestore();
          unsubFirestore = null;
        }
        if (unsubComments) {
          unsubComments();
          unsubComments = null;
        }

        if (!user) {
          setAuthUser(null);
          setIsCloudMode(false);
          setIsSupervisor(false);
          setMembers([]);
          setInvites([]);
          setAuthChecking(false);
          return;
        }

        const emailLower = normalizeEmail(user.email);
        if (!isAllowedEmail(emailLower)) {
          try {
            await signOut(auth);
          } catch {
            // ignore signOut failure
          }
          setAuthUser(null);
          setIsCloudMode(false);
          setIsSupervisor(false);
          setMembers([]);
          setInvites([]);
          setAuthError('Access denied: your email is not authorized for DBC Logistics Portal');
          setAuthChecking(false);
          return;
        }

        setAuthError('');
        setAuthUser(user);
        setPreviewMode(false);
        setAuthChecking(false);

        const emailProfile = getAllowedProfileForEmail(emailLower);
        const emailOfficer = findOfficerByEmail(emailLower);
        if (emailOfficer) {
          setActiveOfficerName(emailOfficer.name);
          if (emailOfficer.id === 'kirubel') {
            setActiveTab('director');
          }
        } else if (
          emailProfile?.isSharedAccount &&
          ['ement', 'emnet girma', 'kirubel', 'rhobot'].includes(
            activeOfficerName.trim().toLowerCase()
          )
        ) {
          setActiveOfficerName('Bontu');
        }

        const officer = emailOfficer || findOfficer(activeOfficerName) || TEAM_ROSTER[0];
        const cloud = await import('./services/workbookService');
        if (!activeSession) return;

        const access = await cloud.ensureWorkspaceAndMembership(user, {
          name: officer.name,
          roleTitle: officer.roleTitle,
          department: officer.department,
        });
        if (!activeSession) return;

        if (!access.hasAccess) {
          setIsCloudMode(false);
          setIsSupervisor(false);
          setCloudBanner(access.reason || 'Cloud sync unavailable.');
          return;
        }

        setCloudBanner('');
        setIsCloudMode(true);
        setIsSupervisor(access.isSupervisor);

        unsubFirestore = cloud.subscribeWorkbook(DEFAULT_WORKSPACE_ID, {
          onWorkspace: (ws) => setWorkspace(ws),
          onMonths: (ms) => setMonths(ms),
          onWeeks: (ws) => setWeeks(ws),
          onReviews: (rs) => setReviews(rs),
          onMembers: (mList) => setMembers(mList),
          onInvites: (iList) => setInvites(iList),
        });

        unsubComments = cloud.subscribeWeekComments(DEFAULT_WORKSPACE_ID, (list) => {
          setComments(list);
        });
      });
    } catch {
      setAuthChecking(false);
    }

    return () => {
      activeSession = false;
      unsubAuth();
      if (unsubFirestore) unsubFirestore();
      if (unsubComments) unsubComments();
    };
  }, []);

  const computed = useMemo(
    () => computeDashboard(workspace, months, weeks),
    [workspace, months, weeks]
  );

  // Live sidebar & header counters
  const docsWaitingCount = useMemo(
    () => extractDocTasks(weeks, docMeta).filter((d) => d.status === 'waiting').length,
    [weeks, docMeta]
  );

  const actionsStats = useMemo(() => {
    const today = todayIso();
    const open = extractActions(weeks).filter((a) => a.status !== 'Closed');
    const overdue = open.filter((a) => isIsoDate(a.due) && a.due < today).length;
    return { openCount: open.length, overdueCount: overdue };
  }, [weeks]);

  const portalAlerts = useMemo(
    () => computePortalAlerts(weeks, computed, docMeta),
    [weeks, computed, docMeta]
  );

  const customBanks = useMemo(
    () => mergeUniqueStrings(workspace.customBanks, loadCustomBanks()),
    [workspace.customBanks]
  );

  const customLogisticsStatuses = useMemo(
    () => mergeUniqueStrings(workspace.customLogisticsStatuses, loadCustomLogisticsStatuses()),
    [workspace.customLogisticsStatuses]
  );

  // Automatic Rule of 3 & urgent contract escalation detection across active weeks
  const activeEscalationStatus = useMemo(() => {
    const activeWeeks = [...weeks].sort((a, b) => b.order - a.order);
    const ruleOf3Weeks: Array<{ week: WeeklyEntry; count: number; pending: number }> = [];
    const urgentContracts: Array<{ weekId: string; weekNo: number; contractNo: string; status: string }> = [];
    let pendingCount = 0;
    const seenContracts = new Set<string>();

    for (const w of activeWeeks) {
      const check = syncEscalationActions(w, activeOfficerName);
      if (check.ruleOf3Triggered) {
        ruleOf3Weeks.push({
          week: w,
          count: check.ruleOf3Count,
          pending: check.ruleOf3HasAction ? 0 : 1,
        });
      }
      for (const u of check.urgentAssignments) {
        const key = u.contractNo.trim().toLowerCase();
        if (!seenContracts.has(key)) {
          seenContracts.add(key);
          urgentContracts.push({
            weekId: w.id,
            weekNo: w.weekNo,
            contractNo: u.contractNo,
            status: u.status,
          });
        }
      }
      pendingCount += check.addedLabels.length;
    }

    const key = [
      ...ruleOf3Weeks.map((r) => `${r.week.id}:r3:${r.count}`),
      ...urgentContracts.map((u) => `${u.weekId}:${u.contractNo}:${u.status}`),
    ].join('|');

    return {
      hasAny: ruleOf3Weeks.length > 0 || urgentContracts.length > 0,
      ruleOf3Weeks,
      urgentContracts,
      pendingCount,
      key,
    };
  }, [weeks, activeOfficerName]);

  const nextMeetingInfo = useMemo(() => {
    const today = todayIso();
    const sorted = [...weeks].sort((a, b) => a.order - b.order);
    const upcoming = sorted.find((w) => {
      const iso = parseMeetingIso(w.meetingDate);
      return iso !== null && iso >= today;
    });
    const target = upcoming || computed.latestActiveWeek?.week || sorted[sorted.length - 1];
    if (!target) return null;
    const iso = parseMeetingIso(target.meetingDate);
    let countdown = 'Upcoming';
    if (iso) {
      const diff = dayDiffIso(iso, today);
      if (diff === 0) countdown = 'today';
      else if (diff === 1) countdown = 'tomorrow';
      else if (diff > 1) countdown = `in ${diff} days`;
      else countdown = 'latest week';
    }
    return { week: target, countdown };
  }, [weeks, computed.latestActiveWeek]);

  const logActivity = (text: string) => {
    const entry: ActivityLogItem = {
      id: `act-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      at: Date.now(),
      who: activeOfficerName,
      text,
    };
    setActivity((prev) => [entry, ...prev].slice(0, 40));
  };

  const handleSaveDocMeta = (key: string, meta: LocalDocMeta) => {
    setDocMeta((prev) => ({ ...prev, [key]: meta }));
  };

  const handleGoogleSignIn = async () => {
    setAuthBusy(true);
    setAuthError('');
    setCloudBanner('');

    if (!isFirebaseConfigured) {
      setAuthError(
        'Firebase config placeholders are active in src/firebase.ts. Replace YOUR_API_KEY, YOUR_AUTH_DOMAIN, YOUR_PROJECT_ID, YOUR_STORAGE_BUCKET, YOUR_MESSAGING_SENDER_ID, and YOUR_APP_ID with your Firebase Web App credentials.'
      );
      setAuthBusy(false);
      return;
    }

    try {
      const result = await signInWithPopup(auth, googleProvider);
      if (!isAllowedEmail(result.user?.email)) {
        await signOut(auth);
        setAuthUser(null);
        setIsCloudMode(false);
        setIsSupervisor(false);
        setAuthError('Access denied: your email is not authorized for DBC Logistics Portal');
      } else {
        setUserMenuOpen(false);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('popup-closed-by-user')) {
        setAuthError('Sign-in popup was closed. Please click Sign in with Google to continue.');
      } else {
        setAuthError('Google sign-in could not be completed. Please try again.');
      }
    } finally {
      setAuthBusy(false);
    }
  };

  const handleSignOut = async () => {
    if (authUser) {
      await signOut(auth);
    }
    setAuthUser(null);
    setPreviewMode(false);
    setIsCloudMode(false);
    setIsSupervisor(false);
    setUserMenuOpen(false);
  };

  const handleOpenWeek = (weekId: string) => {
    setSelectedWeekId(weekId);
    setMeetingEditorOpen(true);
    setActiveTab('meetings');
    setMobileMenuOpen(false);
  };

  const handleSaveWeek = async (updatedWeek: WeeklyEntry, auditSummary?: string) => {
    // Always enforce automatic escalation to Actions on Rule of 3 or urgent assigned contracts
    const esc = syncEscalationActions(updatedWeek, activeOfficerName);
    const escalatedWeek = esc.addedLabels.length > 0 ? esc.nextWeek : updatedWeek;

    const prevWeek = weeks.find((w) => w.id === escalatedWeek.id);
    const callerUpdatedTrail =
      (escalatedWeek.auditTrail?.[0]?.at || '') !== (prevWeek?.auditTrail?.[0]?.at || '');
    const autoNote =
      esc.addedLabels.length > 0
        ? ` + auto-added to Actions: ${esc.addedLabels.join(', ')}`
        : '';
    const nextTrail = auditSummary
      ? appendAuditEntry(
          escalatedWeek.auditTrail ?? prevWeek?.auditTrail,
          activeOfficerName,
          auditSummary.includes('escalated') || auditSummary.includes('auto-added')
            ? auditSummary
            : `${auditSummary}${autoNote}`
        )
      : callerUpdatedTrail
      ? (escalatedWeek.auditTrail || []).slice(0, 25)
      : appendAuditEntry(
          escalatedWeek.auditTrail ?? prevWeek?.auditTrail,
          activeOfficerName,
          `Updated Week ${escalatedWeek.weekNo}${autoNote}`
        );

    const withAuthor: WeeklyEntry = {
      ...escalatedWeek,
      auditTrail: nextTrail,
      updatedBy: authUser?.uid || activeOfficerName,
    };
    setWeeks((prev) => prev.map((w) => (w.id === withAuthor.id ? withAuthor : w)));
    if (esc.addedLabels.length > 0) {
      logActivity(`auto-escalated to Actions: ${esc.addedLabels.join(', ')}`);
    }
    if (isCloudMode && authUser) {
      const { saveWeeklyEntryCloud } = await import('./services/workbookService');
      await saveWeeklyEntryCloud(DEFAULT_WORKSPACE_ID, withAuthor, authUser.uid);
    }
  };

  const handleAutoSyncAllEscalations = async () => {
    for (const w of weeks) {
      const check = syncEscalationActions(w, activeOfficerName);
      if (check.addedLabels.length > 0) {
        await handleSaveWeek(
          check.nextWeek,
          `Auto-escalated to Actions: ${check.addedLabels.join(', ')}`
        );
      }
    }
  };

  const handleAddCustomBank = async (name: string) => {
    const clean = name.trim();
    if (!clean) return;
    const localUpdated = saveCustomBank(clean);
    const nextBanks = mergeUniqueStrings(workspace.customBanks, localUpdated, [clean]).slice(0, 50);
    const nextStatuses = mergeUniqueStrings(
      workspace.customLogisticsStatuses,
      loadCustomLogisticsStatuses()
    ).slice(0, 50);
    setWorkspace((prev) => ({ ...prev, customBanks: nextBanks }));
    logActivity(`added custom bank "${clean}"`);
    if (isCloudMode) {
      const { saveCustomListsCloud } = await import('./services/workbookService');
      await saveCustomListsCloud(DEFAULT_WORKSPACE_ID, nextBanks, nextStatuses);
    }
  };

  const handleAddCustomLogisticsStatus = async (status: string) => {
    const clean = status.trim();
    if (!clean) return;
    const localUpdated = saveCustomLogisticsStatus(clean);
    const nextStatuses = mergeUniqueStrings(
      workspace.customLogisticsStatuses,
      localUpdated,
      [clean]
    ).slice(0, 50);
    const nextBanks = mergeUniqueStrings(workspace.customBanks, loadCustomBanks()).slice(0, 50);
    setWorkspace((prev) => ({ ...prev, customLogisticsStatuses: nextStatuses }));
    logActivity(`added custom logistics status "${clean}"`);
    if (isCloudMode) {
      const { saveCustomListsCloud } = await import('./services/workbookService');
      await saveCustomListsCloud(DEFAULT_WORKSPACE_ID, nextBanks, nextStatuses);
    }
  };

  const handleSaveMonth = async (updatedMonth: MonthlyPlan) => {
    const withAuthor: MonthlyPlan = {
      ...updatedMonth,
      updatedBy: authUser?.uid || activeOfficerName,
    };
    setMonths((prev) =>
      prev.map((m) => (m.monthKey === withAuthor.monthKey ? withAuthor : m))
    );
    logActivity(`updated ${updatedMonth.label} targets`);
    if (isCloudMode && authUser) {
      const { saveMonthlyPlanCloud } = await import('./services/workbookService');
      await saveMonthlyPlanCloud(DEFAULT_WORKSPACE_ID, withAuthor, authUser.uid);
    }
  };

  const handleSaveReview = async (updatedReview: PeriodReview) => {
    const withAuthor: PeriodReview = {
      ...updatedReview,
      updatedBy: authUser?.uid || activeOfficerName,
    };
    setReviews((prev) =>
      prev.map((r) => (r.reviewKey === withAuthor.reviewKey ? withAuthor : r))
    );
    logActivity(`saved ${updatedReview.label} review`);
    if (isCloudMode && authUser) {
      const { savePeriodReviewCloud } = await import('./services/workbookService');
      await savePeriodReviewCloud(DEFAULT_WORKSPACE_ID, withAuthor, authUser.uid);
    }
  };

  const handleSaveThresholds = async (onTrack: number, atRisk: number) => {
    setWorkspace((prev) => ({
      ...prev,
      onTrackThreshold: onTrack,
      atRiskThreshold: atRisk,
    }));
    logActivity(`updated health thresholds (${onTrack}% / ${atRisk}%)`);
    if (isCloudMode) {
      const { saveThresholdsCloud } = await import('./services/workbookService');
      await saveThresholdsCloud(DEFAULT_WORKSPACE_ID, onTrack, atRisk);
    }
  };

  const handleSelectOfficer = async (officer: RosterOfficer) => {
    setActiveOfficerName(officer.name);
    setPickerOpen(false);
    setUserMenuOpen(false);
    if (isCloudMode && authUser) {
      const { updateMyMemberProfileCloud } = await import('./services/workbookService');
      await updateMyMemberProfileCloud(
        DEFAULT_WORKSPACE_ID,
        authUser.uid,
        officer.name,
        officer.roleTitle,
        officer.department
      );
    }
  };

  const handleDownloadJsonBackup = () => {
    const snapshot: LocalWorkbookSnapshot = {
      workspace,
      months,
      weeks,
      reviews,
      comments,
      activity,
      docMeta,
      activeOfficerName,
      savedAt: new Date().toISOString(),
    };
    const blob = new Blob([JSON.stringify(snapshot, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `daye-bensa-logistics-backup-${todayIso()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleRestoreJsonBackup = async (snapshot: LocalWorkbookSnapshot) => {
    setWorkspace(snapshot.workspace || INITIAL_WORKSPACE);
    setMonths(snapshot.months);
    setWeeks(snapshot.weeks);
    setReviews(snapshot.reviews || INITIAL_REVIEWS);
    if (Array.isArray(snapshot.comments)) setComments(snapshot.comments);
    if (Array.isArray(snapshot.activity)) setActivity(snapshot.activity);
    if (snapshot.docMeta) setDocMeta(snapshot.docMeta);
    if (snapshot.activeOfficerName) setActiveOfficerName(snapshot.activeOfficerName);
    logActivity('restored a PC backup');
  };

  const handlePushLocalToCloud = async () => {
    if (!isCloudMode || !authUser) return;
    const { importWorkbookSnapshotToCloud } = await import('./services/workbookService');
    await importWorkbookSnapshotToCloud(
      DEFAULT_WORKSPACE_ID,
      {
        workspace,
        months,
        weeks,
        reviews,
        comments,
        activity,
        docMeta,
        activeOfficerName,
        savedAt: new Date().toISOString(),
      },
      authUser.uid
    );
    logActivity('synced local workbook to cloud');
  };

  const handleExportHtmlReport = () => {
    exportStandaloneHtmlReport(workspace, computed, reviews);
  };

  const handleExportPdfReport = async (mode: 'director' | 'manager') => {
    const { exportDashboardPdf } = await import('./utils/pdfExport');
    exportDashboardPdf({ mode, workspace, computed, reviews });
  };

  const handleExportReviewsPdf = async (focusReviewKey?: PeriodReview['reviewKey']) => {
    const { exportExecutiveReviewsPdf } = await import('./utils/pdfExport');
    exportExecutiveReviewsPdf({ workspace, computed, reviews, focusReviewKey });
  };

  const handleAddComment = async (input: {
    weekId: string;
    authorName: string;
    authorRole: string;
    tag: CommentTopicTag;
    message: string;
  }) => {
    const commentId = `c-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    logActivity(`posted a note in Wk ${input.weekId.replace('wk-', '')} chat`);
    if (isCloudMode && authUser) {
      const { addWeekCommentCloud } = await import('./services/workbookService');
      await addWeekCommentCloud(DEFAULT_WORKSPACE_ID, commentId, {
        ...input,
        authorUid: authUser.uid,
      });
      return;
    }
    const localItem: WeekComment = {
      id: commentId,
      weekId: input.weekId,
      authorUid: 'local',
      authorName: input.authorName,
      authorRole: input.authorRole,
      tag: input.tag,
      message: input.message,
      resolved: false,
      createdAtIso: new Date().toISOString(),
    };
    setComments((prev) => [...prev, localItem]);
  };

  const handleToggleCommentResolved = async (comment: WeekComment) => {
    const nextResolved = !comment.resolved;
    if (isCloudMode && authUser) {
      const { toggleCommentResolvedCloud } = await import('./services/workbookService');
      await toggleCommentResolvedCloud(DEFAULT_WORKSPACE_ID, comment.id, nextResolved);
      return;
    }
    setComments((prev) =>
      prev.map((c) => (c.id === comment.id ? { ...c, resolved: nextResolved } : c))
    );
  };

  const handleDeleteComment = async (commentId: string) => {
    if (isCloudMode && authUser) {
      const { deleteWeekCommentCloud } = await import('./services/workbookService');
      await deleteWeekCommentCloud(DEFAULT_WORKSPACE_ID, commentId);
      return;
    }
    setComments((prev) => prev.filter((c) => c.id !== commentId));
  };

  const navigate = (tab: NavTab) => {
    if (isDirectorLocked) {
      setActiveTab('director');
      setMobileMenuOpen(false);
      return;
    }
    setActiveTab(tab);
    if (tab === 'meetings') {
      setMeetingEditorOpen(false);
    }
    setMobileMenuOpen(false);
  };

  const handleQuickAddPick = (target: Exclude<QuickAddTarget, null>) => {
    if (isDirectorLocked) return;
    setQuickAddOpen(false);
    if (target === 'ship') setActiveTab('shipments');
    else if (target === 'doc') setActiveTab('documents');
    else if (target === 'act') setActiveTab('actions');
    else setActiveTab('money');
    setQuickAddTarget(target);
  };

  const workspaceNavItems: Array<{
    id: NavTab;
    label: string;
    icon: React.ReactNode;
    badge?: number;
    hot?: boolean;
  }> = [
    { id: 'home', label: 'Home', icon: <HomeIcon className="w-[17px] h-[17px]" /> },
    { id: 'shipments', label: 'Shipments', icon: <Box className="w-[17px] h-[17px]" /> },
    {
      id: 'documents',
      label: 'Documents',
      icon: <FileText className="w-[17px] h-[17px]" />,
      badge: docsWaitingCount > 0 ? docsWaitingCount : undefined,
    },
    { id: 'money', label: 'Money', icon: <Coins className="w-[17px] h-[17px]" /> },
    {
      id: 'actions',
      label: 'Actions',
      icon: <CheckCircle2 className="w-[17px] h-[17px]" />,
      badge: actionsStats.openCount > 0 ? actionsStats.openCount : undefined,
      hot: actionsStats.overdueCount > 0,
    },
    { id: 'meetings', label: 'Meetings', icon: <CalendarDays className="w-[17px] h-[17px]" /> },
    { id: 'plan', label: 'Plan & targets', icon: <BarChart3 className="w-[17px] h-[17px]" /> },
    { id: 'team', label: 'Team', icon: <Users className="w-[17px] h-[17px]" /> },
  ];

  const handleSelectColorTheme = (colorTheme: ColorThemeId) => {
    setThemePrefs((prev) => ({ ...prev, colorTheme }));
  };

  const handleToggleDarkMode = () => {
    setThemePrefs((prev) => ({ ...prev, darkMode: !prev.darkMode }));
  };

  const sidebarContent = (
    <div className="flex flex-col h-full bg-[var(--surface)] border-r border-[var(--line)] p-4 gap-3.5">
      {/* Brand Lockup with Official Daye Bensa Logo */}
      <button
        type="button"
        onClick={() => navigate('home')}
        className="px-0.5 py-0.5 text-left"
      >
        <BrandLogo />
      </button>

      {/* Navigation Links */}
      <nav className="flex-1 overflow-y-auto space-y-4">
        <div>
          <div className="px-2.5 mb-1.5 text-[10.5px] font-bold uppercase tracking-[0.14em] text-[var(--faint)]">
            Top management
          </div>
          <button
            type="button"
            onClick={() => navigate('director')}
            className={`relative w-full flex items-center gap-2.5 px-3 py-2.5 rounded-[10px] text-[13.5px] transition-colors ${
              activeTab === 'director'
                ? 'bg-[var(--brand-t)] text-[var(--brand-fg)] font-bold'
                : 'text-[var(--muted)] font-semibold hover:bg-[var(--soft)] hover:text-[var(--fg)]'
            }`}
          >
            {activeTab === 'director' && (
              <span className="absolute left-0 top-1.5 bottom-1.5 w-[3px] rounded-r bg-[var(--brand)]" />
            )}
            <Crown className="w-[17px] h-[17px] shrink-0" />
            <span className="truncate flex-1 text-left">Director View (Kirubel)</span>
          </button>
        </div>

        <div>
          <div className="px-2.5 mb-1.5 text-[10.5px] font-bold uppercase tracking-[0.14em] text-[var(--faint)]">
            Workspace
          </div>
          <div className="space-y-0.5">
            {workspaceNavItems.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => navigate(item.id)}
                  className={`relative w-full flex items-center gap-2.5 px-3 py-2.5 rounded-[10px] text-[13.5px] transition-colors ${
                    active
                      ? 'bg-[var(--brand-t)] text-[var(--brand-fg)] font-bold'
                      : 'text-[var(--muted)] font-semibold hover:bg-[var(--soft)] hover:text-[var(--fg)]'
                  }`}
                >
                  {active && (
                    <span className="absolute left-0 top-1.5 bottom-1.5 w-[3px] rounded-r bg-[var(--brand)]" />
                  )}
                  <span className="shrink-0">{item.icon}</span>
                  <span className="truncate flex-1 text-left">{item.label}</span>
                  {item.badge !== undefined && (
                    <span
                      className={`font-mono-nums text-[11px] font-bold px-2 py-0.5 rounded-full ${
                        item.hot
                          ? 'bg-[var(--bad-bg)] text-[var(--bad)]'
                          : 'bg-[var(--soft)] text-[var(--muted)]'
                      }`}
                    >
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </nav>

      {/* Bottom Next Meeting Promo Card */}
      {nextMeetingInfo && (
        <button
          type="button"
          onClick={() => handleOpenWeek(nextMeetingInfo.week.id)}
          className="dbc-promo text-white rounded-[14px] p-3.5 text-left transition-transform hover:-translate-y-0.5 cursor-pointer"
        >
          <div className="text-[10.5px] font-bold uppercase tracking-[0.12em] text-white/80">
            Next meeting
          </div>
          <b className="block text-[14.5px] font-extrabold mt-0.5">
            {nextMeetingInfo.week.meetingDate}
          </b>
          <small className="block text-[11.5px] text-white/85 mt-0.5">
            Week {nextMeetingInfo.week.weekNo} · {nextMeetingInfo.countdown}
          </small>
        </button>
      )}
    </div>
  );

  if (authChecking) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[var(--bg)] text-[var(--fg)] p-6">
        <div className="bg-[var(--surface)] border border-[var(--line)] rounded-2xl p-8 max-w-sm w-full text-center space-y-4 dbc-shadow">
          <div className="flex justify-center">
            <BrandLogo />
          </div>
          <div className="text-xs font-semibold text-[var(--muted)]">
            Checking authorization...
          </div>
        </div>
      </div>
    );
  }

  if ((!authUser || !isAllowedEmail(authUser.email)) && !(isPreviewHost && previewMode)) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[var(--bg)] text-[var(--fg)] p-5">
        <div className="w-full max-w-md bg-[var(--surface)] border border-[var(--line)] rounded-2xl p-6 sm:p-8 dbc-shadow space-y-6">
          <div className="flex items-center justify-between gap-3">
            <BrandLogo />
            <button
              type="button"
              aria-label="Toggle dark mode"
              onClick={handleToggleDarkMode}
              className="w-9 h-9 rounded-full border border-[var(--line2)] bg-[var(--bg)] hover:bg-[var(--soft)] inline-flex items-center justify-center text-[var(--fg)] shrink-0"
            >
              {themePrefs.darkMode ? (
                <Sun className="w-4 h-4 text-[var(--warn)]" />
              ) : (
                <Moon className="w-4 h-4" />
              )}
            </button>
          </div>

          <div className="space-y-1.5">
            <div className="text-[11px] font-bold uppercase tracking-[0.14em] text-[var(--brand-fg)]">
              Daye Bensa Business PLC · 2026/27
            </div>
            <h1 className="text-2xl font-extrabold tracking-tight text-[var(--fg)]">
              DBC Logistics Portal
            </h1>
            <p className="text-xs text-[var(--muted)] leading-relaxed">
              Sign in with your authorized Daye Bensa Google account to access weekly shipment tracking, documentation follow-ups, and director summaries.
            </p>
          </div>

          {authError && (
            <div
              role="alert"
              className="flex items-start gap-2.5 p-3.5 rounded-xl bg-[var(--bad-bg)] border border-[var(--bad)]/30 text-[var(--bad)] text-xs font-bold leading-relaxed"
            >
              <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{authError}</span>
            </div>
          )}

          {!isFirebaseConfigured && (
            <div className="p-3.5 rounded-xl bg-[var(--warn-bg)] border border-[var(--warn)]/30 text-[var(--warn)] text-xs leading-relaxed">
              <b className="block font-bold mb-0.5">Firebase Setup Required</b>
              Replace the placeholder keys in <code className="font-mono">src/firebase.ts</code> with your Firebase Web App config and enable Google Sign-In in Firebase Authentication.
            </div>
          )}

          <div className="space-y-2.5">
            <button
              type="button"
              onClick={handleGoogleSignIn}
              disabled={authBusy}
              className="w-full inline-flex items-center justify-center gap-2.5 px-4 py-3 rounded-xl bg-[var(--brand)] text-white text-sm font-bold hover:bg-[var(--brand-d)] transition-colors disabled:opacity-60 cursor-pointer"
            >
              <LogIn className="w-4 h-4" />
              <span>{authBusy ? 'Signing in...' : 'Sign in with Google'}</span>
            </button>

            {isPreviewHost && (
              <div className="space-y-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setAuthError('');
                    setPreviewMode(true);
                  }}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-[var(--line2)] bg-[var(--bg)] text-xs font-bold text-[var(--fg)] hover:bg-[var(--soft)] hover:border-[var(--brand)] transition-colors cursor-pointer"
                >
                  <span>Open Local Preview (AI Studio)</span>
                  <ArrowRight className="w-3.5 h-3.5 text-[var(--brand-fg)]" />
                </button>
                <p className="text-[11px] text-[var(--muted)] text-center leading-snug">
                  Preview-only local mode for inspecting all screens without Google popup login. Production still requires an authorized Google account.
                </p>
              </div>
            )}
          </div>

          <div className="pt-4 border-t border-[var(--line)] space-y-2">
            <div className="text-[10.5px] font-bold uppercase tracking-[0.12em] text-[var(--faint)]">
              Authorized Team Access
            </div>
            <div className="grid grid-cols-2 gap-1.5 text-[11px] text-[var(--muted)]">
              <div className="truncate">
                <strong className="text-[var(--fg)]">Kirubel</strong> · Director
              </div>
              <div className="truncate">
                <strong className="text-[var(--fg)]">Emnet Girma</strong> · Supervisor
              </div>
              <div className="truncate">
                <strong className="text-[var(--fg)]">Rhobot</strong> · Sr. Logistics
              </div>
              <div className="truncate">
                <strong className="text-[var(--fg)]">Bereket &amp; Chaltu</strong> · Jr. Logistics
              </div>
              <div className="truncate col-span-2">
                <strong className="text-[var(--fg)]">Bontu &amp; George</strong> · Documentation
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex bg-[var(--bg)] text-[var(--fg)]">
      {/* Desktop Sidebar (252px) — hidden in locked executive-only view */}
      {!isDirectorLocked && (
        <aside className="hidden lg:block w-[252px] shrink-0 sticky top-0 h-screen">
          {sidebarContent}
        </aside>
      )}

      {/* Mobile Sidebar Drawer */}
      {!isDirectorLocked && mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="w-[264px] h-full relative z-10">{sidebarContent}</div>
          <button
            type="button"
            aria-label="Close navigation"
            onClick={() => setMobileMenuOpen(false)}
            className="flex-1 bg-[var(--overlay)]"
          />
        </div>
      )}

      {/* Main Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Sticky Top Bar */}
        <header
          ref={topbarRef}
          className="sticky top-0 z-30 h-14 bg-[var(--surface)] border-b border-[var(--line)] px-4 lg:px-7 flex items-center justify-between gap-3"
        >
          <div className="flex items-center gap-3 min-w-0">
            {isDirectorLocked ? (
              <BrandLogo compact />
            ) : (
              <button
                type="button"
                onClick={() => setMobileMenuOpen((v) => !v)}
                className="lg:hidden p-1.5 rounded-lg border border-[var(--line2)] text-[var(--fg)] hover:bg-[var(--soft)]"
                aria-label="Toggle menu"
              >
                {mobileMenuOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
              </button>
            )}
            <div className="text-[13.5px] text-[var(--muted)] truncate flex items-center gap-2">
              <span className="hidden sm:inline">
                {effectiveTab === 'director' ? 'Top Management' : 'Workspace'}
              </span>
              <span className="hidden sm:inline text-[var(--faint)]">›</span>
              <strong className="text-[var(--fg)] font-bold">{NAV_LABELS[effectiveTab]}</strong>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0 relative">
            {/* Global Contract Search (Ctrl/Cmd+K) */}
            {!isDirectorLocked && (
              <button
                type="button"
                onClick={() => {
                  setGlobalSearchOpen(true);
                  setQuickAddOpen(false);
                  setAlertsOpen(false);
                  setUserMenuOpen(false);
                  setThemeMenuOpen(false);
                }}
                aria-label="Search contracts across all weeks"
                title="Search contracts across all weeks (Ctrl+K)"
                className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full border border-[var(--line2)] bg-[var(--bg)] hover:bg-[var(--soft)] hover:border-[var(--brand)] text-xs font-semibold text-[var(--muted)] hover:text-[var(--fg)] transition-colors whitespace-nowrap"
              >
                <Search className="w-3.5 h-3.5 text-[var(--brand-fg)]" />
                <span className="hidden md:inline">Search contracts...</span>
                <kbd className="hidden lg:inline px-1.5 py-0.5 rounded bg-[var(--surface)] border border-[var(--line)] text-[10px] font-mono text-[var(--faint)]">
                  ⌘K
                </kbd>
              </button>
            )}

            {/* + Quick add (hidden for executive-only view) */}
            {!isDirectorLocked && (
              <div className="relative">
                <button
                  type="button"
                  onClick={() => {
                    setQuickAddOpen((v) => !v);
                    setAlertsOpen(false);
                    setUserMenuOpen(false);
                    setThemeMenuOpen(false);
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[var(--brand)] text-white text-xs font-bold hover:bg-[var(--brand-d)] whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Quick add</span>
                  <span className="sm:hidden">Add</span>
                </button>

                {quickAddOpen && (
                  <div className="absolute right-0 top-[calc(100%+8px)] w-52 bg-[var(--surface)] border border-[var(--line)] rounded-[14px] p-1.5 shadow-xl z-40">
                    {(
                      [
                        ['ship', 'Shipment', <Box key="s" className="w-4 h-4 text-[var(--brand-fg)]" />],
                        ['doc', 'Document task', <FileText key="d" className="w-4 h-4 text-[var(--brand-fg)]" />],
                        ['act', 'Action', <CheckCircle2 key="a" className="w-4 h-4 text-[var(--brand-fg)]" />],
                        ['pay', 'Payment', <Coins key="p" className="w-4 h-4 text-[var(--brand-fg)]" />],
                        ['cost', 'Cost', <Coins key="c" className="w-4 h-4 text-[var(--warn)]" />],
                      ] as const
                    ).map(([id, label, icon]) => (
                      <button
                        key={id}
                        type="button"
                        onClick={() => handleQuickAddPick(id)}
                        className="w-full flex items-center gap-2.5 px-3 py-2 rounded-[9px] text-[13px] font-semibold text-[var(--fg)] hover:bg-[var(--soft)] text-left"
                      >
                        {icon}
                        <span>{label}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Color Theme Picker */}
            <div className="relative">
              <button
                type="button"
                aria-label="Color theme"
                title="Choose color theme"
                onClick={() => {
                  setThemeMenuOpen((v) => !v);
                  setQuickAddOpen(false);
                  setAlertsOpen(false);
                  setUserMenuOpen(false);
                }}
                className="w-9 h-9 rounded-full border border-[var(--line2)] bg-[var(--surface)] hover:bg-[var(--soft)] inline-flex items-center justify-center text-[var(--fg)]"
              >
                <Palette className="w-4 h-4" />
              </button>

              {themeMenuOpen && (
                <div className="absolute right-0 top-[calc(100%+8px)] w-56 bg-[var(--surface)] border border-[var(--line)] rounded-[14px] p-2 shadow-xl z-40 space-y-2">
                  <div className="px-2 py-1 text-[11px] font-bold uppercase tracking-[0.1em] text-[var(--faint)]">
                    Color theme
                  </div>
                  <div className="space-y-1">
                    {THEME_OPTIONS.map((opt) => {
                      const active = themePrefs.colorTheme === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => handleSelectColorTheme(opt.id)}
                          className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-[9px] text-xs font-bold transition-colors ${
                            active
                              ? 'bg-[var(--brand-t)] text-[var(--brand-fg)]'
                              : 'text-[var(--fg)] hover:bg-[var(--soft)]'
                          }`}
                        >
                          <span className="flex items-center gap-2.5">
                            <span
                              className="w-3.5 h-3.5 rounded-full border border-black/15 shrink-0"
                              style={{ backgroundColor: opt.swatch }}
                            />
                            <span>{opt.label}</span>
                          </span>
                          {active && <Check className="w-3.5 h-3.5 shrink-0" />}
                        </button>
                      );
                    })}
                  </div>
                  <div className="pt-1.5 border-t border-[var(--line)]">
                    <button
                      type="button"
                      onClick={handleToggleDarkMode}
                      className="w-full flex items-center justify-between px-2.5 py-2 rounded-[9px] text-xs font-bold text-[var(--fg)] hover:bg-[var(--soft)]"
                    >
                      <span className="flex items-center gap-2">
                        {themePrefs.darkMode ? (
                          <Sun className="w-3.5 h-3.5 text-[var(--warn)]" />
                        ) : (
                          <Moon className="w-3.5 h-3.5 text-[var(--brand-fg)]" />
                        )}
                        <span>{themePrefs.darkMode ? 'Switch to Light' : 'Switch to Dark'}</span>
                      </span>
                      <span className="text-[11px] font-semibold text-[var(--muted)]">
                        {themePrefs.darkMode ? 'Dark' : 'Light'}
                      </span>
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Direct Dark/Light Mode Toggle */}
            <button
              type="button"
              aria-label={themePrefs.darkMode ? 'Switch to light mode' : 'Switch to dark mode'}
              title={themePrefs.darkMode ? 'Switch to light mode' : 'Switch to dark mode'}
              onClick={handleToggleDarkMode}
              className="w-9 h-9 rounded-full border border-[var(--line2)] bg-[var(--surface)] hover:bg-[var(--soft)] inline-flex items-center justify-center text-[var(--fg)]"
            >
              {themePrefs.darkMode ? (
                <Sun className="w-4 h-4 text-[var(--warn)]" />
              ) : (
                <Moon className="w-4 h-4" />
              )}
            </button>

            {/* Alerts Bell */}
            <div className="relative">
              <button
                type="button"
                aria-label="Alerts"
                onClick={() => {
                  setAlertsOpen((v) => !v);
                  setQuickAddOpen(false);
                  setUserMenuOpen(false);
                  setThemeMenuOpen(false);
                }}
                className="relative w-9 h-9 rounded-full border border-[var(--line2)] bg-[var(--surface)] hover:bg-[var(--soft)] inline-flex items-center justify-center text-[var(--fg)]"
              >
                <Bell className="w-4 h-4" />
                {portalAlerts.length > 0 && (
                  <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-[var(--bad)] border-2 border-[var(--surface)]" />
                )}
              </button>

              {alertsOpen && (
                <div className="absolute right-0 top-[calc(100%+8px)] w-80 bg-[var(--surface)] border border-[var(--line)] rounded-[14px] p-2 shadow-xl z-40">
                  <div className="px-2.5 py-2 flex items-center justify-between border-b border-[var(--line)]">
                    <span className="text-xs font-extrabold text-[var(--fg)]">Needs attention</span>
                    <span className="text-[11px] font-bold text-[var(--muted)] font-mono-nums">
                      {portalAlerts.length}
                    </span>
                  </div>
                  <div className="max-h-72 overflow-y-auto divide-y divide-[var(--line)]">
                    {portalAlerts.length === 0 ? (
                      <div className="py-5 text-center text-xs text-[var(--muted)]">
                        Nothing overdue right now.
                      </div>
                    ) : (
                      portalAlerts.map((al) => (
                        <button
                          key={al.id}
                          type="button"
                          onClick={() => {
                            setAlertsOpen(false);
                            if (!isDirectorLocked) {
                              navigate(al.tab);
                            }
                          }}
                          className="w-full text-left flex items-start gap-2.5 px-2.5 py-2.5 hover:bg-[var(--soft)] rounded-lg transition-colors"
                        >
                          <AlertTriangle className="w-4 h-4 text-[var(--bad)] shrink-0 mt-0.5" />
                          <div className="min-w-0 flex-1">
                            <div className="text-xs font-bold text-[var(--fg)] leading-snug">
                              {al.title}
                            </div>
                            <div className="text-[11px] text-[var(--muted)] mt-0.5">{al.sub}</div>
                          </div>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* User Chip */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setUserMenuOpen((v) => !v);
                  setQuickAddOpen(false);
                  setAlertsOpen(false);
                  setThemeMenuOpen(false);
                }}
                className="flex items-center gap-2 pl-1 pr-2.5 py-1 rounded-full border border-[var(--line2)] bg-[var(--surface)] hover:bg-[var(--soft)] transition-colors"
              >
                <OfficerAvatar name={activeOfficer.name} />
                <span className="hidden md:block text-left leading-tight">
                  <span className="block text-[12.5px] font-bold text-[var(--fg)]">
                    {activeOfficer.name}
                  </span>
                  <span className="block text-[10.5px] text-[var(--muted)] truncate max-w-[120px]">
                    {isCloudMode ? 'Cloud sync' : activeOfficer.roleTitle}
                  </span>
                </span>
                <ChevronDown className="w-3.5 h-3.5 text-[var(--muted)]" />
              </button>

              {userMenuOpen && (
                <div className="absolute right-0 top-[calc(100%+8px)] w-60 bg-[var(--surface)] border border-[var(--line)] rounded-[14px] p-1.5 shadow-xl z-40">
                  <div className="px-3 py-2 border-b border-[var(--line)] mb-1">
                    <div className="text-xs font-extrabold text-[var(--fg)]">
                      {activeOfficer.name}
                    </div>
                    <div className="text-[11px] text-[var(--muted)] truncate">
                      {authUser?.email || `${activeOfficer.roleTitle} · PC Local`}
                    </div>
                  </div>
                  {!isDirectorLocked && (
                    <button
                      type="button"
                      onClick={() => {
                        setUserMenuOpen(false);
                        setPickerOpen(true);
                      }}
                      className="w-full flex items-center gap-2.5 px-3 py-2 rounded-[9px] text-[13px] font-semibold text-[var(--fg)] hover:bg-[var(--soft)] text-left"
                    >
                      <RefreshCw className="w-4 h-4 text-[var(--brand-fg)]" />
                      Switch person
                    </button>
                  )}
                  {authUser ? (
                    <button
                      type="button"
                      onClick={handleSignOut}
                      className="w-full flex items-center gap-2.5 px-3 py-2 rounded-[9px] text-[13px] font-semibold text-[var(--fg)] hover:bg-[var(--soft)] text-left"
                    >
                      <LogOut className="w-4 h-4 text-[var(--muted)]" />
                      Sign out of cloud
                    </button>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={handleGoogleSignIn}
                        disabled={authBusy}
                        className="w-full flex items-center gap-2.5 px-3 py-2 rounded-[9px] text-[13px] font-semibold text-[var(--brand-fg)] hover:bg-[var(--brand-t)] text-left"
                      >
                        <LogIn className="w-4 h-4" />
                        {authBusy ? 'Signing in...' : 'Google Sign-In Sync'}
                      </button>
                      {previewMode && (
                        <button
                          type="button"
                          onClick={handleSignOut}
                          className="w-full flex items-center gap-2.5 px-3 py-2 rounded-[9px] text-[13px] font-semibold text-[var(--fg)] hover:bg-[var(--soft)] text-left"
                        >
                          <LogOut className="w-4 h-4 text-[var(--muted)]" />
                          Exit local preview
                        </button>
                      )}
                    </>
                  )}
                  {!isDirectorLocked && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          setUserMenuOpen(false);
                          handleDownloadJsonBackup();
                        }}
                        className="w-full flex items-center gap-2.5 px-3 py-2 rounded-[9px] text-[13px] font-semibold text-[var(--fg)] hover:bg-[var(--soft)] text-left"
                      >
                        <Download className="w-4 h-4 text-[var(--muted)]" />
                        Download backup
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setUserMenuOpen(false);
                          setHelpOpen(true);
                        }}
                        className="w-full flex items-center gap-2.5 px-3 py-2 rounded-[9px] text-[13px] font-semibold text-[var(--fg)] hover:bg-[var(--soft)] text-left"
                      >
                        <HelpCircle className="w-4 h-4 text-[var(--muted)]" />
                        How it works
                      </button>
                    </>
                  )}
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Optional Local Preview Banner */}
        {previewMode && !authUser && (
          <div className="mx-4 lg:mx-7 mt-4 px-4 py-2 rounded-xl bg-[var(--brand-t)] border border-[var(--brand)]/25 text-xs font-semibold text-[var(--brand-fg)] flex items-center justify-between gap-3">
            <span>
              Local Preview Mode (AI Studio only) — changes save in this browser only. Production requires authorized Google Sign-In.
            </span>
            <button
              type="button"
              onClick={handleSignOut}
              className="font-bold hover:underline whitespace-nowrap shrink-0"
            >
              Sign-in screen
            </button>
          </div>
        )}

        {/* Optional Cloud Info Banner */}
        {cloudBanner && (
          <div className="mx-4 lg:mx-7 mt-4 px-4 py-2.5 rounded-xl bg-[var(--warn-bg)] border border-[var(--line2)] text-xs font-semibold text-[var(--warn)] flex items-center justify-between gap-3">
            <span>{cloudBanner}</span>
            <button
              type="button"
              onClick={() => setCloudBanner('')}
              className="font-bold hover:underline shrink-0"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Global Automatic Escalation Alert Banner */}
        {!isDirectorLocked &&
          activeEscalationStatus.hasAny &&
          effectiveTab !== 'actions' &&
          dismissedEscalationKey !== activeEscalationStatus.key && (
            <div className="mx-4 lg:mx-7 mt-4 px-4 py-2.5 rounded-xl bg-[var(--bad-bg)] border border-[var(--bad)]/30 text-xs flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex items-start gap-2 min-w-0">
                <AlertTriangle className="w-4 h-4 text-[var(--bad)] shrink-0 mt-0.5" />
                <div className="text-[var(--fg)] leading-snug">
                  <strong className="text-[var(--bad)] font-bold">
                    {activeEscalationStatus.ruleOf3Weeks.length > 0 &&
                      `Rule of 3 Alert (Wk ${activeEscalationStatus.ruleOf3Weeks[0].week.weekNo}: ${activeEscalationStatus.ruleOf3Weeks[0].count} B/L corrections)`}
                    {activeEscalationStatus.ruleOf3Weeks.length > 0 &&
                      activeEscalationStatus.urgentContracts.length > 0 &&
                      ' · '}
                    {activeEscalationStatus.urgentContracts.length > 0 &&
                      `${activeEscalationStatus.urgentContracts.length} Urgent Assigned Contract${
                        activeEscalationStatus.urgentContracts.length === 1 ? '' : 's'
                      }`}
                  </strong>
                  <span className="ml-1.5 text-[var(--muted)]">
                    {activeEscalationStatus.pendingCount > 0
                      ? `${activeEscalationStatus.pendingCount} pending auto-add to Actions.`
                      : 'Tracked automatically in the Actions tab.'}
                  </span>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {activeEscalationStatus.pendingCount > 0 && (
                  <button
                    type="button"
                    onClick={handleAutoSyncAllEscalations}
                    className="px-2.5 py-1 rounded-lg bg-[var(--bad)] text-white font-bold hover:opacity-90 whitespace-nowrap"
                  >
                    Add to Actions ({activeEscalationStatus.pendingCount})
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => navigate('actions')}
                  className="px-2.5 py-1 rounded-lg border border-[var(--bad)]/40 bg-[var(--surface)] font-bold text-[var(--fg)] hover:bg-[var(--soft)] whitespace-nowrap"
                >
                  View Actions
                </button>
                <button
                  type="button"
                  onClick={() => setDismissedEscalationKey(activeEscalationStatus.key)}
                  className="text-[var(--muted)] hover:text-[var(--fg)] font-bold px-1"
                  aria-label="Dismiss escalation alert"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}

        {/* Active Page Content */}
        <main className="flex-1 p-4 lg:p-7 max-w-[1280px] w-full mx-auto pb-20">
          <Suspense
            fallback={
              <div className="bg-[var(--surface)] border border-[var(--line)] rounded-2xl p-8 text-center text-xs font-semibold text-[var(--muted)] dbc-shadow">
                Loading {NAV_LABELS[effectiveTab]}...
              </div>
            }
          >
            <div key={effectiveTab} className="dbc-tab-enter">
            {effectiveTab === 'director' && (
              <DirectorSummaryView
                workspace={workspace}
                computed={computed}
                reviews={reviews}
                isLockedExecutive={isDirectorLocked}
                comments={comments}
                activeOfficerName={activeOfficerName}
                isCloudMode={isCloudMode}
                isSupervisor={isSupervisor}
                currentUserUid={authUser?.uid || null}
                onAddComment={handleAddComment}
                onToggleCommentResolved={handleToggleCommentResolved}
                onDeleteComment={handleDeleteComment}
                onExportPdf={() => handleExportPdfReport('director')}
                onExportHtml={handleExportHtmlReport}
                onOpenWeekChat={isDirectorLocked ? undefined : handleOpenWeek}
                onSwitchToTeamView={isDirectorLocked ? undefined : () => navigate('home')}
              />
            )}

            {!isDirectorLocked && effectiveTab === 'home' && (
              <HomeView
                activeOfficerName={activeOfficerName}
                computed={computed}
                workspaceName={workspace.name}
                fiscalYear={workspace.fiscalYear}
                weeks={weeks}
                docMeta={docMeta}
                activity={activity}
                comments={comments}
                activeNoteWeekId={
                  nextMeetingInfo?.week.id || computed.latestActiveWeek?.week.id || 'wk-50'
                }
                isCloudMode={isCloudMode}
                isSupervisor={isSupervisor}
                currentUserUid={authUser?.uid || null}
                onAddComment={handleAddComment}
                onToggleCommentResolved={handleToggleCommentResolved}
                onDeleteComment={handleDeleteComment}
                onNavigate={navigate}
                onOpenThisWeeksMeeting={() =>
                  handleOpenWeek(
                    nextMeetingInfo?.week.id || computed.latestActiveWeek?.week.id || 'wk-50'
                  )
                }
                onExportPdf={() => handleExportPdfReport('manager')}
                onInspectContract={(no) => setContractDrawerNo(no)}
              />
            )}

            {!isDirectorLocked && effectiveTab === 'shipments' && (
              <ShipmentsView
                weeks={weeks}
                activity={activity}
                activeOfficerName={activeOfficerName}
                onSaveWeek={handleSaveWeek}
                onLogActivity={logActivity}
                externalModalOpen={quickAddTarget === 'ship'}
                onCloseExternalModal={() => setQuickAddTarget(null)}
                onInspectContract={(no) => setContractDrawerNo(no)}
              />
            )}

            {!isDirectorLocked && effectiveTab === 'documents' && (
              <DocumentsView
                weeks={weeks}
                docMeta={docMeta}
                activeOfficerName={activeOfficerName}
                onSaveWeek={handleSaveWeek}
                onSaveDocMeta={handleSaveDocMeta}
                onLogActivity={logActivity}
                externalModalOpen={quickAddTarget === 'doc'}
                onCloseExternalModal={() => setQuickAddTarget(null)}
                onOpenActions={() => navigate('actions')}
                onInspectContract={(no) => setContractDrawerNo(no)}
              />
            )}

            {!isDirectorLocked && effectiveTab === 'money' && (
              <MoneyView
                weeks={weeks}
                computed={computed}
                activeOfficerName={activeOfficerName}
                onSaveWeek={handleSaveWeek}
                onLogActivity={logActivity}
                externalPayOpen={quickAddTarget === 'pay'}
                externalCostOpen={quickAddTarget === 'cost'}
                onCloseExternalModal={() => setQuickAddTarget(null)}
                customBanks={customBanks}
                onAddCustomBank={handleAddCustomBank}
              />
            )}

            {!isDirectorLocked && effectiveTab === 'actions' && (
              <ActionsView
                weeks={weeks}
                activeOfficerName={activeOfficerName}
                onSaveWeek={handleSaveWeek}
                onLogActivity={logActivity}
                externalModalOpen={quickAddTarget === 'act'}
                onCloseExternalModal={() => setQuickAddTarget(null)}
              />
            )}

            {!isDirectorLocked && effectiveTab === 'meetings' && (
              <MeetingsView
                computed={computed}
                months={months}
                weeks={weeks}
                selectedWeekId={selectedWeekId}
                editorOpen={meetingEditorOpen}
                onSelectWeek={setSelectedWeekId}
                onSetEditorOpen={setMeetingEditorOpen}
                activeOfficerName={activeOfficerName}
                onSaveWeek={handleSaveWeek}
                onSaveMonth={handleSaveMonth}
                onTrackThreshold={workspace.onTrackThreshold}
                atRiskThreshold={workspace.atRiskThreshold}
                comments={comments}
                isCloudMode={isCloudMode}
                isSupervisor={isSupervisor}
                currentUserUid={authUser?.uid || null}
                onAddComment={handleAddComment}
                onToggleCommentResolved={handleToggleCommentResolved}
                onDeleteComment={handleDeleteComment}
                customBanks={customBanks}
                customLogisticsStatuses={customLogisticsStatuses}
                onAddCustomBank={handleAddCustomBank}
                onAddCustomLogisticsStatus={handleAddCustomLogisticsStatus}
                onOpenActions={() => navigate('actions')}
              />
            )}

            {!isDirectorLocked && effectiveTab === 'plan' && (
              <PlanTargetsView
                computed={computed}
                months={months}
                weeks={weeks}
                reviews={reviews}
                onSaveMonth={handleSaveMonth}
                onSaveReview={handleSaveReview}
                onExportReviewsPdf={handleExportReviewsPdf}
                onOpenWeek={handleOpenWeek}
              />
            )}

            {!isDirectorLocked && effectiveTab === 'team' && (
              <TeamGuideView
                workspace={workspace}
                weeks={weeks}
                docMeta={docMeta}
                activeOfficerName={activeOfficerName}
                onSelectOfficer={handleSelectOfficer}
                isCloudMode={isCloudMode}
                isSupervisor={isSupervisor}
                userEmail={authUser?.email || null}
                members={members}
                invites={invites}
                onCreateInvite={async (email, name, roleTitle) => {
                  if (!authUser) return;
                  const { createInviteCloud } = await import('./services/workbookService');
                  await createInviteCloud(
                    DEFAULT_WORKSPACE_ID,
                    email,
                    name,
                    roleTitle,
                    authUser.uid
                  );
                }}
                onDeleteInvite={async (emailLower) => {
                  const { deleteInviteCloud } = await import('./services/workbookService');
                  await deleteInviteCloud(DEFAULT_WORKSPACE_ID, emailLower);
                }}
                onSaveThresholds={handleSaveThresholds}
                onDownloadJsonBackup={handleDownloadJsonBackup}
                onRestoreJsonBackup={handleRestoreJsonBackup}
                onExportPdfReport={() => handleExportPdfReport('director')}
                onExportHtmlReport={handleExportHtmlReport}
                onPushLocalToCloud={handlePushLocalToCloud}
              />
            )}
            </div>
          </Suspense>
        </main>
      </div>

      {/* Floating Bottom-Right Help Pill — operational team only */}
      {!isDirectorLocked && (
        <button
          type="button"
          onClick={() => setHelpOpen(true)}
          className="no-print fixed right-4 bottom-4 z-40 inline-flex items-center gap-2 px-3.5 py-2.5 rounded-full bg-[var(--surface)] border border-[var(--line2)] text-xs font-bold text-[var(--fg)] shadow-lg hover:bg-[var(--brand-t)] hover:border-[var(--brand)]"
        >
          <HelpCircle className="w-4 h-4 text-[var(--brand-fg)]" />
          <span>Need help?</span>
        </button>
      )}

      {/* Switch Person Modal */}
      {!isDirectorLocked && pickerOpen && (
        <ModalDialog
          icon={<Users className="w-5 h-5" />}
          title="Who is using the portal?"
          subtitle="Pick your name so your open items appear on Home and your updates show who saved them."
          hideFooter
          onClose={() => setPickerOpen(false)}
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {ALL_PARTICIPANTS.map((p) => {
              const selected = activeOfficer.name === p.name;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => handleSelectOfficer(p)}
                  className={`flex items-center gap-3 p-3 rounded-xl text-left transition-colors ${
                    selected
                      ? 'border-2 border-[var(--brand)] bg-[var(--brand-t)]'
                      : 'border border-[var(--line)] bg-[var(--surface)] hover:border-[var(--brand)] hover:bg-[var(--bg)]'
                  }`}
                >
                  <OfficerAvatar name={p.name} />
                  <div className="min-w-0 flex-1">
                    <b className="block text-sm font-bold text-[var(--fg)]">{p.name}</b>
                    <small className="block text-xs text-[var(--muted)] truncate">{p.roleTitle}</small>
                  </div>
                  {selected && <Check className="w-4 h-4 text-[var(--brand-fg)] shrink-0" />}
                </button>
              );
            })}
          </div>
        </ModalDialog>
      )}

      {/* How This Portal Works Modal */}
      {helpOpen && (
        <ModalDialog
          icon={<HelpCircle className="w-5 h-5" />}
          title="How this portal works"
          subtitle="Simple weekly workflow for Daye Bensa Logistics & Documentation"
          hideFooter
          onClose={() => setHelpOpen(false)}
        >
          <div className="space-y-4">
            <div className="space-y-2.5 text-sm text-[var(--fg)] leading-relaxed">
              <div className="p-3 rounded-xl bg-[var(--bg)] border border-[var(--line)]">
                <b className="text-[var(--brand-fg)]">1. Automatic saving on your PC</b>
                <p className="text-xs text-[var(--muted)] mt-0.5">
                  Every shipment stage, document release, payment, and action saves automatically in this browser. Sign in with Google anytime to sync live across team computers.
                </p>
              </div>
              <div className="p-3 rounded-xl bg-[var(--bg)] border border-[var(--line)]">
                <b className="text-[var(--brand-fg)]">2. Move shipments forward in one click</b>
                <p className="text-xs text-[var(--muted)] mt-0.5">
                  In <b>Shipments</b>, click &ldquo;Mark loaded&rdquo;, &ldquo;Mark on vessel&rdquo;, or &ldquo;Mark docs sent&rdquo;. In <b>Documents</b>, click &ldquo;Mark done&rdquo; when B/Ls or ICO certificates are issued.
                </p>
              </div>
              <div className="p-3 rounded-xl bg-[var(--bg)] border border-[var(--line)]">
                <b className="text-[var(--brand-fg)]">3. Monday meetings &amp; team chat</b>
                <p className="text-xs text-[var(--muted)] mt-0.5">
                  Open <b>Meetings</b> to fill in the weekly minute, check A–I logistics &amp; documentation sections, and discuss bottlenecks with Kirubel in the team chat sidebar.
                </p>
              </div>
              <div className="p-3 rounded-xl bg-[var(--bg)] border border-[var(--line)]">
                <b className="text-[var(--brand-fg)]">4. Kirubel&apos;s Director View &amp; PDF exports</b>
                <p className="text-xs text-[var(--muted)] mt-0.5">
                  Use <b>Director View (Kirubel)</b> for a clean executive summary, or download a formatted PDF report or backup file anytime below.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap gap-2 pt-2 border-t border-[var(--line)]">
              <button
                type="button"
                onClick={handleDownloadJsonBackup}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-[10px] border border-[var(--line2)] bg-[var(--surface)] text-xs font-bold text-[var(--fg)] hover:bg-[var(--soft)]"
              >
                <Download className="w-3.5 h-3.5" />
                Backup JSON
              </button>
              <button
                type="button"
                onClick={() => exportShipmentsCsv(extractShipments(weeks))}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-[10px] border border-[var(--line2)] bg-[var(--surface)] text-xs font-bold text-[var(--fg)] hover:bg-[var(--soft)]"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                Shipments CSV
              </button>
              <button
                type="button"
                onClick={() => handleExportPdfReport('director')}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-[10px] bg-[var(--brand)] text-white text-xs font-bold hover:bg-[var(--brand-d)]"
              >
                <Download className="w-3.5 h-3.5" />
                Download PDF
              </button>
              <button
                type="button"
                onClick={() => {
                  setHelpOpen(false);
                  setPickerOpen(true);
                }}
                className="ml-auto inline-flex items-center gap-1.5 px-3 py-2 rounded-[10px] border border-[var(--line2)] bg-[var(--bg)] text-xs font-bold text-[var(--fg)] hover:bg-[var(--brand-t)]"
              >
                Switch person
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </ModalDialog>
      )}

      {/* Global Contract Search Modal (Ctrl/Cmd+K) */}
      {!isDirectorLocked && (
        <GlobalContractSearch
          open={globalSearchOpen}
          weeks={weeks}
          computed={computed}
          docMeta={docMeta}
          onClose={() => setGlobalSearchOpen(false)}
          onSelectContract={(no) => setContractDrawerNo(no)}
        />
      )}

      {/* Unified Contract Timeline Side Drawer */}
      {!isDirectorLocked && (
        <ContractDetailDrawer
          contractNo={contractDrawerNo}
          weeks={weeks}
          computed={computed}
          docMeta={docMeta}
          onClose={() => setContractDrawerNo(null)}
          onNavigate={navigate}
          onOpenWeek={handleOpenWeek}
        />
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppShell />
    </ErrorBoundary>
  );
}
