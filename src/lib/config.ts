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
 * Browser HTTP requests use Next.js's same-origin `/hrms-api` rewrite whenever the
 * backend URL is on a different origin (e.g. localhost:3000 -> 192.168.1.104:4000),
 * so httpOnly auth & refresh-token cookies are stored and sent reliably over HTTP.
 */
export function getHttpApiBaseUrl(): string {
  const direct = getApiBaseUrl();
  if (typeof window !== 'undefined' && direct) {
    try {
      const targetOrigin = new URL(direct).origin;
      if (targetOrigin !== window.location.origin) {
        return '/hrms-api';
      }
    } catch {
      // Fallback to direct URL if parsing fails
    }
  }
  return direct;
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

  return '';
}

