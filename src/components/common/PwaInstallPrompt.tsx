'use client';

import { useEffect } from 'react';

export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

declare global {
  interface Window {
    __hrmsDeferredInstallPrompt?: BeforeInstallPromptEvent | null;
  }
}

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

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      window.__hrmsDeferredInstallPrompt = e as BeforeInstallPromptEvent;
      window.dispatchEvent(new CustomEvent('hrms:pwa-availability-change'));
    };

    const handleAppInstalled = () => {
      window.__hrmsDeferredInstallPrompt = null;
      window.dispatchEvent(new CustomEvent('hrms:pwa-availability-change'));
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, []);

  return null;
}
