'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Camera, CheckCircle2, Loader2, RotateCcw, ScanFace, ShieldAlert, X } from 'lucide-react';
import { api } from '../../lib/api';

type EnrollStep = {
  key: 'front' | 'left' | 'right';
  label: string;
  hint: string;
};

const STEPS: EnrollStep[] = [
  { key: 'front', label: '1. Front View', hint: 'Look straight at the camera in clear lighting.' },
  { key: 'left', label: '2. Slightly Left', hint: 'Turn your head slightly to the left.' },
  { key: 'right', label: '3. Slightly Right', hint: 'Turn your head slightly to the right.' },
];

function captureBlob(video: HTMLVideoElement): Promise<Blob | null> {
  const w = video.videoWidth;
  const h = video.videoHeight;
  if (!w || !h) return Promise.resolve(null);
  const scale = Math.min(1, 640 / Math.max(w, h));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(w * scale));
  canvas.height = Math.max(1, Math.round(h * scale));
  const ctx = canvas.getContext('2d');
  if (!ctx) return Promise.resolve(null);
  ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve) => canvas.toBlob((blob) => resolve(blob), 'image/jpeg', 0.88));
}

export const FaceEnrollModal: React.FC<{
  open: boolean;
  employeeId?: string;
  employeeName?: string;
  onClose: () => void;
  onEnrolled?: () => void;
}> = ({ open, employeeId, employeeName, onClose, onEnrolled }) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [stepIdx, setStepIdx] = useState(0);
  const [samples, setSamples] = useState<Blob[]>([]);
  const [status, setStatus] = useState('Position your face inside the frame.');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setStepIdx(0);
    setSamples([]);
    setError(null);
    setDone(false);
    setStatus('Starting camera…');

    navigator.mediaDevices
      .getUserMedia({ video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } }, audio: false })
      .then((stream) => {
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          void videoRef.current.play().catch(() => undefined);
        }
        setStatus(STEPS[0].hint);
      })
      .catch(() => {
        if (!cancelled) setError('Camera access denied or unavailable.');
      });

    return () => {
      cancelled = true;
      streamRef.current?.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    };
  }, [open]);

  if (!open) return null;

  const currentStep = STEPS[stepIdx] || STEPS[0];

  const handleCapture = async () => {
    if (!videoRef.current || busy) return;
    setBusy(true);
    setError(null);
    try {
      const blob = await captureBlob(videoRef.current);
      if (!blob) throw new Error('Camera frame not ready.');
      setStatus('Checking face quality & liveness…');
      const analysis = await api.analyzeFaceFrame(blob, true);
      if (!analysis.ok) {
        setError(analysis.message || 'Face quality check failed.');
        setStatus(currentStep.hint);
        return;
      }
      if (analysis.livenessStatus === 'fake') {
        setError('Fake face detected. Use a real live camera.');
        return;
      }
      if (currentStep.key === 'front' && Math.abs(analysis.yaw || 0) > 0.25) {
        setError('Look straight at the camera for the front sample.');
        return;
      }
      if (currentStep.key === 'left' && Math.abs(analysis.yaw || 0) < 0.04) {
        setError('Turn your head slightly to the left.');
        return;
      }
      if (currentStep.key === 'right' && Math.abs(analysis.yaw || 0) < 0.04) {
        setError('Turn your head slightly to the right.');
        return;
      }

      const nextSamples = [...samples, blob];
      setSamples(nextSamples);
      if (nextSamples.length < STEPS.length) {
        const nextIdx = nextSamples.length;
        setStepIdx(nextIdx);
        setStatus(STEPS[nextIdx].hint);
      } else {
        setStatus('Encrypting & saving biometric profile…');
        await api.enrollFaceBiometrics(nextSamples, employeeId);
        setDone(true);
        setStatus('Face biometrics enrolled successfully!');
        onEnrolled?.();
      }
    } catch (err: any) {
      setError(err?.message || 'Could not capture face sample.');
      setStatus(currentStep.hint);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[120] flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm">
      <div className="bg-white rounded-2xl max-w-md w-full shadow-2xl border border-[#D6ECE0] overflow-hidden">
        <div className="px-5 py-3.5 bg-gradient-to-r from-[#065D35] to-[#087C35] text-white flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ScanFace className="w-5 h-5" />
            <div>
              <h3 className="text-sm font-bold">Live Face Enrollment</h3>
              {employeeName && <p className="text-[11px] text-emerald-100">{employeeName}</p>}
            </div>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg hover:bg-white/15 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-3">
          <div className="flex items-center gap-1.5">
            {STEPS.map((s, idx) => (
              <div
                key={s.key}
                className={`flex-1 py-1.5 px-2 rounded-lg text-[11px] font-semibold text-center border ${
                  idx < samples.length
                    ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                    : idx === stepIdx && !done
                      ? 'bg-[#087C35] border-[#087C35] text-white'
                      : 'bg-slate-50 border-slate-200 text-slate-500'
                }`}
              >
                {s.label}
              </div>
            ))}
          </div>

          <div className="relative aspect-[4/3] rounded-xl overflow-hidden bg-slate-900 border border-slate-200">
            <video ref={videoRef} playsInline muted className="w-full h-full object-cover -scale-x-100" />
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
              <div className="w-44 h-52 rounded-full border-2 border-dashed border-emerald-400/80" />
            </div>
          </div>

          <p className="text-xs font-medium text-slate-700 text-center">{status}</p>

          {error && (
            <div className="px-3 py-2 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {done ? (
            <div className="flex items-center justify-between gap-2 pt-1">
              <div className="flex items-center gap-1.5 text-emerald-700 text-xs font-bold">
                <CheckCircle2 className="w-4 h-4" />
                <span>3-angle biometric profile saved</span>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-xl bg-[#087C35] text-white text-xs font-bold cursor-pointer"
              >
                Done
              </button>
            </div>
          ) : (
            <div className="flex items-center justify-between gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  setStepIdx(0);
                  setSamples([]);
                  setError(null);
                  setStatus(STEPS[0].hint);
                }}
                className="px-3 py-2 rounded-xl border border-slate-200 text-slate-600 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reset
              </button>
              <button
                type="button"
                onClick={() => void handleCapture()}
                disabled={busy}
                className="px-4 py-2 rounded-xl bg-[#087C35] hover:bg-[#065D35] disabled:opacity-60 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Camera className="w-4 h-4" />}
                {busy ? 'Checking…' : `Capture ${currentStep.label}`}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
