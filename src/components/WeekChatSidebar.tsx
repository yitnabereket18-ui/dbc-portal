import React, { useMemo, useState } from 'react';
import { CheckCircle2, MessageSquare, RotateCcw, Send, Trash2 } from 'lucide-react';
import { CommentTopicTag, WeekComment } from '../types/logistics';
import { DIRECTOR_PROFILE, TEAM_ROSTER } from '../data/initialWorkbook';
import { OfficerAvatar } from './PortalPrimitives';

interface WeekChatSidebarProps {
  weekId: string;
  weekNo: number;
  comments: WeekComment[];
  activeOfficerName: string;
  isCloudMode: boolean;
  isSupervisor: boolean;
  currentUserUid: string | null;
  onAddComment: (input: {
    weekId: string;
    authorName: string;
    authorRole: string;
    tag: CommentTopicTag;
    message: string;
  }) => Promise<void> | void;
  onToggleResolved: (comment: WeekComment) => Promise<void> | void;
  onDeleteComment: (commentId: string) => Promise<void> | void;
}

const TOPIC_TAGS: CommentTopicTag[] = [
  'Bottleneck',
  'B/L & Docs',
  'Bank & Pay',
  'Vessel',
  'Decision',
];

function formatCommentTime(iso: string): string {
  try {
    const d = new Date(iso);
    return d.toLocaleString('en-GB', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

export const WeekChatSidebar: React.FC<WeekChatSidebarProps> = ({
  weekId,
  weekNo,
  comments,
  activeOfficerName,
  isCloudMode,
  isSupervisor,
  currentUserUid,
  onAddComment,
  onToggleResolved,
  onDeleteComment,
}) => {
  const participants = useMemo(() => [DIRECTOR_PROFILE, ...TEAM_ROSTER], []);
  const [speakerName, setSpeakerName] = useState<string>(activeOfficerName || 'Emnet Girma');
  const [tag, setTag] = useState<CommentTopicTag>('Bottleneck');
  const [message, setMessage] = useState('');
  const [filterMode, setFilterMode] = useState<'all' | 'open'>('all');
  const [sending, setSending] = useState(false);

  const weekComments = useMemo(
    () =>
      comments
        .filter((c) => c.weekId === weekId)
        .sort((a, b) => a.createdAtIso.localeCompare(b.createdAtIso)),
    [comments, weekId]
  );

  const openCount = useMemo(
    () => weekComments.filter((c) => !c.resolved).length,
    [weekComments]
  );

  const visibleComments = useMemo(
    () => (filterMode === 'open' ? weekComments.filter((c) => !c.resolved) : weekComments),
    [weekComments, filterMode]
  );

  const handleSubmit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const trimmed = message.trim();
    if (!trimmed || sending) return;

    const person = participants.find((p) => p.name === speakerName) || TEAM_ROSTER[0];
    setSending(true);
    try {
      await onAddComment({
        weekId,
        authorName: person.name,
        authorRole: person.roleTitle,
        tag,
        message: trimmed.slice(0, 1000),
      });
      setMessage('');
    } finally {
      setSending(false);
    }
  };

  return (
    <aside className="bg-[var(--surface)] border border-[var(--line)] rounded-2xl dbc-shadow flex flex-col xl:sticky xl:top-20 xl:max-h-[calc(100vh-6.5rem)] overflow-hidden">
      <div className="px-4 py-3.5 border-b border-[var(--line)] space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <MessageSquare className="w-4 h-4 text-[var(--brand-fg)] shrink-0" />
            <h3 className="text-sm font-extrabold text-[var(--fg)] truncate">
              Week {weekNo} Team Chat
            </h3>
          </div>
          <span className="text-[11px] font-bold text-[var(--brand-fg)] shrink-0">
            {isCloudMode ? 'Live Sync' : 'Local PC'}
          </span>
        </div>

        <div className="flex items-center justify-between gap-2 text-xs">
          <span className="text-[var(--muted)]">
            Discuss bottlenecks with Kirubel &amp; team
          </span>
          <div className="flex items-center border border-[var(--line2)] rounded-lg overflow-hidden bg-[var(--bg)] shrink-0">
            <button
              type="button"
              onClick={() => setFilterMode('all')}
              className={`px-2 py-0.5 text-[11px] font-bold ${
                filterMode === 'all' ? 'bg-[var(--brand)] text-white' : 'text-[var(--muted)]'
              }`}
            >
              All ({weekComments.length})
            </button>
            <button
              type="button"
              onClick={() => setFilterMode('open')}
              className={`px-2 py-0.5 text-[11px] font-bold ${
                filterMode === 'open' ? 'bg-[var(--brand)] text-white' : 'text-[var(--muted)]'
              }`}
            >
              Open ({openCount})
            </button>
          </div>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-3.5 space-y-3 min-h-[220px] max-h-[420px] xl:max-h-none bg-[var(--bg)]">
        {visibleComments.length === 0 ? (
          <div className="py-8 text-center space-y-1">
            <p className="text-xs font-bold text-[var(--fg)]">
              {filterMode === 'open'
                ? 'No open bottleneck notes for this week.'
                : `No team comments yet for Week ${weekNo}.`}
            </p>
            <p className="text-[11px] text-[var(--muted)]">
              Post a shipment delay, B/L hold, or question for Kirubel below.
            </p>
          </div>
        ) : (
          visibleComments.map((c) => {
            const canDelete =
              isSupervisor ||
              !isCloudMode ||
              (currentUserUid !== null && c.authorUid === currentUserUid);
            const isDirector = c.authorName === 'Kirubel';
            return (
              <div
                key={c.id}
                className={`rounded-xl border p-3 space-y-1.5 ${
                  c.resolved
                    ? 'bg-[var(--soft)] border-[var(--line2)] opacity-75'
                    : isDirector
                    ? 'bg-[var(--warn-bg)]/45 border-[var(--warn)]/40'
                    : 'bg-[var(--surface)] border-[var(--line)]'
                }`}
              >
                <div className="flex items-center gap-2">
                  <OfficerAvatar name={c.authorName} />
                  <div className="text-[11px] text-[var(--muted)] leading-snug min-w-0">
                    <strong className="text-[var(--fg)] text-xs">{c.authorName}</strong>{' '}
                    <span>· {c.tag}</span>
                    <span className="block font-mono-nums text-[10.5px]">
                      {formatCommentTime(c.createdAtIso)}
                    </span>
                  </div>
                </div>

                <p className="text-xs text-[var(--fg)] whitespace-pre-wrap leading-relaxed">
                  {c.message}
                </p>

                <div className="flex items-center justify-between pt-1.5 border-t border-[var(--line)]">
                  <button
                    type="button"
                    onClick={() => onToggleResolved(c)}
                    className={`inline-flex items-center gap-1 text-[11px] font-bold hover:underline ${
                      c.resolved ? 'text-[var(--muted)]' : 'text-[var(--brand-fg)]'
                    }`}
                  >
                    {c.resolved ? (
                      <>
                        <RotateCcw className="w-3 h-3" /> Reopen
                      </>
                    ) : (
                      <>
                        <CheckCircle2 className="w-3 h-3" /> Mark Resolved
                      </>
                    )}
                  </button>

                  {canDelete && (
                    <button
                      type="button"
                      onClick={() => onDeleteComment(c.id)}
                      className="text-[var(--faint)] hover:text-[var(--bad)] p-0.5"
                      title="Delete comment"
                      aria-label="Delete comment"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>

      <form onSubmit={handleSubmit} className="p-3.5 border-t border-[var(--line)] bg-[var(--surface)] space-y-2.5">
        <div className="grid grid-cols-2 gap-2">
          <label className="block">
            <span className="sr-only">Posting as</span>
            <select
              value={speakerName}
              onChange={(e) => setSpeakerName(e.target.value)}
              className="w-full px-2.5 py-1.5 text-xs bg-[var(--bg)] border border-[var(--line2)] rounded-lg text-[var(--fg)] font-semibold focus:outline-none focus:border-[var(--brand)]"
            >
              {participants.map((p) => (
                <option key={p.id} value={p.name}>
                  As: {p.name}
                </option>
              ))}
            </select>
          </label>

          <label className="block">
            <span className="sr-only">Topic</span>
            <select
              value={tag}
              onChange={(e) => setTag(e.target.value as CommentTopicTag)}
              className="w-full px-2.5 py-1.5 text-xs bg-[var(--bg)] border border-[var(--line2)] rounded-lg text-[var(--fg)] focus:outline-none focus:border-[var(--brand)]"
            >
              {TOPIC_TAGS.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="flex items-end gap-2">
          <textarea
            rows={2}
            value={message}
            onChange={(e) => setMessage(e.target.value.slice(0, 1000))}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                void handleSubmit();
              }
            }}
            placeholder={`Note a bottleneck for Week ${weekNo}...`}
            className="flex-1 px-3 py-2 text-xs bg-[var(--bg)] border border-[var(--line2)] rounded-lg resize-none focus:outline-none focus:border-[var(--brand)]"
          />
          <button
            type="submit"
            disabled={!message.trim() || sending}
            className="inline-flex items-center justify-center gap-1 px-3 py-2 h-[52px] rounded-lg bg-[var(--brand)] text-white text-xs font-bold hover:bg-[var(--brand-d)] disabled:opacity-40 shrink-0"
          >
            <Send className="w-3.5 h-3.5" />
            Send
          </button>
        </div>
      </form>
    </aside>
  );
};
