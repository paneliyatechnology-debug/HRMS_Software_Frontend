'use client';

import React, { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  ScanFace,
  Lock,
  Mail,
  Eye,
  EyeOff,
  RefreshCw,
  Maximize2,
  Minimize2,
  LogOut,
  ShieldCheck,
  Coffee,
  Play,
  Square,
  Volume2,
  VolumeX,
  Crown,
  Settings,
  Building2,
  CalendarDays,
  Clock,
  CheckCircle2,
  AlertCircle,
  BadgeCheck,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { canUseFaceClock } from '../../lib/rolePermissions';
import { useSocket } from '../../context/SocketContext';
import { api } from '../../lib/api';
import {
  KIOSK_VOICE_LANGUAGES,
  buildKioskPhrase,
  speakKioskText,
  unlockKioskSpeech,
  type KioskSpeechEvent,
  type KioskVoiceGender,
  type KioskVoiceLang,
} from '../../lib/kioskVoice';

type RecognizedEmployeeMeta = {
  id?: string;
  name: string;
  designation?: string;
  employeeCode?: string;
  photo?: string | null;
  clockInTime?: string;
  dateText?: string;
  statusLabel?: string;
};

type Result = {
  tone: 'ok' | 'warn' | 'error';
  title: string;
  detail: string;
  photo?: string | null;
  speech?: KioskSpeechEvent;
  employee?: RecognizedEmployeeMeta;
};

type PendingChoice = {
  employee: { id: string; firstName?: string; lastName?: string; avatarUrl?: string | null; role?: string };
  state: 'working' | 'on_break';
  options: Array<'break-in' | 'break-out' | 'clock-out'>;
  photoBlob: Blob;
  photo?: string;
  message?: string;
  clockInTime?: string;
};

async function captureKioskFrame(video: HTMLVideoElement): Promise<{ blob: Blob; scale: number } | null> {
  const width = video.videoWidth;
  const height = video.videoHeight;
  if (!width || !height) return null;
  const scale = Math.min(1, 640 / Math.max(width, height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob((b) => resolve(b), 'image/jpeg', 0.85));
  return blob ? { blob, scale } : null;
}

function canOpenKiosk(role?: string, userObj?: any) {
  if (userObj && canUseFaceClock(userObj)) return true;
  const normalized = String(role || '').trim().toUpperCase();
  return ['ADMIN', 'COMPANY_ADMIN', 'ORG_ADMIN'].includes(normalized);
}

function framePhoto(video: HTMLVideoElement) {
  const width = video.videoWidth;
  const height = video.videoHeight;
  if (!width || !height) return '';
  const max = 640;
  const scale = Math.min(1, max / Math.max(width, height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';
  ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', 0.7);
}

function paintScan(
  canvas: HTMLCanvasElement | null,
  video: HTMLVideoElement,
  live: { box?: { x: number; y: number; width: number; height: number } } | null,
  tone: 'ok' | 'warn' = 'ok',
) {
  if (!canvas) return;
  const width = video.videoWidth;
  const height = video.videoHeight;
  if (!width || !height) return;
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.clearRect(0, 0, width, height);
  if (!live?.box) return;
  const { x, y, width: boxW, height: boxH } = live.box;
  const arm = Math.min(boxW, boxH) * 0.22;
  ctx.strokeStyle = tone === 'warn' ? '#facc15' : '#39ff88';
  ctx.lineWidth = Math.max(5, width * 0.007);
  ctx.lineCap = 'square';
  const faceCorners = [
    [x, y + arm, x, y, x + arm, y],
    [x + boxW, y + arm, x + boxW, y, x + boxW - arm, y],
    [x, y + boxH - arm, x, y + boxH, x + arm, y + boxH],
    [x + boxW, y + boxH - arm, x + boxW, y + boxH, x + boxW - arm, y + boxH],
  ];
  faceCorners.forEach(([x1, y1, x2, y2, x3, y3]) => {
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.lineTo(x3, y3);
    ctx.stroke();
  });
}

export default function FaceClockPage() {
  const router = useRouter();
  const { user, isAuthenticated, isLoading, login, logout } = useAuth();
  const { socket, isConnected } = useSocket();
  const socketRef = useRef(socket);
  const connectedRef = useRef(isConnected);
  useEffect(() => {
    socketRef.current = socket;
    connectedRef.current = isConnected;
  }, [socket, isConnected]);

  const kioskGeoRef = useRef<{ latitude: number; longitude: number; accuracy: number; at: number } | null>(null);

  const readKioskGeo = async () => {
    const cached = kioskGeoRef.current;
    if (cached && Date.now() - cached.at < 120_000) {
      return { latitude: cached.latitude, longitude: cached.longitude, accuracy: cached.accuracy };
    }
    if (typeof navigator === 'undefined' || !navigator.geolocation) return {};
    try {
      const pos = await Promise.race([
        new Promise<GeolocationPosition | null>((resolve) =>
          navigator.geolocation.getCurrentPosition(
            (p) => resolve(p),
            () => resolve(null),
            { enableHighAccuracy: true, timeout: 2500, maximumAge: 60_000 },
          ),
        ),
        new Promise<null>((resolve) => setTimeout(() => resolve(null), 2600)),
      ]);
      if (!pos) return {};
      const next = {
        latitude: pos.coords.latitude,
        longitude: pos.coords.longitude,
        accuracy: Math.round(pos.coords.accuracy || 0),
        at: Date.now(),
      };
      kioskGeoRef.current = next;
      return { latitude: next.latitude, longitude: next.longitude, accuracy: next.accuracy };
    } catch {
      return {};
    }
  };

  const runFaceKiosk = async (payload: {
    photoBlob: Blob;
    challengeBlobs?: Blob[];
    challengeType?: string;
    action?: 'clock-in' | 'clock-out' | 'break-in' | 'break-out';
    scanNonce?: string;
  }): Promise<Awaited<ReturnType<typeof api.faceKioskClock>>> => {
    const session = await ensureKioskSession(false);
    const geo = await readKioskGeo();
    try {
      return await api.faceKioskClock({ ...payload, ...geo, kioskSessionToken: session.token });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : '';
      if (/kiosk session/i.test(msg)) {
        const fresh = await ensureKioskSession(true);
        return api.faceKioskClock({ ...payload, ...geo, kioskSessionToken: fresh.token });
      }
      throw err;
    }
  };
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const overlayRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const wakeLockRef = useRef<any>(null);
  const missedRef = useRef(0);
  const avgScanMsRef = useRef(120);
  const kioskSessionRef = useRef<{ token: string; expiresAt: number }>({ token: '', expiresAt: 0 });
  const kioskSessionPromiseRef = useRef<Promise<{ token: string; expiresAt: number }> | null>(null);

  const ensureKioskSession = async (forceRefresh = false): Promise<{ token: string; expiresAt: number }> => {
    const current = kioskSessionRef.current;
    if (!forceRefresh && current.token && Date.now() < current.expiresAt - 30000) {
      return current;
    }
    if (kioskSessionPromiseRef.current) {
      return kioskSessionPromiseRef.current;
    }
    const p = api
      .getKioskSession()
      .then((fresh) => {
        kioskSessionRef.current = fresh;
        return fresh;
      })
      .finally(() => {
        kioskSessionPromiseRef.current = null;
      });
    kioskSessionPromiseRef.current = p;
    return p;
  };
  const holdRef = useRef(false);
  const holdUntilRef = useRef(0);
  const checkingRef = useRef(false);
  const scanToneRef = useRef<'ok' | 'warn'>('ok');

  const [status, setStatus] = useState('Starting cameraâ€¦');
  const [result, setResult] = useState<Result | null>(null);
  const [pendingChoice, setPendingChoice] = useState<PendingChoice | null>(null);
  const pendingChoiceRef = useRef<PendingChoice | null>(null);
  const [actionBusy, setActionBusy] = useState(false);
  const [cameraReady, setCameraReady] = useState(false);
  const [needsHttps, setNeedsHttps] = useState(false);
  const [needsTapToPlay, setNeedsTapToPlay] = useState(false);
  const [cameraRetryTick, setCameraRetryTick] = useState(0);
  const [ready, setReady] = useState(false);
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user');
  const [wakeActive, setWakeActive] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [clockText, setClockText] = useState('');
  const [dateText, setDateText] = useState('');
  const [scanPhase, setScanPhase] = useState<'waiting' | 'scanning' | 'verifying'>('waiting');
  const [cameraError, setCameraError] = useState('');
  const employeesMapRef = useRef<Map<string, { designation?: string; employeeCode?: string }>>(new Map());
  const [soundOn, setSoundOn] = useState(true);
  const soundOnRef = useRef(true);
  const [voiceLang, setVoiceLang] = useState<KioskVoiceLang>('en-IN');
  const [voiceGender, setVoiceGender] = useState<KioskVoiceGender>('female');
  const voiceLangRef = useRef<KioskVoiceLang>('en-IN');
  const voiceGenderRef = useRef<KioskVoiceGender>('female');
  const [showVoiceModal, setShowVoiceModal] = useState(false);
  const [savingVoice, setSavingVoice] = useState(false);
  const [premiumState, setPremiumState] = useState<{ loading: boolean; premium: boolean; message: string }>({
    loading: true,
    premium: false,
    message: '',
  });

  // Standalone Kiosk Login State
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loginError, setLoginError] = useState('');
  const [loggingIn, setLoggingIn] = useState(false);

  useEffect(() => {
    setReady(true);
  }, []);

  // Live clock display on kiosk
  useEffect(() => {
    const updateClock = () => {
      const now = new Date();
      setClockText(
        now.toLocaleTimeString('en-US', {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
          hour12: true,
        }),
      );
      setDateText(
        now.toLocaleDateString('en-GB', {
          day: '2-digit',
          month: 'short',
          year: 'numeric',
        }),
      );
    };
    updateClock();
    const id = window.setInterval(updateClock, 1000);
    return () => window.clearInterval(id);
  }, []);

  // 24x7 Screen Wake Lock (prevents screen from turning off on mobile, tablet, and desktop)
  useEffect(() => {
    if (!isAuthenticated || !canOpenKiosk(user?.role, user) || (user as any)?.faceKioskOnly) return;
    let cancelled = false;
    api.getEmployees()
      .then((list: any[]) => {
        if (cancelled || !Array.isArray(list)) return;
        const next = new Map<string, { designation?: string; employeeCode?: string }>();
        for (const emp of list) {
          const info = {
            designation: emp.designationTitle || emp.designation || emp.role || undefined,
            employeeCode: emp.employeeCode || undefined,
          };
          if (emp.id) next.set(String(emp.id), info);
          if (emp.userId) next.set(String(emp.userId), info);
        }
        employeesMapRef.current = next;
      })
      .catch(() => { });
    return () => {
      cancelled = true;
    };
  }, [isAuthenticated, user?.role]);

  useEffect(() => {
    if (!isAuthenticated || !canOpenKiosk(user?.role, user)) return;
    let cancelled = false;

    const acquireWakeLock = async () => {
      if (typeof navigator === 'undefined' || !('wakeLock' in navigator)) return;
      try {
        const sentinel = await (navigator as any).wakeLock.request('screen');
        if (cancelled) {
          await sentinel.release().catch(() => undefined);
          return;
        }
        wakeLockRef.current = sentinel;
        setWakeActive(true);
        sentinel.addEventListener('release', () => {
          setWakeActive(false);
        });
      } catch {
        setWakeActive(false);
      }
    };

    void acquireWakeLock();
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        void acquireWakeLock();
      }
    };
    const keepAliveTimer = window.setInterval(() => {
      if (!wakeLockRef.current && document.visibilityState === 'visible') {
        void acquireWakeLock();
      }
    }, 30000);

    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('focus', onVisibility);
    return () => {
      cancelled = true;
      window.clearInterval(keepAliveTimer);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('focus', onVisibility);
      wakeLockRef.current?.release?.().catch(() => undefined);
      wakeLockRef.current = null;
    };
  }, [isAuthenticated, user?.role]);

  const lastNotMatchedSpokenRef = useRef(0);

  // Speak attendance events (including 'not-matched') in selected language/gender & auto-clear after 5 seconds
  useEffect(() => {
    if (!result) return;
    if (result.speech) {
      if (result.speech.kind === 'not-matched') {
        const now = Date.now();
        if (now - lastNotMatchedSpokenRef.current >= 2500) {
          lastNotMatchedSpokenRef.current = now;
          speakKioskText(result.speech, {
            enabled: soundOnRef.current,
            lang: voiceLangRef.current,
            gender: voiceGenderRef.current,
          });
        }
      } else {
        speakKioskText(result.speech, {
          enabled: soundOnRef.current,
          lang: voiceLangRef.current,
          gender: voiceGenderRef.current,
        });
      }
    }
    const t = window.setTimeout(() => setResult(null), 5000);
    return () => window.clearTimeout(t);
  }, [result]);

  useEffect(() => {
    pendingChoiceRef.current = pendingChoice;
    if (!pendingChoice) return;
    const t = window.setTimeout(() => {
      setPendingChoice(null);
      setStatus('Look at the camera.');
    }, 15000);
    return () => window.clearTimeout(t);
  }, [pendingChoice]);

  useEffect(() => {
    soundOnRef.current = soundOn;
  }, [soundOn]);

  useEffect(() => {
    voiceLangRef.current = voiceLang;
  }, [voiceLang]);

  useEffect(() => {
    voiceGenderRef.current = voiceGender;
  }, [voiceGender]);

  useEffect(() => {
    if (!isAuthenticated || !canOpenKiosk(user?.role, user)) return;
    let cancelled = false;
    api.getKioskVoice()
      .then((res: any) => {
        if (cancelled) return;
        const lang = String(res?.kioskVoiceLang || 'en-IN') as KioskVoiceLang;
        const gender = res?.kioskVoiceGender === 'male' ? 'male' : 'female';
        if (KIOSK_VOICE_LANGUAGES.some((item) => item.code === lang)) {
          setVoiceLang(lang);
        }
        setVoiceGender(gender);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [isAuthenticated, user?.role]);

  useEffect(() => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    const synth = window.speechSynthesis;
    const loadVoices = () => {
      synth.getVoices();
    };
    loadVoices();
    synth.addEventListener?.('voiceschanged', loadVoices);
    const onFirstTouch = () => {
      unlockKioskSpeech();
    };
    window.addEventListener('pointerdown', onFirstTouch, { once: true, passive: true });
    return () => {
      synth.removeEventListener?.('voiceschanged', loadVoices);
      window.removeEventListener('pointerdown', onFirstTouch);
    };
  }, []);

  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // iOS Safari does not support Fullscreen API on div/document; ignore safely
    }
  };

  useEffect(() => {
    if (!isAuthenticated || !canOpenKiosk(user?.role, user)) {
      setPremiumState({ loading: false, premium: false, message: '' });
      return;
    }
    let cancelled = false;
    setPremiumState((prev) => ({ ...prev, loading: true }));
    api.getCompanyFeatures()
      .then((raw: any) => {
        if (cancelled) return;
        const res = raw?.data || raw;
        const active = Boolean(res?.premium);
        const features = Array.isArray(res?.features) ? (res.features as string[]) : null;
        const hasFaceClock = active && (!features || features.includes('face_clock'));
        const expired = Boolean(res?.expired);
        const planName = res?.planName ? String(res.planName) : '';
        const msg = hasFaceClock
          ? ''
          : active && planName
            ? `Your ${planName} plan does not include Face Clock Kiosk. Please upgrade your plan.`
            : expired && planName
              ? `Your ${planName} plan has expired. Please upgrade to continue using Face Clock Kiosk.`
              : 'Face Clock Kiosk is a Premium feature. Please purchase a plan to continue.';
        setPremiumState({ loading: false, premium: hasFaceClock, message: msg });
        if (hasFaceClock) {
          void api.getKioskSession()
            .then((sess) => {
              if (!cancelled) kioskSessionRef.current = sess;
            })
            .catch(() => undefined);
        }
      })
      .catch(() => {
        if (cancelled) return;
        setPremiumState({
          loading: false,
          premium: false,
          message: 'Please purchase a Premium plan to use Face Clock Kiosk.',
        });
      });
    return () => {
      cancelled = true;
    };
  }, [isAuthenticated, user?.role]);

  // Start / restart camera when authenticated as Admin with active Premium
  useEffect(() => {
    if (!ready || !isAuthenticated || !canOpenKiosk(user?.role, user) || !premiumState.premium) return;
    let stopped = false;
    setCameraReady(false);
    const video = videoRef.current;
    if (!video) return;

    const start = async () => {
      if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
        setNeedsHttps(true);
        setStatus('Live mobile camera requires HTTPS.');
        return;
      }
      setNeedsHttps(false);
      try {
        streamRef.current?.getTracks().forEach((track) => track.stop());
        let stream: MediaStream;
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            video: { facingMode, width: { ideal: 1280 }, height: { ideal: 720 } },
            audio: false,
          });
        } catch {
          try {
            stream = await navigator.mediaDevices.getUserMedia({
              video: { facingMode },
              audio: false,
            });
          } catch {
            stream = await navigator.mediaDevices.getUserMedia({
              video: true,
              audio: false,
            });
          }
        }
        if (stopped) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        streamRef.current = stream;
        video.muted = true;
        video.playsInline = true;
        video.setAttribute('playsinline', 'true');
        video.setAttribute('muted', 'true');
        video.srcObject = stream;
        try {
          await video.play();
          setNeedsTapToPlay(false);
          setCameraReady(true);
          setStatus('Look at the camera. Your face clocks you in or out.');
        } catch {
          setNeedsTapToPlay(true);
          setStatus('Tap "Start Live Camera" below to begin.');
        }
      } catch (err: unknown) {
        const msg = err instanceof Error ? `${err.name}: ${err.message}` : 'Camera permission is blocked.';
        setStatus(`Camera error: ${msg}`);
      }
    };
    void start();
    return () => {
      stopped = true;
      streamRef.current?.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    };
    // Update camera dependencies so it restarts when premium becomes active
  }, [ready, isAuthenticated, user?.role, facingMode, cameraRetryTick, premiumState.premium]);

  useEffect(() => {
    if (!cameraReady) return;
    let timer = 0;
    let stopped = false;
    let inFlight = false;
    let lastStatus = '';
    let pendingNoFaceCount = 0;
    let errorBackoffMs = 0;
    const updateStatus = (next: string) => {
      if (lastStatus === next) return;
      lastStatus = next;
      setStatus(next);
    };

    const tick = async () => {
      const video = videoRef.current;
      if (!video || stopped || inFlight) return;
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      if (checkingRef.current) return;
      if (!pendingChoiceRef.current && holdRef.current && Date.now() < holdUntilRef.current) return;
      if (!pendingChoiceRef.current) {
        holdRef.current = false;
        holdUntilRef.current = 0;
      }

      inFlight = true;
      const t0 = performance.now();
      let captured: { blob: Blob; scale: number } | null = null;
      let analysis: Awaited<ReturnType<typeof api.analyzeFaceFrame>> | null = null;
      try {
        // Local browser FaceDetector pre-check avoids sending empty frames to the backend
        if (!pendingChoiceRef.current && typeof window !== 'undefined' && 'FaceDetector' in window) {
          try {
            const DetectorCtor = (window as unknown as { FaceDetector: new (opts?: { fastMode?: boolean; maxDetectedFaces?: number }) => { detect: (src: HTMLVideoElement) => Promise<unknown[]> } }).FaceDetector;
            const localFaces = await new DetectorCtor({ fastMode: true, maxDetectedFaces: 2 }).detect(video);
            if (Array.isArray(localFaces) && localFaces.length === 0) {
              inFlight = false;
              if (stopped) return;
              missedRef.current += 1;
              paintScan(overlayRef.current, video, null, 'ok');
              updateStatus('Position your face inside the frame.');
              return;
            }
          } catch {
            // Fall back to server analysis when local FaceDetector is unsupported on this stream
          }
        }
        captured = await captureKioskFrame(video);
        if (!captured) {
          inFlight = false;
          return;
        }
        analysis = await api.analyzeFaceFrame(captured.blob, false);
        errorBackoffMs = 0;
      } catch (err: unknown) {
        inFlight = false;
        if (stopped) return;
        const msg = err instanceof Error ? err.message : 'Face recognition service unavailable.';
        errorBackoffMs = /too many|rate|wait/i.test(msg) ? 2500 : 1500;
        updateStatus(msg);
        return;
      }

      const scanMs = performance.now() - t0;
      avgScanMsRef.current = avgScanMsRef.current * 0.7 + scanMs * 0.3;
      inFlight = false;
      if (stopped) return;

      const inv = captured.scale > 0 ? 1 / captured.scale : 1;
      const scaledBox = analysis.box
        ? {
          x: analysis.box.x * inv,
          y: analysis.box.y * inv,
          width: analysis.box.width * inv,
          height: analysis.box.height * inv,
        }
        : undefined;
      paintScan(overlayRef.current, video, scaledBox ? { box: scaledBox } : null, scanToneRef.current);

      if (pendingChoiceRef.current) {
        if (!analysis.ok) {
          pendingNoFaceCount += 1;
          if (pendingNoFaceCount >= 2) {
            pendingNoFaceCount = 0;
            setPendingChoice(null);
            holdRef.current = false;
            holdUntilRef.current = 0;
            paintScan(overlayRef.current, video, null, 'ok');
            updateStatus('Look at the camera.');
          }
        } else {
          pendingNoFaceCount = 0;
        }
        return;
      }
      pendingNoFaceCount = 0;

      if (!analysis.ok) {
        missedRef.current += 1;
        if (analysis.code === 'FAKE_FACE') {
          setResult({
            tone: 'error',
            title: 'Fake face detected.',
            detail: 'Please present your real live face in front of the camera.',
            speech: { kind: 'not-matched' },
          });
          holdRef.current = true;
          holdUntilRef.current = Date.now() + 2500;
          updateStatus('Fake face detected.');
          return;
        }
        updateStatus(analysis.message || 'Position your face inside the frame.');
        return;
      }

      missedRef.current = 0;
      checkingRef.current = true;
      setScanPhase('verifying');
      updateStatus('Verifying identity...');

      const submitKiosk = async (
        baseBlob: Blob,
        challengeBlobs: Blob[] = [],
        challengeType = '',
      ): Promise<Awaited<ReturnType<typeof api.faceKioskClock>>> => {
        const scanNonce = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
        const res = await runFaceKiosk({
          photoBlob: baseBlob,
          challengeBlobs,
          challengeType,
          scanNonce,
        });
        if (!res.matched && res.code === 'CHALLENGE_REQUIRED' && challengeBlobs.length === 0 && !stopped) {
          const pickedType = Math.random() < 0.5 ? 'head_turn' : 'blink';
          updateStatus(pickedType === 'blink' ? 'Please blink naturally.' : 'Turn head slightly.');
          const extra: Blob[] = [];
          for (let i = 0; i < 2; i++) {
            await new Promise((r) => setTimeout(r, 220));
            if (stopped) return res;
            const ch = await captureKioskFrame(video);
            if (ch) extra.push(ch.blob);
          }
          if (extra.length > 0 && !stopped) {
            const retryNonce = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
            return runFaceKiosk({
              photoBlob: baseBlob,
              challengeBlobs: extra,
              challengeType: pickedType,
              scanNonce: retryNonce,
            });
          }
        }
        return res;
      };

      void submitKiosk(captured.blob)
        .catch(async (firstErr: unknown) => {
          const msg = firstErr instanceof Error ? firstErr.message : '';
          if (!stopped && /not registered/i.test(msg)) {
            await new Promise((r) => setTimeout(r, 120));
            const fresh = !stopped ? await captureKioskFrame(video) : null;
            if (fresh && !stopped) {
              return submitKiosk(fresh.blob);
            }
          }
          throw firstErr;
        })
        .then((saved) => {
          checkingRef.current = false;
          setScanPhase('waiting');
          if (stopped) return;
          if (!saved.matched && saved.code === 'CHALLENGE_REQUIRED') {
            updateStatus('Checking liveness.');
            return;
          }
          const name = `${saved.employee?.firstName || ''} ${saved.employee?.lastName || ''}`.trim() || 'Employee';
          const avatar = saved.employee?.avatarUrl || null;
          const empId = saved.employee?.id || '';
          const meta = empId ? employeesMapRef.current.get(empId) : undefined;
          const designation = meta?.designation || saved.employee?.role || 'Staff';
          const employeeCode = meta?.employeeCode || (empId ? `EMP-${empId.slice(0, 6).toUpperCase()}` : 'EMP');
          const rawCheckIn = (saved as any).attendance?.checkInAt;
          const clockInTime = rawCheckIn
            ? new Date(rawCheckIn).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: true })
            : new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: true });
          const todayFormatted = new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
          const empMeta: RecognizedEmployeeMeta = {
            id: empId,
            name,
            designation,
            employeeCode,
            photo: avatar,
            clockInTime,
            dateText: todayFormatted,
          };
          if (saved.action === 'choose' && saved.employee && saved.state) {
            setResult(null);
            setPendingChoice({
              employee: saved.employee,
              state: saved.state,
              options: saved.options || (saved.state === 'on_break' ? ['break-out'] : ['break-in', 'clock-out']),
              photoBlob: captured!.blob,
              message: saved.message,
              clockInTime,
            });
            holdRef.current = true;
            holdUntilRef.current = Date.now() + 5000;
            setStatus(saved.state === 'on_break' ? `${name}: End your break?` : `${name}: Choose Break In or Check Out.`);
            return;
          }
          if (saved.action === 'clock-in') {
            const lateMinutes = saved.logic?.lateMinutes ?? 0;
            if (lateMinutes > 0) {
              const hrs = Math.floor(lateMinutes / 60);
              const mins = lateMinutes % 60;
              const lateText = hrs > 0 ? `${hrs}h ${mins}m` : `${mins} min`;
              scanToneRef.current = 'warn';
              setResult({
                tone: 'warn',
                title: 'Clocked In (Late)',
                detail: `Late by ${lateText}${saved.logic?.shiftStart ? ` Â· Shift ${saved.logic.shiftStart}` : ''}`,
                photo: avatar,
                speech: { kind: 'clock-in', name, lateText },
                employee: { ...empMeta, statusLabel: 'Clocked In' },
              });
            } else {
              scanToneRef.current = 'ok';
              setResult({
                tone: 'ok',
                title: 'You are Clocked In Successfully!',
                detail: saved.logic?.shiftStart ? `On time Â· Shift ${saved.logic.shiftStart}` : (saved.message || 'Clock in saved.'),
                photo: avatar,
                speech: { kind: 'clock-in', name },
                employee: { ...empMeta, statusLabel: 'Clocked In' },
              });
            }
          } else if (saved.action === 'clock-out') {
            scanToneRef.current = 'ok';
            setResult({
              tone: 'ok',
              title: 'Clocked Out Successfully!',
              detail: saved.message || 'Clock out saved for today.',
              photo: avatar,
              speech: { kind: 'clock-out', name },
              employee: { ...empMeta, statusLabel: 'Clocked Out' },
            });
          } else if (saved.action === 'break-in') {
            scanToneRef.current = 'warn';
            setResult({
              tone: 'warn',
              title: `${name} is on break`,
              detail: saved.message || 'Break started.',
              photo: avatar,
              speech: { kind: 'break-in', name },
              employee: { ...empMeta, statusLabel: 'On Break' },
            });
          } else if (saved.action === 'break-out') {
            scanToneRef.current = 'ok';
            setResult({
              tone: 'ok',
              title: `${name} is back from break`,
              detail: saved.message || 'Break ended.',
              photo: avatar,
              speech: { kind: 'break-out', name },
              employee: { ...empMeta, statusLabel: 'Working' },
            });
          } else {
            scanToneRef.current = 'warn';
            setResult({
              tone: 'warn',
              title: name,
              detail: saved.message || 'Clock is not allowed right now.',
              photo: avatar,
              employee: { ...empMeta, statusLabel: 'Notice' },
            });
          }
          holdRef.current = true;
          holdUntilRef.current = Date.now() + 5000;
          setStatus('Position your face inside the frame.');
        })
        .catch((error: unknown) => {
          checkingRef.current = false;
          setScanPhase('waiting');
          if (stopped) return;
          const message = error instanceof Error ? error.message : 'Face not registered.';
          setResult({
            tone: 'error',
            title: /fake/i.test(message) ? 'Fake face detected.' : /network|unavailable|timeout/i.test(message) ? 'Verification failed.' : 'Face not registered.',
            detail: message,
            speech: { kind: 'not-matched' },
          });
          holdRef.current = true;
          holdUntilRef.current = Date.now() + 2500;
          updateStatus('Position your face inside the frame.');
        });
    };
    const nextDelay = () => {
      if (errorBackoffMs > 0) return errorBackoffMs;
      if (missedRef.current >= 2) return 1000;
      return 320;
    };
    const loop = async () => {
      if (stopped) return;
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
        timer = window.setTimeout(loop, 500);
        return;
      }
      await tick();
      if (!stopped) timer = window.setTimeout(loop, nextDelay());
    };
    const onVisibility = () => {
      if (!stopped && document.visibilityState === 'visible') {
        window.clearTimeout(timer);
        timer = window.setTimeout(loop, 80);
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    void loop();
    return () => {
      stopped = true;
      document.removeEventListener('visibilitychange', onVisibility);
      window.clearTimeout(timer);
    };
  }, [cameraReady]);

  const handleChoiceAction = async (action: 'break-in' | 'break-out' | 'clock-out') => {
    if (!pendingChoice || actionBusy) return;
    setActionBusy(true);
    setStatus('Savingâ€¦');
    try {
      const saved = await runFaceKiosk({
        photoBlob: pendingChoice.photoBlob,
        action,
      });
      const name = `${saved.employee?.firstName || pendingChoice.employee.firstName || ''} ${saved.employee?.lastName || pendingChoice.employee.lastName || ''}`.trim() || 'Employee';
      const avatar = saved.employee?.avatarUrl ?? pendingChoice.employee.avatarUrl ?? null;
      holdRef.current = true;
      holdUntilRef.current = Date.now() + 5000;
      const empId = pendingChoice.employee.id || '';
      const meta = empId ? employeesMapRef.current.get(empId) : undefined;
      const empMeta: RecognizedEmployeeMeta = {
        id: empId,
        name,
        designation: meta?.designation || pendingChoice.employee.role || 'Staff',
        employeeCode: meta?.employeeCode || (empId ? `EMP-${empId.slice(0, 6).toUpperCase()}` : 'EMP'),
        photo: avatar,
        clockInTime: pendingChoice.clockInTime || clockText,
        dateText,
      };
      setPendingChoice(null);
      if (action === 'break-in') {
        scanToneRef.current = 'warn';
        setResult({
          tone: 'warn',
          title: 'Break Started',
          detail: saved.message || 'Break started.',
          photo: avatar,
          speech: { kind: 'break-in', name },
          employee: { ...empMeta, statusLabel: 'On Break' },
        });
      } else if (action === 'break-out') {
        scanToneRef.current = 'ok';
        setResult({
          tone: 'ok',
          title: 'Back From Break',
          detail: saved.message || 'Break ended. Work resumed.',
          photo: avatar,
          speech: { kind: 'break-out', name },
          employee: { ...empMeta, statusLabel: 'Working' },
        });
      } else {
        scanToneRef.current = 'ok';
        setResult({
          tone: 'ok',
          title: 'Clocked Out Successfully!',
          detail: saved.message || 'Clock out saved for today.',
          photo: avatar,
          speech: { kind: 'clock-out', name },
          employee: { ...empMeta, statusLabel: 'Clocked Out' },
        });
      }
      setStatus('Position your face inside the frame.');
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Action failed.';
      setPendingChoice(null);
      setResult({ tone: 'error', title: 'Action failed', detail: message });
      setStatus('Look at the camera.');
    } finally {
      setActionBusy(false);
    }
  };

  const handleKioskLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError('');
    setLoggingIn(true);
    try {
      const res = await login(loginEmail.trim(), loginPassword);
      if (!res.success) {
        setLoginError(res.message || 'Invalid email or password.');
      } else if (!canOpenKiosk(res.role, res)) {
        setLoginError('Only a Company Admin account can start the Face Clock Kiosk.');
      }
    } catch (err: unknown) {
      setLoginError(err instanceof Error ? err.message : 'Login failed.');
    } finally {
      setLoggingIn(false);
    }
  };

  if (!ready || isLoading) {
    return (
      <div className="h-[100dvh] w-full bg-[#0f172a] flex items-center justify-center">
        <div className="w-8 h-8 border-2 border-emerald-200 border-t-emerald-500 rounded-full animate-spin" />
      </div>
    );
  }

  // Standalone Kiosk Login Screen (stays ONLY on /face-clock after login)
  if (!isAuthenticated) {
    return (
      <div className="min-h-[100dvh] w-full bg-slate-950 text-white flex items-center justify-center p-4">
        <div className="w-full max-w-md rounded-3xl border border-slate-800 bg-slate-900/90 p-6 sm:p-8 shadow-2xl space-y-6">
          <div className="flex flex-col items-center text-center gap-2">
            <div className="w-14 h-14 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 flex items-center justify-center">
              <ScanFace className="w-7 h-7" />
            </div>
            <h1 className="text-xl font-bold tracking-tight mt-1">24×7 Face Clock Kiosk</h1>
            <p className="text-xs text-slate-400">
              Sign in with your Company Admin email &amp; password to run the always-on face attendance terminal.
            </p>
          </div>

          {loginError && (
            <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-300 font-medium">
              {loginError}
            </div>
          )}

          <form onSubmit={handleKioskLogin} className="space-y-4">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-300 block">Admin Email</label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  required
                  type="email"
                  value={loginEmail}
                  onChange={(e) => setLoginEmail(e.target.value)}
                  placeholder="admin@company.com"
                  className="w-full pl-10 pr-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-emerald-500"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-300 block">Password</label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  required
                  type={showPassword ? 'text' : 'password'}
                  value={loginPassword}
                  onChange={(e) => setLoginPassword(e.target.value)}
                  placeholder="Enter password"
                  className="w-full pl-10 pr-10 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-emerald-500"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((p) => !p)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={loggingIn}
              className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-sm transition cursor-pointer disabled:opacity-50"
            >
              {loggingIn ? 'Starting Kiosk...' : 'Start Face Clock Kiosk'}
            </button>
          </form>

          <div className="flex items-center justify-center gap-2 text-[11px] text-slate-500 pt-1">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
            <span>Screen stays awake 24×7 Â· Works on Mobile &amp; Tablet</span>
          </div>
        </div>
      </div>
    );
  }

  if (!canOpenKiosk(user?.role, user)) {
    return (
      <div className="h-[100dvh] w-full bg-[#0f172a] text-white flex flex-col items-center justify-center gap-4 px-6 text-center">
        <ScanFace className="w-10 h-10 text-emerald-400" />
        <p className="text-lg font-semibold">Only a Company Admin can open the face clock.</p>
        <div className="flex flex-wrap items-center justify-center gap-2">
          <button
            type="button"
            onClick={() => logout()}
            className="px-4 py-2 rounded-xl bg-emerald-600 text-white text-sm font-semibold cursor-pointer"
          >
            Login as Admin
          </button>
          <button
            type="button"
            onClick={() => router.push('/dashboard')}
            className="px-4 py-2 rounded-xl bg-white text-slate-900 text-sm font-semibold cursor-pointer"
          >
            Back to Dashboard
          </button>
        </div>
      </div>
    );
  }

  if (premiumState.loading) {
    return (
      <div className="h-[100dvh] w-full bg-slate-950 text-white flex flex-col items-center justify-center gap-3 px-6 text-center">
        <Crown className="w-10 h-10 text-amber-400 animate-pulse" />
        <p className="text-sm font-semibold text-slate-300">Checking company planâ€¦</p>
      </div>
    );
  }

  if (!premiumState.premium) {
    return (
      <div className="h-[100dvh] w-full bg-slate-950 text-white flex flex-col items-center justify-center gap-4 px-6 text-center">
        <div className="w-16 h-16 rounded-2xl bg-amber-500/15 border border-amber-400/30 text-amber-400 flex items-center justify-center">
          <Crown className="w-8 h-8" />
        </div>
        <div className="space-y-1.5 max-w-sm">
          <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/20 border border-amber-400/30 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider text-amber-300">
            Premium Feature
          </span>
          <h1 className="text-xl font-bold text-white">Face Clock Kiosk</h1>
          <p className="text-sm text-slate-400">
            {premiumState.message || 'Please purchase a Premium plan to unlock 24×7 Face Clock Kiosk.'}
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
          {!(user as any)?.faceKioskOnly && (
            <>
              <button
                type="button"
                onClick={() => router.push('/dashboard?module=plans')}
                className="px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-sm font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Crown className="w-4 h-4" />
                <span>Upgrade to Premium</span>
              </button>
              <button
                type="button"
                onClick={() => router.push('/dashboard')}
                className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-sm font-semibold cursor-pointer"
              >
                Back to Dashboard
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() => logout()}
            className="px-4 py-2.5 rounded-xl bg-slate-900 border border-slate-700 hover:bg-slate-800 text-slate-300 text-sm font-semibold cursor-pointer"
          >
            Logout
          </button>
        </div>
      </div>
    );
  }

  const activeEmployee: RecognizedEmployeeMeta | null = pendingChoice
    ? (() => {
      const empId = pendingChoice.employee.id || '';
      const meta = empId ? employeesMapRef.current.get(empId) : undefined;
      return {
        id: empId,
        name: `${pendingChoice.employee.firstName || ''} ${pendingChoice.employee.lastName || ''}`.trim() || 'Employee',
        designation: meta?.designation || pendingChoice.employee.role || 'Staff',
        employeeCode: meta?.employeeCode || (empId ? `EMP-${empId.slice(0, 6).toUpperCase()}` : 'EMP'),
        photo: pendingChoice.employee.avatarUrl || null,
        clockInTime: pendingChoice.clockInTime || clockText,
        dateText,
        statusLabel: pendingChoice.state === 'on_break' ? 'Currently On Break' : 'Currently Clocked In',
      };
    })()
    : result?.employee || null;

  const isErrorTone = result?.tone === 'error';
  const isWarnTone = result?.tone === 'warn';
  const isSuccessTone = result?.tone === 'ok';

  const frameCornerColor = isErrorTone
    ? 'border-rose-500'
    : isWarnTone
      ? 'border-amber-400'
      : 'border-emerald-400';

  return (
    <div className="fixed inset-0 h-[100dvh] w-full flex flex-col bg-[#F0F9F4] dark:bg-[#0B1310] text-[#111827] dark:text-slate-100 select-none overflow-y-auto lg:overflow-hidden">
      <style>{`
        @keyframes faceScanLine {
          0% { top: 8%; opacity: 0.2; }
          50% { top: 88%; opacity: 0.95; }
          100% { top: 8%; opacity: 0.2; }
        }
      `}</style>

      {/* Top HRMS Header */}
      <header className="h-14 sm:h-16 shrink-0 bg-[#14532D] dark:bg-[#0D2E1B] text-white border-b border-[#166534]/50 px-4 sm:px-6 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex items-center gap-2 shrink-0">
            <div className="w-8 h-8 rounded-lg bg-white p-1 flex items-center justify-center shadow-xs">
              <img src="/logo.png" alt="MyOwn HRMS" className="w-full h-full object-contain" />
            </div>
            <span className="font-bold text-sm sm:text-base tracking-tight hidden sm:inline">MyOwn HRMS</span>
          </div>
          <span className="h-5 w-px bg-white/25 hidden sm:inline-block" />
          <div className="flex items-center gap-2 min-w-0">
            <ScanFace className="w-5 h-5 text-emerald-300 shrink-0" />
            <h1 className="text-sm sm:text-base font-semibold truncate">Face Clock</h1>
          </div>
        </div>

        <div className="flex items-center gap-2 sm:gap-3 shrink-0">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 border border-white/15 px-2.5 sm:px-3 py-1 text-xs font-medium">
            <span className={`w-2 h-2 rounded-full ${isConnected ? 'bg-emerald-400 animate-pulse' : 'bg-amber-400'}`} />
            <span>{isConnected ? 'Online' : 'Offline'}</span>
          </span>

          {dateText && (
            <span className="hidden md:inline-flex items-center gap-1.5 rounded-full bg-white/10 border border-white/15 px-3 py-1 text-xs font-medium">
              <CalendarDays className="w-3.5 h-3.5 text-emerald-300" />
              <span>{dateText}</span>
            </span>
          )}

          {clockText && (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 border border-white/15 px-2.5 sm:px-3 py-1 text-xs font-mono font-semibold tabular-nums">
              <Clock className="w-3.5 h-3.5 text-emerald-300 hidden sm:inline" />
              <span>{clockText}</span>
            </span>
          )}

          <button
            type="button"
            onClick={() => {
              unlockKioskSpeech();
              setShowVoiceModal(true);
            }}
            aria-label="Settings"
            title="Voice Settings"
            className="w-8 h-8 sm:w-9 sm:h-9 inline-flex items-center justify-center rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 transition cursor-pointer"
          >
            <Settings className="w-4 h-4 text-white" />
          </button>
        </div>
      </header>

      {/* Main Split Body: 68% Camera / 32% Employee Panel */}
      <main className="flex-1 min-h-0 p-3 sm:p-5 flex flex-col lg:flex-row gap-4 sm:gap-5">
        {/* Left Camera Section (68%) */}
        <section className="relative w-full lg:w-[68%] min-h-[340px] sm:min-h-[420px] lg:min-h-0 lg:h-full rounded-2xl overflow-hidden bg-slate-950 border border-[#E2EAE5] dark:border-emerald-900/40 shadow-sm">
          <video
            ref={videoRef}
            autoPlay
            muted
            playsInline
            className={`absolute inset-0 h-full w-full object-cover ${facingMode === 'user' ? 'scale-x-[-1]' : ''}`}
          />
          <canvas
            ref={overlayRef}
            className={`pointer-events-none absolute inset-0 h-full w-full object-cover ${facingMode === 'user' ? 'scale-x-[-1]' : ''}`}
          />

          {/* Top-Left Company Name & Top-Right Camera Controls */}
          <div className="absolute inset-x-0 top-0 z-10 p-3 sm:p-4 flex items-center justify-between gap-2">
            <div className="inline-flex items-center gap-2 rounded-xl bg-slate-900/75 backdrop-blur-md border border-white/15 px-3 py-1.5 text-xs font-semibold text-white max-w-[55%]">
              <Building2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              <span className="truncate">{user?.companyName || 'MyOwn HRMS'}</span>
            </div>

            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  const next = !soundOn;
                  setSoundOn(next);
                  if (next) {
                    unlockKioskSpeech();
                    speakKioskText({ kind: 'test' }, {
                      enabled: true,
                      lang: voiceLang,
                      gender: voiceGender,
                    });
                  } else if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
                    window.speechSynthesis.cancel();
                  }
                }}
                aria-label={soundOn ? 'Voice' : 'Muted'}
                title={soundOn ? 'Voice Enabled' : 'Muted'}
                className="w-9 h-9 inline-flex items-center justify-center rounded-xl bg-slate-900/75 hover:bg-slate-900/95 border border-white/15 text-white backdrop-blur-md transition cursor-pointer"
              >
                {soundOn ? <Volume2 className="w-4 h-4 text-emerald-400" /> : <VolumeX className="w-4 h-4 text-slate-400" />}
              </button>

              <button
                type="button"
                onClick={() => setFacingMode((m) => (m === 'user' ? 'environment' : 'user'))}
                aria-label="Flip Camera"
                title="Flip / Refresh Camera"
                className="w-9 h-9 inline-flex items-center justify-center rounded-xl bg-slate-900/75 hover:bg-slate-900/95 border border-white/15 text-white backdrop-blur-md transition cursor-pointer"
              >
                <RefreshCw className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={() => void toggleFullscreen()}
                aria-label={isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}
                title={isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}
                className="w-9 h-9 inline-flex items-center justify-center rounded-xl bg-slate-900/75 hover:bg-slate-900/95 border border-white/15 text-white backdrop-blur-md transition cursor-pointer"
              >
                {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
              </button>

              <button
                type="button"
                onClick={() => ((user as any)?.faceKioskOnly ? logout() : router.push('/dashboard'))}
                aria-label={(user as any)?.faceKioskOnly ? 'Logout' : 'Back to Dashboard'}
                title={(user as any)?.faceKioskOnly ? 'Logout' : 'Back to Dashboard'}
                className="w-9 h-9 inline-flex items-center justify-center rounded-xl bg-slate-900/75 hover:bg-[#166534] border border-white/15 text-white backdrop-blur-md transition cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Bottom Camera Instruction Pill */}
          <div className="pointer-events-none absolute inset-x-0 bottom-4 z-10 flex justify-center px-4">
            <div
              className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs sm:text-sm font-medium backdrop-blur-md border shadow-md ${isErrorTone
                ? 'bg-rose-950/85 border-rose-500/50 text-rose-100'
                : isSuccessTone
                  ? 'bg-emerald-950/85 border-emerald-400/50 text-emerald-100'
                  : isWarnTone
                    ? 'bg-amber-950/85 border-amber-400/50 text-amber-100'
                    : 'bg-slate-900/80 border-white/15 text-white'
                }`}
            >
              <ScanFace className="w-4 h-4 shrink-0" />
              <span>{status}</span>
            </div>
          </div>

          {/* Tap-to-Start / Opening Camera Overlay */}
          {!needsHttps && !cameraReady && (
            <div className="absolute inset-0 z-10 flex flex-col items-center justify-center px-6 text-center bg-slate-950/80">
              <div className="flex flex-col items-center gap-3 bg-slate-900/90 backdrop-blur-md border border-white/15 rounded-2xl px-6 py-5 shadow-xl max-w-xs w-full text-white">
                <ScanFace className="w-9 h-9 text-emerald-400 animate-pulse" />
                <p className="text-xs text-slate-200 font-medium">
                  {needsTapToPlay ? status : 'Opening camera...'}
                </p>
                {needsTapToPlay && (
                  <button
                    type="button"
                    onClick={async () => {
                      unlockKioskSpeech();
                      if (videoRef.current) {
                        try {
                          await videoRef.current.play();
                          setNeedsTapToPlay(false);
                          setCameraReady(true);
                          setStatus('Position your face inside the frame.');
                          return;
                        } catch {
                          // fall through to re-request stream
                        }
                      }
                      setCameraRetryTick((n) => n + 1);
                    }}
                    className="w-full py-2.5 px-5 rounded-xl bg-[#166534] hover:bg-[#14532D] text-white font-semibold text-sm transition cursor-pointer"
                  >
                    Start Live Camera
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Mobile HTTPS Prompt */}
          {needsHttps && (
            <div className="absolute inset-0 z-10 flex flex-col items-center justify-center px-6 text-center bg-slate-950 text-white">
              <div className="w-16 h-16 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 flex items-center justify-center mb-4">
                <ScanFace className="w-8 h-8" />
              </div>
              <h2 className="text-base font-bold mb-1.5">HTTPS Needed for Live Camera</h2>
              <p className="text-xs text-slate-400 max-w-xs mb-5">
                Mobile browsers require an <strong className="text-slate-200">https://</strong> connection to open the live face-scanning camera.
              </p>
              <button
                type="button"
                onClick={() => {
                  window.location.href = `https://${window.location.hostname}:3443${window.location.pathname}`;
                }}
                className="w-full max-w-xs py-3 px-6 rounded-xl bg-[#166534] hover:bg-[#14532D] text-white font-semibold text-sm shadow-lg transition cursor-pointer"
              >
                Open HTTPS Live Camera
              </button>
            </div>
          )}
        </section>

        {/* Right Employee Panel (32%) */}
        <aside className="w-full lg:w-[32%] lg:h-full bg-white dark:bg-slate-900 rounded-2xl border border-[#E2EAE5] dark:border-emerald-900/40 shadow-sm p-5 sm:p-6 flex flex-col justify-between min-h-0 overflow-y-auto">
          {activeEmployee ? (
            /* Recognized Employee State (Clock In / Already Clocked In / Break / Check Out) */
            <div className="flex flex-col h-full justify-between gap-5">
              <div className="flex flex-col items-center text-center gap-3 pt-2">
                <div className="relative">
                  {activeEmployee.photo ? (
                    <img
                      src={activeEmployee.photo}
                      alt={activeEmployee.name}
                      className={`w-24 h-24 rounded-full object-cover border-4 ${isWarnTone || pendingChoice?.state === 'on_break'
                        ? 'border-amber-400'
                        : 'border-[#166534]'
                        }`}
                    />
                  ) : (
                    <div
                      className={`w-24 h-24 rounded-full flex items-center justify-center text-2xl font-bold border-4 ${isWarnTone || pendingChoice?.state === 'on_break'
                        ? 'bg-amber-50 text-amber-700 border-amber-400'
                        : 'bg-[#E5F5EB] text-[#166534] border-[#166534]'
                        }`}
                    >
                      {(activeEmployee.name[0] || 'E').toUpperCase()}
                    </div>
                  )}
                  <span
                    className={`absolute -bottom-1 -right-1 w-7 h-7 rounded-full flex items-center justify-center border-2 border-white dark:border-slate-900 shadow-xs ${isWarnTone || pendingChoice?.state === 'on_break'
                      ? 'bg-amber-500 text-white'
                      : 'bg-[#166534] text-white'
                      }`}
                  >
                    <CheckCircle2 className="w-4 h-4" />
                  </span>
                </div>

                {/* Status Badge */}
                <div
                  className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold ${pendingChoice
                    ? pendingChoice.state === 'on_break'
                      ? 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200'
                      : 'bg-[#E5F5EB] text-[#166534] dark:bg-emerald-900/40 dark:text-emerald-200'
                    : isWarnTone
                      ? 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200'
                      : 'bg-[#166534] text-white'
                    }`}
                >
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                  <span>{result?.title || activeEmployee.statusLabel || 'Verified'}</span>
                </div>

                <div className="space-y-1">
                  <h2 className="text-xl font-bold text-[#111827] dark:text-white leading-tight">
                    {activeEmployee.name}
                  </h2>
                  <p className="text-xs sm:text-sm text-[#64748B] dark:text-slate-400 font-medium">
                    {activeEmployee.designation}
                  </p>
                  <div className="pt-1">
                    <span className="inline-flex items-center gap-1.5 rounded-lg bg-[#F0F9F4] dark:bg-emerald-950/60 border border-[#E2EAE5] dark:border-emerald-900/40 px-2.5 py-1 text-xs font-semibold text-[#166534] dark:text-emerald-300">
                      <BadgeCheck className="w-3.5 h-3.5" />
                      <span>{activeEmployee.employeeCode}</span>
                    </span>
                  </div>
                </div>

                {result?.detail && (
                  <p className="text-xs text-[#64748B] dark:text-slate-400 max-w-xs">{result.detail}</p>
                )}
              </div>

              {/* Date & Clock-In Time Cards */}
              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-xl bg-[#F0F9F4] dark:bg-slate-800/70 border border-[#E2EAE5] dark:border-slate-700 p-3">
                  <div className="flex items-center gap-1.5 text-[#166534] dark:text-emerald-400 text-xs font-semibold">
                    <CalendarDays className="w-3.5 h-3.5" />
                    <span>{activeEmployee.dateText || dateText}</span>
                  </div>
                  <div className="text-[11px] text-[#64748B] dark:text-slate-400 mt-0.5">Date</div>
                </div>

                <div className="rounded-xl bg-[#F0F9F4] dark:bg-slate-800/70 border border-[#E2EAE5] dark:border-slate-700 p-3">
                  <div className="flex items-center gap-1.5 text-[#166534] dark:text-emerald-400 text-xs font-semibold tabular-nums">
                    <Clock className="w-3.5 h-3.5" />
                    <span>{activeEmployee.clockInTime || clockText}</span>
                  </div>
                  <div className="text-[11px] text-[#64748B] dark:text-slate-400 mt-0.5">Clock In Time</div>
                </div>
              </div>

              {/* Action Buttons */}
              <div className="space-y-2.5">
                {pendingChoice ? (
                  pendingChoice.state === 'on_break' ? (
                    <button
                      type="button"
                      disabled={actionBusy}
                      onClick={() => void handleChoiceAction('break-out')}
                      className="w-full py-3 px-4 rounded-xl bg-[#166534] hover:bg-[#14532D] text-white font-semibold text-sm flex items-center justify-center gap-2 transition cursor-pointer disabled:opacity-50"
                    >
                      <Play className="w-4 h-4 fill-current" />
                      <span>{actionBusy ? 'Saving...' : 'Break Out (Resume Work)'}</span>
                    </button>
                  ) : (
                    <div className="grid grid-cols-2 gap-2.5">
                      <button
                        type="button"
                        disabled={actionBusy}
                        onClick={() => void handleChoiceAction('break-in')}
                        className="py-3 px-3 rounded-xl bg-[#E5F5EB] hover:bg-[#D4EEDC] border border-[#166534]/25 text-[#166534] font-semibold text-sm flex items-center justify-center gap-2 transition cursor-pointer disabled:opacity-50"
                      >
                        <Coffee className="w-4 h-4" />
                        <span>Break In</span>
                      </button>
                      <button
                        type="button"
                        disabled={actionBusy}
                        onClick={() => void handleChoiceAction('clock-out')}
                        className="py-3 px-3 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-semibold text-sm flex items-center justify-center gap-2 transition cursor-pointer disabled:opacity-50"
                      >
                        <Square className="w-4 h-4 fill-current" />
                        <span>Check Out</span>
                      </button>
                    </div>
                  )
                ) : null}

                <button
                  type="button"
                  disabled={actionBusy}
                  onClick={() => {
                    setPendingChoice(null);
                    setResult(null);
                    holdRef.current = false;
                    holdUntilRef.current = 0;
                    setStatus('Position your face inside the frame.');
                  }}
                  className="w-full py-2.5 rounded-xl border border-[#E2EAE5] dark:border-slate-700 hover:bg-[#F0F9F4] dark:hover:bg-slate-800 text-xs font-semibold text-[#64748B] dark:text-slate-300 transition cursor-pointer"
                >
                  {pendingChoice ? 'Cancel' : 'Done Â· Scan Next'}
                </button>
              </div>
            </div>
          ) : isErrorTone && result ? (
            /* Error State (Face not registered / Verification failed / Fake face) */
            <div className="flex flex-col h-full justify-center items-center text-center gap-4 py-6">
              <div className="w-16 h-16 rounded-2xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-rose-600 flex items-center justify-center">
                <AlertCircle className="w-8 h-8" />
              </div>
              <div className="space-y-1.5 max-w-xs">
                <span className="inline-flex items-center rounded-full bg-rose-100 dark:bg-rose-900/40 px-3 py-0.5 text-[11px] font-semibold text-rose-700 dark:text-rose-300">
                  Verification Error
                </span>
                <h2 className="text-lg font-bold text-[#111827] dark:text-white">{result.title}</h2>
                <p className="text-xs sm:text-sm text-[#64748B] dark:text-slate-400">{result.detail}</p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setResult(null);
                  holdRef.current = false;
                  holdUntilRef.current = 0;
                  setStatus('Position your face inside the frame.');
                }}
                className="px-5 py-2.5 rounded-xl bg-[#166534] hover:bg-[#14532D] text-white text-xs font-semibold transition cursor-pointer"
              >
                Try Again
              </button>
            </div>
          ) : (
            /* Idle / Scanning / Verifying State */
            <div className="flex flex-col h-full justify-between gap-6 py-2">
              <div className="flex-1 flex flex-col items-center justify-center text-center gap-4">
                <div
                  className={`w-20 h-20 rounded-2xl flex items-center justify-center border transition-all ${scanPhase === 'verifying'
                    ? 'bg-[#166534] text-white border-[#166534] animate-pulse'
                    : 'bg-[#E5F5EB] dark:bg-emerald-950/60 text-[#166534] dark:text-emerald-400 border-[#166534]/20'
                    }`}
                >
                  <ScanFace className="w-10 h-10" />
                </div>

                <div className="space-y-1.5 max-w-xs">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-[#E5F5EB] dark:bg-emerald-950/60 px-3 py-1 text-[11px] font-semibold text-[#166534] dark:text-emerald-300">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#166534] dark:bg-emerald-400 animate-pulse" />
                    <span>
                      {scanPhase === 'verifying'
                        ? 'Verifying Employee...'
                        : cameraReady
                          ? 'Scanning Face'
                          : 'Waiting for Camera'}
                    </span>
                  </span>

                  <h2 className="text-lg sm:text-xl font-bold text-[#111827] dark:text-white pt-1">
                    {scanPhase === 'verifying' ? 'Identifying Employee' : 'Waiting for Face'}
                  </h2>
                  <p className="text-xs sm:text-sm text-[#64748B] dark:text-slate-400">
                    {scanPhase === 'verifying'
                      ? 'Matching biometric profile and checking attendance status...'
                      : 'Stand in front of the camera to automatically mark Clock In, Break, or Check Out.'}
                  </p>
                </div>
              </div>

              <div className="rounded-xl bg-[#F0F9F4] dark:bg-slate-800/70 border border-[#E2EAE5] dark:border-slate-700 p-4 space-y-2.5 text-left">
                <div className="text-xs font-bold text-[#166534] dark:text-emerald-400 uppercase tracking-wider">
                  Quick Guide
                </div>
                <div className="space-y-1.5 text-xs text-[#64748B] dark:text-slate-400">
                  <div className="flex items-center gap-2">
                    <span className="w-5 h-5 rounded-full bg-[#E5F5EB] text-[#166534] font-bold text-[11px] flex items-center justify-center shrink-0">1</span>
                    <span>Center your face inside the green frame</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="w-5 h-5 rounded-full bg-[#E5F5EB] text-[#166534] font-bold text-[11px] flex items-center justify-center shrink-0">2</span>
                    <span>Ensure good lighting without glare</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="w-5 h-5 rounded-full bg-[#E5F5EB] text-[#166534] font-bold text-[11px] flex items-center justify-center shrink-0">3</span>
                    <span>Attendance marks automatically in ~1s</span>
                  </div>
                </div>
              </div>
            </div>
          )}
        </aside>
      </main>

      {/* Voice Language & Gender Customization Modal */}
      {showVoiceModal && (
        <div className="fixed inset-0 z-30 flex items-center justify-center bg-black/60 px-4">
          <div className="w-full max-w-sm rounded-2xl border border-[#E2EAE5] dark:border-slate-700 bg-white dark:bg-slate-900 p-5 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-[#111827] dark:text-white">Voice Settings</h2>
              <button
                type="button"
                onClick={() => setShowVoiceModal(false)}
                className="p-1.5 rounded-lg text-[#64748B] hover:bg-[#F0F9F4] dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2">
              <label className="text-xs font-semibold text-[#111827] dark:text-slate-300 block">Language</label>
              <div className="grid grid-cols-2 gap-2">
                {KIOSK_VOICE_LANGUAGES.map((item) => (
                  <button
                    key={item.code}
                    type="button"
                    onClick={() => setVoiceLang(item.code)}
                    className={`px-3 py-2 rounded-xl border text-left text-xs font-semibold transition cursor-pointer ${voiceLang === item.code
                      ? 'bg-[#E5F5EB] border-[#166534] text-[#166534] dark:bg-emerald-950/60 dark:text-emerald-300'
                      : 'bg-[#F0F9F4] dark:bg-slate-800 border-[#E2EAE5] dark:border-slate-700 text-[#111827] dark:text-slate-300'
                      }`}
                  >
                    <div>{item.label}</div>
                    <div className="text-[10px] text-[#64748B] dark:text-slate-400">{item.native}</div>
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <label className="text-xs font-semibold text-[#111827] dark:text-slate-300 block">Voice Type</label>
              <div className="grid grid-cols-2 gap-2">
                {(['female', 'male'] as const).map((g) => (
                  <button
                    key={g}
                    type="button"
                    onClick={() => setVoiceGender(g)}
                    className={`py-2.5 rounded-xl border text-xs font-bold capitalize transition cursor-pointer ${voiceGender === g
                      ? 'bg-[#E5F5EB] border-[#166534] text-[#166534] dark:bg-emerald-950/60 dark:text-emerald-300'
                      : 'bg-[#F0F9F4] dark:bg-slate-800 border-[#E2EAE5] dark:border-slate-700 text-[#111827] dark:text-slate-300'
                      }`}
                  >
                    {g}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  unlockKioskSpeech();
                  speakKioskText({ kind: 'test' }, {
                    enabled: true,
                    lang: voiceLang,
                    gender: voiceGender,
                  });
                }}
                className="py-2.5 rounded-xl border border-[#E2EAE5] dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-[#F0F9F4] text-[#111827] dark:text-white text-xs font-bold cursor-pointer"
              >
                Test Voice
              </button>
              <button
                type="button"
                disabled={savingVoice}
                onClick={async () => {
                  setSavingVoice(true);
                  try {
                    await api.saveKioskVoice({
                      kioskVoiceLang: voiceLang,
                      kioskVoiceGender: voiceGender,
                    });
                    setShowVoiceModal(false);
                  } catch {
                    // keep modal open if save fails
                  } finally {
                    setSavingVoice(false);
                  }
                }}
                className="py-2.5 rounded-xl bg-[#166534] hover:bg-[#14532D] text-white text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                {savingVoice ? 'Saving...' : 'Save'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
