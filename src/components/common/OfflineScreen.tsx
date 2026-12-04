'use client';

import React, { useState, useEffect } from 'react';
import {
  WifiOff,
  RefreshCw,
  Zap,
  CheckCircle2,
  AlertTriangle,
  ArrowRight,
  ShieldCheck,
  HardDriveDownload,
  Activity,
  Globe,
} from 'lucide-react';

export const OfflineScreen: React.FC = () => {
  const [isOffline, setIsOffline] = useState(false);
  const [isReconnecting, setIsReconnecting] = useState(false);
  const [justRestored, setJustRestored] = useState(false);
  const [dismissedTemporarily, setDismissedTemporarily] = useState(false);

  useEffect(() => {
    // Check initial online status
    if (typeof window !== 'undefined') {
      setIsOffline(!navigator.onLine);
    }

    const handleOffline = () => {
      setIsOffline(true);
      setJustRestored(false);
      setDismissedTemporarily(false);
    };

    const handleOnline = () => {
      setIsOffline(false);
      setJustRestored(true);
      // Auto-hide the "Back Online" notification after 3.5 seconds
      setTimeout(() => {
        setJustRestored(false);
      }, 3500);
    };

    window.addEventListener('offline', handleOffline);
    window.addEventListener('online', handleOnline);

    return () => {
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('online', handleOnline);
    };
  }, []);

  const handleRetry = async () => {
    setIsReconnecting(true);
    try {
      // Ping health or root with cache: no-store and 2.5s timeout
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 2500);
      const res = await fetch('/favicon.ico?ping=' + Date.now(), {
        method: 'HEAD',
        cache: 'no-store',
        signal: controller.signal,
      });
      clearTimeout(timeoutId);

      if (res.ok || navigator.onLine) {
        setIsOffline(false);
        setJustRestored(true);
        setTimeout(() => setJustRestored(false), 3500);
      }
    } catch {
      // Still offline
    } finally {
      setTimeout(() => {
        setIsReconnecting(false);
      }, 600);
    }
  };

  // If connection was just restored, show clean floating recovery toast
  if (justRestored) {
    return (
      <div className="fixed top-5 left-1/2 -translate-x-1/2 z-[100] animate-in slide-in-from-top-6 duration-300">
        <div className="flex items-center gap-3 px-4 py-3 rounded-2xl bg-white border border-emerald-200 shadow-lg text-slate-900">
          <div className="w-8 h-8 rounded-xl border border-emerald-200 text-emerald-700 flex items-center justify-center shrink-0">
            <CheckCircle2 className="w-4 h-4" />
          </div>
          <div>
            <p className="text-xs font-bold text-slate-900">Back Online</p>
            <p className="text-[11px] text-slate-500">Your connection is restored and live data is syncing.</p>
          </div>
        </div>
      </div>
    );
  }

  // If online or user chose to inspect cached view
  if (!isOffline || dismissedTemporarily) {
    return null;
  }

  return (
    <div className="fixed inset-0 z-[9999] bg-[#f4f7f5] flex flex-col items-center justify-center p-4 sm:p-6 overflow-y-auto">
      <div className="relative max-w-md w-full rounded-3xl bg-white border border-slate-200/90 shadow-xl p-6 sm:p-8">
        {/* Status Pill */}
        <div className="flex justify-center mb-5">
          <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-rose-50 border border-rose-200 text-rose-700 text-[11px] font-semibold">
            <span className="w-1.5 h-1.5 rounded-full bg-rose-500 animate-pulse" />
            Offline • Auto-reconnect active
          </span>
        </div>

        {/* Center Icon Box */}
        <div className="flex justify-center mb-5">
          <div className="w-14 h-14 rounded-2xl border border-slate-200 text-slate-700 flex items-center justify-center">
            <WifiOff className="w-6 h-6" />
          </div>
        </div>

        {/* Heading */}
        <div className="text-center">
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
            No Internet Connection
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-2 leading-relaxed">
            Your Wi-Fi or mobile data appears to be disconnected. Your biometric punches and cached work are safely preserved locally.
          </p>
        </div>

        {/* Feature Safeguards */}
        <div className="mt-6 space-y-2.5">
          <div className="flex items-center gap-3 p-3 rounded-2xl bg-slate-50/70 border border-slate-200/80">
            <div className="w-9 h-9 rounded-xl border border-slate-200 text-slate-700 flex items-center justify-center shrink-0">
              <HardDriveDownload className="w-4 h-4" />
            </div>
            <div className="text-left">
              <p className="text-xs font-semibold text-slate-900">Offline Punches Queued</p>
              <p className="text-[11px] text-slate-500">Attendance clock-ins are saved on device &amp; will auto-sync.</p>
            </div>
          </div>

          <div className="flex items-center gap-3 p-3 rounded-2xl bg-slate-50/70 border border-slate-200/80">
            <div className="w-9 h-9 rounded-xl border border-slate-200 text-slate-700 flex items-center justify-center shrink-0">
              <Activity className="w-4 h-4" />
            </div>
            <div className="text-left">
              <p className="text-xs font-semibold text-slate-900">Automatic Recovery</p>
              <p className="text-[11px] text-slate-500">The app will automatically reconnect as soon as internet returns.</p>
            </div>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="mt-6 flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
          <button
            onClick={handleRetry}
            disabled={isReconnecting}
            className="flex-1 py-2.5 px-4 rounded-xl bg-[#1b4332] hover:bg-[#2d6a4f] text-white font-semibold text-xs transition-colors flex items-center justify-center gap-2 cursor-pointer disabled:opacity-70"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isReconnecting ? 'animate-spin' : ''}`} />
            <span>{isReconnecting ? 'Checking Connection...' : 'Retry Connection'}</span>
          </button>

          <button
            onClick={() => setDismissedTemporarily(true)}
            className="py-2.5 px-4 rounded-xl bg-white hover:bg-slate-50 text-slate-700 font-semibold text-xs border border-slate-200 transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <span>View Cached App</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
};
