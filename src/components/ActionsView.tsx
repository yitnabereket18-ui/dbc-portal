import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Pencil,
  Plus,
  Users,
} from 'lucide-react';
import { ChallengeCode, WeeklyEntry } from '../types/logistics';
import {
  ACTION_OWNERS,
  CHALLENGE_CODE_LABELS,
  dayDiffIso,
  defaultActiveWeekId,
  extractActions,
  formatDateWithYear,
  isIsoDate,
  todayIso,
  UnifiedActionItem,
} from '../utils/portalHelpers';
import { ModalDialog, OfficerAvatar, PageHeader, StatTile } from './PortalPrimitives';
import { DatePickerCell } from './DatePickerCell';
import { StatusLabel } from './StatusText';

interface ActionsViewProps {
  weeks: WeeklyEntry[];
  activeOfficerName: string;
  onSaveWeek: (week: WeeklyEntry) => Promise<void> | void;
  onLogActivity: (text: string) => void;
  externalModalOpen?: boolean;
  onCloseExternalModal?: () => void;
}

type ActionFilter = 'open' | 'overdue' | 'mgmt' | 'closed';

export const ActionsView: React.FC<ActionsViewProps> = ({
  weeks,
  activeOfficerName,
  onSaveWeek,
  onLogActivity,
  externalModalOpen,
  onCloseExternalModal,
}) => {
  const [filter, setFilter] = useState<ActionFilter>('open');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<UnifiedActionItem | null>(null);
  const [formErr, setFormErr] = useState('');

  const [form, setForm] = useState<{
    title: string;
    action: string;
    owner: string;
    due: string;
    code: ChallengeCode;
    escalate: 'no' | 'yes';
    why: string;
  }>({
    title: '',
    action: '',
    owner: activeOfficerName || 'Emnet Girma',
    due: '',
    code: 'DOC',
    escalate: 'no',
    why: '',
  });

  const today = todayIso();
  const allActions = useMemo(() => extractActions(weeks), [weeks]);
  const openActions = useMemo(() => allActions.filter((a) => a.status !== 'Closed'), [allActions]);
  const overdueActions = useMemo(
    () => openActions.filter((a) => isIsoDate(a.due) && a.due < today),
    [openActions, today]
  );
  const mgmtActions = useMemo(
    () => openActions.filter((a) => a.escalate || a.owner === 'Management'),
    [openActions]
  );
  const closedActions = useMemo(() => allActions.filter((a) => a.status === 'Closed'), [allActions]);

  const rows = useMemo(() => {
    const base =
      filter === 'open'
        ? openActions
        : filter === 'overdue'
        ? overdueActions
        : filter === 'mgmt'
        ? mgmtActions
        : closedActions;
    return [...base].sort((a, b) => (a.due || '9999').localeCompare(b.due || '9999'));
  }, [filter, openActions, overdueActions, mgmtActions, closedActions]);

  const openNew = () => {
    setEditing(null);
    setFormErr('');
    setForm({
      title: '',
      action: '',
      owner: activeOfficerName || 'Emnet Girma',
      due: '',
      code: 'DOC',
      escalate: 'no',
      why: '',
    });
    setModalOpen(true);
  };

  const openEdit = (a: UnifiedActionItem) => {
    setEditing(a);
    setFormErr('');
    setForm({
      title: a.title,
      action: a.action,
      owner: a.owner || 'Emnet Girma',
      due: a.due || '',
      code: a.code || '',
      escalate: a.escalate ? 'yes' : 'no',
      why: a.why || '',
    });
    setModalOpen(true);
  };

  React.useEffect(() => {
    if (externalModalOpen) openNew();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [externalModalOpen]);

  const closeModal = () => {
    setModalOpen(false);
    setEditing(null);
    setFormErr('');
    if (onCloseExternalModal) onCloseExternalModal();
  };

  const handleSave = async () => {
    const title = form.title.trim();
    if (!title) {
      setFormErr('Describe the action.');
      return;
    }

    const targetWeekId = editing?.weekId || defaultActiveWeekId(weeks);
    const wk = weeks.find((w) => w.id === targetWeekId);
    if (!wk) return;

    const next = structuredClone(wk);
    const isEscalate = form.escalate === 'yes' || form.owner === 'Management';

    if (editing && editing.source === 'escalation') {
      next.escalations[editing.index] = {
        decision: title,
        owner: form.owner || 'Management',
        neededBy: form.due,
      };
    } else if (editing && editing.source === 'challenge') {
      next.challenges[editing.index] = {
        ...next.challenges[editing.index],
        challenge: title,
        action: form.action.trim(),
        owner: form.owner,
        due: form.due,
        code: form.code,
        why: form.why.trim(),
        escalate: isEscalate,
      };
    } else {
      next.challenges = [
        ...next.challenges,
        {
          challenge: title,
          action: form.action.trim(),
          owner: form.owner,
          due: form.due,
          code: form.code,
          why: form.why.trim(),
          status: 'Open',
          escalate: isEscalate,
        },
      ];
    }

    await onSaveWeek(next);
    onLogActivity(`${activeOfficerName} ${editing ? 'updated' : 'added'} an action for ${form.owner}`);
    closeModal();
  };

  const handleDelete = async () => {
    if (!editing) return;
    const wk = weeks.find((w) => w.id === editing.weekId);
    if (!wk) return;
    const next = structuredClone(wk);

    if (editing.source === 'escalation') {
      next.escalations = next.escalations.filter((_, i) => i !== editing.index);
    } else {
      next.challenges = next.challenges.filter((_, i) => i !== editing.index);
    }
    await onSaveWeek(next);
    onLogActivity(`${activeOfficerName} removed an action: ${editing.title}`);
    closeModal();
  };

  const handleToggleClose = async (a: UnifiedActionItem) => {
    const wk = weeks.find((w) => w.id === a.weekId);
    if (!wk) return;
    const next = structuredClone(wk);

    if (a.source === 'escalation') {
      // Promote escalation to closed challenge so it stays in audit history
      next.escalations = next.escalations.filter((_, i) => i !== a.index);
      next.challenges = [
        ...next.challenges,
        {
          challenge: a.title,
          code: 'INT',
          why: a.why,
          action: a.action,
          owner: a.owner,
          due: a.due,
          status: 'Closed',
          escalate: true,
          closedAt: todayIso(),
        },
      ];
    } else if (next.challenges[a.index]) {
      const nextStatus = a.status === 'Closed' ? 'Open' : 'Closed';
      next.challenges[a.index] = {
        ...next.challenges[a.index],
        status: nextStatus,
        closedAt: nextStatus === 'Closed' ? todayIso() : '',
      };
    }

    await onSaveWeek(next);
    onLogActivity(
      `${activeOfficerName} ${a.status === 'Closed' ? 'reopened' : 'closed'} an action for ${a.owner}`
    );
  };

  return (
    <div className="space-y-4">
      <PageHeader
        icon={<CheckCircle2 className="w-3.5 h-3.5" />}
        eyebrow="Follow-up"
        title="Actions"
        subtitle="Problems, who owns them and when they are due. Items that need management are flagged."
        actions={
          <button
            type="button"
            onClick={openNew}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-[10px] bg-[var(--brand)] text-white text-xs font-bold hover:bg-[var(--brand-d)]"
          >
            <Plus className="w-4 h-4" />
            Add action
          </button>
        }
      />

      {/* 4 Interactive Filter Tiles */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <StatTile
          icon={<CheckCircle2 className="w-4 h-4" />}
          value={openActions.length}
          label="Open"
          sub="Still to do"
          active={filter === 'open'}
          onClick={() => setFilter('open')}
        />
        <StatTile
          icon={<AlertTriangle className="w-4 h-4" />}
          tone={overdueActions.length > 0 ? 'bad' : 'brand'}
          value={overdueActions.length}
          label="Overdue"
          sub="Past the due date"
          active={filter === 'overdue'}
          onClick={() => setFilter('overdue')}
        />
        <StatTile
          icon={<Users className="w-4 h-4" />}
          tone={mgmtActions.length > 0 ? 'warn' : 'brand'}
          value={mgmtActions.length}
          label="For management"
          sub="Waiting on a decision"
          active={filter === 'mgmt'}
          onClick={() => setFilter('mgmt')}
        />
        <StatTile
          icon={<Check className="w-4 h-4" />}
          value={closedActions.length}
          label="Closed"
          sub="Done"
          active={filter === 'closed'}
          onClick={() => setFilter('closed')}
        />
      </div>

      {/* Table */}
      <div className="bg-[var(--surface)] border border-[var(--line)] rounded-2xl p-2 dbc-shadow">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[660px] border-collapse">
            <thead>
              <tr className="border-b border-[var(--line)]">
                <th className="text-left text-[10.5px] font-bold uppercase tracking-[0.1em] text-[var(--faint)] px-3 py-2.5">
                  Action
                </th>
                <th className="text-left text-[10.5px] font-bold uppercase tracking-[0.1em] text-[var(--faint)] px-3 py-2.5">
                  Type
                </th>
                <th className="text-left text-[10.5px] font-bold uppercase tracking-[0.1em] text-[var(--faint)] px-3 py-2.5">
                  Owner
                </th>
                <th className="text-left text-[10.5px] font-bold uppercase tracking-[0.1em] text-[var(--faint)] px-3 py-2.5">
                  Due
                </th>
                <th className="px-3 py-2.5" />
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--line)]">
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-10 text-center text-[var(--muted)]">
                    <b className="block text-[15px] text-[var(--fg)] mb-1">Nothing here</b>
                    <span className="text-xs">No actions match this filter.</span>
                  </td>
                </tr>
              ) : (
                rows.map((a) => {
                  const late = a.status !== 'Closed' && isIsoDate(a.due) && a.due < today;
                  const codeLabel = a.code ? CHALLENGE_CODE_LABELS[a.code] || a.code : '';
                  return (
                    <tr key={a.uid} className="hover:bg-[var(--soft)] transition-colors">
                      <td className="px-3 py-3 min-w-[260px]">
                        <b className="block text-[13.5px] font-bold text-[var(--fg)]">{a.title}</b>
                        {a.action && (
                          <small className="block text-xs text-[var(--muted)]">Next: {a.action}</small>
                        )}
                        {a.why && (
                          <small className="block text-xs text-[var(--muted)]">Why: {a.why}</small>
                        )}
                      </td>
                      <td className="px-3 py-3">
                        {a.escalate || a.owner === 'Management' ? (
                          <StatusLabel status="Management" tone="warn" />
                        ) : codeLabel ? (
                          <StatusLabel status={codeLabel} tone="neutral" />
                        ) : (
                          '–'
                        )}
                      </td>
                      <td className="px-3 py-3">
                        <span className="inline-flex items-center gap-2 text-xs font-medium text-[var(--fg)]">
                          <OfficerAvatar name={a.owner} />
                          <span>{a.owner}</span>
                        </span>
                      </td>
                      <td className="px-3 py-3 text-[13px]">
                        {a.status === 'Closed' ? (
                          <StatusLabel status="Closed" tone="good" />
                        ) : (
                          <span>
                            <span className={late ? 'text-[var(--bad)] font-bold' : 'text-[var(--fg)]'}>
                              {a.due ? formatDateWithYear(a.due) : 'No date'}
                            </span>
                            {late && (
                              <small className="block text-xs text-[var(--bad)] font-bold">
                                {dayDiffIso(today, a.due)} days overdue
                              </small>
                            )}
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-3">
                        <div className="flex items-center justify-end gap-1.5 flex-wrap">
                          {a.status === 'Closed' ? (
                            <button
                              type="button"
                              onClick={() => handleToggleClose(a)}
                              className="px-2.5 py-1 rounded-lg border border-[var(--line2)] bg-[var(--surface)] text-[var(--fg)] text-xs font-bold hover:bg-[var(--soft)]"
                            >
                              Reopen
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleToggleClose(a)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[var(--brand-t)] border border-[var(--brand-t2)] text-[var(--brand-fg)] text-xs font-bold hover:bg-[var(--brand-t2)]"
                            >
                              <Check className="w-3.5 h-3.5" />
                              Close
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => openEdit(a)}
                            aria-label="Edit action"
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

      {/* Add / Edit Action Modal */}
      {modalOpen && (
        <ModalDialog
          icon={<CheckCircle2 className="w-4 h-4" />}
          title={editing ? 'Edit action' : 'Add action'}
          subtitle="Something that must be done, by someone, by a date"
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
            <label className="block sm:col-span-2">
              <span className="block text-xs font-bold text-[var(--muted)] mb-1">
                What is the problem or task? *
              </span>
              <input
                type="text"
                value={form.title}
                onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
                className="w-full px-3 py-2 text-xs border border-[var(--line2)] rounded-[10px]"
              />
            </label>
            <label className="block sm:col-span-2">
              <span className="block text-xs font-bold text-[var(--muted)] mb-1">
                What will be done?
              </span>
              <input
                type="text"
                value={form.action}
                onChange={(e) => setForm((f) => ({ ...f, action: e.target.value }))}
                className="w-full px-3 py-2 text-xs border border-[var(--line2)] rounded-[10px]"
              />
            </label>
            <label className="block">
              <span className="block text-xs font-bold text-[var(--muted)] mb-1">Who owns it?</span>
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
              <span className="block text-xs font-bold text-[var(--muted)] mb-1">Due date</span>
              <DatePickerCell
                fullYear
                value={form.due}
                onChange={(nextIso) => setForm((f) => ({ ...f, due: nextIso }))}
                placeholder="Pick due date"
                ariaLabel="Action due date"
                className="px-3 py-2 border-[var(--line2)] rounded-[10px] bg-[var(--surface)]"
              />
            </div>
            <label className="block">
              <span className="block text-xs font-bold text-[var(--muted)] mb-1">Type</span>
              <select
                value={form.code}
                onChange={(e) => setForm((f) => ({ ...f, code: e.target.value as ChallengeCode }))}
                className="w-full px-3 py-2 text-xs border border-[var(--line2)] rounded-[10px]"
              >
                <option value="">Not set</option>
                {Object.entries(CHALLENGE_CODE_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="block text-xs font-bold text-[var(--muted)] mb-1">
                Needs a management decision?
              </span>
              <select
                value={form.escalate}
                onChange={(e) =>
                  setForm((f) => ({ ...f, escalate: e.target.value as 'no' | 'yes' }))
                }
                className="w-full px-3 py-2 text-xs border border-[var(--line2)] rounded-[10px]"
              >
                <option value="no">No</option>
                <option value="yes">Yes, escalate</option>
              </select>
            </label>
            <label className="block sm:col-span-2">
              <span className="block text-xs font-bold text-[var(--muted)] mb-1">
                Why is it happening?
              </span>
              <input
                type="text"
                value={form.why}
                onChange={(e) => setForm((f) => ({ ...f, why: e.target.value }))}
                className="w-full px-3 py-2 text-xs border border-[var(--line2)] rounded-[10px]"
              />
            </label>
          </div>
        </ModalDialog>
      )}
    </div>
  );
};
