import React, { useState } from 'react';
import { Check, Trash2, X } from 'lucide-react';
import { officerHue, officerInitials } from '../utils/portalHelpers';

export const OfficerAvatar: React.FC<{
  name?: string | null;
  size?: 'sm' | 'lg';
}> = ({ name, size = 'sm' }) => {
  const hue = officerHue(name);
  const initials = officerInitials(name);
  const dim = size === 'lg' ? 'w-12 h-12 text-base' : 'w-[30px] h-[30px] text-[11.5px]';
  return (
    <span
      title={name || ''}
      style={{
        backgroundColor: `hsl(${hue} 42% 88%)`,
        color: `hsl(${hue} 52% 24%)`,
      }}
      className={`${dim} rounded-full inline-flex items-center justify-center font-extrabold shrink-0`}
    >
      {initials}
    </span>
  );
};

export const PageHeader: React.FC<{
  icon: React.ReactNode;
  eyebrow: string;
  title: string;
  subtitle: string;
  actions?: React.ReactNode;
}> = ({ icon, eyebrow, title, subtitle, actions }) => (
  <div className="flex items-end justify-between gap-4 flex-wrap mb-5">
    <div>
      <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.14em] text-[var(--brand-fg)]">
        <span className="w-3.5 h-3.5 inline-flex items-center justify-center">{icon}</span>
        <span>{eyebrow}</span>
      </div>
      <h1 className="mt-1 mb-0.5 text-2xl sm:text-[30px] leading-[1.1] font-extrabold tracking-[-0.02em] text-[var(--fg)]">
        {title}
      </h1>
      <p className="text-sm text-[var(--muted)] max-w-[65ch]">{subtitle}</p>
    </div>
    {actions && <div className="flex flex-wrap items-center gap-2 shrink-0">{actions}</div>}
  </div>
);

export const StatTile: React.FC<{
  icon: React.ReactNode;
  value: React.ReactNode;
  label: string;
  sub?: React.ReactNode;
  tone?: 'brand' | 'warn' | 'bad' | 'info';
  pill?: React.ReactNode;
  active?: boolean;
  onClick?: () => void;
}> = ({ icon, value, label, sub, tone = 'brand', pill, active, onClick }) => {
  const tiCls =
    tone === 'warn'
      ? 'bg-[var(--warn-bg)] text-[var(--warn)]'
      : tone === 'bad'
      ? 'bg-[var(--bad-bg)] text-[var(--bad)]'
      : tone === 'info'
      ? 'bg-[var(--info-bg)] text-[var(--info)]'
      : 'bg-[var(--brand-t)] text-[var(--brand-fg)]';

  const baseCls = `relative text-left bg-[var(--surface)] rounded-[14px] flex flex-col gap-0.5 min-w-0 dbc-shadow transition-colors ${
    active
      ? 'border-2 border-[var(--brand)] p-[13px]'
      : 'border border-[var(--line)] p-[14px] hover:border-[var(--line2)]'
  }`;

  const content = (
    <>
      {active && (
        <span className="absolute top-2.5 right-2.5 inline-flex items-center gap-1 bg-[var(--brand)] text-white rounded-full px-2.5 py-0.5 text-[11px] font-bold">
          <Check className="w-3 h-3" />
          Showing
        </span>
      )}
      <span className={`w-[30px] h-[30px] rounded-[9px] inline-flex items-center justify-center mb-2 ${tiCls}`}>
        <span className="w-4 h-4 inline-flex items-center justify-center">{icon}</span>
      </span>
      <b className="text-[24px] sm:text-[26px] leading-[1.05] font-extrabold tracking-[-0.02em] text-[var(--fg)] font-mono-nums">
        {value}
      </b>
      <span className="font-bold text-[13px] text-[var(--fg)] mt-0.5">{label}</span>
      {sub && <span className="text-xs text-[var(--muted)]">{sub}</span>}
      {pill && <div className="mt-1.5">{pill}</div>}
    </>
  );

  if (onClick) {
    return (
      <button type="button" onClick={onClick} className={`${baseCls} cursor-pointer w-full`}>
        {content}
      </button>
    );
  }
  return <div className={baseCls}>{content}</div>;
};

export const ModalDialog: React.FC<{
  icon: React.ReactNode;
  title: string;
  subtitle?: string;
  locked?: boolean;
  hideFooter?: boolean;
  saveLabel?: string;
  onClose: () => void;
  onSave?: () => void;
  onDelete?: () => void;
  children: React.ReactNode;
}> = ({
  icon,
  title,
  subtitle,
  locked,
  hideFooter,
  saveLabel = 'Save',
  onClose,
  onSave,
  onDelete,
  children,
}) => {
  const [confirmDel, setConfirmDel] = useState(false);

  return (
    <div
      className="fixed inset-0 z-80 bg-[var(--overlay)] flex items-center justify-center p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget && !locked) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="bg-[var(--surface)] rounded-[18px] w-full max-w-[620px] max-h-[90vh] flex flex-col shadow-2xl border border-[var(--line)]"
      >
        <div className="flex items-center gap-3 px-4 sm:px-5 py-4 border-b border-[var(--line)]">
          <span className="w-[38px] h-[38px] rounded-[11px] bg-[var(--brand-t)] text-[var(--brand-fg)] inline-flex items-center justify-center shrink-0">
            {icon}
          </span>
          <div className="min-w-0 flex-1">
            <b className="block text-base font-extrabold text-[var(--fg)] truncate">{title}</b>
            {subtitle && <small className="block text-xs text-[var(--muted)]">{subtitle}</small>}
          </div>
          {!locked && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="p-1.5 rounded-lg text-[var(--muted)] hover:bg-[var(--soft)] hover:text-[var(--fg)]"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        <div className="p-4 sm:p-5 overflow-y-auto">{children}</div>

        {!hideFooter && (
          <div className="px-4 sm:px-5 py-3 border-t border-[var(--line)] flex items-center justify-end gap-2 flex-wrap">
            {onDelete && (
              <button
                type="button"
                onClick={() => {
                  if (confirmDel) {
                    onDelete();
                  } else {
                    setConfirmDel(true);
                  }
                }}
                className="mr-auto inline-flex items-center gap-1.5 px-3 py-2 rounded-[10px] border border-[var(--bad-bg)] text-[var(--bad)] text-xs font-bold hover:bg-[var(--bad-bg)]"
              >
                <Trash2 className="w-3.5 h-3.5" />
                {confirmDel ? 'Click again to delete' : 'Delete'}
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 rounded-[10px] border border-[var(--line2)] bg-[var(--surface)] text-xs font-bold text-[var(--fg)] hover:bg-[var(--soft)]"
            >
              Cancel
            </button>
            {onSave && (
              <button
                type="button"
                onClick={onSave}
                className="px-4 py-2 rounded-[10px] bg-[var(--brand)] text-white text-xs font-bold hover:bg-[var(--brand-d)]"
              >
                {saveLabel}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
