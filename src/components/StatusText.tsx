import React from 'react';
import { HealthStatus } from '../types/logistics';

interface StatusTextProps {
  status: HealthStatus | string;
  tone?: 'good' | 'warn' | 'bad' | 'info' | 'neutral';
}

export const StatusLabel: React.FC<StatusTextProps> = ({ status, tone }) => {
  if (!status) {
    return <span className="text-xs text-[var(--faint)]">—</span>;
  }

  const normalized = status.toUpperCase();
  let cls = 'bg-[var(--soft)] text-[var(--muted)]';

  if (
    tone === 'good' ||
    normalized === 'ON TRACK' ||
    normalized === 'CLOSED' ||
    normalized === 'DONE' ||
    normalized === 'MINUTE TAKEN' ||
    normalized === 'PAID' ||
    normalized === 'Y'
  ) {
    cls = 'bg-[var(--good-bg)] text-[var(--good)]';
  } else if (
    tone === 'warn' ||
    normalized === 'AT RISK' ||
    normalized === 'PARTLY' ||
    normalized === 'M' ||
    normalized === 'NOT STARTED' ||
    normalized === 'B/L CORRECTION' ||
    normalized === 'MANAGEMENT'
  ) {
    cls = 'bg-[var(--warn-bg)] text-[var(--warn)]';
  } else if (
    tone === 'bad' ||
    normalized === 'BEHIND' ||
    normalized === 'ACTION NEEDED' ||
    normalized === 'OPEN' ||
    normalized === 'OVERDUE' ||
    normalized === 'N' ||
    normalized === 'H'
  ) {
    cls = 'bg-[var(--bad-bg)] text-[var(--bad)]';
  } else if (
    tone === 'info' ||
    normalized === 'IN PROGRESS' ||
    normalized === 'UPCOMING' ||
    normalized === 'SEND TO BANK' ||
    normalized === 'L'
  ) {
    cls = 'bg-[var(--info-bg)] text-[var(--info)]';
  }

  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 text-[11.5px] font-bold rounded-full whitespace-nowrap ${cls}`}
    >
      <span className="w-1.5 h-1.5 rounded-full bg-current" aria-hidden="true" />
      {status}
    </span>
  );
};
