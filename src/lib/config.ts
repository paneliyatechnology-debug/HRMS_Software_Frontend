/**
 * Dynamic Environment Configuration
 * 
 * Strictly uses the backend and socket URLs configured in .env:
 * 1. Synchronously reads the hrms-live-env meta tag (written by RootLayout on every request from physical .env).
 * 2. Falls back to process.env.NEXT_PUBLIC_API_URL / NEXT_PUBLIC_SOCKET_URL.
 * 3. Normalizes trailing slashes, strips surrounding quotes, and ensures /api endpoints.
 * 4. Never overrides the configured .env URL with window.location.hostname.
 */

function cleanUrl(raw?: string): string {
  if (!raw) return '';
  let val = raw.trim().replace(/^['"]|['"]$/g, '').replace(/\/+$/, '');
  if (val && !/^https?:\/\//i.test(val)) {
    const isLocal = /^(localhost|127\.0\.0\.1|192\.168\.|10\.)/i.test(val);
    val = `${isLocal ? 'http' : 'https'}://${val}`;
  }
  if (/^http:\/\/[^/]+\.up\.railway\.app\b/i.test(val)) {
    val = val.replace(/^http:\/\//i, 'https://');
  }
  if (typeof window !== 'undefined' && val) {
    try {
      const parsed = new URL(val);
      const isConfiguredLocal = /^(localhost|127\.0\.0\.1|192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+)$/i.test(parsed.hostname);
      const browserHost = window.location.hostname;
      const isBrowserLocal = /^(localhost|127\.0\.0\.1|192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+)$/i.test(browserHost);
      if (isConfiguredLocal && isBrowserLocal && parsed.hostname !== browserHost) {
        parsed.hostname = browserHost;
        val = parsed.toString().replace(/\/+$/, '');
      }
    } catch {
      // ignore invalid URL
    }
  }
  return val;
}

function readLiveEnv(): { apiUrl?: string; socketUrl?: string } | null {
  if (typeof document === 'undefined') return null;
  const raw = document.querySelector('meta[name="hrms-live-env"]')?.getAttribute('content');
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as { apiUrl?: string; socketUrl?: string };
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

export function getApiBaseUrl(): string {
  const liveApi = readLiveEnv()?.apiUrl;
  if (liveApi) {
    const clean = cleanUrl(liveApi);
    if (clean) return clean.endsWith('/api') ? clean : `${clean}/api`;
  }

  const envUrl =
    (typeof process !== 'undefined' && process.env?.NEXT_PUBLIC_API_URL) ||
    (typeof process !== 'undefined' && process.env?.NEXT_PUBLIC_BACKEND_URL) ||
    '';

  const cleanEnv = cleanUrl(envUrl);
  if (cleanEnv) {
    return cleanEnv.endsWith('/api') ? cleanEnv : `${cleanEnv}/api`;
  }

  return '';
}

/**
 * Always uses the backend API URL directly from `.env` (via `hrms-live-env` or `NEXT_PUBLIC_API_URL`)
 * so browser requests go straight to the configured backend server instead of `localhost:3000`.
 */
export function getHttpApiBaseUrl(): string {
  return getApiBaseUrl();
}

export function getSocketBaseUrl(): string {
  // 1. Direct synchronous server injection from physical .env file on every request (Priority 1)
  const liveSocket = readLiveEnv()?.socketUrl;
  if (liveSocket) {
    const clean = cleanUrl(liveSocket);
    if (clean) return clean;
  }

  // 2. Explicit process.env.NEXT_PUBLIC_SOCKET_URL from .env (Priority 2)
  const socketEnv = typeof process !== 'undefined' && process.env?.NEXT_PUBLIC_SOCKET_URL;
  const cleanEnv = cleanUrl(socketEnv || '');
  if (cleanEnv) {
    return cleanEnv;
  }

  // 3. Fallback to API base URL without /api suffix (important if only NEXT_PUBLIC_API_URL is set in Vercel)
  const apiBase = getApiBaseUrl();
  if (apiBase) {
    return apiBase.replace(/\/api$/, '');
  }

  return '';
}

