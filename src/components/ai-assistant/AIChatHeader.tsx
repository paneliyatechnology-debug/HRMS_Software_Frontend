'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Check, History, MoreVertical, Plus, X } from 'lucide-react';
import type { AiHealth } from '../../services/ai.service';
import { AIRobotMascot } from './AIRobotMascot';

export const AIChatHeader: React.FC<{
  health: AiHealth | null;
  showHistory: boolean;
  onNewChat: () => void;
  onToggleHistory: () => void;
  onMinimize?: () => void;
  onClose: () => void;
}> = ({ health, showHistory, onNewChat, onToggleHistory, onClose }) => {
  const isOnline = Boolean(health?.enabled && health?.online && health?.modelAvailable);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleEsc);
    };
  }, [menuOpen]);

  return (
    <div className="px-3.5 py-2.5 bg-white/60 backdrop-blur-xl border-b border-white/60 text-[#182820] flex items-center justify-between gap-2 shrink-0 relative z-20">
      <div className="flex items-center gap-2.5 min-w-0">
        <div className="w-8 h-8 rounded-full bg-[#087C35]/10 border border-[#087C35]/20 flex items-center justify-center shrink-0 overflow-hidden">
          <AIRobotMascot mood="awake" eyeOffset={{ x: 0, y: 0 }} isReady={isOnline} className="w-7 h-7" />
        </div>
        <div className="min-w-0">
          <h3 className="text-xs sm:text-sm font-extrabold tracking-tight text-[#182820] truncate">HRMS AI Assistant</h3>
          <div className="flex items-center gap-1.5 text-[10px] text-[#52665B]">
            <span
              className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                isOnline ? 'bg-emerald-500 shadow-[0_0_6px_rgba(16,185,129,0.7)]' : 'bg-rose-500'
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

      <div className="flex items-center gap-1.5 shrink-0">
        <div ref={menuRef} className="relative">
          <button
            type="button"
            onClick={() => setMenuOpen((prev) => !prev)}
            className={`w-7 h-7 rounded-xl border border-slate-200/70 flex items-center justify-center transition cursor-pointer text-[#182820] ${
              menuOpen ? 'bg-white shadow-xs' : 'bg-white/60 hover:bg-white'
            }`}
            title="More options"
            aria-haspopup="menu"
            aria-expanded={menuOpen}
          >
            <MoreVertical className="w-3.5 h-3.5" />
          </button>

          {menuOpen && (
            <div
              role="menu"
              className="absolute right-0 top-full mt-1.5 w-40 rounded-xl bg-white/85 backdrop-blur-xl border border-white/70 shadow-xl py-1 z-50 text-slate-800 animate-in fade-in zoom-in-95 duration-150"
            >
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  onNewChat();
                  setMenuOpen(false);
                }}
                className="w-full px-3 py-2 text-left text-xs font-semibold text-slate-700 hover:bg-[#d8f3dc]/60 hover:text-[#1b4332] flex items-center gap-2 transition cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5 text-[#2d6a4f] shrink-0" />
                <span>New Chat</span>
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  onToggleHistory();
                  setMenuOpen(false);
                }}
                className={`w-full px-3 py-2 text-left text-xs font-semibold flex items-center justify-between gap-2 transition cursor-pointer ${
                  showHistory
                    ? 'bg-[#d8f3dc]/70 text-[#1b4332]'
                    : 'text-slate-700 hover:bg-[#d8f3dc]/60 hover:text-[#1b4332]'
                }`}
              >
                <span className="flex items-center gap-2">
                  <History className="w-3.5 h-3.5 text-[#2d6a4f] shrink-0" />
                  <span>History</span>
                </span>
                {showHistory && <Check className="w-3.5 h-3.5 text-[#2d6a4f] shrink-0" />}
              </button>
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={onClose}
          className="w-7 h-7 rounded-xl bg-white/60 hover:bg-white border border-slate-200/70 text-[#182820] flex items-center justify-center transition cursor-pointer"
          title="Close"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
};
