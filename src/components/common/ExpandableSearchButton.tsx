'use client';

import React, { useState, useRef, useEffect } from 'react';
import { Search, X } from 'lucide-react';

export interface ExpandableSearchButtonProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  buttonLabel?: string;
  className?: string;
  inputClassName?: string;
  buttonClassName?: string;
  debounceMs?: number;
  ariaLabel?: string;
}

export const ExpandableSearchButton: React.FC<ExpandableSearchButtonProps> = ({
  value,
  onChange,
  placeholder = 'Search...',
  buttonLabel = 'Search',
  className = '',
  inputClassName = '',
  buttonClassName = '',
  debounceMs = 350,
  ariaLabel,
}) => {
  const [expanded, setExpanded] = useState(() => Boolean(value?.trim()));
  const [draft, setDraft] = useState(value);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latestOnChange = useRef(onChange);
  latestOnChange.current = onChange;

  useEffect(() => {
    setDraft(value);
    if (value?.trim()) {
      setExpanded(true);
    }
  }, [value]);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  const commitValue = (nextVal: string) => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    if (nextVal !== value) {
      latestOnChange.current(nextVal);
    }
  };

  const handleOpen = () => {
    setExpanded(true);
    setTimeout(() => {
      inputRef.current?.focus();
    }, 0);
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const next = e.target.value;
    setDraft(next);
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      timerRef.current = null;
      latestOnChange.current(next);
    }, debounceMs);
  };

  const handleClear = () => {
    setDraft('');
    commitValue('');
    inputRef.current?.blur();
    setExpanded(false);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      commitValue(draft);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      handleClear();
    }
  };

  const handleBlur = () => {
    if (!draft.trim()) {
      commitValue('');
      setExpanded(false);
    }
  };

  const handleMouseEnter = () => {
    setExpanded(true);
  };

  const handleMouseLeave = () => {
    if (!draft.trim() && document.activeElement !== inputRef.current) {
      setExpanded(false);
    }
  };

  const isOpen = expanded || Boolean(draft.trim());

  return (
    <div
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
      className={`relative inline-flex items-center h-8 rounded-xl border bg-white shadow-2xs overflow-hidden transition-all duration-300 ease-in-out shrink-0 ${
        isOpen
          ? `w-[210px] sm:w-[250px] border-emerald-400 ring-2 ring-emerald-500/20 ${inputClassName}`
          : `w-[88px] border-slate-200 hover:bg-slate-50 hover:border-emerald-300 ${buttonClassName}`
      } ${className}`}
    >
      <button
        type="button"
        onClick={handleOpen}
        aria-label={ariaLabel || buttonLabel}
        tabIndex={isOpen ? -1 : 0}
        className={`absolute inset-0 inline-flex items-center justify-center gap-1.5 px-2.5 text-xs font-semibold text-slate-700 cursor-pointer transition-opacity duration-200 ${
          isOpen ? 'opacity-0 pointer-events-none' : 'opacity-100'
        }`}
      >
        <Search className="w-3.5 h-3.5 text-slate-500 shrink-0" />
        <span>{buttonLabel}</span>
      </button>

      <Search
        className={`w-3.5 h-3.5 text-slate-400 absolute left-2.5 pointer-events-none shrink-0 transition-opacity duration-200 ${
          isOpen ? 'opacity-100' : 'opacity-0'
        }`}
      />
      <input
        ref={inputRef}
        type="text"
        value={draft}
        onChange={handleInputChange}
        onKeyDown={handleKeyDown}
        onBlur={handleBlur}
        placeholder={placeholder}
        aria-label={ariaLabel || placeholder}
        tabIndex={isOpen ? 0 : -1}
        className={`w-full h-full pl-8 pr-7 bg-transparent text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none transition-opacity duration-200 ${
          isOpen ? 'opacity-100' : 'opacity-0 pointer-events-none'
        }`}
      />
      <button
        type="button"
        onMouseDown={(e) => e.preventDefault()}
        onClick={handleClear}
        aria-label="Clear search"
        tabIndex={isOpen ? 0 : -1}
        className={`absolute right-2 text-slate-400 hover:text-slate-600 p-0.5 rounded-full hover:bg-slate-100 transition-all duration-200 cursor-pointer ${
          isOpen ? 'opacity-100 scale-100' : 'opacity-0 scale-75 pointer-events-none'
        }`}
      >
        <X className="w-3.5 h-3.5" />
      </button>
    </div>
  );
};
