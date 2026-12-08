'use client';

import React, { useEffect, useRef } from 'react';
import { Loader2 } from 'lucide-react';
import type { AiMessage, AiSuggestion } from '../../services/ai.service';
import { AIMessageBubble } from './AIMessageBubble';
import { AIRobotMascot } from './AIRobotMascot';
import { AITypingIndicator } from './AITypingIndicator';

export const AIChatMessages: React.FC<{
  messages: AiMessage[];
  suggestions?: AiSuggestion[];
  loadingHistory: boolean;
  isStreaming: boolean;
  onSelectSuggestion?: (prompt: string) => void;
  onRetry: () => void;
}> = ({ messages, loadingHistory, isStreaming, onRetry }) => {
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isStreaming]);

  if (loadingHistory) {
    return (
      <div className="flex-1 flex items-center justify-center p-6 text-xs text-[#68766F] gap-2">
        <Loader2 className="w-4 h-4 animate-spin text-[#087C35]" />
        <span>Loading conversation...</span>
      </div>
    );
  }

  return (
    <div className="flex-1 overflow-y-auto overflow-x-hidden p-3.5 space-y-4 bg-gradient-to-b from-white/40 to-[#EFF7F2]/50 backdrop-blur-sm [scrollbar-width:thin]">
      {messages.length === 0 ? (
        <div className="flex flex-col items-center justify-center min-h-full py-8">
          <div className="text-center space-y-2">
            <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-[#087C35] to-[#065D35] text-white flex items-center justify-center mx-auto shadow-sm overflow-hidden">
              <AIRobotMascot mood="happy" eyeOffset={{ x: 0, y: 0 }} isReady className="w-10 h-10" />
            </div>
            <h4 className="text-sm font-extrabold text-[#182820]">HRMS AI Assistant</h4>
            <p className="text-xs text-[#68766F] max-w-xs mx-auto leading-relaxed">
              Ask about attendance, salary slips, PF, leave balance, or generate Excel/PDF reports in English, Hindi, or Gujarati.
            </p>
          </div>
        </div>
      ) : (
        <>
          {messages.map((msg) => {
            if (msg.role === 'assistant' && msg.status === 'streaming' && !msg.content) {
              return <AITypingIndicator key={msg.id} label={msg.toolActivity} />;
            }
            return (
              <AIMessageBubble
                key={msg.id}
                message={msg}
                onRetry={msg.status === 'error' ? onRetry : undefined}
              />
            );
          })}
        </>
      )}
      <div ref={bottomRef} />
    </div>
  );
};
