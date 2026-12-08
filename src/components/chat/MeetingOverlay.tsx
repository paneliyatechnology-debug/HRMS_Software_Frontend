'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Copy,
  Maximize2,
  Mic,
  MicOff,
  Minimize2,
  MonitorUp,
  PhoneOff,
  Users,
  Video,
  VideoOff,
} from 'lucide-react';
import type { Socket } from 'socket.io-client';
import { getSharpAvatarUrl } from '../../lib/imageUtils';

export interface StartMeetingDetail {
  roomId: string;
  title: string;
}

interface PeerParticipant {
  socketId: string;
  userId: string;
  name: string;
  avatarUrl?: string;
  stream?: MediaStream;
}

const RTC_CONFIG: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
  ],
};

function fmtDuration(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

const RemoteVideoTile: React.FC<{ peer: PeerParticipant }> = ({ peer }) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  useEffect(() => {
    if (videoRef.current && peer.stream) {
      videoRef.current.srcObject = peer.stream;
    }
  }, [peer.stream]);

  const hasVideo = Boolean(peer.stream?.getVideoTracks().some((t) => t.enabled && t.readyState === 'live'));

  return (
    <div className="relative rounded-2xl bg-slate-900 border border-slate-800 overflow-hidden flex items-center justify-center min-h-[200px]">
      {peer.stream && (
        <video
          ref={videoRef}
          autoPlay
          playsInline
          className={`w-full h-full object-cover ${hasVideo ? '' : 'hidden'}`}
        />
      )}
      {!hasVideo && (
        <div className="flex flex-col items-center justify-center p-4">
          {peer.avatarUrl ? (
            <img
              src={getSharpAvatarUrl(peer.avatarUrl, 128)}
              alt={peer.name}
              className="w-16 h-16 rounded-full object-cover border-2 border-emerald-500/60 mb-2"
            />
          ) : (
            <div className="w-16 h-16 rounded-full bg-emerald-700 text-white font-bold text-lg flex items-center justify-center mb-2">
              {peer.name.slice(0, 2).toUpperCase()}
            </div>
          )}
        </div>
      )}
      <div className="absolute bottom-2.5 left-2.5 px-2.5 py-1 rounded-lg bg-slate-950/75 text-white text-xs font-semibold backdrop-blur-xs">
        {peer.name}
      </div>
    </div>
  );
};

export const MeetingOverlay: React.FC<{
  socket: Socket | null;
  currentUserName: string;
  currentUserAvatar?: string;
  onToast: (t: { title: string; message: string; type: 'info' | 'success' | 'error' }) => void;
}> = ({ socket, currentUserName, currentUserAvatar, onToast }) => {
  const [meeting, setMeeting] = useState<StartMeetingDetail | null>(null);
  const [peers, setPeers] = useState<PeerParticipant[]>([]);
  const [muted, setMuted] = useState(false);
  const [camOff, setCamOff] = useState(false);
  const [screenSharing, setScreenSharing] = useState(false);
  const [minimized, setMinimized] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);

  const pcsRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const pendingIceRef = useRef<Map<string, RTCIceCandidateInit[]>>(new Map());
  const localStreamRef = useRef<MediaStream | null>(null);
  const screenStreamRef = useRef<MediaStream | null>(null);
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const meetingRef = useRef<StartMeetingDetail | null>(null);
  meetingRef.current = meeting;

  const cleanupAll = useCallback(() => {
    for (const pc of pcsRef.current.values()) {
      pc.onicecandidate = null;
      pc.ontrack = null;
      pc.close();
    }
    pcsRef.current.clear();
    pendingIceRef.current.clear();
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
    }
    if (screenStreamRef.current) {
      screenStreamRef.current.getTracks().forEach((t) => t.stop());
      screenStreamRef.current = null;
    }
    if (localVideoRef.current) localVideoRef.current.srcObject = null;
    setPeers([]);
    setMuted(false);
    setCamOff(false);
    setScreenSharing(false);
    setMinimized(false);
    setElapsedSec(0);
  }, []);

  useEffect(() => () => cleanupAll(), [cleanupAll]);

  useEffect(() => {
    if (!meeting) {
      setElapsedSec(0);
      return;
    }
    const timer = window.setInterval(() => setElapsedSec((s) => s + 1), 1000);
    return () => window.clearInterval(timer);
  }, [meeting]);

  useEffect(() => {
    if (localVideoRef.current && localStreamRef.current) {
      localVideoRef.current.srcObject = localStreamRef.current;
    }
  }, [meeting, minimized, camOff, screenSharing]);

  const leaveMeeting = useCallback(() => {
    const active = meetingRef.current;
    if (active && socket) {
      socket.emit('meeting_leave', { roomId: active.roomId });
    }
    cleanupAll();
    setMeeting(null);
  }, [socket, cleanupAll]);

  const getPeerConnection = useCallback(
    (targetSocketId: string, roomId: string, meta?: { userId: string; name: string; avatarUrl?: string }) => {
      const existing = pcsRef.current.get(targetSocketId);
      if (existing) return existing;

      const pc = new RTCPeerConnection(RTC_CONFIG);
      if (localStreamRef.current) {
        localStreamRef.current.getTracks().forEach((track) => {
          pc.addTrack(track, localStreamRef.current!);
        });
      }

      pc.onicecandidate = (event) => {
        if (event.candidate && socket) {
          socket.emit('meeting_signal', {
            roomId,
            targetSocketId,
            signal: { type: 'ice', candidate: event.candidate.toJSON() },
          });
        }
      };

      const remoteStream = new MediaStream();
      pc.ontrack = (event) => {
        const streams = event.streams && event.streams.length ? event.streams : [new MediaStream([event.track])];
        streams[0].getTracks().forEach((t) => {
          if (!remoteStream.getTracks().some((ex) => ex.id === t.id)) {
            remoteStream.addTrack(t);
          }
        });
        setPeers((prev) => {
          const idx = prev.findIndex((p) => p.socketId === targetSocketId);
          if (idx >= 0) {
            const copy = [...prev];
            copy[idx] = { ...copy[idx], stream: remoteStream };
            return copy;
          }
          return [
            ...prev,
            {
              socketId: targetSocketId,
              userId: meta?.userId || '',
              name: meta?.name || 'Participant',
              avatarUrl: meta?.avatarUrl,
              stream: remoteStream,
            },
          ];
        });
      };

      pcsRef.current.set(targetSocketId, pc);
      return pc;
    },
    [socket],
  );

  const flushIce = useCallback(async (socketId: string, pc: RTCPeerConnection) => {
    const list = pendingIceRef.current.get(socketId) || [];
    pendingIceRef.current.delete(socketId);
    for (const c of list) {
      try {
        await pc.addIceCandidate(new RTCIceCandidate(c));
      } catch {
        // ignore
      }
    }
  }, []);

  // Listen to meeting start trigger
  useEffect(() => {
    const onStartMeeting = async (event: Event) => {
      const detail = (event as CustomEvent<StartMeetingDetail>).detail;
      if (!detail?.roomId || !socket || !socket.connected) {
        onToast({ title: 'Meeting', message: 'Socket is not connected yet.', type: 'error' });
        return;
      }
      if (meetingRef.current) {
        onToast({ title: 'Meeting', message: 'You are already in a meeting.', type: 'info' });
        return;
      }
      if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
        onToast({
          title: 'Meeting Blocked',
          message: 'Camera/Mic requires HTTPS (or localhost).',
          type: 'error',
        });
        return;
      }
      try {
        let stream: MediaStream;
        try {
          stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: true });
        } catch {
          stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
          setCamOff(true);
        }
        localStreamRef.current = stream;
        setMeeting(detail);

        socket.emit(
          'meeting_join',
          { roomId: detail.roomId },
          async (res: { ok?: boolean; peers?: PeerParticipant[] } | undefined) => {
            if (!res?.ok) return;
            const existingPeers = Array.isArray(res.peers) ? res.peers : [];
            setPeers(existingPeers);
            for (const peer of existingPeers) {
              const pc = getPeerConnection(peer.socketId, detail.roomId, peer);
              const offer = await pc.createOffer();
              await pc.setLocalDescription(offer);
              socket.emit('meeting_signal', {
                roomId: detail.roomId,
                targetSocketId: peer.socketId,
                signal: { type: 'offer', sdp: { type: offer.type, sdp: offer.sdp } },
              });
            }
          },
        );
      } catch (err: any) {
        cleanupAll();
        setMeeting(null);
        onToast({
          title: 'Meeting Failed',
          message: err?.message || 'Could not access microphone/camera.',
          type: 'error',
        });
      }
    };

    window.addEventListener('hrms_start_meeting', onStartMeeting);
    return () => window.removeEventListener('hrms_start_meeting', onStartMeeting);
  }, [socket, getPeerConnection, cleanupAll, onToast]);

  // Listen to meeting signaling events
  useEffect(() => {
    const onMeetingEvent = async (event: Event) => {
      const data = (event as CustomEvent).detail || {};
      const active = meetingRef.current;
      if (!active || data.roomId !== active.roomId) return;
      const type = String(data.type || '');

      if (type === 'meeting_peer_joined') {
        setPeers((prev) =>
          prev.some((p) => p.socketId === data.socketId)
            ? prev
            : [
                ...prev,
                {
                  socketId: String(data.socketId),
                  userId: String(data.userId || ''),
                  name: String(data.name || 'Participant'),
                  avatarUrl: data.avatarUrl ? String(data.avatarUrl) : undefined,
                },
              ],
        );
        return;
      }

      if (type === 'meeting_peer_left') {
        const sid = String(data.socketId || '');
        const pc = pcsRef.current.get(sid);
        if (pc) {
          pc.close();
          pcsRef.current.delete(sid);
        }
        pendingIceRef.current.delete(sid);
        setPeers((prev) => prev.filter((p) => p.socketId !== sid));
        return;
      }

      if (type === 'meeting_signal' && data.fromSocketId && data.signal) {
        const fromSid = String(data.fromSocketId);
        const sig = data.signal as { type?: string; sdp?: RTCSessionDescriptionInit; candidate?: RTCIceCandidateInit };
        const pc = getPeerConnection(fromSid, active.roomId, {
          userId: String(data.fromUserId || ''),
          name: String(data.fromName || 'Participant'),
          avatarUrl: data.fromAvatarUrl ? String(data.fromAvatarUrl) : undefined,
        });

        if (sig.type === 'offer' && sig.sdp) {
          await pc.setRemoteDescription(new RTCSessionDescription(sig.sdp));
          await flushIce(fromSid, pc);
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          socket?.emit('meeting_signal', {
            roomId: active.roomId,
            targetSocketId: fromSid,
            signal: { type: 'answer', sdp: { type: answer.type, sdp: answer.sdp } },
          });
        } else if (sig.type === 'answer' && sig.sdp) {
          await pc.setRemoteDescription(new RTCSessionDescription(sig.sdp));
          await flushIce(fromSid, pc);
        } else if (sig.type === 'ice' && sig.candidate) {
          if (pc.remoteDescription) {
            await pc.addIceCandidate(new RTCIceCandidate(sig.candidate)).catch(() => {});
          } else {
            const list = pendingIceRef.current.get(fromSid) || [];
            list.push(sig.candidate);
            pendingIceRef.current.set(fromSid, list);
          }
        }
      }
    };

    window.addEventListener('hrms_meeting_event', onMeetingEvent);
    return () => window.removeEventListener('hrms_meeting_event', onMeetingEvent);
  }, [socket, getPeerConnection, flushIce]);

  const toggleMute = () => {
    if (!localStreamRef.current) return;
    const next = !muted;
    localStreamRef.current.getAudioTracks().forEach((t) => {
      t.enabled = !next;
    });
    setMuted(next);
  };

  const toggleCamera = () => {
    if (!localStreamRef.current) return;
    const next = !camOff;
    localStreamRef.current.getVideoTracks().forEach((t) => {
      t.enabled = !next;
    });
    setCamOff(next);
  };

  const toggleScreenShare = async () => {
    if (screenSharing) {
      screenStreamRef.current?.getTracks().forEach((t) => t.stop());
      screenStreamRef.current = null;
      const camTrack = localStreamRef.current?.getVideoTracks()[0];
      if (camTrack) {
        for (const pc of pcsRef.current.values()) {
          const sender = pc.getSenders().find((s) => s.track?.kind === 'video');
          if (sender) await sender.replaceTrack(camTrack);
        }
        if (localVideoRef.current && localStreamRef.current) {
          localVideoRef.current.srcObject = localStreamRef.current;
        }
      }
      setScreenSharing(false);
      return;
    }

    try {
      const screenStream = await navigator.mediaDevices.getDisplayMedia({ video: true });
      screenStreamRef.current = screenStream;
      const screenTrack = screenStream.getVideoTracks()[0];
      for (const pc of pcsRef.current.values()) {
        const sender = pc.getSenders().find((s) => s.track?.kind === 'video');
        if (sender) {
          await sender.replaceTrack(screenTrack);
        }
      }
      if (localVideoRef.current) localVideoRef.current.srcObject = screenStream;
      screenTrack.onended = () => {
        void toggleScreenShare();
      };
      setScreenSharing(true);
    } catch {
      // user cancelled screen share
    }
  };

  if (!meeting) return null;

  if (minimized) {
    return (
      <div className="fixed bottom-5 right-5 z-[300] rounded-2xl bg-slate-900 text-white border border-slate-700 shadow-2xl px-4 py-2.5 flex items-center gap-3">
        <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse" />
        <div className="text-xs">
          <div className="font-bold truncate max-w-[140px]">{meeting.title}</div>
          <div className="text-slate-300 text-[11px]">
            {peers.length + 1} in call · {fmtDuration(elapsedSec)}
          </div>
        </div>
        <button
          type="button"
          onClick={() => setMinimized(false)}
          className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-white cursor-pointer"
          title="Expand"
        >
          <Maximize2 className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={leaveMeeting}
          className="p-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white cursor-pointer"
          title="Leave Meeting"
        >
          <PhoneOff className="w-3.5 h-3.5" />
        </button>
      </div>
    );
  }

  const totalCount = peers.length + 1;
  const gridCols =
    totalCount === 1
      ? 'grid-cols-1 max-w-xl mx-auto'
      : totalCount === 2
        ? 'grid-cols-1 sm:grid-cols-2'
        : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3';

  return (
    <div className="fixed inset-0 z-[300] bg-slate-950/90 backdrop-blur-sm flex flex-col p-3 sm:p-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-800 text-white">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-emerald-600/20 text-emerald-400 flex items-center justify-center shrink-0">
            <Video className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h3 className="text-sm font-bold truncate">{meeting.title}</h3>
            <div className="flex items-center gap-2 text-[11px] text-slate-400">
              <span className="inline-flex items-center gap-1">
                <Users className="w-3 h-3" /> {totalCount} participant{totalCount > 1 ? 's' : ''}
              </span>
              <span>·</span>
              <span>{fmtDuration(elapsedSec)}</span>
              <span>·</span>
              <span className="font-mono text-emerald-300">ID: {meeting.roomId}</span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              void navigator.clipboard?.writeText(meeting.roomId);
              onToast({ title: 'Copied', message: `Meeting ID "${meeting.roomId}" copied.`, type: 'success' });
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-white cursor-pointer"
          >
            <Copy className="w-3.5 h-3.5" />
            <span>Copy ID</span>
          </button>
          <button
            type="button"
            onClick={() => setMinimized(true)}
            className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
            title="Minimize"
          >
            <Minimize2 className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Video Grid */}
      <div className="flex-1 overflow-y-auto py-4">
        <div className={`grid ${gridCols} gap-3 h-full content-center`}>
          {/* Local tile */}
          <div className="relative rounded-2xl bg-slate-900 border border-emerald-500/40 overflow-hidden flex items-center justify-center min-h-[200px]">
            <video
              ref={localVideoRef}
              autoPlay
              muted
              playsInline
              className={`w-full h-full object-cover ${camOff && !screenSharing ? 'hidden' : ''}`}
            />
            {camOff && !screenSharing && (
              <div className="flex flex-col items-center justify-center p-4">
                {currentUserAvatar ? (
                  <img
                    src={getSharpAvatarUrl(currentUserAvatar, 128)}
                    alt={currentUserName}
                    className="w-16 h-16 rounded-full object-cover border-2 border-emerald-500/60 mb-2"
                  />
                ) : (
                  <div className="w-16 h-16 rounded-full bg-emerald-700 text-white font-bold text-lg flex items-center justify-center mb-2">
                    {currentUserName.slice(0, 2).toUpperCase()}
                  </div>
                )}
              </div>
            )}
            <div className="absolute bottom-2.5 left-2.5 px-2.5 py-1 rounded-lg bg-slate-950/75 text-white text-xs font-semibold backdrop-blur-xs">
              {currentUserName} (You) {muted ? '· Muted' : ''}
            </div>
          </div>

          {/* Remote tiles */}
          {peers.map((peer) => (
            <RemoteVideoTile key={peer.socketId} peer={peer} />
          ))}
        </div>
      </div>

      {/* Controls */}
      <div className="pt-3 border-t border-slate-800 flex items-center justify-center gap-3 sm:gap-4">
        <button
          type="button"
          onClick={toggleMute}
          className={`p-3.5 rounded-full transition cursor-pointer ${
            muted ? 'bg-amber-500 text-white' : 'bg-slate-800 hover:bg-slate-700 text-white'
          }`}
          title={muted ? 'Unmute' : 'Mute'}
        >
          {muted ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
        </button>

        <button
          type="button"
          onClick={toggleCamera}
          className={`p-3.5 rounded-full transition cursor-pointer ${
            camOff ? 'bg-amber-500 text-white' : 'bg-slate-800 hover:bg-slate-700 text-white'
          }`}
          title={camOff ? 'Turn Camera On' : 'Turn Camera Off'}
        >
          {camOff ? <VideoOff className="w-5 h-5" /> : <Video className="w-5 h-5" />}
        </button>

        <button
          type="button"
          onClick={() => void toggleScreenShare()}
          className={`p-3.5 rounded-full transition cursor-pointer ${
            screenSharing ? 'bg-emerald-600 text-white' : 'bg-slate-800 hover:bg-slate-700 text-white'
          }`}
          title={screenSharing ? 'Stop Screen Share' : 'Share Screen'}
        >
          <MonitorUp className="w-5 h-5" />
        </button>

        <button
          type="button"
          onClick={leaveMeeting}
          className="px-6 py-3.5 rounded-full bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs flex items-center gap-2 cursor-pointer transition shadow-lg"
        >
          <PhoneOff className="w-5 h-5" />
          <span>Leave Meeting</span>
        </button>
      </div>
    </div>
  );
};
