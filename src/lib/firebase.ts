'use client';

import type { FirebaseApp } from 'firebase/app';
import type { Messaging, MessagePayload, Unsubscribe } from 'firebase/messaging';

export interface FirebaseWebConfig {
  apiKey: string;
  authDomain: string;
  projectId: string;
  storageBucket: string;
  messagingSenderId: string;
  appId: string;
}

export function getFirebaseWebConfig(): FirebaseWebConfig {
  return {
    apiKey: (process.env.NEXT_PUBLIC_FIREBASE_API_KEY || '').trim(),
    authDomain: (process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN || '').trim(),
    projectId: (process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || '').trim(),
    storageBucket: (process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET || '').trim(),
    messagingSenderId: (process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID || '').trim(),
    appId: (process.env.NEXT_PUBLIC_FIREBASE_APP_ID || '').trim(),
  };
}

export function getFirebaseVapidKey(): string {
  return (process.env.NEXT_PUBLIC_FIREBASE_VAPID_KEY || '').trim();
}

export function hasFirebaseWebConfig(): boolean {
  const cfg = getFirebaseWebConfig();
  return Boolean(
    cfg.apiKey &&
    cfg.authDomain &&
    cfg.projectId &&
    cfg.messagingSenderId &&
    cfg.appId &&
    getFirebaseVapidKey(),
  );
}

export function getNotificationPermissionState(): NotificationPermission | 'unsupported' {
  if (typeof window === 'undefined' || typeof Notification === 'undefined') {
    return 'unsupported';
  }
  return Notification.permission;
}

export async function getFirebaseApp(): Promise<FirebaseApp | null> {
  if (typeof window === 'undefined') return null;
  const cfg = getFirebaseWebConfig();
  if (!cfg.apiKey || !cfg.projectId || !cfg.messagingSenderId || !cfg.appId) {
    return null;
  }
  const { initializeApp, getApps, getApp } = await import('firebase/app');
  if (getApps().length > 0) {
    return getApp();
  }
  return initializeApp(cfg);
}

export async function getFirebaseMessaging(): Promise<Messaging | null> {
  if (typeof window === 'undefined') return null;
  try {
    const { isSupported, getMessaging } = await import('firebase/messaging');
    const supported = await isSupported();
    if (!supported) return null;
    const app = await getFirebaseApp();
    if (!app) return null;
    return getMessaging(app);
  } catch {
    return null;
  }
}

export async function registerFcmServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) {
    return null;
  }
  const cfg = getFirebaseWebConfig();
  const params = new URLSearchParams({
    apiKey: cfg.apiKey,
    authDomain: cfg.authDomain,
    projectId: cfg.projectId,
    storageBucket: cfg.storageBucket,
    messagingSenderId: cfg.messagingSenderId,
    appId: cfg.appId,
  });
  const swUrl = `/firebase-messaging-sw.js?${params.toString()}`;
  const reg = await navigator.serviceWorker.register(swUrl, { scope: '/' });
  const pendingWorker = reg.installing || reg.waiting;
  if (pendingWorker && pendingWorker.state !== 'activated') {
    await new Promise<void>((resolve) => {
      const onStateChange = () => {
        if (pendingWorker.state === 'activated' || pendingWorker.state === 'redundant') {
          pendingWorker.removeEventListener('statechange', onStateChange);
          resolve();
        }
      };
      pendingWorker.addEventListener('statechange', onStateChange);
      setTimeout(resolve, 3000);
    });
  }
  await navigator.serviceWorker.ready;
  return reg;
}

let inFlightFcmTokenPromise: Promise<{
  token: string | null;
  permission: NotificationPermission | 'unsupported';
  error?: string;
}> | null = null;

export async function requestFcmToken(): Promise<{
  token: string | null;
  permission: NotificationPermission | 'unsupported';
  error?: string;
}> {
  if (inFlightFcmTokenPromise) {
    return inFlightFcmTokenPromise;
  }
  inFlightFcmTokenPromise = requestFcmTokenInternal().finally(() => {
    inFlightFcmTokenPromise = null;
  });
  return inFlightFcmTokenPromise;
}

async function requestFcmTokenInternal(): Promise<{
  token: string | null;
  permission: NotificationPermission | 'unsupported';
  error?: string;
}> {
  if (typeof window === 'undefined' || typeof Notification === 'undefined') {
    return { token: null, permission: 'unsupported', error: 'Browser notifications are not supported.' };
  }
  if (!hasFirebaseWebConfig()) {
    return {
      token: null,
      permission: Notification.permission,
      error: 'Firebase Web configuration is missing in .env.local.',
    };
  }
  let permission = Notification.permission;
  if (permission === 'default') {
    permission = await Notification.requestPermission();
  }
  if (permission !== 'granted') {
    return {
      token: null,
      permission,
      error: permission === 'denied' ? 'Notification permission was denied in browser settings.' : 'Notification permission was not granted.',
    };
  }

  const { isSupported, getToken } = await import('firebase/messaging');
  const supported = await isSupported().catch(() => false);
  if (!supported) {
    return { token: null, permission: 'unsupported', error: 'Firebase Cloud Messaging is not supported in this browser.' };
  }

  try {
    const registration = await registerFcmServiceWorker();
    if (!registration) {
      return { token: null, permission, error: 'Service worker registration failed.' };
    }
    const messaging = await getFirebaseMessaging();
    if (!messaging) {
      return { token: null, permission, error: 'Firebase Messaging could not be initialized.' };
    }
    let token: string | null = null;
    try {
      token = await getToken(messaging, {
        vapidKey: getFirebaseVapidKey(),
        serviceWorkerRegistration: registration,
      });
    } catch {
      const existingSub = await registration.pushManager?.getSubscription().catch(() => null);
      if (existingSub) {
        await existingSub.unsubscribe().catch(() => {});
      }
      await registration.update().catch(() => {});
      token = await getToken(messaging, {
        vapidKey: getFirebaseVapidKey(),
        serviceWorkerRegistration: registration,
      });
    }
    if (!token) {
      return { token: null, permission, error: 'Could not generate FCM registration token.' };
    }
    return { token, permission };
  } catch (err) {
    return {
      token: null,
      permission,
      error: err instanceof Error ? err.message : 'Failed to generate FCM token.',
    };
  }
}

export async function clearFcmToken(): Promise<void> {
  try {
    const messaging = await getFirebaseMessaging();
    if (messaging) {
      const { deleteToken } = await import('firebase/messaging');
      await deleteToken(messaging);
    }
  } catch {
    // Best-effort cleanup
  }
}

export async function signInWithGooglePopup(): Promise<{ idToken: string }> {
  const app = await getFirebaseApp();
  if (!app) {
    throw new Error('Firebase Web configuration is missing. Check NEXT_PUBLIC_FIREBASE_* environment variables.');
  }
  const { getAuth, GoogleAuthProvider, signInWithPopup } = await import('firebase/auth');
  const auth = getAuth(app);
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  const result = await signInWithPopup(auth, provider);
  const idToken = await result.user.getIdToken(true);
  if (!idToken) {
    throw new Error('Could not obtain Google Firebase ID token.');
  }
  return { idToken };
}

export async function subscribeForegroundMessages(
  callback: (payload: MessagePayload) => void,
): Promise<Unsubscribe | null> {
  const messaging = await getFirebaseMessaging();
  if (!messaging) return null;
  const { onMessage } = await import('firebase/messaging');
  return onMessage(messaging, callback);
}

const FCM_SESSION_TOKEN_KEY = 'fcm_token';
const FCM_SESSION_USER_PAIR_KEY = 'fcm_registered_user_token';

/**
 * Retrieve cached FCM token from sessionStorage only if it belongs to `userId`.
 */
export function getSessionFcmToken(userId?: string): string | null {
  if (typeof window === 'undefined' || !userId) return null;
  try {
    const token = sessionStorage.getItem(FCM_SESSION_TOKEN_KEY) || '';
    const pair = sessionStorage.getItem(FCM_SESSION_USER_PAIR_KEY) || '';
    if (token && pair === `${userId}:${token}`) {
      return token;
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Check if `token` is already registered in the current session for `userId`.
 */
export function isSessionFcmTokenRegistered(userId: string, token: string): boolean {
  if (typeof window === 'undefined' || !userId || !token) return false;
  try {
    return (
      sessionStorage.getItem(FCM_SESSION_TOKEN_KEY) === token &&
      sessionStorage.getItem(FCM_SESSION_USER_PAIR_KEY) === `${userId}:${token}`
    );
  } catch {
    return false;
  }
}

/**
 * Persist a valid FCM token and its owning userId in sessionStorage.
 */
export function setSessionFcmToken(userId: string, token: string): void {
  if (typeof window === 'undefined' || !userId || !token) return;
  try {
    sessionStorage.setItem(FCM_SESSION_TOKEN_KEY, token);
    sessionStorage.setItem(FCM_SESSION_USER_PAIR_KEY, `${userId}:${token}`);
  } catch {
    // Ignore storage quota/privacy mode errors
  }
}

/**
 * Clear session-scoped FCM token and user-to-token registration state on logout.
 */
export function clearSessionFcmToken(): void {
  if (typeof window === 'undefined') return;
  try {
    sessionStorage.removeItem(FCM_SESSION_TOKEN_KEY);
    sessionStorage.removeItem(FCM_SESSION_USER_PAIR_KEY);
    sessionStorage.removeItem('hrms_fcm_saved_token');
  } catch {
    // Ignore storage errors
  }
}
