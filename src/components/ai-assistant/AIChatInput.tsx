'use client';

import React, { useState } from 'react';
import { Send, Square } from 'lucide-react';

export const AIChatInput: React.FC<{
  isStreaming: boolean;
  disabled?: boolean;
  onSend: (text: string) => void;
  onStop: () => void;
}> = ({ isStreaming, disabled, onSend, onStop }) => {
  const [value, setValue] = useState('');

  const handleSubmit = () => {
    const trimmed = value.trim();
    if (!trimmed || isStreaming || disabled) return;
    setValue('');
    onSend(trimmed);
  };

  return (
    <div className="p-3 bg-white/55 backdrop-blur-md border-t border-white/60 shrink-0">
      <div className="flex items-end gap-2 rounded-2xl border border-white/75 ring-1 ring-emerald-950/10 bg-white/70 backdrop-blur-sm px-3 py-2 focus-within:border-[#087C35]/60 focus-within:bg-white/90 shadow-xs transition">
        <textarea
          rows={1}
          value={value}
          disabled={disabled}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              handleSubmit();
            }
          }}
          placeholder="Ask anything about HRMS..."
          className="flex-1 resize-none bg-transparent text-xs text-[#182820] placeholder:text-[#68766F] focus:outline-none max-h-28 py-1"
        />
        {isStreaming ? (
          <button
            type="button"
            onClick={onStop}
            className="w-8 h-8 rounded-xl bg-rose-600 hover:bg-rose-700 text-white flex items-center justify-center shrink-0 transition cursor-pointer"
            title="Stop generation"
          >
            <Square className="w-3.5 h-3.5 fill-current" />
          </button>
        ) : (
          <button
            type="button"
            onClick={handleSubmit}
            disabled={!value.trim() || disabled}
            className="w-8 h-8 rounded-xl bg-gradient-to-br from-[#087C35] to-[#065D35] hover:opacity-95 text-white flex items-center justify-center shrink-0 transition cursor-pointer disabled:opacity-40"
            title="Send message"
          >
            <Send className="w-3.5 h-3.5" />
          </button>
        )}
      </div>
    </div>
  );
};
