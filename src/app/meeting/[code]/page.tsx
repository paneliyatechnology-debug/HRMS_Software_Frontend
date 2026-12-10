'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import {
  Video,
  Clock,
  Calendar,
  ShieldAlert,
  ArrowLeft,
  RefreshCw,
  ShieldCheck,
  Globe,
} from 'lucide-react';
import { useAuth } from '../../../context/AuthContext';
import { useSocket } from '../../../context/SocketContext';
import { api } from '../../../lib/api';

function formatCountdown(totalSec: number): string {
  if (totalSec <= 0) return '00:00';
  const d = Math.floor(totalSec / 86400);
  const h = Math.floor((totalSec % 86400) / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  if (d > 0) return `${d}d ${h}h ${m}m ${s}s`;
  if (h > 0) return `${h}h ${String(m).padStart(2, '0')}m ${String(s).padStart(2, '0')}s`;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export default function MeetingRoomLinkPage() {
  const params = useParams<{ code: string }>();
  const router = useRouter();
  const { user, isLoading: authLoading, isAuthenticated } = useAuth();
  const { isConnected } = useSocket();

  const code = String(params?.code || '').trim().toLowerCase();

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [access, setAccess] = useState<any | null>(null);
  const [secondsLeft, setSecondsLeft] = useState<number>(0);
  const [joiningRoom, setJoiningRoom] = useState(false);
  const [enteredRoom, setEnteredRoom] = useState(false);

  const validateLink = useCallback(async () => {
    if (!code) return;
    setLoading(true);
    setError(null);
    try {
      const res = await api.validateMeetingLink(code);
      setAccess(res);
      setSecondsLeft(Number(res?.secondsUntilStart || 0));
    } catch (err: any) {
      setError(err?.response?.data?.message || err?.message || 'Unable to validate meeting link.');
      setAccess(null);
    } finally {
      setLoading(false);
    }
  }, [code]);

  useEffect(() => {
    if (authLoading) return;
    if (!isAuthenticated || !user?.id) {
      router.replace(`/login?next=${encodeURIComponent(`/meeting/${code}`)}`);
      return;
    }
    void validateLink();
  }, [authLoading, isAuthenticated, user?.id, code, router, validateLink]);

  // Countdown tick and auto-revalidate when start time arrives
  useEffect(() => {
    if (!access || access.canEnterVideoRoom) return;
    const interval = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          void validateLink();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(interval);
  }, [access, validateLink]);

  // Poll every 5s when waiting for host approval + listen for real-time approval event
  useEffect(() => {
    const onMeetingEvent = (event: Event) => {
      const data = (event as CustomEvent).detail || {};
      if (data.type === 'meeting_approval_updated' && String(data.roomId || '').toLowerCase() === code) {
        if (!data.userId || data.userId === user?.id) {
          void validateLink();
        }
      }
    };
    window.addEventListener('hrms_meeting_event', onMeetingEvent);
    if (!access || access.reasonCode !== 'PENDING_APPROVAL') {
      return () => window.removeEventListener('hrms_meeting_event', onMeetingEvent);
    }
    const t = window.setInterval(() => {
      void validateLink();
    }, 5000);
    return () => {
      window.clearInterval(t);
      window.removeEventListener('hrms_meeting_event', onMeetingEvent);
    };
  }, [access, code, user?.id, validateLink]);

  const handleEnterVideoRoom = async () => {
    if (!isConnected) return;
    setJoiningRoom(true);
    setError(null);
    try {
      const res = await api.joinMeeting(code);
      if (res?.admitted && res?.meetingToken) {
        setEnteredRoom(true);
        window.dispatchEvent(
          new CustomEvent('hrms_start_meeting', {
            detail: {
              roomId: res.access?.meeting?.meetingCode || code,
              title: res.access?.meeting?.title || 'Meeting',
              meetingToken: res.meetingToken,
              meetingId: res.access?.meeting?.id,
              isHost: res.access?.isHost,
              scheduledEndAt: res.access?.scheduledEndAt,
            },
          }),
        );
      } else if (res?.access) {
        setAccess(res.access);
      }
    } catch (err: any) {
      setError(err?.response?.data?.message || err?.message || 'Could not enter meeting room.');
    } finally {
      setJoiningRoom(false);
    }
  };

  if (authLoading || loading) {
    return (
      <div className="min-h-screen bg-[#F0F9F4] flex items-center justify-center p-6">
        <div className="bg-white rounded-[20px] border border-[#E2EAE5] p-8 max-w-md w-full text-center space-y-3 shadow-2xs">
          <div className="w-12 h-12 rounded-2xl bg-[#E8F7ED] text-[#166534] flex items-center justify-center mx-auto">
            <Video className="w-6 h-6 animate-pulse" />
          </div>
          <h2 className="text-base font-bold text-[#111827]">Checking Meeting Access...</h2>
          <p className="text-xs text-[#64748B]">Verifying schedule, organisation access, and room status.</p>
        </div>
      </div>
    );
  }

  const meeting = access?.meeting;
  const tz = meeting?.timezone || 'Asia/Kolkata';
  const startLabel = access?.scheduledStartAt
    ? new Intl.DateTimeFormat('en-IN', { timeZone: tz, dateStyle: 'full', timeStyle: 'short' }).format(
        new Date(access.scheduledStartAt),
      )
    : '';

  return (
    <div className="min-h-screen bg-[#F0F9F4] flex items-center justify-center p-6">
      <div className="bg-white rounded-[20px] border border-[#E2EAE5] p-6 sm:p-8 max-w-lg w-full space-y-5 shadow-2xs">
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={() => router.push('/meetings')}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#64748B] hover:text-[#111827] cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Meetings</span>
          </button>
          <span className="font-mono text-[11px] bg-[#F6F8F7] px-2.5 py-1 rounded-lg border border-[#E2EAE5] text-[#111827]">
            {code}
          </span>
        </div>

        {error || !access ? (
          <div className="text-center py-4 space-y-3">
            <div className="w-12 h-12 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center mx-auto">
              <ShieldAlert className="w-6 h-6" />
            </div>
            <h1 className="text-lg font-bold text-[#111827]">Cannot Access Meeting</h1>
            <p className="text-xs text-[#64748B]">{error || 'Invalid or expired meeting link.'}</p>
            <button
              type="button"
              onClick={() => router.push('/meetings')}
              className="h-[40px] px-5 rounded-[12px] bg-[#166534] hover:bg-[#14532D] text-white text-xs font-semibold cursor-pointer"
            >
              Go to Meetings
            </button>
          </div>
        ) : (
          <div className="space-y-5">
            <div className="text-center space-y-1.5">
              <div className="w-12 h-12 rounded-2xl bg-[#E8F7ED] text-[#166534] flex items-center justify-center mx-auto">
                <Video className="w-6 h-6" />
              </div>
              <h1 className="text-xl font-bold text-[#111827]">{meeting?.title}</h1>
              {meeting?.description && <p className="text-xs text-[#64748B]">{meeting.description}</p>}
            </div>

            <div className="rounded-[14px] bg-[#F6F8F7] border border-[#E2EAE5] p-4 space-y-2 text-xs text-[#111827]">
              <div className="flex items-center gap-2">
                <Calendar className="w-4 h-4 text-[#166534] shrink-0" />
                <span>{startLabel}</span>
              </div>
              <div className="flex items-center gap-2 text-[#64748B]">
                <Globe className="w-4 h-4 shrink-0" />
                <span>Timezone: {tz}</span>
              </div>
              {meeting?.requireApproval && (
                <div className="flex items-center gap-2 text-[#166534]">
                  <ShieldCheck className="w-4 h-4 shrink-0" />
                  <span>Host Approval Status: {access.approvalStatus}</span>
                </div>
              )}
            </div>

            {access.canEnterVideoRoom ? (
              <div className="space-y-3 text-center">
                <p className="text-xs font-semibold text-[#166534]">
                  {enteredRoom ? 'Meeting window is active.' : 'This meeting is live now.'}
                </p>
                <button
                  type="button"
                  disabled={joiningRoom || !isConnected}
                  onClick={handleEnterVideoRoom}
                  className="w-full h-[44px] rounded-[12px] bg-[#166534] hover:bg-[#14532D] disabled:opacity-50 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Video className="w-4 h-4" />
                  <span>{!isConnected ? 'Connecting...' : joiningRoom ? 'Joining...' : 'Join Meeting Room'}</span>
                </button>
              </div>
            ) : (
              <div className="rounded-[14px] border border-amber-200 bg-amber-50/70 p-4 text-center space-y-2">
                <p className="text-xs font-bold text-amber-900">
                  {access.reasonCode === 'WAITING_ROOM'
                    ? 'Waiting Room'
                    : access.reasonCode === 'PENDING_APPROVAL'
                      ? 'Waiting for Host Approval'
                      : access.reasonCode === 'NOT_STARTED'
                        ? 'Meeting Not Started'
                        : access.effectiveStatus}
                </p>
                <p className="text-xs text-amber-800">{access.message}</p>
                {secondsLeft > 0 && (
                  <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white border border-amber-200 text-xs font-bold text-[#111827] tabular-nums">
                    <Clock className="w-3.5 h-3.5 text-[#166534]" />
                    <span>Starts in {formatCountdown(secondsLeft)}</span>
                  </div>
                )}
                <div className="pt-1">
                  <button
                    type="button"
                    onClick={validateLink}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#166534] hover:underline cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>Check Status Now</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
