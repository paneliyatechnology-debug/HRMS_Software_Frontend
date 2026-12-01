'use client';

import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { useAuth } from './AuthContext';
import { useSocket } from './SocketContext';
import {
  aiService,
  type AiConversation,
  type AiHealth,
  type AiMessage,
  type AiSuggestion,
} from '../services/ai.service';

interface AIChatContextValue {
  isOpen: boolean;
  isMinimized: boolean;
  showHistory: boolean;
  setIsOpen: (open: boolean) => void;
  setIsMinimized: (min: boolean) => void;
  setShowHistory: (show: boolean) => void;
  health: AiHealth | null;
  suggestions: AiSuggestion[];
  conversations: AiConversation[];
  activeConversationId: string | null;
  messages: AiMessage[];
  isStreaming: boolean;
  loadingHistory: boolean;
  error: string | null;
  sendMessage: (text: string) => Promise<void>;
  stopGeneration: () => Promise<void>;
  retryLast: () => Promise<void>;
  startNewChat: () => void;
  selectConversation: (id: string) => Promise<void>;
  deleteConversation: (id: string) => Promise<void>;
  refreshHealth: () => Promise<void>;
}

const AIChatContext = createContext<AIChatContextValue | undefined>(undefined);

export const AIChatProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { isAuthenticated, user, planStatus } = useAuth();
  const { socket } = useSocket();
  const [isOpen, setIsOpen] = useState(false);
  const [isMinimized, setIsMinimized] = useState(false);
  const [showHistory, setShowHistory] = useState(false);

  const [health, setHealth] = useState<AiHealth | null>(null);
  const [suggestions, setSuggestions] = useState<AiSuggestion[]>([]);
  const [conversations, setConversations] = useState<AiConversation[]>([]);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [messages, setMessages] = useState<AiMessage[]>([]);
  const [isStreaming, setIsStreaming] = useState(false);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const lastPromptRef = useRef<string>('');

  const roleUpper = String(user?.role || '').toUpperCase();
  const isPlanAllowed =
    roleUpper === 'SUPER_ADMIN' ||
    (planStatus.checked && planStatus.premium && (planStatus.features.length === 0 || planStatus.features.includes('ai_assistant')));

  const refreshHealth = useCallback(async () => {
    if (!isAuthenticated) return;
    try {
      const h = await aiService.getHealth();
      setHealth(h);
    } catch {
      setHealth({
        enabled: true,
        online: false,
        provider: 'gemini',
        model: 'gemini-3.5-flash-lite',
        modelAvailable: false,
        planAllowed: true,
        error: 'Unable to reach AI service.',
      });
    }
  }, [isAuthenticated]);

  const loadSidebarData = useCallback(async () => {
    if (!isAuthenticated || !isPlanAllowed) return;
    try {
      const [sug, convs] = await Promise.all([
        aiService.getSuggestions().catch(() => []),
        aiService.listConversations().catch(() => []),
      ]);
      setSuggestions(sug);
      setConversations(convs);
    } catch {
      // ignore
    }
  }, [isAuthenticated, isPlanAllowed]);

  useEffect(() => {
    // Always clear previous user's active conversation when user changes or logs out
    setActiveConversationId(null);
    setMessages([]);
    setConversations([]);
    setError(null);
    setIsStreaming(false);

    if (!isAuthenticated || !user?.id) {
      setIsOpen(false);
      setHealth(null);
      return;
    }
    if (isPlanAllowed) {
      void refreshHealth();
      void loadSidebarData();
    }
  }, [isAuthenticated, user?.id, isPlanAllowed, refreshHealth, loadSidebarData]);

  const startNewChat = useCallback(() => {
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }
    setActiveConversationId(null);
    setMessages([]);
    setError(null);
    setIsStreaming(false);
  }, []);

  const selectConversation = useCallback(async (id: string) => {
    setLoadingHistory(true);
    setError(null);
    try {
      const data = await aiService.getConversation(id);
      setActiveConversationId(id);
      setMessages(data.messages || []);
    } catch (err: any) {
      setError(err?.message || 'Could not load conversation.');
    } finally {
      setLoadingHistory(false);
    }
  }, []);

  const deleteConversation = useCallback(
    async (id: string) => {
      try {
        await aiService.deleteConversation(id);
        setConversations((prev) => prev.filter((c) => c.id !== id));
        if (activeConversationId === id) {
          startNewChat();
        }
      } catch (err: any) {
        setError(err?.message || 'Failed to delete conversation.');
      }
    },
    [activeConversationId, startNewChat],
  );

  const stopGeneration = useCallback(async () => {
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }
    if (socket?.connected) {
      socket.emit('ai_cancel', { conversationId: activeConversationId || undefined });
    } else if (activeConversationId) {
      await aiService.cancelStream(activeConversationId).catch(() => undefined);
    }
    setIsStreaming(false);
    setMessages((prev) =>
      prev.map((m) =>
        m.status === 'streaming'
          ? { ...m, status: 'cancelled', toolActivity: null, content: m.content || 'Generation stopped.' }
          : m,
      ),
    );
  }, [activeConversationId, socket]);

  const sendMessage = useCallback(
    async (text: string) => {
      const trimmed = text.trim();
      if (!trimmed || isStreaming) return;
      lastPromptRef.current = trimmed;
      setError(null);
      setIsStreaming(true);

      const tempUserId = `u-${Date.now()}`;
      const tempBotId = `a-${Date.now()}`;
      const nowIso = new Date().toISOString();

      setMessages((prev) => [
        ...prev,
        {
          id: tempUserId,
          conversationId: activeConversationId || 'pending',
          role: 'user',
          content: trimmed,
          status: 'completed',
          createdAt: nowIso,
        },
        {
          id: tempBotId,
          conversationId: activeConversationId || 'pending',
          role: 'assistant',
          content: '',
          status: 'streaming',
          attachments: [],
          createdAt: nowIso,
          toolActivity: null,
        },
      ]);

      // Prefer real-time Socket.IO when connected (eliminates HTTP/SSE proxy timeouts)
      if (socket?.connected) {
        const requestId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
        await new Promise<void>((resolve) => {
          let settled = false;
          const cleanup = () => {
            if (settled) return;
            settled = true;
            socket.off('ai_meta', onMeta);
            socket.off('ai_tool', onTool);
            socket.off('ai_token', onToken);
            socket.off('ai_attachment', onAttachment);
            socket.off('ai_done', onDone);
            socket.off('ai_error', onErr);
            setIsStreaming(false);
            resolve();
          };

          const timer = setTimeout(() => {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === tempBotId && m.status === 'streaming'
                  ? { ...m, status: 'error', toolActivity: null, content: m.content || 'AI request timed out. Please try again.' }
                  : m,
              ),
            );
            cleanup();
          }, 125000);

          const onMeta = (meta: any) => {
            if (meta?.requestId !== requestId) return;
            if (meta.conversationId) setActiveConversationId(meta.conversationId);
          };
          const onTool = (ev: any) => {
            if (ev?.requestId !== requestId) return;
            setMessages((prev) =>
              prev.map((m) =>
                m.id === tempBotId ? { ...m, toolActivity: `Running ${String(ev.toolName || '').replace(/_/g, ' ')}...` } : m,
              ),
            );
          };
          const onToken = (ev: any) => {
            if (ev?.requestId !== requestId) return;
            const tok = String(ev?.token || '');
            setMessages((prev) =>
              prev.map((m) => (m.id === tempBotId ? { ...m, toolActivity: null, content: m.content + tok } : m)),
            );
          };
          const onAttachment = (ev: any) => {
            if (ev?.requestId !== requestId || !ev?.attachment) return;
            setMessages((prev) =>
              prev.map((m) =>
                m.id === tempBotId ? { ...m, attachments: [...(m.attachments || []), ev.attachment] } : m,
              ),
            );
          };
          const onDone = (doneData: any) => {
            if (doneData?.requestId !== requestId) return;
            clearTimeout(timer);
            setMessages((prev) =>
              prev.map((m) =>
                m.id === tempBotId
                  ? {
                      ...m,
                      id: doneData?.assistantMessage?.id || m.id,
                      conversationId: doneData?.conversationId || m.conversationId,
                      content: doneData?.assistantMessage?.content || m.content,
                      status: 'completed',
                      toolActivity: null,
                      attachments: doneData?.attachments?.length ? doneData.attachments : m.attachments,
                    }
                  : m,
              ),
            );
            void loadSidebarData();
            cleanup();
          };
          const onErr = (ev: any) => {
            if (ev?.requestId !== requestId) return;
            clearTimeout(timer);
            const msg = String(ev?.message || 'AI request failed.');
            setError(msg);
            setMessages((prev) =>
              prev.map((m) => (m.id === tempBotId ? { ...m, status: 'error', toolActivity: null, content: msg } : m)),
            );
            cleanup();
          };

          socket.on('ai_meta', onMeta);
          socket.on('ai_tool', onTool);
          socket.on('ai_token', onToken);
          socket.on('ai_attachment', onAttachment);
          socket.on('ai_done', onDone);
          socket.on('ai_error', onErr);
          socket.emit('ai_chat', {
            requestId,
            conversationId: activeConversationId || undefined,
            message: trimmed,
          });
        });
        return;
      }

      const controller = new AbortController();
      abortRef.current = controller;

      try {
        let resolvedConvId = activeConversationId;
        await aiService.streamChat(
          { conversationId: activeConversationId || undefined, message: trimmed },
          {
            signal: controller.signal,
            onMeta: (meta) => {
              resolvedConvId = meta.conversationId;
              setActiveConversationId(meta.conversationId);
            },
            onTool: (toolName) => {
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === tempBotId
                    ? { ...m, toolActivity: `Running ${toolName.replace(/_/g, ' ')}...` }
                    : m,
                ),
              );
            },
            onToken: (token) => {
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === tempBotId
                    ? { ...m, toolActivity: null, content: m.content + token }
                    : m,
                ),
              );
            },
            onAttachment: (att) => {
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === tempBotId
                    ? { ...m, attachments: [...(m.attachments || []), att] }
                    : m,
                ),
              );
            },
            onDone: (doneData) => {
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === tempBotId
                    ? {
                        ...m,
                        id: doneData?.assistantMessage?.id || m.id,
                        conversationId: doneData?.conversationId || resolvedConvId || m.conversationId,
                        content: doneData?.assistantMessage?.content || m.content,
                        status: 'completed',
                        toolActivity: null,
                        attachments: doneData?.attachments?.length ? doneData.attachments : m.attachments,
                      }
                    : m,
                ),
              );
            },
            onError: (errMsg) => {
              setError(errMsg);
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === tempBotId
                    ? { ...m, status: 'error', toolActivity: null, content: errMsg }
                    : m,
                ),
              );
            },
          },
        );
        void loadSidebarData();
      } catch (err: any) {
        if (err?.name !== 'AbortError') {
          const msg = err?.message || 'Failed to get AI response.';
          setError(msg);
          setMessages((prev) =>
            prev.map((m) =>
              m.id === tempBotId ? { ...m, status: 'error', toolActivity: null, content: msg } : m,
            ),
          );
        }
      } finally {
        abortRef.current = null;
        setIsStreaming(false);
      }
    },
    [activeConversationId, isStreaming, loadSidebarData, socket],
  );

  const retryLast = useCallback(async () => {
    if (!lastPromptRef.current || isStreaming) return;
    await sendMessage(lastPromptRef.current);
  }, [isStreaming, sendMessage]);

  return (
    <AIChatContext.Provider
      value={{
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
        error,
        sendMessage,
        stopGeneration,
        retryLast,
        startNewChat,
        selectConversation,
        deleteConversation,
        refreshHealth,
      }}
    >
      {children}
    </AIChatContext.Provider>
  );
};

export function useAIChatContext() {
  const ctx = useContext(AIChatContext);
  if (!ctx) throw new Error('useAIChatContext must be used inside AIChatProvider');
  return ctx;
}
