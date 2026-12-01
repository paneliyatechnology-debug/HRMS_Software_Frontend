'use client';

import React from 'react';
import { Calendar, Clock, FileSpreadsheet, FileText, Users, Wallet } from 'lucide-react';
import type { AiSuggestion } from '../../services/ai.service';

const iconFor = (key: string) => {
  if (key === 'file-spreadsheet') return FileSpreadsheet;
  if (key === 'file-text') return FileText;
  if (key === 'users') return Users;
  if (key === 'wallet') return Wallet;
  if (key === 'clock') return Clock;
  return Calendar;
};

export const AISuggestedQuestions: React.FC<{
  suggestions: AiSuggestion[];
  onSelect: (prompt: string) => void;
  disabled?: boolean;
}> = ({ suggestions, onSelect, disabled }) => {
  if (!suggestions.length) return null;
  return (
    <div className="space-y-2">
      <p className="text-[11px] font-bold text-[#182820]">You can also try:</p>
      <div className="grid grid-cols-2 gap-2">
        {suggestions.map((item) => {
          const Icon = iconFor(item.icon);
          return (
            <button
              key={item.label}
              type="button"
              disabled={disabled}
              onClick={() => onSelect(item.prompt)}
              className="text-left px-2.5 py-2 rounded-xl bg-white hover:bg-[#F2F8F5] border border-[#E1E8E4] hover:border-[#95D5B2] text-[11px] font-semibold text-[#182820] flex items-center gap-2 transition shadow-2xs cursor-pointer disabled:opacity-50"
            >
              <Icon className="w-3.5 h-3.5 text-[#087C35] shrink-0" />
              <span className="truncate">{item.label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
};
