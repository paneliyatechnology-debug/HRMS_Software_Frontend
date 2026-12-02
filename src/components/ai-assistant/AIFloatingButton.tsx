'use client';

import React from 'react';
import { Bot } from 'lucide-react';
import { useAIChat } from '../../hooks/useAIChat';

export const AIFloatingButton: React.FC = () => {
  const { isOpen, isMinimized, setIsOpen, setIsMinimized, health, refreshHealth } = useAIChat();

  if (isOpen && !isMinimized) return null;

  return (
    <button
      type="button"
      onClick={() => {
        setIsOpen(true);
        setIsMinimized(false);
        void refreshHealth();
      }}
      className="fixed bottom-20 sm:bottom-6 right-5 z-[9989] inline-flex items-center gap-2.5 px-4 py-3 rounded-full bg-gradient-to-r from-[#087C35] to-[#065D35] hover:opacity-95 text-white shadow-xl hover:shadow-2xl hover:-translate-y-0.5 transition-all cursor-pointer print:hidden"
      title="Open HRMS AI Assistant"
    >
      <div className="relative">
        <Bot className="w-5 h-5" />
        <span
          className={`absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full border border-[#065D35] ${
            health?.online && health?.modelAvailable ? 'bg-emerald-300' : 'bg-amber-300'
          }`}
        />
      </div>
      <span className="text-xs font-extrabold tracking-tight">
        {isMinimized ? 'Resume AI Chat' : 'AI Assistant'}
      </span>
    </button>
  );
};
