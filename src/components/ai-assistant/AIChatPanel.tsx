'use client';

import React from 'react';
import { AlertCircle } from 'lucide-react';
import { useAIChat } from '../../hooks/useAIChat';
import { AIChatHeader } from './AIChatHeader';
import { AIChatHistory } from './AIChatHistory';
import { AIChatInput } from './AIChatInput';
import { AIChatMessages } from './AIChatMessages';

export const AIChatPanel: React.FC = () => {
  const {
    isOpen,
    isMinimized,
    showHistory,
    setIsOpen,
    setIsMinimized,
    setShowHistory,
    health,
    suggestions,
    conversations,
    activeConversationId,
    messages,
    isStreaming,
    loadingHistory,
    sendMessage,
    stopGeneration,
    retryLast,
    startNewChat,
    selectConversation,
    deleteConversation,
  } = useAIChat();

  if (!isOpen || isMinimized) return null;

  const isOffline = health && (!health.enabled || !health.online || !health.modelAvailable);

  return (
    <div
      className={`fixed inset-0 sm:inset-auto sm:bottom-4 sm:right-4 z-[9990] flex flex-col bg-gradient-to-br from-white/75 via-[#eef9f2]/60 to-[#d8f3dc]/50 backdrop-blur-2xl sm:rounded-3xl border border-white/60 ring-1 ring-[#065D35]/10 shadow-[0_24px_60px_-12px_rgba(6,93,53,0.22)] overflow-hidden animate-in fade-in slide-in-from-bottom-4 duration-200 w-full h-full sm:h-[500px] sm:max-h-[calc(100vh-84px)] ${
        showHistory ? 'sm:w-[580px]' : 'sm:w-[390px]'
      }`}
    >
      <AIChatHeader
        health={health}
        showHistory={showHistory}
        onNewChat={startNewChat}
        onToggleHistory={() => setShowHistory(!showHistory)}
        onMinimize={() => setIsMinimized(true)}
        onClose={() => setIsOpen(false)}
      />

      {isOffline && (
        <div className="px-3.5 py-2 bg-amber-50 border-b border-amber-200 text-[11px] text-amber-900 flex items-center gap-2 shrink-0">
          <AlertCircle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
          <span className="truncate">{health?.error || 'AI service is currently unavailable.'}</span>
        </div>
      )}

      <div className="flex-1 flex flex-col sm:flex-row min-h-0 overflow-hidden">
        {showHistory && (
          <AIChatHistory
            conversations={conversations}
            activeId={activeConversationId}
            onSelect={(id) => {
              void selectConversation(id);
            }}
            onDelete={(id) => {
              void deleteConversation(id);
            }}
          />
        )}

        <div className="flex-1 flex flex-col min-w-0 min-h-0">
          <AIChatMessages
            messages={messages}
            suggestions={suggestions}
            loadingHistory={loadingHistory}
            isStreaming={isStreaming}
            onSelectSuggestion={(p) => void sendMessage(p)}
            onRetry={() => void retryLast()}
          />
          <AIChatInput
            isStreaming={isStreaming}
            disabled={Boolean(health && !health.enabled)}
            onSend={(text) => void sendMessage(text)}
            onStop={() => void stopGeneration()}
          />
        </div>
      </div>
    </div>
  );
};
