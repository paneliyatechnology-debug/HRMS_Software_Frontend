'use client';

import React from 'react';
import { Bot, History, Minus, Plus, X } from 'lucide-react';
import type { AiHealth } from '../../services/ai.service';

export const AIChatHeader: React.FC<{
  health: AiHealth | null;
  showHistory: boolean;
  onNewChat: () => void;
  onToggleHistory: () => void;
  onMinimize: () => void;
  onClose: () => void;
}> = ({ health, showHistory, onNewChat, onToggleHistory, onMinimize, onClose }) => {
  const isOnline = Boolean(health?.enabled && health?.online && health?.modelAvailable);

  return (
    <div className="px-3.5 py-2.5 bg-gradient-to-r from-[#087C35] to-[#065D35] text-white flex items-center justify-between gap-2 shrink-0">
      <div className="flex items-center gap-2 min-w-0">
        <div className="w-8 h-8 rounded-full bg-white/15 border border-white/25 flex items-center justify-center shrink-0">
          <Bot className="w-4 h-4 text-white" />
        </div>
        <div className="min-w-0">
          <h3 className="text-xs sm:text-sm font-extrabold tracking-tight truncate">HRMS AI Assistant</h3>
          <div className="flex items-center gap-1.5 text-[10px] text-emerald-100">
            <span
              className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                isOnline ? 'bg-emerald-300 shadow-[0_0_6px_rgba(110,231,183,0.9)]' : 'bg-rose-400'
              }`}
            />
            <span className="truncate">
              {isOnline
                ? 'Online • Ask anything about HRMS'
                : health?.error || 'Offline • AI service unavailable'}
            </span>
          </div>
        </div>
      </div>

      <div className="flex items-center gap-1 shrink-0">
        <button
          type="button"
          onClick={onNewChat}
          className="px-2 py-1 rounded-lg bg-white text-[#065D35] hover:bg-emerald-50 text-[10.5px] font-bold flex items-center gap-1 transition cursor-pointer"
          title="New Chat"
        >
          <Plus className="w-3 h-3" />
          <span className="hidden min-[380px]:inline">New</span>
        </button>

        <button
          type="button"
          onClick={onToggleHistory}
          className={`px-2 py-1 rounded-lg text-[10.5px] font-bold flex items-center gap-1 border transition cursor-pointer ${
            showHistory
              ? 'bg-white/25 border-white/40 text-white'
              : 'bg-white/10 hover:bg-white/20 border-white/20 text-white'
          }`}
          title="Chat History"
        >
          <History className="w-3 h-3" />
          <span className="hidden min-[440px]:inline">History</span>
        </button>

        <button
          type="button"
          onClick={onMinimize}
          className="w-6 h-6 rounded-lg bg-white/10 hover:bg-white/20 flex items-center justify-center transition cursor-pointer"
          title="Minimize"
        >
          <Minus className="w-3.5 h-3.5" />
        </button>

        <button
          type="button"
          onClick={onClose}
          className="w-6 h-6 rounded-lg bg-white/10 hover:bg-white/20 flex items-center justify-center transition cursor-pointer"
          title="Close"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
};
