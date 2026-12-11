'use client';

import React, { useEffect, useState } from 'react';
import { Download, Share, X } from 'lucide-react';

export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

declare global {
  interface Window {
    __hrmsDeferredInstallPrompt?: BeforeInstallPromptEvent | null;
  }
}

const DISMISS_STORAGE_KEY = 'hrms_pwa_install_dismissed_at';
const DISMISS_DURATION_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

export function isStandaloneMode(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia?.('(display-mode: standalone)').matches ||
    (window.navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

export async function triggerPwaInstall(): Promise<'accepted' | 'dismissed' | 'unavailable'> {
  if (typeof window === 'undefined') return 'unavailable';
  const promptEvent = window.__hrmsDeferredInstallPrompt;
  if (!promptEvent) return 'unavailable';
  try {
    await promptEvent.prompt();
    const choice = await promptEvent.userChoice;
    window.__hrmsDeferredInstallPrompt = null;
    window.dispatchEvent(new CustomEvent('hrms:pwa-availability-change'));
    return choice.outcome;
  } catch {
    return 'unavailable';
  }
}

export function PwaInstallPrompt() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isIosSafari, setIsIosSafari] = useState(false);
  const [dismissed, setDismissed] = useState(true);
  const [installing, setInstalling] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    // Register unified service worker at root scope only if none is registered yet
    // (preserves existing FCM service worker registration when notifications are enabled)
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker
        .getRegistration('/')
        .then((existing) => {
          if (!existing) {
            return navigator.serviceWorker.register('/firebase-messaging-sw.js', { scope: '/' });
          }
          return existing;
        })
        .catch(() => {
          // Ignore SW registration errors in unsupported/private contexts
        });
    }

    if (isStandaloneMode()) {
      setDismissed(true);
      return;
    }

    try {
      const raw = localStorage.getItem(DISMISS_STORAGE_KEY);
      if (raw && Date.now() - Number(raw) < DISMISS_DURATION_MS) {
        setDismissed(true);
      } else {
        setDismissed(false);
      }
    } catch {
      setDismissed(false);
    }

    const ua = window.navigator.userAgent || '';
    const isIos = /iPad|iPhone|iPod/.test(ua) && !(window as Window & { MSStream?: unknown }).MSStream;
    const isSafari = /Safari/.test(ua) && !/CriOS|FxiOS|EdgiOS|OPiOS/.test(ua);
    setIsIosSafari(isIos && isSafari);

    if (window.__hrmsDeferredInstallPrompt) {
      setDeferredPrompt(window.__hrmsDeferredInstallPrompt);
    }

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      const bip = e as BeforeInstallPromptEvent;
      window.__hrmsDeferredInstallPrompt = bip;
      setDeferredPrompt(bip);
      window.dispatchEvent(new CustomEvent('hrms:pwa-availability-change'));
    };

    const handleAppInstalled = () => {
      window.__hrmsDeferredInstallPrompt = null;
      setDeferredPrompt(null);
      setDismissed(true);
      window.dispatchEvent(new CustomEvent('hrms:pwa-availability-change'));
    };

    const handleAvailabilityChange = () => {
      setDeferredPrompt(window.__hrmsDeferredInstallPrompt || null);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);
    window.addEventListener('hrms:pwa-availability-change', handleAvailabilityChange);

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
      window.removeEventListener('hrms:pwa-availability-change', handleAvailabilityChange);
    };
  }, []);

  const handleDismiss = () => {
    setDismissed(true);
    try {
      localStorage.setItem(DISMISS_STORAGE_KEY, String(Date.now()));
    } catch {
      // ignore storage errors
    }
  };

  const handleInstall = async () => {
    if (!deferredPrompt || installing) return;
    setInstalling(true);
    try {
      const outcome = await triggerPwaInstall();
      if (outcome === 'accepted') {
        setDismissed(true);
      }
    } finally {
      setInstalling(false);
    }
  };

  if (dismissed || isStandaloneMode() || (!deferredPrompt && !isIosSafari)) {
    return null;
  }

  return (
    <div
      role="dialog"
      aria-label="Install MyOwn HRMS Web App"
      className="fixed bottom-4 left-4 z-40 max-w-[340px] w-[calc(100vw-32px)] rounded-2xl bg-white border border-[#dce8e0] shadow-lg p-3.5 flex items-center gap-3"
    >
      <img
        src="/icon-192.png"
        alt="MyOwn HRMS"
        className="w-11 h-11 rounded-xl border border-[#e5f5eb] shrink-0 object-contain bg-[#f0f9f4]"
      />
      <div className="min-w-0 flex-1">
        <p className="text-[13px] font-bold text-[#111827] leading-tight truncate">
          Install MyOwn HRMS
        </p>
        {deferredPrompt ? (
          <p className="text-[11px] text-[#64748b] mt-0.5 leading-snug">
            Add to your desktop or home screen for quick access.
          </p>
        ) : (
          <p className="text-[11px] text-[#64748b] mt-0.5 leading-snug flex items-center gap-1 flex-wrap">
            Tap <Share className="w-3 h-3 inline text-[#166534]" /> then <strong>Add to Home Screen</strong>.
          </p>
        )}
      </div>
      {deferredPrompt && (
        <button
          type="button"
          onClick={handleInstall}
          disabled={installing}
          className="shrink-0 h-8 px-3 rounded-lg bg-[#166534] hover:bg-[#14532d] text-white text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-60"
        >
          <Download className="w-3.5 h-3.5" />
          {installing ? 'Installing...' : 'Install'}
        </button>
      )}
      <button
        type="button"
        onClick={handleDismiss}
        aria-label="Dismiss install prompt"
        className="shrink-0 w-7 h-7 rounded-lg text-[#64748b] hover:text-[#111827] hover:bg-[#f1f5f9] flex items-center justify-center transition-colors cursor-pointer"
      >
        <X className="w-4 h-4" />
      </button>
    </div>
  );
}
