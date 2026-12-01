'use client';

import React from 'react';
import { Bot } from 'lucide-react';

export const AITypingIndicator: React.FC<{ label?: string | null }> = ({ label }) => {
  return (
    <div className="flex items-start gap-2.5">
      <div className="w-7 h-7 rounded-full bg-gradient-to-br from-[#087C35] to-[#065D35] text-white flex items-center justify-center shrink-0 shadow-2xs">
        <Bot className="w-4 h-4" />
      </div>
      <div className="px-3.5 py-2.5 rounded-2xl rounded-tl-sm bg-white border border-[#E1E8E4] shadow-2xs flex items-center gap-2">
        <div className="flex items-center gap-1">
          <span className="w-1.5 h-1.5 rounded-full bg-[#087C35] animate-bounce [animation-delay:-0.3s]" />
          <span className="w-1.5 h-1.5 rounded-full bg-[#087C35] animate-bounce [animation-delay:-0.15s]" />
          <span className="w-1.5 h-1.5 rounded-full bg-[#087C35] animate-bounce" />
        </div>
        {label && <span className="text-[11px] font-medium text-[#68766F]">{label}</span>}
      </div>
    </div>
  );
};
