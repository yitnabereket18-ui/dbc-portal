import React, { useMemo, useRef, useState } from 'react';
import {
  Check,
  CloudUpload,
  Copy,
  Download,
  FileCode2,
  HardDrive,
  Plus,
  Trash2,
  Upload,
  Users,
} from 'lucide-react';
import {
  LocalDocMeta,
  RosterOfficer,
  WeeklyEntry,
  WorkspaceConfig,
  WorkspaceInvite,
  WorkspaceMember,
} from '../types/logistics';
import { DIRECTOR_PROFILE, TEAM_ROSTER } from '../data/initialWorkbook';
import type { LocalWorkbookSnapshot } from '../services/localWorkbook';
import {
  extractActions,
  extractDocTasks,
  extractShipments,
  isIsoDate,
  todayIso,
} from '../utils/portalHelpers';
import { OfficerAvatar, PageHeader } from './PortalPrimitives';
import { StatusLabel } from './StatusText';
import { TeamScorecard } from './TeamScorecard';

interface TeamGuideViewProps {
  workspace: WorkspaceConfig;
  weeks: WeeklyEntry[];
  docMeta: Record<string, LocalDocMeta>;
  activeOfficerName: string;
  onSelectOfficer: (officer: RosterOfficer) => void;
  isCloudMode: boolean;
  isSupervisor: boolean;
  userEmail: string | null;
  members: WorkspaceMember[];
  invites: WorkspaceInvite[];
  onCreateInvite: (email: string, name: string, roleTitle: string) => Promise<void>;
  onDeleteInvite: (emailLower: string) => Promise<void>;
  onSaveThresholds: (onTrack: number, atRisk: number) => Promise<void> | void;
  onDownloadJsonBackup: () => void;
  onRestoreJsonBackup: (snapshot: LocalWorkbookSnapshot) => Promise<void> | void;
  onExportPdfReport: () => void;
  onExportHtmlReport: () => void;
  onPushLocalToCloud: () => Promise<void>;
}

export const TeamGuideView: React.FC<TeamGuideViewProps> = ({
  workspace,
  weeks,
  docMeta,
  activeOfficerName,
  onSelectOfficer,
  isCloudMode,
  isSupervisor,
  userEmail,
  members,
  invites,
  onCreateInvite,
  onDeleteInvite,
  onSaveThresholds,
  onDownloadJsonBackup,
  onRestoreJsonBackup,
  onExportPdfReport,
  onExportHtmlReport,
  onPushLocalToCloud,
}) => {
  const [copiedType, setCopiedType] = useState<'team' | 'director' | null>(null);
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteName, setInviteName] = useState('Rhobot');
  const [inviteRole, setInviteRole] = useState('Senior Logistics');
  const [inviteBusy, setInviteBusy] = useState(false);

  const [onTrackInput, setOnTrackInput] = useState(workspace.onTrackThreshold);
  const [atRiskInput, setAtRiskInput] = useState(workspace.atRiskThreshold);
  const [thresholdSaved, setThresholdSaved] = useState(false);
  const [pushBusy, setPushBusy] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const today = todayIso();
  const openActions = useMemo(
    () => extractActions(weeks).filter((a) => a.status !== 'Closed'),
    [weeks]
  );
  const waitingDocs = useMemo(
    () => extractDocTasks(weeks, docMeta).filter((d) => d.status === 'waiting'),
    [weeks, docMeta]
  );
  const activeShipments = useMemo(
    () => extractShipments(weeks).filter((s) => s.stage !== 'paid'),
    [weeks]
  );

  const copyLink = async (type: 'team' | 'director') => {
    const base = window.location.origin + window.location.pathname;
    const url = type === 'director' ? `${base}?view=director` : base;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedType(type);
      setTimeout(() => setCopiedType(null), 2000);
    } catch {
      setStatusMessage(`Shareable URL: ${url}`);
    }
  };

  const handleInviteSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inviteEmail.trim()) return;
    setInviteBusy(true);
    try {
      await onCreateInvite(inviteEmail.trim(), inviteName.trim(), inviteRole);
      setInviteEmail('');
      setStatusMessage('Invite saved. That Google account can now join the live shared workspace.');
    } finally {
      setInviteBusy(false);
    }
  };

  const handleRestoreFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as LocalWorkbookSnapshot;
      if (!parsed?.months?.length || !parsed?.weeks?.length) {
        setStatusMessage('Invalid backup file format.');
        return;
      }
      await onRestoreJsonBackup(parsed);
      setStatusMessage('PC backup restored successfully.');
    } catch {
      setStatusMessage('Could not read the selected JSON backup file.');
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleThresholdSave = async () => {
    await onSaveThresholds(Number(onTrackInput) || 95, Number(atRiskInput) || 80);
    setThresholdSaved(true);
    setTimeout(() => setThresholdSaved(false), 2000);
  };

  const handlePushCloud = async () => {
    setPushBusy(true);
    try {
      await onPushLocalToCloud();
      setStatusMessage('Local PC data synced to the shared cloud workspace.');
    } finally {
      setPushBusy(false);
    }
  };

  const groups: Array<{ label: string; members: RosterOfficer[] }> = [
    { label: 'Management', members: [DIRECTOR_PROFILE] },
    { label: 'Supervisor', members: TEAM_ROSTER.filter((m) => m.department === 'Supervisor') },
    { label: 'Logistics', members: TEAM_ROSTER.filter((m) => m.department === 'Logistics') },
    {
      label: 'Documentation',
      members: TEAM_ROSTER.filter((m) => m.department === 'Documentation'),
    },
  ];

  return (
    <div className="space-y-5">
      <PageHeader
        icon={<Users className="w-3.5 h-3.5" />}
        eyebrow="Logistics and Documentation"
        title="Team"
        subtitle="Kirubel plus six team officers across Logistics and Documentation. Open items show what is on each person right now."
        actions={
          <>
            <button
              type="button"
              onClick={() => copyLink('team')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[10px] border border-[var(--line2)] bg-[var(--surface)] text-xs font-bold text-[var(--fg)] hover:bg-[var(--soft)]"
            >
              {copiedType === 'team' ? (
                <Check className="w-3.5 h-3.5 text-[var(--good)]" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              {copiedType === 'team' ? 'Copied Team Link' : 'Copy Team Link'}
            </button>
            <button
              type="button"
              onClick={() => copyLink('director')}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-[10px] bg-[var(--brand)] text-white text-xs font-bold hover:bg-[var(--brand-d)]"
            >
              {copiedType === 'director' ? (
                <Check className="w-3.5 h-3.5" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              {copiedType === 'director'
                ? 'Copied Kirubel Link'
                : 'Copy Director Link (Kirubel)'}
            </button>
          </>
        }
      />

      {statusMessage && (
        <div className="bg-[var(--brand-t)] border border-[var(--brand-t2)] text-[var(--brand-fg)] rounded-xl px-4 py-3 text-xs font-bold">
          {statusMessage}
        </div>
      )}

      {/* Full Team Workload & Completion Scorecard */}
      <TeamScorecard weeks={weeks} docMeta={docMeta} />

      {/* Grouped Team Cards */}
      <div className="space-y-4">
        {groups.map((grp) => (
          <div key={grp.label}>
            <div className="text-[10.5px] tracking-[0.14em] uppercase text-[var(--faint)] font-bold px-0.5 mb-2">
              {grp.label}
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
              {grp.members.map((person) => {
                const isMe = activeOfficerName === person.name;
                const oa = openActions.filter((a) =>
                  a.owner.toLowerCase().includes(person.name.toLowerCase())
                );
                const od = oa.filter((a) => isIsoDate(a.due) && a.due < today);
                const dw = waitingDocs.filter((d) =>
                  d.owner.toLowerCase().includes(person.name.toLowerCase())
                );
                const sh = activeShipments.filter((s) =>
                  s.owner.toLowerCase().includes(person.name.toLowerCase())
                );

                return (
                  <button
                    key={person.id}
                    type="button"
                    onClick={() => onSelectOfficer(person)}
                    className={`text-left flex items-start gap-3.5 p-4 rounded-2xl bg-[var(--surface)] dbc-shadow transition-colors cursor-pointer ${
                      isMe
                        ? 'border-2 border-[var(--brand)]'
                        : 'border border-[var(--line)] hover:border-[var(--line2)]'
                    }`}
                  >
                    <OfficerAvatar name={person.name} size="lg" />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 className="text-base font-extrabold text-[var(--fg)]">{person.name}</h3>
                        {isMe && <StatusLabel status="You" tone="good" />}
                      </div>
                      <div className="mt-1 flex items-center gap-1.5 flex-wrap">
                        <StatusLabel status={person.roleTitle} tone="neutral" />
                      </div>
                      {person.email && (
                        <div className="mt-1.5 text-[11px] font-mono text-[var(--brand-fg)] truncate">
                          {person.email}
                        </div>
                      )}
                      <p className="text-xs text-[var(--muted)] mt-2 leading-relaxed">{person.focus}</p>
                      <div className="flex flex-wrap gap-1.5 mt-2.5">
                        <StatusLabel
                          status={`${oa.length} open actions`}
                          tone={od.length > 0 ? 'bad' : 'neutral'}
                        />
                        <StatusLabel status={`${dw.length} documents`} tone="neutral" />
                        <StatusLabel status={`${sh.length} shipments`} tone="neutral" />
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>

      {/* PC Storage & Thresholds */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-2">
        <div className="bg-[var(--surface)] border border-[var(--line)] rounded-2xl p-5 dbc-shadow space-y-4">
          <div className="flex items-center gap-2">
            <HardDrive className="w-4 h-4 text-[var(--brand-fg)]" />
            <h3 className="text-sm font-extrabold text-[var(--fg)]">
              PC Storage, Backup &amp; Offline Exports
            </h3>
          </div>
          <p className="text-xs text-[var(--muted)] leading-relaxed">
            Every change is automatically saved in this browser&apos;s local PC storage so it works anytime—even offline. Download a portable backup file, PDF report, or standalone HTML summary to share by email or WhatsApp.
          </p>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={onDownloadJsonBackup}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-[10px] border border-[var(--line2)] bg-[var(--surface)] text-xs font-bold text-[var(--fg)] hover:bg-[var(--soft)]"
            >
              <Download className="w-3.5 h-3.5" />
              Save PC Backup (.json)
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-[10px] border border-[var(--line2)] bg-[var(--surface)] text-xs font-bold text-[var(--fg)] hover:bg-[var(--soft)]"
            >
              <Upload className="w-3.5 h-3.5" />
              Restore Backup (.json)
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="application/json"
              onChange={handleRestoreFile}
              className="hidden"
            />
            <button
              type="button"
              onClick={onExportPdfReport}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-[10px] bg-[var(--brand)] text-white text-xs font-bold hover:bg-[var(--brand-d)]"
            >
              <Download className="w-3.5 h-3.5" />
              Download PDF Report
            </button>
            <button
              type="button"
              onClick={onExportHtmlReport}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-[10px] border border-[var(--line2)] bg-[var(--surface)] text-xs font-bold text-[var(--fg)] hover:bg-[var(--soft)]"
            >
              <FileCode2 className="w-3.5 h-3.5" />
              Offline HTML Report
            </button>
            {isCloudMode && isSupervisor && (
              <button
                type="button"
                onClick={handlePushCloud}
                disabled={pushBusy}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-[10px] bg-[var(--brand-t)] border border-[var(--brand-t2)] text-[var(--brand-fg)] text-xs font-bold hover:bg-[var(--brand-t2)]"
              >
                <CloudUpload className="w-3.5 h-3.5" />
                {pushBusy ? 'Syncing...' : 'Push Local PC Data to Cloud'}
              </button>
            )}
          </div>
        </div>

        <div className="bg-[var(--surface)] border border-[var(--line)] rounded-2xl p-5 dbc-shadow space-y-4">
          <h3 className="text-sm font-extrabold text-[var(--fg)]">
            Health Status Threshold Rules
          </h3>
          <p className="text-xs text-[var(--muted)]">
            Controls automatic ON TRACK / AT RISK / BEHIND status badges across all dashboards and monthly targets.
          </p>
          <div className="grid grid-cols-2 gap-3">
            <label className="block space-y-1">
              <span className="text-xs font-bold text-[var(--good)]">ON TRACK ≥ (%)</span>
              <input
                type="number"
                value={onTrackInput}
                onChange={(e) => setOnTrackInput(Number(e.target.value))}
                className="w-full px-3 py-2 text-xs bg-[var(--bg)] border border-[var(--line2)] rounded-[10px] font-mono-nums"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-bold text-[var(--warn)]">AT RISK ≥ (%)</span>
              <input
                type="number"
                value={atRiskInput}
                onChange={(e) => setAtRiskInput(Number(e.target.value))}
                className="w-full px-3 py-2 text-xs bg-[var(--bg)] border border-[var(--line2)] rounded-[10px] font-mono-nums"
              />
            </label>
          </div>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={handleThresholdSave}
              className="px-4 py-2 rounded-[10px] bg-[var(--brand)] text-white text-xs font-bold hover:bg-[var(--brand-d)]"
            >
              Update Rules
            </button>
            {thresholdSaved && (
              <span className="text-xs font-bold text-[var(--good)]">Thresholds updated</span>
            )}
          </div>
        </div>
      </div>

      {/* Cloud Sync & Access */}
      <div className="bg-[var(--surface)] border border-[var(--line)] rounded-2xl p-5 dbc-shadow space-y-4">
        <div className="border-b border-[var(--line)] pb-3">
          <h3 className="text-sm font-extrabold text-[var(--fg)]">
            Cloud Sync &amp; Email Access ({isCloudMode ? 'Live Cloud Active' : 'Local PC Mode'})
          </h3>
          <p className="text-xs text-[var(--muted)] mt-0.5 leading-relaxed">
            {userEmail
              ? `Signed in as ${userEmail}. Any @dayebensacoffee.com Google email joins automatically.`
              : 'Sign in with Google from your user menu to sync edits across all 7 PCs in real time.'}{' '}
            Team mapping: <b>Kirubel</b> (kirubel@), <b>Emnet Girma</b> (operations@), <b>Rhobot</b> (export@), and{' '}
            <b>Bontu, Bereket, Chaltu &amp; George</b> sharing <b>Docs@dayebensacoffee.com</b> across 4 PCs.
          </p>
        </div>

        {isCloudMode && isSupervisor && (
          <form onSubmit={handleInviteSubmit} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end">
            <label className="sm:col-span-5 block space-y-1">
              <span className="text-xs font-bold text-[var(--muted)]">Team Member Google Email</span>
              <input
                type="email"
                required
                value={inviteEmail}
                onChange={(e) => setInviteEmail(e.target.value)}
                placeholder="name@gmail.com"
                className="w-full px-3 py-2 text-xs bg-[var(--bg)] border border-[var(--line2)] rounded-[10px]"
              />
            </label>
            <label className="sm:col-span-3 block space-y-1">
              <span className="text-xs font-bold text-[var(--muted)]">Officer Name</span>
              <input
                type="text"
                required
                value={inviteName}
                onChange={(e) => setInviteName(e.target.value)}
                placeholder="Rhobot"
                className="w-full px-3 py-2 text-xs bg-[var(--bg)] border border-[var(--line2)] rounded-[10px]"
              />
            </label>
            <label className="sm:col-span-2 block space-y-1">
              <span className="text-xs font-bold text-[var(--muted)]">Role</span>
              <select
                value={inviteRole}
                onChange={(e) => setInviteRole(e.target.value)}
                className="w-full px-2.5 py-2 text-xs bg-[var(--bg)] border border-[var(--line2)] rounded-[10px]"
              >
                <option value="Senior Logistics">Senior Logistics</option>
                <option value="Junior Logistics">Junior Logistics</option>
                <option value="Senior Documentation">Senior Documentation</option>
                <option value="Junior Documentation Officer">Junior Documentation Officer</option>
                <option value="Logistics & Documentation Supervisor">Supervisor</option>
              </select>
            </label>
            <button
              type="submit"
              disabled={inviteBusy}
              className="sm:col-span-2 inline-flex items-center justify-center gap-1 px-3 py-2 rounded-[10px] bg-[var(--brand)] text-white text-xs font-bold hover:bg-[var(--brand-d)]"
            >
              <Plus className="w-3.5 h-3.5" />
              Invite
            </button>
          </form>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
          <div className="border border-[var(--line)] rounded-xl p-3.5 space-y-2">
            <div className="font-bold text-[var(--fg)]">Connected Cloud Members ({members.length})</div>
            {members.length === 0 ? (
              <p className="text-[var(--muted)]">No cloud members loaded yet.</p>
            ) : (
              <div className="divide-y divide-[var(--line)]">
                {members.map((m) => (
                  <div key={m.uid} className="py-1.5 flex justify-between">
                    <span className="font-semibold text-[var(--fg)]">{m.displayName}</span>
                    <span className="text-[var(--muted)]">{m.teamRole}</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="border border-[var(--line)] rounded-xl p-3.5 space-y-2">
            <div className="font-bold text-[var(--fg)]">Pending Email Invites ({invites.length})</div>
            {invites.length === 0 ? (
              <p className="text-[var(--muted)]">No external email invites added.</p>
            ) : (
              <div className="divide-y divide-[var(--line)]">
                {invites.map((inv) => (
                  <div key={inv.emailLower} className="py-1.5 flex items-center justify-between gap-2">
                    <div>
                      <span className="font-semibold text-[var(--fg)]">{inv.teamMemberName}</span> ·{' '}
                      <span className="text-[var(--muted)]">{inv.emailLower}</span>
                    </div>
                    {isSupervisor && (
                      <button
                        type="button"
                        onClick={() => onDeleteInvite(inv.emailLower)}
                        className="p-1 text-[var(--faint)] hover:text-[var(--bad)]"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
