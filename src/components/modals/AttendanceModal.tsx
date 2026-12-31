'use client';

import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  X,
  Clock,
  Play,
  Square,
  Coffee,
  CheckCircle,
  MapPin,
  AlertTriangle,
  RefreshCw,
  Camera,
  RotateCcw,
  Sparkles,
  Check,
  Lock,
  Home,
} from 'lucide-react';
import { useAuth, isUserAdminRole } from '../../context/AuthContext';
import { canUseFaceSelfie } from '../../lib/rolePermissions';
import { useSocket } from '../../context/SocketContext';
import { useWorkSession } from '../../context/WorkSessionContext';
import { api } from '../../lib/api';
import {
  performCheckIn,
  performCheckOut,
  performTakeBreak,
  performResumeWork,
  updateLocalRecordFromBackend,
} from '../../lib/attendanceService';
import { getCurrentGPSLocation, isEmployeeWFHEnabled, saveOfficeGeofenceConfig, verifyCurrentGeofence } from '../../lib/geoService';
import { detectUserDevice, formatDeviceSummary } from '../../lib/deviceDetector';
import { ModernDigitClock } from '../common/ModernDigitClock';
import { AvatarCropModal } from '../common/AvatarCropModal';
import { validateImageFile } from '../../lib/imageUtils';
import { useModalOverlay } from '../../lib/useModalOverlay';
import {
  verifyShiftTimeWindow,
  ShiftVerificationResult,
} from '../../lib/shiftScheduleService';

interface AttendanceModalProps {
  isOpen: boolean;
  onClose: () => void;
  onRefresh: () => void;
}

export const AttendanceModal: React.FC<AttendanceModalProps> = ({ isOpen, onClose, onRefresh }) => {
  const { user, role, portalMode, planStatus, updateUserProfile } = useAuth();
  const { showToast } = useSocket();
  const notifyPunchError = (title: string, message: string) => {
    showToast({ type: 'error', title, message });
  };
  const {
    punchBlockMessage,
    status: sessionStatus,
    liveWorkedHMS: sessionWorked,
    liveBreakWords: sessionBreak,
    totalWorkedHMS,
    punches: sessionPunches,
  } = useWorkSession();
  const currentEmpId = user.employeeId || user.id || '';

  const rawRole = (user?.role || role || '').toUpperCase();
  const hasFaceSelfie = Boolean(planStatus?.premium && Array.isArray(planStatus?.features) && planStatus.features.includes('face_selfie'));
  const hasGeofence = Boolean(planStatus?.premium && Array.isArray(planStatus?.features) && planStatus.features.includes('geofence'));
  const [ipCheckEnabled, setIpCheckEnabled] = useState(false);
  const [dynamicIpFallbackEnabled, setDynamicIpFallbackEnabled] = useState(false);
  const [faceVerificationRequired, setFaceVerificationRequired] = useState(false);
  const [verificationMode, setVerificationMode] = useState<string>('STANDARD');
  const [wfhApprovedToday, setWfhApprovedToday] = useState(false);
  useEffect(() => {
    if (!isOpen) return;
    let active = true;
    Promise.all([
      api.getMyWfhToday().catch(() => ({ isWfhToday: false })),
      api.getGeofence().catch(() => null),
    ]).then(([wfhRes, fenceRes]: any[]) => {
      if (!active) return;
      setWfhApprovedToday(Boolean(wfhRes?.isWfhToday));
      setIpCheckEnabled(Boolean(fenceRes?.ipCheckEnabled));
      setDynamicIpFallbackEnabled(Boolean(fenceRes?.dynamicIpFallbackEnabled));
      setFaceVerificationRequired(Boolean(fenceRes?.faceVerificationRequired));
      setVerificationMode(String(fenceRes?.verificationMode || 'STANDARD'));
    });
    return () => {
      active = false;
    };
  }, [isOpen]);
  const isAdminUser =
    rawRole === 'ADMIN' ||
    rawRole === 'HR_ADMIN' ||
    isUserAdminRole(rawRole) ||
    portalMode === 'admin';

  const [time, setTime] = useState<Date | null>(null);
  const [pendingCropFile, setPendingCropFile] = useState<File | null>(null);
  const [punchState, setPunchState] = useState<{
    canCheckIn: boolean;
    status: 'not_started' | 'working' | 'on_break' | 'completed';
    message: string;
    record: any | null;
  }>({ canCheckIn: true, status: 'not_started', message: '', record: null });
  const [liveWorkedHMS, setLiveWorkedHMS] = useState('00:00:00');
  const [liveBreakWords, setLiveBreakWords] = useState('0s');
  const pushClockLive = (payload: any) => {
    if (payload?.logic) {
      window.dispatchEvent(new CustomEvent('hrms_attendance_live', { detail: payload }));
      return;
    }
    window.dispatchEvent(new Event('hrms_work_status_updated'));
  };

  const [remarks, setRemarks] = useState('Morning shift clock-in');
  const [punchNotice, setPunchNotice] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const [isWFH, setIsWFH] = useState(() => isEmployeeWFHEnabled(currentEmpId));

  useEffect(() => {
    setIsWFH(isEmployeeWFHEnabled(currentEmpId));
    const handleWFHUpdate = (e: any) => {
      const target = e.detail?.employeeId;
      if (
        target === currentEmpId ||
        target?.toLowerCase() === currentEmpId.toLowerCase()
      ) {
        setIsWFH(Boolean(e.detail?.enabled));
      }
    };
    window.addEventListener('hrms_wfh_status_updated', handleWFHUpdate);
    return () => window.removeEventListener('hrms_wfh_status_updated', handleWFHUpdate);
  }, [currentEmpId]);

  const effectiveWfh = isWFH || wfhApprovedToday;
  const needsFace =
    !effectiveWfh &&
    (verificationMode === 'FACE_ONLY' ||
      faceVerificationRequired ||
      (canUseFaceSelfie(user) && hasFaceSelfie));
  const shouldCollectGps =
    !effectiveWfh &&
    (hasGeofence || ipCheckEnabled || dynamicIpFallbackEnabled || verificationMode === 'GPS_ONLY' || verificationMode === 'COMBINED');

  // Shift Timing Window & Buffer Verification state (Scoped strictly to employee's company)
  const userCompanyId = user.companyId || (user as any).companyId || 'comp-paneliya';
  const [shiftStatus, setShiftStatus] = useState<ShiftVerificationResult>(() =>
    verifyShiftTimeWindow(undefined, userCompanyId, currentEmpId)
  );

  useEffect(() => {
    const handleScheduleUpdate = (e?: any) => {
      if (e?.detail?.companyId && e.detail.companyId !== userCompanyId) {
        return; // Ignore updates from other companies
      }
      setShiftStatus(verifyShiftTimeWindow(undefined, userCompanyId, currentEmpId));
    };
    handleScheduleUpdate();
    window.addEventListener('hrms_schedule_updated', handleScheduleUpdate);
    const interval = setInterval(handleScheduleUpdate, 10000);
    return () => {
      window.removeEventListener('hrms_schedule_updated', handleScheduleUpdate);
      clearInterval(interval);
    };
  }, [userCompanyId, currentEmpId]);

  // Selfie Camera states
  const [selfieMode, setSelfieMode] = useState<'idle' | 'check_in' | 'check_out' | 'break_in' | 'break_out'>('idle');
  const [captureMode, setCaptureMode] = useState<'auto' | 'manual'>('auto');
  const [capturedPhoto, setCapturedPhoto] = useState<string | null>(null);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [cameraStarting, setCameraStarting] = useState(false);
  const [cameraReady, setCameraReady] = useState(false);
  const [cameraStream, setCameraStream] = useState<MediaStream | null>(null);
  const [faceState, setFaceState] = useState<'none' | 'checking' | 'match' | 'mismatch'>('none');
  const [faceError, setFaceError] = useState<string | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const captureRef = useRef<(verifiedDescriptor?: number[], verifiedFrame?: HTMLCanvasElement | null) => void>(() => { });
  const blinkReadyRef = useRef(false);
  const captureLock = useRef(false);
  const profileFaceRef = useRef<number[] | null>(null);
  const matchedFaceRef = useRef<number[] | null>(null);
  const punchRef = useRef<(photo: string, face: number[]) => void>(() => { });
  const pendingCameraRef = useRef<Promise<MediaStream> | null>(null);

  // Stop camera helper
  const stopCameraStream = useCallback(() => {
    if (cameraStream) {
      cameraStream.getTracks().forEach((track) => track.stop());
      setCameraStream(null);
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraReady(false);
  }, [cameraStream]);

  // Robust callback ref for video element
  const setVideoRef = useCallback((node: HTMLVideoElement | null) => {
    videoRef.current = node;
    if (node && cameraStream) {
      node.muted = true;
      node.playsInline = true;
      if (node.srcObject !== cameraStream) {
        node.srcObject = cameraStream;
      }
      node.play().then(() => {
        if (node.videoWidth > 0) setCameraReady(true);
      }).catch((err) => console.warn('Video auto-play catch:', err));
    }
  }, [cameraStream]);

  // Sync cameraStream whenever it changes
  useEffect(() => {
    if (videoRef.current && cameraStream && selfieMode !== 'idle') {
      const node = videoRef.current;
      node.muted = true;
      node.playsInline = true;
      if (node.srcObject !== cameraStream) {
        node.srcObject = cameraStream;
      }
      node.play().then(() => {
        if (node.videoWidth > 0) setCameraReady(true);
      }).catch((err) => console.warn('Video stream sync play catch:', err));
    }
  }, [cameraStream, selfieMode]);

  const requestCameraNow = () => {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia || !window.isSecureContext) return;
    pendingCameraRef.current = navigator.mediaDevices.getUserMedia({
      video: { facingMode: 'user' },
      audio: false,
    });
  };

  // Start front camera
  const startCamera = async () => {
    setCameraStarting(true);
    setCameraError(null);
    setCameraReady(false);
    try {
      if (!window.isSecureContext || typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
        const message = 'Camera needs a secure page. The site still opens on the phone, but the camera stays off on this address.';
        setCameraError(message);
        notifyPunchError('Camera blocked', message);
        return;
      }
      if (cameraStream) {
        cameraStream.getTracks().forEach((t) => t.stop());
      }
      const pending = pendingCameraRef.current;
      pendingCameraRef.current = null;
      let stream: MediaStream | null = null;
      if (pending) {
        try {
          stream = await pending;
        } catch (error) {
          const name = error instanceof Error ? error.name : '';
          if (name === 'NotAllowedError' || name === 'PermissionDeniedError') throw error;
        }
      }
      if (!stream) {
        const attempts: MediaStreamConstraints[] = [
          { video: { facingMode: 'user' }, audio: false },
          { video: true, audio: false },
        ];
        let lastError: unknown;
        for (const constraints of attempts) {
          try {
            stream = await navigator.mediaDevices.getUserMedia(constraints);
            break;
          } catch (error) {
            lastError = error;
            const name = error instanceof Error ? error.name : '';
            if (name === 'NotAllowedError' || name === 'PermissionDeniedError') throw error;
          }
        }
        if (!stream) throw lastError instanceof Error ? lastError : new Error('Failed to start camera.');
      }
      setCameraStream(stream);
      setCameraReady(true);
      if (videoRef.current) {
        const vid = videoRef.current;
        vid.muted = true;
        vid.playsInline = true;
        vid.srcObject = stream;
        vid.play().then(() => {
          if (vid.videoWidth > 0) setCameraReady(true);
        }).catch((err) => console.warn('Video play err:', err));
      }
    } catch (err: any) {
      const message = err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError'
        ? 'Allow camera when the phone asks. If it was blocked, open the browser lock icon and set Camera to Allow.'
        : err.message || 'Failed to start camera.';
      setCameraError(message);
      notifyPunchError('Camera failed', message);
    } finally {
      setCameraStarting(false);
    }
  };

  // Close modal and cleanup
  const handleModalClose = () => {
    stopCameraStream();
    setSelfieMode('idle');
    setCapturedPhoto(null);
    setCameraError(null);
    onClose();
  };

  // Live ticking clock and punch state
  useEffect(() => {
    if (!isOpen) {
      stopCameraStream();
      return;
    }

    const tick = () => setTime(new Date());

    if (hasGeofence) {
      api.getGeofence().then((fence) => {
        if (!fence?.latitude || !fence?.longitude) return;
        saveOfficeGeofenceConfig({
          officeName: fence.officeName || 'Office',
          latitude: Number(fence.latitude),
          longitude: Number(fence.longitude),
          radiusMeters: Number(fence.radiusMeters) || 500,
          enabled: fence.enabled !== false,
        });
      }).catch(() => { });
    }

    tick();
    const interval = setInterval(tick, 1000);
    return () => {
      clearInterval(interval);
      stopCameraStream();
    };
  }, [isOpen, hasGeofence, stopCameraStream]);

  useEffect(() => {
    const rows = (sessionPunches || []).map((punch: any) => {
      const rawType = String(punch?.type || '').toUpperCase();
      const type = rawType === 'CLOCK-IN' || rawType === 'CHECK-IN' ? 'IN' : rawType === 'CLOCK-OUT' || rawType === 'CHECK-OUT' ? 'OUT' : rawType;
      const at = punch?.punchedAt || punch?.time;
      const parsed = at ? new Date(at) : null;
      return {
        type,
        time: parsed && !Number.isNaN(parsed.getTime())
          ? parsed.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true })
          : String(punch?.time || '-'),
        remarks: punch?.note || punch?.remarks || '',
      };
    });
    const firstIn = rows.find((punch) => punch.type === 'IN');
    const lastOut = [...rows].reverse().find((punch) => punch.type === 'OUT');
    setPunchState({
      canCheckIn: sessionStatus === 'not_started',
      status: sessionStatus,
      message: '',
      record: rows.length
        ? ({
          checkIn: firstIn?.time,
          checkOut: lastOut?.time,
          punches: rows,
        } as any)
        : null,
    });
    setLiveWorkedHMS(sessionStatus === 'completed' ? totalWorkedHMS : sessionWorked);
    setLiveBreakWords(sessionBreak);
  }, [sessionStatus, sessionWorked, sessionBreak, totalWorkedHMS, sessionPunches]);

  // When selfieMode opens, start camera automatically
  useEffect(() => {
    if (selfieMode !== 'idle' && !capturedPhoto) {
      startCamera();
    }
    return () => {
      if (selfieMode === 'idle') {
        stopCameraStream();
      }
    };
  }, [selfieMode, capturedPhoto]);

  useEffect(() => {
    if (selfieMode === 'idle') {
      captureLock.current = false;
      matchedFaceRef.current = null;
      profileFaceRef.current = null;
      blinkReadyRef.current = false;
      setFaceState('none');
      setFaceError(null);
      return;
    }
    if (!capturedPhoto) {
      captureLock.current = false;
      matchedFaceRef.current = null;
      setFaceState('none');
    }
  }, [selfieMode, capturedPhoto]);

  useEffect(() => {
    if (!isOpen || !needsFace || !user.avatarUrl) return;
    let active = true;
    void (async () => {
      try {
        const [{ profileDescriptor }, { preparePadModel }] = await Promise.all([
          import('../../lib/faceMatch'),
          import('../../lib/facePad'),
        ]);
        await preparePadModel().catch(() => undefined);
        if (active && !profileFaceRef.current && user.avatarUrl) {
          profileFaceRef.current = await profileDescriptor(user.avatarUrl).catch(() => null);
        }
      } catch {
        // Preload best-effort only
      }
    })();
    return () => {
      active = false;
    };
  }, [isOpen, needsFace, user.avatarUrl]);

  useEffect(() => {
    if (!cameraReady || selfieMode === 'idle' || capturedPhoto || !user.avatarUrl) return;
    if (captureMode !== 'auto') {
      setFaceState('none');
      setFaceError(null);
      return;
    }
    let stopped = false;
    setFaceState('checking');
    let busy = false;
    let straightStreak = 0;
    const timer = window.setInterval(async () => {
      const video = videoRef.current;
      if (!video || stopped || captureLock.current || busy) return;
      busy = true;
      try {
        const w = video.videoWidth;
        const h = video.videoHeight;
        if (!w || !h) return;
        const scale = Math.min(1, 640 / Math.max(w, h));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(w * scale));
        canvas.height = Math.max(1, Math.round(h * scale));
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob((b) => resolve(b), 'image/jpeg', 0.86));
        if (!blob || stopped || captureLock.current) return;

        const analysis: any = await api.analyzeFaceFrame(blob, true);
        if (stopped || captureLock.current) return;
        if (!analysis.ok) {
          straightStreak = 0;
          setFaceState(analysis.code === 'FAKE_FACE' ? 'mismatch' : 'none');
          setFaceError(analysis.message || 'Position your face inside the frame.');
          return;
        }
        if (typeof analysis.yaw === 'number' && Math.abs(analysis.yaw) > 0.14) {
          straightStreak = 0;
          setFaceState('none');
          setFaceError('Keep your face straight and look directly at the camera.');
          return;
        }
        if (analysis.box && typeof analysis.box.width === 'number' && analysis.box.width > 0) {
          const isNorm = analysis.box.width <= 1.2 && analysis.box.height <= 1.2;
          const cx = isNorm
            ? analysis.box.x + analysis.box.width / 2
            : (analysis.box.x + analysis.box.width / 2) / canvas.width;
          const cy = isNorm
            ? analysis.box.y + analysis.box.height / 2
            : (analysis.box.y + analysis.box.height / 2) / canvas.height;
          if (Math.abs(cx - 0.5) > 0.18 || Math.abs(cy - 0.5) > 0.22) {
            straightStreak = 0;
            setFaceState('none');
            setFaceError('Center your face straight inside the oval frame.');
            return;
          }
        }
        straightStreak += 1;
        if (straightStreak < 2) {
          setFaceState('checking');
          setFaceError('Hold steady, keep your face straight...');
          return;
        }
        await api.verifyFaceSelfie(blob);
        if (stopped || captureLock.current) return;
        blinkReadyRef.current = true;
        stopped = true;
        window.clearInterval(timer);
        setFaceState('match');
        setFaceError(null);
        captureRef.current([], canvas);
      } catch (error) {
        straightStreak = 0;
        if (!stopped) {
          const message = error instanceof Error ? error.message : 'Face check failed.';
          setFaceState(/fake|not registered|match|spoof/i.test(message) ? 'mismatch' : 'none');
          setFaceError(message);
        }
      } finally {
        busy = false;
      }
    }, 280);
    return () => {
      stopped = true;
      window.clearInterval(timer);
    };
  }, [cameraReady, selfieMode, capturedPhoto, user.avatarUrl, captureMode]);

  useModalOverlay({ isOpen, onClose: handleModalClose });

  if (!isOpen) return null;

  // Step 1: Direct Check In (Selfie/Photo feature temporarily disabled per user request)
  const handleInitiateCheckIn = async () => {
    if (needsFace) requestCameraNow();
    const locationRequest = shouldCollectGps ? getCurrentGPSLocation().catch(() => null) : null;
    if (punchBlockMessage) {
      notifyPunchError('Clock in blocked', punchBlockMessage);
      return;
    }
    // 1. Enforce Admin Shift Time Early Lockout
    const currentShift = verifyShiftTimeWindow(undefined, userCompanyId, currentEmpId);
    if (currentShift.enforceActive && currentShift.isEarly) {
      notifyPunchError('Clock in blocked', currentShift.reason || `Clock-in is locked before ${currentShift.allowedStart}.`);
      return;
    }

    if (needsFace) {
      if (!user.avatarUrl) {
        const message = 'Upload your profile photo first. It must clearly show your face.';
        notifyPunchError('Clock in blocked', message);
        return;
      }
      if (locationRequest) {
        try {
          const coords = (await locationRequest) || undefined;
          const geo = await verifyCurrentGeofence(coords);
          if (geo.errorCode === 'OUTSIDE_GEOFENCE' && !ipCheckEnabled && verificationMode !== 'IP_ONLY') {
            const message = geo.errorMessage || 'You are outside the office area.';
            setPunchNotice(message);
            notifyPunchError('Clock in blocked', message);
            return;
          }
        } catch {
          // Backend enforces GPS/IP/fallback authoritatively.
        }
      }
      setPunchNotice(null);
      setCapturedPhoto(null);
      setSelfieMode('check_in');
      return;
    }

    setLoading(true);
    try {
      let latitude: number | undefined;
      let longitude: number | undefined;
      let accuracy: number | undefined;
      if (locationRequest) {
        try {
          const coords = (await locationRequest) || undefined;
          const geo = await verifyCurrentGeofence(coords);
          if (geo.errorCode === 'OUTSIDE_GEOFENCE' && !ipCheckEnabled && verificationMode !== 'IP_ONLY') {
            const message = geo.errorMessage || 'You are outside the office area.';
            setPunchNotice(message);
            notifyPunchError('Clock in blocked', message);
            setLoading(false);
            return;
          }
          if (geo.userCoords) {
            latitude = geo.userCoords.latitude;
            longitude = geo.userCoords.longitude;
            accuracy = geo.userCoords.accuracy;
          }
        } catch {
          // Browser did not share a location. Punch still continues.
        }
      }
      const fullRemarks = remarks || 'Morning shift clock-in';
      const res = await api.startWork({
        workMode: effectiveWfh ? 'Work From Home' : 'Office',
        note: fullRemarks,
        latitude,
        longitude,
        accuracy,
      });
      if (res && res.record) {
        updateLocalRecordFromBackend(res.record);
      } else {
        performCheckIn({
          id: currentEmpId,
          firstName: user.firstName || 'Employee',
          lastName: user.lastName || '',
          employeeCode: (user as any).employeeCode || user.employeeId || currentEmpId,
          companyId: userCompanyId,
          remarks: fullRemarks,
        });
      }
      pushClockLive(res);
      onRefresh();
      handleModalClose();
    } catch (err: any) {
      if (err?.code === 'FACE_REQUIRED') {
        requestCameraNow();
        setPunchNotice(null);
        setCapturedPhoto(null);
        setSelfieMode('check_in');
        return;
      }
      notifyPunchError('Clock in failed', err.message || 'Clock-in failed');
    } finally {
      setLoading(false);
    }
  };

  // Step 1: Direct Clock Out (Selfie/Photo feature temporarily disabled per user request)
  const handleInitiateCheckOut = async () => {
    if (needsFace) requestCameraNow();
    const locationRequest = shouldCollectGps ? getCurrentGPSLocation().catch(() => null) : null;
    if (punchState.status === 'on_break') {
      notifyPunchError('Clock out blocked', 'Cannot clock out while on break. Please click Resume Work first.');
      return;
    }
    if (needsFace) {
      if (!user.avatarUrl) {
        const message = 'Upload your profile photo first. It must clearly show your face.';
        notifyPunchError('Clock out blocked', message);
        return;
      }
      if (locationRequest) {
        try {
          const coords = (await locationRequest) || undefined;
          const geo = await verifyCurrentGeofence(coords);
          if (geo.errorCode === 'OUTSIDE_GEOFENCE' && !ipCheckEnabled && verificationMode !== 'IP_ONLY') {
            const message = geo.errorMessage || 'You are outside the office area.';
            setPunchNotice(message);
            notifyPunchError('Clock out blocked', message);
            return;
          }
        } catch {
          // Backend enforces GPS/IP/fallback authoritatively.
        }
      }
      setPunchNotice(null);
      setCapturedPhoto(null);
      setSelfieMode('check_out');
      return;
    }
    setLoading(true);
    try {
      let latitude: number | undefined;
      let longitude: number | undefined;
      let accuracy: number | undefined;
      if (locationRequest) {
        try {
          const coords = (await locationRequest) || undefined;
          const geo = await verifyCurrentGeofence(coords);
          if (geo.errorCode === 'OUTSIDE_GEOFENCE' && !ipCheckEnabled && verificationMode !== 'IP_ONLY') {
            const message = geo.errorMessage || 'You are outside the office area.';
            setPunchNotice(message);
            notifyPunchError('Clock out blocked', message);
            setLoading(false);
            return;
          }
          if (geo.userCoords) {
            latitude = geo.userCoords.latitude;
            longitude = geo.userCoords.longitude;
            accuracy = geo.userCoords.accuracy;
          }
        } catch {
          // Browser did not share a location. Punch still continues.
        }
      }
      const fullRemarks = remarks && remarks !== 'Morning shift clock-in' ? remarks : 'Evening clock-out';
      const res = await api.stopWork({
        workMode: effectiveWfh ? 'Work From Home' : 'Office',
        note: fullRemarks,
        latitude,
        longitude,
        accuracy,
      });
      if (res && res.record) {
        updateLocalRecordFromBackend(res.record);
      } else {
        performCheckOut(currentEmpId, {
          remarks: fullRemarks,
        });
      }
      pushClockLive(res);
      onRefresh();
      handleModalClose();
    } catch (err: any) {
      if (err?.code === 'FACE_REQUIRED') {
        requestCameraNow();
        setPunchNotice(null);
        setCapturedPhoto(null);
        setSelfieMode('check_out');
        return;
      }
      notifyPunchError('Clock out failed', err.message || 'Clock-out failed');
    } finally {
      setLoading(false);
    }
  };

  // Standard Geotag & Timestamp watermark banner drawer
  const drawWatermarkBanner = (ctx: CanvasRenderingContext2D, width: number, height: number) => {
    const bannerHeight = 105;
    ctx.fillStyle = 'rgba(15, 23, 42, 0.92)'; // slate-900 / 92%
    ctx.fillRect(0, height - bannerHeight, width, bannerHeight);

    // Accent emerald / purple line
    ctx.fillStyle = isWFH ? '#adb5bd' : '#adb5bd';
    ctx.fillRect(0, height - bannerHeight, width, 4);

    // Texts
    const nowStr = new Date().toLocaleString('en-US', {
      dateStyle: 'medium',
      timeStyle: 'medium',
    });
    const officeName = isWFH
      ? 'Work From Home (Remote Punch)'
      : 'Paneliya Technology Office';
    const coordsStr = `Identity & Presence Verified • ${officeName}`;

    const devInfo = detectUserDevice();
    const devStr = `Device: ${devInfo.deviceModel} • ${devInfo.browser} [${devInfo.deviceType}]`;

    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 15px sans-serif';
    ctx.fillText(officeName, 14, height - 78);

    ctx.fillStyle = isWFH ? '#dee2e6' : '#dee2e6';
    ctx.font = '11px monospace';
    ctx.fillText(coordsStr, 14, height - 58);

    ctx.fillStyle = '#f8f9fa';
    ctx.font = 'bold 11px monospace';
    ctx.fillText(devStr, 14, height - 38);

    ctx.fillStyle = '#dee2e6';
    ctx.font = '10px sans-serif';
    ctx.fillText(`${nowStr} • Verified by Paneliya HRMS`, 14, height - 16);
  };

  const drawMatchedSelfie = (source: HTMLVideoElement | HTMLCanvasElement) => {
    const vw = source instanceof HTMLVideoElement ? source.videoWidth : source.width;
    const vh = source instanceof HTMLVideoElement ? source.videoHeight : source.height;
    if (!vw || !vh) return null;
    if (source instanceof HTMLVideoElement && source.readyState < 2) return null;
    const canvas = document.createElement('canvas');
    canvas.width = vw;
    canvas.height = vh;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.fillStyle = '#212529';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.save();
    ctx.translate(canvas.width, 0);
    ctx.scale(-1, 1);
    ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
    ctx.restore();
    drawWatermarkBanner(ctx, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', 0.9);
  };

  const handleMatchAndPunch = async (verifiedDescriptor?: number[], verifiedFrame?: HTMLCanvasElement | null) => {
    if (captureLock.current || !videoRef.current) return;
    if (needsFace && !user.avatarUrl) {
      const message = 'Upload your profile photo first. It must clearly show your face.';
      setFaceError(message);
      notifyPunchError('Face check failed', message);
      return;
    }
    captureLock.current = true;
    try {
      let descriptor = Array.isArray(verifiedDescriptor) && verifiedDescriptor.length ? verifiedDescriptor : null;
      let frameSource: HTMLVideoElement | HTMLCanvasElement = verifiedFrame || videoRef.current;
      if (!verifiedFrame) {
        const video = videoRef.current;
        const w = video.videoWidth;
        const h = video.videoHeight;
        if (!w || !h) {
          captureLock.current = false;
          return;
        }
        const scale = Math.min(1, 640 / Math.max(w, h));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(w * scale));
        canvas.height = Math.max(1, Math.round(h * scale));
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          captureLock.current = false;
          return;
        }
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob((b) => resolve(b), 'image/jpeg', 0.86));
        if (!blob) {
          captureLock.current = false;
          return;
        }
        await api.verifyFaceSelfie(blob);
        frameSource = canvas;
      }
      const photo = drawMatchedSelfie(frameSource);
      if (!photo) {
        const message = 'Camera frame was not ready. Look at the camera and try again.';
        setFaceError(message);
        notifyPunchError('Camera failed', message);
        captureLock.current = false;
        return;
      }
      matchedFaceRef.current = descriptor || [];
      setFaceState('match');
      setFaceError(null);
      setCapturedPhoto(photo);
      stopCameraStream();
      punchRef.current(photo, descriptor || []);
    } catch (error) {
      captureLock.current = false;
      setFaceState('none');
      const message = error instanceof Error ? error.message : 'Face check failed.';
      setFaceError(message);
      notifyPunchError('Face check failed', message);
    }
  };
  captureRef.current = (verifiedDescriptor?: number[], verifiedFrame?: HTMLCanvasElement | null) => { void handleMatchAndPunch(verifiedDescriptor, verifiedFrame); };

  // Retake selfie
  const handleRetakeSelfie = () => {
    setCapturedPhoto(null);
    startCamera();
  };

  // Final Step: Confirm Punch with verified Selfie and GPS coordinates
  const handleConfirmPunch = async (photoArg?: string, faceArg?: number[]) => {
    const photo = typeof photoArg === 'string' ? photoArg : capturedPhoto;
    const locationRequest = shouldCollectGps ? getCurrentGPSLocation().catch(() => null) : null;
    if (!photo) {
      const message = 'Selfie photo is required before punching attendance.';
      setFaceError(message);
      notifyPunchError('Punch blocked', message);
      return;
    }

    setLoading(true);
    try {
      if (!user.avatarUrl) {
        const message = 'Upload your profile photo first. It must clearly show your face.';
        setFaceError(message);
        notifyPunchError('Punch blocked', message);
        captureLock.current = false;
        return;
      }
      const punchFace = faceArg || matchedFaceRef.current || undefined;
      if (!punchFace) {
        setFaceState('mismatch');
        const message = 'This face does not match your profile photo. Clock in and clock out are blocked.';
        setFaceError(message);
        notifyPunchError('Face does not match', message);
        captureLock.current = false;
        return;
      }
      const detectedDevice = detectUserDevice();
      let punchLatitude: number | undefined;
      let punchLongitude: number | undefined;
      let punchAccuracy: number | undefined;
      if (locationRequest) {
        try {
          const coords = (await locationRequest) || undefined;
          const geo = await verifyCurrentGeofence(coords);
          if (geo.errorCode === 'OUTSIDE_GEOFENCE' && !ipCheckEnabled && verificationMode !== 'IP_ONLY') {
            const message = geo.errorMessage || 'You are outside the office area.';
            setPunchNotice(message);
            notifyPunchError('Punch blocked', message);
            setCapturedPhoto(null);
            captureLock.current = false;
            setSelfieMode('idle');
            return;
          }
          if (geo.userCoords) {
            punchLatitude = geo.userCoords.latitude;
            punchLongitude = geo.userCoords.longitude;
            punchAccuracy = geo.userCoords.accuracy;
          }
        } catch {
          // Backend enforces GPS/IP/fallback authoritatively.
        }
      }
      const geoData = {
        locationAddress: isWFH ? 'Work From Home' : 'Office',
        isGeofenceVerified: !isWFH,
        isWFH: isWFH,
        photo,
        device: detectedDevice,
      };

      if (selfieMode === 'check_in') {
        if (punchBlockMessage) {
          notifyPunchError('Clock in blocked', punchBlockMessage);
          captureLock.current = false;
          setLoading(false);
          return;
        }
        const fullRemarks = remarks || 'Morning shift clock-in';

        const res = await api.checkIn({
          workMode: isWFH ? 'Work From Home' : 'Office',
          note: fullRemarks,
          latitude: punchLatitude,
          longitude: punchLongitude,
          accuracy: punchAccuracy,
          faceDescriptor: punchFace,
          photo,
        });

        if (res && res.success === false) {
          captureLock.current = false;
          const message = res.message || 'Clock in was blocked.';
          setFaceError(message);
          notifyPunchError('Clock in failed', message);
        } else {
          if (res.record) {
            updateLocalRecordFromBackend(res.record);
          } else {
            performCheckIn(
              {
                id: currentEmpId,
                firstName: user.firstName || 'Employee',
                lastName: user.lastName || '',
                employeeCode: (user as any).employeeCode || user.employeeId || currentEmpId,
                companyId: userCompanyId,
                remarks: fullRemarks,
              },
              geoData
            );
          }
          pushClockLive(res);
          onRefresh();
          setSelfieMode('idle');
          setCapturedPhoto(null);
        }
      } else if (selfieMode === 'check_out') {
        const fullRemarks = remarks && remarks !== 'Morning shift clock-in' ? remarks : 'Evening clock-out';
        const res = await api.checkOut({
          workMode: isWFH ? 'Work From Home' : 'Office',
          note: fullRemarks,
          latitude: punchLatitude,
          longitude: punchLongitude,
          accuracy: punchAccuracy,
          faceDescriptor: punchFace,
          photo,
        });

        if (res && res.success === false) {
          captureLock.current = false;
          const message = res.message || 'Clock out was blocked.';
          setFaceError(message);
          notifyPunchError('Clock out failed', message);
        } else {
          if (res.record) {
            updateLocalRecordFromBackend(res.record);
          } else {
            performCheckOut(currentEmpId, {
              photo,
              device: detectedDevice,
              remarks: fullRemarks,
            });
          }
          pushClockLive(res);
          onRefresh();
          setSelfieMode('idle');
          setCapturedPhoto(null);
        }
      } else if (selfieMode === 'break_in') {
        const res = await api.startBreak({
          workMode: effectiveWfh ? 'Work From Home' : 'Office',
          latitude: punchLatitude,
          longitude: punchLongitude,
          accuracy: punchAccuracy,
          faceDescriptor: punchFace,
          photo,
        });

        if (res && res.success === false) {
          captureLock.current = false;
          const message = res.message || 'Break start was blocked.';
          setFaceError(message);
          notifyPunchError('Break failed', message);
        } else {
          if (res?.record) {
            updateLocalRecordFromBackend(res.record);
          } else {
            performTakeBreak(currentEmpId);
          }
          pushClockLive(res);
          onRefresh();
          setSelfieMode('idle');
          setCapturedPhoto(null);
        }
      } else if (selfieMode === 'break_out') {
        const res = await api.resumeBreak({
          workMode: effectiveWfh ? 'Work From Home' : 'Office',
          latitude: punchLatitude,
          longitude: punchLongitude,
          accuracy: punchAccuracy,
          faceDescriptor: punchFace,
          photo,
        });

        if (res && res.success === false) {
          captureLock.current = false;
          const message = res.message || 'Resume work was blocked.';
          setFaceError(message);
          notifyPunchError('Resume failed', message);
        } else {
          if (res?.record) {
            updateLocalRecordFromBackend(res.record);
          } else {
            performResumeWork(currentEmpId);
          }
          pushClockLive(res);
          onRefresh();
          setSelfieMode('idle');
          setCapturedPhoto(null);
        }
      }
    } catch (err: any) {
      captureLock.current = false;
      const message = err?.message || 'Punch submission failed';
      setFaceError(message);
      const errorTitle =
        selfieMode === 'check_out'
          ? 'Clock out failed'
          : selfieMode === 'break_in'
            ? 'Break failed'
            : selfieMode === 'break_out'
              ? 'Resume failed'
              : 'Clock in failed';
      notifyPunchError(errorTitle, message);
      if (/does not match|profile photo/i.test(message)) setFaceState('mismatch');
    } finally {
      setLoading(false);
      stopCameraStream();
    }
  };
  punchRef.current = (photo, face) => { void handleConfirmPunch(photo, face); };

  const handleTakeBreak = async () => {
    if (needsFace) requestCameraNow();
    const locationRequest = shouldCollectGps ? getCurrentGPSLocation().catch(() => null) : null;
    if (needsFace) {
      if (!user.avatarUrl) {
        notifyPunchError('Break blocked', 'Upload your profile photo first. It must clearly show your face.');
        return;
      }
      if (locationRequest) {
        try {
          const coords = (await locationRequest) || undefined;
          const geo = await verifyCurrentGeofence(coords);
          if (geo.errorCode === 'OUTSIDE_GEOFENCE' && !ipCheckEnabled && verificationMode !== 'IP_ONLY') {
            const message = geo.errorMessage || 'You are outside the office area.';
            setPunchNotice(message);
            notifyPunchError('Break blocked', message);
            return;
          }
        } catch {
          // Backend enforces GPS/IP/fallback authoritatively.
        }
      }
      setPunchNotice(null);
      setCapturedPhoto(null);
      setSelfieMode('break_in');
      return;
    }

    setLoading(true);
    try {
      const coords = locationRequest ? await locationRequest : null;
      const res = await api.startBreak({
        workMode: effectiveWfh ? 'Work From Home' : 'Office',
        ...(coords ? { latitude: coords.latitude, longitude: coords.longitude, accuracy: coords.accuracy } : {}),
      });
      if (res?.record) {
        updateLocalRecordFromBackend(res.record);
      } else {
        const localRes = performTakeBreak(currentEmpId);
        if (!localRes.success) notifyPunchError('Break failed', localRes.message || 'Break could not be started.');
      }
      pushClockLive(res);
      onRefresh();
    } catch (err: any) {
      if (err?.code === 'FACE_REQUIRED') {
        if (!user.avatarUrl) {
          notifyPunchError('Break blocked', 'Upload your profile photo first. It must clearly show your face.');
          return;
        }
        requestCameraNow();
        setPunchNotice(null);
        setCapturedPhoto(null);
        setSelfieMode('break_in');
        return;
      }
      notifyPunchError('Break failed', err.message || 'Failed to start break.');
    } finally {
      setLoading(false);
    }
  };

  const handleResumeWork = async () => {
    if (needsFace) requestCameraNow();
    const locationRequest = shouldCollectGps ? getCurrentGPSLocation().catch(() => null) : null;
    if (needsFace) {
      if (!user.avatarUrl) {
        notifyPunchError('Resume blocked', 'Upload your profile photo first. It must clearly show your face.');
        return;
      }
      if (locationRequest) {
        try {
          const coords = (await locationRequest) || undefined;
          const geo = await verifyCurrentGeofence(coords);
          if (geo.errorCode === 'OUTSIDE_GEOFENCE' && !ipCheckEnabled && verificationMode !== 'IP_ONLY') {
            const message = geo.errorMessage || 'You are outside the office area.';
            setPunchNotice(message);
            notifyPunchError('Resume blocked', message);
            return;
          }
        } catch {
          // Backend enforces GPS/IP/fallback authoritatively.
        }
      }
      setPunchNotice(null);
      setCapturedPhoto(null);
      setSelfieMode('break_out');
      return;
    }

    setLoading(true);
    try {
      const coords = locationRequest ? await locationRequest : null;
      const res = await api.resumeBreak({
        workMode: effectiveWfh ? 'Work From Home' : 'Office',
        ...(coords ? { latitude: coords.latitude, longitude: coords.longitude, accuracy: coords.accuracy } : {}),
      });
      if (res?.record) {
        updateLocalRecordFromBackend(res.record);
      } else {
        const localRes = performResumeWork(currentEmpId);
        if (!localRes.success) notifyPunchError('Resume failed', localRes.message || 'Work could not be resumed.');
      }
      pushClockLive(res);
      onRefresh();
    } catch (err: any) {
      if (err?.code === 'FACE_REQUIRED') {
        if (!user.avatarUrl) {
          notifyPunchError('Resume blocked', 'Upload your profile photo first. It must clearly show your face.');
          return;
        }
        requestCameraNow();
        setPunchNotice(null);
        setCapturedPhoto(null);
        setSelfieMode('break_out');
        return;
      }
      notifyPunchError('Resume failed', err.message || 'Failed to resume work.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) handleModalClose();
      }}
      className="fixed inset-0 z-[100] flex items-center justify-center p-3 sm:p-4 bg-slate-900/15 animate-in fade-in duration-200 cursor-pointer"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`bg-white rounded-2xl sm:rounded-3xl w-full p-5 sm:p-6 border border-slate-200/80 shadow-2xl relative cursor-default max-h-[92vh] overflow-y-auto animate-in fade-in zoom-in-95 my-auto transition-all ${selfieMode !== 'idle' ? 'max-w-xl' : 'max-w-md'
          }`}
      >
        <button
          onClick={handleModalClose}
          className="absolute top-4 sm:top-5 right-4 sm:right-5 p-2 rounded-xl hover:bg-slate-100 text-slate-400 hover:text-slate-600 transition cursor-pointer z-20"
        >
          <X className="w-5 h-5" />
        </button>

        {/* ---------------- VIEW A: SELFIE CAMERA SCREEN ---------------- */}
        {selfieMode !== 'idle' ? (
          <div className="space-y-4 pt-1 animate-in fade-in">
            <div className="text-center pb-1">
              <div className="mx-auto flex items-center justify-center mb-2">
                <Camera className="w-6 h-6 text-[#2d6a4f]" />
              </div>
              <h3 className="text-base sm:text-lg font-bold text-slate-900">
                {selfieMode === 'check_in'
                  ? 'Clock-In Verification Selfie'
                  : selfieMode === 'check_out'
                    ? 'Clock-Out Verification Selfie'
                    : selfieMode === 'break_in'
                      ? 'Break-In Verification Selfie'
                      : 'Resume-Work Verification Selfie'}
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Position your face clearly inside the frame to verify your attendance
              </p>
            </div>

            {/* Camera Viewport or Captured Preview (Larger Screen) */}
            <div className="relative w-full h-[340px] sm:h-[420px] rounded-2xl overflow-hidden bg-slate-900 border border-slate-200 shadow-inner flex items-center justify-center">
              {capturedPhoto ? (
                <div className="relative w-full h-full">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={capturedPhoto}
                    alt="Attendance Verification Selfie"
                    className="w-full h-full object-cover"
                  />
                  <div className="absolute top-3 right-3 px-2.5 py-1 rounded-full bg-emerald-500 text-white font-bold text-[10px] flex items-center gap-1 shadow-md">
                    <Check className="w-3 h-3 stroke-[3]" />
                    <span>PHOTO VERIFIED</span>
                  </div>
                </div>
              ) : (
                <>
                  <video
                    ref={setVideoRef}
                    autoPlay
                    playsInline
                    muted
                    {...{ 'webkit-playsinline': 'true' }}
                    onLoadedMetadata={() => {
                      if (videoRef.current) {
                        videoRef.current.play().catch(() => { });
                      }
                    }}
                    onCanPlay={() => setCameraReady(true)}
                    onPlaying={() => setCameraReady(true)}
                    className="w-full h-full object-cover -scale-x-100"
                  />

                  {/* Live Status Badge */}
                  {cameraReady && (
                    <div className="absolute top-3 left-3 px-2.5 py-1 rounded-full bg-slate-900/80 backdrop-blur-xs border border-emerald-500/50 text-emerald-400 font-bold text-[10px] flex items-center gap-1.5 shadow-md">
                      <span className="w-2 h-2 rounded-full bg-emerald-500 animate-ping" />
                      <span>LIVE CAMERA READY</span>
                    </div>
                  )}

                  {/* Face outline guide */}
                  <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                    <div className={`w-52 h-64 sm:w-56 sm:h-72 rounded-full border-4 flex items-end justify-center pb-3 transition-colors ${faceState === 'match' ? 'border-emerald-400 shadow-[0_0_24px_rgba(52,211,153,0.85)]' : faceState === 'mismatch' ? 'border-rose-500 shadow-[0_0_24px_rgba(244,63,94,0.85)]' : 'border-white/70 border-dashed animate-pulse'}`}>
                      <span className={`text-[10px] font-bold px-2.5 py-0.5 rounded-full ${faceState === 'match' ? 'bg-emerald-500 text-white' : faceState === 'mismatch' ? 'bg-rose-600 text-white' : 'text-white/90 bg-black/50'}`}>
                        {faceState === 'match' ? 'Face matched' : faceState === 'mismatch' ? 'Face does not match' : faceState === 'checking' ? 'Checking face...' : 'Align Face Here'}
                      </span>
                    </div>
                  </div>

                  {/* Live Watermark Overlay (Visual feedback while taking selfie) */}
                  <div className="absolute bottom-0 inset-x-0 bg-slate-900/85 backdrop-blur-xs p-2.5 border-t border-emerald-500 text-left pointer-events-none">
                    <div className="flex items-center justify-between text-white text-[11px] font-bold">
                      <span className="truncate inline-flex items-center gap-1">
                        {isWFH ? <Home className="w-3 h-3 shrink-0" /> : <MapPin className="w-3 h-3 shrink-0" />}
                        {isWFH ? 'Work From Home' : 'Corporate Office'}
                      </span>
                      <span className={`font-mono text-[10px] ${faceState === 'match' ? 'text-emerald-400' : faceState === 'mismatch' ? 'text-rose-400' : 'text-amber-300'}`}>
                        {faceState === 'match' ? 'Profile matched' : faceState === 'mismatch' ? 'Different face' : 'Match profile to punch'}
                      </span>
                    </div>
                    <p className="text-[10px] font-mono text-slate-300 mt-0.5">
                      Clock in and clock out run only when this face matches your profile photo.
                    </p>
                  </div>

                  {/* Camera loading state */}
                  {cameraStarting && !cameraReady && !cameraError && (
                    <div className="absolute inset-0 bg-slate-900/95 flex flex-col items-center justify-center text-white text-xs gap-2.5 z-10">
                      <RefreshCw className="w-7 h-7 animate-spin text-[#95d5b2]" />
                      <span className="font-bold text-sm">Starting Camera Stream...</span>
                      <span className="text-[11px] text-slate-400 max-w-[240px] text-center">
                        Initializing video feed. Please look at your screen.
                      </span>
                    </div>
                  )}

                  {/* Camera error state */}
                  {cameraError && (
                    <div className="absolute inset-0 bg-slate-900/95 flex flex-col items-center justify-center text-white p-5 text-center space-y-3 z-10">
                      <AlertTriangle className="w-8 h-8 text-rose-500" />
                      <p className="text-xs font-bold text-rose-300 max-w-xs">{cameraError}</p>
                      <div className="flex flex-wrap items-center justify-center gap-2">
                        <button
                          onClick={startCamera}
                          className="px-4 py-2 rounded-xl bg-white text-slate-900 font-bold text-xs hover:bg-slate-100 transition cursor-pointer"
                        >
                          Retry Camera
                        </button>
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>

            {/* Action Buttons for Live Selfie Only */}
            <div className="space-y-2">
              {faceError && (
                <p className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700">
                  {faceError}
                </p>
              )}
              {!capturedPhoto ? (
                <div className="space-y-2.5">
                  <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-slate-100 border border-slate-200/80">
                    <button
                      type="button"
                      onClick={() => {
                        setCaptureMode('auto');
                        setFaceError(null);
                      }}
                      className={`py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                        captureMode === 'auto'
                          ? 'bg-[#2d6a4f] text-white shadow-2xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Auto Scan
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setCaptureMode('manual');
                        setFaceState('none');
                        setFaceError(null);
                      }}
                      className={`py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                        captureMode === 'manual'
                          ? 'bg-[#2d6a4f] text-white shadow-2xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Manual
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => { void handleMatchAndPunch(); }}
                    disabled={!cameraReady || cameraStarting || Boolean(cameraError) || loading}
                    className="w-full py-3.5 rounded-xl bg-[#2d6a4f] hover:bg-[#1b4332] active:scale-98 text-white font-bold text-sm flex items-center justify-center gap-2 shadow-xs transition cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {!cameraReady ? (
                      <>
                        <RefreshCw className="w-4 h-4 animate-spin" />
                        <span>Initializing Live Camera...</span>
                      </>
                    ) : (
                      <>
                        <Camera className="w-4 h-4" />
                        <span>{captureMode === 'manual' ? 'Capture & Punch' : 'Match Profile Face & Punch'}</span>
                      </>
                    )}
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={handleRetakeSelfie}
                    disabled={loading}
                    className="py-2.5 px-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-bold text-xs flex items-center justify-center gap-1.5 transition cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Retake Selfie</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => { void handleConfirmPunch(); }}
                    disabled={loading}
                    className="py-2.5 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center justify-center gap-1.5 shadow-xs transition cursor-pointer disabled:opacity-50"
                  >
                    {loading ? (
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Check className="w-4 h-4" />
                    )}
                    <span>
                      {loading
                        ? 'Verifying...'
                        : selfieMode === 'check_in'
                          ? 'Confirm Clock-In'
                          : selfieMode === 'check_out'
                            ? 'Confirm Clock-Out'
                            : selfieMode === 'break_in'
                              ? 'Confirm Break-In'
                              : 'Confirm Resume Work'}
                    </span>
                  </button>
                </div>
              )}

              <button
                type="button"
                onClick={() => {
                  stopCameraStream();
                  setSelfieMode('idle');
                  setCapturedPhoto(null);
                }}
                className="w-full py-2.5 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-600 hover:bg-slate-50 transition cursor-pointer"
              >
                Back to Punch Clock
              </button>
            </div>
          </div>
        ) : (
          /* ---------------- VIEW B: MAIN PUNCH CLOCK SCREEN ---------------- */
          <>
            <div className="text-center pt-1 pb-2">
              <div className="mx-auto flex items-center justify-center mb-2">
                <Clock className="w-6 h-6 text-[#2d6a4f]" />
              </div>
              <h3 className="text-base sm:text-lg font-bold text-slate-900">Attendance Punch Clock</h3>

            </div>

            {/* Clean Normal Digital Timer Display */}
            <div className="bg-[#f8f9fa] rounded-2xl p-4 sm:p-5 text-center border border-[#dee2e6] my-3">
              <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-1.5">
                <span
                  className={`w-2 h-2 rounded-full ${punchState.status === 'working'
                      ? 'bg-[#2d6a4f] animate-pulse'
                      : punchState.status === 'on_break'
                        ? 'bg-amber-500'
                        : 'bg-slate-400'
                    }`}
                />
                <span>
                  {punchState.status === 'working'
                    ? 'Active Shift Timer'
                    : punchState.status === 'on_break'
                      ? 'Timer Paused (On Break)'
                      : punchState.status === 'completed'
                        ? 'Shift Completed'
                        : 'Current Time'}
                </span>
              </div>

              <div
                className={`text-3xl sm:text-4xl font-normal tracking-tight tabular-nums ${punchState.status === 'on_break' ? 'text-amber-700' : 'text-[#1b4332]'
                  }`}
              >
                {punchState.status === 'not_started'
                  ? time
                    ? time.toLocaleTimeString('en-US', {
                      hour: '2-digit',
                      minute: '2-digit',
                      second: '2-digit',
                      hour12: true,
                    })
                    : '--:--:--'
                  : liveWorkedHMS}
              </div>

              <p className="text-xs font-medium text-slate-500 mt-1.5">
                {punchState.status === 'on_break'
                  ? `Break duration: ${liveBreakWords}`
                  : punchState.status === 'completed'
                    ? `Shift Finalized • Total: ${liveWorkedHMS}`
                    : time
                      ? time.toLocaleDateString('en-US', {
                        weekday: 'long',
                        year: 'numeric',
                        month: 'long',
                        day: 'numeric',
                      })
                      : ''}
              </p>
            </div>

            {/* WFH Indicator (if enabled or approved today) */}
            {effectiveWfh && (
              <div className="my-3 p-3 rounded-xl bg-emerald-50 border border-emerald-200 shadow-xs flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Home className="w-4 h-4 text-emerald-700 shrink-0" />
                  <div>
                    <span className="text-xs font-bold text-emerald-950 block">Work From Home (WFH) Active</span>
                    <span className="text-[11px] text-emerald-800">Direct clock-in enabled (no face or location check)</span>
                  </div>
                </div>
                <span className="text-[10px] font-bold uppercase text-emerald-900 bg-emerald-200 px-2.5 py-0.5 rounded-full">WFH</span>
              </div>
            )}

            {/* Punch Status info */}
            <div className="grid grid-cols-2 gap-2.5 mb-3 text-xs">
              <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-100">
                <span className="text-slate-400 block text-[10px] uppercase font-bold tracking-wider">First In</span>
                <span className="font-semibold text-slate-800 text-xs">
                  {punchState.record?.checkIn || 'Not punched'}
                </span>
                {punchState.record?.checkInPhoto && (
                  <span className="inline-flex items-center gap-1 mt-0.5 text-[9px] font-bold text-emerald-600 bg-emerald-50 px-1.5 py-0.5 rounded border border-emerald-200">
                    <Camera className="w-2.5 h-2.5" /> Selfie Verified
                  </span>
                )}
              </div>
              <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-100">
                <span className="text-slate-400 block text-[10px] uppercase font-bold tracking-wider">Latest Out</span>
                <span className="font-semibold text-slate-800 text-xs">
                  {punchState.record?.checkOut || (punchState.status === 'working' ? 'In Progress' : '-')}
                </span>
                {punchState.record?.checkOutPhoto && (
                  <span className="inline-flex items-center gap-1 mt-0.5 text-[9px] font-bold text-rose-600 bg-rose-50 px-1.5 py-0.5 rounded border border-rose-200">
                    <Camera className="w-2.5 h-2.5" /> Selfie Verified
                  </span>
                )}
              </div>
            </div>

            {/* Total Worked & Total Break Metrics Bar */}
            {punchState.record && (
              <div className="grid grid-cols-2 gap-2.5 mb-3 text-xs">
                <div className="p-2.5 rounded-xl bg-emerald-50/70 border border-emerald-200/80">
                  <span className="text-emerald-700 block text-[10px] uppercase font-bold tracking-wider">Total Worked Today</span>
                  <span className="font-mono font-bold text-emerald-900 text-sm">
                    {liveWorkedHMS}
                  </span>
                </div>
                <div className="p-2.5 rounded-xl bg-amber-50/70 border border-amber-200/80">
                  <span className="text-amber-700 block text-[10px] uppercase font-bold tracking-wider">Total Break Time</span>
                  <span className="font-mono font-bold text-amber-900 text-sm">
                    {liveBreakWords}
                  </span>
                </div>
              </div>
            )}

            {/* Today's Punch History Timeline (Multi-punch sessions) */}
            {punchState.record?.punches && punchState.record.punches.length > 1 && (
              <div className="mb-3 p-3 rounded-xl bg-slate-50 border border-slate-200/80 text-xs">
                <span className="text-[10px] uppercase font-bold text-slate-500 tracking-wider block mb-1.5">
                  Today's Punches ({punchState.record.punches.length} recorded)
                </span>
                <div className="space-y-1.5 max-h-28 overflow-y-auto pr-1">
                  {punchState.record.punches.map((p: any, idx: number) => (
                    <div key={idx} className="flex items-center justify-between text-[11px] bg-white p-2 rounded-lg border border-slate-100">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className={`w-2 h-2 rounded-full shrink-0 ${p.type === 'IN' ? 'bg-emerald-500' : 'bg-rose-500'}`} />
                        <span className="font-bold text-slate-800 shrink-0">{p.type === 'IN' ? 'Clock In' : 'Clock Out'}</span>
                        {p.remarks && <span className="text-slate-400 text-[10px] truncate max-w-[120px]">({p.remarks})</span>}
                      </div>
                      <span className="font-mono text-slate-600 font-semibold text-[11px] shrink-0">{p.time}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {needsFace && !user.avatarUrl && (
              <div className="mb-3 rounded-xl border border-amber-200 bg-amber-50 p-3 space-y-2">
                <p className="text-xs font-bold text-amber-950">Profile photo is required</p>
                <p className="text-[11px] text-amber-900">Upload a clear front-facing photo. Attendance stays closed until your face is saved.</p>
                <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold cursor-pointer">
                  <Camera className="w-3.5 h-3.5" />
                  <span>{loading ? 'Checking photo...' : 'Upload profile photo'}</span>
                  <input
                    type="file"
                    accept=".jpg,.jpeg,.png,image/jpeg,image/png"
                    className="hidden"
                    disabled={loading}
                    onChange={(event) => {
                      const file = event.target.files?.[0];
                      event.target.value = '';
                      if (!file) return;
                      const validation = validateImageFile(file);
                      if (!validation.valid) {
                        showToast({
                          type: 'error',
                          title: 'Invalid Image',
                          message: validation.error || 'Invalid image file.',
                        });
                        return;
                      }
                      setPendingCropFile(file);
                    }}
                  />
                </label>
              </div>
            )}

            {/* Action Buttons */}
            <div className="space-y-2">
              {punchNotice && (
                <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs font-semibold text-amber-950">
                  {punchNotice}
                </div>
              )}
              {punchBlockMessage && punchState.status !== 'working' && punchState.status !== 'on_break' && (
                <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs font-semibold text-amber-900">
                  {punchBlockMessage}
                </div>
              )}
              {punchState.status === 'not_started' && (
                <div className="space-y-2.5 mb-3">
                  <div>
                    <label className="text-[11px] font-medium text-slate-500 mb-1 block">
                      Remarks / Shift Note
                    </label>
                    <input
                      type="text"
                      value={remarks}
                      onChange={(e) => setRemarks(e.target.value)}
                      placeholder="Work from office - morning shift"
                      className="w-full px-3.5 py-2.5 text-xs rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-[#2d6a4f]/20 focus:border-[#2d6a4f] text-slate-800 bg-white placeholder:text-slate-400 transition"
                    />
                  </div>

                  <button
                    onClick={handleInitiateCheckIn}
                    disabled={loading || Boolean(punchBlockMessage)}
                    className="w-full py-2.5 rounded-xl font-bold text-xs sm:text-sm flex items-center justify-center gap-2 transition-all cursor-pointer shadow-xs bg-[#2d6a4f] hover:bg-[#1b4332] text-white disabled:opacity-40 disabled:cursor-not-allowed active:scale-95"
                  >
                    <Play className="w-4 h-4 fill-current" />
                    <span>
                      {loading ? 'Clocking In...' : 'Clock In Now'}
                    </span>
                  </button>
                </div>
              )}

              {punchState.status === 'working' && (
                <div className="grid grid-cols-1 min-[360px]:grid-cols-2 gap-2 sm:gap-2.5">
                  <button
                    onClick={handleTakeBreak}
                    disabled={loading}
                    className="py-2.5 px-3 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-900 font-bold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer min-w-0"
                  >
                    <Coffee className="w-4 h-4 shrink-0" />
                    <span className="truncate">{loading ? 'Starting Break...' : 'Take Break'}</span>
                  </button>
                  <button
                    onClick={handleInitiateCheckOut}
                    disabled={loading}
                    className="py-2.5 px-3 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer min-w-0 shadow-xs disabled:opacity-40 disabled:cursor-not-allowed active:scale-95"
                  >
                    <Square className="w-3.5 h-3.5 fill-current shrink-0" />
                    <span className="truncate">{loading ? 'Clocking Out...' : 'Clock Out'}</span>
                  </button>
                </div>
              )}

              {punchState.status === 'on_break' && (
                <div className="space-y-2">
                  <div className="grid grid-cols-1 min-[360px]:grid-cols-2 gap-2 sm:gap-2.5">
                    <button
                      onClick={handleResumeWork}
                      disabled={loading}
                      className="py-2.5 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer min-w-0 shadow-xs active:scale-95"
                    >
                      <Play className="w-4 h-4 fill-current shrink-0" />
                      <span className="truncate">{loading ? 'Resuming...' : 'Resume Work'}</span>
                    </button>
                    <button
                      type="button"
                      disabled={true}
                      title="Clock out is blocked while on break. Please click 'Resume Work' first."
                      className="py-2.5 px-3 rounded-xl bg-slate-100 border border-slate-200 text-slate-400 font-bold text-xs flex items-center justify-center gap-1.5 cursor-not-allowed min-w-0 shadow-none select-none"
                    >
                      <Lock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span className="truncate">Clock Out (Blocked)</span>
                    </button>
                  </div>
                  <p className="text-[11px] text-amber-800 font-medium bg-amber-50 py-1.5 px-3 rounded-xl border border-amber-200 flex items-center justify-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    <span>Clock-out is blocked while on break. Please click &ldquo;Resume Work&rdquo; first.</span>
                  </p>
                </div>
              )}

              {punchState.status === 'completed' && (
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-center">
                  <p className="text-xs font-semibold text-slate-800">Clock in and clock out are done for today</p>
                  <p className="text-[11px] text-slate-500 mt-0.5">Break in and break out can be used many times, only while you are working.</p>
                </div>
              )}

              <button
                onClick={handleModalClose}
                className="w-full py-2.5 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-600 hover:bg-slate-50 transition cursor-pointer"
              >
                Close
              </button>
            </div>
          </>
        )}
      </div>

      <AvatarCropModal
        file={pendingCropFile}
        busy={loading}
        onCancel={() => setPendingCropFile(null)}
        onConfirm={async (croppedFile) => {
          setLoading(true);
          try {
            const { assertFaceInPhoto } = await import('../../lib/faceMatch');
            const faceDescriptor = await assertFaceInPhoto(croppedFile);
            const saved = await api.uploadProfilePhoto(croppedFile, faceDescriptor);
            if (!saved.avatarUrl) throw new Error('Profile photo was not saved.');
            updateUserProfile({ avatarUrl: saved.avatarUrl, photoChangeAllowed: false });
            setPendingCropFile(null);
          } catch (err: any) {
            showToast({
              type: 'error',
              title: 'Photo Upload Failed',
              message: err?.message || 'Profile photo could not be saved.',
            });
          } finally {
            setLoading(false);
          }
        }}
      />
    </div>
  );
};
