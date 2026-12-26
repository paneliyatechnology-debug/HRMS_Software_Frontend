'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Mic,
  MicOff,
  Phone,
  PhoneOff,
  Video,
  VideoOff,
  Minimize2,
  Maximize2,
} from 'lucide-react';
import type { Socket } from 'socket.io-client';
import { getSharpAvatarUrl } from '../../lib/imageUtils';

export interface StartCallDetail {
  toUserId: string;
  toName: string;
  toAvatarUrl?: string;
  callType: 'audio' | 'video';
}

interface CallState {
  callId: string;
  peerId: string;
  peerName: string;
  peerAvatarUrl?: string;
  callType: 'audio' | 'video';
  direction: 'outgoing' | 'incoming';
  status: 'ringing' | 'connecting' | 'connected';
  offer?: RTCSessionDescriptionInit;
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
      // ignore if browser does not support setParameters tuning
    }
  }
}

function fmtDuration(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export const ChatCallOverlay: React.FC<{
  socket: Socket | null;
  onToast: (t: { title: string; message: string; type: 'info' | 'success' | 'error' }) => void;
}> = ({ socket, onToast }) => {
  const [call, setCall] = useState<CallState | null>(null);
  const [muted, setMuted] = useState(false);
  const [camOff, setCamOff] = useState(false);
  const [minimized, setMinimized] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [remoteStreamState, setRemoteStreamState] = useState<MediaStream | null>(null);

  const pcRef = useRef<RTCPeerConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const remoteStreamRef = useRef<MediaStream | null>(null);
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteAudioRef = useRef<HTMLAudioElement | null>(null);
  const pendingIceRef = useRef<RTCIceCandidateInit[]>([]);
  const callRef = useRef<CallState | null>(null);
  const elapsedSecRef = useRef<number>(0);
  callRef.current = call;
  elapsedSecRef.current = elapsedSec;

  const cleanupMedia = useCallback(() => {
    if (pcRef.current) {
      pcRef.current.onicecandidate = null;
      pcRef.current.ontrack = null;
      pcRef.current.onconnectionstatechange = null;
      pcRef.current.close();
      pcRef.current = null;
    }
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
    }
    remoteStreamRef.current = null;
    setRemoteStreamState(null);
    pendingIceRef.current = [];
    if (localVideoRef.current) localVideoRef.current.srcObject = null;
    if (remoteVideoRef.current) remoteVideoRef.current.srcObject = null;
    if (remoteAudioRef.current) remoteAudioRef.current.srcObject = null;
    setMuted(false);
    setCamOff(false);
    setMinimized(false);
    setElapsedSec(0);
  }, []);

  useEffect(() => () => cleanupMedia(), [cleanupMedia]);

  // Live call duration timer
  useEffect(() => {
    if (call?.status !== 'connected') {
      setElapsedSec(0);
      return;
    }
    const timer = window.setInterval(() => {
      setElapsedSec((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [call?.status]);

  // Attach streams to video/audio elements whenever refs, remoteStreamState, or call state change
  useEffect(() => {
    if (localVideoRef.current && localStreamRef.current) {
      if (localVideoRef.current.srcObject !== localStreamRef.current) {
        localVideoRef.current.srcObject = localStreamRef.current;
      }
      localVideoRef.current.play().catch(() => { });
    }
    const activeRemote = remoteStreamState || remoteStreamRef.current;
    if (activeRemote) {
      if (remoteVideoRef.current) {
        if (remoteVideoRef.current.srcObject !== activeRemote) {
          remoteVideoRef.current.srcObject = activeRemote;
        }
        remoteVideoRef.current.play().catch(() => { });
      }
      if (remoteAudioRef.current) {
        if (remoteAudioRef.current.srcObject !== activeRemote) {
          remoteAudioRef.current.srcObject = activeRemote;
        }
        remoteAudioRef.current.play().catch(() => { });
      }
    }
  }, [call?.status, call?.callType, minimized, remoteStreamState]);

  const createPeerConnection = useCallback(
    (peerId: string, callId: string) => {
      const pc = new RTCPeerConnection(RTC_CONFIG);
      const remoteStream = new MediaStream();
      remoteStreamRef.current = remoteStream;

      pc.onicecandidate = (event) => {
        if (event.candidate && socket) {
          socket.emit('call_ice', {
            callId,
            toUserId: peerId,
            candidate: event.candidate.toJSON(),
          });
        }
      };

      pc.ontrack = (event) => {
        const tracks = event.streams?.[0]?.getTracks()?.length ? event.streams[0].getTracks() : [event.track];
        tracks.forEach((track) => {
          if (!remoteStream.getTracks().some((t) => t.id === track.id)) {
            remoteStream.addTrack(track);
          }
          if (track.kind === 'video') {
            track.onunmute = () => {
              remoteVideoRef.current?.play().catch(() => { });
            };
          }
        });
        // Create a fresh MediaStream snapshot so React & <video>.srcObject always detect newly added tracks
        const updatedStream = new MediaStream(remoteStream.getTracks());
        remoteStreamRef.current = updatedStream;
        setRemoteStreamState(updatedStream);

        if (remoteVideoRef.current) {
          remoteVideoRef.current.srcObject = updatedStream;
          remoteVideoRef.current.play().catch(() => { });
        }
        if (remoteAudioRef.current) {
          remoteAudioRef.current.srcObject = updatedStream;
          remoteAudioRef.current.play().catch(() => { });
        }
        setCall((prev) => (prev ? { ...prev, status: 'connected' } : prev));
      };

      let disconnectTimer: number | null = null;
      pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'connected') {
          if (disconnectTimer) {
            window.clearTimeout(disconnectTimer);
            disconnectTimer = null;
          }
          void tuneVideoSender(pc);
          setCall((prev) => (prev ? { ...prev, status: 'connected' } : prev));
        } else if (pc.connectionState === 'disconnected') {
          if (!disconnectTimer) {
            disconnectTimer = window.setTimeout(() => {
              if (pcRef.current === pc && (pc.connectionState === 'disconnected' || pc.connectionState === 'failed' || pc.connectionState === 'closed')) {
                if (callRef.current?.callId === callId) {
                  cleanupMedia();
                  setCall(null);
                }
              }
            }, 2500);
          }
        } else if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
          if (disconnectTimer) {
            window.clearTimeout(disconnectTimer);
            disconnectTimer = null;
          }
          if (callRef.current?.callId === callId) {
            cleanupMedia();
            setCall(null);
          }
        }
      };

      pcRef.current = pc;
      return pc;
    },
    [socket, cleanupMedia],
  );

  const flushIce = useCallback(async (pc: RTCPeerConnection) => {
    const queued = [...pendingIceRef.current];
    pendingIceRef.current = [];
    for (const cand of queued) {
      try {
        await pc.addIceCandidate(new RTCIceCandidate(cand));
      } catch {
        // ignore invalid ICE candidate
      }
    }
  }, []);

  const endCall = useCallback(() => {
    const active = callRef.current;
    if (active && socket) {
      socket.emit('call_end', {
        callId: active.callId,
        toUserId: active.peerId,
        callType: active.callType,
        durationSec: active.status === 'connected' ? elapsedSecRef.current : 0,
      });
    }
    cleanupMedia();
    setCall(null);
  }, [socket, cleanupMedia]);

  const declineCall = useCallback(() => {
    const active = callRef.current;
    if (active && socket) {
      socket.emit('call_reject', {
        callId: active.callId,
        toUserId: active.peerId,
        callType: active.callType,
        reason: 'Declined',
      });
    }
    cleanupMedia();
    setCall(null);
  }, [socket, cleanupMedia]);

  // Auto-end ringing call (both outgoing & incoming) after 30 seconds if not answered
  useEffect(() => {
    if (!call || call.status !== 'ringing') return;
    const timer = window.setTimeout(() => {
      if (call.direction === 'outgoing') {
        onToast({
          title: 'No Answer',
          message: `${call.peerName} did not answer. Call ended.`,
          type: 'info',
        });
        endCall();
      } else {
        cleanupMedia();
        setCall(null);
      }
    }, 30000);
    return () => window.clearTimeout(timer);
  }, [call?.callId, call?.direction, call?.status, call?.peerName, endCall, cleanupMedia, onToast]);

  const getUserMediaSafe = useCallback(async (callType: 'audio' | 'video'): Promise<MediaStream> => {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      throw new Error('Camera/Mic requires HTTPS (or localhost). HTTP LAN IP is blocked by browser.');
    }
    if (callType === 'video') {
      try {
        return await navigator.mediaDevices.getUserMedia({
          audio: CLEAR_AUDIO_CONSTRAINTS,
          video: HD_VIDEO_CONSTRAINTS,
        });
      } catch {
        try {
          return await navigator.mediaDevices.getUserMedia({ audio: true, video: true });
        } catch {
          return await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
        }
      }
    }
    return await navigator.mediaDevices.getUserMedia({ audio: CLEAR_AUDIO_CONSTRAINTS, video: false });
  }, []);

  const acceptCall = useCallback(async () => {
    const active = callRef.current;
    if (!active || !active.offer || !socket) return;
    try {
      const stream = await getUserMediaSafe(active.callType);
      localStreamRef.current = stream;
      setCall((prev) => (prev ? { ...prev, status: 'connecting' } : prev));

      const pc = createPeerConnection(active.peerId, active.callId);
      stream.getTracks().forEach((track) => pc.addTrack(track, stream));
      if (active.callType === 'video' && stream.getVideoTracks().length === 0) {
        pc.addTransceiver('video', { direction: 'recvonly' });
      }
      await pc.setRemoteDescription(new RTCSessionDescription(active.offer));
      await flushIce(pc);

      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      socket.emit('call_answer', {
        callId: active.callId,
        toUserId: active.peerId,
        answer: { type: answer.type, sdp: answer.sdp },
      });
    } catch (err: any) {
      onToast({
        title: 'Call Failed',
        message: err?.message || 'Microphone or camera permission denied.',
        type: 'error',
      });
      declineCall();
    }
  }, [socket, createPeerConnection, flushIce, onToast, declineCall]);

  // Listen to outgoing call trigger from ChatModule
  useEffect(() => {
    const onStartCall = async (event: Event) => {
      const detail = (event as CustomEvent<StartCallDetail>).detail;
      if (!detail?.toUserId || !socket || !socket.connected) {
        onToast({ title: 'Call', message: 'Socket is not connected yet. Please wait a second and try again.', type: 'error' });
        return;
      }
      if (callRef.current) {
        const pcState = pcRef.current?.connectionState;
        if (pcState === 'closed' || pcState === 'failed') {
          cleanupMedia();
          setCall(null);
        } else {
          onToast({ title: 'Call', message: 'Another call is already active.', type: 'info' });
          return;
        }
      }
      const callId = typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `call-${Date.now()}`;
      try {
        const stream = await getUserMediaSafe(detail.callType);
        localStreamRef.current = stream;
        setCall({
          callId,
          peerId: detail.toUserId,
          peerName: detail.toName || 'Staff Member',
          peerAvatarUrl: detail.toAvatarUrl,
          callType: detail.callType,
          direction: 'outgoing',
          status: 'ringing',
        });

        const pc = createPeerConnection(detail.toUserId, callId);
        stream.getTracks().forEach((track) => pc.addTrack(track, stream));
        if (detail.callType === 'video' && stream.getVideoTracks().length === 0) {
          pc.addTransceiver('video', { direction: 'recvonly' });
        }
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);

        socket.emit(
          'call_offer',
          {
            callId,
            toUserId: detail.toUserId,
            callType: detail.callType,
            offer: { type: offer.type, sdp: offer.sdp },
          },
          (ack: { ok?: boolean; message?: string } | undefined) => {
            if (ack && ack.ok === false) {
              cleanupMedia();
              setCall(null);
              onToast({
                title: 'Call Unavailable',
                message: ack.message || 'User is offline or not connected.',
                type: 'error',
              });
            }
          },
        );
      } catch (err: any) {
        cleanupMedia();
        setCall(null);
        onToast({
          title: 'Call Failed',
          message: err?.message || 'Could not access microphone/camera.',
          type: 'error',
        });
      }
    };

    window.addEventListener('hrms_start_call', onStartCall);
    return () => window.removeEventListener('hrms_start_call', onStartCall);
  }, [socket, createPeerConnection, cleanupMedia, onToast]);

  // Listen to incoming signaling events from SocketContext
  useEffect(() => {
    const onCallEvent = async (event: Event) => {
      const data = (event as CustomEvent).detail || {};
      const type = String(data.type || '');
      const current = callRef.current;

      if (type === 'call_offer') {
        if (current) {
          if (current.callId === data.callId) return;
          const pcState = pcRef.current?.connectionState;
          const genuinelyInConnectedCall =
            current.status === 'connected' &&
            pcState === 'connected' &&
            current.peerId !== String(data.fromUserId || '');
          if (genuinelyInConnectedCall) {
            socket?.emit('call_reject', { callId: data.callId, toUserId: data.fromUserId, reason: 'Busy' });
            return;
          }
          cleanupMedia();
        }
        setCall({
          callId: String(data.callId || ''),
          peerId: String(data.fromUserId || ''),
          peerName: String(data.fromName || 'Staff Member'),
          peerAvatarUrl: data.fromAvatarUrl ? String(data.fromAvatarUrl) : undefined,
          callType: data.callType === 'audio' ? 'audio' : 'video',
          direction: 'incoming',
          status: 'ringing',
          offer:
            typeof data.offer === 'string'
              ? { type: 'offer', sdp: data.offer }
              : data.offer
                ? { type: data.offer.type || 'offer', sdp: data.offer.sdp }
                : undefined,
        });
        return;
      }

      if (type === 'call_answer' && current && pcRef.current && data.callId === current.callId) {
        try {
          const rawAns = data.answer;
          const answerDesc: RTCSessionDescriptionInit =
            typeof rawAns === 'string'
              ? { type: 'answer', sdp: rawAns }
              : { type: rawAns?.type || 'answer', sdp: rawAns?.sdp || '' };
          await pcRef.current.setRemoteDescription(new RTCSessionDescription(answerDesc));
          await flushIce(pcRef.current);
          setCall((prev) => (prev ? { ...prev, status: 'connected' } : prev));
        } catch {
          // ignore
        }
        return;
      }

      if (type === 'call_ice' && current && data.callId === current.callId && data.candidate) {
        const rawCand = data.candidate;
        const normalizedCand: RTCIceCandidateInit = {
          candidate: rawCand.candidate,
          sdpMid: rawCand.sdpMid,
          sdpMLineIndex: rawCand.sdpMLineIndex ?? rawCand.sdpMlineIndex,
        };
        if (pcRef.current && pcRef.current.remoteDescription) {
          try {
            await pcRef.current.addIceCandidate(new RTCIceCandidate(normalizedCand));
          } catch {
            // ignore
          }
        } else {
          pendingIceRef.current.push(normalizedCand);
        }
        return;
      }

      if (type === 'call_reject' && current && (data.callId === current.callId || !data.callId || data.fromUserId === current.peerId)) {
        onToast({
          title: 'Call Declined',
          message: `${current.peerName} ${data.reason === 'Busy' ? 'is on another call.' : 'declined the call.'}`,
          type: 'info',
        });
        cleanupMedia();
        setCall(null);
        return;
      }

      if (type === 'call_end' && current && (data.callId === current.callId || !data.callId || data.fromUserId === current.peerId || data.answeredElsewhere)) {
        if (!data.answeredElsewhere) {
          onToast({
            title: 'Call Ended',
            message: `Call with ${current.peerName} ended.`,
            type: 'info',
          });
        }
        cleanupMedia();
        setCall(null);
      }
    };

    window.addEventListener('hrms_call_event', onCallEvent);
    return () => window.removeEventListener('hrms_call_event', onCallEvent);
  }, [socket, flushIce, cleanupMedia, onToast]);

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

  if (!call) return null;

  // Incoming Call Ringing Card
  if (call.direction === 'incoming' && call.status === 'ringing') {
    return (
      <div className="fixed bottom-5 right-5 z-[300] w-80 rounded-2xl bg-slate-900 text-white border border-slate-700 shadow-2xl p-4 animate-in slide-in-from-bottom-4 duration-200">
        <div className="flex items-center gap-3">
          {call.peerAvatarUrl ? (
            <img
              src={getSharpAvatarUrl(call.peerAvatarUrl, 128)}
              alt={call.peerName}
              className="w-12 h-12 rounded-full object-cover border-2 border-emerald-400"
            />
          ) : (
            <div className="w-12 h-12 rounded-full bg-emerald-700 text-white font-bold flex items-center justify-center text-base border-2 border-emerald-400">
              {call.peerName.slice(0, 2).toUpperCase()}
            </div>
          )}
          <div className="min-w-0 flex-1">
            <p className="text-sm font-bold truncate">{call.peerName}</p>
            <p className="text-xs text-emerald-300 flex items-center gap-1 mt-0.5">
              {call.callType === 'video' ? <Video className="w-3.5 h-3.5" /> : <Phone className="w-3.5 h-3.5" />}
              <span>Incoming {call.callType === 'video' ? 'Video' : 'Voice'} Call...</span>
            </p>
          </div>
        </div>
        <div className="mt-4 flex items-center gap-2">
          <button
            type="button"
            onClick={declineCall}
            className="flex-1 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition"
          >
            <PhoneOff className="w-3.5 h-3.5" />
            <span>Decline</span>
          </button>
          <button
            type="button"
            onClick={() => void acceptCall()}
            className="flex-1 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition"
          >
            <Phone className="w-3.5 h-3.5" />
            <span>Accept</span>
          </button>
        </div>
      </div>
    );
  }

  // Minimized Floating Pill
  if (minimized) {
    return (
      <div className="fixed bottom-5 right-5 z-[300] rounded-2xl bg-slate-900 text-white border border-slate-700 shadow-2xl px-4 py-2.5 flex items-center gap-3">
        <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse" />
        <div className="text-xs">
          <div className="font-bold">{call.peerName}</div>
          <div className="text-slate-300 text-[11px]">
            {call.status === 'connected' ? fmtDuration(elapsedSec) : 'Calling...'}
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
          onClick={endCall}
          className="p-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white cursor-pointer"
          title="End Call"
        >
          <PhoneOff className="w-3.5 h-3.5" />
        </button>
      </div>
    );
  }

  // Full Active / Outgoing Call Modal
  return (
    <div className="fixed inset-0 z-[300] bg-slate-950/80 flex items-center justify-center p-4">
      <audio ref={remoteAudioRef} autoPlay playsInline />
      <div className="relative w-full max-w-2xl rounded-3xl bg-slate-900 text-white border border-slate-800 shadow-2xl overflow-hidden flex flex-col">
        {/* Top bar */}
        <div className="px-5 py-3.5 flex items-center justify-between border-b border-slate-800">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className={`w-2.5 h-2.5 rounded-full ${call.status === 'connected' ? 'bg-emerald-400' : 'bg-amber-400 animate-pulse'}`} />
            <span className="text-sm font-bold truncate">{call.peerName}</span>
            <span className="text-xs text-slate-400">
              {call.status === 'connected' ? fmtDuration(elapsedSec) : call.status === 'connecting' ? 'Connecting...' : 'Ringing...'}
            </span>
          </div>
          <button
            type="button"
            onClick={() => setMinimized(true)}
            className="p-2 rounded-xl text-slate-300 hover:bg-slate-800 cursor-pointer"
            title="Minimize"
          >
            <Minimize2 className="w-4 h-4" />
          </button>
        </div>

        {/* Video / Audio Stage */}
        <div className="relative h-[380px] sm:h-[440px] bg-slate-950 flex items-center justify-center overflow-hidden">
          {call.callType === 'video' ? (
            <>
              <video
                ref={remoteVideoRef}
                autoPlay
                muted
                playsInline
                className="w-full h-full object-cover"
              />
              {call.status !== 'connected' && (
                <div className="absolute inset-0 flex flex-col items-center justify-center bg-slate-900/70">
                  <div className="w-20 h-20 rounded-full bg-emerald-700 flex items-center justify-center text-2xl font-bold mb-3">
                    {call.peerName.slice(0, 2).toUpperCase()}
                  </div>
                  <p className="text-sm font-semibold">{call.peerName}</p>
                  <p className="text-xs text-slate-300 mt-1">
                    {call.status === 'connecting' ? 'Connecting video...' : 'Ringing...'}
                  </p>
                </div>
              )}
              <video
                ref={localVideoRef}
                autoPlay
                muted
                playsInline
                className="absolute bottom-4 right-4 w-32 h-24 sm:w-40 sm:h-28 rounded-2xl object-cover border-2 border-slate-700 shadow-lg bg-slate-800"
              />
            </>
          ) : (
            <div className="flex flex-col items-center justify-center text-center px-6">
              {call.peerAvatarUrl ? (
                <img
                  src={getSharpAvatarUrl(call.peerAvatarUrl, 160)}
                  alt={call.peerName}
                  className="w-24 h-24 rounded-full object-cover border-4 border-emerald-500/60 shadow-xl mb-4"
                />
              ) : (
                <div className="w-24 h-24 rounded-full bg-emerald-700 flex items-center justify-center text-3xl font-bold border-4 border-emerald-500/60 mb-4">
                  {call.peerName.slice(0, 2).toUpperCase()}
                </div>
              )}
              <h3 className="text-lg font-bold">{call.peerName}</h3>
              <p className="text-xs text-emerald-300 mt-1">
                {call.status === 'connected' ? `Voice Call Â· ${fmtDuration(elapsedSec)}` : 'Ringing...'}
              </p>
            </div>
          )}
        </div>

        {/* Controls */}
        <div className="px-6 py-4 bg-slate-900 border-t border-slate-800 flex items-center justify-center gap-4">
          <button
            type="button"
            onClick={toggleMute}
            className={`p-3.5 rounded-full transition cursor-pointer ${muted ? 'bg-amber-500 text-white' : 'bg-slate-800 hover:bg-slate-700 text-white'
              }`}
            title={muted ? 'Unmute Mic' : 'Mute Mic'}
          >
            {muted ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
          </button>

          {call.callType === 'video' && (
            <button
              type="button"
              onClick={toggleCamera}
              className={`p-3.5 rounded-full transition cursor-pointer ${camOff ? 'bg-amber-500 text-white' : 'bg-slate-800 hover:bg-slate-700 text-white'
                }`}
              title={camOff ? 'Turn Camera On' : 'Turn Camera Off'}
            >
              {camOff ? <VideoOff className="w-5 h-5" /> : <Video className="w-5 h-5" />}
            </button>
          )}

          <button
            type="button"
            onClick={endCall}
            className="px-6 py-3.5 rounded-full bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs flex items-center gap-2 cursor-pointer transition shadow-lg"
            title="End Call"
          >
            <PhoneOff className="w-5 h-5" />
            <span>End Call</span>
          </button>
        </div>
      </div>
    </div>
  );
};
