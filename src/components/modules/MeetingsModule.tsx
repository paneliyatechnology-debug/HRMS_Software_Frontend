'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Video,
  CalendarPlus,
  CalendarDays,
  Clock,
  Radio,
  Check,
  X,
  Link as LinkIcon,
  ChevronDown,
  Users,
  Copy,
  RefreshCw,
  Edit2,
  Ban,
  PhoneOff,
  ShieldCheck,
  UserCheck,
  UserX,
  Repeat,
} from 'lucide-react';
import { api } from '../../lib/api';
import { useAuth } from '../../context/AuthContext';
import { useSocket } from '../../context/SocketContext';
import { Employee } from '../../types/hrms';
import { getSharpAvatarUrl } from '../../lib/imageUtils';
import { ThemedDateInput, ThemedSelect } from '../common/ThemedControls';
import { ConfirmDialog } from '../common/ConfirmDialog';

const MEETING_TIME_SLOTS = Array.from({ length: 24 * 4 }, (_, idx) => {
  const totalMins = idx * 15;
  const hh24 = Math.floor(totalMins / 60);
  const mm = totalMins % 60;
  const value = `${String(hh24).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
  const period = hh24 >= 12 ? 'PM' : 'AM';
  const hh12 = hh24 % 12 === 0 ? 12 : hh24 % 12;
  const label = `${String(hh12).padStart(2, '0')}:${String(mm).padStart(2, '0')} ${period}`;
  return { value, label };
});

interface MeetingItem {
  id: string;
  meetingCode: string;
  title: string;
  description: string | null;
  meetingType: 'INSTANT' | 'SCHEDULED' | 'RECURRING';
  scheduledStartAt: string;
  scheduledEndAt: string;
  effectiveStartAt?: string;
  effectiveEndAt?: string;
  timezone: string;
  hostId: string;
  hostName?: string;
  participants: string[];
  status: string;
  effectiveStatus: string;
  canEnterWaitingRoom: boolean;
  canEnterVideoRoom: boolean;
  secondsUntilStart: number;
  secondsUntilEnd: number;
  isHost: boolean;
  earlyJoinMinutes: number;
  requireApproval: boolean;
  recurrenceRule?: { frequency: string; interval?: number; count?: number; until?: string } | null;
}

const CARD_ICON_THEMES = [
  'bg-[#E5F5EB] text-[#166534]',
  'bg-[#E0F2FE] text-[#0369A1]',
  'bg-[#F3E8FF] text-[#7E22CE]',
];

function formatCountdown(totalSec: number): string {
  if (totalSec <= 0) return 'Starting now';
  const d = Math.floor(totalSec / 86400);
  const h = Math.floor((totalSec % 86400) / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  if (d > 0) return `${d}d ${h}h ${m}m`;
  if (h > 0) return `${h}h ${m}m ${s}s`;
  return `${m}m ${String(s).padStart(2, '0')}s`;
}

function formatDateLabel(iso: string, tz: string): string {
  try {
    return new Intl.DateTimeFormat('en-IN', {
      timeZone: tz || 'Asia/Kolkata',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    }).format(new Date(iso));
  } catch {
    return new Date(iso).toLocaleDateString();
  }
}

function formatTimeRange(startIso: string, endIso: string, tz: string): string {
  try {
    const fmt = new Intl.DateTimeFormat('en-US', {
      timeZone: tz || 'Asia/Kolkata',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    });
    return `${fmt.format(new Date(startIso))} - ${fmt.format(new Date(endIso))}`;
  } catch {
    return '';
  }
}

const STATUS_BADGE: Record<string, string> = {
  LIVE: 'bg-[#E5F5EB] text-[#166534] border-[#CBEAD8]',
  WAITING: 'bg-amber-50 text-amber-700 border-amber-200',
  SCHEDULED: 'bg-[#E0F2FE] text-[#0369A1] border-sky-200',
  COMPLETED: 'bg-slate-100 text-slate-700 border-slate-200',
  EXPIRED: 'bg-rose-50 text-rose-700 border-rose-200',
  CANCELLED: 'bg-slate-100 text-slate-500 border-slate-200',
};

export const MeetingsModule: React.FC = () => {
  const { user } = useAuth();
  const { socket, showToast } = useSocket();

  const [meetings, setMeetings] = useState<MeetingItem[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [loading, setLoading] = useState(true);

  const [activeTab, setActiveTab] = useState<'UPCOMING' | 'LIVE' | 'COMPLETED' | 'CANCELLED'>('UPCOMING');
  const [typeFilter, setTypeFilter] = useState<'ALL' | 'INSTANT' | 'SCHEDULED' | 'RECURRING'>('ALL');
  const [newMenuOpen, setNewMenuOpen] = useState(false);
  const newMenuRef = useRef<HTMLDivElement | null>(null);
  const [meetingConfirm, setMeetingConfirm] = useState<{
    title: string;
    message: string;
    confirmLabel: string;
    onConfirm: () => Promise<void>;
  } | null>(null);
  const [meetingConfirmBusy, setMeetingConfirmBusy] = useState(false);

  const [joinCodeInput, setJoinCodeInput] = useState('');
  const [joinError, setJoinError] = useState<string | null>(null);
  const [joiningCode, setJoiningCode] = useState(false);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const [nowTick, setNowTick] = useState(Date.now());

  // Create / Reschedule Modal
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingMeeting, setEditingMeeting] = useState<MeetingItem | null>(null);
  const [formType, setFormType] = useState<'INSTANT' | 'SCHEDULED' | 'RECURRING'>('SCHEDULED');
  const [formTitle, setFormTitle] = useState('');
  const [formDesc, setFormDesc] = useState('');
  const [formDate, setFormDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [formStartTime, setFormStartTime] = useState('11:00');
  const [formEndTime, setFormEndTime] = useState('12:00');
  const [formDuration, setFormDuration] = useState(60);
  const [formTimezone, setFormTimezone] = useState('Asia/Kolkata');
  const [formEarlyJoin, setFormEarlyJoin] = useState(5);
  const [formRequireApproval, setFormRequireApproval] = useState(false);
  const [formFrequency, setFormFrequency] = useState<'DAILY' | 'WEEKLY' | 'MONTHLY' | 'CUSTOM'>('WEEKLY');
  const [formInterval, setFormInterval] = useState(1);
  const [formParticipants, setFormParticipants] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);

  // Details & Attendance Modal
  const [detailData, setDetailData] = useState<any | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);

  const showToastRef = useRef(showToast);
  showToastRef.current = showToast;

  const loadMeetings = useCallback(async () => {
    setLoading(true);
    try {
      const [mRes, empRes] = await Promise.all([
        api.getMeetings(),
        api.getEmployees().catch(() => []),
      ]);
      setMeetings(Array.isArray(mRes?.meetings) ? mRes.meetings : []);
      if (Array.isArray(empRes)) setEmployees(empRes);
    } catch (err: any) {
      showToastRef.current({
        title: 'Meetings',
        message: err?.response?.data?.message || err?.message || 'Could not load meetings.',
        type: 'error',
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadMeetings();
  }, [loadMeetings]);

  useEffect(() => {
    const t = window.setInterval(() => setNowTick(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, []);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (newMenuRef.current && !newMenuRef.current.contains(e.target as Node)) {
        setNewMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  useEffect(() => {
    if (!socket) return;
    const onCompanyData = (payload: { scope?: string }) => {
      if (payload?.scope === 'meetings') void loadMeetings();
    };
    socket.on('company_data', onCompanyData);
    return () => {
      socket.off('company_data', onCompanyData);
    };
  }, [socket, loadMeetings]);

  const upcomingCount = useMemo(
    () => meetings.filter((m) => m.effectiveStatus === 'SCHEDULED' || m.effectiveStatus === 'WAITING').length,
    [meetings],
  );
  const liveCount = useMemo(
    () => meetings.filter((m) => m.effectiveStatus === 'LIVE').length,
    [meetings],
  );

  const filteredMeetings = useMemo(() => {
    return meetings.filter((m) => {
      const matchesTab =
        activeTab === 'UPCOMING'
          ? m.effectiveStatus === 'SCHEDULED' || m.effectiveStatus === 'WAITING'
          : activeTab === 'LIVE'
            ? m.effectiveStatus === 'LIVE'
            : activeTab === 'COMPLETED'
              ? m.effectiveStatus === 'COMPLETED' || m.effectiveStatus === 'EXPIRED'
              : m.effectiveStatus === 'CANCELLED';

      const matchesType = typeFilter === 'ALL' || m.meetingType === typeFilter;
      return matchesTab && matchesType;
    });
  }, [meetings, activeTab, typeFilter]);

  const copyMeetingLink = (code: string) => {
    const url = `${window.location.origin}/meeting/${code}`;
    void navigator.clipboard?.writeText(url);
    setCopiedCode(code);
    showToast({ title: 'Link Copied', message: url, type: 'success' });
    setTimeout(() => setCopiedCode((p) => (p === code ? null : p)), 2000);
  };

  const handleJoinMeeting = async (codeOrId: string, fromCodeInput = false) => {
    const raw = codeOrId.trim();
    const cleanCode = raw.includes('/meeting/') ? raw.split('/meeting/').pop()?.split('?')[0] || raw : raw;
    if (!cleanCode) return;

    if (fromCodeInput) {
      setJoinError(null);
      setJoiningCode(true);
    }

    try {
      const res = await api.joinMeeting(cleanCode);
      if (res?.admitted && res?.meetingToken) {
        if (fromCodeInput) setJoinCodeInput('');
        window.dispatchEvent(
          new CustomEvent('hrms_start_meeting', {
            detail: {
              roomId: res.access?.meeting?.meetingCode || cleanCode,
              title: res.access?.meeting?.title || 'Meeting',
              meetingToken: res.meetingToken,
              meetingId: res.access?.meeting?.id,
              isHost: res.access?.isHost,
              scheduledEndAt: res.access?.scheduledEndAt,
            },
          }),
        );
      } else {
        window.location.href = `/meeting/${encodeURIComponent(cleanCode)}`;
      }
    } catch (err: any) {
      const msg = err?.response?.data?.message || err?.message || 'Unable to join meeting.';
      if (fromCodeInput) {
        setJoinError(msg);
      } else {
        showToast({ title: 'Meeting Access', message: msg, type: 'error' });
      }
    } finally {
      if (fromCodeInput) setJoiningCode(false);
    }
  };

  const handleStartInstantNow = async () => {
    setNewMenuOpen(false);
    try {
      const res = await api.createMeeting({
        meetingType: 'INSTANT',
        title: 'Instant Team Meeting',
        durationMinutes: 60,
        timezone: formTimezone,
      });
      const created = res?.meeting;
      await loadMeetings();
      if (created?.meetingCode) {
        await handleJoinMeeting(created.meetingCode);
      }
    } catch (err: any) {
      showToast({
        title: 'Meeting Error',
        message: err?.response?.data?.message || err?.message || 'Could not start instant meeting.',
        type: 'error',
      });
    }
  };

  const openCreateModal = (type: 'INSTANT' | 'SCHEDULED' | 'RECURRING' = 'SCHEDULED') => {
    setNewMenuOpen(false);
    setEditingMeeting(null);
    setFormType(type);
    setFormTitle('');
    setFormDesc('');
    setFormDate(new Date().toISOString().slice(0, 10));
    setFormStartTime('11:00');
    setFormEndTime('12:00');
    setFormDuration(60);
    setFormTimezone('Asia/Kolkata');
    setFormEarlyJoin(5);
    setFormRequireApproval(false);
    setFormParticipants([]);
    setIsModalOpen(true);
  };

  const openRescheduleModal = (m: MeetingItem) => {
    setEditingMeeting(m);
    setFormType(m.meetingType);
    setFormTitle(m.title);
    setFormDesc(m.description || '');
    const start = new Date(m.effectiveStartAt || m.scheduledStartAt);
    const end = new Date(m.effectiveEndAt || m.scheduledEndAt);
    setFormDate(start.toISOString().slice(0, 10));
    setFormStartTime(start.toISOString().slice(11, 16));
    setFormEndTime(end.toISOString().slice(11, 16));
    setFormTimezone(m.timezone || 'Asia/Kolkata');
    setFormEarlyJoin(m.earlyJoinMinutes ?? 5);
    setFormRequireApproval(Boolean(m.requireApproval));
    setFormParticipants(m.participants || []);
    setIsModalOpen(true);
  };

  const handleSubmitForm = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      if (editingMeeting) {
        await api.updateMeeting(editingMeeting.id, {
          title: formTitle.trim() || editingMeeting.title,
          description: formDesc.trim(),
          date: formDate,
          startTime: formStartTime,
          endTime: formEndTime,
          timezone: formTimezone,
          earlyJoinMinutes: formEarlyJoin,
          requireApproval: formRequireApproval,
          participants: formParticipants,
        });
        showToast({
          title: 'Meeting Updated',
          message: 'Scheduled time updated while preserving your existing meeting link.',
          type: 'success',
        });
        setIsModalOpen(false);
        await loadMeetings();
      } else {
        const res = await api.createMeeting({
          meetingType: formType,
          title: formTitle.trim() || (formType === 'INSTANT' ? 'Instant Team Meeting' : 'Scheduled Meeting'),
          description: formDesc.trim() || undefined,
          date: formType !== 'INSTANT' ? formDate : undefined,
          startTime: formType !== 'INSTANT' ? formStartTime : undefined,
          endTime: formType !== 'INSTANT' ? formEndTime : undefined,
          durationMinutes: formType === 'INSTANT' ? formDuration : undefined,
          timezone: formTimezone,
          earlyJoinMinutes: formEarlyJoin,
          requireApproval: formRequireApproval,
          participants: formParticipants,
          recurrenceRule:
            formType === 'RECURRING'
              ? { frequency: formFrequency, interval: formInterval }
              : undefined,
        });
        const created = res?.meeting;
        setIsModalOpen(false);
        await loadMeetings();
        if (formType === 'INSTANT' && created?.meetingCode) {
          await handleJoinMeeting(created.meetingCode);
        } else if (created?.meetingCode) {
          showToast({
            title: 'Meeting Scheduled',
            message: `Unique link created: /meeting/${created.meetingCode}`,
            type: 'success',
          });
        }
      }
    } catch (err: any) {
      showToast({
        title: 'Meeting Error',
        message: err?.response?.data?.message || err?.message || 'Could not save meeting.',
        type: 'error',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const openDetailsModal = async (code: string) => {
    setLoadingDetail(true);
    try {
      const res = await api.getMeetingDetails(code);
      setDetailData(res);
    } catch (err: any) {
      showToast({
        title: 'Error',
        message: err?.response?.data?.message || err?.message || 'Could not load meeting details.',
        type: 'error',
      });
    } finally {
      setLoadingDetail(false);
    }
  };

  const resolveParticipantAvatars = (participantIds: string[], hostId: string) => {
    const ids = Array.from(new Set([hostId, ...(participantIds || [])].filter(Boolean)));
    const matched = ids.map((idOrEmail) => {
      const emp = employees.find(
        (e) => e.id === idOrEmail || (e.email && e.email.toLowerCase() === idOrEmail.toLowerCase()),
      );
      if (emp) {
        const name = `${emp.firstName || ''} ${emp.lastName || ''}`.trim() || emp.email || 'Staff';
        return {
          key: emp.id,
          name,
          avatarUrl: emp.avatarUrl || '',
          initials: name
            .split(' ')
            .map((p) => p[0])
            .join('')
            .slice(0, 2)
            .toUpperCase(),
        };
      }
      return {
        key: idOrEmail,
        name: idOrEmail,
        avatarUrl: '',
        initials: idOrEmail.slice(0, 2).toUpperCase(),
      };
    });
    return matched;
  };

  const tabHeadingMap: Record<typeof activeTab, string> = {
    UPCOMING: 'Upcoming Meetings',
    LIVE: 'Live Meetings',
    COMPLETED: 'Completed & Expired Meetings',
    CANCELLED: 'Cancelled Meetings',
  };

  return (
    <div className="min-h-[calc(100dvh-64px)] w-full bg-white flex flex-col select-none animate-in fade-in">
      {/* 2. Two-Column Flat Layout */}
      <div className="flex-1 grid grid-cols-1 lg:grid-cols-10 bg-white">
        {/* Left Section (30%) */}
        <div className="lg:col-span-3 p-4 sm:p-6 lg:border-r border-[#E2EAE5] space-y-5">
          {/* 3. Meeting Actions */}
          <div className="space-y-4">
            <img
              src="/images/meetings/team-meeting-illustration.jpg"
              alt="Video Meeting"
              className="w-full max-w-[340px] h-auto object-contain mx-auto rounded-2xl select-none pointer-events-none"
            />

            <div className="space-y-2.5">
              <div className="relative" ref={newMenuRef}>
                <button
                  type="button"
                  onClick={() => setNewMenuOpen((o) => !o)}
                  className="w-full h-[44px] px-4 rounded-[12px] bg-[#166534] hover:bg-[#14532D] text-white text-xs font-semibold flex items-center justify-between transition-colors cursor-pointer"
                >
                  <span className="inline-flex items-center gap-2">
                    <Video className="w-4 h-4" />
                    <span>New Meeting</span>
                  </span>
                  <ChevronDown className="w-4 h-4" />
                </button>

                {newMenuOpen && (
                  <div className="absolute left-0 right-0 mt-2 rounded-[14px] bg-white border border-[#E2E8E5] shadow-lg p-1.5 z-30 space-y-0.5 text-xs">
                    <button
                      type="button"
                      onClick={handleStartInstantNow}
                      className="w-full text-left px-3 py-2.5 rounded-[10px] hover:bg-[#E5F5EB] hover:text-[#166534] text-[#111827] font-medium flex items-center gap-2 cursor-pointer"
                    >
                      <Video className="w-4 h-4 text-[#166534]" />
                      <span>Start an instant meeting</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => openCreateModal('SCHEDULED')}
                      className="w-full text-left px-3 py-2.5 rounded-[10px] hover:bg-[#E5F5EB] hover:text-[#166534] text-[#111827] font-medium flex items-center gap-2 cursor-pointer"
                    >
                      <LinkIcon className="w-4 h-4 text-[#166534]" />
                      <span>Create a meeting for later</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => openCreateModal('SCHEDULED')}
                      className="w-full text-left px-3 py-2.5 rounded-[10px] hover:bg-[#E5F5EB] hover:text-[#166534] text-[#111827] font-medium flex items-center gap-2 cursor-pointer"
                    >
                      <CalendarPlus className="w-4 h-4 text-[#166534]" />
                      <span>Schedule a meeting</span>
                    </button>
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={() => openCreateModal('SCHEDULED')}
                className="w-full h-[44px] px-4 rounded-[12px] border border-[#E2E8E5] bg-white hover:bg-[#F6F8F7] text-[#111827] text-xs font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <CalendarPlus className="w-4 h-4 text-[#166534]" />
                <span>Schedule a Meeting</span>
              </button>
            </div>
          </div>

          {/* 4. Join With a Code Card */}
          <div className="bg-white rounded-[20px] border border-[#E2E8E5] p-5 shadow-2xs space-y-3">
            <h2 className="text-sm font-bold text-[#111827]">Join with a code</h2>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleJoinMeeting(joinCodeInput, true);
              }}
              className="flex items-center gap-2"
            >
              <input
                type="text"
                value={joinCodeInput}
                onChange={(e) => {
                  setJoinCodeInput(e.target.value);
                  if (joinError) setJoinError(null);
                }}
                placeholder="Enter meeting code"
                className="flex-1 min-w-0 h-[44px] px-3.5 rounded-[12px] border border-[#E2E8E5] bg-[#F6F8F7] focus:bg-white text-xs text-[#111827] placeholder-[#64748B] focus:outline-none focus:border-[#166534]"
              />
              <button
                type="submit"
                disabled={!joinCodeInput.trim() || joiningCode}
                className="h-[44px] px-4 rounded-[12px] bg-[#166534] hover:bg-[#14532D] disabled:opacity-45 text-white text-xs font-semibold cursor-pointer shrink-0 transition-colors"
              >
                {joiningCode ? '...' : 'Join'}
              </button>
            </form>
            {joinError && (
              <p className="text-xs text-rose-600 font-medium">{joinError}</p>
            )}
          </div>
        </div>

        {/* Right Section (70%) - 5. Meetings Dashboard */}
        <div className="lg:col-span-7 p-4 sm:p-6 bg-white space-y-4 border-t lg:border-t-0 border-[#E2EAE5]">
          {/* Status Tabs */}
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#EEF2F0]">
            <div className="grid grid-cols-4 sm:flex sm:flex-wrap items-center gap-1.5 sm:gap-2 w-full sm:w-auto">
              <button
                type="button"
                onClick={() => setActiveTab('UPCOMING')}
                className={`h-[36px] sm:h-[40px] px-1.5 sm:px-4 rounded-[10px] sm:rounded-[12px] text-[11px] sm:text-xs font-semibold inline-flex items-center justify-center gap-1 sm:gap-2 transition-colors cursor-pointer whitespace-nowrap min-w-0 ${
                  activeTab === 'UPCOMING'
                    ? 'bg-[#E5F5EB] text-[#166534]'
                    : 'bg-[#F6F8F7] text-[#64748B] hover:text-[#111827]'
                }`}
              >
                <span className="truncate">Upcoming</span>
                <span className="px-1.5 py-0.5 rounded-full bg-white text-[10px] sm:text-[11px] font-bold text-[#166534] shrink-0">
                  {upcomingCount}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('LIVE')}
                className={`h-[36px] sm:h-[40px] px-1.5 sm:px-4 rounded-[10px] sm:rounded-[12px] text-[11px] sm:text-xs font-semibold inline-flex items-center justify-center gap-1 sm:gap-2 transition-colors cursor-pointer whitespace-nowrap min-w-0 ${
                  activeTab === 'LIVE'
                    ? 'bg-[#E5F5EB] text-[#166534]'
                    : 'bg-[#F6F8F7] text-[#64748B] hover:text-[#111827]'
                }`}
              >
                {liveCount > 0 && <span className="w-2 h-2 rounded-full bg-rose-500 shrink-0" />}
                <Radio className="w-3.5 h-3.5 hidden sm:inline-block shrink-0" />
                <span className="truncate">Live</span>
                <span className="px-1.5 py-0.5 rounded-full bg-white text-[10px] sm:text-[11px] font-bold text-[#166534] shrink-0">
                  {liveCount}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('COMPLETED')}
                className={`h-[36px] sm:h-[40px] px-1.5 sm:px-4 rounded-[10px] sm:rounded-[12px] text-[11px] sm:text-xs font-semibold inline-flex items-center justify-center gap-1 sm:gap-1.5 transition-colors cursor-pointer whitespace-nowrap min-w-0 ${
                  activeTab === 'COMPLETED'
                    ? 'bg-[#E5F5EB] text-[#166534]'
                    : 'bg-[#F6F8F7] text-[#64748B] hover:text-[#111827]'
                }`}
              >
                <Check className="w-3.5 h-3.5 hidden sm:inline-block shrink-0" />
                <span className="truncate">Completed</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('CANCELLED')}
                className={`h-[36px] sm:h-[40px] px-1.5 sm:px-4 rounded-[10px] sm:rounded-[12px] text-[11px] sm:text-xs font-semibold inline-flex items-center justify-center gap-1 sm:gap-1.5 transition-colors cursor-pointer whitespace-nowrap min-w-0 ${
                  activeTab === 'CANCELLED'
                    ? 'bg-[#E5F5EB] text-[#166534]'
                    : 'bg-[#F6F8F7] text-[#64748B] hover:text-[#111827]'
                }`}
              >
                <X className="w-3.5 h-3.5 hidden sm:inline-block shrink-0" />
                <span className="truncate">Cancelled</span>
              </button>
            </div>
          </div>

          {/* Section Title & Filter Dropdown */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-base font-bold text-[#111827]">{tabHeadingMap[activeTab]}</h2>

            <div className="inline-flex items-center gap-2">
              <ThemedSelect
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value as any)}
                className="h-[38px] px-3.5 rounded-xl border border-[#E2E8E5] bg-white text-xs font-semibold text-[#111827] hover:border-[#166534]/40 cursor-pointer"
              >
                <option value="ALL">All Meetings</option>
                <option value="INSTANT">Instant</option>
                <option value="SCHEDULED">Scheduled</option>
                <option value="RECURRING">Recurring</option>
              </ThemedSelect>
            </div>
          </div>

          {/* 6. Meeting Cards */}
          <div className="space-y-3 lg:max-h-[calc(100dvh-310px)] lg:overflow-y-auto lg:pr-1 [scrollbar-width:thin]">
            {loading && meetings.length === 0 ? (
              <div className="py-12 text-center text-xs text-[#64748B]">Loading meetings...</div>
            ) : filteredMeetings.length === 0 ? (
              <div className="py-12 text-center space-y-2 border border-dashed border-[#E2E8E5] rounded-[16px]">
                <div className="w-11 h-11 rounded-2xl border border-[#CBEAD8] text-[#166534] flex items-center justify-center mx-auto">
                  <Video className="w-5 h-5" />
                </div>
                <p className="text-sm font-bold text-[#111827]">No {tabHeadingMap[activeTab]}</p>
                <p className="text-xs text-[#64748B]">
                  Use New Meeting or Schedule a Meeting on the left to get started.
                </p>
              </div>
            ) : (
              filteredMeetings.map((m, idx) => {
                const startIso = m.effectiveStartAt || m.scheduledStartAt;
                const endIso = m.effectiveEndAt || m.scheduledEndAt;
                const startMs = new Date(startIso).getTime();
                const secUntilStart = Math.max(0, Math.ceil((startMs - nowTick) / 1000));
                const isLockedClosed = ['EXPIRED', 'CANCELLED', 'COMPLETED'].includes(m.effectiveStatus);
                const statusStyle = STATUS_BADGE[m.effectiveStatus] || STATUS_BADGE.SCHEDULED;
                const iconTheme = CARD_ICON_THEMES[idx % CARD_ICON_THEMES.length];
                const avatars = resolveParticipantAvatars(m.participants, m.hostId);
                const visibleAvatars = avatars.slice(0, 4);
                const extraCount = Math.max(0, avatars.length - visibleAvatars.length);

                return (
                  <div
                    key={m.id}
                    className="rounded-[16px] border border-[#E2E8E5] bg-white p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:border-[#CBEAD8] transition-colors"
                  >
                    <div className="flex items-start gap-3.5 min-w-0 flex-1">
                      <div className={`w-11 h-11 rounded-2xl ${iconTheme} flex items-center justify-center shrink-0`}>
                        <Video className="w-5 h-5" />
                      </div>

                      <div className="min-w-0 flex-1 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-[16px] font-bold text-[#111827] leading-snug truncate">
                            {m.title}
                          </h3>
                          {m.meetingType === 'RECURRING' && (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[#F3E8FF] text-[#7E22CE] inline-flex items-center gap-1">
                              <Repeat className="w-3 h-3" /> Recurring
                            </span>
                          )}
                          {m.requireApproval && (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[#E5F5EB] text-[#166534] inline-flex items-center gap-1">
                              <ShieldCheck className="w-3 h-3" /> Approval
                            </span>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#64748B]">
                          <span className="inline-flex items-center gap-1.5">
                            <CalendarDays className="w-3.5 h-3.5 text-[#166534]" />
                            <span>{formatDateLabel(startIso, m.timezone)}</span>
                          </span>
                          <span className="inline-flex items-center gap-1.5">
                            <Clock className="w-3.5 h-3.5 text-[#64748B]" />
                            <span>{formatTimeRange(startIso, endIso, m.timezone)}</span>
                          </span>
                        </div>

                        {/* Participant Avatars */}
                        <div className="flex items-center gap-2 pt-1">
                          <div className="flex -space-x-2">
                            {visibleAvatars.map((av) =>
                              av.avatarUrl ? (
                                <img
                                  key={av.key}
                                  src={getSharpAvatarUrl(av.avatarUrl, 64)}
                                  alt={av.name}
                                  title={av.name}
                                  className="w-8 h-8 rounded-full object-cover border-2 border-white bg-[#E5F5EB]"
                                />
                              ) : (
                                <div
                                  key={av.key}
                                  title={av.name}
                                  className="w-8 h-8 rounded-full border-2 border-white bg-[#E5F5EB] text-[#166534] text-[11px] font-bold flex items-center justify-center"
                                >
                                  {av.initials}
                                </div>
                              ),
                            )}
                            {extraCount > 0 && (
                              <div className="w-8 h-8 rounded-full border-2 border-white bg-[#F6F8F7] text-[#64748B] text-[11px] font-bold flex items-center justify-center">
                                +{extraCount}
                              </div>
                            )}
                          </div>
                          {avatars.length === 0 && (
                            <span className="text-[11px] text-[#64748B] inline-flex items-center gap-1">
                              <Users className="w-3.5 h-3.5" /> Organisation Team
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Right: Status / Countdown + Copy + Action */}
                    <div className="flex flex-wrap items-center justify-between sm:justify-end gap-2 shrink-0">
                      <span className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border tabular-nums ${statusStyle}`}>
                        {(m.effectiveStatus === 'SCHEDULED' || m.effectiveStatus === 'WAITING') && secUntilStart > 0
                          ? `Starts in ${formatCountdown(secUntilStart)}`
                          : m.effectiveStatus}
                      </span>

                      <button
                        type="button"
                        onClick={() => copyMeetingLink(m.meetingCode)}
                        className="h-[38px] w-[38px] rounded-[12px] border border-[#E2E8E5] bg-white hover:bg-[#F6F8F7] text-[#64748B] flex items-center justify-center cursor-pointer"
                        title={`Copy link (/meeting/${m.meetingCode})`}
                      >
                        {copiedCode === m.meetingCode ? (
                          <Check className="w-4 h-4 text-[#166534]" />
                        ) : (
                          <Copy className="w-4 h-4" />
                        )}
                      </button>

                      {m.isHost && !isLockedClosed && (
                        <>
                          <button
                            type="button"
                            onClick={() => openRescheduleModal(m)}
                            className="h-[38px] w-[38px] rounded-[12px] border border-[#E2E8E5] bg-white hover:bg-[#F6F8F7] text-[#64748B] flex items-center justify-center cursor-pointer"
                            title="Reschedule"
                          >
                            <Edit2 className="w-4 h-4" />
                          </button>

                          {m.effectiveStatus === 'LIVE' && (
                            <button
                              type="button"
                              onClick={() => {
                                setMeetingConfirm({
                                  title: 'End Meeting',
                                  message: `Are you sure you want to end "${m.title}" for everyone?`,
                                  confirmLabel: 'End Meeting',
                                  onConfirm: async () => {
                                    await api.endMeeting(m.id);
                                    await loadMeetings();
                                  },
                                });
                              }}
                              className="h-[38px] px-3 rounded-[12px] border border-rose-200 bg-rose-50 hover:bg-rose-100 text-xs font-semibold text-rose-700 inline-flex items-center gap-1 cursor-pointer"
                              title="End meeting for everyone"
                            >
                              <PhoneOff className="w-3.5 h-3.5" />
                              <span>End</span>
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => {
                              setMeetingConfirm({
                                title: 'Cancel Meeting',
                                message: `Are you sure you want to cancel "${m.title}"?`,
                                confirmLabel: 'Cancel Meeting',
                                onConfirm: async () => {
                                  await api.cancelMeeting(m.id);
                                  await loadMeetings();
                                },
                              });
                            }}
                            className="h-[38px] w-[38px] rounded-[12px] border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-600 flex items-center justify-center cursor-pointer"
                            title="Cancel Meeting"
                          >
                            <Ban className="w-4 h-4" />
                          </button>
                        </>
                      )}

                      {isLockedClosed ? (
                        <button
                          type="button"
                          onClick={() => openDetailsModal(m.meetingCode)}
                          className="h-[38px] px-4 rounded-[12px] border border-[#E2E8E5] bg-white hover:bg-[#F6F8F7] text-xs font-semibold text-[#111827] cursor-pointer"
                        >
                          Details
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={!m.canEnterVideoRoom && !m.canEnterWaitingRoom}
                          onClick={() => handleJoinMeeting(m.meetingCode)}
                          className={`h-[38px] px-4 rounded-[12px] text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                            m.canEnterVideoRoom
                              ? 'bg-[#166534] hover:bg-[#14532D] text-white'
                              : m.canEnterWaitingRoom
                                ? 'bg-amber-600 hover:bg-amber-700 text-white'
                                : 'bg-slate-200 text-slate-600'
                          }`}
                        >
                          <span>
                            {m.canEnterVideoRoom
                              ? 'Join'
                              : m.canEnterWaitingRoom
                                ? 'Waiting'
                                : 'Scheduled'}
                          </span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>

      {/* Create / Reschedule Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-[200] bg-slate-900/40 flex items-center justify-center p-4">
          <form
            onSubmit={handleSubmitForm}
            className="bg-white rounded-[20px] border border-[#E2E8E5] shadow-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto p-6 space-y-4"
          >
            <div className="flex items-center justify-between pb-3 border-b border-[#EEF2F0]">
              <h3 className="text-base font-bold text-[#111827]">
                {editingMeeting ? 'Reschedule Meeting' : 'Create New Meeting'}
              </h3>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="p-1.5 rounded-lg text-[#64748B] hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {!editingMeeting && (
              <div className="grid grid-cols-1 min-[400px]:grid-cols-3 gap-2">
                {(['INSTANT', 'SCHEDULED', 'RECURRING'] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setFormType(t)}
                    className={`py-2 rounded-[10px] text-xs font-semibold border cursor-pointer ${
                      formType === t
                        ? 'bg-[#E5F5EB] text-[#166534] border-[#CBEAD8]'
                        : 'bg-[#F6F8F7] text-[#64748B] border-[#E2E8E5]'
                    }`}
                  >
                    {t.charAt(0) + t.slice(1).toLowerCase()}
                  </button>
                ))}
              </div>
            )}

            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-[#111827] mb-1">Meeting Title</label>
                <input
                  type="text"
                  required
                  value={formTitle}
                  onChange={(e) => setFormTitle(e.target.value)}
                  placeholder="e.g. Weekly Sprint Sync"
                  className="w-full h-[40px] px-3 rounded-[10px] border border-[#E2E8E5] bg-[#F6F8F7] focus:bg-white focus:outline-none focus:border-[#166534]"
                />
              </div>

              <div>
                <label className="block font-semibold text-[#111827] mb-1">Description (Optional)</label>
                <textarea
                  rows={2}
                  value={formDesc}
                  onChange={(e) => setFormDesc(e.target.value)}
                  placeholder="Agenda or notes..."
                  className="w-full p-2.5 rounded-[10px] border border-[#E2E8E5] bg-[#F6F8F7] focus:bg-white focus:outline-none focus:border-[#166534]"
                />
              </div>

              {formType === 'INSTANT' ? (
                <div>
                  <label className="block font-semibold text-[#111827] mb-1">Duration (Minutes)</label>
                  <input
                    type="number"
                    min={5}
                    max={480}
                    value={formDuration}
                    onChange={(e) => setFormDuration(Number(e.target.value))}
                    className="w-full h-[40px] px-3 rounded-[10px] border border-[#E2E8E5] bg-[#F6F8F7]"
                  />
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <div>
                      <label className="block font-semibold text-[#111827] mb-1">Date</label>
                      <ThemedDateInput
                        required
                        value={formDate}
                        onChange={(e) => setFormDate(e.target.value)}
                        className="w-full h-[40px] px-2.5 rounded-[10px] border-[#E2E8E5] bg-[#F6F8F7] text-xs font-medium text-[#111827]"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-[#111827] mb-1">Start Time</label>
                      <ThemedSelect
                        value={formStartTime}
                        onChange={(e) => setFormStartTime(e.target.value)}
                        className="w-full h-[40px] px-2.5 rounded-[10px] border-[#E2E8E5] bg-[#F6F8F7] text-xs font-medium text-[#111827]"
                      >
                        {!MEETING_TIME_SLOTS.some((s) => s.value === formStartTime) && formStartTime && (
                          <option value={formStartTime}>{formStartTime}</option>
                        )}
                        {MEETING_TIME_SLOTS.map((slot) => (
                          <option key={`start-${slot.value}`} value={slot.value}>
                            {slot.label}
                          </option>
                        ))}
                      </ThemedSelect>
                    </div>
                    <div>
                      <label className="block font-semibold text-[#111827] mb-1">End Time</label>
                      <ThemedSelect
                        value={formEndTime}
                        onChange={(e) => setFormEndTime(e.target.value)}
                        className="w-full h-[40px] px-2.5 rounded-[10px] border-[#E2E8E5] bg-[#F6F8F7] text-xs font-medium text-[#111827]"
                      >
                        {!MEETING_TIME_SLOTS.some((s) => s.value === formEndTime) && formEndTime && (
                          <option value={formEndTime}>{formEndTime}</option>
                        )}
                        {MEETING_TIME_SLOTS.map((slot) => (
                          <option key={`end-${slot.value}`} value={slot.value}>
                            {slot.label}
                          </option>
                        ))}
                      </ThemedSelect>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="block font-semibold text-[#111827] mb-1">Timezone</label>
                      <ThemedSelect
                        value={formTimezone}
                        onChange={(e) => setFormTimezone(e.target.value)}
                        className="w-full h-[40px] px-2.5 rounded-[10px] border-[#E2E8E5] bg-[#F6F8F7] text-xs font-medium text-[#111827]"
                      >
                        <option value="Asia/Kolkata">Asia/Kolkata (IST)</option>
                        <option value="UTC">UTC</option>
                        <option value="America/New_York">America/New_York</option>
                        <option value="Europe/London">Europe/London</option>
                        <option value="Asia/Dubai">Asia/Dubai</option>
                      </ThemedSelect>
                    </div>
                    <div>
                      <label className="block font-semibold text-[#111827] mb-1">Waiting Room (Mins Before)</label>
                      <input
                        type="number"
                        min={0}
                        max={60}
                        value={formEarlyJoin}
                        onChange={(e) => setFormEarlyJoin(Number(e.target.value))}
                        className="w-full h-[40px] px-3 rounded-[10px] border border-[#E2E8E5] bg-[#F6F8F7]"
                      />
                    </div>
                  </div>
                </>
              )}

              {formType === 'RECURRING' && !editingMeeting && (
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block font-semibold text-[#111827] mb-1">Recurrence</label>
                    <select
                      value={formFrequency}
                      onChange={(e) => setFormFrequency(e.target.value as any)}
                      className="w-full h-[40px] px-2.5 rounded-[10px] border border-[#E2E8E5] bg-[#F6F8F7]"
                    >
                      <option value="DAILY">Daily</option>
                      <option value="WEEKLY">Weekly</option>
                      <option value="MONTHLY">Monthly</option>
                      <option value="CUSTOM">Custom Interval (Days)</option>
                    </select>
                  </div>
                  <div>
                    <label className="block font-semibold text-[#111827] mb-1">Repeat Every</label>
                    <input
                      type="number"
                      min={1}
                      max={30}
                      value={formInterval}
                      onChange={(e) => setFormInterval(Number(e.target.value))}
                      className="w-full h-[40px] px-3 rounded-[10px] border border-[#E2E8E5] bg-[#F6F8F7]"
                    />
                  </div>
                </div>
              )}

              {employees.length > 0 && (
                <div>
                  <label className="block font-semibold text-[#111827] mb-1">
                    Invite Participants (Leave empty for all organisation staff)
                  </label>
                  <div className="max-h-28 overflow-y-auto rounded-[10px] border border-[#E2E8E5] bg-[#F6F8F7] p-2 space-y-1">
                    {employees
                      .filter((emp) => emp.id !== user?.id)
                      .map((emp) => {
                        const checked = formParticipants.includes(emp.id);
                        return (
                          <label key={emp.id} className="flex items-center gap-2 cursor-pointer text-[11px]">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() =>
                                setFormParticipants((prev) =>
                                  checked ? prev.filter((id) => id !== emp.id) : [...prev, emp.id],
                                )
                              }
                            />
                            <span className="truncate">
                              {emp.firstName} {emp.lastName} ({emp.email})
                            </span>
                          </label>
                        );
                      })}
                  </div>
                </div>
              )}

              <label className="flex items-center gap-2 cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={formRequireApproval}
                  onChange={(e) => setFormRequireApproval(e.target.checked)}
                />
                <span className="font-semibold text-[#111827]">Require Host Approval before entering video room</span>
              </label>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="h-[40px] px-4 rounded-[10px] border border-[#E2E8E5] text-xs font-semibold text-[#64748B] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="h-[40px] px-5 rounded-[10px] bg-[#166534] hover:bg-[#14532D] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                {submitting ? 'Saving...' : editingMeeting ? 'Save Schedule' : 'Create Meeting'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Details, Attendance & Host Approval Modal */}
      {detailData && (
        <div className="fixed inset-0 z-[200] bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-[20px] border border-[#E2E8E5] shadow-2xl w-full max-w-2xl max-h-[85vh] overflow-y-auto p-6 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-[#EEF2F0]">
              <div>
                <h3 className="text-base font-bold text-[#111827]">{detailData.meeting?.title}</h3>
                <p className="text-xs font-mono text-[#64748B]">/meeting/{detailData.meeting?.meetingCode}</p>
              </div>
              <button
                type="button"
                onClick={() => setDetailData(null)}
                className="p-1.5 rounded-lg text-[#64748B] hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div>
              <h4 className="text-xs font-bold uppercase tracking-wider text-[#64748B] mb-2">
                Participant Attendance &amp; Approvals ({detailData.attendance?.length || 0})
              </h4>
              {(!detailData.attendance || detailData.attendance.length === 0) ? (
                <p className="text-xs text-[#64748B] py-4 text-center bg-[#F6F8F7] rounded-[12px]">
                  No participants have joined yet.
                </p>
              ) : (
                <div className="divide-y divide-[#EEF2F0] border border-[#E2E8E5] rounded-[12px] overflow-hidden">
                  {detailData.attendance.map((p: any) => (
                    <div key={p.id} className="p-3 flex items-center justify-between gap-3 text-xs">
                      <div className="min-w-0">
                        <p className="font-bold text-[#111827] truncate">{p.userName}</p>
                        <p className="text-[11px] text-[#64748B]">
                          {p.role} Â· {p.approvalStatus}
                          {p.durationSec > 0 ? ` Â· ${Math.round(p.durationSec / 60)}m` : ''}
                        </p>
                      </div>
                      {detailData.access?.isHost && p.role !== 'HOST' && (
                        <div className="flex items-center gap-1.5 shrink-0">
                          {p.approvalStatus !== 'APPROVED' && (
                            <button
                              type="button"
                              onClick={async () => {
                                await api.decideMeetingParticipant(detailData.meeting.id, p.userId, 'APPROVED');
                                await openDetailsModal(detailData.meeting.meetingCode);
                              }}
                              className="px-2.5 py-1 rounded-lg bg-[#E5F5EB] text-[#166534] font-semibold inline-flex items-center gap-1 cursor-pointer"
                            >
                              <UserCheck className="w-3.5 h-3.5" /> Approve
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={async () => {
                              await api.decideMeetingParticipant(detailData.meeting.id, p.userId, 'REMOVED');
                              await openDetailsModal(detailData.meeting.meetingCode);
                            }}
                            className="px-2.5 py-1 rounded-lg bg-rose-50 text-rose-700 font-semibold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <UserX className="w-3.5 h-3.5" /> Remove
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            {Array.isArray(detailData.occurrences) && detailData.occurrences.length > 0 && (
              <div>
                <h4 className="text-xs font-bold uppercase tracking-wider text-[#64748B] mb-2">
                  Occurrence History ({detailData.occurrences.length})
                </h4>
                <div className="divide-y divide-[#EEF2F0] border border-[#E2E8E5] rounded-[12px] overflow-hidden">
                  {detailData.occurrences.map((o: any) => (
                    <div key={o.id} className="p-3 flex items-center justify-between text-xs">
                      <span className="font-semibold text-[#111827]">
                        #{o.occurrenceIndex + 1} Â· {o.occurrenceDate}
                      </span>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[#F6F8F7] text-[#64748B]">
                        {o.status}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {loadingDetail && (
        <div className="fixed bottom-5 right-5 z-50 px-4 py-2 rounded-xl bg-[#111827] text-white text-xs shadow-lg">
          Loading meeting details...
        </div>
      )}

      <ConfirmDialog
        isOpen={Boolean(meetingConfirm)}
        title={meetingConfirm?.title || 'Confirm Action'}
        message={meetingConfirm?.message || 'Are you sure?'}
        confirmLabel={meetingConfirm?.confirmLabel || 'Confirm'}
        variant="danger"
        busy={meetingConfirmBusy}
        onCancel={() => setMeetingConfirm(null)}
        onConfirm={async () => {
          if (!meetingConfirm) return;
          setMeetingConfirmBusy(true);
          try {
            await meetingConfirm.onConfirm();
          } finally {
            setMeetingConfirmBusy(false);
            setMeetingConfirm(null);
          }
        }}
      />
    </div>
  );
};
