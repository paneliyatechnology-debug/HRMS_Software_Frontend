'use client';

import React, { useState, useEffect, useRef } from 'react';
import {
  Send,
  Search,
  CheckCheck,
  Check,
  MessageSquare,
  Users,
  Building2,
  Clock,
  ArrowLeft,
  X,
  FileText,
  Image as ImageIcon,
  Smile,
  Shield,
  User as UserIcon,
  Pencil,
  Trash2,
  Pin,
  Mic,
  Square,
  Loader2,
  AlertCircle,
  Eye,
  MoreVertical,
  Camera,
  Phone,
  Video,
  Ban,
  Paperclip,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useSocket } from '../../context/SocketContext';
import { Employee, ChatConversation, ChatMessage, ChatAttachment } from '../../types/hrms';
import {
  getAllConversations,
  getAllMessagesMap,
  getMessagesForConversation,
  sendChatMessage,
  editChatMessage,
  deleteChatMessage,
  clearConversationMessages,
  clearAllChats,
  markConversationAsRead,
  syncConversationsWithEmployees,
  setActiveChatConversation,
  markOpenConversationRead,
  ADMIN_USER_ID,
  ADMIN_NAME,
} from '../../lib/chatService';
import { clearChatUnread, setChatUnreadCounts, subscribeChatUnread } from '../../lib/chatUnread';
import { api } from '../../lib/api';
import { getSharpAvatarUrl, validateImageFile } from '../../lib/imageUtils';
import { AvatarCropModal } from '../common/AvatarCropModal';
import { getLeftGroupCallAt, hasLeftCallMessage } from '../chat/MeetingOverlay';
import {
  prepareChatAttachmentFromFile,
  getAttachmentPreviewText,
  detectAttachmentKind,
  formatAudioDuration,
  resolveAttachmentUrl,
  dataUrlToBlob,
} from '../../lib/chatMediaUtils';
import { ChatAttachmentCard } from '../chat/ChatAttachmentCard';
import { ChatAttachmentPreviewModal } from '../chat/ChatAttachmentPreviewModal';

interface ChatModuleProps {
  employees?: Employee[];
  initialEmployeeId?: string | null;
  initialEmployeeMeta?: { name?: string; email?: string } | null;
  onClearInitialEmployee?: () => void;
  portalMode?: 'admin' | 'employee';
}

export const ChatModule: React.FC<ChatModuleProps> = ({
  employees = [],
  initialEmployeeId,
  initialEmployeeMeta,
  onClearInitialEmployee,
  portalMode: propPortalMode,
}) => {
  const { user, portalMode: authPortalMode } = useAuth();
  const portalMode = propPortalMode || authPortalMode || 'admin';
  const { socket, isConnected, onlineUserIds, hasPresenceSnapshot, showToast, emitChatMessage, emitChatEdit, emitChatDelete, emitChatTyping, emitDirectTyping, emitGroupTyping, emitChatRead, joinTeamChat, emitTeamChatTyping } = useSocket();
  const onlineUserSet = React.useMemo(() => new Set(onlineUserIds), [onlineUserIds]);
  const [chatPeople, setChatPeople] = useState<Array<{ userId: string; name: string; role: string; avatarUrl?: string; avatar?: string; profilePhoto?: string; photoUrl?: string; image?: string; blockedByMe?: boolean; blockedMe?: boolean; isOnline?: boolean }>>([]);
  const isDirectUserOnline = (convId: string): boolean => {
    const uid = staffEmployeeId(convId);
    if (!uid) return false;
    if (hasPresenceSnapshot) return onlineUserSet.has(uid);
    return Boolean(chatPeople.find((p) => p.userId === uid)?.isOnline) || onlineUserSet.has(uid);
  };

  // Determine current user chat identity
  const currentUserId = portalMode === 'admin' ? ADMIN_USER_ID : user?.employeeId || user?.id || '';
  const currentUserName =
    portalMode === 'admin'
      ? `${user?.firstName || ''} ${user?.lastName || ''}`.trim() || ADMIN_NAME
      : `${user?.firstName || 'Staff'} ${user?.lastName || 'Member'}`.trim();
  const currentUserRole = portalMode === 'admin' ? ('admin' as const) : ('employee' as const);
  const teamMode = portalMode === 'employee';
  const canMakeGroup = ['ADMIN', 'HR', 'MANAGER', 'SUPER_ADMIN', 'HR_ADMIN', 'COMPANY_ADMIN'].includes(String(user?.role || '').toUpperCase());

  const [conversations, setConversations] = useState<ChatConversation[]>([]);
  const [activeConversationId, setActiveConversationId] = useState<string>('');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [inputText, setInputText] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [filterTab, setFilterTab] = useState<'all' | 'direct' | 'groups' | 'broadcast'>('all');
  const [groupOpen, setGroupOpen] = useState(false);
  const [groupAdding, setGroupAdding] = useState(false);
  const [groupMemberRows, setGroupMemberRows] = useState<Array<{ userId: string; name: string; role: string }>>([]);
  const [groupPanel, setGroupPanel] = useState(false);
  const [groupName, setGroupName] = useState('');
  const [groupMemberIds, setGroupMemberIds] = useState<string[]>([]);
  const [groupPhotoFile, setGroupPhotoFile] = useState<File | null>(null);
  const [groupPhotoPreview, setGroupPhotoPreview] = useState('');
  const [groupPhotoUpdating, setGroupPhotoUpdating] = useState(false);
  const [staffAvatarMap, setStaffAvatarMap] = useState<Record<string, string>>({});
  const [brokenAvatarUrls, setBrokenAvatarUrls] = useState<Record<string, boolean>>({});
  const [unreadMap, setUnreadMap] = useState<Record<string, number>>({});
  const [pendingAttachment, setPendingAttachment] = useState<ChatAttachment | null>(null);
  const [pendingAudioPreviewUrl, setPendingAudioPreviewUrl] = useState<string>('');
  const [previewAttachment, setPreviewAttachment] = useState<ChatAttachment | null>(null);
  const [isPreparingAttachment, setIsPreparingAttachment] = useState(false);
  const [attachmentError, setAttachmentError] = useState<string | null>(null);
  const [isRecordingVoice, setIsRecordingVoice] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [mobileShowThread, setMobileShowThread] = useState(false);
  const [headerMenu, setHeaderMenu] = useState<'list' | 'thread' | null>(null);
  const [messageMenuId, setMessageMenuId] = useState<string | null>(null);

  useEffect(() => {
    const closeMenus = () => {
      setHeaderMenu(null);
      setMessageMenuId(null);
    };
    window.addEventListener('click', closeMenus);
    return () => window.removeEventListener('click', closeMenus);
  }, []);

  // Voice recording refs
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordingChunksRef = useRef<Blob[]>([]);
  const recordingStreamRef = useRef<MediaStream | null>(null);
  const recordingTimerRef = useRef<number | null>(null);
  const recordingSecondsRef = useRef<number>(0);
  const recordingActionRef = useRef<'attach' | 'send' | 'cancel'>('attach');

  // Real-time socket typing state (per-conversation for WhatsApp-style list + header + bubble)
  const [typingByConv, setTypingByConv] = useState<Record<string, { userId: string; userName: string }>>({});
  const typingTimersRef = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  const lastTypingEmitRef = useRef<{ convId: string; at: number; isTyping: boolean }>({
    convId: '',
    at: 0,
    isTyping: false,
  });
  const activeTypingInfo = activeConversationId ? typingByConv[activeConversationId] || null : null;
  const typingUser = activeTypingInfo ? activeTypingInfo.userName : null;

  // Custom confirmation modal state (replaces native window.confirm)
  const [customConfirmAction, setCustomConfirmAction] = useState<{
    title: string;
    message: string;
    onConfirm: () => void;
  } | null>(null);

  // Edit and Delete Message states
  const [editingMessageId, setEditingMessageId] = useState<string | null>(null);
  const [editingText, setEditingText] = useState('');
  const [deletingMessageId, setDeletingMessageId] = useState<string | null>(null);
  useEffect(() => {
    if (!deletingMessageId) return;
    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDeletingMessageId(null);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = originalOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [deletingMessageId]);


  const messagesContainerRef = useRef<HTMLDivElement>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const serverTeamIdsRef = useRef<Set<string>>(new Set());
  const inputRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [fileInputAccept, setFileInputAccept] = useState<string>('image/*');
  const [pendingGroupCropFile, setPendingGroupCropFile] = useState<File | null>(null);
  const [leftGroupCalls, setLeftGroupCalls] = useState<Record<string, number>>({});
  const [leftCallMsgIds, setLeftCallMsgIds] = useState<Set<string>>(() => new Set());

  useEffect(() => {
    const onCallEnded = (event: Event) => {
      const detail = (event as CustomEvent<{
        roomId?: string;
        endedAt?: number;
      }>).detail;
      if (!detail?.roomId) return;
      setLeftGroupCalls((prev) => ({
        ...prev,
        [detail.roomId!]: detail.endedAt || Date.now(),
      }));
    };
    window.addEventListener('hrms_group_call_ended', onCallEnded);
    return () => window.removeEventListener('hrms_group_call_ended', onCallEnded);
  }, []);

  const sortConversationsList = (list: ChatConversation[]): ChatConversation[] => (
    [...list].sort((a, b) => {
      if (a.type === 'broadcast' && b.type !== 'broadcast') return -1;
      if (b.type === 'broadcast' && a.type !== 'broadcast') return 1;
      const tA = a.lastMessageTimestamp ? new Date(a.lastMessageTimestamp).getTime() : 0;
      const tB = b.lastMessageTimestamp ? new Date(b.lastMessageTimestamp).getTime() : 0;
      if (tA !== tB) return tB - tA;
      return (a.title || '').localeCompare(b.title || '');
    })
  );

  // Load and sync conversations
  const loadConversations = () => {
    const list = syncConversationsWithEmployees(employees);
    const map = getAllMessagesMap();
    const withPreview = list.map((conv) => {
      const thread = map[conv.id];
      if (!thread?.length) {
        return conv.lastMessage ? { ...conv, lastMessage: '' } : conv;
      }
      const last = thread[thread.length - 1];
      return {
        ...conv,
        lastMessage: last.content || getAttachmentPreviewText(last.attachments),
        lastMessageTimestamp: last.timestamp,
        lastSenderId: last.senderId,
      };
    });
    // Pin General (broadcast) chat at the very top, followed by all employees below
    setConversations(sortConversationsList(withPreview));
  };

  const toTeamMessage = (row: { id: string; userId: string; userName: string; text: string; attachment?: ChatAttachment | null; createdAt: string; readAt?: string | null }, teamId: string): ChatMessage => ({
    id: row.id,
    conversationId: teamId,
    senderId: row.userId,
    senderName: row.userName || 'Team member',
    senderRole: 'employee',
    recipientId: teamId,
    recipientName: '',
    content: row.text || '',
    attachments: row.attachment ? [row.attachment] : undefined,
    timestamp: row.createdAt,
    status: row.readAt ? 'read' : 'delivered',
  });

  const myStaffId = user?.id || '';
  const staffEmployeeId = (conversationId: string) => (
    conversationId.startsWith('direct-') ? conversationId.slice('direct-'.length) : ''
  );
  const roleLabel = (role: string) => (
    role === 'ADMIN' ? 'Admin' : role === 'HR' ? 'HR' : role === 'MANAGER' ? 'Manager' : role === 'TEAM_LEADER' ? 'Team Leader' : 'Employee'
  );
  const toDirectConversation = (person: { userId: string; name: string; role: string; avatarUrl?: string; avatar?: string; profilePhoto?: string; photoUrl?: string; image?: string; user?: { avatarUrl?: string }; employee?: { avatarUrl?: string }; lastMessage?: string; lastMessageAt?: string }): ChatConversation => {
    const rawAvatar =
      person.avatarUrl ||
      person.avatar ||
      person.profilePhoto ||
      person.photoUrl ||
      person.image ||
      person.user?.avatarUrl ||
      person.employee?.avatarUrl ||
      '';
    return {
      id: `direct-${person.userId}`,
      type: 'direct',
      title: person.name,
      participantIds: [person.userId, myStaffId],
      participantNames: {
        [person.userId]: person.name,
        [myStaffId]: currentUserName,
      },
      participantAvatars: rawAvatar ? { [person.userId]: rawAvatar } : undefined,
      participantDesignations: { [person.userId]: roleLabel(person.role) },
      participantRoles: { [person.userId]: person.role === 'EMPLOYEE' ? 'employee' : 'admin' },
      lastMessage: person.lastMessage || '',
      lastMessageTimestamp: person.lastMessageAt || undefined,
      unreadCount: {},
      updatedAt: person.lastMessageAt || new Date().toISOString(),
    };
  };
  const groupIdOf = (conversationId: string) => (
    conversationId.startsWith('group-') ? conversationId.slice('group-'.length) : ''
  );
  const toGroupConversation = (group: { id: string; name: string; avatarUrl?: string; avatar?: string; photoUrl?: string; image?: string; createdBy?: string; memberCount?: number; lastMessage?: string; lastMessageAt?: string }): ChatConversation => {
    const rawAvatar = group.avatarUrl || group.avatar || group.photoUrl || group.image || '';
    return {
      id: `group-${group.id}`,
      type: 'direct',
      title: group.name,
      createdBy: group.createdBy || '',
      participantIds: [`group-${group.id}`],
      participantNames: { [`group-${group.id}`]: group.name },
      participantAvatars: rawAvatar ? { [`group-${group.id}`]: rawAvatar } : undefined,
      participantDesignations: { [`group-${group.id}`]: `Group · ${group.memberCount || 0} members` },
      lastMessage: group.lastMessage?.startsWith('system:') ? group.lastMessage.slice(7) : (group.lastMessage || ''),
      lastMessageTimestamp: group.lastMessageAt || undefined,
      unreadCount: {},
      updatedAt: group.lastMessageAt || new Date().toISOString(),
    };
  };

  useEffect(() => {
    let cancelled = false;
    if (!myStaffId) return;
    const loadChats = () => Promise.all([
      api.listDirectChats(),
      api.listChatGroups(),
      api.listStaffThreads().catch(() => null),
    ])
      .then(([peopleRes, groupRes, staffRes]: [{ data?: Array<{ userId: string; name: string; role: string; lastMessage?: string; lastMessageAt?: string }> }, { data?: Array<{ id: string; name: string; memberCount?: number; lastMessage?: string; lastMessageAt?: string }> }, any]) => {
        if (cancelled) return;
        const people = Array.isArray(peopleRes?.data) ? peopleRes.data : [];
        const groups = Array.isArray(groupRes?.data) ? groupRes.data : [];
        const staffList = Array.isArray(staffRes)
          ? staffRes
          : Array.isArray(staffRes?.staff)
            ? staffRes.staff
            : Array.isArray(staffRes?.data)
              ? staffRes.data
              : [];
        const nextAvatarMap: Record<string, string> = {};
        for (const s of staffList) {
          const url = s?.avatarUrl || s?.avatar || s?.profilePhoto || s?.photoUrl || s?.user?.avatarUrl || s?.employee?.avatarUrl;
          if (!url) continue;
          const ids = [s?.userId, s?.user?.id, s?.employeeId, s?.employee?.id, s?.id].filter(Boolean);
          for (const id of ids) nextAvatarMap[String(id)] = String(url);
          const sName = String(
            s?.name ||
            `${s?.firstName || s?.user?.firstName || ''} ${s?.lastName || s?.user?.lastName || ''}`
          ).trim().toLowerCase();
          if (sName) nextAvatarMap[sName] = String(url);
        }
        setStaffAvatarMap(nextAvatarMap);
        setChatPeople(people);
        const unreadInit: Record<string, number> = {};
        for (const g of groups as Array<{ id?: string; unreadCount?: number }>) {
          if (g?.id && Number(g.unreadCount) > 0 && `group-${g.id}` !== activeConversationId) {
            unreadInit[`group-${g.id}`] = Number(g.unreadCount);
          }
        }
        for (const p of people as Array<{ userId?: string; unreadCount?: number }>) {
          if (p?.userId && Number(p.unreadCount) > 0 && `direct-${p.userId}` !== activeConversationId) {
            unreadInit[`direct-${p.userId}`] = Number(p.unreadCount);
          }
        }
        setChatUnreadCounts(unreadInit);
        setConversations(sortConversationsList([...groups.map(toGroupConversation), ...people.map(toDirectConversation)]));
      })
      .catch((err: { message?: string }) => {
        if (!cancelled) showToast({ title: 'Chat', message: err?.message || 'Could not load chat.', type: 'error', module: 'chat' });
      });
    loadChats();
    let lastChatSyncAt = 0;
    const handleChatResume = (event?: Event) => {
      if (event?.type === 'hrms_company_data') {
        const scope = String((event as CustomEvent).detail?.scope || '');
        if (scope !== 'all' && scope !== 'chat') return;
      } else if (document.visibilityState && document.visibilityState !== 'visible') {
        return;
      }
      const now = Date.now();
      if (now - lastChatSyncAt < 1000) return;
      lastChatSyncAt = now;
      void loadChats();
    };
    document.addEventListener('visibilitychange', handleChatResume);
    window.addEventListener('focus', handleChatResume);
    window.addEventListener('hrms_company_data', handleChatResume);
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', handleChatResume);
      window.removeEventListener('focus', handleChatResume);
      window.removeEventListener('hrms_company_data', handleChatResume);
    };
  }, [myStaffId]);

  const initialEmployeeMetaRef = useRef(initialEmployeeMeta);
  initialEmployeeMetaRef.current = initialEmployeeMeta;
  const onClearInitialEmployeeRef = useRef(onClearInitialEmployee);
  onClearInitialEmployeeRef.current = onClearInitialEmployee;

  // Handle initial targeted employee chat from directory or dashboard
  useEffect(() => {
    if (!initialEmployeeId) return;
    const meta = initialEmployeeMetaRef.current;
    const targetEmp = employees.find(
      (e) =>
        e.id === initialEmployeeId ||
        (e as { userId?: string }).userId === initialEmployeeId ||
        (meta?.email &&
          String(e.email || '').trim().toLowerCase() === meta.email.trim().toLowerCase()),
    );
    const idCandidates = [
      initialEmployeeId,
      targetEmp?.id,
      (targetEmp as { userId?: string } | undefined)?.userId,
    ]
      .filter((id): id is string => Boolean(id));
    const convIdCandidates = new Set(
      idCandidates.flatMap((id) => [`direct-${id}`, `staff-${id}`, id]),
    );
    const targetName = (
      meta?.name ||
      (targetEmp ? `${targetEmp.firstName || ''} ${targetEmp.lastName || ''}`.trim() : '')
    )
      .trim()
      .toLowerCase();
    const targetEmail = (meta?.email || targetEmp?.email || '').trim().toLowerCase();

    const findMatchingConv = (list: ChatConversation[]) =>
      list.find((c) => convIdCandidates.has(c.id)) ||
      list.find(
        (c) =>
          c.type === 'direct' &&
          !c.id.startsWith('group-') &&
          Array.isArray(c.participantIds) &&
          idCandidates.some((id) => c.participantIds.includes(id)),
      ) ||
      (targetEmail
        ? list.find(
            (c) =>
              c.type === 'direct' &&
              !c.id.startsWith('group-') &&
              Object.values(c.participantEmails || {}).some(
                (em) => String(em || '').trim().toLowerCase() === targetEmail,
              ),
          )
        : undefined) ||
      (targetName
        ? list.find(
            (c) =>
              c.type === 'direct' &&
              !c.id.startsWith('group-') &&
              (c.title || '').trim().toLowerCase() === targetName,
          )
        : undefined);

    const found = findMatchingConv(conversations);
    if (found) {
      setFilterTab('all');
      setActiveConversationId(found.id);
      setMobileShowThread(true);
      onClearInitialEmployeeRef.current?.();
      return;
    }

    if (teamMode) {
      // Wait for employee/direct conversations list to finish loading before clearing target
      if (conversations.length === 0) return;
      const person = chatPeople.find(
        (p) =>
          idCandidates.includes(p.userId) ||
          (targetName && (p.name || '').trim().toLowerCase() === targetName),
      );
      if (person) {
        const directConvId = `direct-${person.userId}`;
        setConversations((prev) =>
          prev.some((c) => c.id === directConvId)
            ? prev
            : [
                {
                  id: directConvId,
                  type: 'direct',
                  title: person.name || meta?.name || 'Employee',
                  subtitle: person.role || 'EMPLOYEE',
                  participantIds: [currentUserId, person.userId],
                  participantNames: {
                    [currentUserId]: currentUserName,
                    [person.userId]: person.name || meta?.name || 'Employee',
                  },
                  participantRoles: {
                    [currentUserId]: currentUserRole,
                    [person.userId]: 'employee',
                  },
                  participantAvatars: person.avatarUrl ? { [person.userId]: person.avatarUrl } : undefined,
                  unreadCount: {},
                  updatedAt: new Date().toISOString(),
                },
                ...prev,
              ],
        );
        setFilterTab('all');
        setActiveConversationId(directConvId);
        setMobileShowThread(true);
        onClearInitialEmployeeRef.current?.();
      }
      return;
    }

    if (targetEmp) {
      syncConversationsWithEmployees(employees);
      const synced = getAllConversations();
      const syncedMatch = findMatchingConv(synced);
      const nextConvId = syncedMatch?.id || `direct-${targetEmp.userId || targetEmp.id}`;
      setConversations(synced);
      setFilterTab('all');
      setActiveConversationId(nextConvId);
      setMobileShowThread(true);
      onClearInitialEmployeeRef.current?.();
    } else if (conversations.length > 0 && chatPeople.length > 0) {
      const person = chatPeople.find(
        (p) =>
          idCandidates.includes(p.userId) ||
          (targetName && (p.name || '').trim().toLowerCase() === targetName),
      );
      if (person) {
        setFilterTab('all');
        setActiveConversationId(`direct-${person.userId}`);
        setMobileShowThread(true);
        onClearInitialEmployeeRef.current?.();
      }
    }
  }, [initialEmployeeId, teamMode, conversations, employees, chatPeople, currentUserId, currentUserName, currentUserRole]);

  // Open the direct HR/staff thread first. General broadcast stays available, but it is not the default inbox.
  useEffect(() => {
    if (initialEmployeeId) return;
    if (conversations.length === 0) return;
    if (activeConversationId && conversations.some((c) => c.id === activeConversationId)) return;
    const preferred = conversations.find((c) => c.type === 'direct') || conversations[0];
    setActiveConversationId(preferred.id);
  }, [initialEmployeeId, conversations, activeConversationId, portalMode, currentUserId]);

  const notifyMessagesRead = (conversationId: string) => {
    if (teamMode) return;
    const conv = getAllConversations().find((item) => item.id === conversationId);
    const otherId =
      conv?.type === 'broadcast'
        ? 'all'
        : conv?.participantIds?.find((id) => id !== currentUserId) || 'all';
    emitChatRead({
      conversationId,
      readerId: currentUserId,
      recipientId: otherId,
    });
    api.markChatRead(conversationId).catch(() => { });
  };

  useEffect(() => subscribeChatUnread(setUnreadMap), []);

  useEffect(() => {
    setGroupPanel(false);
    setActiveChatConversation(activeConversationId);
    if (activeConversationId) clearChatUnread(activeConversationId);
  }, [activeConversationId]);

  useEffect(() => () => setActiveChatConversation(''), []);

  // Generate a temporary Blob URL when previewing a pending audio attachment
  useEffect(() => {
    if (!pendingAttachment || detectAttachmentKind(pendingAttachment) !== 'audio' || !pendingAttachment.url) {
      setPendingAudioPreviewUrl('');
      return;
    }
    const resolved = resolveAttachmentUrl(pendingAttachment.url);
    if (resolved.startsWith('data:')) {
      try {
        const blob = dataUrlToBlob(resolved);
        const objUrl = URL.createObjectURL(blob);
        setPendingAudioPreviewUrl(objUrl);
        return () => URL.revokeObjectURL(objUrl);
      } catch {
        setPendingAudioPreviewUrl(resolved);
        return;
      }
    }
    setPendingAudioPreviewUrl(resolved);
  }, [pendingAttachment]);

  // Clean up any active microphone stream/timer on unmount
  useEffect(() => {
    return () => {
      if (recordingTimerRef.current) {
        window.clearInterval(recordingTimerRef.current);
      }
      if (recordingStreamRef.current) {
        recordingStreamRef.current.getTracks().forEach((t) => t.stop());
      }
    };
  }, []);

  // Load messages when active conversation changes
  useEffect(() => {
    if (!activeConversationId) return;
    const directId = staffEmployeeId(activeConversationId);
    const groupId = groupIdOf(activeConversationId);
    if (directId || groupId) {
      let cancelled = false;
      const load = () => {
        const request = groupId ? api.listGroupChat(groupId) : api.listDirectChat(directId);
        request
          .then((res: { data?: Array<{ id: string; userId: string; userName: string; text: string; createdAt: string; readAt?: string | null }> }) => {
            if (cancelled) return;
            const rows = Array.isArray(res?.data) ? res.data : [];
            const next = rows.map((row) => toTeamMessage(row, activeConversationId));
            setMessages((prev) => {
              if (
                prev.length === next.length
                && prev.every((item, index) => item.id === next[index]?.id && item.status === next[index]?.status)
              ) return prev;
              return next;
            });
            const last = next[next.length - 1];
            if (last) {
              const preview = last.content.startsWith('system:') ? last.content.slice(7) : last.content;
              setConversations((prev) => prev.map((conv) => (
                conv.id === activeConversationId
                  ? { ...conv, lastMessage: preview, lastMessageTimestamp: last.timestamp, lastSenderId: last.senderId }
                  : conv
              )));
            } else {
              setConversations((prev) => prev.map((conv) => (
                conv.id === activeConversationId
                  ? { ...conv, lastMessage: '', lastMessageTimestamp: undefined, lastSenderId: undefined }
                  : conv
              )));
            }
          })
          .catch(() => undefined);
      };
      load();
      let lastThreadSyncAt = 0;
      const handleThreadResume = (event?: Event) => {
        if (event?.type === 'hrms_company_data') {
          const scope = String((event as CustomEvent).detail?.scope || '');
          if (scope !== 'all' && scope !== 'chat') return;
        } else if (document.visibilityState && document.visibilityState !== 'visible') {
          return;
        }
        const now = Date.now();
        if (now - lastThreadSyncAt < 1000) return;
        lastThreadSyncAt = now;
        load();
      };
      document.addEventListener('visibilitychange', handleThreadResume);
      window.addEventListener('focus', handleThreadResume);
      window.addEventListener('hrms_company_data', handleThreadResume);
      return () => {
        cancelled = true;
        document.removeEventListener('visibilitychange', handleThreadResume);
        window.removeEventListener('focus', handleThreadResume);
        window.removeEventListener('hrms_company_data', handleThreadResume);
      };
    }
    const msgs = getMessagesForConversation(activeConversationId);
    setMessages(msgs);
    markConversationAsRead(activeConversationId, currentUserId);
    if (msgs.some((msg) => msg.senderId !== currentUserId)) {
      notifyMessagesRead(activeConversationId);
    }
  }, [activeConversationId, currentUserId]);

  // Listen to message updates
  useEffect(() => {
    const onMessage = (event: Event) => {
      const row = (event as CustomEvent).detail as { id: string; senderId: string; recipientId: string; userId: string; userName: string; text: string; attachment?: ChatAttachment | null; createdAt: string; readAt?: string | null };
      if (!row?.id || !row.senderId || !row.recipientId) return;
      const otherId = row.senderId === myStaffId ? row.recipientId : row.senderId;
      const conversationId = `direct-${otherId}`;
      const preview = row.text || getAttachmentPreviewText(row.attachment ? [row.attachment] : undefined);
      setConversations((prev) => sortConversationsList(prev.map((conv) => (
        conv.id === conversationId
          ? { ...conv, lastMessage: preview, lastMessageTimestamp: row.createdAt, lastSenderId: row.userId }
          : conv
      ))));
      if (conversationId !== activeConversationId) return;
      setMessages((prev) => (prev.some((item) => item.id === row.id) ? prev : [...prev, toTeamMessage(row, conversationId)]));
      if (row.senderId !== myStaffId) api.listDirectChat(otherId).catch(() => undefined);
    };
    window.addEventListener('hrms_direct_chat_message', onMessage);
    const onRead = (event: Event) => {
      const read = (event as CustomEvent).detail as { readerId?: string };
      if (!read?.readerId) return;
      const conversationId = `direct-${read.readerId}`;
      if (conversationId !== activeConversationId) return;
      setMessages((prev) => prev.map((item) => (
        item.senderId !== read.readerId ? { ...item, status: 'read' } : item
      )));
    };
    window.addEventListener('hrms_direct_chat_read', onRead);
    const onGroup = (event: Event) => {
      const row = (event as CustomEvent).detail as { id: string; groupId: string; userId: string; userName: string; text: string; attachment?: ChatAttachment | null; createdAt: string; readAt?: string | null };
      if (!row?.groupId || !row.id) return;
      const conversationId = `group-${row.groupId}`;
      const rawText = row.text || getAttachmentPreviewText(row.attachment ? [row.attachment] : undefined);
      const preview = rawText.startsWith('system:') ? rawText.slice(7) : rawText;
      setConversations((prev) => sortConversationsList(prev.map((conv) => (
        conv.id === conversationId
          ? { ...conv, lastMessage: preview, lastMessageTimestamp: row.createdAt, lastSenderId: row.userId }
          : conv
      ))));
      if (conversationId !== activeConversationId) return;
      setMessages((prev) => (prev.some((item) => item.id === row.id) ? prev : [...prev, toTeamMessage(row, conversationId)]));
      if (row.userId !== myStaffId) api.listGroupChat(row.groupId).catch(() => undefined);
    };
    window.addEventListener('hrms_group_chat_message', onGroup);
    const onGroupRead = (event: Event) => {
      const read = (event as CustomEvent).detail as { groupId?: string };
      if (!read?.groupId) return;
      const conversationId = `group-${read.groupId}`;
      if (conversationId !== activeConversationId) return;
      api.listGroupChat(read.groupId)
        .then((res: { data?: Array<{ id: string; userId: string; userName: string; text: string; createdAt: string; readAt?: string | null }> }) => {
          const rows = Array.isArray(res?.data) ? res.data : [];
          setMessages(rows.map((row) => toTeamMessage(row, conversationId)));
        })
        .catch(() => undefined);
    };
    window.addEventListener('hrms_group_chat_read', onGroupRead);
    const onGroupList = () => {
      api.listChatGroups()
        .then((groupRes: { data?: Array<{ id: string; name: string; memberCount?: number; lastMessage?: string; lastMessageAt?: string }> }) => {
          const groups = Array.isArray(groupRes?.data) ? groupRes.data : [];
          setConversations((prev) => sortConversationsList([
            ...groups.map(toGroupConversation),
            ...prev.filter((conv) => !conv.id.startsWith('group-')),
          ]));
        })
        .catch(() => undefined);
    };
    window.addEventListener('hrms_group_chat_list', onGroupList);
    return () => {
      window.removeEventListener('hrms_direct_chat_message', onMessage);
      window.removeEventListener('hrms_direct_chat_read', onRead);
      window.removeEventListener('hrms_group_chat_message', onGroup);
      window.removeEventListener('hrms_group_chat_read', onGroupRead);
      window.removeEventListener('hrms_group_chat_list', onGroupList);
    };
  }, [activeConversationId, myStaffId]);

  useEffect(() => {
    if (teamMode) return;
    const handleMessageUpdate = () => {
      if (!activeConversationId || staffEmployeeId(activeConversationId)) return;
      const hadUnread = markConversationAsRead(activeConversationId, currentUserId);
      setMessages(getMessagesForConversation(activeConversationId));
      if (hadUnread) notifyMessagesRead(activeConversationId);
    };
    window.addEventListener('hrms_chat_updated', handleMessageUpdate);
    return () => {
      window.removeEventListener('hrms_chat_updated', handleMessageUpdate);
    };
  }, [activeConversationId, currentUserId, isConnected]);

  // Auto-scroll ONLY the internal messages container (never scrolls outer page/ancestors)
  useEffect(() => {
    const container = messagesContainerRef.current;
    if (container) {
      container.scrollTop = container.scrollHeight;
    }
  }, [messages, activeConversationId, typingUser]);

  // Real-time remote typing indicator via WebSocket (WhatsApp-style per-conversation)
  useEffect(() => {
    const clearConvTyping = (convId: string) => {
      if (typingTimersRef.current[convId]) {
        clearTimeout(typingTimersRef.current[convId]);
        delete typingTimersRef.current[convId];
      }
      setTypingByConv((prev) => {
        if (!prev[convId]) return prev;
        const next = { ...prev };
        delete next[convId];
        return next;
      });
    };

    const handleRemoteTyping = (e: any) => {
      const data = e.detail;
      if (!data) return;
      const convId = String(data.conversationId || '');
      const senderId = String(data.userId || '');
      if (!convId || !senderId) return;
      if (senderId === currentUserId || senderId === user?.id || senderId === user?.employeeId) return;

      if (data.isTyping) {
        setTypingByConv((prev) => ({
          ...prev,
          [convId]: { userId: senderId, userName: String(data.userName || 'Staff Member') },
        }));
        if (typingTimersRef.current[convId]) clearTimeout(typingTimersRef.current[convId]);
        typingTimersRef.current[convId] = setTimeout(() => {
          clearConvTyping(convId);
        }, 3200);
      } else {
        clearConvTyping(convId);
      }
    };

    const handleIncomingMessageClearTyping = (e: any) => {
      const msg = e.detail;
      if (!msg) return;
      if (msg.groupId) {
        clearConvTyping(`group-${msg.groupId}`);
      } else if (msg.userId) {
        clearConvTyping(`direct-${msg.userId}`);
      }
    };

    window.addEventListener('hrms_chat_socket_typing', handleRemoteTyping);
    window.addEventListener('hrms_direct_chat_message', handleIncomingMessageClearTyping);
    window.addEventListener('hrms_group_chat_message', handleIncomingMessageClearTyping);
    return () => {
      window.removeEventListener('hrms_chat_socket_typing', handleRemoteTyping);
      window.removeEventListener('hrms_direct_chat_message', handleIncomingMessageClearTyping);
      window.removeEventListener('hrms_group_chat_message', handleIncomingMessageClearTyping);
      Object.values(typingTimersRef.current).forEach((t) => clearTimeout(t));
      typingTimersRef.current = {};
    };
  }, [currentUserId, user?.id, user?.employeeId]);

  const activeConversation = conversations.find((c) => c.id === activeConversationId);

  // Helper to determine the other participant's details in a 1-to-1 chat
  const getOtherParticipantInfo = (conv: ChatConversation) => {
    if (conv.type === 'broadcast') {
      return {
        id: 'all',
        name: (conv.title || 'General Staff Helpdesk & Broadcast').replace(/^📢\s*/, ''),
        role: 'Broadcast Channel',
        code: 'ALL-STAFF',
        email: 'helpdesk@paneliya.com',
        designation: 'Paneliya Workforce Channel',
        initials: 'GS',
        avatarUrl: undefined as string | undefined,
      };
    }

    // Direct 1-to-1 conversation
    // 1. Identify the non-admin participant ID in this conversation
    const nonAdminId = conv.participantIds?.find(
      (id) => id !== ADMIN_USER_ID && id !== 'user-1' && id !== 'admin-keyur' && id !== 'demo-admin-1'
    );

    // If current user is an employee chatting directly with admin
    const isDirectWithAdmin =
      portalMode === 'employee' &&
      (conv.id === `conv-${ADMIN_USER_ID}-${currentUserId}` ||
        (conv.participantIds?.includes(currentUserId) && conv.participantIds?.includes(ADMIN_USER_ID)));

    if (isDirectWithAdmin) {
      const adminName = conv.participantNames?.[ADMIN_USER_ID] || ADMIN_NAME || 'HR Administration';
      const cleanAdminName = adminName.replace(/\s*\(Admin\)\s*$/i, '').trim().toLowerCase();
      const adminEmp = employees.find(
        (e) =>
          e.id === ADMIN_USER_ID ||
          (e as any).userId === ADMIN_USER_ID ||
          `${e.firstName || ''} ${e.lastName || ''}`.trim().toLowerCase() === cleanAdminName
      );
      return {
        id: ADMIN_USER_ID,
        name: adminName.includes('(Admin)') ? adminName : `${adminName} (Admin)`,
        role: 'Admin',
        code: 'ADM-01',
        email: conv.participantEmails?.[ADMIN_USER_ID] || 'hr@paneliya.com',
        designation: 'Company HR & Management',
        initials: 'HR',
        avatarUrl:
          conv.participantAvatars?.[ADMIN_USER_ID] ||
          staffAvatarMap[ADMIN_USER_ID] ||
          (cleanAdminName ? staffAvatarMap[cleanAdminName] : undefined) ||
          adminEmp?.avatarUrl ||
          (adminEmp as any)?.avatar,
      };
    }

    // Identify target employee ID
    let targetId = nonAdminId;
    if (!targetId) {
      targetId = conv.participantIds?.find((id) => id !== currentUserId) || conv.participantIds?.[0] || '';
    }

    const rawConvName = (
      (targetId && conv.participantNames?.[targetId]) ||
      conv.title ||
      ''
    ).trim().toLowerCase();

    // Match with actual employee from directory
    const matchedEmp = employees.find(
      (e) =>
        e.id === targetId ||
        (e as any).userId === targetId ||
        e.employeeCode === targetId ||
        (conv.id && conv.id.endsWith(e.id)) ||
        (rawConvName && `${e.firstName || ''} ${e.lastName || ''}`.trim().toLowerCase() === rawConvName)
    );

    const matchedPerson = chatPeople.find((p) => p.userId === targetId);

    let name = '';
    let role = 'Staff Member';
    let code = 'EMP';
    let email = '';
    let designation = 'Staff Member';
    const avatarUrl: string | undefined =
      (targetId ? conv.participantAvatars?.[targetId] : undefined) ||
      (targetId ? staffAvatarMap[targetId] : undefined) ||
      (rawConvName ? staffAvatarMap[rawConvName] : undefined) ||
      matchedPerson?.avatarUrl ||
      matchedPerson?.avatar ||
      matchedPerson?.profilePhoto ||
      matchedPerson?.photoUrl ||
      matchedPerson?.image ||
      matchedEmp?.avatarUrl ||
      (matchedEmp as any)?.avatar;

    if (matchedEmp) {
      name = `${matchedEmp.firstName || ''} ${matchedEmp.lastName || ''}`.trim();
      code = matchedEmp.employeeCode || 'EMP';
      email = matchedEmp.email || '';
      designation = matchedEmp.designationTitle || 'Staff Member';
      role = 'Staff Member';
    } else if (targetId && conv.participantNames?.[targetId] && conv.participantNames[targetId] !== ADMIN_NAME) {
      name = conv.participantNames[targetId];
      code = conv.participantCodes?.[targetId] || 'EMP';
      email = conv.participantEmails?.[targetId] || '';
      designation = conv.participantDesignations?.[targetId] || 'Staff Member';
      role = conv.participantRoles?.[targetId] || 'Staff Member';
    } else if (conv.title && conv.title !== '📢 General Staff Helpdesk & Broadcast') {
      name = conv.title;
      code = conv.participantCodes?.[targetId] || 'EMP';
      email = conv.participantEmails?.[targetId] || '';
      designation = conv.participantDesignations?.[targetId] || 'Staff Member';
    } else {
      name = 'Staff Member';
    }

    const initials =
      name
        .split(' ')
        .filter(Boolean)
        .map((p) => p[0])
        .join('')
        .slice(0, 2)
        .toUpperCase() || 'ST';

    return { id: targetId || conv.id, name, role, code, email, designation, initials, avatarUrl };
  };

  const sendTeamText = async (text: string, attachment: ChatAttachment | null = null) => {
    const clean = text.trim();
    const directId = activeConversation ? staffEmployeeId(activeConversation.id) : '';
    const groupId = activeConversation ? groupIdOf(activeConversation.id) : '';
    if ((!clean && !attachment) || !activeConversation || (!directId && !groupId)) return;
    try {
      const payload = attachment ? { text: clean, attachment } : { text: clean };
      const res = groupId
        ? await api.sendGroupChat(groupId, payload)
        : await api.sendDirectChat(directId, payload);
      const row = res?.chat;
      if (row?.id) {
        const preview = row.text || getAttachmentPreviewText(row.attachment ? [row.attachment] : undefined);
        setMessages((prev) => (prev.some((item) => item.id === row.id) ? prev : [...prev, toTeamMessage(row, activeConversation.id)]));
        setConversations((prev) => sortConversationsList(prev.map((conv) => (
          conv.id === activeConversation.id
            ? { ...conv, lastMessage: preview, lastMessageTimestamp: row.createdAt, lastSenderId: row.userId }
            : conv
        ))));
      }
    } catch (err: any) {
      showToast({
        title: 'Message not sent',
        message: err?.message || 'Could not send this message.',
        type: 'error',
        module: 'chat',
      });
    }
  };

  const dispatchChatMessage = (text: string, attachment: ChatAttachment | null) => {
    if (activeConversation && (staffEmployeeId(activeConversation.id) || groupIdOf(activeConversation.id))) {
      void sendTeamText(text, attachment);
      return;
    }
    if (!text.trim() && !attachment) return;
    if (!activeConversation) return;

    const other = getOtherParticipantInfo(activeConversation);

    const sent = sendChatMessage({
      conversationId: activeConversation.id,
      senderId: currentUserId,
      senderName: currentUserName,
      senderRole: currentUserRole,
      recipientId: other.id,
      recipientName: other.name,
      content: text.trim(),
      attachments: attachment ? [attachment] : undefined,
    });

    // Persist on the server, then broadcast to the other person.
    api.saveChatMessage(sent).catch((err: any) => {
      showToast({
        title: 'Message Sync Warning',
        message: attachment
          ? 'Sent live, but server could not store this attachment (file may exceed backend payload limit).'
          : err?.message || 'Message could not be saved on server.',
        type: 'warning',
        module: 'chat',
      });
    });
    emitChatMessage(sent);
    const directPeerId = staffEmployeeId(activeConversation.id);
    const gid = groupIdOf(activeConversation.id);
    if (directPeerId) {
      emitDirectTyping(directPeerId, false);
    } else if (gid) {
      emitGroupTyping(gid, false);
    } else {
      emitChatTyping({
        conversationId: activeConversation.id,
        userId: currentUserId,
        userName: currentUserName,
        isTyping: false,
      });
    }
    lastTypingEmitRef.current = { convId: activeConversation.id, at: Date.now(), isTyping: false };
  };

  const handleSendMessage = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (isPreparingAttachment) return;
    if (!inputText.trim() && !pendingAttachment) return;
    if (!activeConversation) return;

    dispatchChatMessage(inputText, pendingAttachment);

    setInputText('');
    setPendingAttachment(null);
    setAttachmentError(null);
    inputRef.current?.focus({ preventScroll: true });
  };

  const handleOpenAttachFile = (accept: string) => {
    setAttachmentError(null);
    setFileInputAccept(accept);
    setTimeout(() => {
      fileInputRef.current?.click();
    }, 50);
  };

  const handleRealFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setAttachmentError(null);
    setIsPreparingAttachment(true);
    try {
      const prepared = await prepareChatAttachmentFromFile(file);
      setPendingAttachment(prepared);
    } catch (err: any) {
      const msg = err?.message || 'Unable to attach the selected file.';
      setAttachmentError(msg);
      showToast({
        title: 'Attachment Error',
        message: msg,
        type: 'error',
        module: 'chat',
      });
    } finally {
      setIsPreparingAttachment(false);
    }
  };

  const cleanupRecordingResources = () => {
    if (recordingTimerRef.current) {
      window.clearInterval(recordingTimerRef.current);
      recordingTimerRef.current = null;
    }
    if (recordingStreamRef.current) {
      recordingStreamRef.current.getTracks().forEach((track) => track.stop());
      recordingStreamRef.current = null;
    }
    mediaRecorderRef.current = null;
    setIsRecordingVoice(false);
  };

  const handleStartVoiceRecording = async () => {
    setAttachmentError(null);
    if (
      typeof window === 'undefined' ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === 'undefined'
    ) {
      const msg = 'Voice recording is not supported in this browser. You can still attach an audio file.';
      setAttachmentError(msg);
      showToast({ title: 'Voice Recording Unavailable', message: msg, type: 'warning', module: 'chat' });
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      recordingStreamRef.current = stream;

      const preferredTypes = [
        'audio/webm;codecs=opus',
        'audio/webm',
        'audio/mp4',
        'audio/ogg;codecs=opus',
        'audio/ogg',
      ];
      const chosenMime = preferredTypes.find((t) => MediaRecorder.isTypeSupported(t));
      const recorder = chosenMime ? new MediaRecorder(stream, { mimeType: chosenMime }) : new MediaRecorder(stream);

      recordingChunksRef.current = [];
      recordingSecondsRef.current = 0;
      recordingActionRef.current = 'attach';
      setRecordingSeconds(0);
      setIsRecordingVoice(true);

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          recordingChunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = async () => {
        const action = recordingActionRef.current;
        const durationSec = Math.max(1, recordingSecondsRef.current);
        const chunks = [...recordingChunksRef.current];
        const mimeType = recorder.mimeType || chosenMime || 'audio/webm';
        cleanupRecordingResources();

        if (action === 'cancel' || chunks.length === 0) return;

        setIsPreparingAttachment(true);
        try {
          const ext = mimeType.includes('mp4') ? 'm4a' : mimeType.includes('ogg') ? 'ogg' : 'webm';
          const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
          const blob = new Blob(chunks, { type: mimeType });
          const voiceFile = new File([blob], `voice-note-${stamp}.${ext}`, { type: mimeType });
          const prepared = await prepareChatAttachmentFromFile(voiceFile, durationSec);

          if (action === 'send') {
            dispatchChatMessage(inputText, prepared);
            setInputText('');
            setPendingAttachment(null);
          } else {
            setPendingAttachment(prepared);
          }
        } catch (err: any) {
          const msg = err?.message || 'Could not process recorded voice note.';
          setAttachmentError(msg);
          showToast({ title: 'Voice Note Error', message: msg, type: 'error', module: 'chat' });
        } finally {
          setIsPreparingAttachment(false);
        }
      };

      mediaRecorderRef.current = recorder;
      recorder.start(250);
      recordingTimerRef.current = window.setInterval(() => {
        recordingSecondsRef.current += 1;
        setRecordingSeconds(recordingSecondsRef.current);
      }, 1000);
    } catch (err: any) {
      cleanupRecordingResources();
      const msg =
        err?.name === 'NotAllowedError'
          ? 'Microphone permission was denied. Please allow microphone access to record voice notes.'
          : 'Unable to access microphone. Check your audio input device.';
      setAttachmentError(msg);
      showToast({ title: 'Microphone Error', message: msg, type: 'error', module: 'chat' });
    }
  };

  const handleStopVoiceRecording = (action: 'attach' | 'send') => {
    recordingActionRef.current = action;
    const recorder = mediaRecorderRef.current;
    if (recorder && recorder.state !== 'inactive') {
      recorder.stop();
    } else {
      cleanupRecordingResources();
    }
  };

  const handleCancelVoiceRecording = () => {
    recordingActionRef.current = 'cancel';
    const recorder = mediaRecorderRef.current;
    if (recorder && recorder.state !== 'inactive') {
      recorder.stop();
    } else {
      cleanupRecordingResources();
    }
  };

  const handleStartEdit = (msg: ChatMessage) => {
    setEditingMessageId(msg.id);
    setEditingText(msg.content);
  };

  const handleSaveEdit = (messageId: string) => {
    if (!activeConversation) return;
    if (!editingText.trim()) return;

    const updated = editChatMessage(activeConversation.id, messageId, editingText, currentUserId);
    if (updated) {
      emitChatEdit({
        conversationId: activeConversation.id,
        messageId,
        content: editingText,
        isEdited: true,
        editedAt: updated.editedAt,
        editorUserId: currentUserId,
      });
    }
    setEditingMessageId(null);
    setEditingText('');
    setMessages(getMessagesForConversation(activeConversation.id));
  };

  const handleConfirmDelete = async () => {
    if (!activeConversation || !deletingMessageId) return;
    const msgId = deletingMessageId;
    const convId = activeConversation.id;
    const directId = staffEmployeeId(convId);
    const groupId = groupIdOf(convId);

    try {
      if (teamMode) {
        if (groupId) {
          await api.deleteGroupMessage(groupId, msgId);
        } else if (directId) {
          await api.deleteDirectMessage(directId, msgId);
        }
      } else {
        deleteChatMessage(convId, msgId, currentUserId);
      }
      emitChatDelete({
        conversationId: convId,
        messageId: msgId,
        deleterUserId: currentUserId,
      });
      setMessages((prev) => prev.filter((m) => m.id !== msgId));
      setDeletingMessageId(null);
      showToast({ title: 'Chat', message: 'Message deleted.', type: 'success', module: 'chat' });
    } catch (err: any) {
      setDeletingMessageId(null);
      showToast({ title: 'Chat', message: err?.message || 'Could not delete message.', type: 'error', module: 'chat' });
    }
  };

  const handleClearActiveConversation = () => {
    if (!activeConversation) return;
    const convId = activeConversation.id;
    const directId = staffEmployeeId(convId);
    const groupId = groupIdOf(convId);
    setCustomConfirmAction({
      title: 'Clear Conversation?',
      message: 'Are you sure you want to clear all messages in this conversation?',
      onConfirm: async () => {
        try {
          if (groupId) {
            await api.clearGroupChat(groupId);
          } else if (directId) {
            await api.deleteDirectChat(directId);
          }
          clearConversationMessages(convId);
          clearChatUnread(convId);
          setMessages([]);
          setConversations((prev) =>
            prev.map((c) =>
              c.id === convId
                ? { ...c, lastMessage: '', lastMessageTimestamp: undefined, lastSenderId: undefined }
                : c,
            ),
          );
          showToast({ title: 'Chat', message: 'Chat cleared.', type: 'success', module: 'chat' });
        } catch (err: any) {
          showToast({ title: 'Chat', message: err?.message || 'Could not clear chat.', type: 'error', module: 'chat' });
        } finally {
          setCustomConfirmAction(null);
        }
      },
    });
  };

  const handleClearAllChats = () => {
    if (teamMode) return;
    setCustomConfirmAction({
      title: 'Delete All Chat History?',
      message: 'Are you sure you want to delete all chat history across all conversations? This action cannot be undone.',
      onConfirm: async () => {
        try {
          await api.clearAllDirectChats();
          clearAllChats();
          setMessages([]);
          setConversations((prev) =>
            prev.map((c) => ({
              ...c,
              lastMessage: '',
              lastMessageTimestamp: undefined,
              lastSenderId: undefined,
            })),
          );
          showToast({ title: 'Chat', message: 'All chats cleared.', type: 'success', module: 'chat' });
        } catch (err: any) {
          showToast({ title: 'Chat', message: err?.message || 'Could not clear all chats.', type: 'error', module: 'chat' });
        } finally {
          setCustomConfirmAction(null);
        }
      },
    });
  };

  // Filter conversations
  const filteredConversations = conversations.filter((conv) => {
    if (portalMode === 'admin' && conv.type === 'direct' && user?.email) {
      const otherEmail = Object.entries(conv.participantEmails || {})
        .find(([pid]) => pid !== ADMIN_USER_ID)?.[1]
        ?.toLowerCase();
      if (otherEmail && otherEmail === user.email.toLowerCase()) {
        return false;
      }
    }

    if (portalMode === 'employee') {
      const mine =
        conv.id.startsWith('direct-') ||
        conv.id.startsWith('group-') ||
        serverTeamIdsRef.current.has(conv.id) ||
        conv.type === 'broadcast' ||
        conv.participantIds?.includes(currentUserId) ||
        conv.participantIds?.includes(user?.id || '') ||
        conv.id === `conv-${ADMIN_USER_ID}-${currentUserId}` ||
        conv.id === `conv-${ADMIN_USER_ID}-${user?.id || ''}`;
      if (!mine) return false;
    }

    if (filterTab === 'direct' && (conv.type !== 'direct' || conv.id.startsWith('group-'))) return false;
    if (filterTab === 'groups' && !conv.id.startsWith('group-')) return false;
    if (filterTab === 'broadcast' && conv.type !== 'broadcast') return false;

    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    const other = getOtherParticipantInfo(conv);
    return (
      other.name.toLowerCase().includes(q) ||
      other.code.toLowerCase().includes(q) ||
      other.designation.toLowerCase().includes(q) ||
      (conv.lastMessage && conv.lastMessage.toLowerCase().includes(q))
    );
  });

  const activeOtherInfo = activeConversation ? getOtherParticipantInfo(activeConversation) : null;

  // Format message time
  const formatTime = (isoString?: string) => {
    if (!isoString) return '';
    const date = new Date(isoString);
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  };

  const avatarClass = (kind: 'broadcast' | 'admin' | 'staff') =>
    kind === 'broadcast'
      ? 'bg-[#d8f3dc] text-[#1b4332]'
      : kind === 'admin'
        ? 'bg-[#1b4332] text-white'
        : 'bg-[#e9ecef] text-[#343a40]';

  const renderUserAvatar = (
    info: { name: string; initials: string; role: string; avatarUrl?: string },
    conv: ChatConversation,
    sizeClass = 'w-11 h-11',
    extraClass = '',
  ) => {
    const kind = conv.type === 'broadcast' ? 'broadcast' : info.role === 'Admin' ? 'admin' : 'staff';
    const canShowPhoto =
      Boolean(info.avatarUrl) &&
      !brokenAvatarUrls[info.avatarUrl!] &&
      conv.type !== 'broadcast';
    const showPresence = conv.id.startsWith('direct-');
    const peerOnline = showPresence && isDirectUserOnline(conv.id);

    return (
      <div className="relative shrink-0">
        {canShowPhoto ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={getSharpAvatarUrl(info.avatarUrl, 128)}
            alt={info.name}
            loading="lazy"
            decoding="async"
            onError={() =>
              setBrokenAvatarUrls((prev) => ({ ...prev, [info.avatarUrl!]: true }))
            }
            className={`${sizeClass} rounded-full object-cover border border-[#dee2e6] bg-[#f8f9fa] ${extraClass}`}
          />
        ) : (
          <div
            className={`${sizeClass} rounded-full flex items-center justify-center font-semibold text-xs ${avatarClass(kind)} ${extraClass}`}
          >
            {conv.type === 'broadcast' ? 'All' : info.initials}
          </div>
        )}
        {showPresence && (
          <span
            className={`absolute bottom-0 right-0 w-3 h-3 rounded-full border-2 border-white ${
              peerOnline ? 'bg-emerald-500' : 'bg-slate-300'
            }`}
            title={peerOnline ? 'Online' : 'Offline'}
            aria-label={peerOnline ? 'Online' : 'Offline'}
          />
        )}
      </div>
    );
  };

  return (
    <div className="flex flex-col h-full min-h-0 w-full bg-white">
      <div className="bg-white border-t border-[#E2EAE5] flex flex-1 h-full min-h-0 w-full overflow-hidden">
        {/* LEFT COLUMN: Conversation List */}
        <div
          className={`w-full md:w-[37%] md:min-w-[300px] md:max-w-[420px] border-r border-[#E2EAE5] flex flex-col min-h-0 bg-white shrink-0 ${mobileShowThread ? 'hidden md:flex' : 'flex'
            }`}
        >
          <div className="px-4 py-3.5 bg-white border-b border-[#E2EAE5] space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-[16px] font-bold tracking-tight text-[#111827]">Chats</h2>
                <p className="text-xs text-[#64748B]">
                  {portalMode === 'admin' ? 'Staff messages' : 'HR and team'}
                </p>
              </div>
              <div className="flex items-center gap-1">
                {(canMakeGroup || !teamMode) && (
                  <div className="relative">
                    <button
                      type="button"
                      onClick={(event) => {
                        event.stopPropagation();
                        setHeaderMenu((open) => (open === 'list' ? null : 'list'));
                      }}
                      className="p-2 rounded-full text-[#495057] hover:bg-[#f8f9fa] cursor-pointer"
                      title="Chat menu"
                    >
                      <MoreVertical className="w-5 h-5" />
                    </button>
                    {headerMenu === 'list' && (
                      <div
                        className="absolute right-0 top-10 z-30 w-48 rounded-xl border border-[#dee2e6] bg-white py-1 shadow-lg"
                        onClick={(event) => event.stopPropagation()}
                      >
                        {canMakeGroup && (
                          <button
                            type="button"
                            onClick={() => {
                              setHeaderMenu(null);
                              setGroupName('');
                              setGroupMemberIds([]);
                              setGroupAdding(false);
                              setGroupOpen(true);
                            }}
                            className="w-full px-3 py-2 text-left text-[13px] text-[#212529] hover:bg-[#f8f9fa] cursor-pointer"
                          >
                            New group
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={async () => {
                            setHeaderMenu(null);
                            try {
                              const res = await api.deleteEmptyDirectChats();
                              setConversations((prev) =>
                                prev.filter(
                                  (conv) =>
                                    !conv.id.startsWith('direct-') || Boolean(String(conv.lastMessage || '').trim()),
                                ),
                              );
                              if (
                                activeConversation &&
                                activeConversation.id.startsWith('direct-') &&
                                !String(activeConversation.lastMessage || '').trim()
                              ) {
                                setActiveConversationId('');
                                setMobileShowThread(false);
                              }
                              showToast({
                                title: 'Chat',
                                message: res?.message || 'Empty chats removed.',
                                type: 'success',
                                module: 'chat',
                              });
                            } catch (err: any) {
                              showToast({
                                title: 'Chat',
                                message: err?.message || 'Could not remove empty chats.',
                                type: 'error',
                                module: 'chat',
                              });
                            }
                          }}
                          className="w-full px-3 py-2 text-left text-[13px] text-slate-700 hover:bg-slate-50 cursor-pointer"
                        >
                          Delete empty chats
                        </button>
                        {!teamMode && (
                          <button
                            type="button"
                            id="btn-clear-all-chats"
                            onClick={() => {
                              setHeaderMenu(null);
                              handleClearAllChats();
                            }}
                            className="w-full px-3 py-2 text-left text-[13px] text-rose-700 hover:bg-rose-50 cursor-pointer"
                          >
                            Clear all chats
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* Search bar */}
            <div className="relative">
              <Search className="w-4 h-4 text-[#64748B] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="input-search-conversations"
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search staff, code, or messages..."
                className="w-full h-[40px] pl-10 pr-8 text-[13px] rounded-[12px] border border-[#E2EAE5] bg-[#F6F8F7] text-[#111827] placeholder:text-[#64748B] focus:bg-white focus:border-[#166534] focus:outline-none transition-all"
              />
              {searchQuery && (
                <button
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#64748B] hover:text-[#111827] cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {/* Filter Pills */}
            <div className="flex items-center gap-1.5 flex-wrap">
              {([
                ['all', 'All'],
                ['direct', 'Direct'],
                ['groups', 'Groups'],
              ] as const).map(([id, label]) => (
                <button
                  key={id}
                  onClick={() => setFilterTab(id)}
                  className={`px-3 py-1.5 rounded-full text-xs font-semibold transition-colors cursor-pointer ${filterTab === id
                    ? 'bg-[#166534] text-white shadow-xs'
                    : 'bg-[#F6F8F7] text-[#111827] border border-[#E2EAE5] hover:bg-[#E5F5EB] hover:text-[#166534]'
                    }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {/* Conversation List */}
          <div className="flex-1 min-h-0 overflow-y-auto bg-white [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden">
            {filteredConversations.length === 0 ? (
              <div className="p-8 text-center text-slate-400 space-y-2">
                <Users className="w-8 h-8 mx-auto stroke-1" />
                <p className="text-xs font-medium">No people to message.</p>
              </div>
            ) : (
              filteredConversations.map((conv) => {
                const other = getOtherParticipantInfo(conv);
                const isActive = conv.id === activeConversationId;
                const unread = unreadMap[conv.id] || 0;

                return (
                  <button
                    key={conv.id}
                    id={`chat-conv-item-${conv.id}`}
                    onClick={() => {
                      setActiveConversationId(conv.id);
                      setMobileShowThread(true);
                      clearChatUnread(conv.id);
                      markConversationAsRead(conv.id, currentUserId);
                    }}
                    className={`w-full min-h-[76px] text-left px-4 py-3 transition-colors flex items-center gap-3 cursor-pointer border-l-[3px] border-b border-[#E2EAE5]/70 ${isActive
                      ? 'bg-[#E8F7ED] border-l-[#166534]'
                      : 'bg-white border-l-transparent hover:bg-[#F6F8F7]'
                      }`}
                  >
                    {/* Avatar */}
                    {renderUserAvatar(other, conv, 'w-11 h-11')}

                    {/* Info */}
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-1.5 mb-0.5">
                        <span className="text-[15px] font-semibold text-[#111827] truncate flex items-center gap-1.5">
                          <span className="truncate">{other.name}</span>
                          {conv.id.startsWith('group-') && (
                            <span className="inline-flex items-center px-1.5 py-0.5 rounded-full bg-[#E5F5EB] text-[#166534] text-[10px] font-semibold shrink-0">
                              Group
                            </span>
                          )}
                          {conv.type === 'broadcast' && (
                            <span
                              className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-[#E5F5EB] text-[#166534] text-[10px] font-semibold shrink-0"
                              title="Pinned General Chat"
                            >
                              <Pin className="w-2.5 h-2.5 shrink-0" />
                              Pinned
                            </span>
                          )}
                        </span>
                        {conv.lastMessage ? (
                          <span className="text-[11px] text-[#64748B] shrink-0 ml-1">
                            {formatTime(conv.lastMessageTimestamp)}
                          </span>
                        ) : null}
                      </div>

                      {(() => {
                        const convTyping = typingByConv[conv.id];
                        if (convTyping) {
                          const firstName = convTyping.userName.split(' ')[0] || convTyping.userName;
                          return (
                            <p className="text-[13px] truncate text-emerald-600 font-medium">
                              {conv.id.startsWith('group-') ? `${firstName} is typing...` : 'typing...'}
                            </p>
                          );
                        }
                        return (
                          <p className={`text-[13px] truncate ${unread > 0 ? 'text-[#111827] font-medium' : 'text-[#64748B]'}`}>
                            {conv.lastMessage || 'No messages yet'}
                          </p>
                        );
                      })()}
                    </div>

                    {unread > 0 && (
                      <span className="shrink-0 min-w-[20px] h-5 px-1.5 rounded-full bg-[#166534] text-white text-[11px] font-bold flex items-center justify-center">
                        {unread}
                      </span>
                    )}
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* RIGHT COLUMN: Active Chat Thread */}
        <div
          className={`relative flex-1 flex flex-col min-h-0 overflow-hidden bg-white ${mobileShowThread ? 'flex' : 'hidden md:flex'
            }`}
        >
          {activeConversation && activeOtherInfo ? (
            <>
              <div className="h-[66px] px-4 sm:px-5 bg-white border-b border-[#E2EAE5] text-[#111827] flex items-center justify-between shrink-0">
                <div className="flex items-center gap-3 min-w-0">
                  {/* Mobile Back Button */}
                  <button
                    id="btn-back-to-conversations"
                    onClick={() => setMobileShowThread(false)}
                    className="p-1.5 -ml-1 rounded-full text-[#64748B] hover:bg-[#F6F8F7] md:hidden cursor-pointer"
                    title="Back to conversation list"
                  >
                    <ArrowLeft className="w-5 h-5" />
                  </button>

                  {/* Avatar */}
                  {renderUserAvatar(activeOtherInfo, activeConversation, 'w-10 h-10', 'border border-[#E2EAE5]')}

                  <div className="min-w-0">
                    <h3 className="text-[15px] sm:text-[16px] font-semibold text-[#111827] truncate">{activeOtherInfo.name}</h3>
                    {typingUser ? (
                      <p className="text-xs text-emerald-600 font-medium truncate">
                        {activeConversation.id.startsWith('group-')
                          ? `${typingUser.split(' ')[0] || typingUser} is typing...`
                          : 'typing...'}
                      </p>
                    ) : activeConversation.id.startsWith('direct-') ? (
                      (() => {
                        const peerOnline = isDirectUserOnline(activeConversation.id);
                        return (
                          <p className={`text-xs truncate flex items-center gap-1.5 ${peerOnline ? 'text-emerald-600 font-medium' : 'text-[#64748B]'}`}>
                            <span
                              className={`w-1.5 h-1.5 rounded-full shrink-0 ${peerOnline ? 'bg-emerald-500' : 'bg-slate-400'}`}
                            />
                            <span>{peerOnline ? 'Online' : 'Offline'}</span>
                          </p>
                        );
                      })()
                    ) : (
                      <p className="text-xs text-[#64748B] truncate">
                        {activeOtherInfo.designation}
                      </p>
                    )}
                  </div>
                </div>

                <div className="relative shrink-0 flex items-center gap-1.5">
                  {activeConversation.id.startsWith('group-') && Boolean(groupIdOf(activeConversation.id)) && (
                    <>
                      <button
                        type="button"
                        id="btn-group-voice-call"
                        onClick={() => {
                          const gid = groupIdOf(activeConversation.id);
                          if (!gid) return;
                          const roomId = `group-${gid}`;
                          const endedAt = leftGroupCalls[roomId] || 0;
                          const lastStartIdx = [...messages].reverse().findIndex((m) => {
                            const c = String(m?.content || '');
                            return c.includes('started a Group Video Call') || c.includes('started a Group Voice Call');
                          });
                          const actualIdx = lastStartIdx >= 0 ? messages.length - 1 - lastStartIdx : -1;
                          const latestCallMsg = actualIdx >= 0 ? messages[actualIdx] : null;
                          const latestTs = latestCallMsg?.timestamp ? new Date(latestCallMsg.timestamp).getTime() : 0;
                          const hasEndedLater = actualIdx >= 0 && messages.slice(actualIdx + 1).some((later) => {
                            const c = String(later?.content || '');
                            return c.includes('ended the Group') || c.includes('Call ended.');
                          });
                          const isCallActiveNow =
                            Boolean(latestCallMsg) &&
                            !hasEndedLater &&
                            !(latestTs > 0 && Date.now() - latestTs > 8 * 60 * 60 * 1000) &&
                            !(endedAt > 0 && latestTs > 0 && latestTs <= endedAt + 5000);
                          if (isCallActiveNow && latestCallMsg) {
                            const activeIsAudio = latestCallMsg.content.includes('Group Voice Call');
                            window.dispatchEvent(
                              new CustomEvent('hrms_start_meeting', {
                                detail: {
                                  roomId,
                                  title: activeOtherInfo.name,
                                  skipLobby: true,
                                  callType: activeIsAudio ? 'audio' : 'video',
                                  groupId: gid,
                                  isCaller: false,
                                  sourceMessageId: latestCallMsg.id,
                                  messageCreatedAt: latestCallMsg.timestamp,
                                },
                              }),
                            );
                            return;
                          }
                          const callId = typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : String(Date.now());
                          socket?.emit('group_call_start', { callId, groupId: gid, callType: 'audio' });
                          window.dispatchEvent(
                            new CustomEvent('hrms_start_meeting', {
                              detail: {
                                roomId,
                                title: activeOtherInfo.name,
                                skipLobby: true,
                                callType: 'audio',
                                groupId: gid,
                                callId,
                                isCaller: true,
                              },
                            }),
                          );
                          void api
                            .sendGroupChat(gid, {
                              text: `📞 ${currentUserName} started a Group Voice Call.`,
                            })
                            .catch(() => undefined);
                        }}
                        className="w-9 h-9 rounded-xl border border-[#E2EAE5] bg-white text-[#166534] hover:bg-[#E5F5EB] flex items-center justify-center cursor-pointer transition"
                        title="Group Voice Call"
                        aria-label="Group Voice Call"
                      >
                        <Phone className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        id="btn-group-video-call"
                        onClick={() => {
                          const gid = groupIdOf(activeConversation.id);
                          if (!gid) return;
                          const roomId = `group-${gid}`;
                          const endedAt = leftGroupCalls[roomId] || 0;
                          const lastStartIdx = [...messages].reverse().findIndex((m) => {
                            const c = String(m?.content || '');
                            return c.includes('started a Group Video Call') || c.includes('started a Group Voice Call');
                          });
                          const actualIdx = lastStartIdx >= 0 ? messages.length - 1 - lastStartIdx : -1;
                          const latestCallMsg = actualIdx >= 0 ? messages[actualIdx] : null;
                          const latestTs = latestCallMsg?.timestamp ? new Date(latestCallMsg.timestamp).getTime() : 0;
                          const hasEndedLater = actualIdx >= 0 && messages.slice(actualIdx + 1).some((later) => {
                            const c = String(later?.content || '');
                            return c.includes('ended the Group') || c.includes('Call ended.');
                          });
                          const isCallActiveNow =
                            Boolean(latestCallMsg) &&
                            !hasEndedLater &&
                            !(latestTs > 0 && Date.now() - latestTs > 8 * 60 * 60 * 1000) &&
                            !(endedAt > 0 && latestTs > 0 && latestTs <= endedAt + 5000);
                          if (isCallActiveNow && latestCallMsg) {
                            const activeIsAudio = latestCallMsg.content.includes('Group Voice Call');
                            window.dispatchEvent(
                              new CustomEvent('hrms_start_meeting', {
                                detail: {
                                  roomId,
                                  title: activeOtherInfo.name,
                                  skipLobby: true,
                                  callType: activeIsAudio ? 'audio' : 'video',
                                  groupId: gid,
                                  isCaller: false,
                                  sourceMessageId: latestCallMsg.id,
                                  messageCreatedAt: latestCallMsg.timestamp,
                                },
                              }),
                            );
                            return;
                          }
                          const callId = typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : String(Date.now());
                          socket?.emit('group_call_start', { callId, groupId: gid, callType: 'video' });
                          window.dispatchEvent(
                            new CustomEvent('hrms_start_meeting', {
                              detail: {
                                roomId,
                                title: activeOtherInfo.name,
                                skipLobby: true,
                                callType: 'video',
                                groupId: gid,
                                callId,
                                isCaller: true,
                              },
                            }),
                          );
                          void api
                            .sendGroupChat(gid, {
                              text: `📹 ${currentUserName} started a Group Video Call.`,
                            })
                            .catch(() => undefined);
                        }}
                        className="w-9 h-9 rounded-xl border border-[#E2EAE5] bg-white text-[#166534] hover:bg-[#E5F5EB] flex items-center justify-center cursor-pointer transition"
                        title="Group Video Call"
                        aria-label="Group Video Call"
                      >
                        <Video className="w-4 h-4" />
                      </button>
                    </>
                  )}
                  {!activeConversation.id.startsWith('group-') && Boolean(staffEmployeeId(activeConversation.id)) && (
                    <>
                      <button
                        type="button"
                        id="btn-voice-call"
                        onClick={() => {
                          const peerId = staffEmployeeId(activeConversation.id);
                          if (!peerId) return;
                          window.dispatchEvent(
                            new CustomEvent('hrms_start_call', {
                              detail: {
                                toUserId: peerId,
                                toName: activeOtherInfo.name,
                                toAvatarUrl: activeOtherInfo.avatarUrl,
                                callType: 'audio',
                              },
                            }),
                          );
                        }}
                        className="w-9 h-9 rounded-xl border border-[#E2EAE5] bg-white text-[#166534] hover:bg-[#E5F5EB] flex items-center justify-center cursor-pointer transition"
                        title="Voice Call"
                      >
                        <Phone className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        id="btn-video-call"
                        onClick={() => {
                          const peerId = staffEmployeeId(activeConversation.id);
                          if (!peerId) return;
                          window.dispatchEvent(
                            new CustomEvent('hrms_start_call', {
                              detail: {
                                toUserId: peerId,
                                toName: activeOtherInfo.name,
                                toAvatarUrl: activeOtherInfo.avatarUrl,
                                callType: 'video',
                              },
                            }),
                          );
                        }}
                        className="w-9 h-9 rounded-xl border border-[#E2EAE5] bg-white text-[#166534] hover:bg-[#E5F5EB] flex items-center justify-center cursor-pointer transition"
                        title="Video Call"
                      >
                        <Video className="w-4 h-4" />
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={(event) => {
                      event.stopPropagation();
                      setHeaderMenu((open) => (open === 'thread' ? null : 'thread'));
                    }}
                    className="w-9 h-9 rounded-xl border border-[#E2EAE5] bg-white text-[#64748B] hover:bg-[#F6F8F7] flex items-center justify-center cursor-pointer transition"
                    title="More"
                  >
                    <MoreVertical className="w-4 h-4" />
                  </button>
                  {headerMenu === 'thread' && (
                    <div
                      className="absolute right-0 top-10 z-30 w-52 rounded-xl border border-[#dee2e6] bg-white py-1 shadow-lg"
                      onClick={(event) => event.stopPropagation()}
                    >
                      {activeConversation.id.startsWith('group-') ? (
                        <>
                          <button
                            type="button"
                            onClick={async () => {
                              setHeaderMenu(null);
                              setGroupPanel(true);
                              try {
                                const res = await api.listChatGroupMembers(groupIdOf(activeConversation.id));
                                setGroupMemberRows(Array.isArray(res?.data) ? res.data : []);
                              } catch (err: any) {
                                showToast({ title: 'Group', message: err?.message || 'Could not load members.', type: 'error', module: 'chat' });
                              }
                            }}
                            className="w-full px-3 py-2 text-left text-[13px] text-[#212529] hover:bg-[#f8f9fa] cursor-pointer"
                          >
                            Group info
                          </button>
                          {canMakeGroup && (
                            <button
                              type="button"
                              onClick={() => {
                                setHeaderMenu(null);
                                setGroupMemberIds([]);
                                setGroupAdding(true);
                                setGroupOpen(true);
                              }}
                              className="w-full px-3 py-2 text-left text-[13px] text-[#212529] hover:bg-[#f8f9fa] cursor-pointer"
                            >
                              Add member
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={async () => {
                              setHeaderMenu(null);
                              try {
                                await api.leaveChatGroup(groupIdOf(activeConversation.id));
                                setGroupPanel(false);
                                setActiveConversationId('');
                                const groupRes = await api.listChatGroups();
                                const groups = Array.isArray(groupRes?.data) ? groupRes.data : [];
                                setConversations((prev) => [...groups.map(toGroupConversation), ...prev.filter((conv) => !conv.id.startsWith('group-'))]);
                                showToast({ title: 'Group', message: 'You left the group.', type: 'success', module: 'chat' });
                              } catch (err: any) {
                                showToast({ title: 'Group', message: err?.message || 'Could not leave the group.', type: 'error', module: 'chat' });
                              }
                            }}
                            className="w-full px-3 py-2 text-left text-[13px] text-[#212529] hover:bg-[#f8f9fa] cursor-pointer"
                          >
                            Leave group
                          </button>
                          {(String(user?.role || '').toUpperCase() === 'ADMIN' || activeConversation.createdBy === user?.id) && (
                            <button
                              type="button"
                              onClick={async () => {
                                setHeaderMenu(null);
                                try {
                                  await api.deleteChatGroup(groupIdOf(activeConversation.id));
                                  setGroupPanel(false);
                                  setActiveConversationId('');
                                  const groupRes = await api.listChatGroups();
                                  const groups = Array.isArray(groupRes?.data) ? groupRes.data : [];
                                  setConversations((prev) => [...groups.map(toGroupConversation), ...prev.filter((conv) => !conv.id.startsWith('group-'))]);
                                  showToast({ title: 'Group', message: 'Group deleted.', type: 'success', module: 'chat' });
                                } catch (err: any) {
                                  showToast({ title: 'Group', message: err?.message || 'Could not delete the group.', type: 'error', module: 'chat' });
                                }
                              }}
                              className="w-full px-3 py-2 text-left text-[13px] text-rose-700 hover:bg-rose-50 cursor-pointer"
                            >
                              Delete group
                            </button>
                          )}
                          <button
                            type="button"
                            id="btn-clear-group-chat"
                            onClick={() => {
                              setHeaderMenu(null);
                              handleClearActiveConversation();
                            }}
                            className="w-full px-3 py-2 text-left text-[13px] text-rose-700 hover:bg-rose-50 cursor-pointer"
                          >
                            Clear chat
                          </button>
                        </>
                      ) : (
                        <>
                          {activeConversation.id.startsWith('direct-') && (() => {
                            const targetUserId = activeConversation.id.replace('direct-', '');
                            const person = chatPeople.find((p) => p.userId === targetUserId);
                            const isBlocked = Boolean(person?.blockedByMe);
                            return (
                              <button
                                type="button"
                                id="btn-block-conversation-user"
                                onClick={async () => {
                                  setHeaderMenu(null);
                                  try {
                                    if (isBlocked) {
                                      await api.unblockDirectUser(targetUserId);
                                      setChatPeople((prev) => prev.map((p) => (p.userId === targetUserId ? { ...p, blockedByMe: false } : p)));
                                      showToast({ title: 'Chat', message: `${activeOtherInfo.name} unblocked.`, type: 'success', module: 'chat' });
                                    } else {
                                      await api.blockDirectUser(targetUserId);
                                      setChatPeople((prev) => prev.map((p) => (p.userId === targetUserId ? { ...p, blockedByMe: true } : p)));
                                      showToast({ title: 'Chat', message: `${activeOtherInfo.name} blocked.`, type: 'warning', module: 'chat' });
                                    }
                                  } catch (err: any) {
                                    showToast({ title: 'Chat', message: err?.message || 'Could not update block status.', type: 'error', module: 'chat' });
                                  }
                                }}
                                className="w-full px-3 py-2 text-left text-[13px] text-slate-700 hover:bg-slate-50 cursor-pointer flex items-center gap-2"
                              >
                                <Ban className="w-3.5 h-3.5 text-rose-600" />
                                <span>{isBlocked ? 'Unblock user' : 'Block user'}</span>
                              </button>
                            );
                          })()}
                          <button
                            type="button"
                            id="btn-clear-conversation-chat"
                            onClick={() => {
                              setHeaderMenu(null);
                              handleClearActiveConversation();
                            }}
                            className="w-full px-3 py-2 text-left text-[13px] text-rose-700 hover:bg-rose-50 cursor-pointer"
                          >
                            Clear chat
                          </button>
                          {activeConversation.id.startsWith('direct-') && (
                            <button
                              type="button"
                              id="btn-delete-conversation-chat"
                              onClick={async () => {
                                setHeaderMenu(null);
                                const targetUserId = activeConversation.id.replace('direct-', '');
                                try {
                                  await api.deleteDirectConversation(targetUserId);
                                  setConversations((prev) => prev.filter((c) => c.id !== activeConversation.id));
                                  setMessages([]);
                                  setActiveConversationId('');
                                  setMobileShowThread(false);
                                  showToast({
                                    title: 'Chat',
                                    message: 'Conversation removed from list.',
                                    type: 'success',
                                    module: 'chat',
                                  });
                                } catch (err: any) {
                                  showToast({
                                    title: 'Chat',
                                    message: err?.message || 'Could not delete conversation.',
                                    type: 'error',
                                    module: 'chat',
                                  });
                                }
                              }}
                              className="w-full px-3 py-2 text-left text-[13px] text-rose-700 hover:bg-rose-50 cursor-pointer"
                            >
                              Delete chat
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  )}
                </div>
              </div>

              {groupPanel && activeConversation.id.startsWith('group-') && (
                <div className="absolute inset-0 z-20 flex flex-col bg-white">
                  <div className="h-[62px] px-3 border-b border-[#dee2e6] flex items-center gap-3 shrink-0">
                    <button type="button" onClick={() => setGroupPanel(false)} className="p-2 rounded-full text-[#495057] hover:bg-[#f8f9fa] cursor-pointer" title="Back to chat">
                      <ArrowLeft className="w-5 h-5" />
                    </button>
                    <div className="relative shrink-0">
                      {activeOtherInfo.avatarUrl ? (
                        <img
                          src={getSharpAvatarUrl(activeOtherInfo.avatarUrl, 96)}
                          alt={activeOtherInfo.name}
                          className="w-10 h-10 rounded-full object-cover border border-[#95d5b2]"
                        />
                      ) : (
                        <div className="w-10 h-10 rounded-full bg-[#d8f3dc] text-[#1b4332] font-bold text-sm flex items-center justify-center border border-[#95d5b2]">
                          {(activeOtherInfo.name || 'G')[0]?.toUpperCase()}
                        </div>
                      )}
                      {(String(user?.role || '').toUpperCase() === 'ADMIN' || activeConversation.createdBy === user?.id) && (
                        <label
                          className="absolute -bottom-1 -right-1 w-5 h-5 rounded-full bg-[#2d6a4f] text-white flex items-center justify-center cursor-pointer shadow border border-white"
                          title="Change group photo"
                        >
                          {groupPhotoUpdating ? <Loader2 className="w-3 h-3 animate-spin" /> : <Camera className="w-3 h-3" />}
                          <input
                            type="file"
                            accept=".jpg,.jpeg,.png,image/jpeg,image/png"
                            className="hidden"
                            disabled={groupPhotoUpdating}
                            onChange={(event) => {
                              const file = event.target.files?.[0];
                              event.target.value = '';
                              if (!file || !activeConversation) return;
                              const val = validateImageFile(file);
                              if (!val.valid) {
                                showToast({ title: 'Group', message: val.error || 'Choose a valid image.', type: 'error', module: 'chat' });
                                return;
                              }
                              setPendingGroupCropFile(file);
                            }}
                          />
                        </label>
                      )}
                    </div>
                    <div className="min-w-0">
                      <h3 className="text-[15px] font-semibold text-[#212529] truncate">{activeOtherInfo.name}</h3>
                      <p className="text-[11px] text-[#6c757d]">{groupMemberRows.length} members</p>
                    </div>
                  </div>
                  <div className="flex-1 overflow-y-auto px-4 py-3 space-y-2 [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden">
                    {groupMemberRows.map((member) => {
                      const groupBoss = String(user?.role || '').toUpperCase() === 'ADMIN' || activeConversation.createdBy === user?.id;
                      return (
                        <div key={member.userId} className="flex items-center justify-between gap-2 text-sm text-slate-700">
                          <span className="truncate">
                            {member.name}
                            <span className="ml-2 text-[11px] text-slate-400">
                              {roleLabel(member.role)}
                              {member.userId === activeConversation.createdBy ? ' · Creator' : ''}
                            </span>
                          </span>
                          {groupBoss && member.userId !== user?.id && (
                            <button
                              type="button"
                              onClick={async () => {
                                try {
                                  await api.removeChatGroupMember(groupIdOf(activeConversation.id), member.userId);
                                  const res = await api.listChatGroupMembers(groupIdOf(activeConversation.id));
                                  setGroupMemberRows(Array.isArray(res?.data) ? res.data : []);
                                  showToast({ title: 'Group', message: 'Member removed.', type: 'success', module: 'chat' });
                                } catch (err: any) {
                                  showToast({ title: 'Group', message: err?.message || 'Could not remove member.', type: 'error', module: 'chat' });
                                }
                              }}
                              className="text-[11px] font-semibold text-rose-600 cursor-pointer"
                            >
                              Remove
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                  <div className="flex flex-wrap gap-2 px-4 py-3 border-t border-[#dee2e6]">
                    {canMakeGroup && (
                      <button
                        type="button"
                        onClick={() => {
                          setGroupMemberIds([]);
                          setGroupAdding(true);
                          setGroupOpen(true);
                        }}
                        className="px-3 py-1.5 rounded-full border border-[#95d5b2] text-[#1b4332] text-[11px] font-semibold cursor-pointer"
                      >
                        Add member
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          await api.leaveChatGroup(groupIdOf(activeConversation.id));
                          setGroupPanel(false);
                          setActiveConversationId('');
                          const groupRes = await api.listChatGroups();
                          const groups = Array.isArray(groupRes?.data) ? groupRes.data : [];
                          setConversations((prev) => [...groups.map(toGroupConversation), ...prev.filter((conv) => !conv.id.startsWith('group-'))]);
                          showToast({ title: 'Group', message: 'You left the group.', type: 'success', module: 'chat' });
                        } catch (err: any) {
                          showToast({ title: 'Group', message: err?.message || 'Could not leave the group.', type: 'error', module: 'chat' });
                        }
                      }}
                      className="px-3 py-1.5 rounded-full border border-slate-300 text-slate-700 text-[11px] font-semibold cursor-pointer"
                    >
                      Leave group
                    </button>
                    {(String(user?.role || '').toUpperCase() === 'ADMIN' || activeConversation.createdBy === user?.id) && (
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            await api.deleteChatGroup(groupIdOf(activeConversation.id));
                            setGroupPanel(false);
                            setActiveConversationId('');
                            const groupRes = await api.listChatGroups();
                            const groups = Array.isArray(groupRes?.data) ? groupRes.data : [];
                            setConversations((prev) => [...groups.map(toGroupConversation), ...prev.filter((conv) => !conv.id.startsWith('group-'))]);
                            showToast({ title: 'Group', message: 'Group deleted.', type: 'success', module: 'chat' });
                          } catch (err: any) {
                            showToast({ title: 'Group', message: err?.message || 'Could not delete the group.', type: 'error', module: 'chat' });
                          }
                        }}
                        className="px-3 py-1.5 rounded-full bg-rose-600 text-white text-[11px] font-semibold cursor-pointer"
                      >
                        Delete group
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* Ongoing Group Call Banner (WhatsApp-style) */}
              {activeConversation.id.startsWith('group-') && Boolean(groupIdOf(activeConversation.id)) && (() => {
                const gid = groupIdOf(activeConversation.id);
                if (!gid) return null;
                const roomId = `group-${gid}`;
                const endedAt = leftGroupCalls[roomId] || 0;
                const lastStartIdx = [...messages].reverse().findIndex((m) => {
                  const c = String(m?.content || '');
                  return c.includes('started a Group Video Call') || c.includes('started a Group Voice Call');
                });
                const actualIdx = lastStartIdx >= 0 ? messages.length - 1 - lastStartIdx : -1;
                const latestCallMsg = actualIdx >= 0 ? messages[actualIdx] : null;
                if (!latestCallMsg) return null;
                const latestTs = latestCallMsg.timestamp ? new Date(latestCallMsg.timestamp).getTime() : 0;
                const hasEndedLater = messages.slice(actualIdx + 1).some((later) => {
                  const c = String(later?.content || '');
                  return c.includes('ended the Group') || c.includes('Call ended.');
                });
                const isStaleCall = latestTs > 0 && Date.now() - latestTs > 8 * 60 * 60 * 1000;
                const isEndedByEvent = endedAt > 0 && latestTs > 0 && latestTs <= endedAt + 5000;
                if (hasEndedLater || isStaleCall || isEndedByEvent) return null;
                const isAudio = latestCallMsg.content.includes('Group Voice Call');
                return (
                  <div className="px-4 sm:px-6 py-2.5 bg-[#E8F5ED] border-b border-[#CBEAD8] flex items-center justify-between gap-3 shrink-0">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="w-2.5 h-2.5 rounded-full bg-[#166534] animate-pulse shrink-0" />
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-[#14532D] truncate">
                          {isAudio ? 'Ongoing Group Voice Call' : 'Ongoing Group Video Call'}
                        </p>
                        <p className="text-[11px] text-[#166534]/80 truncate">
                          Tap Join to enter the active call
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        window.dispatchEvent(
                          new CustomEvent('hrms_start_meeting', {
                            detail: {
                              roomId,
                              title: activeOtherInfo.name,
                              skipLobby: true,
                              callType: isAudio ? 'audio' : 'video',
                              groupId: gid,
                              isCaller: false,
                              sourceMessageId: latestCallMsg.id,
                              messageCreatedAt: latestCallMsg.timestamp,
                            },
                          }),
                        );
                      }}
                      className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl bg-[#166534] hover:bg-[#14532D] text-white text-xs font-bold shadow-2xs cursor-pointer transition shrink-0"
                    >
                      {isAudio ? <Phone className="w-3.5 h-3.5" /> : <Video className="w-3.5 h-3.5" />}
                      <span>Join</span>
                    </button>
                  </div>
                );
              })()}

              {/* Messages Scroll Area */}
              <div
                ref={messagesContainerRef}
                className="flex-1 min-h-0 overflow-y-auto px-4 sm:px-6 py-4 space-y-2.5 bg-[#F1F5F4] [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden"
              >
                <div className="flex items-center justify-center py-1.5">
                  <span className="px-3.5 py-1 rounded-full bg-white border border-[#E2EAE5] text-[#64748B] text-[11px] font-semibold shadow-2xs">
                    Today
                  </span>
                </div>

                {messages.length === 0 ? (
                  <div className="min-h-[260px] h-full flex flex-col items-center justify-center text-center space-y-2.5 py-8">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src="/images/team-chat/chat-empty-state.png"
                      alt="No messages yet"
                      className="w-[165px] max-w-full h-auto object-contain select-none pointer-events-none"
                    />
                    <div className="space-y-1">
                      <p className="text-sm font-semibold text-[#111827]">No messages yet in this conversation.</p>
                      <p className="text-xs text-[#64748B]">Say hello or share an update below.</p>
                    </div>
                  </div>
                ) : (
                  messages.map((msg, msgIdx) => {
                    const systemText = msg.content.startsWith('system:') ? msg.content.slice(7) : '';
                    if (systemText) {
                      return (
                        <div key={msg.id} className="flex justify-center py-1">
                          <span className="px-3 py-1 rounded-lg bg-[#f8f9fa] border border-[#dee2e6] text-[12px] text-[#495057] shadow-xs">
                            {systemText}
                          </span>
                        </div>
                      );
                    }
                    const isMe =
                      msg.senderId === currentUserId ||
                      msg.senderId === user?.id ||
                      msg.senderId === user?.employeeId ||
                      (portalMode === 'admin' && msg.senderId === ADMIN_USER_ID);
                    const canEditMsg = !teamMode && (isMe || currentUserRole === 'admin');
                    const canDeleteMsg = isMe || currentUserRole === 'admin';
                    const canManage = canEditMsg || canDeleteMsg;
                    const isEditingThis = editingMessageId === msg.id;

                    return (
                      <div
                        key={msg.id}
                        className={`group flex ${isMe ? 'justify-end' : 'justify-start'}`}
                      >
                        {!isMe && activeConversation.type === 'broadcast' && (
                          <span className="sr-only">{msg.senderName}</span>
                        )}

                        {/* Bubble Container with Action Buttons */}
                        <div className="relative group/bubble max-w-[70%]">
                          {/* Hover action menu for Edit & Delete */}
                          {canManage && !isEditingThis && (
                            <div
                              className={`absolute top-1.5 z-10 transition-opacity ${messageMenuId === msg.id
                                  ? 'opacity-100'
                                  : 'opacity-0 group-hover/bubble:opacity-100 focus-within:opacity-100'
                                } ${isMe ? '-left-7' : '-right-7'}`}
                            >
                              <button
                                type="button"
                                onClick={(event) => {
                                  event.stopPropagation();
                                  setMessageMenuId((open) => (open === msg.id ? null : msg.id));
                                }}
                                className="p-1 rounded-full cursor-pointer text-[#6c757d] hover:text-[#212529] hover:bg-white/90 transition-colors"
                                title="Message menu"
                              >
                                <MoreVertical className="w-3.5 h-3.5" />
                              </button>
                              {messageMenuId === msg.id && (
                                <div
                                  className={`absolute top-6 z-30 w-36 rounded-xl border border-[#dee2e6] bg-white py-1 shadow-lg ${isMe ? 'right-0' : 'left-0'}`}
                                  onClick={(event) => event.stopPropagation()}
                                >
                                  {canEditMsg && (
                                  <button
                                    id={`btn-edit-msg-${msg.id}`}
                                    type="button"
                                    onClick={() => {
                                      setMessageMenuId(null);
                                      handleStartEdit(msg);
                                    }}
                                    className="w-full px-3 py-2 text-left text-[13px] text-[#212529] hover:bg-[#f8f9fa] cursor-pointer"
                                  >
                                    Edit
                                  </button>
                                  )}
                                  <button
                                    id={`btn-delete-msg-${msg.id}`}
                                    type="button"
                                    onClick={() => {
                                      setMessageMenuId(null);
                                      setDeletingMessageId(msg.id);
                                    }}
                                    className="w-full px-3 py-2 text-left text-[13px] text-rose-700 hover:bg-rose-50 cursor-pointer"
                                  >
                                    Delete
                                  </button>
                                </div>
                              )}
                            </div>
                          )}

                          {/* Message Bubble */}
                          <div
                            className={`px-3.5 py-2.5 shadow-2xs ${isMe
                              ? 'bg-[#DCFCE7] text-[#111827] border border-[#BBF7D0] rounded-[14px] rounded-tr-xs'
                              : 'bg-white text-[#111827] border border-[#E2EAE5] rounded-[14px] rounded-tl-xs'
                              }`}
                          >
                            {!isMe && activeConversation.id.startsWith('group-') && (
                              <p className="text-[12px] font-semibold text-[#1b4332] leading-tight mb-0.5">
                                {msg.senderName}
                              </p>
                            )}
                            {/* Attachments */}
                            {msg.attachments && msg.attachments.length > 0 && (
                              <div className={msg.content ? 'mb-2 space-y-2' : 'space-y-2'}>
                                {msg.attachments.map((att) => (
                                  <ChatAttachmentCard
                                    key={att.id}
                                    attachment={att}
                                    isMe={isMe}
                                    onPreview={(selected) => setPreviewAttachment(selected)}
                                    onError={(errMsg) =>
                                      showToast({
                                        title: 'Attachment Error',
                                        message: errMsg,
                                        type: 'error',
                                        module: 'chat',
                                      })
                                    }
                                  />
                                ))}
                              </div>
                            )}

                            {/* Content or Edit Input */}
                            {isEditingThis ? (
                              <div className="space-y-2 mt-0.5">
                                <textarea
                                  id={`input-edit-msg-${msg.id}`}
                                  value={editingText}
                                  onChange={(e) => setEditingText(e.target.value)}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter' && !e.shiftKey) {
                                      e.preventDefault();
                                      handleSaveEdit(msg.id);
                                    } else if (e.key === 'Escape') {
                                      setEditingMessageId(null);
                                    }
                                  }}
                                  rows={2}
                                  className="w-full p-2 text-xs rounded-xl border border-slate-300 text-slate-900 bg-white focus:outline-none focus:ring-2 focus:ring-slate-900/20"
                                  autoFocus
                                />
                                <div className="flex items-center justify-end gap-1.5">
                                  <button
                                    id="btn-cancel-edit-msg"
                                    type="button"
                                    onClick={() => setEditingMessageId(null)}
                                    className="px-2 py-1 rounded-md text-[10px] font-semibold bg-slate-200/80 hover:bg-slate-300 text-slate-700 transition-colors"
                                  >
                                    Cancel
                                  </button>
                                  <button
                                    id="btn-save-edit-msg"
                                    type="button"
                                    onClick={() => handleSaveEdit(msg.id)}
                                    className="px-2.5 py-1 rounded-md text-[10px] font-bold bg-white text-slate-900 hover:bg-slate-100 shadow-2xs transition-colors"
                                  >
                                    Save Changes
                                  </button>
                                </div>
                              </div>
                            ) : msg.content ? (
                              <div className="space-y-2">
                                <p
                                  style={{ color: '#111827' }}
                                  className="text-[14px] leading-snug whitespace-pre-wrap break-words pr-1 text-[#111827]"
                                >
                                  {msg.content}
                                </p>
                                {activeConversation.id.startsWith('group-') &&
                                  Boolean(groupIdOf(activeConversation.id)) &&
                                  (msg.content.includes('started a Group Video Call') ||
                                    msg.content.includes('started a Group Voice Call')) && (() => {
                                    const gid = groupIdOf(activeConversation.id);
                                    if (!gid) return null;
                                    const roomId = `group-${gid}`;
                                    const endedAt = leftGroupCalls[roomId] || 0;
                                    const msgTs = msg.timestamp ? new Date(msg.timestamp).getTime() : 0;
                                    const hasLaterCallOrEnd = messages.slice(msgIdx + 1).some((later) => {
                                      const c = String(later?.content || '');
                                      return (
                                        c.includes('ended the Group') ||
                                        c.includes('Call ended.') ||
                                        c.includes('started a Group Video Call') ||
                                        c.includes('started a Group Voice Call')
                                      );
                                    });
                                    const isStaleCall = msgTs > 0 && Date.now() - msgTs > 8 * 60 * 60 * 1000;
                                    const isEndedByEvent = endedAt > 0 && msgTs > 0 && msgTs <= endedAt + 5000;
                                    const isAudio = msg.content.includes('Group Voice Call');
                                    if (hasLaterCallOrEnd || isStaleCall || isEndedByEvent) {
                                      return (
                                        <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 text-slate-500 text-xs font-semibold">
                                          {isAudio ? <Phone className="w-3.5 h-3.5" /> : <Video className="w-3.5 h-3.5" />}
                                          <span>Call ended</span>
                                        </span>
                                      );
                                    }
                                    return (
                                      <button
                                        type="button"
                                        onClick={() => {
                                          window.dispatchEvent(
                                            new CustomEvent('hrms_start_meeting', {
                                              detail: {
                                                roomId,
                                                title: activeOtherInfo.name,
                                                skipLobby: true,
                                                callType: isAudio ? 'audio' : 'video',
                                                groupId: gid,
                                                isCaller: false,
                                                sourceMessageId: msg.id,
                                                messageCreatedAt: msg.timestamp,
                                              },
                                            }),
                                          );
                                        }}
                                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#166534] hover:bg-[#14532D] text-white text-xs font-semibold cursor-pointer transition shadow-2xs"
                                      >
                                        {isAudio ? (
                                          <Phone className="w-3.5 h-3.5" />
                                        ) : (
                                          <Video className="w-3.5 h-3.5" />
                                        )}
                                        <span>{isAudio ? 'Join Voice Call' : 'Join Video Call'}</span>
                                      </button>
                                    );
                                  })()}
                              </div>
                            ) : null}

                            <div
                              style={{ color: '#64748B' }}
                              className="flex items-center justify-end gap-1 -mb-0.5 mt-1 text-[11px] text-[#64748B]"
                            >
                              {msg.isEdited && <span className="italic text-[10px]">edited</span>}
                              <span>{formatTime(msg.timestamp)}</span>
                              {isMe && (
                                <span title={msg.status === 'read' ? 'Read' : msg.status === 'delivered' ? 'Delivered' : 'Sent'}>
                                  {msg.status === 'read' ? (
                                    <CheckCheck className="w-[15px] h-[15px] text-[#2563EB] inline" style={{ color: '#2563EB' }} />
                                  ) : msg.status === 'delivered' ? (
                                    <CheckCheck className="w-[15px] h-[15px] text-[#64748B] inline" />
                                  ) : (
                                    <Check className="w-[14px] h-[14px] text-[#64748B] inline" />
                                  )}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}

                {/* WhatsApp-style animated 3-dot typing bubble */}
                {typingUser && (
                  <div className="flex justify-start animate-in fade-in duration-150">
                    <div className="max-w-[70%] px-3.5 py-2.5 rounded-2xl rounded-tl-sm bg-white border border-[#E2EAE5] shadow-2xs flex flex-col gap-1">
                      {activeConversation.id.startsWith('group-') && (
                        <span className="text-[10.5px] font-semibold text-[#166534] leading-none">
                          {typingUser.split(' ')[0] || typingUser}
                        </span>
                      )}
                      <div className="flex items-center gap-1 py-0.5" aria-label={`${typingUser} is typing`}>
                        <span className="w-2 h-2 rounded-full bg-[#166534]/70 animate-bounce [animation-delay:0ms]" />
                        <span className="w-2 h-2 rounded-full bg-[#166534]/70 animate-bounce [animation-delay:150ms]" />
                        <span className="w-2 h-2 rounded-full bg-[#166534]/70 animate-bounce [animation-delay:300ms]" />
                      </div>
                    </div>
                  </div>
                )}

                <div ref={messagesEndRef} />
              </div>

              {/* Attachment preparation / error status */}
              {isPreparingAttachment && (
                <div className="px-4 py-2 bg-[#f8f9fa] border-t border-[#dee2e6] flex items-center gap-2 text-xs text-[#495057]">
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-[#2d6a4f]" />
                  <span>Preparing attachment...</span>
                </div>
              )}

              {attachmentError && (
                <div className="px-4 py-2 bg-rose-50 border-t border-rose-200 flex items-center justify-between gap-2 text-xs text-rose-700">
                  <div className="flex items-center gap-2 min-w-0">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{attachmentError}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setAttachmentError(null)}
                    className="text-rose-500 hover:text-rose-700 p-0.5 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              {/* Attachment preview if pending */}
              {pendingAttachment && (
                <div className="px-4 py-2.5 bg-[#f8f9fa] border-t border-[#dee2e6] flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    {detectAttachmentKind(pendingAttachment) === 'image' && pendingAttachment.url ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={pendingAttachment.url}
                        alt={pendingAttachment.name}
                        onClick={() => setPreviewAttachment(pendingAttachment)}
                        className="w-11 h-11 rounded-lg object-cover border border-[#ced4da] shrink-0 cursor-pointer"
                      />
                    ) : detectAttachmentKind(pendingAttachment) === 'video' ? (
                      <button
                        type="button"
                        onClick={() => setPreviewAttachment(pendingAttachment)}
                        className="w-9 h-9 rounded-full bg-[#d8f3dc] text-[#1b4332] flex items-center justify-center shrink-0 cursor-pointer"
                        title="Preview video"
                      >
                        <Video className="w-4 h-4" />
                      </button>
                    ) : detectAttachmentKind(pendingAttachment) === 'audio' ? (
                      <div className="w-9 h-9 rounded-full bg-[#d8f3dc] text-[#1b4332] flex items-center justify-center shrink-0">
                        <Mic className="w-4 h-4" />
                      </div>
                    ) : (
                      <div className="w-9 h-9 rounded-full bg-[#d8f3dc] text-[#1b4332] flex items-center justify-center shrink-0">
                        <FileText className="w-4 h-4" />
                      </div>
                    )}

                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-semibold text-[#212529] truncate">
                        {pendingAttachment.name}
                      </p>
                      <p className="text-[11px] text-[#6c757d]">
                        {pendingAttachment.size}
                        {pendingAttachment.duration ? ` • ${formatAudioDuration(pendingAttachment.duration)}` : ''}
                      </p>
                      {detectAttachmentKind(pendingAttachment) === 'audio' && pendingAudioPreviewUrl && (
                        <audio
                          controls
                          src={pendingAudioPreviewUrl}
                          className="mt-1.5 h-8 w-full max-w-xs"
                        />
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    {detectAttachmentKind(pendingAttachment) !== 'audio' && (
                      <button
                        type="button"
                        onClick={() => setPreviewAttachment(pendingAttachment)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-white border border-[#dee2e6] text-[#1b4332] hover:bg-[#d8f3dc] transition-colors cursor-pointer"
                        title="Preview before sending"
                      >
                        <Eye className="w-3 h-3" />
                        <span>Preview</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setPendingAttachment(null)}
                      className="p-1.5 rounded-full text-[#6c757d] hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                      title="Remove attachment"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              )}

              {/* Input Bar */}
              {activeConversation.id.startsWith('direct-') && (() => {
                const targetUserId = activeConversation.id.replace('direct-', '');
                const person = chatPeople.find((p) => p.userId === targetUserId);
                if (!person?.blockedByMe && !person?.blockedMe) return null;
                return (
                  <div className="px-4 py-3 bg-[#F6F8F7] border-t border-[#E2EAE5] flex items-center justify-between gap-3 shrink-0">
                    <div className="flex items-center gap-2 text-xs font-medium text-[#64748B]">
                      <Ban className="w-4 h-4 text-rose-600 shrink-0" />
                      <span>
                        {person.blockedByMe
                          ? `You blocked ${activeOtherInfo.name}. Unblock to send messages.`
                          : `You cannot send messages to ${activeOtherInfo.name}.`}
                      </span>
                    </div>
                    {person.blockedByMe && (
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            await api.unblockDirectUser(targetUserId);
                            setChatPeople((prev) => prev.map((p) => (p.userId === targetUserId ? { ...p, blockedByMe: false } : p)));
                            showToast({ title: 'Chat', message: `${activeOtherInfo.name} unblocked.`, type: 'success', module: 'chat' });
                          } catch (err: any) {
                            showToast({ title: 'Chat', message: err?.message || 'Could not unblock user.', type: 'error', module: 'chat' });
                          }
                        }}
                        className="px-3.5 py-1.5 rounded-xl bg-[#166534] hover:bg-[#14532D] text-white text-xs font-semibold cursor-pointer shrink-0"
                      >
                        Unblock
                      </button>
                    )}
                  </div>
                );
              })()}
              {!(activeConversation.id.startsWith('direct-') && (() => {
                const targetUserId = activeConversation.id.replace('direct-', '');
                const person = chatPeople.find((p) => p.userId === targetUserId);
                return Boolean(person?.blockedByMe || person?.blockedMe);
              })()) && (
              <form
                onSubmit={handleSendMessage}
                autoComplete="off"
                className="px-4 py-3 bg-white border-t border-[#E2EAE5] flex items-center gap-2.5 shrink-0"
              >
                {/* Hidden File Input for Real Attachments */}
                <input
                  ref={fileInputRef}
                  type="file"
                  accept={fileInputAccept}
                  onChange={handleRealFileChange}
                  className="hidden"
                />

                {isRecordingVoice ? (
                  <div className="flex-1 flex items-center justify-between gap-2 px-3.5 py-2 rounded-full bg-[#f8f9fa] border border-[#95d5b2]">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="w-2.5 h-2.5 rounded-full bg-rose-600 animate-pulse shrink-0" />
                      <span className="text-xs font-semibold text-[#1b4332] truncate">
                        Recording voice note
                      </span>
                      <span className="text-xs font-mono font-bold text-[#2d6a4f] tabular-nums">
                        {formatAudioDuration(recordingSeconds)}
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={handleCancelVoiceRecording}
                        className="p-1.5 rounded-full text-[#6c757d] hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                        title="Cancel recording"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleStopVoiceRecording('attach')}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full text-[11px] font-semibold bg-white border border-[#dee2e6] text-[#1b4332] hover:bg-[#d8f3dc] transition-colors cursor-pointer"
                        title="Stop and preview voice note"
                      >
                        <Square className="w-3 h-3 fill-current" />
                        <span>Stop</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleStopVoiceRecording('send')}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-[11px] font-semibold bg-[#2d6a4f] hover:bg-[#1b4332] text-white transition-colors cursor-pointer shadow-xs"
                        title="Send voice note now"
                      >
                        <Send className="w-3 h-3" />
                        <span>Send</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    {/* Attachment Actions (Image, Video/File & Voice) */}
                    <div className="flex items-center gap-0.5 sm:gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleOpenAttachFile('image/*')}
                        disabled={isPreparingAttachment}
                        className="p-2 rounded-full text-[#6c757d] hover:text-[#2d6a4f] hover:bg-[#d8f3dc] transition-colors cursor-pointer disabled:opacity-40"
                        title="Attach Photo"
                      >
                        <ImageIcon className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          handleOpenAttachFile(
                            'video/*,audio/*,.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.csv,.zip',
                          )
                        }
                        disabled={isPreparingAttachment}
                        className="p-2 rounded-full text-[#6c757d] hover:text-[#2d6a4f] hover:bg-[#d8f3dc] transition-colors cursor-pointer disabled:opacity-40"
                        title="Attach Video or File"
                      >
                        <Paperclip className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={handleStartVoiceRecording}
                        disabled={isPreparingAttachment}
                        className="p-2 rounded-full text-[#6c757d] hover:text-[#2d6a4f] hover:bg-[#d8f3dc] transition-colors cursor-pointer disabled:opacity-40"
                        title="Record Voice Note"
                      >
                        <Mic className="w-4 h-4" />
                      </button>
                    </div>

                    {/* Text Input */}
                    <input
                      ref={inputRef}
                      id="input-chat-message"
                      type="text"
                      autoComplete="off"
                      aria-autocomplete="none"
                      value={inputText}
                      onChange={(e) => {
                        const val = e.target.value;
                        setInputText(val);
                        if (activeConversation) {
                          const isTypingNow = val.trim().length > 0;
                          const now = Date.now();
                          const last = lastTypingEmitRef.current;
                          const shouldEmit =
                            last.convId !== activeConversation.id ||
                            last.isTyping !== isTypingNow ||
                            (isTypingNow && now - last.at > 1500);
                          if (shouldEmit) {
                            lastTypingEmitRef.current = {
                              convId: activeConversation.id,
                              at: now,
                              isTyping: isTypingNow,
                            };
                            const directPeerId = staffEmployeeId(activeConversation.id);
                            const gid = groupIdOf(activeConversation.id);
                            if (directPeerId) {
                              emitDirectTyping(directPeerId, isTypingNow);
                            } else if (gid) {
                              emitGroupTyping(gid, isTypingNow);
                            } else {
                              emitChatTyping({
                                conversationId: activeConversation.id,
                                userId: currentUserId,
                                userName: currentUserName,
                                isTyping: isTypingNow,
                              });
                            }
                          }
                        }
                      }}
                      onBlur={() => {
                        if (activeConversation && lastTypingEmitRef.current.isTyping) {
                          lastTypingEmitRef.current = {
                            convId: activeConversation.id,
                            at: Date.now(),
                            isTyping: false,
                          };
                          const directPeerId = staffEmployeeId(activeConversation.id);
                          const gid = groupIdOf(activeConversation.id);
                          if (directPeerId) {
                            emitDirectTyping(directPeerId, false);
                          } else if (gid) {
                            emitGroupTyping(gid, false);
                          }
                        }
                      }}
                      placeholder={pendingAttachment ? 'Add a caption (optional)...' : 'Type a message...'}
                      className="flex-1 min-h-[44px] py-2.5 px-4 text-[14px] rounded-[24px] border border-[#E2EAE5] bg-[#F6F8F7] text-[#111827] placeholder:text-[#64748B] focus:bg-white focus:border-[#166534] focus:outline-none transition-all"
                    />

                    <button
                      id="btn-send-chat-message"
                      type="submit"
                      disabled={isPreparingAttachment || (!inputText.trim() && !pendingAttachment)}
                      className="w-11 h-11 rounded-full bg-[#166534] hover:bg-[#14532D] text-white flex items-center justify-center transition-colors disabled:opacity-40 disabled:cursor-not-allowed shrink-0 cursor-pointer shadow-xs"
                      title="Send"
                    >
                      <Send className="w-4 h-4" />
                    </button>
                  </>
                )}
              </form>
              )}
            </>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center p-8 text-center text-slate-400 space-y-3">
              <div className="w-12 h-12 rounded-2xl text-slate-400 border border-slate-200 flex items-center justify-center">
                <MessageSquare className="w-6 h-6 stroke-1" />
              </div>
              <h3 className="text-sm font-bold text-slate-900">Select a conversation</h3>
              <p className="text-xs text-slate-500 max-w-sm">
                Choose an employee from the roster on the left to start direct messaging or join the general channel.
              </p>
            </div>
          )}
        </div>

        {/* Delete Message In-App Confirmation Modal */}
        {deletingMessageId && (
          <div
            id="delete-message-modal"
            onClick={(e) => {
              if (e.target === e.currentTarget) setDeletingMessageId(null);
            }}
            className="fixed inset-0 z-[100] flex items-center justify-center p-3 sm:p-4 bg-slate-900/15 animate-in fade-in duration-200 cursor-pointer"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="bg-white rounded-2xl sm:rounded-3xl max-w-sm w-full shadow-2xl border border-slate-200/80 overflow-hidden cursor-default transition-all my-auto max-h-[90vh] flex flex-col"
            >
              <div className="p-4 sm:p-5 border-b border-slate-100 flex items-center justify-between gap-3 shrink-0 bg-white">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-xl text-rose-600 border border-rose-200 flex items-center justify-center shrink-0">
                    <Trash2 className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-base sm:text-lg font-bold text-slate-900 truncate">Delete Message?</h3>
                    <p className="text-xs text-slate-500 mt-0.5">Remove from conversation</p>
                  </div>
                </div>
                <button
                  onClick={() => setDeletingMessageId(null)}
                  className="p-2 rounded-xl text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer shrink-0"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="p-4 sm:p-6 overflow-y-auto text-xs sm:text-sm text-slate-600 leading-relaxed flex-1">
                Are you sure you want to permanently delete this message for everyone in this conversation?
              </div>

              <div className="p-4 bg-slate-50/80 border-t border-slate-100 flex items-center justify-end gap-2.5 shrink-0">
                <button
                  id="btn-cancel-delete-msg"
                  type="button"
                  onClick={() => setDeletingMessageId(null)}
                  className="px-4 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-semibold text-xs sm:text-sm transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  id="btn-confirm-delete-msg"
                  type="button"
                  onClick={handleConfirmDelete}
                  className="px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 active:scale-95 text-white font-bold text-xs sm:text-sm shadow-xs transition-all cursor-pointer"
                >
                  Delete Message
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Custom Confirmation Modal */}
        {customConfirmAction && (
          <div
            id="custom-confirm-chat-modal"
            onClick={(e) => {
              if (e.target === e.currentTarget) setCustomConfirmAction(null);
            }}
            className="fixed inset-0 z-[100] flex items-center justify-center p-3 sm:p-4 bg-slate-900/15 animate-in fade-in duration-200 cursor-pointer"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="bg-white rounded-2xl sm:rounded-3xl max-w-sm w-full shadow-2xl border border-slate-200/80 overflow-hidden cursor-default transition-all my-auto max-h-[90vh] flex flex-col"
            >
              <div className="p-4 sm:p-5 border-b border-slate-100 flex items-center justify-between gap-3 shrink-0 bg-white">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-xl text-amber-600 border border-amber-200 flex items-center justify-center shrink-0">
                    <Trash2 className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-base sm:text-lg font-bold text-slate-900 truncate">{customConfirmAction.title}</h3>
                    <p className="text-xs text-slate-500 mt-0.5">Action confirmation</p>
                  </div>
                </div>
                <button
                  onClick={() => setCustomConfirmAction(null)}
                  className="p-2 rounded-xl text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer shrink-0"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="p-4 sm:p-6 overflow-y-auto text-xs sm:text-sm text-slate-600 leading-relaxed flex-1">
                {customConfirmAction.message}
              </div>

              <div className="p-4 bg-slate-50/80 border-t border-slate-100 flex items-center justify-end gap-2.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setCustomConfirmAction(null)}
                  className="px-4 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-semibold text-xs sm:text-sm transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={customConfirmAction.onConfirm}
                  className="px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 active:scale-95 text-white font-bold text-xs sm:text-sm shadow-xs transition-all cursor-pointer"
                >
                  Confirm
                </button>
              </div>
            </div>
          </div>
        )}
        {/* Attachment Lightbox / Document & PDF Preview Modal */}
        {groupOpen && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-slate-900/15" onClick={() => setGroupOpen(false)}>
            <div className="bg-white rounded-2xl max-w-md w-full shadow-2xl border border-slate-200" onClick={(event) => event.stopPropagation()}>
              <div className="p-4 border-b border-slate-100 flex items-center justify-between">
                <h3 className="text-base font-bold text-slate-900">{groupAdding ? 'Add member' : 'New group'}</h3>
                <button type="button" onClick={() => setGroupOpen(false)} className="p-2 text-slate-400 cursor-pointer"><X className="w-4 h-4" /></button>
              </div>
              <div className="p-4 space-y-3 max-h-[60vh] overflow-y-auto">
                {groupAdding ? null : (
                  <div className="flex items-center gap-3">
                    <label className="relative w-12 h-12 rounded-full bg-[#d8f3dc] text-[#1b4332] border border-[#95d5b2] flex items-center justify-center cursor-pointer shrink-0 overflow-hidden" title="Add group photo">
                      {groupPhotoPreview ? (
                        <img src={groupPhotoPreview} alt="Group preview" className="w-full h-full object-cover" />
                      ) : (
                        <Camera className="w-5 h-5" />
                      )}
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(event) => {
                          const file = event.target.files?.[0] || null;
                          setGroupPhotoFile(file);
                          setGroupPhotoPreview(file ? URL.createObjectURL(file) : '');
                        }}
                      />
                    </label>
                    <input
                      value={groupName}
                      onChange={(event) => setGroupName(event.target.value)}
                      placeholder="Group name"
                      className="flex-1 px-3 py-2 rounded-xl border border-slate-200 text-sm"
                    />
                  </div>
                )}
                {chatPeople.map((person) => (
                  <label key={person.userId} className="flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={person.role === 'ADMIN' || groupMemberIds.includes(person.userId)}
                      disabled={person.role === 'ADMIN'}
                      onChange={() => setGroupMemberIds((prev) => prev.includes(person.userId) ? prev.filter((id) => id !== person.userId) : [...prev, person.userId])}
                    />
                    <span>{person.name}</span>
                    <span className="text-[11px] text-slate-400">{person.role === 'ADMIN' ? 'Admin · always added' : roleLabel(person.role)}</span>
                  </label>
                ))}
              </div>
              <div className="p-4 border-t border-slate-100 flex justify-end">
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      if (groupAdding && activeConversation) {
                        const groupId = groupIdOf(activeConversation.id);
                        for (const userId of groupMemberIds) await api.addChatGroupMember(groupId, userId);
                        const members = await api.listChatGroupMembers(groupId);
                        setGroupMemberRows(Array.isArray(members?.data) ? members.data : []);
                        showToast({ title: 'Group', message: 'Members added.', type: 'success', module: 'chat' });
                      } else {
                        const created = await api.createChatGroup({ name: groupName, memberIds: groupMemberIds, photo: groupPhotoFile });
                        if (created?.id) setActiveConversationId(`group-${created.id}`);
                        setGroupPhotoFile(null);
                        setGroupPhotoPreview('');
                        showToast({ title: 'Group', message: 'Group created.', type: 'success', module: 'chat' });
                      }
                      setGroupOpen(false);
                      const [peopleRes, groupRes] = await Promise.all([api.listDirectChats(), api.listChatGroups()]);
                      const people = Array.isArray(peopleRes?.data) ? peopleRes.data : [];
                      const groups = Array.isArray(groupRes?.data) ? groupRes.data : [];
                      setChatPeople(people);
                      setConversations([...groups.map(toGroupConversation), ...people.map(toDirectConversation)]);
                    } catch (err: any) {
                      showToast({ title: 'Group', message: err?.message || 'Could not save the group.', type: 'error', module: 'chat' });
                    }
                  }}
                  className="px-4 py-2 rounded-xl bg-[#2d6a4f] text-white text-sm font-semibold cursor-pointer"
                >
                  Save
                </button>
              </div>
            </div>
          </div>
        )}
        <AvatarCropModal
          file={pendingGroupCropFile}
          busy={groupPhotoUpdating}
          onCancel={() => setPendingGroupCropFile(null)}
          onConfirm={async (croppedFile) => {
            if (!activeConversation) return;
            setGroupPhotoUpdating(true);
            try {
              await api.updateChatGroup(groupIdOf(activeConversation.id), { photo: croppedFile });
              const groupRes = await api.listChatGroups();
              const groups = Array.isArray(groupRes?.data) ? groupRes.data : [];
              setConversations((prev) => [
                ...groups.map(toGroupConversation),
                ...prev.filter((conv) => !conv.id.startsWith('group-')),
              ]);
              setPendingGroupCropFile(null);
              showToast({ title: 'Group', message: 'Group photo updated.', type: 'success', module: 'chat' });
            } catch (err: any) {
              showToast({ title: 'Group', message: err?.message || 'Could not update group photo.', type: 'error', module: 'chat' });
            } finally {
              setGroupPhotoUpdating(false);
            }
          }}
        />
        <ChatAttachmentPreviewModal
          attachment={previewAttachment}
          onClose={() => setPreviewAttachment(null)}
          onError={(errMsg) =>
            showToast({
              title: 'Download Error',
              message: errMsg,
              type: 'error',
              module: 'chat',
            })
          }
        />
      </div>
    </div>
  );
};
