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
}

export const ThemedDateInput: React.FC<ThemedDateInputProps> = ({
  value,
  defaultValue,
  onChange,
  min,
  max,
  placeholder = 'Select date',
  className = '',
  disabled = false,
  required = false,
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

  const todayStr = getTodayYMD();
  const currentValue = value !== undefined ? String(value) : internalVal;

  const initialDate = useMemo(() => {
    const [y, m] = (currentValue || todayStr).split('-').map(Number);
    return new Date(y || new Date().getFullYear(), (m || new Date().getMonth() + 1) - 1, 1);
  }, [currentValue, todayStr]);

  const [viewDate, setViewDate] = useState<Date>(initialDate);

  useEffect(() => {
    if (open) setViewDate(initialDate);
  }, [open, initialDate]);

  const updateCoords = () => {
    setCoords(computeFixedPosition(triggerRef.current, 264, 310, align));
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
  const monthLabel = viewDate.toLocaleString('en-US', { month: 'long', year: 'numeric' });

  const cells: Array<{ day: number; dateStr: string } | null> = [];
  for (let i = 0; i < firstDayOfWeek; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) {
    cells.push({
      day: d,
      dateStr: `${year}-${String(month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`,
    });
  }

  const emitChange = (nextVal: string) => {
    if (value === undefined) setInternalVal(nextVal);
    setOpen(false);
    if (onChange) {
      onChange({
        target: { value: nextVal, name: name || '' },
        currentTarget: { value: nextVal, name: name || '' },
        preventDefault: () => { },
        stopPropagation: () => { },
      });
    }
  };

  const minStr = min ? String(min).slice(0, 10) : '';
  const maxStr = max ? String(max).slice(0, 10) : '';

  return (
    <>
      <button
        ref={triggerRef}
        id={id}
        type="button"
        disabled={disabled}
        title={title}
        aria-label={ariaLabel}
        onClick={() => {
          if (!disabled) setOpen((prev) => !prev);
        }}
        className={`${/\b(?:[a-z]+:)?w-(?:\d+|\[|auto|fit|min|max|px|full)/.test(className) ? '' : 'w-full '}px-3 py-2 text-xs font-medium rounded-xl border bg-white text-left flex items-center justify-between gap-2 transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
          open
            ? 'border-[#2d6a4f] ring-2 ring-[#2d6a4f]/15 text-[#1b4332] shadow-xs'
            : 'border-[#dee2e6] text-[#212529] hover:border-[#2d6a4f]/60'
        } ${className}`}
      >
        <span className={`truncate ${!currentValue ? 'text-slate-400' : ''}`}>
          {currentValue ? formatYMDDisplay(currentValue) : placeholder}
        </span>
        <Calendar className={`w-3.5 h-3.5 shrink-0 ${open ? 'text-[#2d6a4f]' : 'text-slate-500'}`} />
      </button>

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
              width: '264px',
            }}
            className="z-[9999] rounded-2xl border border-[#dee2e6] bg-white shadow-[0_18px_40px_-12px_rgba(15,23,42,0.22)] p-3 animate-in fade-in zoom-in-95 duration-150"
          >
            <div className="flex items-center justify-between mb-2.5">
              <button
                type="button"
                onClick={() => setViewDate(new Date(year, month - 1, 1))}
                className="p-1.5 rounded-lg text-slate-600 hover:bg-[#d8f3dc]/60 hover:text-[#1b4332] transition cursor-pointer"
                aria-label="Previous month"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <span className="text-xs font-bold text-[#1b4332]">{monthLabel}</span>
              <button
                type="button"
                onClick={() => setViewDate(new Date(year, month + 1, 1))}
                className="p-1.5 rounded-lg text-slate-600 hover:bg-[#d8f3dc]/60 hover:text-[#1b4332] transition cursor-pointer"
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
