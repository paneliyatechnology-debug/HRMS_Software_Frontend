'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Calendar, Check, ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react';

export interface ThemedSelectOption {
  value: string;
  label: string;
  disabled?: boolean;
}

function extractOptionsFromChildren(children: React.ReactNode): ThemedSelectOption[] {
  const options: ThemedSelectOption[] = [];
  React.Children.forEach(children, (child) => {
    if (!React.isValidElement(child)) return;
    if (child.type === 'option') {
      const props = child.props as {
        value?: string | number;
        disabled?: boolean;
        children?: React.ReactNode;
      };
      const labelText =
        typeof props.children === 'string' || typeof props.children === 'number'
          ? String(props.children)
          : Array.isArray(props.children)
            ? props.children.map((c) => (typeof c === 'string' || typeof c === 'number' ? String(c) : '')).join('')
            : String(props.value ?? '');
      const val = props.value !== undefined ? String(props.value) : labelText;
      options.push({
        value: val,
        label: labelText,
        disabled: Boolean(props.disabled),
      });
    } else if (child.type === React.Fragment || child.type === 'optgroup') {
      const props = child.props as { children?: React.ReactNode };
      options.push(...extractOptionsFromChildren(props.children));
    }
  });
  return options;
}

function computeFixedPosition(
  triggerEl: HTMLElement | null,
  popoverWidth: number,
  estimatedHeight: number,
  align: 'left' | 'right'
): { top: number; left: number; minWidth: number; openUp: boolean } | null {
  if (!triggerEl || typeof window === 'undefined') return null;
  const rect = triggerEl.getBoundingClientRect();
  const minWidth = Math.max(rect.width, popoverWidth);
  const effectiveWidth = Math.min(minWidth, window.innerWidth - 24);

  let left = align === 'right' ? rect.right - effectiveWidth : rect.left;
  left = Math.max(12, Math.min(left, window.innerWidth - effectiveWidth - 12));

  const spaceBelow = window.innerHeight - rect.bottom - 10;
  const spaceAbove = rect.top - 10;
  const openUp = spaceBelow < estimatedHeight && spaceAbove > spaceBelow;
  const top = openUp
    ? Math.max(12, rect.top - Math.min(estimatedHeight, spaceAbove) - 6)
    : Math.min(window.innerHeight - 12, rect.bottom + 6);

  return { top, left, minWidth: rect.width, openUp };
}

export interface ThemedSelectProps
  extends Omit<React.SelectHTMLAttributes<HTMLSelectElement>, 'onChange'> {
  onChange?: (e: any) => void;
  options?: ThemedSelectOption[];
  align?: 'left' | 'right';
}

export const ThemedSelect: React.FC<ThemedSelectProps> = ({
  value,
  defaultValue,
  onChange,
  children,
  options: explicitOptions,
  className = '',
  disabled = false,
  id,
  name,
  'aria-label': ariaLabel,
  title,
  align = 'left',
}) => {
  const [open, setOpen] = useState(false);
  const [internalVal, setInternalVal] = useState(
    defaultValue !== undefined ? String(defaultValue) : ''
  );
  const [coords, setCoords] = useState<{ top: number; left: number; minWidth: number; openUp: boolean } | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);

  const options = useMemo(
    () => explicitOptions ?? extractOptionsFromChildren(children),
    [explicitOptions, children]
  );

  const currentValue = value !== undefined ? String(value) : internalVal;
  const selectedOption =
    options.find((o) => o.value === currentValue) || options[0] || { value: currentValue, label: currentValue || 'Select' };

  const updateCoords = () => {
    const estHeight = Math.min(240, Math.max(48, options.length * 36 + 16));
    setCoords(computeFixedPosition(triggerRef.current, 160, estHeight, align));
  };

  useEffect(() => {
    if (!open) return;
    updateCoords();
    const handleOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        triggerRef.current?.contains(target) ||
        popoverRef.current?.contains(target)
      ) {
        return;
      }
      setOpen(false);
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    const handleReposition = () => updateCoords();

    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleEsc);
    window.addEventListener('resize', handleReposition);
    window.addEventListener('scroll', handleReposition, true);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleEsc);
      window.removeEventListener('resize', handleReposition);
      window.removeEventListener('scroll', handleReposition, true);
    };
  }, [open, options.length, align]);

  const handleSelect = (val: string) => {
    if (value === undefined) setInternalVal(val);
    setOpen(false);
    if (onChange) {
      onChange({
        target: { value: val, name: name || '' },
        currentTarget: { value: val, name: name || '' },
        preventDefault: () => { },
        stopPropagation: () => { },
      });
    }
  };

  return (
    <>
      <button
        ref={triggerRef}
        id={id}
        type="button"
        disabled={disabled}
        title={title}
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => {
          if (!disabled) setOpen((prev) => !prev);
        }}
        className={`${/\b(?:[a-z]+:)?w-(?:\d+|\[|auto|fit|min|max|px|full)/.test(className) ? '' : 'w-full '}px-3 py-2 text-xs font-semibold rounded-xl border bg-white text-left flex items-center justify-between gap-2 transition-all duration-150 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
          open
            ? 'border-[#2d6a4f] ring-2 ring-[#2d6a4f]/15 text-[#1b4332] shadow-xs'
            : 'border-[#dee2e6] text-[#212529] hover:border-[#2d6a4f]/60'
        } ${className}`}
      >
        <span className="truncate">{selectedOption.label}</span>
        <ChevronDown
          className={`w-3.5 h-3.5 text-slate-500 shrink-0 transition-transform duration-150 ${open ? 'rotate-180 text-[#2d6a4f]' : ''
            }`}
        />
      </button>

      {open &&
        coords &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={popoverRef}
            role="listbox"
            style={{
              position: 'fixed',
              top: `${coords.top}px`,
              left: `${coords.left}px`,
              minWidth: `${coords.minWidth}px`,
              maxWidth: '280px',
            }}
            className="z-[9999] rounded-2xl border border-[#dee2e6] bg-white shadow-[0_18px_40px_-12px_rgba(15,23,42,0.22)] p-1.5 max-h-60 overflow-y-auto [scrollbar-width:thin] space-y-0.5 animate-in fade-in duration-150"
          >
            {options.length === 0 ? (
              <div className="px-3 py-2 text-xs text-slate-400 text-center">No options</div>
            ) : (
              options.map((opt, idx) => {
                const isSelected = opt.value === currentValue;
                return (
                  <button
                    key={`${opt.value}-${idx}`}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    disabled={opt.disabled}
                    onClick={() => handleSelect(opt.value)}
                    className={`w-full px-3 py-2 rounded-xl text-left text-xs font-medium flex items-center justify-between gap-2 transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${isSelected
                      ? 'bg-[#d8f3dc] text-[#1b4332] font-semibold'
                      : 'text-slate-700 hover:bg-[#f8f9fa] hover:text-[#1b4332]'
                      }`}
                  >
                    <span className="truncate">{opt.label}</span>
                    {isSelected && <Check className="w-3.5 h-3.5 text-[#2d6a4f] shrink-0" />}
                  </button>
                );
              })
            )}
          </div>,
          document.body
        )}
    </>
  );
};

function getTodayYMD(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

function formatYMDDisplay(dateStr: string): string {
  const m = String(dateStr || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return dateStr || 'Select date';
  return `${m[3]}-${m[2]}-${m[1]}`;
}

export interface ThemedDateInputProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'onChange' | 'type'> {
  onChange?: (e: any) => void;
  align?: 'left' | 'right';
  openSignal?: number;
}

const MONTH_SHORT_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function parseTypedDateToYMD(raw: string): string | null {
  const s = raw.trim();
  if (!s) return '';
  let y = 0;
  let m = 0;
  let d = 0;
  const dmy = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
  const ymd = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);
  if (dmy) {
    d = Number(dmy[1]);
    m = Number(dmy[2]);
    y = Number(dmy[3]);
  } else if (ymd) {
    y = Number(ymd[1]);
    m = Number(ymd[2]);
    d = Number(ymd[3]);
  } else {
    return null;
  }
  if (y < 1900 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return null;
  const check = new Date(Date.UTC(y, m - 1, d));
  if (check.getUTCFullYear() !== y || check.getUTCMonth() !== m - 1 || check.getUTCDate() !== d) {
    return null;
  }
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

export const ThemedDateInput: React.FC<ThemedDateInputProps> = ({
  value,
  defaultValue,
  onChange,
  min,
  max,
  placeholder = 'DD-MM-YYYY',
  className = '',
  disabled = false,
  required = false,
  id,
  name,
  'aria-label': ariaLabel,
  title,
  align = 'left',
  openSignal,
}) => {
  const [open, setOpen] = useState(false);
  const [internalVal, setInternalVal] = useState(
    defaultValue !== undefined ? String(defaultValue) : ''
  );
  const [coords, setCoords] = useState<{ top: number; left: number; minWidth: number; openUp: boolean } | null>(null);
  const triggerRef = useRef<HTMLDivElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);

  const todayStr = getTodayYMD();
  const currentValue = value !== undefined ? String(value) : internalVal;
  const [isFocused, setIsFocused] = useState(false);
  const [textDraft, setTextDraft] = useState(() => (currentValue ? formatYMDDisplay(currentValue) : ''));

  useEffect(() => {
    if (!isFocused) {
      setTextDraft(currentValue ? formatYMDDisplay(currentValue) : '');
    }
  }, [currentValue, isFocused]);

  const initialDate = useMemo(() => {
    const [y, m] = (currentValue || todayStr).split('-').map(Number);
    return new Date(y || new Date().getFullYear(), (m || new Date().getMonth() + 1) - 1, 1);
  }, [currentValue, todayStr]);

  const [viewDate, setViewDate] = useState<Date>(initialDate);

  useEffect(() => {
    if (open) setViewDate(initialDate);
  }, [open, initialDate]);

  const lastOpenSignalRef = useRef(openSignal ?? 0);
  useEffect(() => {
    if (openSignal !== undefined && openSignal > lastOpenSignalRef.current) {
      lastOpenSignalRef.current = openSignal;
      if (!disabled) setOpen(true);
    }
  }, [openSignal, disabled]);

  const updateCoords = () => {
    setCoords(computeFixedPosition(triggerRef.current, 276, 320, align));
  };

  useEffect(() => {
    if (!open) return;
    updateCoords();
    const handleOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        triggerRef.current?.contains(target) ||
        popoverRef.current?.contains(target)
      ) {
        return;
      }
      setOpen(false);
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    const handleReposition = () => updateCoords();

    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleEsc);
    window.addEventListener('resize', handleReposition);
    window.addEventListener('scroll', handleReposition, true);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleEsc);
      window.removeEventListener('resize', handleReposition);
      window.removeEventListener('scroll', handleReposition, true);
    };
  }, [open, align]);

  const year = viewDate.getFullYear();
  const month = viewDate.getMonth();
  const firstDayOfWeek = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();

  const yearOptions = useMemo(() => {
    const maxY = Math.max(new Date().getFullYear() + 10, year);
    const minY = Math.min(1940, year);
    const list: number[] = [];
    for (let y = maxY; y >= minY; y--) list.push(y);
    return list;
  }, [year]);

  const cells: Array<{ day: number; dateStr: string } | null> = [];
  for (let i = 0; i < firstDayOfWeek; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) {
    cells.push({
      day: d,
      dateStr: `${year}-${String(month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`,
    });
  }

  const minStr = min ? String(min).slice(0, 10) : '';
  const maxStr = max ? String(max).slice(0, 10) : '';

  const emitChange = (nextVal: string, closePopover = true) => {
    if (value === undefined) setInternalVal(nextVal);
    if (closePopover) setOpen(false);
    if (onChange) {
      onChange({
        target: { value: nextVal, name: name || '' },
        currentTarget: { value: nextVal, name: name || '' },
        fromPicker: closePopover,
        preventDefault: () => { },
        stopPropagation: () => { },
      });
    }
  };

  const handleTextChange = (raw: string) => {
    setTextDraft(raw);
    if (!raw.trim()) {
      if (!required) emitChange('', false);
      return;
    }
    const parsed = parseTypedDateToYMD(raw);
    if (parsed && (!minStr || parsed >= minStr) && (!maxStr || parsed <= maxStr)) {
      const [py, pm] = parsed.split('-').map(Number);
      setViewDate(new Date(py, pm - 1, 1));
      emitChange(parsed, false);
    }
  };

  const handleTextBlur = () => {
    setIsFocused(false);
    const trimmed = textDraft.trim();
    if (!trimmed) {
      if (!required && currentValue) emitChange('', false);
      setTextDraft(required && currentValue ? formatYMDDisplay(currentValue) : '');
      return;
    }
    const parsed = parseTypedDateToYMD(trimmed);
    if (parsed && (!minStr || parsed >= minStr) && (!maxStr || parsed <= maxStr)) {
      emitChange(parsed, false);
      setTextDraft(formatYMDDisplay(parsed));
    } else {
      setTextDraft(currentValue ? formatYMDDisplay(currentValue) : '');
    }
  };

  return (
    <>
      <div
        ref={triggerRef}
        className={`${/\b(?:[a-z]+:)?w-(?:\d+|\[|auto|fit|min|max|px|full)/.test(className) ? '' : 'w-full '}px-3 py-2 text-xs font-medium rounded-xl border bg-white flex items-center justify-between gap-2 transition-all ${
          disabled ? 'opacity-50 cursor-not-allowed' : ''
        } ${
          open || isFocused
            ? 'border-[#2d6a4f] ring-2 ring-[#2d6a4f]/15 text-[#1b4332] shadow-xs'
            : 'border-[#dee2e6] text-[#212529] hover:border-[#2d6a4f]/60'
        } ${className}`}
      >
        <input
          id={id}
          name={name}
          type="text"
          disabled={disabled}
          required={required}
          title={title || 'Type DD-MM-YYYY or click calendar'}
          aria-label={ariaLabel}
          placeholder={placeholder === 'Select date' ? 'DD-MM-YYYY' : placeholder}
          value={isFocused ? textDraft : (currentValue ? formatYMDDisplay(currentValue) : '')}
          onFocus={() => {
            setIsFocused(true);
            setTextDraft(currentValue ? formatYMDDisplay(currentValue) : '');
          }}
          onChange={(e) => handleTextChange(e.target.value)}
          onBlur={handleTextBlur}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              handleTextBlur();
              setOpen(false);
            } else if (e.key === 'ArrowDown' && !open) {
              setOpen(true);
            }
          }}
          className="w-full min-w-0 bg-transparent text-xs font-medium text-[#212529] placeholder:text-slate-400 focus:outline-none disabled:cursor-not-allowed"
        />
        <button
          type="button"
          disabled={disabled}
          tabIndex={-1}
          aria-label="Open calendar"
          onClick={() => {
            if (!disabled) setOpen((prev) => !prev);
          }}
          className="p-0.5 rounded text-slate-500 hover:text-[#2d6a4f] transition cursor-pointer shrink-0 disabled:cursor-not-allowed"
        >
          <Calendar className={`w-3.5 h-3.5 ${open ? 'text-[#2d6a4f]' : ''}`} />
        </button>
      </div>

      {open &&
        coords &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={popoverRef}
            style={{
              position: 'fixed',
              top: `${coords.top}px`,
              left: `${coords.left}px`,
              width: '276px',
            }}
            className="z-[9999] rounded-2xl border border-[#dee2e6] bg-white shadow-[0_18px_40px_-12px_rgba(15,23,42,0.22)] p-3 animate-in fade-in zoom-in-95 duration-150"
          >
            <div className="flex items-center justify-between gap-1.5 mb-2.5">
              <button
                type="button"
                onClick={() => setViewDate(new Date(year, month - 1, 1))}
                className="p-1.5 rounded-lg text-slate-600 hover:bg-[#d8f3dc]/60 hover:text-[#1b4332] transition cursor-pointer shrink-0"
                aria-label="Previous month"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <div className="flex items-center gap-1 flex-1 justify-center min-w-0">
                <select
                  aria-label="Select month"
                  value={month}
                  onChange={(e) => setViewDate(new Date(year, Number(e.target.value), 1))}
                  className="px-1.5 py-1 rounded-lg border border-slate-200 bg-slate-50 hover:bg-white text-xs font-bold text-[#1b4332] focus:outline-none focus:border-[#2d6a4f] cursor-pointer"
                >
                  {MONTH_SHORT_NAMES.map((mName, idx) => (
                    <option key={mName} value={idx}>
                      {mName}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Select year"
                  value={year}
                  onChange={(e) => setViewDate(new Date(Number(e.target.value), month, 1))}
                  className="px-1.5 py-1 rounded-lg border border-slate-200 bg-slate-50 hover:bg-white text-xs font-bold text-[#1b4332] focus:outline-none focus:border-[#2d6a4f] cursor-pointer"
                >
                  {yearOptions.map((yOpt) => (
                    <option key={yOpt} value={yOpt}>
                      {yOpt}
                    </option>
                  ))}
                </select>
              </div>
              <button
                type="button"
                onClick={() => setViewDate(new Date(year, month + 1, 1))}
                className="p-1.5 rounded-lg text-slate-600 hover:bg-[#d8f3dc]/60 hover:text-[#1b4332] transition cursor-pointer shrink-0"
                aria-label="Next month"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-7 gap-1 mb-1 text-center">
              {['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'].map((wd) => (
                <span key={wd} className="text-[10px] font-bold text-slate-400 py-0.5">
                  {wd}
                </span>
              ))}
            </div>

            <div className="grid grid-cols-7 gap-1">
              {cells.map((cell, idx) => {
                if (!cell) return <div key={`empty-${idx}`} />;
                const isDisabled = Boolean(
                  (minStr && cell.dateStr < minStr) || (maxStr && cell.dateStr > maxStr)
                );
                const isSelected = cell.dateStr === currentValue.slice(0, 10);
                const isToday = cell.dateStr === todayStr;
                return (
                  <button
                    key={cell.dateStr}
                    type="button"
                    disabled={isDisabled}
                    onClick={() => emitChange(cell.dateStr)}
                    className={`h-7 w-full rounded-lg text-[11px] font-semibold flex items-center justify-center transition ${isDisabled
                      ? 'text-slate-300 cursor-not-allowed'
                      : isSelected
                        ? 'bg-[#2d6a4f] text-white font-bold shadow-2xs cursor-pointer'
                        : isToday
                          ? 'bg-[#d8f3dc]/70 text-[#1b4332] ring-1 ring-[#95d5b2] font-bold hover:bg-[#2d6a4f] hover:text-white cursor-pointer'
                          : 'text-slate-700 hover:bg-[#d8f3dc]/70 hover:text-[#1b4332] cursor-pointer'
                      }`}
                  >
                    {cell.day}
                  </button>
                );
              })}
            </div>

            <div className="mt-2.5 pt-2 border-t border-slate-100 flex items-center justify-between text-[11px]">
              {!required ? (
                <button
                  type="button"
                  onClick={() => emitChange('')}
                  className="font-semibold text-slate-500 hover:text-rose-600 cursor-pointer"
                >
                  Clear
                </button>
              ) : (
                <span />
              )}
              <button
                type="button"
                disabled={Boolean((minStr && todayStr < minStr) || (maxStr && todayStr > maxStr))}
                onClick={() => emitChange(todayStr)}
                className="font-bold text-[#2d6a4f] hover:text-[#1b4332] disabled:opacity-40 cursor-pointer"
              >
                Today
              </button>
            </div>
          </div>,
          document.body
        )}
    </>
  );
};
