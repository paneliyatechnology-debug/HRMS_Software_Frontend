'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Copy,
  Hand,
  LayoutGrid,
  Maximize2,
  MessageSquare,
  Mic,
  MicOff,
  Minimize2,
  MonitorUp,
  Phone,
  PhoneOff,
  Pin,
  PinOff,
  Send,
  Users,
  Video,
  VideoOff,
  X,
} from 'lucide-react';
import type { Socket } from 'socket.io-client';
import { api } from '../../lib/api';
import { getSharpAvatarUrl } from '../../lib/imageUtils';

export interface StartMeetingDetail {
  roomId: string;
  title: string;
  skipLobby?: boolean;
  meetingToken?: string;
  meetingId?: string;
  isHost?: boolean;
  scheduledEndAt?: string;
  callType?: 'audio' | 'video';
  groupId?: string;
  callId?: string;
  isCaller?: boolean;
  sourceMessageId?: string;
  messageCreatedAt?: string;
}

interface IncomingGroupCall {
  callId: string;
  groupId: string;
  roomId: string;
  groupName: string;
  groupAvatarUrl?: string;
  callType: 'audio' | 'video';
  fromUserId: string;
  fromName: string;
  fromAvatarUrl?: string;
}

interface PeerParticipant {
  socketId: string;
  userId: string;
  name: string;
  avatarUrl?: string;
  handRaised?: boolean;
  muted?: boolean;
  camOff?: boolean;
  screenSharing?: boolean;
  stream?: MediaStream;
}

interface MeetingChatMessage {
  id: string;
  senderId: string;
  senderName: string;
  text: string;
  createdAt: string;
}

const leftCallKeysStore = new Set<string>();
const leftGroupRoomsStore = new Map<string, number>();

export function getLeftGroupCallAt(roomId: string): number {
  return leftGroupRoomsStore.get(roomId) || 0;
}

export function hasLeftCallMessage(msgId: string): boolean {
  return leftCallKeysStore.has(msgId);
}

const RTC_CONFIG: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun2.l.google.com:19302' },
    ...(process.env.NEXT_PUBLIC_TURN_URL
      ? [
          {
            urls: process.env.NEXT_PUBLIC_TURN_URL,
            username: process.env.NEXT_PUBLIC_TURN_USER || undefined,
            credential: process.env.NEXT_PUBLIC_TURN_PASS || undefined,
          },
        ]
      : []),
  ],
};

function fmtDuration(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

const HD_VIDEO_CONSTRAINTS: MediaTrackConstraints = {
  width: { ideal: 1280, min: 640 },
  height: { ideal: 720, min: 360 },
  frameRate: { ideal: 30, min: 15 },
  facingMode: 'user',
};

const CLEAR_AUDIO_CONSTRAINTS: MediaTrackConstraints = {
  echoCancellation: true,
  noiseSuppression: true,
  autoGainControl: true,
};

async function tuneVideoSender(pc: RTCPeerConnection) {
  for (const sender of pc.getSenders()) {
    if (sender.track?.kind !== 'video') continue;
    try {
      const params = sender.getParameters();
      if (!params.encodings || params.encodings.length === 0) {
        params.encodings = [{}];
      }
      params.encodings[0].maxBitrate = 1_500_000;
      params.encodings[0].maxFramerate = 30;
      (params as RTCSetParameterOptions & { degradationPreference?: string }).degradationPreference = 'maintain-framerate';
      await sender.setParameters(params);
    } catch {
      // ignore if unsupported
    }
  }
}

const RemoteVideoTile: React.FC<{
  peer: PeerParticipant;
  isPinned: boolean;
  onTogglePin: () => void;
  compact?: boolean;
}> = ({ peer, isPinned, onTogglePin, compact = false }) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [, setTrackTick] = useState(0);

  useEffect(() => {
    const stream = peer.stream;
    if (!stream) return;
    if (videoRef.current) {
      if (videoRef.current.srcObject !== stream) {
        videoRef.current.srcObject = stream;
      }
      videoRef.current.play().catch(() => {});
    }
    if (audioRef.current) {
      if (audioRef.current.srcObject !== stream) {
        audioRef.current.srcObject = stream;
      }
      audioRef.current.play().catch(() => {});
    }
    const bump = () => setTrackTick((t) => t + 1);
    const tracks = stream.getVideoTracks();
    tracks.forEach((t) => {
      t.addEventListener('unmute', bump);
      t.addEventListener('mute', bump);
      t.addEventListener('ended', bump);
    });
    stream.addEventListener('addtrack', bump);
    stream.addEventListener('removetrack', bump);
    return () => {
      tracks.forEach((t) => {
        t.removeEventListener('unmute', bump);
        t.removeEventListener('mute', bump);
        t.removeEventListener('ended', bump);
      });
      stream.removeEventListener('addtrack', bump);
      stream.removeEventListener('removetrack', bump);
    };
  }, [peer.stream]);

  const hasVideo =
    (!peer.camOff || Boolean(peer.screenSharing)) &&
    Boolean(peer.stream?.getVideoTracks().some((t) => t.enabled && t.readyState === 'live'));

  useEffect(() => {
    if (hasVideo && videoRef.current) {
      videoRef.current.play().catch(() => {});
    }
  }, [hasVideo]);

  return (
    <div
      className={`group relative rounded-2xl bg-[#3c4043] overflow-hidden flex items-center justify-center border transition ${
        peer.handRaised ? 'border-amber-400 ring-2 ring-amber-400/40' : 'border-white/10'
      } ${compact ? 'min-h-[120px] h-32' : 'min-h-[210px]'}`}
    >
      {peer.stream && (
        <>
          <audio ref={audioRef} autoPlay playsInline />
          <video
            ref={videoRef}
            autoPlay
            muted
            playsInline
            onLoadedMetadata={() => videoRef.current?.play().catch(() => {})}
            className={`w-full h-full object-cover ${
              hasVideo ? '' : 'opacity-0 absolute inset-0 pointer-events-none'
            }`}
          />
        </>
      )}
      {!hasVideo && (
        <div className="flex flex-col items-center justify-center p-4">
          {peer.avatarUrl ? (
            <img
              src={getSharpAvatarUrl(peer.avatarUrl, 160)}
              alt={peer.name}
              className={`${compact ? 'w-11 h-11' : 'w-20 h-20'} rounded-full object-cover border-2 border-emerald-400/60`}
            />
          ) : (
            <div
              className={`${
                compact ? 'w-11 h-11 text-sm' : 'w-20 h-20 text-2xl'
              } rounded-full bg-[#2d6a4f] text-white font-bold flex items-center justify-center`}
            >
              {peer.name.slice(0, 2).toUpperCase()}
            </div>
          )}
        </div>
      )}

      {/* Top badges */}
      <div className="absolute top-2.5 right-2.5 flex items-center gap-1.5">
        {peer.handRaised && (
          <span className="px-2 py-1 rounded-full bg-amber-500 text-slate-950 text-[11px] font-bold flex items-center gap-1 shadow">
            <Hand className="w-3 h-3" />
            {!compact && <span>Raised</span>}
          </span>
        )}
        <button
          type="button"
          onClick={onTogglePin}
          className="p-1.5 rounded-full bg-black/50 hover:bg-black/75 text-white opacity-0 group-hover:opacity-100 transition cursor-pointer"
          title={isPinned ? 'Unpin' : 'Pin to Spotlight'}
        >
          {isPinned ? <PinOff className="w-3.5 h-3.5" /> : <Pin className="w-3.5 h-3.5" />}
        </button>
      </div>

      {/* Bottom name + mute pill */}
      <div className="absolute bottom-2.5 left-2.5 flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-black/60 text-white text-xs font-medium backdrop-blur-xs">
        {peer.muted && <MicOff className="w-3 h-3 text-rose-400 shrink-0" />}
        <span className="truncate max-w-[160px]">{peer.name}</span>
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
  const [lobby, setLobby] = useState<StartMeetingDetail | null>(null);
  const [meeting, setMeeting] = useState<StartMeetingDetail | null>(null);
  const [peers, setPeers] = useState<PeerParticipant[]>([]);
  const [muted, setMuted] = useState(false);
  const [camOff, setCamOff] = useState(false);
  const [handRaised, setHandRaised] = useState(false);
  const [screenSharing, setScreenSharing] = useState(false);
  const [minimized, setMinimized] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [pinnedId, setPinnedId] = useState<string | null>(null);
  const [sidePanel, setSidePanel] = useState<'people' | 'chat' | null>(null);
  const [chatMessages, setChatMessages] = useState<MeetingChatMessage[]>([]);
  const [chatInput, setChatInput] = useState('');
  const [unreadChat, setUnreadChat] = useState(0);
  const [joining, setJoining] = useState(false);
  const [pendingRequests, setPendingRequests] = useState<Array<{ userId: string; userName: string; userEmail?: string }>>([]);
  const [incomingGroupCall, setIncomingGroupCall] = useState<IncomingGroupCall | null>(null);

  const pcsRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const pendingIceRef = useRef<Map<string, RTCIceCandidateInit[]>>(new Map());
  const localStreamRef = useRef<MediaStream | null>(null);
  const screenStreamRef = useRef<MediaStream | null>(null);
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const lobbyVideoRef = useRef<HTMLVideoElement | null>(null);
  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const meetingRef = useRef<StartMeetingDetail | null>(null);
  meetingRef.current = meeting;
  const sidePanelRef = useRef(sidePanel);
  sidePanelRef.current = sidePanel;
  const hadPeersRef = useRef(false);
  const screenSharingRef = useRef(false);
  screenSharingRef.current = screenSharing;
  const wasCamOffBeforeShareRef = useRef(false);

  const markCallLeft = useCallback(
    (detail?: { roomId?: string; callId?: string; sourceMessageId?: string } | null) => {
      if (!detail) return;
      if (detail.callId) leftCallKeysStore.add(detail.callId);
      if (detail.sourceMessageId) leftCallKeysStore.add(detail.sourceMessageId);
      if (detail.roomId && detail.roomId.startsWith('group-')) {
        const leftAt = Date.now();
        leftGroupRoomsStore.set(detail.roomId, leftAt);
        window.dispatchEvent(
          new CustomEvent('hrms_meeting_left', {
            detail: {
              roomId: detail.roomId,
              callId: detail.callId,
              sourceMessageId: detail.sourceMessageId,
              leftAt,
            },
          }),
        );
      }
    },
    [],
  );

  const cleanupAll = useCallback(() => {
    for (const pc of pcsRef.current.values()) {
      pc.onicecandidate = null;
      pc.oniceconnectionstatechange = null;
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
    if (lobbyVideoRef.current) lobbyVideoRef.current.srcObject = null;
    setPeers([]);
    setMuted(false);
    setCamOff(false);
    setHandRaised(false);
    setScreenSharing(false);
    screenSharingRef.current = false;
    wasCamOffBeforeShareRef.current = false;
    setMinimized(false);
    setElapsedSec(0);
    setPinnedId(null);
    setSidePanel(null);
    setChatMessages([]);
    setChatInput('');
    setUnreadChat(0);
    setJoining(false);
    setPendingRequests([]);
    hadPeersRef.current = false;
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
    if (lobby && lobbyVideoRef.current && localStreamRef.current) {
      if (lobbyVideoRef.current.srcObject !== localStreamRef.current) {
        lobbyVideoRef.current.srcObject = localStreamRef.current;
      }
      lobbyVideoRef.current.play().catch(() => {});
    }
    if (meeting && localVideoRef.current) {
      const targetStream =
        screenSharing && screenStreamRef.current ? screenStreamRef.current : localStreamRef.current;
      if (localVideoRef.current.srcObject !== targetStream) {
        localVideoRef.current.srcObject = targetStream;
      }
      if (targetStream) {
        localVideoRef.current.play().catch(() => {});
      }
    }
  }, [lobby, meeting, minimized, camOff, screenSharing, pinnedId, sidePanel, peers.length]);

  useEffect(() => {
    if (sidePanel === 'chat') {
      setUnreadChat(0);
      chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [sidePanel, chatMessages.length]);

  const leaveMeeting = useCallback(() => {
    const active = meetingRef.current;
    if (active) {
      markCallLeft(active);
      if (socket) {
        socket.emit('meeting_leave', { roomId: active.roomId });
        if (active.roomId.startsWith('group-') && active.isCaller && active.groupId) {
          socket.emit('group_call_cancel', { callId: active.callId, groupId: active.groupId });
          socket.emit('meeting_end', { roomId: active.roomId });
          void api
            .sendGroupChat(active.groupId, {
              text: `📴 ${currentUserName} ended the Group ${active.callType === 'audio' ? 'Voice' : 'Video'} Call.`,
            })
            .catch(() => undefined);
        }
      }
    }
    cleanupAll();
    setMeeting(null);
    setLobby(null);
    setIncomingGroupCall(null);
  }, [socket, cleanupAll, markCallLeft, currentUserName]);

  const cancelLobby = useCallback(() => {
    cleanupAll();
    setLobby(null);
  }, [cleanupAll]);

  const getPeerConnection = useCallback(
    (
      targetSocketId: string,
      roomId: string,
      meta?: { userId: string; name: string; avatarUrl?: string },
      isOfferer = false,
    ) => {
      const existing = pcsRef.current.get(targetSocketId);
      if (existing && existing.signalingState !== 'closed' && existing.connectionState !== 'closed') {
        return existing;
      }
      if (existing) {
        pcsRef.current.delete(targetSocketId);
      }

      const pc = new RTCPeerConnection(RTC_CONFIG);
      const activeScreenTrack = screenSharingRef.current
        ? screenStreamRef.current?.getVideoTracks().find((t) => t.readyState === 'live') || null
        : null;
      const localAudioTracks = localStreamRef.current?.getAudioTracks() || [];
      const localVideoTracks = localStreamRef.current?.getVideoTracks() || [];

      localAudioTracks.forEach((track) => {
        if (localStreamRef.current) pc.addTrack(track, localStreamRef.current);
      });

      if (activeScreenTrack && screenStreamRef.current) {
        pc.addTrack(activeScreenTrack, screenStreamRef.current);
        void tuneVideoSender(pc);
      } else if (localVideoTracks.length > 0 && localStreamRef.current) {
        localVideoTracks.forEach((track) => {
          pc.addTrack(track, localStreamRef.current!);
        });
        void tuneVideoSender(pc);
      } else if (isOfferer) {
        if (localAudioTracks.length === 0) {
          pc.addTransceiver('audio', { direction: 'recvonly' });
        }
        pc.addTransceiver('video', { direction: 'recvonly' });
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

      pc.oniceconnectionstatechange = () => {
        if (pc.iceConnectionState === 'failed') {
          try {
            pc.restartIce?.();
          } catch {
            // ignore
          }
        }
      };

      const remoteStream = new MediaStream();
      pc.ontrack = (event) => {
        const incomingTracks =
          event.streams && event.streams.length ? event.streams[0].getTracks() : [event.track];
        incomingTracks.forEach((t) => {
          if (!remoteStream.getTracks().some((ex) => ex.id === t.id)) {
            remoteStream
              .getTracks()
              .filter((ex) => ex.kind === t.kind && ex.id !== t.id)
              .forEach((oldTrack) => remoteStream.removeTrack(oldTrack));
            remoteStream.addTrack(t);
          }
        });
        const updatedStream = new MediaStream(remoteStream.getTracks());
        setPeers((prev) => {
          const idx = prev.findIndex((p) => p.socketId === targetSocketId);
          if (idx >= 0) {
            const copy = [...prev];
            copy[idx] = { ...copy[idx], stream: updatedStream };
            return copy;
          }
          return [
            ...prev,
            {
              socketId: targetSocketId,
              userId: meta?.userId || '',
              name: meta?.name || 'Participant',
              avatarUrl: meta?.avatarUrl,
              stream: updatedStream,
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

  const ensureSocketConnected = useCallback(
    (sock: Socket | null, timeoutMs = 5000): Promise<boolean> => {
      if (!sock) return Promise.resolve(false);
      if (sock.connected) return Promise.resolve(true);
      return new Promise((resolve) => {
        let settled = false;
        const done = (ok: boolean) => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          sock.off('connect', onConnect);
          resolve(ok);
        };
        const onConnect = () => done(true);
        const timer = setTimeout(() => done(sock.connected), timeoutMs);
        sock.once('connect', onConnect);
        try {
          sock.connect();
        } catch {
          // ignore if already connecting
        }
      });
    },
    [],
  );

  const enterMeetingRoom = useCallback(
    async (target: StartMeetingDetail) => {
      if (!socket) {
        onToast({ title: 'Meeting', message: 'Meeting service is not ready yet. Please try again.', type: 'error' });
        return;
      }
      setJoining(true);
      const ready = await ensureSocketConnected(socket, 5000);
      if (!ready || !socket.connected) {
        setJoining(false);
        onToast({ title: 'Meeting', message: 'Could not connect to meeting server. Please try again.', type: 'error' });
        return;
      }
      setLobby(null);
      setMeeting(target);

      const hasLiveVideoTrack = Boolean(
        localStreamRef.current?.getVideoTracks().some((t) => t.enabled && t.readyState === 'live'),
      );
      const effectiveCamOff = target.callType === 'audio' ? true : !hasLiveVideoTrack;
      const effectiveMuted = !localStreamRef.current?.getAudioTracks().some((t) => t.enabled);
      setCamOff(effectiveCamOff);
      setMuted(effectiveMuted);
      socket.emit(
        'meeting_join',
        {
          roomId: target.roomId,
          title: target.title,
          muted: effectiveMuted,
          camOff: effectiveCamOff,
          meetingToken: target.meetingToken,
        },
        async (res: {
          ok?: boolean;
          peers?: PeerParticipant[];
          message?: string;
          isHost?: boolean;
          scheduledEndAt?: string;
          meetingId?: string;
        } | undefined) => {
          setJoining(false);
          if (!res?.ok) {
            onToast({
              title: 'Cannot Join Meeting',
              message: res?.message || 'Meeting access denied or expired.',
              type: 'error',
            });
            cleanupAll();
            setMeeting(null);
            return;
          }
          if (res.isHost !== undefined || res.scheduledEndAt || res.meetingId) {
            setMeeting((prev) =>
              prev
                ? {
                    ...prev,
                    isHost: res.isHost ?? prev.isHost,
                    scheduledEndAt: res.scheduledEndAt ?? prev.scheduledEndAt,
                    meetingId: res.meetingId ?? prev.meetingId,
                  }
                : prev,
            );
          }
          if (res.isHost ?? target.isHost) {
            try {
              const details = await api.getMeetingDetails(target.roomId);
              const pending = Array.isArray(details?.attendance)
                ? details.attendance
                    .filter((p: any) => p.approvalStatus === 'PENDING')
                    .map((p: any) => ({
                      userId: String(p.userId),
                      userName: String(p.userName || 'Participant'),
                      userEmail: p.userEmail || undefined,
                    }))
                : [];
              setPendingRequests(pending);
            } catch {
              // ignore
            }
          }
          const existingPeers = Array.isArray(res.peers) ? res.peers : [];
          if (existingPeers.length > 0) hadPeersRef.current = true;
          setPeers(existingPeers);
          for (const peer of existingPeers) {
            const pc = getPeerConnection(peer.socketId, target.roomId, peer, true);
            const offer = await pc.createOffer();
            await pc.setLocalDescription(offer);
            socket.emit('meeting_signal', {
              roomId: target.roomId,
              targetSocketId: peer.socketId,
              signal: { type: 'offer', sdp: { type: offer.type, sdp: offer.sdp } },
            });
          }
        },
      );
    },
    [socket, muted, camOff, getPeerConnection, onToast, ensureSocketConnected],
  );

  // Open Pre-Join Lobby on hrms_start_meeting
  useEffect(() => {
    const onStartMeeting = async (event: Event) => {
      const detail = (event as CustomEvent<StartMeetingDetail>).detail;
      if (!detail?.roomId) {
        onToast({ title: 'Meeting', message: 'Invalid meeting room.', type: 'error' });
        return;
      }
      if (detail.isCaller && detail.roomId.startsWith('group-')) {
        leftGroupRoomsStore.delete(detail.roomId);
      } else {
        if (
          (detail.sourceMessageId && leftCallKeysStore.has(detail.sourceMessageId)) ||
          (detail.callId && leftCallKeysStore.has(detail.callId))
        ) {
          onToast({
            title: 'Call Left',
            message: 'You have already left this call and cannot rejoin.',
            type: 'info',
          });
          return;
        }
        if (detail.roomId.startsWith('group-')) {
          const leftAt = leftGroupRoomsStore.get(detail.roomId);
          if (leftAt) {
            const msgTime = detail.messageCreatedAt ? new Date(detail.messageCreatedAt).getTime() : 0;
            if (!msgTime || msgTime <= leftAt) {
              onToast({
                title: 'Call Left',
                message: 'You have already left this call and cannot rejoin.',
                type: 'info',
              });
              return;
            }
          }
        }
      }
      if (socket && !socket.connected) {
        try {
          socket.connect();
        } catch {
          // ignore if already connecting
        }
      }
      if (meetingRef.current || lobby) {
        onToast({ title: 'Meeting', message: 'You are already in a meeting.', type: 'info' });
        return;
      }
      let stream: MediaStream | null = null;
      const isAudioOnly = detail.callType === 'audio';
      setMuted(false);
      setCamOff(isAudioOnly);
      if (typeof navigator !== 'undefined' && navigator.mediaDevices?.getUserMedia) {
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            audio: CLEAR_AUDIO_CONSTRAINTS,
            video: isAudioOnly ? false : HD_VIDEO_CONSTRAINTS,
          });
          if (isAudioOnly) setCamOff(true);
        } catch {
          try {
            stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: !isAudioOnly });
            if (isAudioOnly) setCamOff(true);
          } catch {
            try {
              stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
              setCamOff(true);
            } catch {
              stream = null;
            }
          }
        }
      }

      if (!stream) {
        setMuted(true);
        setCamOff(true);
        onToast({
          title: 'View-Only Mode',
          message: 'Camera/Mic requires HTTPS or localhost. Joined in listen & view-only mode.',
          type: 'info',
        });
      }

      localStreamRef.current = stream;
      if (detail.skipLobby) {
        enterMeetingRoom(detail);
      } else {
        setLobby(detail);
      }
    };

    window.addEventListener('hrms_start_meeting', onStartMeeting);
    return () => window.removeEventListener('hrms_start_meeting', onStartMeeting);
  }, [socket, lobby, enterMeetingRoom, cleanupAll, onToast]);

  // Listen for WhatsApp-style incoming group call rings
  useEffect(() => {
    const onGroupCallEvent = (event: Event) => {
      const data = (event as CustomEvent).detail || {};
      const type = String(data.type || '');
      if (type === 'group_call_ring') {
        if (meetingRef.current || lobby) return;
        const ringRoomId = String(data.roomId || `group-${data.groupId || ''}`);
        leftGroupRoomsStore.delete(ringRoomId);
        setIncomingGroupCall({
          callId: String(data.callId || ''),
          groupId: String(data.groupId || ''),
          roomId: ringRoomId,
          groupName: String(data.groupName || 'Group Call'),
          groupAvatarUrl: data.groupAvatarUrl ? String(data.groupAvatarUrl) : undefined,
          callType: data.callType === 'audio' ? 'audio' : 'video',
          fromUserId: String(data.fromUserId || ''),
          fromName: String(data.fromName || 'Staff Member'),
          fromAvatarUrl: data.fromAvatarUrl ? String(data.fromAvatarUrl) : undefined,
        });
      } else if (type === 'group_call_cancel') {
        const cancelRoomId = data.groupId
          ? `group-${String(data.groupId)}`
          : incomingGroupCall?.roomId || meetingRef.current?.roomId;
        if (cancelRoomId || data.callId) {
          markCallLeft({
            roomId: cancelRoomId,
            callId: data.callId ? String(data.callId) : undefined,
          });
        }
        setIncomingGroupCall((prev) =>
          prev && (prev.callId === String(data.callId || '') || (cancelRoomId && prev.roomId === cancelRoomId))
            ? null
            : prev,
        );
        const activeCall = meetingRef.current;
        if (
          activeCall &&
          !activeCall.isCaller &&
          ((cancelRoomId && activeCall.roomId === cancelRoomId) ||
            (data.callId && activeCall.callId === String(data.callId)))
        ) {
          markCallLeft(activeCall);
          socket?.emit('meeting_leave', { roomId: activeCall.roomId });
          cleanupAll();
          setMeeting(null);
          onToast({
            title: 'Call Ended',
            message: 'The host ended the group call.',
            type: 'info',
          });
        }
      } else if (type === 'group_call_decline') {
        const active = meetingRef.current;
        if (active && active.isCaller && active.groupId === String(data.groupId || '')) {
          onToast({
            title: 'Group Call',
            message: `${String(data.fromName || 'Member')} declined the call.`,
            type: 'info',
          });
        }
      }
    };

    window.addEventListener('hrms_group_call_event', onGroupCallEvent);
    return () => window.removeEventListener('hrms_group_call_event', onGroupCallEvent);
  }, [lobby, onToast]);

  // Listen to meeting signaling, chat, raise-hand, and state events
  useEffect(() => {
    const onMeetingEvent = async (event: Event) => {
      const data = (event as CustomEvent).detail || {};
      const active = meetingRef.current;
      if (!active || data.roomId !== active.roomId) return;
      const type = String(data.type || '');

      if (type === 'meeting_peer_joined') {
        hadPeersRef.current = true;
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
                  handRaised: Boolean(data.handRaised),
                  muted: Boolean(data.muted),
                  camOff: Boolean(data.camOff),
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
        setPinnedId((prev) => (prev === sid ? null : prev));
        setPeers((prev) => {
          const next = prev.filter((p) => p.socketId !== sid);
          if (active.roomId.startsWith('group-') && hadPeersRef.current && next.length === 0) {
            setTimeout(() => {
              if (meetingRef.current?.roomId === active.roomId) {
                markCallLeft(active);
                socket?.emit('meeting_leave', { roomId: active.roomId });
                cleanupAll();
                setMeeting(null);
                onToast({ title: 'Call Ended', message: 'Everyone left the group call.', type: 'info' });
              }
            }, 0);
          }
          return next;
        });
        return;
      }

      if (type === 'meeting_hand') {
        const sid = String(data.socketId || '');
        const raised = Boolean(data.raised);
        setPeers((prev) => prev.map((p) => (p.socketId === sid ? { ...p, handRaised: raised } : p)));
        if (raised && sid !== socket?.id) {
          onToast({ title: 'Hand Raised', message: `${data.name || 'Participant'} raised their hand.`, type: 'info' });
        }
        return;
      }

      if (type === 'meeting_state') {
        const sid = String(data.socketId || '');
        setPeers((prev) =>
          prev.map((p) =>
            p.socketId === sid
              ? {
                  ...p,
                  ...(data.muted !== undefined ? { muted: Boolean(data.muted) } : {}),
                  ...(data.camOff !== undefined ? { camOff: Boolean(data.camOff) } : {}),
                  ...(data.screenSharing !== undefined ? { screenSharing: Boolean(data.screenSharing) } : {}),
                }
              : p,
          ),
        );
        return;
      }

      if (type === 'meeting_ended' || type === 'meeting_expired' || type === 'meeting_kicked') {
        markCallLeft(active);
        onToast({
          title: type === 'meeting_expired' ? 'Meeting Expired' : type === 'meeting_kicked' ? 'Removed' : 'Meeting Ended',
          message: String(data.reason || 'This meeting session has ended.'),
          type: 'info',
        });
        cleanupAll();
        setMeeting(null);
        setLobby(null);
        return;
      }

      if (type === 'meeting_extended') {
        if (data.scheduledEndAt) {
          setMeeting((prev) => (prev ? { ...prev, scheduledEndAt: String(data.scheduledEndAt) } : prev));
        }
        onToast({
          title: 'Meeting Extended',
          message: 'Host extended the scheduled meeting end time.',
          type: 'success',
        });
        return;
      }

      if (type === 'meeting_join_request' && active.isHost && data.userId) {
        const reqUser = {
          userId: String(data.userId),
          userName: String(data.userName || 'Staff Member'),
          userEmail: data.userEmail ? String(data.userEmail) : undefined,
        };
        setPendingRequests((prev) =>
          prev.some((r) => r.userId === reqUser.userId) ? prev : [...prev, reqUser],
        );
        return;
      }

      if (type === 'meeting_approval_updated' && data.userId) {
        setPendingRequests((prev) => prev.filter((r) => r.userId !== String(data.userId)));
        return;
      }

      if (type === 'meeting_chat') {
        const msg: MeetingChatMessage = {
          id: String(data.id || Date.now()),
          senderId: String(data.senderId || ''),
          senderName: String(data.senderName || 'Participant'),
          text: String(data.text || ''),
          createdAt: String(data.createdAt || new Date().toISOString()),
        };
        setChatMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
        if (sidePanelRef.current !== 'chat') {
          setUnreadChat((u) => u + 1);
        }
        return;
      }

      if (type === 'meeting_signal' && data.fromSocketId && data.signal) {
        const fromSid = String(data.fromSocketId);
        const sig = data.signal as {
          type?: string;
          sdp?: RTCSessionDescriptionInit | string;
          candidate?: RTCIceCandidateInit & { sdpMlineIndex?: number };
        };
        const pc = getPeerConnection(fromSid, active.roomId, {
          userId: String(data.fromUserId || ''),
          name: String(data.fromName || 'Participant'),
          avatarUrl: data.fromAvatarUrl ? String(data.fromAvatarUrl) : undefined,
        });

        try {
          if (sig.type === 'offer' && sig.sdp) {
            const desc: RTCSessionDescriptionInit =
              typeof sig.sdp === 'string' ? { type: 'offer', sdp: sig.sdp } : sig.sdp;
            const polite = (socket?.id || '') < fromSid;
            if (pc.signalingState !== 'stable') {
              if (!polite) {
                return;
              }
              await pc.setLocalDescription({ type: 'rollback' }).catch(() => {});
            }
            await pc.setRemoteDescription(new RTCSessionDescription(desc));
            await flushIce(fromSid, pc);
            const answer = await pc.createAnswer();
            await pc.setLocalDescription(answer);
            socket?.emit('meeting_signal', {
              roomId: active.roomId,
              targetSocketId: fromSid,
              signal: { type: 'answer', sdp: { type: answer.type, sdp: answer.sdp } },
            });
          } else if (sig.type === 'answer' && sig.sdp) {
            if (pc.signalingState === 'have-local-offer') {
              const desc: RTCSessionDescriptionInit =
                typeof sig.sdp === 'string' ? { type: 'answer', sdp: sig.sdp } : sig.sdp;
              await pc.setRemoteDescription(new RTCSessionDescription(desc));
              await flushIce(fromSid, pc);
            }
          } else if ((sig.type === 'ice' || sig.type === 'candidate') && sig.candidate) {
            const rawCand = sig.candidate;
            const normalizedCand: RTCIceCandidateInit = {
              candidate: rawCand.candidate,
              sdpMid: rawCand.sdpMid,
              sdpMLineIndex: rawCand.sdpMLineIndex ?? rawCand.sdpMlineIndex,
            };
            if (pc.remoteDescription) {
              await pc.addIceCandidate(new RTCIceCandidate(normalizedCand)).catch(() => {});
            } else {
              const list = pendingIceRef.current.get(fromSid) || [];
              list.push(normalizedCand);
              pendingIceRef.current.set(fromSid, list);
            }
          }
        } catch {
          // ignore malformed remote signal
        }
      }
    };

    window.addEventListener('hrms_meeting_event', onMeetingEvent);
    return () => window.removeEventListener('hrms_meeting_event', onMeetingEvent);
  }, [socket, getPeerConnection, flushIce, onToast]);

  const toggleMute = () => {
    if (!localStreamRef.current) return;
    const next = !muted;
    localStreamRef.current.getAudioTracks().forEach((t) => {
      t.enabled = !next;
    });
    setMuted(next);
    if (meeting && socket) {
      socket.emit('meeting_state', { roomId: meeting.roomId, muted: next });
    }
  };

  const publishVideoTrackToPeers = async (
    newTrack: MediaStreamTrack | null,
    streamForTrack: MediaStream | null,
  ) => {
    const activeRoomId = meetingRef.current?.roomId;
    for (const [sid, pc] of pcsRef.current.entries()) {
      if (pc.signalingState === 'closed' || pc.connectionState === 'closed') continue;
      const videoTransceiver = pc
        .getTransceivers()
        .find((tr) => tr.sender.track?.kind === 'video' || tr.receiver.track?.kind === 'video');

      if (videoTransceiver) {
        await videoTransceiver.sender.replaceTrack(newTrack).catch(() => {});
        const needsRenegotiation =
          Boolean(newTrack) &&
          (videoTransceiver.direction === 'recvonly' || videoTransceiver.direction === 'inactive');
        if (needsRenegotiation) {
          videoTransceiver.direction = 'sendrecv';
          if (activeRoomId && socket) {
            try {
              const offer = await pc.createOffer();
              await pc.setLocalDescription(offer);
              socket.emit('meeting_signal', {
                roomId: activeRoomId,
                targetSocketId: sid,
                signal: { type: 'offer', sdp: { type: offer.type, sdp: offer.sdp } },
              });
            } catch {
              // ignore
            }
          }
        }
      } else if (newTrack && streamForTrack) {
        pc.addTrack(newTrack, streamForTrack);
        if (activeRoomId && socket) {
          try {
            const offer = await pc.createOffer();
            await pc.setLocalDescription(offer);
            socket.emit('meeting_signal', {
              roomId: activeRoomId,
              targetSocketId: sid,
              signal: { type: 'offer', sdp: { type: offer.type, sdp: offer.sdp } },
            });
          } catch {
            // ignore
          }
        }
      }
      if (newTrack) {
        void tuneVideoSender(pc);
      }
    }
  };

  const toggleCamera = async () => {
    const next = !camOff;
    if (!next) {
      const existingTracks = localStreamRef.current?.getVideoTracks() || [];
      const hasLiveTrack = existingTracks.some((t) => t.readyState === 'live');
      if (!hasLiveTrack && typeof navigator !== 'undefined' && navigator.mediaDevices?.getUserMedia) {
        try {
          const camStream = await navigator.mediaDevices.getUserMedia({ video: HD_VIDEO_CONSTRAINTS });
          const newTrack = camStream.getVideoTracks()[0];
          if (newTrack) {
            if (!localStreamRef.current) {
              localStreamRef.current = new MediaStream([newTrack]);
            } else {
              existingTracks.forEach((t) => {
                localStreamRef.current?.removeTrack(t);
                t.stop();
              });
              localStreamRef.current.addTrack(newTrack);
            }
            if (localVideoRef.current && localStreamRef.current && !screenSharingRef.current) {
              localVideoRef.current.srcObject = localStreamRef.current;
              localVideoRef.current.play().catch(() => {});
            }
            if (lobbyVideoRef.current && localStreamRef.current) {
              lobbyVideoRef.current.srcObject = localStreamRef.current;
              lobbyVideoRef.current.play().catch(() => {});
            }
            if (!screenSharingRef.current) {
              await publishVideoTrackToPeers(newTrack, localStreamRef.current);
            }
          }
        } catch {
          onToast({
            title: 'Camera Unavailable',
            message: 'Could not access camera. Check browser permissions or HTTPS.',
            type: 'error',
          });
          return;
        }
      } else {
        existingTracks.forEach((t) => {
          t.enabled = true;
        });
        if (localVideoRef.current && localStreamRef.current && !screenSharingRef.current) {
          localVideoRef.current.srcObject = localStreamRef.current;
          localVideoRef.current.play().catch(() => {});
        }
        if (!screenSharingRef.current && existingTracks[0] && localStreamRef.current) {
          await publishVideoTrackToPeers(existingTracks[0], localStreamRef.current);
        }
      }
    } else {
      localStreamRef.current?.getVideoTracks().forEach((t) => {
        t.enabled = false;
      });
    }
    setCamOff(next);
    if (meeting && socket) {
      socket.emit('meeting_state', { roomId: meeting.roomId, camOff: next });
    }
  };

  const toggleRaiseHand = () => {
    if (!meeting || !socket) return;
    const next = !handRaised;
    setHandRaised(next);
    socket.emit('meeting_hand', { roomId: meeting.roomId, raised: next });
  };

  const stopScreenShare = async () => {
    screenStreamRef.current?.getTracks().forEach((t) => t.stop());
    screenStreamRef.current = null;
    const camTrack = !wasCamOffBeforeShareRef.current
      ? localStreamRef.current?.getVideoTracks().find((t) => t.readyState === 'live') || null
      : null;
    await publishVideoTrackToPeers(camTrack, camTrack ? localStreamRef.current : null);
    if (localVideoRef.current && localStreamRef.current) {
      localVideoRef.current.srcObject = localStreamRef.current;
    }
    screenSharingRef.current = false;
    setScreenSharing(false);
    const activeRoomId = meetingRef.current?.roomId;
    if (activeRoomId && socket) {
      socket.emit('meeting_state', {
        roomId: activeRoomId,
        camOff: wasCamOffBeforeShareRef.current,
        screenSharing: false,
      });
    }
  };

  const toggleScreenShare = async () => {
    if (screenSharingRef.current) {
      await stopScreenShare();
      return;
    }

    try {
      const screenStream = await navigator.mediaDevices.getDisplayMedia({ video: true });
      const screenTrack = screenStream.getVideoTracks()[0];
      if (!screenTrack) {
        screenStream.getTracks().forEach((t) => t.stop());
        return;
      }
      wasCamOffBeforeShareRef.current = camOff;
      screenStreamRef.current = screenStream;
      screenSharingRef.current = true;
      await publishVideoTrackToPeers(screenTrack, screenStream);
      if (localVideoRef.current) {
        localVideoRef.current.srcObject = screenStream;
        localVideoRef.current.play().catch(() => {});
      }
      screenTrack.onended = () => {
        if (screenSharingRef.current) {
          void stopScreenShare();
        }
      };
      setScreenSharing(true);
      setPinnedId('__local__');
      const activeRoomId = meetingRef.current?.roomId;
      if (activeRoomId && socket) {
        socket.emit('meeting_state', {
          roomId: activeRoomId,
          camOff: false,
          screenSharing: true,
        });
      }
    } catch {
      // user cancelled screen share
    }
  };

  const sendMeetingChat = (e: React.FormEvent) => {
    e.preventDefault();
    const text = chatInput.trim();
    if (!text || !meeting || !socket) return;
    socket.emit('meeting_chat', { roomId: meeting.roomId, text });
    setChatInput('');
  };

  // 1. Pre-Join Lobby (Google Meet Green Room)
  if (lobby) {
    return (
      <div className="fixed inset-0 z-[300] bg-[#202124]/95 flex items-center justify-center p-4">
        <div className="w-full max-w-3xl rounded-3xl bg-[#292a2d] border border-white/10 shadow-2xl overflow-hidden grid grid-cols-1 md:grid-cols-5">
          <div className="md:col-span-3 p-5 bg-[#202124] flex flex-col items-center justify-center relative min-h-[280px]">
            <video
              ref={lobbyVideoRef}
              autoPlay
              muted
              playsInline
              className={`w-full h-64 rounded-2xl object-cover bg-slate-900 ${camOff ? 'hidden' : ''}`}
            />
            {camOff && (
              <div className="w-full h-64 rounded-2xl bg-[#3c4043] flex flex-col items-center justify-center">
                {currentUserAvatar ? (
                  <img
                    src={getSharpAvatarUrl(currentUserAvatar, 160)}
                    alt={currentUserName}
                    className="w-20 h-20 rounded-full object-cover border-2 border-emerald-400"
                  />
                ) : (
                  <div className="w-20 h-20 rounded-full bg-[#2d6a4f] text-white font-bold text-2xl flex items-center justify-center">
                    {currentUserName.slice(0, 2).toUpperCase()}
                  </div>
                )}
                <p className="text-xs text-slate-300 mt-3">Camera is off</p>
              </div>
            )}
            <div className="mt-4 flex items-center gap-3">
              <button
                type="button"
                onClick={toggleMute}
                className={`p-3 rounded-full transition cursor-pointer ${
                  muted ? 'bg-[#ea4335] text-white' : 'bg-[#3c4043] hover:bg-[#4c5054] text-white'
                }`}
                title={muted ? 'Turn on mic' : 'Turn off mic'}
              >
                {muted ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
              </button>
              <button
                type="button"
                onClick={toggleCamera}
                className={`p-3 rounded-full transition cursor-pointer ${
                  camOff ? 'bg-[#ea4335] text-white' : 'bg-[#3c4043] hover:bg-[#4c5054] text-white'
                }`}
                title={camOff ? 'Turn on camera' : 'Turn off camera'}
              >
                {camOff ? <VideoOff className="w-5 h-5" /> : <Video className="w-5 h-5" />}
              </button>
            </div>
          </div>

          <div className="md:col-span-2 p-6 flex flex-col justify-between text-white">
            <div>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/20 text-emerald-300 text-[11px] font-bold">
                <Video className="w-3 h-3" /> Ready to join
              </span>
              <h3 className="text-lg font-bold mt-3 leading-snug">{lobby.title}</h3>
              <p className="text-xs text-slate-400 mt-1 font-mono">Meeting ID: {lobby.roomId}</p>
              <p className="text-xs text-slate-300 mt-4">
                Check your audio and video before entering the room.
              </p>
            </div>

            <div className="space-y-2.5 pt-6">
              <button
                type="button"
                disabled={joining}
                onClick={() => enterMeetingRoom(lobby)}
                className="w-full py-3 rounded-full bg-[#1a73e8] hover:bg-[#1765cc] text-white text-sm font-bold cursor-pointer transition shadow-lg disabled:opacity-50"
              >
                {joining ? 'Joining...' : 'Join Now'}
              </button>
              <button
                type="button"
                onClick={cancelLobby}
                className="w-full py-2.5 rounded-full bg-white/10 hover:bg-white/15 text-slate-200 text-xs font-semibold cursor-pointer transition"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (!meeting) {
    if (incomingGroupCall) {
      return (
        <div className="fixed bottom-5 right-5 sm:top-5 sm:bottom-auto z-[310] w-[calc(100vw-2rem)] max-w-sm rounded-2xl bg-[#111827] text-white border border-emerald-500/30 shadow-2xl p-4 animate-in fade-in slide-in-from-top-3">
          <div className="flex items-center gap-3.5">
            {incomingGroupCall.groupAvatarUrl || incomingGroupCall.fromAvatarUrl ? (
              <img
                src={getSharpAvatarUrl(incomingGroupCall.groupAvatarUrl || incomingGroupCall.fromAvatarUrl || '', 128)}
                alt={incomingGroupCall.groupName}
                className="w-12 h-12 rounded-full object-cover border-2 border-emerald-400 shrink-0"
              />
            ) : (
              <div className="w-12 h-12 rounded-full bg-[#166534] text-white font-bold text-base flex items-center justify-center border-2 border-emerald-400 shrink-0">
                {incomingGroupCall.groupName.slice(0, 2).toUpperCase()}
              </div>
            )}
            <div className="min-w-0 flex-1">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-400 flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping" />
                <span>
                  Incoming Group {incomingGroupCall.callType === 'audio' ? 'Voice' : 'Video'} Call
                </span>
              </p>
              <h4 className="text-sm font-bold text-white truncate mt-0.5">{incomingGroupCall.groupName}</h4>
              <p className="text-xs text-slate-300 truncate">{incomingGroupCall.fromName} is calling...</p>
            </div>
          </div>

          <div className="mt-4 flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => {
                if (socket) {
                  socket.emit('group_call_decline', {
                    callId: incomingGroupCall.callId,
                    groupId: incomingGroupCall.groupId,
                    toUserId: incomingGroupCall.fromUserId,
                  });
                }
                setIncomingGroupCall(null);
              }}
              className="flex-1 h-10 rounded-xl bg-[#ea4335] hover:bg-[#d93025] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer transition"
            >
              <PhoneOff className="w-4 h-4" />
              <span>Decline</span>
            </button>
            <button
              type="button"
              onClick={() => {
                const target = incomingGroupCall;
                setIncomingGroupCall(null);
                window.dispatchEvent(
                  new CustomEvent('hrms_start_meeting', {
                    detail: {
                      roomId: target.roomId,
                      title: target.groupName,
                      skipLobby: true,
                      callType: target.callType,
                      groupId: target.groupId,
                      callId: target.callId,
                      isCaller: false,
                    },
                  }),
                );
              }}
              className="flex-1 h-10 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer transition shadow-md"
            >
              {incomingGroupCall.callType === 'audio' ? <Phone className="w-4 h-4" /> : <Video className="w-4 h-4" />}
              <span>Join Call</span>
            </button>
          </div>
        </div>
      );
    }
    return null;
  }

  if (minimized) {
    return (
      <div className="fixed bottom-5 right-5 z-[300] rounded-2xl bg-[#202124] text-white border border-white/15 shadow-2xl px-4 py-2.5 flex items-center gap-3">
        <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse" />
        <div className="text-xs">
          <div className="font-bold truncate max-w-[140px]">{meeting.title}</div>
          <div className="text-slate-300 text-[11px]">
            {peers.length + 1} in meet Â· {fmtDuration(elapsedSec)}
          </div>
        </div>
        <button
          type="button"
          onClick={() => setMinimized(false)}
          className="p-1.5 rounded-lg bg-[#3c4043] hover:bg-[#4c5054] text-white cursor-pointer"
          title="Expand"
        >
          <Maximize2 className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={leaveMeeting}
          className="p-1.5 rounded-lg bg-[#ea4335] hover:bg-[#d93025] text-white cursor-pointer"
          title="Leave Meeting"
        >
          <PhoneOff className="w-3.5 h-3.5" />
        </button>
      </div>
    );
  }

  const totalCount = peers.length + 1;
  const pinnedPeer = pinnedId && pinnedId !== '__local__' ? peers.find((p) => p.socketId === pinnedId) : null;
  const isSpotlight = Boolean(pinnedId === '__local__' || pinnedPeer);

  const localTile = (compact = false) => (
    <div
      className={`group relative rounded-2xl bg-[#3c4043] overflow-hidden flex items-center justify-center border transition ${
        handRaised ? 'border-amber-400 ring-2 ring-amber-400/40' : 'border-emerald-500/40'
      } ${compact ? 'min-h-[120px] h-32' : 'min-h-[210px]'}`}
    >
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
              src={getSharpAvatarUrl(currentUserAvatar, 160)}
              alt={currentUserName}
              className={`${compact ? 'w-11 h-11' : 'w-20 h-20'} rounded-full object-cover border-2 border-emerald-400/60`}
            />
          ) : (
            <div
              className={`${
                compact ? 'w-11 h-11 text-sm' : 'w-20 h-20 text-2xl'
              } rounded-full bg-[#2d6a4f] text-white font-bold flex items-center justify-center`}
            >
              {currentUserName.slice(0, 2).toUpperCase()}
            </div>
          )}
        </div>
      )}
      <div className="absolute top-2.5 right-2.5 flex items-center gap-1.5">
        {handRaised && (
          <span className="px-2 py-1 rounded-full bg-amber-500 text-slate-950 text-[11px] font-bold flex items-center gap-1 shadow">
            <Hand className="w-3 h-3" />
            {!compact && <span>Raised</span>}
          </span>
        )}
        <button
          type="button"
          onClick={() => setPinnedId((prev) => (prev === '__local__' ? null : '__local__'))}
          className="p-1.5 rounded-full bg-black/50 hover:bg-black/75 text-white opacity-0 group-hover:opacity-100 transition cursor-pointer"
          title={pinnedId === '__local__' ? 'Unpin' : 'Pin to Spotlight'}
        >
          {pinnedId === '__local__' ? <PinOff className="w-3.5 h-3.5" /> : <Pin className="w-3.5 h-3.5" />}
        </button>
      </div>
      <div className="absolute bottom-2.5 left-2.5 flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-black/60 text-white text-xs font-medium backdrop-blur-xs">
        {muted && <MicOff className="w-3 h-3 text-rose-400 shrink-0" />}
        <span>{currentUserName} (You)</span>
      </div>
    </div>
  );

  const gridCols =
    totalCount === 1
      ? 'grid-cols-1 max-w-2xl mx-auto w-full'
      : totalCount === 2
        ? 'grid-cols-1 sm:grid-cols-2'
        : totalCount <= 4
          ? 'grid-cols-1 sm:grid-cols-2'
          : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3';

  const isGroupCall = meeting.roomId.startsWith('group-');

  if (isGroupCall) {
    return (
      <div className="fixed inset-0 z-[300] bg-gradient-to-b from-[#0b1f17] via-[#0f291e] to-[#081711] flex flex-col text-white">
        {/* WhatsApp-style Group Call Top Bar */}
        <div className="px-4 sm:px-6 py-3.5 border-b border-white/10 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-full bg-emerald-500/20 border border-emerald-400/30 text-emerald-300 flex items-center justify-center shrink-0">
              {meeting.callType === 'audio' ? <Phone className="w-4 h-4" /> : <Video className="w-4 h-4" />}
            </div>
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-bold text-white truncate">{meeting.title}</h3>
              <p className="text-xs text-emerald-300/80 font-mono">
                {peers.length === 0 ? 'Calling...' : `${peers.length + 1} in call Â· ${fmtDuration(elapsedSec)}`}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setMinimized(true)}
            className="p-2.5 rounded-full bg-white/10 hover:bg-white/20 text-white cursor-pointer transition"
            title="Minimize"
          >
            <Minimize2 className="w-4 h-4" />
          </button>
        </div>

        {/* Participant Video / Avatar Grid */}
        <div className="flex-1 min-h-0 p-4 sm:p-6 overflow-y-auto">
          <div className={`grid ${gridCols} gap-3.5 h-full content-center`}>
            {localTile(false)}
            {peers.map((peer) => (
              <RemoteVideoTile
                key={peer.socketId}
                peer={peer}
                isPinned={false}
                onTogglePin={() => setPinnedId((prev) => (prev === peer.socketId ? null : peer.socketId))}
              />
            ))}
          </div>
        </div>

        {/* WhatsApp-style Bottom Call Bar */}
        <div className="pb-6 pt-2 px-4 flex items-center justify-center shrink-0">
          <div className="inline-flex items-center gap-4 px-6 py-3 rounded-full bg-[#132c22]/95 border border-white/10 shadow-2xl">
            <button
              type="button"
              onClick={toggleMute}
              className={`w-12 h-12 rounded-full flex items-center justify-center transition cursor-pointer ${
                muted ? 'bg-white text-slate-900' : 'bg-white/15 hover:bg-white/25 text-white'
              }`}
              title={muted ? 'Unmute' : 'Mute'}
            >
              {muted ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
            </button>

            <button
              type="button"
              onClick={() => void toggleCamera()}
              className={`w-12 h-12 rounded-full flex items-center justify-center transition cursor-pointer ${
                camOff ? 'bg-white/15 hover:bg-white/25 text-white' : 'bg-emerald-500 text-white'
              }`}
              title={camOff ? 'Turn on camera' : 'Turn off camera'}
            >
              {camOff ? <VideoOff className="w-5 h-5" /> : <Video className="w-5 h-5" />}
            </button>

            <button
              type="button"
              onClick={leaveMeeting}
              className="w-14 h-12 rounded-full bg-[#ea4335] hover:bg-[#d93025] text-white flex items-center justify-center cursor-pointer transition shadow-lg"
              title="End call"
            >
              <PhoneOff className="w-5 h-5" />
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-[300] bg-[#202124] flex flex-col text-white">
      {/* Host Join Request Banner */}
      {meeting.isHost && meeting.meetingId && pendingRequests.length > 0 && (
        <div className="mx-3 sm:mx-4 mt-3 rounded-2xl bg-[#292a2d] border border-emerald-500/40 px-4 py-3 flex flex-wrap items-center justify-between gap-3 shadow-xl">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse shrink-0" />
            <div className="text-xs min-w-0">
              <p className="font-bold text-white truncate">
                {pendingRequests[0].userName} wants to join this meeting
                {pendingRequests.length > 1 ? ` (+${pendingRequests.length - 1} more)` : ''}
              </p>
              {pendingRequests[0].userEmail && (
                <p className="text-[11px] text-slate-300 truncate">{pendingRequests[0].userEmail}</p>
              )}
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={async () => {
                const target = pendingRequests[0];
                try {
                  await api.decideMeetingParticipant(meeting.meetingId!, target.userId, 'REJECTED');
                  setPendingRequests((prev) => prev.filter((r) => r.userId !== target.userId));
                } catch (err: any) {
                  onToast({ title: 'Error', message: err?.message || 'Could not deny request.', type: 'error' });
                }
              }}
              className="px-3 py-1.5 rounded-xl bg-white/10 hover:bg-rose-600 text-xs font-semibold text-white cursor-pointer transition"
            >
              Deny
            </button>
            <button
              type="button"
              onClick={async () => {
                const target = pendingRequests[0];
                try {
                  await api.decideMeetingParticipant(meeting.meetingId!, target.userId, 'APPROVED');
                  setPendingRequests((prev) => prev.filter((r) => r.userId !== target.userId));
                } catch (err: any) {
                  onToast({ title: 'Error', message: err?.message || 'Could not admit participant.', type: 'error' });
                }
              }}
              className="px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-xs font-bold text-white cursor-pointer transition"
            >
              Admit
            </button>
          </div>
        </div>
      )}

      {/* Main Area + Optional Side Panel */}
      <div className="flex-1 min-h-0 flex gap-3 p-3 sm:p-4 overflow-hidden">
        {/* Video Stage */}
        <div className="flex-1 min-w-0 flex flex-col overflow-y-auto">
          {isSpotlight ? (
            <div className="flex-1 flex flex-col gap-3 min-h-0">
              <div className="flex-1 min-h-[260px] grid grid-cols-1">
                {pinnedId === '__local__'
                  ? localTile(false)
                  : pinnedPeer && (
                      <RemoteVideoTile
                        peer={pinnedPeer}
                        isPinned
                        onTogglePin={() => setPinnedId(null)}
                      />
                    )}
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-5 gap-2.5 shrink-0">
                {pinnedId !== '__local__' && localTile(true)}
                {peers
                  .filter((p) => p.socketId !== pinnedId)
                  .map((peer) => (
                    <RemoteVideoTile
                      key={peer.socketId}
                      peer={peer}
                      isPinned={false}
                      compact
                      onTogglePin={() => setPinnedId(peer.socketId)}
                    />
                  ))}
              </div>
            </div>
          ) : (
            <div className={`grid ${gridCols} gap-3 h-full content-center`}>
              {localTile(false)}
              {peers.map((peer) => (
                <RemoteVideoTile
                  key={peer.socketId}
                  peer={peer}
                  isPinned={false}
                  onTogglePin={() => setPinnedId(peer.socketId)}
                />
              ))}
            </div>
          )}
        </div>

        {/* Google Meet Side Drawer (People / In-Call Chat) */}
        {sidePanel && (
          <div className="w-80 max-w-full rounded-2xl bg-white text-slate-900 flex flex-col overflow-hidden shadow-2xl shrink-0">
            <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
              <h4 className="text-sm font-bold">
                {sidePanel === 'people' ? `People (${totalCount})` : 'In-call messages'}
              </h4>
              <button
                type="button"
                onClick={() => setSidePanel(null)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {sidePanel === 'people' ? (
              <div className="flex-1 overflow-y-auto p-3 space-y-2">
                <div className="flex items-center justify-between p-2.5 rounded-xl bg-emerald-50/70 border border-emerald-200">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-8 h-8 rounded-full bg-[#2d6a4f] text-white text-xs font-bold flex items-center justify-center shrink-0">
                      {currentUserName.slice(0, 2).toUpperCase()}
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-bold truncate">{currentUserName} (You)</p>
                      <p className="text-[10px] text-slate-500">Meeting Host / Participant</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {handRaised && <Hand className="w-3.5 h-3.5 text-amber-500" />}
                    {muted ? <MicOff className="w-3.5 h-3.5 text-rose-500" /> : <Mic className="w-3.5 h-3.5 text-emerald-600" />}
                  </div>
                </div>

                {peers.map((p) => (
                  <div key={p.socketId} className="flex items-center justify-between p-2.5 rounded-xl border border-slate-100 bg-slate-50/60">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-8 h-8 rounded-full bg-slate-700 text-white text-xs font-bold flex items-center justify-center shrink-0">
                        {p.name.slice(0, 2).toUpperCase()}
                      </div>
                      <p className="text-xs font-semibold truncate">{p.name}</p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      {p.handRaised && <Hand className="w-3.5 h-3.5 text-amber-500" />}
                      {p.muted ? <MicOff className="w-3.5 h-3.5 text-rose-500" /> : <Mic className="w-3.5 h-3.5 text-emerald-600" />}
                      {meeting.isHost && meeting.meetingId && p.userId && (
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              await api.decideMeetingParticipant(meeting.meetingId!, p.userId, 'REMOVED');
                              onToast({ title: 'Removed', message: `${p.name} was removed from the meeting.`, type: 'info' });
                            } catch (err: any) {
                              onToast({ title: 'Error', message: err?.message || 'Could not remove participant.', type: 'error' });
                            }
                          }}
                          className="ml-1 p-1 rounded hover:bg-rose-50 text-rose-600 cursor-pointer"
                          title="Remove participant"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}

                <button
                  type="button"
                  onClick={() => {
                    const link = `${window.location.origin}/meeting/${meeting.roomId}`;
                    void navigator.clipboard?.writeText(link);
                    onToast({ title: 'Copied', message: `Meeting link copied to clipboard.`, type: 'success' });
                  }}
                  className="w-full mt-2 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Copy className="w-3.5 h-3.5" />
                  <span>Copy Meeting Link ({meeting.roomId})</span>
                </button>
              </div>
            ) : (
              <>
                <div className="flex-1 overflow-y-auto p-3 space-y-2.5 bg-slate-50/50">
                  {chatMessages.length === 0 ? (
                    <p className="text-center text-xs text-slate-400 mt-8">
                      Messages are visible only to people in this meeting.
                    </p>
                  ) : (
                    chatMessages.map((m) => (
                      <div key={m.id} className="rounded-xl bg-white border border-slate-200/80 p-2.5 shadow-2xs">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-bold text-slate-800">{m.senderName}</span>
                          <span className="text-[10px] text-slate-400">
                            {new Date(m.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                          </span>
                        </div>
                        <p className="text-xs text-slate-700 mt-1 break-words">{m.text}</p>
                      </div>
                    ))
                  )}
                  <div ref={chatEndRef} />
                </div>
                <form onSubmit={sendMeetingChat} className="p-2.5 border-t border-slate-200 flex items-center gap-2 bg-white">
                  <input
                    type="text"
                    value={chatInput}
                    onChange={(e) => setChatInput(e.target.value)}
                    placeholder="Send a message..."
                    className="flex-1 px-3 py-2 rounded-full bg-slate-100 text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
                  />
                  <button
                    type="submit"
                    disabled={!chatInput.trim()}
                    className="p-2 rounded-full bg-[#2d6a4f] text-white disabled:opacity-40 cursor-pointer"
                  >
                    <Send className="w-3.5 h-3.5" />
                  </button>
                </form>
              </>
            )}
          </div>
        )}
      </div>

      {/* Google Meet Bottom Control Bar */}
      <div className="px-4 py-3 bg-[#202124] border-t border-white/10 flex flex-wrap items-center justify-between gap-3">
        {/* Left: Title + Time + ID */}
        <div className="flex items-center gap-2.5 text-xs min-w-0">
          <span className="font-semibold text-white truncate max-w-[160px] sm:max-w-[220px]">{meeting.title}</span>
          <span className="text-slate-400">|</span>
          <span className="text-slate-300 font-mono">
            {meeting.roomId.startsWith('group-') && peers.length === 0 ? 'Calling...' : fmtDuration(elapsedSec)}
          </span>
          {!meeting.roomId.startsWith('group-') && (
            <button
              type="button"
              onClick={() => {
                void navigator.clipboard?.writeText(meeting.roomId);
                onToast({ title: 'Copied', message: `Meeting ID "${meeting.roomId}" copied.`, type: 'success' });
              }}
              className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded bg-white/10 hover:bg-white/15 text-[11px] font-mono text-emerald-300 cursor-pointer"
              title="Copy Meeting ID"
            >
              <span>{meeting.roomId}</span>
              <Copy className="w-3 h-3" />
            </button>
          )}
        </div>

        {/* Center: Main Google Meet Controls */}
        <div className="flex items-center gap-2 sm:gap-3">
          <button
            type="button"
            onClick={toggleMute}
            className={`p-3 rounded-full transition cursor-pointer ${
              muted ? 'bg-[#ea4335] text-white' : 'bg-[#3c4043] hover:bg-[#4c5054] text-white'
            }`}
            title={muted ? 'Turn on microphone' : 'Turn off microphone'}
          >
            {muted ? <MicOff className="w-4 h-4 sm:w-5 sm:h-5" /> : <Mic className="w-4 h-4 sm:w-5 sm:h-5" />}
          </button>

          <button
            type="button"
            onClick={toggleCamera}
            className={`p-3 rounded-full transition cursor-pointer ${
              camOff ? 'bg-[#ea4335] text-white' : 'bg-[#3c4043] hover:bg-[#4c5054] text-white'
            }`}
            title={camOff ? 'Turn on camera' : 'Turn off camera'}
          >
            {camOff ? <VideoOff className="w-4 h-4 sm:w-5 sm:h-5" /> : <Video className="w-4 h-4 sm:w-5 sm:h-5" />}
          </button>

          {!meeting.roomId.startsWith('group-') && (
            <button
              type="button"
              onClick={toggleRaiseHand}
              className={`p-3 rounded-full transition cursor-pointer ${
                handRaised ? 'bg-amber-400 text-slate-950' : 'bg-[#3c4043] hover:bg-[#4c5054] text-white'
              }`}
              title={handRaised ? 'Lower hand' : 'Raise hand'}
            >
              <Hand className="w-4 h-4 sm:w-5 sm:h-5" />
            </button>
          )}

          <button
            type="button"
            onClick={() => void toggleScreenShare()}
            className={`p-3 rounded-full transition cursor-pointer ${
              screenSharing ? 'bg-[#8ab4f8] text-slate-950' : 'bg-[#3c4043] hover:bg-[#4c5054] text-white'
            }`}
            title={screenSharing ? 'Stop presenting' : 'Present now (Share screen)'}
          >
            <MonitorUp className="w-4 h-4 sm:w-5 sm:h-5" />
          </button>

          <button
            type="button"
            onClick={() => setPinnedId((prev) => (prev ? null : '__local__'))}
            className={`p-3 rounded-full transition cursor-pointer hidden sm:inline-flex ${
              isSpotlight ? 'bg-[#8ab4f8] text-slate-950' : 'bg-[#3c4043] hover:bg-[#4c5054] text-white'
            }`}
            title={isSpotlight ? 'Switch to Grid view' : 'Switch to Spotlight view'}
          >
            <LayoutGrid className="w-4 h-4 sm:w-5 sm:h-5" />
          </button>

          <button
            type="button"
            onClick={leaveMeeting}
            className="px-5 py-3 rounded-full bg-[#ea4335] hover:bg-[#d93025] text-white font-bold text-xs flex items-center gap-2 cursor-pointer transition shadow-lg"
            title="Leave call"
          >
            <PhoneOff className="w-4 h-4 sm:w-5 sm:h-5" />
            <span className="hidden sm:inline">Leave</span>
          </button>

          {meeting.isHost && meeting.meetingId && (
            <>
              <button
                type="button"
                onClick={async () => {
                  try {
                    await api.extendMeeting(meeting.meetingId!, 15);
                  } catch (err: any) {
                    onToast({ title: 'Extend Failed', message: err?.message || 'Could not extend meeting.', type: 'error' });
                  }
                }}
                className="px-3.5 py-2.5 rounded-full bg-[#3c4043] hover:bg-[#4c5054] text-white font-semibold text-xs cursor-pointer transition"
                title="Extend meeting by 15 minutes"
              >
                +15m
              </button>
              <button
                type="button"
                onClick={async () => {
                  try {
                    await api.endMeeting(meeting.meetingId!);
                    cleanupAll();
                    setMeeting(null);
                  } catch (err: any) {
                    onToast({ title: 'End Failed', message: err?.message || 'Could not end meeting.', type: 'error' });
                  }
                }}
                className="px-4 py-2.5 rounded-full bg-rose-800 hover:bg-rose-900 text-white font-semibold text-xs cursor-pointer transition"
                title="End meeting for all participants"
              >
                End All
              </button>
            </>
          )}
        </div>

        {/* Right: People, Chat, Minimize */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setSidePanel((p) => (p === 'people' ? null : 'people'))}
            className={`relative p-2.5 rounded-full transition cursor-pointer ${
              sidePanel === 'people' ? 'bg-[#8ab4f8] text-slate-950' : 'bg-[#3c4043] hover:bg-[#4c5054] text-white'
            }`}
            title="People"
          >
            <Users className="w-4 h-4" />
            <span className="absolute -top-1 -right-1 px-1.5 py-0.2 rounded-full bg-emerald-500 text-white text-[10px] font-bold">
              {totalCount}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setSidePanel((p) => (p === 'chat' ? null : 'chat'))}
            className={`relative p-2.5 rounded-full transition cursor-pointer ${
              sidePanel === 'chat' ? 'bg-[#8ab4f8] text-slate-950' : 'bg-[#3c4043] hover:bg-[#4c5054] text-white'
            }`}
            title="In-call messages"
          >
            <MessageSquare className="w-4 h-4" />
            {unreadChat > 0 && (
              <span className="absolute -top-1 -right-1 px-1.5 py-0.2 rounded-full bg-rose-500 text-white text-[10px] font-bold">
                {unreadChat}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setMinimized(true)}
            className="p-2.5 rounded-full bg-[#3c4043] hover:bg-[#4c5054] text-white cursor-pointer"
            title="Minimize"
          >
            <Minimize2 className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
};
