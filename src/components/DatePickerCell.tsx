import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Calendar, ChevronLeft, ChevronRight, X } from 'lucide-react';
import { formatShortDate, isIsoDate, parseAnyDateToIso, todayIso } from '../utils/portalHelpers';

interface DatePickerCellProps {
  value: string;
  onChange: (nextIso: string) => void;
  placeholder?: string;
  ariaLabel?: string;
  compact?: boolean;
  fullYear?: boolean;
  clearable?: boolean;
  className?: string;
}

const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

const WEEKDAYS = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];

function toIso(year: number, monthIdx: number, day: number): string {
  const mm = String(monthIdx + 1).padStart(2, '0');
  const dd = String(day).padStart(2, '0');
  return `${year}-${mm}-${dd}`;
}

export const DatePickerCell: React.FC<DatePickerCellProps> = ({
  value,
  onChange,
  placeholder = 'Pick date',
  ariaLabel = 'Select date',
  compact = false,
  fullYear = false,
  clearable = true,
  className = '',
}) => {
  const triggerRef = useRef<HTMLDivElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);

  const isoValue = parseAnyDateToIso(value);
  const today = todayIso();

  const initialAnchor = useMemo(() => {
    const refIso = isoValue || today;
    const [y, m] = refIso.split('-').map(Number);
    if (y && m) return { year: y, month: m - 1 };
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() };
  }, [isoValue, today]);

  const [open, setOpen] = useState(false);
  const [viewYear, setViewYear] = useState(initialAnchor.year);
  const [viewMonth, setViewMonth] = useState(initialAnchor.month);
  const [coords, setCoords] = useState<{ top: number; left: number; flipUp: boolean } | null>(null);

  // Keep viewed month synced when opening for a date value
  useEffect(() => {
    if (open) {
      setViewYear(initialAnchor.year);
      setViewMonth(initialAnchor.month);
    }
  }, [open, initialAnchor.year, initialAnchor.month]);

  const updatePosition = () => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const popW = 264;
    const popH = 308;
    const pad = 8;
    const spaceBelow = window.innerHeight - rect.bottom;
    const flipUp = spaceBelow < popH + pad && rect.top > popH + pad;
    let left = rect.left;
    if (left + popW > window.innerWidth - pad) {
      left = Math.max(pad, window.innerWidth - popW - pad);
    }
    const top = flipUp ? Math.max(pad, rect.top - popH - 6) : Math.min(window.innerHeight - popH - pad, rect.bottom + 6);
    setCoords({ top, left, flipUp });
  };

  useLayoutEffect(() => {
    if (!open) return;
    updatePosition();
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onResizeOrScroll = () => updatePosition();
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (triggerRef.current?.contains(target)) return;
      if (popoverRef.current?.contains(target)) return;
      setOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
      }
    };
    window.addEventListener('resize', onResizeOrScroll);
    window.addEventListener('scroll', onResizeOrScroll, true);
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('resize', onResizeOrScroll);
      window.removeEventListener('scroll', onResizeOrScroll, true);
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const displayLabel = (() => {
    if (!value || !value.trim()) return '';
    if (isIsoDate(value)) {
      if (fullYear) {
        const [y, m, d] = value.split('-').map(Number);
        return new Date(y, m - 1, d).toLocaleDateString('en-GB', {
          day: 'numeric',
          month: 'short',
          year: 'numeric',
        });
      }
      return formatShortDate(value);
    }
    return value;
  })();

  const calendarDays = useMemo(() => {
    const first = new Date(viewYear, viewMonth, 1);
    const startWeekday = (first.getDay() + 6) % 7; // Monday = 0
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const daysInPrev = new Date(viewYear, viewMonth, 0).getDate();

    const cells: Array<{
      year: number;
      month: number;
      day: number;
      inCurrentMonth: boolean;
      iso: string;
    }> = [];

    for (let i = startWeekday - 1; i >= 0; i--) {
      const d = daysInPrev - i;
      const pm = viewMonth === 0 ? 11 : viewMonth - 1;
      const py = viewMonth === 0 ? viewYear - 1 : viewYear;
      cells.push({ year: py, month: pm, day: d, inCurrentMonth: false, iso: toIso(py, pm, d) });
    }
    for (let d = 1; d <= daysInMonth; d++) {
      cells.push({
        year: viewYear,
        month: viewMonth,
        day: d,
        inCurrentMonth: true,
        iso: toIso(viewYear, viewMonth, d),
      });
    }
    let nextDay = 1;
    while (cells.length < 42) {
      const nm = viewMonth === 11 ? 0 : viewMonth + 1;
      const ny = viewMonth === 11 ? viewYear + 1 : viewYear;
      cells.push({
        year: ny,
        month: nm,
        day: nextDay,
        inCurrentMonth: false,
        iso: toIso(ny, nm, nextDay),
      });
      nextDay++;
    }
    return cells;
  }, [viewYear, viewMonth]);

  const yearOptions = useMemo(() => {
    const cur = new Date().getFullYear();
    const base = Math.min(cur - 2, viewYear - 1);
    const end = Math.max(cur + 3, viewYear + 1);
    const out: number[] = [];
    for (let y = base; y <= end; y++) out.push(y);
    return out;
  }, [viewYear]);

  const handlePrevMonth = () => {
    if (viewMonth === 0) {
      setViewMonth(11);
      setViewYear((y) => y - 1);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (viewMonth === 11) {
      setViewMonth(0);
      setViewYear((y) => y + 1);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const handleSelectIso = (nextIso: string) => {
    onChange(nextIso);
    setOpen(false);
  };

  return (
    <>
      <div
        ref={triggerRef}
        role="button"
        tabIndex={0}
        aria-label={ariaLabel}
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={() => setOpen((v) => !v)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            setOpen((v) => !v);
          }
        }}
        className={`relative flex items-center gap-1.5 w-full min-w-0 bg-[var(--bg)] border rounded-lg transition-colors cursor-pointer select-none ${
          open
            ? 'border-[var(--brand)] ring-2 ring-[var(--brand)]/15'
            : 'border-[var(--line)] hover:border-[var(--brand)]'
        } ${compact ? 'px-2 py-1 text-xs' : 'px-2.5 py-1.5 text-xs'} ${className}`}
      >
        <Calendar className="w-3.5 h-3.5 text-[var(--brand-fg)] shrink-0 pointer-events-none" />
        <span
          className={`truncate flex-1 pointer-events-none font-mono-nums ${
            displayLabel ? 'text-[var(--fg)] font-medium' : 'text-[var(--faint)]'
          }`}
        >
          {displayLabel || placeholder}
        </span>
        {clearable && value && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onChange('');
              setOpen(false);
            }}
            aria-label="Clear date"
            className="p-0.5 rounded text-[var(--faint)] hover:text-[var(--bad)] hover:bg-[var(--soft)] shrink-0"
          >
            <X className="w-3 h-3" />
          </button>
        )}
      </div>

      {open &&
        coords &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={popoverRef}
            role="dialog"
            aria-label={ariaLabel}
            style={{ top: coords.top, left: coords.left }}
            className="fixed z-[9999] w-[264px] bg-[var(--surface)] border border-[var(--line2)] rounded-xl p-3 shadow-2xl select-none"
          >
            {/* Header: Prev / Month & Year / Next */}
            <div className="flex items-center justify-between gap-1 mb-2.5">
              <button
                type="button"
                onClick={handlePrevMonth}
                aria-label="Previous month"
                className="w-7 h-7 rounded-lg border border-[var(--line)] bg-[var(--bg)] hover:bg-[var(--soft)] inline-flex items-center justify-center text-[var(--fg)] shrink-0"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>

              <div className="flex items-center gap-1 min-w-0">
                <select
                  aria-label="Month"
                  value={viewMonth}
                  onChange={(e) => setViewMonth(Number(e.target.value))}
                  className="px-1.5 py-1 text-xs font-bold bg-[var(--bg)] border border-[var(--line)] rounded-lg text-[var(--fg)] focus:outline-none focus:border-[var(--brand)]"
                >
                  {MONTH_NAMES.map((name, idx) => (
                    <option key={name} value={idx}>
                      {name.slice(0, 3)}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Year"
                  value={viewYear}
                  onChange={(e) => setViewYear(Number(e.target.value))}
                  className="px-1.5 py-1 text-xs font-bold font-mono-nums bg-[var(--bg)] border border-[var(--line)] rounded-lg text-[var(--fg)] focus:outline-none focus:border-[var(--brand)]"
                >
                  {yearOptions.map((y) => (
                    <option key={y} value={y}>
                      {y}
                    </option>
                  ))}
                </select>
              </div>

              <button
                type="button"
                onClick={handleNextMonth}
                aria-label="Next month"
                className="w-7 h-7 rounded-lg border border-[var(--line)] bg-[var(--bg)] hover:bg-[var(--soft)] inline-flex items-center justify-center text-[var(--fg)] shrink-0"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            {/* Weekday labels */}
            <div className="grid grid-cols-7 gap-0.5 mb-1">
              {WEEKDAYS.map((wd) => (
                <div
                  key={wd}
                  className="text-center text-[10px] font-bold uppercase tracking-[0.06em] text-[var(--faint)] py-1"
                >
                  {wd}
                </div>
              ))}
            </div>

            {/* Days grid */}
            <div className="grid grid-cols-7 gap-0.5">
              {calendarDays.map((cell) => {
                const isSelected = isoValue === cell.iso;
                const isToday = today === cell.iso;
                return (
                  <button
                    key={cell.iso}
                    type="button"
                    onClick={() => handleSelectIso(cell.iso)}
                    className={`h-8 w-full rounded-lg text-xs font-mono-nums transition-colors flex items-center justify-center cursor-pointer ${
                      isSelected
                        ? 'bg-[var(--brand)] text-white font-bold shadow-sm'
                        : isToday
                        ? 'border border-[var(--brand)] text-[var(--brand-fg)] font-bold bg-[var(--brand-t)]/50 hover:bg-[var(--brand-t)]'
                        : cell.inCurrentMonth
                        ? 'text-[var(--fg)] font-medium hover:bg-[var(--soft)]'
                        : 'text-[var(--faint)]/60 hover:bg-[var(--soft)]'
                    }`}
                  >
                    {cell.day}
                  </button>
                );
              })}
            </div>

            {/* Footer actions */}
            <div className="flex items-center justify-between gap-2 mt-2.5 pt-2 border-t border-[var(--line)]">
              <button
                type="button"
                onClick={() => handleSelectIso(today)}
                className="px-2.5 py-1 rounded-lg bg-[var(--brand-t)] text-[var(--brand-fg)] text-[11px] font-bold hover:bg-[var(--brand-t2)] transition-colors"
              >
                Today
              </button>
              <div className="flex items-center gap-1.5">
                {clearable && value && (
                  <button
                    type="button"
                    onClick={() => handleSelectIso('')}
                    className="px-2 py-1 rounded-lg text-[11px] font-semibold text-[var(--muted)] hover:text-[var(--bad)] hover:bg-[var(--soft)] transition-colors"
                  >
                    Clear
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="px-2 py-1 rounded-lg text-[11px] font-semibold text-[var(--muted)] hover:text-[var(--fg)] hover:bg-[var(--soft)] transition-colors"
                >
                  Close
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </>
  );
};
