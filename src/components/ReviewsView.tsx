import React, { useEffect, useMemo, useState } from 'react';
import { Check, Download, Save } from 'lucide-react';
import { ComputedPeriodRollup, PeriodReview } from '../types/logistics';
import { StatusLabel } from './StatusText';

interface ReviewsViewProps {
  reviews: PeriodReview[];
  rollups: ComputedPeriodRollup[];
  onSaveReview: (review: PeriodReview) => Promise<void> | void;
  onExportReviewsPdf: (focusReviewKey?: PeriodReview['reviewKey']) => void;
}

export const ReviewsView: React.FC<ReviewsViewProps> = ({
  reviews,
  rollups,
  onSaveReview,
  onExportReviewsPdf,
}) => {
  const sortedReviews = useMemo(() => [...reviews].sort((a, b) => a.order - b.order), [reviews]);
  const [drafts, setDrafts] = useState<Record<string, PeriodReview>>({});
  const [dirtyKeys, setDirtyKeys] = useState<Record<string, boolean>>({});
  const [savingKey, setSavingKey] = useState<string | null>(null);
  const [savedKey, setSavedKey] = useState<string | null>(null);

  useEffect(() => {
    const map: Record<string, PeriodReview> = {};
    for (const r of sortedReviews) {
      map[r.reviewKey] = structuredClone(r);
    }
    setDrafts(map);
    setDirtyKeys({});
  }, [sortedReviews]);

  const rollupMap = useMemo(() => new Map(rollups.map((p) => [p.key, p])), [rollups]);

  const updateField = (
    key: PeriodReview['reviewKey'],
    field: 'summary' | 'highlights' | 'risks' | 'correctiveActions' | 'supervisorSignOff',
    value: string
  ) => {
    const limit = field === 'supervisorSignOff' ? 200 : 2000;
    setDrafts((prev) => ({
      ...prev,
      [key]: {
        ...prev[key],
        [field]: value.slice(0, limit),
      },
    }));
    setDirtyKeys((prev) => ({ ...prev, [key]: true }));
    setSavedKey(null);
  };

  const handleSave = async (key: PeriodReview['reviewKey']) => {
    const item = drafts[key];
    if (!item) return;
    setSavingKey(key);
    try {
      await onSaveReview(item);
      setDirtyKeys((prev) => ({ ...prev, [key]: false }));
      setSavedKey(key);
    } finally {
      setSavingKey(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="bg-[var(--surface)] border border-[var(--line)] rounded-2xl p-4 sm:p-5 dbc-shadow flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h3 className="text-base font-extrabold text-[var(--fg)]">
            Quarterly &amp; Half-Year Executive Reviews
          </h3>
          <p className="text-xs text-[var(--muted)] mt-0.5">
            Narrative summaries for Q1–Q4 and H1–H2. Saved reviews feed directly into Kirubel&apos;s Director Brief and PDF reports.
          </p>
        </div>
        <button
          type="button"
          onClick={() => onExportReviewsPdf()}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-[10px] bg-[var(--brand)] text-white text-xs font-bold hover:bg-[var(--brand-d)] whitespace-nowrap shrink-0 self-start sm:self-auto"
        >
          <Download className="w-3.5 h-3.5" />
          Download All Reviews PDF
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {sortedReviews.map((orig) => {
          const draft = drafts[orig.reviewKey] || orig;
          const rollup = rollupMap.get(orig.reviewKey);
          const isDirty = Boolean(dirtyKeys[orig.reviewKey]);

          return (
            <div
              key={orig.reviewKey}
              className="bg-[var(--surface)] border border-[var(--line)] rounded-2xl p-5 dbc-shadow space-y-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--line)] pb-3">
                <div>
                  <div className="flex items-center gap-2">
                    <h4 className="text-base font-extrabold text-[var(--fg)]">{draft.label}</h4>
                    <span className="text-xs text-[var(--muted)] font-mono-nums">
                      ({draft.periodRange})
                    </span>
                  </div>
                  {rollup && (
                    <div className="flex items-center gap-2 text-xs text-[var(--muted)] mt-1 font-mono-nums">
                      <span>
                        Actual: <strong className="text-[var(--fg)]">{rollup.actual ?? 0}</strong> /{' '}
                        {rollup.plan.toFixed(2)} (
                        {rollup.pct !== null ? `${Math.round(rollup.pct)}%` : '0%'})
                      </span>
                      <span>·</span>
                      <StatusLabel status={rollup.status} />
                    </div>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  {savedKey === orig.reviewKey && (
                    <span className="inline-flex items-center gap-1 text-xs font-bold text-[var(--good)]">
                      <Check className="w-3.5 h-3.5" /> Saved
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => onExportReviewsPdf(orig.reviewKey)}
                    title={`Download ${orig.label} PDF`}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-[10px] border border-[var(--line2)] bg-[var(--surface)] text-xs font-bold text-[var(--fg)] hover:bg-[var(--soft)] whitespace-nowrap"
                  >
                    <Download className="w-3.5 h-3.5" />
                    PDF
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSave(orig.reviewKey)}
                    disabled={savingKey === orig.reviewKey}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[10px] text-xs font-bold transition-colors whitespace-nowrap ${
                      isDirty
                        ? 'bg-[var(--brand)] text-white hover:bg-[var(--brand-d)]'
                        : 'bg-[var(--soft)] text-[var(--fg)] border border-[var(--line2)] hover:bg-[var(--brand-t)]'
                    }`}
                  >
                    <Save className="w-3.5 h-3.5" />
                    {savingKey === orig.reviewKey ? 'Saving...' : 'Save Review'}
                  </button>
                </div>
              </div>

              <div className="space-y-3">
                <label className="block space-y-1">
                  <span className="text-xs font-bold text-[var(--fg)]">Period Summary</span>
                  <textarea
                    rows={2}
                    value={draft.summary}
                    onChange={(e) => updateField(orig.reviewKey, 'summary', e.target.value)}
                    placeholder="Key container, sales, and operational summary..."
                    className="w-full px-3 py-2 text-xs bg-[var(--bg)] border border-[var(--line2)] rounded-[10px] focus:outline-none focus:border-[var(--brand)]"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-xs font-bold text-[var(--fg)]">Highlights &amp; Wins</span>
                  <textarea
                    rows={2}
                    value={draft.highlights}
                    onChange={(e) => updateField(orig.reviewKey, 'highlights', e.target.value)}
                    placeholder="What went well..."
                    className="w-full px-3 py-2 text-xs bg-[var(--bg)] border border-[var(--line2)] rounded-[10px] focus:outline-none focus:border-[var(--brand)]"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-xs font-bold text-[var(--fg)]">Key Risks &amp; Bottlenecks</span>
                  <textarea
                    rows={2}
                    value={draft.risks}
                    onChange={(e) => updateField(orig.reviewKey, 'risks', e.target.value)}
                    placeholder="Main risks..."
                    className="w-full px-3 py-2 text-xs bg-[var(--bg)] border border-[var(--line2)] rounded-[10px] focus:outline-none focus:border-[var(--brand)]"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-xs font-bold text-[var(--fg)]">Corrective Actions</span>
                  <textarea
                    rows={2}
                    value={draft.correctiveActions}
                    onChange={(e) =>
                      updateField(orig.reviewKey, 'correctiveActions', e.target.value)
                    }
                    placeholder="Recovery plan and owner focus..."
                    className="w-full px-3 py-2 text-xs bg-[var(--bg)] border border-[var(--line2)] rounded-[10px] focus:outline-none focus:border-[var(--brand)]"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-xs font-bold text-[var(--muted)]">Supervisor Sign-Off</span>
                  <input
                    type="text"
                    value={draft.supervisorSignOff}
                    onChange={(e) =>
                      updateField(orig.reviewKey, 'supervisorSignOff', e.target.value)
                    }
                    placeholder="Emnet Girma"
                    className="w-full px-3 py-1.5 text-xs bg-[var(--bg)] border border-[var(--line2)] rounded-[10px] focus:outline-none focus:border-[var(--brand)]"
                  />
                </label>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
