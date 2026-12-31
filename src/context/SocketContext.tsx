'use client';

import React, { createContext, useContext, useEffect, useRef, useState, ReactNode } from 'react';
import dynamic from 'next/dynamic';
import { createPortal } from 'react-dom';
import { io, Socket } from 'socket.io-client';
import { Bell, CheckCircle2, AlertCircle, Info, X, MessageSquare } from 'lucide-react';
import { getSocketBaseUrl } from '../lib/config';
import { clearApiCache, api } from '../lib/api';
import { bindActiveAttendanceSocket } from '../lib/attendanceSocket';
import {
  emitNotificationClearAll,
  emitNotificationDelete,
  emitNotificationList,
  emitNotificationRead,
  emitNotificationReadAll,
  isNotificationSocketConnected,
} from '../lib/notificationSocket';
import { getCookie, removeCookie } from '../lib/cookies';
import { useAuth } from './AuthContext';
import {
  clearFcmToken,
  getNotificationPermissionState,
  hasFirebaseWebConfig,
  requestFcmToken,
  subscribeForegroundMessages,
  getSessionFcmToken,
  setSessionFcmToken,
  isSessionFcmTokenRegistered,
  clearSessionFcmToken,
} from '../lib/firebase';
import {
  receiveIncomingSocketMessage,
  receiveIncomingSocketEdit,
  receiveIncomingSocketDelete,
  applyReadReceipt,
} from '../lib/chatService';
const ChatCallOverlay = dynamic(
  () => import('../components/chat/ChatCallOverlay').then((m) => m.ChatCallOverlay),
  { ssr: false },
);
const MeetingOverlay = dynamic(
  () => import('../components/chat/MeetingOverlay').then((m) => m.MeetingOverlay),
  { ssr: false },
);
import { ModalStackManager } from '../components/common/ModalStackManager';

export interface AppNotice {
  id: string;
  kind: 'message' | 'leave' | 'task' | 'company' | 'order' | 'support' | string;
  type?: string;
  title: string;
  message: string;
  module: string;
  isRead?: boolean;
  displayDate?: string;
  displayTime?: string;
  createdAt: string;
}

export interface ToastItem {
  id: string;
  title: string;
  message: string;
  type: 'info' | 'success' | 'warning' | 'error';
  module?: string;
  timestamp: string;
}

interface SocketContextType {
  socket: Socket | null;
  isConnected: boolean;
  onlineUserIds: string[];
  hasPresenceSnapshot: boolean;
  toasts: ToastItem[];
  showToast: (toast: Omit<ToastItem, 'id' | 'timestamp'>) => void;
  removeToast: (id: string) => void;
  emitChatMessage: (message: any) => void;
  emitChatEdit: (payload: any) => void;
  emitChatDelete: (payload: any) => void;
  emitChatTyping: (payload: any) => void;
  emitDirectTyping: (targetUserId: string, isTyping: boolean) => void;
  emitGroupTyping: (groupId: string, isTyping: boolean) => void;
  emitChatRead: (payload: any) => void;
  joinTeamChat: (teamId: string) => void;
  emitTeamChat: (payload: { teamId: string; text: string }) => void;
  emitTeamChatTyping: (teamId: string) => void;
  emitLeaveApplied: (leaveData: any) => void;
  emitLeaveStatusUpdated: (payload: any) => void;
  notices: AppNotice[];
  noticesLoading: boolean;
  noticesError: string | null;
  readNoticeIds: string[];
  unreadNoticesCount: number;
  hasMoreNotices: boolean;
  markNoticeRead: (id: string) => void;
  markAllNoticesRead: () => void;
  deleteNotice: (id: string) => void;
  clearAllNotices: () => void;
  refreshNotices: () => Promise<void>;
  loadMoreNotices: () => Promise<void>;
  fcmPermission: NotificationPermission | 'unsupported';
  fcmToken: string | null;
  fcmConfigured: boolean;
  fcmEnabled: boolean;
  fcmBusy: boolean;
  fcmError: string | null;
  enablePushNotifications: () => Promise<boolean>;
  disablePushNotifications: () => Promise<void>;
}

const SocketContext = createContext<SocketContextType>({
  socket: null,
  isConnected: false,
  onlineUserIds: [],
  hasPresenceSnapshot: false,
  toasts: [],
  showToast: () => { },
  removeToast: () => { },
  emitChatMessage: () => { },
  emitChatEdit: () => { },
  emitChatDelete: () => { },
  emitChatTyping: () => { },
  emitDirectTyping: () => { },
  emitGroupTyping: () => { },
  emitChatRead: () => { },
  joinTeamChat: () => { },
  emitTeamChat: () => { },
  emitTeamChatTyping: () => { },
  emitLeaveApplied: () => { },
  emitLeaveStatusUpdated: () => { },
  notices: [],
  noticesLoading: false,
  noticesError: null,
  readNoticeIds: [],
  unreadNoticesCount: 0,
  hasMoreNotices: false,
  markNoticeRead: () => { },
  markAllNoticesRead: () => { },
  deleteNotice: () => { },
  clearAllNotices: () => { },
  refreshNotices: async () => { },
  loadMoreNotices: async () => { },
  fcmPermission: 'default',
  fcmToken: null,
  fcmConfigured: false,
  fcmEnabled: false,
  fcmBusy: false,
  fcmError: null,
  enablePushNotifications: async () => false,
  disablePushNotifications: async () => { },
});

let fcmSavedInSession = '';
let fcmAutoEnableInFlight: Promise<any> | null = null;

function getCachedFcmTokenForUser(userId?: string): string | null {
  if (!userId) return null;
  const prefix = `${userId}:`;
  if (fcmSavedInSession.startsWith(prefix)) {
    return fcmSavedInSession.slice(prefix.length) || null;
  }
  const sessionToken = getSessionFcmToken(userId);
  if (sessionToken) {
    fcmSavedInSession = `${userId}:${sessionToken}`;
    return sessionToken;
  }
  return null;
}

export const SocketProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const { isAuthenticated, user, role, planStatus } = useAuth();
  const [mounted, setMounted] = useState(false);
  const [socket, setSocket] = useState<Socket | null>(null);
  const [isConnected, setIsConnected] = useState(false);
  const [onlineUserIds, setOnlineUserIds] = useState<string[]>([]);
  const [hasPresenceSnapshot, setHasPresenceSnapshot] = useState(false);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const recentToastKeysRef = useRef<Map<string, number>>(new Map());
  const seenChatNotifIdsRef = useRef<Set<string>>(new Set());
  const [notices, setNotices] = useState<AppNotice[]>([]);
  const [noticesLoading, setNoticesLoading] = useState(false);
  const [noticesError, setNoticesError] = useState<string | null>(null);
  const [readNoticeIds, setReadNoticeIds] = useState<string[]>([]);
  const [unreadNoticesCount, setUnreadNoticesCount] = useState(0);
  const [hasMoreNotices, setHasMoreNotices] = useState(false);
  const nextNoticesCursorRef = useRef<string | null>(null);
  const hasLoadedNoticesRef = useRef(false);
  const latestNoticeAtRef = useRef<string | null>(null);
  const seenNotificationIdsRef = useRef<Set<string>>(new Set());
  const [fcmPermission, setFcmPermission] = useState<NotificationPermission | 'unsupported'>(() =>
    getNotificationPermissionState(),
  );
  const [fcmToken, setFcmToken] = useState<string | null>(null);
  const [fcmEnabled, setFcmEnabled] = useState(false);
  const [fcmBusy, setFcmBusy] = useState(false);
  const [fcmError, setFcmError] = useState<string | null>(null);
  const fcmConfigured = hasFirebaseWebConfig();

  useEffect(() => {
    setMounted(true);
  }, []);

  const markNoticeRead = (id: string) => {
    setReadNoticeIds((prev) => (prev.includes(id) ? prev : [...prev, id]));
    setNotices((prev) => prev.map((n) => (n.id === id ? { ...n, isRead: true } : n)));
    if (isNotificationSocketConnected()) {
      void emitNotificationRead(id)
        .then((res) => {
          if (typeof res?.unreadCount === 'number') setUnreadNoticesCount(res.unreadCount);
        })
        .catch(() => { });
    }
  };

  const markAllNoticesRead = () => {
    setReadNoticeIds(notices.map((n) => n.id));
    setNotices((prev) => prev.map((n) => ({ ...n, isRead: true })));
    setUnreadNoticesCount(0);
    if (isNotificationSocketConnected()) {
      void emitNotificationReadAll()
        .then((res) => {
          if (typeof res?.unreadCount === 'number') setUnreadNoticesCount(res.unreadCount);
        })
        .catch(() => { });
    }
  };

  const deleteNotice = (id: string) => {
    setNotices((prev) => prev.filter((n) => n.id !== id));
    setReadNoticeIds((prev) => prev.filter((rid) => rid !== id));
    if (isNotificationSocketConnected()) {
      void emitNotificationDelete(id)
        .then((res) => {
          if (typeof res?.unreadCount === 'number') setUnreadNoticesCount(res.unreadCount);
        })
        .catch(() => { });
    }
  };

  const clearAllNotices = () => {
    setNotices([]);
    setReadNoticeIds([]);
    setUnreadNoticesCount(0);
    setHasMoreNotices(false);
    nextNoticesCursorRef.current = null;
    if (isNotificationSocketConnected()) {
      void emitNotificationClearAll().catch(() => { });
    }
  };

  const lastNoticesFetchRef = useRef<{ userId: string; at: number }>({ userId: '', at: 0 });
  const noticesPromiseRef = useRef<Promise<void> | null>(null);

  const applyNoticeList = (list: AppNotice[], append: boolean) => {
    const readIdsFromServer = list.filter((n) => n.isRead).map((n) => n.id);
    if (readIdsFromServer.length > 0) {
      setReadNoticeIds((prev) => Array.from(new Set([...prev, ...readIdsFromServer])));
    }
    setNotices((prev) => {
      const base = append ? prev : [];
      const merged = [...base];
      const existingIds = new Set(merged.map((m) => m.id));
      for (const item of list) {
        seenNotificationIdsRef.current.add(item.id);
        if (!existingIds.has(item.id)) {
          merged.push(item);
          existingIds.add(item.id);
        }
      }
      if (!append) {
        for (const item of prev) {
          if (!existingIds.has(item.id)) {
            merged.push(item);
            existingIds.add(item.id);
          }
        }
      }
      merged.sort((a, b) => (Date.parse(b?.createdAt || '') || 0) - (Date.parse(a?.createdAt || '') || 0));
      if (merged[0]?.createdAt) latestNoticeAtRef.current = merged[0].createdAt;
      return merged.slice(0, 100);
    });
  };

  const refreshNotices = async (force = false) => {
    if (!isAuthenticated || !user?.id || (user as any)?.faceKioskOnly) {
      setNotices([]);
      setUnreadNoticesCount(0);
      setNoticesError(null);
      return;
    }
    if (!isNotificationSocketConnected()) {
      return;
    }
    if (
      !force &&
      hasLoadedNoticesRef.current &&
      lastNoticesFetchRef.current.userId === user.id &&
      Date.now() - lastNoticesFetchRef.current.at < 5_000
    ) {
      return;
    }
    if (noticesPromiseRef.current) {
      return noticesPromiseRef.current;
    }
    setNoticesLoading(true);
    setNoticesError(null);
    const run = (async () => {
      try {
        const res = await emitNotificationList({ limit: 20 });
        lastNoticesFetchRef.current = { userId: user.id, at: Date.now() };
        hasLoadedNoticesRef.current = true;
        const list = Array.isArray(res?.data) ? res.data : [];
        nextNoticesCursorRef.current = res?.nextCursor ?? null;
        setHasMoreNotices(Boolean(res?.hasMore));
        if (typeof res?.unreadCount === 'number') {
          setUnreadNoticesCount(res.unreadCount);
        }
        applyNoticeList(list, false);
      } catch (err) {
        setNoticesError(err instanceof Error ? err.message : 'Could not load notifications.');
      } finally {
        setNoticesLoading(false);
        noticesPromiseRef.current = null;
      }
    })();
    noticesPromiseRef.current = run;
    return run;
  };

  const loadMoreNotices = async () => {
    if (!isAuthenticated || !user?.id || !isNotificationSocketConnected() || !hasMoreNotices || !nextNoticesCursorRef.current) {
      return;
    }
    setNoticesLoading(true);
    try {
      const res = await emitNotificationList({ cursor: nextNoticesCursorRef.current, limit: 20 });
      const list = Array.isArray(res?.data) ? res.data : [];
      nextNoticesCursorRef.current = res?.nextCursor ?? null;
      setHasMoreNotices(Boolean(res?.hasMore));
      if (typeof res?.unreadCount === 'number') {
        setUnreadNoticesCount(res.unreadCount);
      }
      applyNoticeList(list, true);
    } catch {
      // ignore load-more error
    } finally {
      setNoticesLoading(false);
    }
  };

  useEffect(() => {
    if (!isAuthenticated || !user?.id) {
      setNotices([]);
      setReadNoticeIds([]);
      setUnreadNoticesCount(0);
      setHasMoreNotices(false);
      nextNoticesCursorRef.current = null;
      hasLoadedNoticesRef.current = false;
      latestNoticeAtRef.current = null;
      seenNotificationIdsRef.current.clear();
      setNoticesError(null);
    }
  }, [isAuthenticated, user?.id, (user as any)?.companyId]);

  useEffect(() => {
    const handleLogoutResetFcm = () => {
      fcmSavedInSession = '';
      setFcmToken(null);
      setFcmEnabled(false);
      setNotices([]);
      setReadNoticeIds([]);
      setUnreadNoticesCount(0);
      setHasMoreNotices(false);
      nextNoticesCursorRef.current = null;
      hasLoadedNoticesRef.current = false;
      latestNoticeAtRef.current = null;
      seenNotificationIdsRef.current.clear();
      fcmAutoEnableInFlight = null;
      clearSessionFcmToken();
    };
    window.addEventListener('hrms_auth_logout', handleLogoutResetFcm);
    return () => {
      window.removeEventListener('hrms_auth_logout', handleLogoutResetFcm);
    };
  }, []);

  useEffect(() => {
    setFcmPermission(getNotificationPermissionState());
    if (!isAuthenticated || !user?.id) {
      setFcmToken(null);
      setFcmEnabled(false);
      setFcmError(null);
      setReadNoticeIds([]);
      return;
    }
    const isLocalhostOrigin =
      typeof window !== 'undefined' &&
      (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');
    if (isLocalhostOrigin) {
      // Prevent localhost dev from registering/receiving push notifications meant for live/dev domain
      void (async () => {
        try {
          if (!('serviceWorker' in navigator)) return;
          const regs = await navigator.serviceWorker.getRegistrations();
          const hasFcmSw = regs.some((reg) => reg.active?.scriptURL?.includes('firebase-messaging-sw.js'));
          if (!hasFcmSw) return;
          const existingRes = await requestFcmToken().catch(() => null);
          if (existingRes?.token) {
            await api.removeFcmToken(existingRes.token).catch(() => { });
          }
          await clearFcmToken();
          for (const reg of regs) {
            if (reg.active?.scriptURL?.includes('firebase-messaging-sw.js')) {
              await reg.unregister();
            }
          }
          clearSessionFcmToken();
        } catch {
          // ignore
        }
      })();
      return;
    }

    const key = `hrms_fcm_enabled_${user.id}`;
    const disabledByUser = typeof window !== 'undefined' && localStorage.getItem(key) === 'false';
    const perm = getNotificationPermissionState();
    if (disabledByUser || !hasFirebaseWebConfig() || perm === 'denied' || perm === 'unsupported') {
      return;
    }

    let cancelled = false;
    let gestureAttached = false;
    const tryAutoEnable = async () => {
      const cachedToken = getCachedFcmTokenForUser(user.id);
      if (cachedToken && getNotificationPermissionState() === 'granted') {
        setFcmToken(cachedToken);
        setFcmEnabled(true);
        setFcmPermission('granted');
        setFcmError(null);
        return;
      }
      try {
        if (!fcmAutoEnableInFlight) {
          fcmAutoEnableInFlight = requestFcmToken().finally(() => {
            fcmAutoEnableInFlight = null;
          });
        }
        const res = await fcmAutoEnableInFlight;
        if (cancelled || !res) return;
        setFcmPermission(res.permission);
        if (res.token) {
          const savedPair = `${user.id}:${res.token}`;
          const alreadySaved =
            fcmSavedInSession === savedPair ||
            isSessionFcmTokenRegistered(user.id, res.token);
          if (!alreadySaved) {
            fcmSavedInSession = savedPair;
            try {
              await api.saveFcmToken(res.token);
              setSessionFcmToken(user.id, res.token);
            } catch {
              if (fcmSavedInSession === savedPair) fcmSavedInSession = '';
            }
          }
          if (cancelled) return;
          if (typeof window !== 'undefined') localStorage.setItem(key, 'true');
          setFcmToken(res.token);
          setFcmEnabled(true);
          setFcmError(null);
          return;
        }
        if (res.permission === 'default' && typeof window !== 'undefined' && !gestureAttached) {
          gestureAttached = true;
          const onFirstGesture = () => {
            window.removeEventListener('pointerdown', onFirstGesture);
            void tryAutoEnable();
          };
          window.addEventListener('pointerdown', onFirstGesture, { once: true });
        }
      } catch {
        // ignore silent auto-enable errors
      }
    };

    void tryAutoEnable();
    return () => {
      cancelled = true;
    };
  }, [isAuthenticated, user?.id]);

  const enablePushNotifications = async (): Promise<boolean> => {
    if (!isAuthenticated || !user?.id) {
      setFcmError('Please log in first to enable notifications.');
      return false;
    }
    const cachedToken = fcmToken || getCachedFcmTokenForUser(user.id);
    if (cachedToken && getNotificationPermissionState() === 'granted') {
      setFcmToken(cachedToken);
      setFcmEnabled(true);
      setFcmPermission('granted');
      return true;
    }
    setFcmBusy(true);
    setFcmError(null);
    try {
      const result = await requestFcmToken();
      setFcmPermission(result.permission);
      if (!result.token) {
        setFcmEnabled(false);
        setFcmError(result.error || 'Could not enable push notifications.');
        return false;
      }
      const savedPair = `${user.id}:${result.token}`;
      if (!isSessionFcmTokenRegistered(user.id, result.token)) {
        await api.saveFcmToken(result.token);
      }
      fcmSavedInSession = savedPair;
      setSessionFcmToken(user.id, result.token);
      if (typeof window !== 'undefined') {
        localStorage.setItem(`hrms_fcm_enabled_${user.id}`, 'true');
      }
      setFcmToken(result.token);
      setFcmEnabled(true);
      return true;
    } catch (err) {
      setFcmEnabled(false);
      setFcmError(err instanceof Error ? err.message : 'Failed to enable push notifications.');
      return false;
    } finally {
      setFcmBusy(false);
    }
  };

  const disablePushNotifications = async (): Promise<void> => {
    setFcmBusy(true);
    try {
      const tokenToRemove = fcmToken || getCachedFcmTokenForUser(user?.id);
      if (tokenToRemove) {
        await api.removeFcmToken(tokenToRemove).catch(() => { });
      }
      fcmSavedInSession = '';
      clearSessionFcmToken();
      if (typeof window !== 'undefined' && user?.id) {
        localStorage.setItem(`hrms_fcm_enabled_${user.id}`, 'false');
      }
      await clearFcmToken();
      setFcmToken(null);
      setFcmEnabled(false);
      setFcmError(null);
    } finally {
      setFcmBusy(false);
    }
  };

  useEffect(() => {
    if (!isAuthenticated || !user?.id || !fcmEnabled || fcmPermission !== 'granted') return;
    let unsub: (() => void) | null = null;
    let active = true;
    void subscribeForegroundMessages((payload) => {
      if (!active) return;
      const data = payload.data || {};
      const title = payload.notification?.title || data.title || 'HRMS Notification';
      const message = payload.notification?.body || data.body || data.message || '';
      const id = data.id || payload.messageId || `fcm-${Date.now()}`;
      if (seenNotificationIdsRef.current.has(id)) return;
      seenNotificationIdsRef.current.add(id);
      const mod = data.module || 'notifications';
      setNotices((prev) => {
        if (prev.some((n) => n.id === id)) return prev;
        return [{ id, kind: 'message' as const, title, message, module: mod, createdAt: new Date().toISOString() }, ...prev].slice(0, 100);
      });
      setUnreadNoticesCount((c) => c + 1);
      showToast({ title, message, type: 'info', module: mod });
    }).then((fn) => {
      if (!active) {
        fn?.();
        return;
      }
      unsub = fn;
    });
    return () => {
      active = false;
      unsub?.();
    };
  }, [isAuthenticated, user?.id, fcmEnabled, fcmPermission]);

  const showToast = (item: Omit<ToastItem, 'id' | 'timestamp'>) => {
    const now = Date.now();
    const dedupeKey =
      item.module === 'chat'
        ? `chat|${String(item.message || '').trim()}`
        : `${item.module || ''}|${item.title}|${item.message}`;
    const lastSeen = recentToastKeysRef.current.get(dedupeKey);
    if (lastSeen && now - lastSeen < 4000) {
      return;
    }
    recentToastKeysRef.current.set(dedupeKey, now);
    if (recentToastKeysRef.current.size > 50) {
      for (const [k, ts] of recentToastKeysRef.current.entries()) {
        if (now - ts > 10000) recentToastKeysRef.current.delete(k);
      }
    }

    const id = `toast-${now}-${Math.random()}`;
    const newToast: ToastItem = {
      ...item,
      id,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };

    setToasts((prev) => [newToast, ...prev.slice(0, 4)]);

    // Auto-dismiss after 6 seconds
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 6000);
  };

  const removeToast = (id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  };

  const emitChatMessage = (message: any) => {
    if (socket && isConnected) {
      socket.emit('chat_send_message', message);
    }
  };

  const emitChatEdit = (payload: any) => {
    if (socket && isConnected) {
      socket.emit('chat_edit_message', payload);
    }
  };

  const emitChatDelete = (payload: any) => {
    if (socket && isConnected) {
      socket.emit('chat_delete_message', payload);
    }
  };

  const emitChatTyping = (payload: any) => {
    if (socket && isConnected) {
      socket.emit('chat_typing', payload);
    }
  };

  const emitDirectTyping = (targetUserId: string, isTyping: boolean) => {
    if (socket && (isConnected || socket.connected) && targetUserId) {
      socket.emit('direct_chat_typing', { targetUserId, isTyping });
    }
  };

  const emitGroupTyping = (groupId: string, isTyping: boolean) => {
    if (socket && (isConnected || socket.connected) && groupId) {
      socket.emit('group_chat_typing', { groupId, isTyping });
    }
  };

  const emitChatRead = (payload: any) => {
    if (socket && isConnected) {
      socket.emit('chat_read', payload);
    }
  };

  const joinTeamChat = (teamId: string) => {
    if (socket && isConnected && teamId) socket.emit('team_chat_join', { teamId });
  };

  const emitTeamChat = (payload: { teamId: string; text: string }) => {
    if (socket && isConnected && payload?.teamId) socket.emit('team_chat_send', payload);
  };

  const emitTeamChatTyping = (teamId: string) => {
    if (socket && isConnected && teamId) socket.emit('team_chat_typing', { teamId });
  };

  const emitLeaveApplied = (leaveData: any) => {
    // 1. Cross-tab instant local broadcast (0ms tab synchronization)
    if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
      try {
        const localBc = new BroadcastChannel('hrms_realtime_sync');
        localBc.postMessage({ type: 'HRMS_LEAVE_APPLIED', payload: leaveData });
        localBc.close();
      } catch (_) { }
    }

    // 2. WebSocket gateway emit to backend
    if (socket && isConnected) {
      socket.emit('leave_applied', leaveData);
      socket.emit('leave_request', leaveData);
      socket.emit('new_leave_applied', leaveData);
      socket.emit('new_leave_request', leaveData);
      socket.emit('leave_request_submitted', leaveData);
      socket.emit('create_leave', leaveData);
      socket.emit('apply_leave', leaveData);
      socket.emit('notification', {
        module: 'leaves',
        type: 'info',
        title: `📋 New Leave Request: ${leaveData?.employeeName || 'Staff Member'}`,
        message: `${leaveData?.leaveType || 'Leave'} applied (${leaveData?.startDate || ''} to ${leaveData?.endDate || ''}). Reason: ${leaveData?.reason || 'No reason provided'}`,
        data: leaveData,
      });
    }
  };

  const emitLeaveStatusUpdated = (payload: any) => {
    // 1. Cross-tab instant local broadcast (0ms tab synchronization)
    if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
      try {
        const localBc = new BroadcastChannel('hrms_realtime_sync');
        localBc.postMessage({ type: 'HRMS_LEAVE_STATUS_UPDATED', payload });
        localBc.close();
      } catch (_) { }
    }

    // 2. WebSocket gateway emit to backend
    if (socket && isConnected) {
      socket.emit('leave_status_updated', payload);
      socket.emit('leave_updated', payload);
      if (payload.status === 'Approved') {
        socket.emit('leave_approved', payload);
      } else if (payload.status === 'Rejected') {
        socket.emit('leave_rejected', payload);
      }
      socket.emit('notification', {
        module: 'leaves',
        type: payload.status === 'Approved' ? 'success' : 'warning',
        title: `Leave ${payload.status || 'Updated'}: ${payload.employeeName || 'Staff'}`,
        message: `Leave request for ${payload.leaveType || 'period'} has been ${payload.status?.toLowerCase() || 'updated'}.`,
        data: payload,
      });
    }
  };

  useEffect(() => {
    // Check if user is authenticated (from context state or cookie)
    const isAuth =
      isAuthenticated ||
      (typeof window !== 'undefined' && getCookie('hrms_is_authenticated') === 'true');

    if (!isAuth || !user?.id) {
      if (socket) {
        (socket as any).disconnect();
        setSocket(null);
        setIsConnected(false);
      }
      return;
    }

    // BroadcastChannel for instant cross-tab / cross-window sync on same browser
    let bc: BroadcastChannel | null = null;
    if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
      try {
        bc = new BroadcastChannel('hrms_realtime_sync');
      } catch (_) {
        bc = null;
      }
    }

    // Dynamically connect to WebSocket Gateway using URL strictly from .env
    const socketUrl = getSocketBaseUrl();
    if (!socketUrl) return;
    const currentUserId = user.id;
    const currentRole = user.role || role || '';

    const rawToken =
      getCookie('hrms_auth_token') ||
      getCookie('bearerToken') ||
      getCookie('accessToken') ||
      (typeof localStorage !== 'undefined' ? localStorage.getItem('hrms_auth_token') || localStorage.getItem('bearerToken') : null) ||
      '';
    let socketToken: string | undefined;
    if (rawToken && rawToken.includes('.')) {
      try {
        const payload = JSON.parse(atob(rawToken.split('.')[1]));
        if (!payload?.exp || payload.exp * 1000 > Date.now()) {
          socketToken = rawToken;
        }
      } catch {
        socketToken = rawToken;
      }
    }

    const s = io(socketUrl, {
      autoConnect: false,
      withCredentials: true,
      transports: ['websocket', 'polling'],
      auth: {
        token: socketToken,
        userId: currentUserId,
        employeeId: user.employeeId || currentUserId,
        role: currentRole,
        companyId: (user as any)?.companyId,
      },
      query: {
        userId: currentUserId,
        employeeId: user.employeeId || currentUserId,
        role: currentRole,
      },
      reconnectionAttempts: Infinity,
      reconnectionDelay: 2000,
      timeout: 10000,
    });

    const registerPayload = {
      userId: currentUserId,
      id: currentUserId,
      employeeId: user?.employeeId || currentUserId,
      companyId: (user as any)?.companyId || null,
      companyCode: (user as any)?.companyCode || null,
      role: currentRole,
      isSuperAdmin: String(currentRole || '').toUpperCase() === 'SUPER_ADMIN',
    };

    s.on('connect', () => {
      setIsConnected(true);
      bindActiveAttendanceSocket(s);

      // Gateway drops direct messages until this identity is stored on the socket.
      s.emit('register', registerPayload);
      s.emit('authenticate', registerPayload);
      if (hasLoadedNoticesRef.current && latestNoticeAtRef.current) {
        void emitNotificationList({ after: latestNoticeAtRef.current, limit: 20 })
          .then((res) => {
            const list = Array.isArray(res?.data) ? res.data : [];
            if (list.length > 0) applyNoticeList(list, false);
            if (typeof res?.unreadCount === 'number') setUnreadNoticesCount(res.unreadCount);
          })
          .catch(() => { });
      }

      // Join rooms for targeted updates
      if (currentUserId) {
        s.emit('join', currentUserId);
        s.emit('join_user', currentUserId);
        s.emit('join_room', currentUserId);
      }
      if ((user as any)?.companyId) {
        s.emit('join', `company_${(user as any).companyId}`);
        s.emit('join_room', `company_${(user as any).companyId}`);
      }

      const normRole = String(currentRole || '').toUpperCase();
      if (
        normRole === 'SUPER_ADMIN' ||
        normRole === 'ADMIN' ||
        normRole === 'HR_ADMIN' ||
        normRole === 'HR' ||
        normRole === 'COMPANY_ADMIN'
      ) {
        s.emit('join', 'admin_room');
        s.emit('join', 'admins');
        s.emit('join', 'hr');
        s.emit('join_room', 'admin_room');
        s.emit('join_room', 'admins');
      }

      s.emit('user_connected', {
        userId: currentUserId,
        employeeId: user?.employeeId || currentUserId,
        name: `${user?.firstName || ''} ${user?.lastName || ''}`.trim(),
        role: currentRole,
      });

      const isVisible = typeof document === 'undefined' ? true : document.visibilityState === 'visible';
      s.emit('presence_state', { active: isVisible });
      s.emit('presence_list', (ack: any) => {
        if (ack?.ok && Array.isArray(ack.onlineUserIds)) {
          setOnlineUserIds(ack.onlineUserIds.map((id: unknown) => String(id)));
          setHasPresenceSnapshot(true);
        }
      });
    });

    s.on('presence_snapshot', (payload: any) => {
      if (Array.isArray(payload?.onlineUserIds)) {
        setOnlineUserIds(payload.onlineUserIds.map((id: unknown) => String(id)));
        setHasPresenceSnapshot(true);
      }
    });

    s.on('user_presence', (payload: any) => {
      const uid = String(payload?.userId || '').trim();
      if (!uid) return;
      const online = Boolean(payload?.isOnline);
      setHasPresenceSnapshot(true);
      setOnlineUserIds((prev) => {
        const exists = prev.includes(uid);
        if (online && !exists) return [...prev, uid];
        if (!online && exists) return prev.filter((id) => id !== uid);
        return prev;
      });
    });

    s.on('disconnect', () => {
      setIsConnected(false);
      setOnlineUserIds([]);
      setHasPresenceSnapshot(false);
      console.log('Disconnected from WebSocket Gateway');
    });

    const handleVisibilityChange = () => {
      if (!s.connected) return;
      s.emit('presence_state', { active: document.visibilityState === 'visible' });
    };
    const handlePageHide = () => {
      if (!s.connected) return;
      s.emit('presence_state', { active: false });
    };
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleVisibilityChange);
    }
    if (typeof window !== 'undefined') {
      window.addEventListener('pagehide', handlePageHide);
      window.addEventListener('beforeunload', handlePageHide);
    }

    s.on('notification', (payload: any) => {
      showToast({
        title: payload.title || 'System Notification',
        message: payload.message || '',
        type: payload.type || 'info',
        module: payload.module,
      });

      const mod = String(payload.module || '').toLowerCase();
      if (
        mod === 'leave' ||
        mod === 'leaves' ||
        (payload.title && String(payload.title).toLowerCase().includes('leave'))
      ) {
        window.dispatchEvent(new CustomEvent('hrms_leaves_updated', { detail: payload }));
      }
    });

    // Real-Time Leave Socket Listeners (Instant Admin Sync)
    const handleIncomingLeaveRequest = (payload: any) => {
      console.log('⚡ [Socket] New leave request event received:', payload);
      window.dispatchEvent(new CustomEvent('hrms_leaves_updated', { detail: payload }));

      try {
        const rawUser = getCookie('hrms_auth_user');
        const currentUser = rawUser ? JSON.parse(rawUser) : user;
        const uRole = (currentUser?.role || currentRole || '').toUpperCase();
        const isAdmin =
          uRole === 'SUPER_ADMIN' ||
          uRole === 'ADMIN' ||
          uRole === 'HR_ADMIN' ||
          uRole === 'HR' ||
          uRole === 'COMPANY_ADMIN';

        if (isAdmin) {
          showToast({
            title: `📋 New Leave Request: ${payload?.employeeName || payload?.name || 'Staff Member'}`,
            message: `${payload?.leaveType || 'Leave'} applied (${payload?.startDate || ''} to ${payload?.endDate || ''}). Reason: ${payload?.reason || 'No reason provided'}`,
            type: 'info',
            module: 'leaves',
          });
        }
      } catch (_) { }
    };

    s.on('leave_applied', handleIncomingLeaveRequest);
    s.on('leave_request', handleIncomingLeaveRequest);
    s.on('new_leave_applied', handleIncomingLeaveRequest);
    s.on('new_leave_request', handleIncomingLeaveRequest);
    s.on('leave_request_submitted', handleIncomingLeaveRequest);
    s.on('new_leave', handleIncomingLeaveRequest);
    s.on('leave_created', handleIncomingLeaveRequest);
    s.on('apply_leave', handleIncomingLeaveRequest);

    const handleIncomingLeaveStatus = (payload: any) => {
      console.log('⚡ [Socket] Leave status update event received:', payload);
      window.dispatchEvent(new CustomEvent('hrms_leaves_updated', { detail: payload }));

      try {
        const rawUser = getCookie('hrms_auth_user');
        const currentUser = rawUser ? JSON.parse(rawUser) : user;
        const myEmpId = currentUser?.employeeId || currentUser?.id || currentUserId;
        const targetEmpId = payload?.employeeId || payload?.userId;

        if (!targetEmpId || !myEmpId || targetEmpId === myEmpId) {
          const isApproved = payload?.status === 'Approved';
          showToast({
            title: `Leave ${payload?.status || 'Updated'}`,
            message: `Your ${payload?.leaveType || 'leave'} request has been ${payload?.status?.toLowerCase() || 'updated'}.`,
            type: isApproved ? 'success' : 'warning',
            module: 'leaves',
          });
        }
      } catch (_) { }
    };

    s.on('leave_status_updated', handleIncomingLeaveStatus);

    const stateVersionsByRecord = new Map<string, { version: number; serverTimeMs: number }>();
    const handleAttendanceLive = (payload?: any) => {
      const targetId = String(payload?.employeeId || payload?.userId || '').trim();
      const myIds = new Set([currentUserId, user?.employeeId].filter(Boolean).map(String));
      const isForMe = !targetId || myIds.has(targetId);
      const version = Number(payload?.stateVersion || payload?.logic?.stateVersion || 0);
      const serverTimeStr = payload?.serverNow || payload?.logic?.serverTime || '';
      const serverTimeMs = serverTimeStr ? Date.parse(serverTimeStr) : Date.now();
      const workDate = String(payload?.date || payload?.attendance?.workDate || '');
      const attId = String(payload?.attendance?.id || '');
      const stateKey = `${targetId || currentUserId}:${workDate}:${attId}`;
      if (isForMe && version > 0) {
        const prev = stateVersionsByRecord.get(stateKey);
        if (prev && (version < prev.version || (version === prev.version && serverTimeMs <= prev.serverTimeMs))) {
          return;
        }
        stateVersionsByRecord.set(stateKey, { version, serverTimeMs: Number.isFinite(serverTimeMs) ? serverTimeMs : Date.now() });
      }
      if (payload?.summary) {
        window.dispatchEvent(new CustomEvent('hrms_attendance_summary_live', {
          detail: {
            summary: payload.summary,
            summaryRevision: Number(payload.summaryRevision || 0),
            companyId: payload.companyId || '',
          },
        }));
      }
      if (isForMe) {
        window.dispatchEvent(new CustomEvent('hrms_attendance_live', { detail: payload || null }));
      }
      window.dispatchEvent(new CustomEvent('hrms_attendance_office_live', { detail: payload || null }));
      // Only trigger API fallback for the affected user when socket lacks full logic
      if (!payload?.logic && isForMe) {
        clearApiCache('attendance');
        clearApiCache('/dashboard');
        clearApiCache('work');
        window.dispatchEvent(new CustomEvent('hrms_work_status_updated'));
      }
    };
    s.on('attendance_live', handleAttendanceLive);
    s.on('plan_features', (payload: any) => {
      if (!payload || typeof payload !== 'object') return;
      window.dispatchEvent(new CustomEvent('hrms_plan_features_live', { detail: payload }));
    });
    s.on('attendance_timer', (payload: any) => {
      window.dispatchEvent(new CustomEvent('hrms_attendance_timer', { detail: payload || null }));
    });
    s.on('leave_updated', handleIncomingLeaveStatus);
    s.on('leave_approved', handleIncomingLeaveStatus);
    s.on('leave_rejected', handleIncomingLeaveStatus);

    // Explicitly handled events set to prevent duplicate invocations in wildcard
    const explicitLeaveEvents = new Set([
      'leave_applied',
      'leave_request',
      'new_leave_applied',
      'new_leave_request',
      'leave_request_submitted',
      'new_leave',
      'leave_created',
      'apply_leave',
      'leave_status_updated',
      'leave_updated',
      'leave_approved',
      'leave_rejected',
    ]);

    // Wildcard event interceptor for unknown/alternate backend leave event names
    s.onAny((event: string, ...args: any[]) => {
      const ev = String(event || '').toLowerCase();
      if (explicitLeaveEvents.has(ev)) return; // Already handled by specific s.on listener

      const payload = args[0];
      if (
        ev.includes('leave') ||
        (payload && typeof payload === 'object' && (payload.module === 'leaves' || payload.module === 'leave'))
      ) {
        console.log(`⚡ [Socket onAny] Caught alternate leave event: "${event}"`, payload);
        if (
          ev.includes('status') ||
          ev.includes('approved') ||
          ev.includes('rejected') ||
          (payload && payload.status && payload.status !== 'Pending')
        ) {
          handleIncomingLeaveStatus(payload);
        } else {
          handleIncomingLeaveRequest(payload);
        }
      }
    });

    // Listen on BroadcastChannel for multi-tab sync
    if (bc) {
      (bc as any).onmessage = (event: any) => {
        if (!event?.data) return;
        const { type, payload } = event.data;
        if (type === 'HRMS_LEAVE_APPLIED') {
          handleIncomingLeaveRequest(payload);
        } else if (type === 'HRMS_LEAVE_STATUS_UPDATED') {
          handleIncomingLeaveStatus(payload);
        }
      };
    }

    // Real-Time Socket Chat Listeners
    const viewerId = ['SUPER_ADMIN', 'ADMIN', 'HR', 'HR_ADMIN', 'COMPANY_ADMIN'].includes(
      String(currentRole || '').toUpperCase(),
    )
      ? 'company-admin'
      : (user?.employeeId || currentUserId || undefined);

    const pushNotice = (notice: AppNotice) => {
      if (!notice?.id || !notice.title) return;
      const alreadySeen = seenNotificationIdsRef.current.has(notice.id);
      seenNotificationIdsRef.current.add(notice.id);
      if (notice.createdAt && (!latestNoticeAtRef.current || notice.createdAt > latestNoticeAtRef.current)) {
        latestNoticeAtRef.current = notice.createdAt;
      }
      setNotices((prev) => (prev.some((item) => item.id === notice.id) ? prev : [notice, ...prev].slice(0, 100)));
      if (!alreadySeen) {
        showToast({ title: notice.title, message: notice.message, type: 'info', module: notice.module });
      }
      if (
        !alreadySeen &&
        typeof document !== 'undefined' &&
        document.hidden &&
        typeof Notification !== 'undefined' &&
        Notification.permission === 'granted'
      ) {
        try {
          new Notification(notice.title, {
            body: notice.message,
            icon: '/icon-192.png',
            tag: notice.id,
          });
        } catch {
          // Ignore browser notification errors
        }
      }
    };

    s.on('company_data', (payload: { scope?: string; companyId?: string }) => {
      const detail = payload || { scope: 'all' };
      const scope = detail.scope || 'all';
      if (scope === 'all') {
        clearApiCache('/dashboard');
        clearApiCache('/users');
        clearApiCache('/attendance');
        clearApiCache('/leave');
        clearApiCache('/payroll');
        clearApiCache('/companies');
      } else if (scope === 'employees') {
        clearApiCache('/users');
        clearApiCache('/dashboard');
      } else if (scope === 'attendance') {
        clearApiCache('/attendance');
        clearApiCache('/dashboard');
      } else if (scope === 'leaves') {
        clearApiCache('/leave');
        clearApiCache('/dashboard');
      } else if (scope === 'payroll') {
        clearApiCache('/payroll');
        clearApiCache('/dashboard');
      } else if (scope === 'settings' || scope === 'organization') {
        clearApiCache('/companies');
        clearApiCache('/departments');
        clearApiCache('/dashboard');
      } else {
        clearApiCache('/dashboard');
      }
      const fire = (name: string) => window.dispatchEvent(new CustomEvent(name, { detail }));
      window.dispatchEvent(new CustomEvent('hrms_company_data', { detail }));
      if (scope === 'employees' || scope === 'all') fire('hrms_employees_updated');
      if (scope === 'attendance' || scope === 'all') {
        fire('hrms_attendance_updated');
        const targetId = String((detail as any)?.employeeId || (detail as any)?.userId || '').trim();
        const myIds = new Set([currentUserId, user?.employeeId].filter(Boolean).map(String));
        if (!targetId || myIds.has(targetId)) {
          fire('hrms_work_status_updated');
        }
      }
      if (scope === 'leaves' || scope === 'all') {
        fire('hrms_leaves_updated');
        fire('hrms_leave_types_updated');
      }
      if (scope === 'payroll' || scope === 'all') fire('hrms_payroll_updated');
      if (scope === 'settings' || scope === 'all') {
        fire('hrms_settings_updated');
        fire('hrms_companies_updated');
        fire('hrms_schedule_updated');
      }
      if (scope === 'tasks' || scope === 'all') fire('hrms_tasks_updated');
    });

    for (const callEvent of ['call_offer', 'call_answer', 'call_ice', 'call_reject', 'call_end'] as const) {
      s.on(callEvent, (payload: Record<string, unknown>) => {
        window.dispatchEvent(new CustomEvent('hrms_call_event', { detail: { type: callEvent, ...payload } }));
      });
    }

    for (const groupCallEvent of ['group_call_ring', 'group_call_decline', 'group_call_cancel'] as const) {
      s.on(groupCallEvent, (payload: Record<string, unknown>) => {
        window.dispatchEvent(new CustomEvent('hrms_group_call_event', { detail: { type: groupCallEvent, ...payload } }));
      });
    }

    for (const meetingEvent of [
      'meeting_peer_joined',
      'meeting_signal',
      'meeting_peer_left',
      'meeting_chat',
      'meeting_hand',
      'meeting_state',
      'meeting_ended',
      'meeting_expired',
      'meeting_kicked',
      'meeting_extended',
      'meeting_approval_updated',
      'meeting_join_request',
    ] as const) {
      s.on(meetingEvent, (payload: Record<string, unknown>) => {
        if (meetingEvent === 'meeting_join_request') {
          showToast({
            title: 'Meeting Join Request',
            message: `${String(payload?.userName || 'Someone')} wants to join "${String(payload?.title || payload?.roomId || 'Meeting')}"`,
            type: 'info',
            module: 'chat',
          });
        }
        window.dispatchEvent(new CustomEvent('hrms_meeting_event', { detail: { type: meetingEvent, ...payload } }));
      });
    }

    s.on('notification_unread_count', (payload: { unreadCount?: number }) => {
      if (typeof payload?.unreadCount === 'number') {
        setUnreadNoticesCount(Math.max(0, payload.unreadCount));
      }
    });

    s.on('notification_updated', (payload: { id?: string; isRead?: boolean; deleted?: boolean; allRead?: boolean; clearedAll?: boolean; unreadCount?: number }) => {
      if (!payload || typeof payload !== 'object') return;
      if (typeof payload.unreadCount === 'number') {
        setUnreadNoticesCount(Math.max(0, payload.unreadCount));
      }
      if (payload.clearedAll) {
        setNotices([]);
        setReadNoticeIds([]);
        setHasMoreNotices(false);
        nextNoticesCursorRef.current = null;
        return;
      }
      if (payload.allRead) {
        setNotices((prev) => {
          setReadNoticeIds(prev.map((n) => n.id));
          return prev.map((n) => ({ ...n, isRead: true }));
        });
        return;
      }
      if (payload.deleted && payload.id) {
        setNotices((prev) => prev.filter((n) => n.id !== payload.id));
        setReadNoticeIds((prev) => prev.filter((rid) => rid !== payload.id));
        return;
      }
      if (payload.isRead && payload.id) {
        setReadNoticeIds((prev) => (prev.includes(payload.id!) ? prev : [...prev, payload.id!]));
        setNotices((prev) => prev.map((n) => (n.id === payload.id ? { ...n, isRead: true } : n)));
      }
    });

    s.on('notification_new', (payload: { notification?: AppNotice; unreadCount?: number }) => {
      const notice = payload?.notification;
      if (typeof payload?.unreadCount === 'number') {
        setUnreadNoticesCount(Math.max(0, payload.unreadCount));
      }
      if (!notice) return;
      clearApiCache('/dashboard');
      if (notice.module === 'leaves') clearApiCache('/leave');
      if (notice.module === 'tasks') clearApiCache('/tasks');
      if (notice.module === 'companies') clearApiCache('/companies');
      if (notice.module === 'orders') clearApiCache('/orders');
      if (notice.module === 'support') clearApiCache('/support');
      pushNotice(notice);
      if (notice.module === 'leaves') window.dispatchEvent(new CustomEvent('hrms_leaves_updated', { detail: notice }));
      if (notice.module === 'tasks') window.dispatchEvent(new CustomEvent('hrms_tasks_updated', { detail: notice }));
    });

    s.on('app_notification', (payload: AppNotice) => {
      clearApiCache('/notices');
      clearApiCache('/notifications');
      clearApiCache('/dashboard');
      if (payload?.module === 'leaves') clearApiCache('/leave');
      if (payload?.module === 'tasks') clearApiCache('/tasks');
      if (payload?.module === 'companies') clearApiCache('/companies');
      if (payload?.module === 'orders') clearApiCache('/orders');
      if (payload?.module === 'support') clearApiCache('/support');
      pushNotice(payload);
      if (payload?.module === 'leaves') window.dispatchEvent(new CustomEvent('hrms_leaves_updated', { detail: payload }));
      if (payload?.module === 'tasks') window.dispatchEvent(new CustomEvent('hrms_tasks_updated', { detail: payload }));
      if (payload?.module === 'companies') {
        window.dispatchEvent(new CustomEvent('hrms_company_data', { detail: { scope: 'all' } }));
        window.dispatchEvent(new CustomEvent('hrms_companies_updated', { detail: payload }));
      }
      if (payload?.module === 'orders') {
        window.dispatchEvent(new CustomEvent('hrms_company_data', { detail: { scope: 'all' } }));
        window.dispatchEvent(new CustomEvent('hrms_orders_updated', { detail: payload }));
      }
      if (payload?.module === 'support') {
        window.dispatchEvent(new CustomEvent('hrms_company_data', { detail: { scope: 'all' } }));
        window.dispatchEvent(new CustomEvent('hrms_support_updated', { detail: payload }));
      }
    });

    s.on('company_updated', (payload: any) => {
      clearApiCache('/companies');
      clearApiCache('/dashboard');
      window.dispatchEvent(new CustomEvent('hrms_company_data', { detail: { scope: 'all' } }));
      window.dispatchEvent(new CustomEvent('hrms_companies_updated', { detail: payload }));
    });

    s.on('order_updated', (payload: any) => {
      clearApiCache('/orders');
      clearApiCache('/plans');
      clearApiCache('/premium');
      clearApiCache('/dashboard');
      window.dispatchEvent(new CustomEvent('hrms_company_data', { detail: { scope: 'all' } }));
      window.dispatchEvent(new CustomEvent('hrms_orders_updated', { detail: payload }));
    });

    s.on('support_updated', (payload: any) => {
      clearApiCache('/support');
      clearApiCache('/dashboard');
      window.dispatchEvent(new CustomEvent('hrms_company_data', { detail: { scope: 'all' } }));
      window.dispatchEvent(new CustomEvent('hrms_support_updated', { detail: payload }));
    });

    s.on('audit:created', (payload: any) => {
      clearApiCache('/v1/admin/audit-logs');
      window.dispatchEvent(new CustomEvent('hrms_audit_created', { detail: payload }));
    });

    s.on('audit:security-alert', (payload: any) => {
      clearApiCache('/v1/admin/audit-logs');
      window.dispatchEvent(new CustomEvent('hrms_audit_created', { detail: payload }));
      showToast({
        title: `Security Alert: ${payload?.action || 'Warning'}`,
        message: payload?.description || 'Suspicious activity detected.',
        type: 'warning',
        module: 'audit-logs',
      });
    });

    s.on('group_chat_message', (incomingMessage: any) => {
      clearApiCache('/chat/groups');
      window.dispatchEvent(new CustomEvent('hrms_group_chat_message', { detail: incomingMessage }));
    });

    s.on('group_chat_list', (payload: any) => {
      clearApiCache('/chat/groups');
      window.dispatchEvent(new CustomEvent('hrms_group_chat_list', { detail: payload }));
    });

    s.on('direct_chat_message', (incomingMessage: any) => {
      clearApiCache('/chat/direct');
      window.dispatchEvent(new CustomEvent('hrms_direct_chat_message', { detail: incomingMessage }));
    });

    s.on('direct_chat_read', (payload: any) => {
      clearApiCache('/chat/direct');
      window.dispatchEvent(new CustomEvent('hrms_direct_chat_read', { detail: payload }));
    });

    s.on('group_chat_read', (payload: any) => {
      clearApiCache('/chat/groups');
      window.dispatchEvent(new CustomEvent('hrms_group_chat_read', { detail: payload }));
    });

    s.on('force_logout', (payload: { userId?: string; reason?: string }) => {
      if (payload?.userId && user?.id && payload.userId !== user.id) return;
      ['hrms_is_authenticated', 'hrms_auth_user', 'hrms_auth_token', 'bearerToken', 'accessToken', 'token'].forEach((k) =>
        removeCookie(k),
      );
      if (typeof localStorage !== 'undefined') {
        ['hrms_auth_token', 'bearerToken', 'accessToken', 'hrms_refresh_token'].forEach((k) =>
          localStorage.removeItem(k),
        );
      }
      clearApiCache();
      s.disconnect();
      window.dispatchEvent(new CustomEvent('hrms_session_expired', { detail: payload }));
    });

    s.on('staff_chat_read', (payload: any) => {
      clearApiCache('/chat/staff');
      window.dispatchEvent(new CustomEvent('hrms_staff_chat_read', { detail: payload }));
    });

    s.on('staff_chat_message', (incomingMessage: any) => {
      clearApiCache('/chat/staff');
      window.dispatchEvent(new CustomEvent('hrms_staff_chat_message', { detail: incomingMessage }));
    });

    s.on('team_chat_message', (incomingMessage: any) => {
      window.dispatchEvent(new CustomEvent('hrms_team_chat_message', { detail: incomingMessage }));
    });

    s.on('team_chat_typing', (payload: any) => {
      window.dispatchEvent(new CustomEvent('hrms_team_chat_typing', { detail: payload }));
    });

    s.on('chat_message_received', (incomingMessage: any) => {
      receiveIncomingSocketMessage(incomingMessage, viewerId || undefined);
      window.dispatchEvent(new CustomEvent('hrms_chat_socket_message', { detail: incomingMessage }));
      window.dispatchEvent(new CustomEvent('hrms_chat_updated'));
    });

    s.on('chat_message_edited', (payload: any) => {
      receiveIncomingSocketEdit(payload);
      window.dispatchEvent(new CustomEvent('hrms_chat_socket_edited', { detail: payload }));
      window.dispatchEvent(new CustomEvent('hrms_chat_updated'));
    });

    s.on('chat_message_deleted', (payload: any) => {
      receiveIncomingSocketDelete(payload);
      window.dispatchEvent(new CustomEvent('hrms_chat_socket_deleted', { detail: payload }));
      window.dispatchEvent(new CustomEvent('hrms_chat_updated'));
    });

    s.on('chat_typing_update', (payload: any) => {
      window.dispatchEvent(new CustomEvent('hrms_chat_socket_typing', { detail: payload }));
    });

    s.on('direct_chat_typing', (payload: any) => {
      window.dispatchEvent(new CustomEvent('hrms_chat_socket_typing', { detail: payload }));
    });

    s.on('group_chat_typing', (payload: any) => {
      window.dispatchEvent(new CustomEvent('hrms_chat_socket_typing', { detail: payload }));
    });

    s.on('chat_messages_read', (payload: any) => {
      applyReadReceipt(payload);
      window.dispatchEvent(new CustomEvent('hrms_chat_updated'));
    });

    s.on('chat_notification', (payload: any) => {
      try {
        const msgId = String(payload?.messageId || payload?.id || '').trim();
        if (msgId) {
          if (seenChatNotifIdsRef.current.has(msgId)) return;
          seenChatNotifIdsRef.current.add(msgId);
          if (seenChatNotifIdsRef.current.size > 200) {
            const first = seenChatNotifIdsRef.current.values().next().value;
            if (first) seenChatNotifIdsRef.current.delete(first);
          }
        }
        const rawUser = getCookie('hrms_auth_user');
        const currentUser = rawUser ? JSON.parse(rawUser) : null;
        const currentUserId = currentUser?.employeeId || currentUser?.id;
        const senderId = String(payload?.senderId || '').trim();
        if (
          senderId &&
          (senderId === String(currentUserId || '') ||
            senderId === String(currentUser?.id || '') ||
            senderId === String(currentUser?.employeeId || ''))
        ) {
          return;
        }
        const role = String(currentUser?.role || '').toUpperCase();
        const isAdminViewer = role === 'SUPER_ADMIN' || role === 'ADMIN' || role === 'HR' || role === 'HR_ADMIN' || role === 'COMPANY_ADMIN';
        const addressedToMe =
          payload.recipientId === 'all' ||
          payload.recipientId === currentUserId ||
          payload.recipientId === currentUser?.id ||
          payload.recipientId === currentUser?.employeeId ||
          (isAdminViewer && payload.recipientId === 'company-admin');
        if (currentUserId && addressedToMe) {
          showToast({
            title: `💬 New Message: ${payload.senderName || 'Staff Member'}`,
            message: payload.content || 'Sent an attachment',
            type: 'info',
            module: 'chat',
          });
        }
      } catch (err) {
        // Ignore
      }
    });

    s.connect();
    setSocket(s);

    return () => {
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleVisibilityChange);
      }
      if (typeof window !== 'undefined') {
        window.removeEventListener('pagehide', handlePageHide);
        window.removeEventListener('beforeunload', handlePageHide);
      }
      if (bc) {
        bc.close();
      }
      setOnlineUserIds([]);
      setHasPresenceSnapshot(false);
      bindActiveAttendanceSocket(null);
      if (s.connected) {
        s.disconnect();
      } else {
        try {
          (s.io as any)?.reconnection?.(false);
        } catch {
          // ignore
        }
        s.once('connect', () => {
          s.disconnect();
        });
      }
    };
  }, [isAuthenticated, user?.id, user?.employeeId, user?.role, (user as any)?.companyId]);

  return (
    <SocketContext.Provider
      value={{
        socket,
        isConnected,
        onlineUserIds,
        hasPresenceSnapshot,
        toasts,
        showToast,
        removeToast,
        emitChatMessage,
        emitChatEdit,
        emitChatDelete,
        emitChatTyping,
        emitDirectTyping,
        emitGroupTyping,
        emitChatRead,
        joinTeamChat,
        emitTeamChat,
        emitTeamChatTyping,
        emitLeaveApplied,
        emitLeaveStatusUpdated,
        notices,
        noticesLoading,
        noticesError,
        readNoticeIds,
        unreadNoticesCount,
        hasMoreNotices,
        markNoticeRead,
        markAllNoticesRead,
        deleteNotice,
        clearAllNotices,
        refreshNotices,
        loadMoreNotices,
        fcmPermission,
        fcmToken,
        fcmConfigured,
        fcmEnabled,
        fcmBusy,
        fcmError,
        enablePushNotifications,
        disablePushNotifications,
      }}
    >
      {children}

      {/* Floating Real-Time Toast Notifications Container (Always above modals) */}
      {mounted &&
        createPortal(
          <div className="fixed top-[72px] sm:top-[76px] right-4 z-[100000] flex flex-col gap-2 max-w-[300px] w-[calc(100vw-2rem)] pointer-events-none">
            {toasts.map((toast) => {
              const isSuccess = toast.type === 'success';
              const isWarning = toast.type === 'warning';
              const isError = toast.type === 'error';

              return (
                <div
                  key={toast.id}
                className={`pointer-events-auto pl-3 pr-2.5 py-2.5 rounded-xl bg-white shadow-lg border border-slate-200 border-l-4 animate-in slide-in-from-top-3 transition-all duration-200 flex items-start gap-2.5 ${isSuccess
                    ? 'border-l-emerald-600'
                    : isWarning
                      ? 'border-l-amber-500'
                      : isError
                    ? 'border-l-rose-600'
                    : 'border-l-emerald-600'
                }`}
            >
              <div
                className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 mt-0.5 ${isSuccess
                  ? 'bg-emerald-500/15 text-emerald-700'
                  : isWarning
                    ? 'bg-amber-500/15 text-amber-700'
                    : isError
                      ? 'bg-rose-500/15 text-rose-700'
                      : 'bg-emerald-500/15 text-emerald-700'
                  }`}
              >
                {isSuccess ? (
                  <CheckCircle2 className="w-4 h-4" />
                ) : isWarning ? (
                  <AlertCircle className="w-4 h-4" />
                ) : isError ? (
                  <AlertCircle className="w-4 h-4" />
                ) : (
                  <Bell className="w-4 h-4" />
                )}
              </div>

              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between gap-2">
                  <h5 className="text-xs font-semibold text-[#212529] truncate leading-tight">
                    {toast.title}
                  </h5>
                  <span className="text-[10px] text-slate-500 shrink-0">{toast.timestamp}</span>
                </div>
                <p className="text-[11px] font-normal mt-0.5 leading-snug line-clamp-2 text-slate-700">
                  {toast.message}
                </p>
              </div>

              <button
                onClick={() => removeToast(toast.id)}
                className="text-slate-400 hover:text-slate-700 p-1 rounded-full hover:bg-black/5 transition shrink-0 cursor-pointer"
                aria-label="Dismiss notification"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          );
        })}
      </div>,
          document.body
        )}
      <ChatCallOverlay
        socket={socket}
        onToast={(t) => showToast({ ...t, module: 'chat' })}
      />
      <MeetingOverlay
        socket={socket}
        currentUserName={`${user?.firstName || ''} ${user?.lastName || ''}`.trim() || 'Me'}
        currentUserAvatar={user?.avatarUrl || undefined}
        onToast={(t) => showToast({ ...t, module: 'chat' })}
      />
      <ModalStackManager />
    </SocketContext.Provider>
  );
};

export const useSocket = () => useContext(SocketContext);
