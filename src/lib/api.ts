import axios from 'axios';
import { getApiBaseUrl, getHttpApiBaseUrl } from './config';
import { getCookie, setCookie, removeCookie } from './cookies';
import { getAttendanceDevicePayload } from './deviceDetector';
import { emitAttendanceSocket, isAttendanceSocketConnected } from './attendanceSocket';
import { LeaveRequest, AttendanceRecord, LeaveDayBreakdown, LeaveDaySession } from '../types/hrms';

export const http = axios.create({
  withCredentials: true,
});

/* ==========================================================================
   REQUEST DEDUPLICATION & IN-MEMORY CACHE (PREVENTS DUPLICATE API CALLS)
   ========================================================================== */

const pendingRequests = new Map<string, Promise<any>>();
const cacheStore = new Map<string, { data: any; expiresAt: number }>();

export function clearApiCache(endpointPrefix?: string) {
  if (!endpointPrefix) {
    cacheStore.clear();
    pendingRequests.clear();
    return;
  }
  const prefixes = endpointPrefix === '/users' ? ['/users', '/teams/candidates'] : [endpointPrefix];
  for (const key of Array.from(cacheStore.keys())) {
    if (prefixes.some((p) => key.includes(p))) cacheStore.delete(key);
  }
  for (const key of Array.from(pendingRequests.keys())) {
    if (prefixes.some((p) => key.includes(p))) pendingRequests.delete(key);
  }
}

function stableSerializeParams(params: unknown): string {
  if (!params || typeof params !== 'object') return '';
  const entries = Object.entries(params as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => a.localeCompare(b));
  return entries.length ? JSON.stringify(Object.fromEntries(entries)) : '';
}

function getAuthCacheScope(): string {
  if (typeof window === 'undefined') return 'ssr';
  const token =
    getCookie('hrms_auth_token') ||
    getCookie('bearerToken') ||
    getCookie('accessToken') ||
    getCookie('token') ||
    (typeof localStorage !== 'undefined' ? localStorage.getItem('hrms_auth_token') || localStorage.getItem('bearerToken') : null) ||
    '';
  return token ? token.slice(-16) : 'anon';
}

export async function deduplicatedGet<T = any>(
  url: string,
  config?: any,
  ttlMs: number = 8000
): Promise<T> {
  const paramsKey = stableSerializeParams(config?.params);
  const cacheKey = `U:${getAuthCacheScope()}:GET:${url}:${paramsKey}`;
  const now = Date.now();

  // 1. Check TTL Cache: if recently fetched within TTL, return immediately without network call
  const cached = cacheStore.get(cacheKey);
  if (cached && cached.expiresAt > now) {
    return cached.data;
  }

  // 2. Check In-Flight Requests: if the exact same request is already executing, wait for it
  if (pendingRequests.has(cacheKey)) {
    return pendingRequests.get(cacheKey)!;
  }

  // 3. Initiate single network request
  const requestPromise = http
    .get(url, config)
    .then((res) => {
      pendingRequests.delete(cacheKey);
      cacheStore.set(cacheKey, { data: res.data, expiresAt: Date.now() + ttlMs });
      return res.data;
    })
    .catch((err) => {
      pendingRequests.delete(cacheKey);
      throw err;
    });

  pendingRequests.set(cacheKey, requestPromise);
  return requestPromise;
}

const notConnected = async (..._args: unknown[]) => null;

// Interceptor: inject base URL, credentials, and Authorization token
http.interceptors.request.use((config) => {
  config.baseURL = getHttpApiBaseUrl();
  if (typeof window !== 'undefined') {
    const token =
      getCookie('hrms_auth_token') ||
      getCookie('bearerToken') ||
      getCookie('accessToken') ||
      getCookie('token') ||
      (typeof localStorage !== 'undefined' ? localStorage.getItem('hrms_auth_token') || localStorage.getItem('bearerToken') || localStorage.getItem('accessToken') : null);
    if (token && !config.headers.Authorization) {
      config.headers.set('Authorization', `Bearer ${token}`);
    }
    const dev = getAttendanceDevicePayload();
    if (dev.deviceFingerprint) {
      config.headers.set('X-Device-Fingerprint', dev.deviceFingerprint);
      config.headers.set('X-Device-Name', dev.deviceName);
      config.headers.set('X-Client-Platform', 'web');
    }
  }

  // If request data is FormData, remove manual Content-Type header so browser/axios calculates multipart boundary
  if (config.data instanceof FormData) {
    if (config.headers && typeof (config.headers as any).delete === 'function') {
      (config.headers as any).delete('Content-Type');
    } else if (config.headers) {
      delete (config.headers as any)['Content-Type'];
    }
    return config;
  }

  const getHeader = (name: string): string | undefined => {
    if (!config.headers) return undefined;
    if (typeof (config.headers as any).get === 'function') {
      return (config.headers as any).get(name) || (config.headers as any).get(name.toLowerCase());
    }
    return (config.headers as any)[name] || (config.headers as any)[name.toLowerCase()];
  };

  const contentType = getHeader('Content-Type');
  const isExplicitJson = typeof contentType === 'string' && contentType.toLowerCase().includes('application/json');

  const data = config.data;
  if (!isExplicitJson && data && typeof data === 'object' && !(data instanceof FormData)) {
    const form = new FormData();
    for (const [key, value] of Object.entries(data as Record<string, unknown>)) {
      if (value == null || value === '') continue;
      form.append(key, value instanceof Blob ? value : String(value));
    }
    config.data = form;
    if (config.headers && typeof (config.headers as any).delete === 'function') {
      (config.headers as any).delete('Content-Type');
    } else if (config.headers) {
      delete (config.headers as any)['Content-Type'];
    }
  }
  return config;
});

let sessionEnding = false;
let refreshPromise: Promise<string | null> | null = null;
let proactiveRefreshTimer: ReturnType<typeof setTimeout> | null = null;

function clearProactiveRefreshTimer() {
  if (proactiveRefreshTimer) {
    clearTimeout(proactiveRefreshTimer);
    proactiveRefreshTimer = null;
  }
}

function getJwtExpiryMs(token?: string | null): number | null {
  if (!token || typeof window === 'undefined') return null;
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
    const payload = JSON.parse(window.atob(padded));
    const exp = Number(payload?.exp);
    return Number.isFinite(exp) && exp > 0 ? exp * 1000 : null;
  } catch {
    return null;
  }
}

function getStoredAccessToken(): string | null {
  if (typeof window === 'undefined') return null;
  return (
    getCookie('hrms_auth_token') ||
    getCookie('bearerToken') ||
    getCookie('accessToken') ||
    getCookie('token') ||
    (typeof localStorage !== 'undefined'
      ? localStorage.getItem('hrms_auth_token') ||
      localStorage.getItem('bearerToken') ||
      localStorage.getItem('accessToken')
      : null)
  );
}

function isPublicAuthPath(): boolean {
  if (typeof window === 'undefined') return true;
  return /^\/(login|register|reset-password|set-password|features|how-it-works|faq|portals)?$/.test(
    window.location.pathname
  );
}

function scheduleProactiveRefresh(token?: string | null, expiresInSeconds?: number) {
  if (typeof window === 'undefined' || sessionEnding) return;
  const jwtExpMs = getJwtExpiryMs(token);
  const ttlMs =
    jwtExpMs !== null
      ? jwtExpMs - Date.now()
      : Number.isFinite(Number(expiresInSeconds)) && Number(expiresInSeconds) > 0
        ? Number(expiresInSeconds) * 1000
        : null;

  if (ttlMs === null) return;
  clearProactiveRefreshTimer();

  // Refresh right as the access token is about to expire (~5% of TTL, capped at 30s)
  const bufferMs = Math.min(30_000, Math.max(5_000, Math.floor(Math.max(ttlMs, 0) * 0.05)));
  const delayMs = ttlMs - bufferMs;

  if (delayMs <= 0) {
    if (!isPublicAuthPath()) {
      void refreshToken();
    }
    return;
  }

  proactiveRefreshTimer = setTimeout(() => {
    void refreshToken();
  }, delayMs);
}

if (typeof window !== 'undefined') {
  const syncRefreshTimer = () => {
    if (document.visibilityState && document.visibilityState !== 'visible') return;
    const activeToken = getStoredAccessToken();
    if (activeToken) {
      scheduleProactiveRefresh(activeToken);
    }
  };
  setTimeout(syncRefreshTimer, 1000);
  document.addEventListener('visibilitychange', syncRefreshTimer);
}

function extractAuthToken(data: any): string | null {
  return (
    data?.token ||
    data?.accessToken ||
    data?.access_token ||
    data?.data?.token ||
    data?.data?.accessToken ||
    data?.data?.access_token ||
    null
  );
}

function extractRefreshToken(data: any): string | null {
  return (
    data?.refreshToken ||
    data?.refresh_token ||
    data?.data?.refreshToken ||
    data?.data?.refresh_token ||
    null
  );
}

function persistAuthTokens(data: any): string | null {
  const token = extractAuthToken(data);
  const refresh = extractRefreshToken(data);
  if (typeof window !== 'undefined') {
    if (token) {
      setCookie('hrms_auth_token', token);
      setCookie('bearerToken', token);
      setCookie('accessToken', token);
    }
    try {
      if (token) {
        localStorage.setItem('hrms_auth_token', token);
      }
      if (refresh) {
        localStorage.setItem('hrms_refresh_token', String(refresh));
      }
    } catch {
      // ignore storage errors
    }
    const expiresIn = data?.accessTokenExpiresIn ?? data?.data?.accessTokenExpiresIn ?? data?.expiresIn;
    if (token) {
      scheduleProactiveRefresh(token, expiresIn ? Number(expiresIn) : undefined);
    }
  }
  return token;
}

function endExpiredSession() {
  if (sessionEnding || typeof window === 'undefined') return;
  sessionEnding = true;
  clearProactiveRefreshTimer();
  removeCookie('hrms_is_authenticated');
  removeCookie('hrms_auth_user');
  removeCookie('hrms_auth_token');
  removeCookie('bearerToken');
  removeCookie('accessToken');
  removeCookie('token');
  clearApiCache();
  window.dispatchEvent(new CustomEvent('hrms_session_expired'));
}

function invalidateCacheForUrl(reqUrl: string) {
  const url = String(reqUrl || '').split('?')[0].toLowerCase();
  if (
    url.includes('/fcm-token') ||
    url.includes('/attendance/sync-ip') ||
    url.includes('/chat/typing') ||
    url.startsWith('/ai/')
  ) {
    return;
  }
  if (url.includes('/notifications')) {
    clearApiCache('/notifications');
    return;
  }
  if (url.includes('/notices')) {
    clearApiCache('/notices');
    clearApiCache('/dashboard');
    return;
  }
  if (url.includes('/chat')) {
    clearApiCache('/chat');
    return;
  }
  if (url.includes('/documents')) {
    clearApiCache('/documents');
    return;
  }
  if (url.includes('/tasks')) {
    clearApiCache('/tasks');
    clearApiCache('/dashboard');
    return;
  }
  if (url.includes('/teams') || url.includes('/departments')) {
    clearApiCache('/teams');
    clearApiCache('/departments');
    clearApiCache('/dashboard');
    return;
  }
  if (url.includes('/leave')) {
    clearApiCache('/leave');
    clearApiCache('/dashboard');
    return;
  }
  if (url.includes('/attendance')) {
    clearApiCache('/attendance');
    clearApiCache('/dashboard');
    return;
  }
  if (url.includes('/payroll')) {
    clearApiCache('/payroll');
    clearApiCache('/dashboard');
    return;
  }
  if (url.includes('/openings') || url.includes('/applications')) {
    clearApiCache('/openings');
    clearApiCache('/applications');
    clearApiCache('/dashboard');
    return;
  }
  if (url.includes('/resignations')) {
    clearApiCache('/resignations');
    clearApiCache('/dashboard');
    return;
  }
  if (url.includes('/meetings')) {
    clearApiCache('/meetings');
    clearApiCache('/dashboard');
    return;
  }
  if (url.includes('/users')) {
    clearApiCache('/users');
    clearApiCache('/dashboard');
    return;
  }
  if (url.includes('/companies') || url.includes('/plans') || url.includes('/premium')) {
    clearApiCache('/companies');
    clearApiCache('/plans');
    clearApiCache('/premium');
    clearApiCache('/dashboard');
    return;
  }
  clearApiCache();
}

function unwrapStandardApiResponse(raw: unknown): unknown {
  if (raw === null || typeof raw !== 'object') return raw;
  if (typeof Blob !== 'undefined' && raw instanceof Blob) return raw;
  if (typeof ArrayBuffer !== 'undefined' && (raw instanceof ArrayBuffer || ArrayBuffer.isView(raw))) {
    return raw;
  }
  if (Array.isArray(raw)) return raw;

  const obj = raw as Record<string, unknown>;
  if (typeof obj.success !== 'boolean' || !Object.prototype.hasOwnProperty.call(obj, 'data')) {
    return raw;
  }
  if (obj.success === false) return raw;

  const inner = obj.data;
  if (inner !== null && typeof inner === 'object' && !Array.isArray(inner)) {
    const unwrapped: Record<string, unknown> = { ...(inner as Record<string, unknown>) };
    if (typeof obj.message === 'string' && obj.message.trim() && unwrapped.message === undefined) {
      unwrapped.message = obj.message;
    }
    for (const [k, v] of Object.entries(obj)) {
      if (k !== 'success' && k !== 'message' && k !== 'data' && v !== undefined && unwrapped[k] === undefined) {
        unwrapped[k] = v;
      }
    }
    return unwrapped;
  }

  return raw;
}

// Interceptor: handle transient backend restart errors (GET auto-retry) & 401 token refresh
http.interceptors.response.use(
  (response) => {
    const method = String(response?.config?.method || 'get').toLowerCase();
    if (method === 'post' || method === 'put' || method === 'patch' || method === 'delete') {
      invalidateCacheForUrl(String(response?.config?.url || ''));
    }
    const respType = String(response?.config?.responseType || '').toLowerCase();
    if (respType !== 'blob' && respType !== 'arraybuffer') {
      response.data = unwrapStandardApiResponse(response.data);
    }
    return response;
  },
  async (error) => {
    const originalRequest = error?.config;
    const method = String(originalRequest?.method || 'get').toLowerCase();
    const status = error?.response?.status;
    const isTransientRestart =
      !error?.response ||
      error?.code === 'ERR_NETWORK' ||
      error?.code === 'ECONNABORTED' ||
      status === 502 ||
      status === 503 ||
      status === 504;

    if (
      originalRequest &&
      method === 'get' &&
      isTransientRestart &&
      (originalRequest._restartRetryCount || 0) < 4
    ) {
      const attempt = (originalRequest._restartRetryCount || 0) + 1;
      originalRequest._restartRetryCount = attempt;
      await new Promise((resolve) => setTimeout(resolve, attempt * 1000));
      return http(originalRequest);
    }

    if (
      error.response?.status === 401 &&
      originalRequest &&
      !originalRequest._retry &&
      !sessionEnding &&
      !originalRequest.url?.includes('/users/login') &&
      !originalRequest.url?.includes('/users/refresh') &&
      !originalRequest.url?.includes('/users/logout') &&
      !(typeof window !== 'undefined' && /^\/(login|register|reset-password|set-password|features|how-it-works|faq|portals)?$/.test(window.location.pathname) && !localStorage.getItem('hrms_refresh_token'))
    ) {
      originalRequest._retry = true;
      try {
        if (!refreshPromise) {
          const storedRefresh =
            typeof localStorage !== 'undefined' ? localStorage.getItem('hrms_refresh_token') || undefined : undefined;
          refreshPromise = axios
            .post(
              `${getHttpApiBaseUrl()}/users/refresh`,
              storedRefresh ? { refreshToken: storedRefresh } : {},
              { withCredentials: true, headers: { 'Content-Type': 'application/json' } }
            )
            .then((refreshRes) => persistAuthTokens(refreshRes.data))
            .finally(() => {
              refreshPromise = null;
            });
        }
        const token = await refreshPromise;
        if (!token) {
          endExpiredSession();
          return Promise.reject(error);
        }
        if (originalRequest.headers && typeof originalRequest.headers.set === 'function') {
          originalRequest.headers.set('Authorization', `Bearer ${token}`);
        } else if (originalRequest.headers) {
          originalRequest.headers['Authorization'] = `Bearer ${token}`;
        }
        return http(originalRequest);
      } catch {
        endExpiredSession();
      }
    } else if (error.response?.status === 401 && originalRequest?._retry) {
      endExpiredSession();
    }
    return Promise.reject(error);
  }
);

/* ==========================================================================
   MODULE 1: USERS (10 ENDPOINTS)
   ========================================================================== */

// 1. POST /users/forgot
async function forgotPassword(email: string) {
  try {
    const response = await http.post('/users/forgot', { email }, {
      headers: { 'Content-Type': 'application/json' },
    });
    return response.data;
  } catch (error) {
    const message = axios.isAxiosError(error)
      ? error.response?.data?.message
      : error instanceof Error
        ? error.message
        : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Failed to send password reset link.');
  }
}

// 2. POST /users (Create user - Admin)
export interface CreateUserInput {
  firstName: string;
  lastName: string;
  email: string;
  phone?: string;
  gender?: string;
  dateOfBirth?: string;
  address?: string;
  photo?: File | null;
  faceDescriptor?: string;
  role?: string;
  roles?: string[];
  status?: string;
  companyId?: string;
  password?: string;
  salary?: {
    basic?: number;
    hra?: number;
    allowances?: number;
    bonus?: number;
    pf?: number;
    tax?: number;
    gross?: number;
    net?: number;
  };
}

async function createUser(data: CreateUserInput) {
  try {
    const payload: any = {
      firstName: data.firstName,
      lastName: data.lastName,
      email: data.email,
      phone: data.phone || undefined,
      gender: data.gender || undefined,
      dateOfBirth: data.dateOfBirth || undefined,
      address: data.address || undefined,
      photo: data.photo || undefined,
      faceDescriptor: data.faceDescriptor || undefined,
      role: data.role || undefined,
      roles: Array.isArray(data.roles) && data.roles.length ? data.roles : undefined,
      status: data.status || undefined,
      companyId: data.companyId || undefined,
    };
    if (data.password) payload.password = data.password;
    if (data.salary) payload.salary = JSON.stringify(data.salary);

    const response = await http.post('/users', payload);
    clearApiCache('/users');
    return response.data;
  } catch (error) {
    const message = axios.isAxiosError(error)
      ? error.response?.data?.message
      : error instanceof Error
        ? error.message
        : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'User could not be created.');
  }
}

// 3. POST /users/login
async function login(email: string, password: string) {
  try {
    const response = await http.post('/users/login', { email, password }, {
      headers: { 'Content-Type': 'application/json' },
    });
    sessionEnding = false;
    clearApiCache();
    const data = response.data;
    persistAuthTokens(data);
    return data;
  } catch (error) {
    const message = axios.isAxiosError(error)
      ? error.response?.data?.message
      : error instanceof Error
        ? error.message
        : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Email or password is incorrect.');
  }
}

// 3b. POST /v1/auth/google-login
async function googleLogin(idToken: string, deviceName = 'Web') {
  try {
    const response = await http.post(
      '/v1/auth/google-login',
      { id_token: idToken, device_name: deviceName },
      { headers: { 'Content-Type': 'application/json' } },
    );
    sessionEnding = false;
    clearApiCache();
    const data = response.data;
    persistAuthTokens(data);
    return data;
  } catch (error) {
    const message = axios.isAxiosError(error)
      ? error.response?.data?.message
      : error instanceof Error
        ? error.message
        : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Google sign-in failed.');
  }
}

// 4. GET /users/reset-password
async function getResetPasswordForm() {
  try {
    return await deduplicatedGet('/users/reset-password');
  } catch (error) {
    const message = axios.isAxiosError(error)
      ? error.response?.data?.message
      : error instanceof Error
        ? error.message
        : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Failed to load reset password form.');
  }
}

// 5. POST /users/reset-password
async function resetPassword(data: { token?: string; password: string; confirmPassword?: string }) {
  try {
    const payload = {
      token: data.token || '',
      password: data.password,
      confirmPassword: data.confirmPassword || data.password,
    };
    const response = await http.post('/users/reset-password', payload, {
      headers: { 'Content-Type': 'application/json' },
    });
    return response.data;
  } catch (error) {
    const message = axios.isAxiosError(error)
      ? error.response?.data?.message
      : error instanceof Error
        ? error.message
        : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Failed to reset password.');
  }
}

// 6. POST /users/logout
async function logout(fcmToken?: string) {
  clearProactiveRefreshTimer();
  const storedRefresh =
    typeof localStorage !== 'undefined' ? localStorage.getItem('hrms_refresh_token') || undefined : undefined;
  try {
    clearApiCache();
    const payload: Record<string, string> = {};
    if (storedRefresh) payload.refreshToken = storedRefresh;
    if (fcmToken) payload.fcmToken = fcmToken;
    const response = await http.post('/users/logout', payload);
    return response.data;
  } catch {
    clearApiCache();
    return { success: true };
  } finally {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem('hrms_auth_token');
      localStorage.removeItem('hrms_refresh_token');
    }
  }
}

// 7. POST /users/refresh
async function refreshToken() {
  try {
    if (!refreshPromise) {
      const storedRefresh =
        typeof localStorage !== 'undefined' ? localStorage.getItem('hrms_refresh_token') || undefined : undefined;
      refreshPromise = axios
        .post(
          `${getHttpApiBaseUrl()}/users/refresh`,
          storedRefresh ? { refreshToken: storedRefresh } : {},
          { withCredentials: true, headers: { 'Content-Type': 'application/json' } }
        )
        .then((refreshRes) => persistAuthTokens(refreshRes.data))
        .finally(() => {
          refreshPromise = null;
        });
    }
    const token = await refreshPromise;
    return token ? { accessToken: token } : null;
  } catch (error) {
    return null;
  }
}

function cookiePermissionState(key: string): boolean | null {
  if (typeof window === 'undefined') return null;
  try {
    const rawUser =
      sessionStorage.getItem('hrms_auth_user_full') || getCookie('hrms_auth_user');
    if (!rawUser) return null;
    const parsed = JSON.parse(rawUser);
    if (Array.isArray(parsed?.customPermissions)) {
      return parsed.customPermissions.includes(key);
    }
    if (
      Array.isArray(parsed?.permissions) &&
      (parsed.permissions.length > 0 || Boolean(parsed?.hasCustomAccess))
    ) {
      return parsed.permissions.some((p: any) => (typeof p === 'string' ? p === key : p?.key === key));
    }
  } catch { }
  return null;
}

function hasCookiePermission(key: string): boolean {
  return cookiePermissionState(key) === true;
}

function isEmployeeSession(): boolean {
  if (typeof window === 'undefined') return false;
  if (hasCookiePermission('users.manage')) return false;
  try {
    const portalMode = getCookie('hrms_portal_mode');
    if (portalMode === 'employee') return true;
    const currentRole = getCookie('hrms_current_role');
    if (currentRole && currentRole.toUpperCase() === 'EMPLOYEE') return true;
    const userCookie = getCookie('hrms_auth_user');
    if (userCookie) {
      const parsed = JSON.parse(userCookie);
      if (parsed?.role && parsed.role.toUpperCase() === 'EMPLOYEE') return true;
    }
    const token = getCookie('hrms_auth_token') || getCookie('bearerToken') || getCookie('accessToken');
    if (token && token.includes('.')) {
      const parts = token.split('.');
      if (parts.length === 3) {
        const payload = JSON.parse(atob(parts[1]));
        if (payload?.role && payload.role.toUpperCase() === 'EMPLOYEE') return true;
      }
    }
  } catch { }
  return false;
}

// 8. GET /users (List users - Admin)
async function listUsers(params?: { page?: number; limit?: number; search?: string; status?: string; companyId?: string }) {
  try {
    if (!canListUsers()) {
      return { data: [], users: [], total: 0 };
    }
    return await deduplicatedGet('/users', { params });
  } catch (error) {
    const message = axios.isAxiosError(error)
      ? error.response?.data?.message
      : error instanceof Error
        ? error.message
        : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Users could not be loaded.');
  }
}

// 9. GET /users/profile (My profile)
async function getProfile() {
  try {
    return await deduplicatedGet('/users/profile', undefined, 30000);
  } catch (error) {
    const message = axios.isAxiosError(error)
      ? error.response?.data?.message
      : error instanceof Error
        ? error.message
        : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Profile could not be loaded.');
  }
}

// 9b. PATCH /users/profile (Edit own profile - all roles)
async function updateOwnProfile(data: {
  firstName?: string;
  lastName?: string;
  phone?: string | null;
  gender?: 'Male' | 'Female' | 'Other' | null;
  dateOfBirth?: string | null;
  address?: string | null;
}) {
  try {
    const response = await http.patch('/users/profile', data, {
      headers: { 'Content-Type': 'application/json' },
    });
    clearApiCache('/users/profile');
    clearApiCache('/users');
    return response.data;
  } catch (error) {
    const message = axios.isAxiosError(error)
      ? error.response?.data?.message
      : error instanceof Error
        ? error.message
        : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Profile could not be updated.');
  }
}

// 10. GET /users/:userId (Get user - Admin)
async function getUser(userId: string) {
  try {
    return await deduplicatedGet(`/users/${userId}`);
  } catch (error) {
    const message = axios.isAxiosError(error)
      ? error.response?.data?.message
      : error instanceof Error
        ? error.message
        : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'User could not be loaded.');
  }
}

/* ==========================================================================
   MODULE 2: COMPANIES (1 ENDPOINT)
   ========================================================================== */

// 11. POST /companies/register
export type CompanyRegisterInput = {
  companyName: string;
  email: string;
  phone?: string;
  gstNumber?: string;
  industrySector?: string;
  state?: string;
  city?: string;
  address?: string;
  firstName: string;
  lastName: string;
};

async function createCompany(payload: {
  companyName: string;
  email: string;
  firstName: string;
  lastName: string;
  industry: string;
  phone?: string;
  gstNumber?: string;
  state?: string;
  city?: string;
  address?: string;
  password?: string;
}) {
  try {
    const response = await http.post('/companies', payload, {
      headers: { 'Content-Type': 'application/json' },
    });
    clearApiCache('/companies');
    return response.data;
  } catch (error) {
    const message = axios.isAxiosError(error)
      ? error.response?.data?.message
      : error instanceof Error
        ? error.message
        : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Company could not be created.');
  }
}

async function listIndustries() {
  try {
    const res = await deduplicatedGet('/industries');
    return Array.isArray(res?.data) ? res.data : Array.isArray(res) ? res : [];
  } catch {
    return [];
  }
}

async function listCompanies(params?: { page?: number; limit?: number; search?: string; status?: string }) {
  try {
    return await deduplicatedGet('/companies', { params }, 0);
  } catch (error) {
    const message = axios.isAxiosError(error)
      ? error.response?.data?.message
      : error instanceof Error
        ? error.message
        : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Companies could not be loaded.');
  }
}

async function updateCompanyStatus(companyId: string, status: 'Active' | 'Inactive' | 'Pending' | 'Rejected') {
  try {
    const response = await http.patch(
      `/companies/${companyId}/status`,
      { status },
      { headers: { 'Content-Type': 'application/json' } }
    );
    clearApiCache('/companies');
    return response.data;
  } catch (error) {
    const message = axios.isAxiosError(error)
      ? error.response?.data?.message
      : error instanceof Error
        ? error.message
        : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Company status could not be updated.');
  }
}

async function deleteCompany(companyId: string) {
  try {
    const response = await http.delete(`/companies/${companyId}`);
    clearApiCache('/companies');
    return response.data;
  } catch (error) {
    const message = axios.isAxiosError(error)
      ? error.response?.data?.message
      : error instanceof Error
        ? error.message
        : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Company could not be deleted.');
  }
}

async function getMyIp() {
  return await deduplicatedGet('/companies/my-ip', undefined, 5000) as { ip: string; ipVersion?: 'IPv4' | 'IPv6' | 'unknown' };
}

export type AttendanceVerificationMode =
  | 'STANDARD'
  | 'IP_ONLY'
  | 'GPS_ONLY'
  | 'FACE_ONLY'
  | 'DEVICE_ONLY'
  | 'COMBINED';

export interface OfficeGeofenceApiData {
  officeName: string;
  latitude: number | null;
  longitude: number | null;
  radiusMeters: number;
  enabled: boolean;
  ipCheckEnabled?: boolean;
  autoSyncIp?: boolean;
  dynamicIpFallbackEnabled?: boolean;
  verificationMode?: AttendanceVerificationMode;
  faceVerificationRequired?: boolean;
  deviceVerificationRequired?: boolean;
  allowedIpAddresses?: string[];
  currentIp?: string;
  currentIpVersion?: 'IPv4' | 'IPv6' | 'unknown';
}

async function getGeofence() {
  return await deduplicatedGet('/companies/geofence', undefined, 5000) as OfficeGeofenceApiData;
}

async function saveGeofence(data: {
  latitude: number;
  longitude: number;
  radiusMeters: number;
  enabled: boolean;
  ipCheckEnabled?: boolean;
  autoSyncIp?: boolean;
  dynamicIpFallbackEnabled?: boolean;
  verificationMode?: AttendanceVerificationMode;
  faceVerificationRequired?: boolean;
  deviceVerificationRequired?: boolean;
  allowedIpAddresses?: string[];
  companyId?: string;
}) {
  const response = await http.patch('/companies/geofence', data, { headers: { 'Content-Type': 'application/json' } });
  clearApiCache('/companies/geofence');
  clearApiCache('/attendance');
  return response.data as OfficeGeofenceApiData;
}

async function addCurrentOfficeIp(companyId?: string) {
  const response = await http.post(
    '/companies/geofence/action',
    { type: 'add-current-ip', ...(companyId ? { companyId } : {}) },
    { headers: { 'Content-Type': 'application/json' } },
  );
  clearApiCache('/companies/geofence');
  clearApiCache('/companies/my-ip');
  clearApiCache('/attendance');
  return response.data as { added: boolean; ip: string; ipVersion: string; geofence: OfficeGeofenceApiData };
}

async function listIpHistory(limit = 50) {
  const data = await deduplicatedGet('/companies/geofence/ip-history', { params: { limit } }, 3000);
  return Array.isArray(data?.data) ? data.data : [];
}

async function syncOfficeIp(data: { latitude?: number; longitude?: number; accuracy?: number; companyId?: string }) {
  const response = await http.post('/companies/geofence/action', { type: 'sync-ip', ...data }, {
    headers: { 'Content-Type': 'application/json' },
  });
  clearApiCache('/companies/geofence');
  clearApiCache('/companies/my-ip');
  return response.data as {
    synced: boolean;
    autoWhitelistDisabled?: boolean;
    ip?: string;
    ipVersion?: string;
    reason?: string;
    geofence?: OfficeGeofenceApiData;
  };
}

async function registerCompany(data: CompanyRegisterInput) {
  try {
    const response = await http.post('/companies/register', {
      companyName: data.companyName,
      email: data.email,
      phone: data.phone || undefined,
      gstNumber: data.gstNumber || undefined,
      industrySector: data.industrySector || undefined,
      state: data.state || undefined,
      city: data.city || undefined,
      address: data.address || undefined,
      firstName: data.firstName,
      lastName: data.lastName,
    }, {
      headers: { 'Content-Type': 'application/json' },
    });
    clearApiCache();
    return response.data;
  } catch (error) {
    const message = axios.isAxiosError(error)
      ? error.response?.data?.message
      : error instanceof Error
        ? error.message
        : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Company registration failed.');
  }
}

/* ==========================================================================
   MODULE 3: DOCUMENTS (5 ENDPOINTS)
   ========================================================================== */

function backendDocToEmployeeDocument(d: any) {
  if (!d) return null;
  const userName = d.userName || (d.user ? `${d.user.firstName || ''} ${d.user.lastName || ''}`.trim() : '') || 'Staff Member';
  const uploadedByName = d.uploadedByName || (d.uploadedByUser ? `${d.uploadedByUser.firstName || ''} ${d.uploadedByUser.lastName || ''}`.trim() : '') || userName;
  const fileExt = d.fileName
    ? d.fileName.split('.').pop()?.toUpperCase()
    : d.mimeType
      ? d.mimeType.split('/').pop()?.toUpperCase()
      : 'PDF';

  const formattedDate = d.createdAt
    ? new Date(d.createdAt).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
    : d.uploadDate || new Date().toISOString().split('T')[0];

  return {
    id: d.id || `doc-${Date.now()}`,
    companyId: d.companyId || '',
    companyName: d.companyName || '',
    userId: d.userId || '',
    userName: userName,
    employeeId: d.userId || d.employeeId || '',
    employeeName: userName,
    uploadedBy: d.uploadedBy || '',
    uploadedByName: uploadedByName,
    title: d.title || d.name || d.fileName || 'Untitled Document',
    fileName: d.fileName || `${d.title || 'document'}.${fileExt.toLowerCase()}`,
    fileUrl: d.fileUrl || d.url || (d.path ? `${getApiBaseUrl().replace(/\/api$/, '')}/${String(d.path).replace(/^\/+/, '')}` : '#'),
    mimeType: d.mimeType || 'application/pdf',
    fileType: fileExt,
    category: d.category || fileExt || 'Other',
    fileSize: d.fileSize || (d.size ? `${(Number(d.size) / 1024).toFixed(1)} KB` : 'N/A'),
    uploadDate: formattedDate,
    createdAt: d.createdAt,
    verificationStatus: (d.verificationStatus || d.status || 'Verified'),
    verifiedBy: d.verifiedBy || undefined,
  };
}

// 12. POST /documents (Add document - multipart/form-data)
async function createDocument(data: FormData | { title: string; category?: string; file: File; userId?: string; companyId?: string }) {
  try {
    let form: FormData;
    if (data instanceof FormData) {
      form = data;
    } else {
      form = new FormData();
      form.append('title', data.title || '');
      if (data.category) form.append('category', data.category);
      form.append('userId', data.userId || '');
      form.append('companyId', data.companyId || '');
      if (data.file) {
        form.append('file', data.file);
      }
    }
    const response = await http.post('/documents', form);
    clearApiCache('/documents');
    const result = response.data;
    const docData = result?.document || result?.data || result;
    return backendDocToEmployeeDocument(docData) || docData;
  } catch (error) {
    const message = axios.isAxiosError(error)
      ? error.response?.data?.message
      : error instanceof Error
        ? error.message
        : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Document could not be uploaded.');
  }
}

// 13. GET /documents (List documents)
async function listDocuments(params?: { page?: number; limit?: number; userId?: string; scope?: string; category?: string; companyId?: string; search?: string }) {
  try {
    return await deduplicatedGet('/documents', { params });
  } catch (error) {
    const message = axios.isAxiosError(error)
      ? error.response?.data?.message
      : error instanceof Error
        ? error.message
        : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Documents could not be loaded.');
  }
}

// 14. GET /documents/:documentId (Get document)
async function getDocument(id: string) {
  try {
    return await deduplicatedGet(`/documents/${id}`);
  } catch (error) {
    const message = axios.isAxiosError(error)
      ? error.response?.data?.message
      : error instanceof Error
        ? error.message
        : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Document could not be loaded.');
  }
}

// 15. PATCH /documents/:documentId (Update document)
async function updateDocument(id: string, data: { title?: string; category?: string; userId?: string; file?: File | null; status?: string }) {
  try {
    let res: any;
    if (data.file) {
      const form = new FormData();
      if (data.title) form.append('title', data.title);
      if (data.category !== undefined) form.append('category', data.category);
      if (data.userId !== undefined) form.append('userId', data.userId);
      form.append('file', data.file);
      if (data.status) form.append('status', data.status);
      res = await http.patch(`/documents/${id}`, form);
    } else {
      res = await http.patch(`/documents/${id}`, data, {
        headers: { 'Content-Type': 'application/json' },
      });
    }
    clearApiCache('/documents');
    return res.data;
  } catch (error) {
    const message = axios.isAxiosError(error)
      ? error.response?.data?.message
      : error instanceof Error
        ? error.message
        : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Document could not be updated.');
  }
}

// 16. DELETE /documents/:documentId (Delete document)
async function deleteDocument(id: string) {
  try {
    const response = await http.delete(`/documents/${id}`);
    clearApiCache('/documents');
    return response.data;
  } catch (error) {
    const message = axios.isAxiosError(error)
      ? error.response?.data?.message
      : error instanceof Error
        ? error.message
        : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Document could not be deleted.');
  }
}

/* ==========================================================================
   MODULE 4: ATTENDANCE (14 ENDPOINTS)
   ========================================================================== */

async function getKioskSession() {
  try {
    const response = await http.get('/attendance/kiosk-session');
    return response.data as { token: string; expiresAt: number };
  } catch (error) {
    const message = axios.isAxiosError(error) ? (error.response?.data?.message || error.response?.data?.error) : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Failed to start kiosk session.');
  }
}

async function analyzeFaceFrame(frameBlob: Blob, checkLiveness = true) {
  try {
    const form = new FormData();
    form.append('photo', frameBlob, 'frame.jpg');
    form.append('checkLiveness', String(checkLiveness));
    const response = await http.post('/attendance/face-analyze', form);
    return response.data as {
      ok: boolean;
      code: string;
      message: string;
      faceCount?: number;
      box?: { x: number; y: number; width: number; height: number } | null;
      brightness?: number;
      sharpness?: number;
      yaw?: number;
      ear?: number;
      livenessStatus?: 'live' | 'challenge' | 'fake' | 'unknown';
      livenessScore?: number;
      latencyMs?: number;
    };
  } catch (error) {
    const message = axios.isAxiosError(error) ? (error.response?.data?.message || error.response?.data?.error) : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Face analysis failed.');
  }
}

async function getFaceBiometricStatus() {
  try {
    return await deduplicatedGet('/users/face-status', undefined, 5000) as {
      enrolled: boolean;
      embeddingVersion: string | null;
      needsReenrollment: boolean;
    };
  } catch {
    return { enrolled: false, embeddingVersion: null, needsReenrollment: false };
  }
}

async function enrollFaceBiometrics(samples: Blob[], employeeId?: string) {
  try {
    const form = new FormData();
    samples.forEach((blob, idx) => form.append('images', blob, `sample-${idx}.jpg`));
    const url = employeeId ? `/users/${employeeId}/face-enroll` : '/users/face-enroll';
    const response = await http.post(url, form);
    clearApiCache('/users');
    return response.data as {
      ok: boolean;
      message: string;
      embeddingVersion: string;
      sampleCount: number;
      livenessScore: number;
    };
  } catch (error) {
    const message = axios.isAxiosError(error) ? (error.response?.data?.message || error.response?.data?.error) : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Face enrollment failed.');
  }
}

async function deleteFaceBiometrics(employeeId?: string) {
  try {
    const url = employeeId ? `/users/${employeeId}/face-biometrics` : '/users/face-biometrics';
    const response = await http.delete(url);
    clearApiCache('/users');
    return response.data as { deleted: boolean };
  } catch (error) {
    const message = axios.isAxiosError(error) ? (error.response?.data?.message || error.response?.data?.error) : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Could not delete face biometrics.');
  }
}

async function faceKioskClock(data: {
  photoBlob?: Blob;
  challengeBlobs?: Blob[];
  challengeType?: string;
  faceDescriptor?: number[];
  photo?: string;
  action?: 'clock-in' | 'clock-out' | 'break-in' | 'break-out';
  scanNonce?: string;
  kioskSessionToken?: string;
  latitude?: number;
  longitude?: number;
  accuracy?: number;
}) {
  try {
    clearApiCache('/attendance');
    const dev = getAttendanceDevicePayload();
    let response;
    if (data.photoBlob) {
      const form = new FormData();
      form.append('photo', data.photoBlob, 'kiosk.jpg');
      (data.challengeBlobs || []).forEach((b, idx) => form.append('challengeFrames', b, `ch-${idx}.jpg`));
      if (data.challengeType) form.append('challengeType', data.challengeType);
      if (data.action) form.append('action', data.action);
      if (data.scanNonce) form.append('scanNonce', data.scanNonce);
      if (data.kioskSessionToken) form.append('kioskSessionToken', data.kioskSessionToken);
      if (typeof data.latitude === 'number' && Number.isFinite(data.latitude)) form.append('latitude', String(data.latitude));
      if (typeof data.longitude === 'number' && Number.isFinite(data.longitude)) form.append('longitude', String(data.longitude));
      if (typeof data.accuracy === 'number' && Number.isFinite(data.accuracy)) form.append('accuracy', String(data.accuracy));
      form.append('deviceFingerprint', dev.deviceFingerprint);
      form.append('deviceName', dev.deviceName);
      form.append('devicePlatform', 'kiosk');
      response = await http.post('/attendance/face-kiosk', form);
    } else {
      response = await http.post(
        '/attendance/face-kiosk',
        {
          faceDescriptor: data.faceDescriptor,
          photo: data.photo || undefined,
          action: data.action || undefined,
          scanNonce: data.scanNonce || undefined,
          kioskSessionToken: data.kioskSessionToken || undefined,
          latitude: data.latitude,
          longitude: data.longitude,
          accuracy: data.accuracy,
          ...dev,
          devicePlatform: 'kiosk',
        },
        { headers: { 'Content-Type': 'application/json' } },
      );
    }
    clearApiCache('/attendance');
    return response.data as {
      matched: boolean;
      code?: string;
      action: 'clock-in' | 'clock-out' | 'break-in' | 'break-out' | 'choose' | 'none';
      state?: 'working' | 'on_break';
      options?: Array<'break-in' | 'break-out' | 'clock-out'>;
      message?: string;
      confidence?: number;
      livenessStatus?: string;
      livenessScore?: number;
      employee?: { id: string; firstName?: string; lastName?: string; avatarUrl?: string | null; role?: string };
      logic?: {
        shiftStart?: string;
        shiftEnd?: string;
        graceMinutes?: number;
        lateMinutes?: number;
        earlyMinutes?: number;
      };
    };
  } catch (error) {
    const message = axios.isAxiosError(error) ? (error.response?.data?.message || error.response?.data?.error) : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Face clock failed.');
  }
}

async function getKioskVoice() {
  try {
    return await deduplicatedGet('/attendance/config', { params: { type: 'kiosk-voice' } });
  } catch (error) {
    const message = axios.isAxiosError(error) ? (error.response?.data?.message || error.response?.data?.error) : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Failed to load voice settings.');
  }
}

async function saveKioskVoice(data: { kioskVoiceLang: string; kioskVoiceGender: 'female' | 'male' }) {
  try {
    const res = await http.patch('/attendance/config', { type: 'kiosk-voice', ...data }, {
      headers: { 'Content-Type': 'application/json' },
    });
    clearApiCache('/attendance');
    return res.data;
  } catch (error) {
    const message = axios.isAxiosError(error) ? (error.response?.data?.message || error.response?.data?.error) : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Failed to save voice settings.');
  }
}

async function verifyFaceSelfie(photoBlob: Blob, challengeBlobs: Blob[] = [], challengeType = '') {
  try {
    const form = new FormData();
    form.append('photo', photoBlob, 'selfie.jpg');
    challengeBlobs.forEach((b, idx) => form.append('challengeFrames', b, `ch-${idx}.jpg`));
    if (challengeType) form.append('challengeType', challengeType);
    const response = await http.post('/attendance/face-verify', form);
    return response.data as { match: boolean; message?: string };
  } catch (error) {
    const message = axios.isAxiosError(error) ? (error.response?.data?.message || error.response?.data?.error) : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Face verification failed.');
  }
}

async function verifyFace(faceDescriptor: number[]) {
  try {
    const response = await http.post('/attendance/face-verify', { faceDescriptor }, {
      headers: { 'Content-Type': 'application/json' },
    });
    return response.data as { match: boolean; message?: string };
  } catch (error) {
    const message = axios.isAxiosError(error) ? (error.response?.data?.message || error.response?.data?.error) : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Face verification failed.');
  }
}

// 17. POST /attendance/clock (Clock in, clock out, break in, break out)
async function clock(data?: {
  flag: 'clock-in' | 'clock-out' | 'break-in' | 'break-out';
  workMode?: string;
  note?: string;
  latitude?: number;
  longitude?: number;
  accuracy?: number;
  faceDescriptor?: number[];
  photo?: string;
}) {
  try {
    clearApiCache('/attendance');
    const dev = getAttendanceDevicePayload();
    const payload = {
      flag: data?.flag,
      workMode: data?.workMode || 'Office',
      note: data?.note || '',
      latitude: data?.latitude,
      longitude: data?.longitude,
      accuracy: data?.accuracy,
      faceDescriptor: data?.faceDescriptor,
      photo: data?.photo,
      ...dev,
    };
    const hasVerificationPayload =
      data?.latitude !== undefined ||
      data?.longitude !== undefined ||
      (Array.isArray(data?.faceDescriptor) && data.faceDescriptor.length > 0) ||
      Boolean(data?.photo);
    if (!hasVerificationPayload && isAttendanceSocketConnected() && data?.flag) {
      try {
        const idempotencyKey =
          typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
            ? crypto.randomUUID()
            : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
        const socketRes = await emitAttendanceSocket('attendance_action', {
          type: data.flag,
          workMode: payload.workMode,
          note: payload.note,
          idempotencyKey,
        });
        clearApiCache('/attendance');
        return socketRes;
      } catch (socketErr) {
        if ((socketErr as Error & { status?: number })?.status) {
          throw socketErr;
        }
      }
    }
    const response = await http.post('/attendance/clock', payload, {
      headers: { 'Content-Type': 'application/json' },
    });
    clearApiCache('/attendance');
    return response.data;
  } catch (error) {
    const respData = axios.isAxiosError(error) ? error.response?.data : undefined;
    const message = respData?.message || respData?.error;
    const err = new Error(Array.isArray(message) ? message.join(' ') : message || 'Attendance clock action failed.');
    (err as Error & { code?: string; verification?: unknown }).code = respData?.code;
    (err as Error & { code?: string; verification?: unknown }).verification = respData?.verification;
    throw err;
  }
}

async function listRegisteredDevices(userId?: string) {
  const data = await deduplicatedGet('/attendance/devices', { params: userId ? { userId } : undefined }, 3000);
  return Array.isArray(data?.data) ? data.data : [];
}

async function registerAttendanceDevice(payload: {
  userId?: string | null;
  deviceFingerprint: string;
  deviceName: string;
  platform?: string;
  deviceType?: string;
  os?: string;
  browser?: string;
}) {
  const res = await http.post('/attendance/devices', payload, { headers: { 'Content-Type': 'application/json' } });
  clearApiCache('/attendance');
  return res.data;
}

async function updateRegisteredDevice(id: string, patch: { isActive?: boolean; deviceName?: string }) {
  const res = await http.patch(`/attendance/devices/${encodeURIComponent(id)}`, patch, {
    headers: { 'Content-Type': 'application/json' },
  });
  clearApiCache('/attendance');
  return res.data;
}

async function deleteRegisteredDevice(id: string) {
  const res = await http.delete(`/attendance/devices/${encodeURIComponent(id)}`);
  clearApiCache('/attendance');
  return res.data;
}

async function listVerificationAudits(params?: { outcome?: string; userId?: string; limit?: number }) {
  const data = await deduplicatedGet('/attendance', { params: { type: 'verification-audits', ...(params || {}) } }, 3000);
  return Array.isArray(data?.data) ? data.data : [];
}

// 19. GET /attendance?type=today-status (Today live attendance status & clock rules)
async function getAttendanceLogic(options?: { view?: 'compact' | 'default' }) {
  try {
    if (isAttendanceSocketConnected()) {
      try {
        return await emitAttendanceSocket('attendance_today', {
          view: options?.view === 'compact' ? 'compact' : 'default',
        });
      } catch (socketErr) {
        if ((socketErr as Error & { status?: number })?.status === 403) throw socketErr;
      }
    }
    // Short 3s TTL prevents burst duplicate calls from simultaneous socket events
    const params: Record<string, string> = { type: 'today-status' };
    if (options?.view === 'compact') params.view = 'compact';
    return await deduplicatedGet('/attendance', { params }, 3000);
  } catch (error) {
    const message = axios.isAxiosError(error)
      ? error.response?.data?.message
      : error instanceof Error
        ? error.message
        : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Attendance status could not be loaded.');
  }
}

async function getMyAttendanceLogic(options?: { view?: 'compact' | 'default' }) {
  try {
    if (isAttendanceSocketConnected()) {
      try {
        return await emitAttendanceSocket('attendance_today', {
          view: options?.view === 'compact' ? 'compact' : 'default',
        });
      } catch (socketErr) {
        if ((socketErr as Error & { status?: number })?.status === 403) throw socketErr;
      }
    }
    const params: Record<string, string> = { type: 'today-status' };
    if (options?.view === 'compact') params.view = 'compact';
    return await deduplicatedGet('/attendance/my', { params }, 3000);
  } catch (error) {
    const message = axios.isAxiosError(error)
      ? error.response?.data?.message
      : error instanceof Error
        ? error.message
        : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Attendance status could not be loaded.');
  }
}

async function getMyAttendance(params?: {
  page?: number;
  limit?: number;
  date?: string;
  month?: number | string;
  year?: number | string;
}) {
  return await deduplicatedGet('/attendance/my', { params });
}

async function getMyAttendanceCalendar(params?: { month?: number | string; year?: number | string }) {
  if (isAttendanceSocketConnected()) {
    try {
      return await emitAttendanceSocket('attendance_calendar', { ...(params || {}) });
    } catch {
      // Fall back to REST when socket RPC fails
    }
  }
  return await deduplicatedGet('/attendance/my', { params: { type: 'calendar', ...(params || {}) } });
}

async function getMyAttendanceSummary(params?: { month?: number | string; year?: number | string }) {
  return await deduplicatedGet('/attendance/my', { params: { type: 'summary', ...(params || {}) } });
}

async function getAdminAttendance(params?: {
  page?: number;
  limit?: number;
  date?: string;
  month?: number | string;
  year?: number | string;
  userId?: string;
  departmentId?: string;
}) {
  return await deduplicatedGet('/attendance', { params: { type: 'admin', ...(params || {}) } });
}

async function getAdminAttendanceCalendar(params?: { month?: number | string; year?: number | string; employeeId?: string }) {
  return await deduplicatedGet('/attendance', { params: { type: 'admin-calendar', ...(params || {}) } });
}

async function getAdminAttendanceSummary(params?: { month?: number | string; year?: number | string; employeeId?: string }) {
  return await deduplicatedGet('/attendance', { params: { type: 'admin-summary', ...(params || {}) } });
}

// 20. GET /attendance?type=calendar (Attendance calendar)
async function getAttendanceCalendar(params?: { month?: number | string; year?: number | string }) {
  try {
    if (isAttendanceSocketConnected()) {
      try {
        return await emitAttendanceSocket('attendance_calendar', { ...(params || {}) });
      } catch {
        // Fall back to REST when socket RPC fails
      }
    }
    return await deduplicatedGet('/attendance', { params: { type: 'calendar', ...(params || {}) } });
  } catch (error) {
    const message = axios.isAxiosError(error)
      ? error.response?.data?.message
      : error instanceof Error
        ? error.message
        : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Attendance calendar could not be loaded.');
  }
}

// 21. GET /attendance?type=summary (Attendance summary)
async function getAttendanceSummary(params?: { month?: number | string; year?: number | string }) {
  try {
    return await deduplicatedGet('/attendance', { params: { type: 'summary', ...(params || {}) } });
  } catch (error) {
    const message = axios.isAxiosError(error)
      ? error.response?.data?.message
      : error instanceof Error
        ? error.message
        : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Attendance summary could not be loaded.');
  }
}

// 22. GET /attendance/config?type=settings (Attendance settings)
async function getAttendanceSettings() {
  try {
    return await deduplicatedGet('/attendance/config', { params: { type: 'settings' } });
  } catch (error) {
    const message = axios.isAxiosError(error)
      ? error.response?.data?.message
      : error instanceof Error
        ? error.message
        : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Attendance settings could not be loaded.');
  }
}

// 23. PUT /attendance/config (Save attendance settings)
async function saveAttendanceSettings(data: {
  shiftStart?: string;
  shiftEnd?: string;
  graceMinutes?: number;
  breakMinutes?: number;
  weeklyOffs?: string;
}) {
  try {
    const response = await http.patch('/attendance/config', {
      type: 'settings',
      shiftStart: data.shiftStart || '09:30',
      shiftEnd: data.shiftEnd || '18:30',
      graceMinutes: data.graceMinutes !== undefined ? data.graceMinutes : 15,
      breakMinutes: data.breakMinutes !== undefined ? data.breakMinutes : 0,
      weeklyOffs: data.weeklyOffs !== undefined ? String(data.weeklyOffs) : '0',
    }, {
      headers: { 'Content-Type': 'application/json' },
    });
    clearApiCache('/attendance/config');
    return response.data;
  } catch (error) {
    const message = axios.isAxiosError(error)
      ? error.response?.data?.message
      : error instanceof Error
        ? error.message
        : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Attendance settings could not be saved.');
  }
}

async function getWeekendRules() {
  try {
    return await deduplicatedGet('/attendance/config', { params: { type: 'weekend-rules' } });
  } catch (error) {
    const message = axios.isAxiosError(error)
      ? error.response?.data?.message
      : error instanceof Error
        ? error.message
        : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Weekend rules could not be loaded.');
  }
}

async function saveWeekendRules(data: { weekendDays: number[]; saturdayRule: string }) {
  try {
    const response = await http.patch('/attendance/config', {
      type: 'weekend-rules',
      weekendDays: data.weekendDays,
      saturdayRule: data.saturdayRule,
    }, {
      headers: { 'Content-Type': 'application/json' },
    });
    clearApiCache('/attendance/config');
    return response.data;
  } catch (error) {
    const message = axios.isAxiosError(error)
      ? error.response?.data?.message
      : error instanceof Error
        ? error.message
        : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Weekend rules could not be saved.');
  }
}

// 24. GET /attendance/holidays (List holidays)
async function listHolidays(params?: { search?: string }) {
  try {
    const query = params?.search?.trim() ? { search: params.search.trim() } : undefined;
    const data = await deduplicatedGet('/attendance/holidays', query ? { params: query } : undefined);
    const rawList = Array.isArray(data)
      ? data
      : Array.isArray(data?.holidays)
        ? data.holidays
        : Array.isArray(data?.data)
          ? data.data
          : [];
    return rawList.map(backendHolidayToFrontend);
  } catch (error) {
    const message = axios.isAxiosError(error)
      ? error.response?.data?.message
      : error instanceof Error
        ? error.message
        : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Holidays could not be loaded.');
  }
}

function backendHolidayToFrontend(h: any) {
  if (!h) return h;
  const d = h.date ? new Date(h.date) : new Date();
  const dayOfWeek = isNaN(d.getTime()) ? '' : d.toLocaleDateString('en-US', { weekday: 'long' });
  const formattedDate = isNaN(d.getTime()) ? (h.date || '') : d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
  return {
    id: h.id || `hol-${Date.now()}`,
    name: h.name || 'Holiday',
    date: h.date || '',
    formattedDate: formattedDate,
    day: dayOfWeek,
    dayOfWeek: dayOfWeek,
    type: h.type || 'Company Holiday',
    description: h.description || h.name || 'Official holiday',
    companyId: h.companyId || '',
    createdAt: h.createdAt || '',
  };
}

// 25. POST /attendance/holidays (Add holiday)
async function addHoliday(data: { date: string; name: string; type?: string; description?: string }) {
  try {
    const response = await http.post('/attendance/holidays', {
      date: data.date,
      name: data.name,
    }, {
      headers: { 'Content-Type': 'application/json' },
    });
    clearApiCache('/attendance/holidays');
    const result = response.data;
    return backendHolidayToFrontend(result?.holiday || result?.data || result);
  } catch (error) {
    const message = axios.isAxiosError(error)
      ? error.response?.data?.message
      : error instanceof Error
        ? error.message
        : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Holiday could not be added.');
  }
}

// 26. DELETE /attendance/holidays/:holidayId (Delete holiday)
async function deleteHoliday(holidayId: string) {
  try {
    const response = await http.delete(`/attendance/holidays/${holidayId}`);
    clearApiCache('/attendance/holidays');
    return response.data;
  } catch (error) {
    const message = axios.isAxiosError(error)
      ? error.response?.data?.message
      : error instanceof Error
        ? error.message
        : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Holiday could not be deleted.');
  }
}

export interface CalendarEventItem {
  id: string;
  companyId: string;
  date: string;
  title: string;
  category: string;
  description: string | null;
  source: 'custom' | 'birthday';
  employeeId: string | null;
  createdAt: string;
}

async function getCalendarEvents(year?: number): Promise<CalendarEventItem[]> {
  try {
    const data = await deduplicatedGet('/attendance/events', year ? { params: { year } } : undefined);
    const list = Array.isArray(data) ? data : Array.isArray(data?.data) ? data.data : [];
    return list;
  } catch {
    return [];
  }
}

async function createCalendarEvent(data: { date: string; title: string; category?: string; description?: string }) {
  try {
    const response = await http.post('/attendance/events', data, {
      headers: { 'Content-Type': 'application/json' },
    });
    clearApiCache('/attendance/events');
    return response.data?.event || response.data;
  } catch (error) {
    const message = axios.isAxiosError(error)
      ? error.response?.data?.message
      : error instanceof Error
        ? error.message
        : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Event could not be added.');
  }
}

async function deleteCalendarEvent(eventId: string) {
  try {
    const response = await http.delete(`/attendance/events/${eventId}`);
    clearApiCache('/attendance/events');
    return response.data;
  } catch (error) {
    const message = axios.isAxiosError(error)
      ? error.response?.data?.message
      : error instanceof Error
        ? error.message
        : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Event could not be deleted.');
  }
}

// Helper to normalize attendance records
function readSessionProfileFallback(): {
  id: string;
  companyId: string;
  name: string;
  avatarUrl: string;
} {
  if (typeof window === 'undefined') return { id: '', companyId: '', name: '', avatarUrl: '' };
  try {
    const raw = sessionStorage.getItem('hrms_auth_user_full') || getCookie('hrms_auth_user');
    if (!raw) return { id: '', companyId: '', name: '', avatarUrl: '' };
    const u = JSON.parse(raw);
    const fullName = `${u?.firstName || ''} ${u?.lastName || ''}`.trim();
    return {
      id: String(u?.id || ''),
      companyId: String(u?.companyId || ''),
      name: fullName,
      avatarUrl: String(u?.avatarUrl || ''),
    };
  } catch {
    return { id: '', companyId: '', name: '', avatarUrl: '' };
  }
}

function backendAttendanceToFrontend(
  a: any,
  rootEmployee?: { id?: string; name?: string; avatarUrl?: string | null },
): AttendanceRecord {
  if (!a) return a;
  const sessionUser =
    !rootEmployee && (!a.userName || !a.userId || !a.companyId)
      ? readSessionProfileFallback()
      : { id: '', companyId: '', name: '', avatarUrl: '' };
  const userName =
    rootEmployee?.name ||
    a.userName ||
    (a.user ? `${a.user.firstName || ''} ${a.user.lastName || ''}`.trim() : '') ||
    a.employeeName ||
    sessionUser.name ||
    'Staff Member';
  const punches = Array.isArray(a.punches) ? a.punches : [];
  let checkIn = a.checkInTime || a.checkIn || '';
  let checkOut = a.checkOutTime || a.checkOut || '';

  if (!checkIn && !checkOut) {
    if (punches.length > 0) {
      const inPunch = punches.find((p: any) => p.type === 'IN');
      const outPunch = [...punches].reverse().find((p: any) => p.type === 'OUT');
      if (inPunch && inPunch.punchedAt) {
        checkIn = new Date(inPunch.punchedAt).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true });
      }
      if (outPunch && outPunch.punchedAt) {
        checkOut = new Date(outPunch.punchedAt).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true });
      }
    } else {
      const rawIn = a.checkInAt || a.startTime;
      const rawOut = a.checkOutAt || a.endTime;
      if (rawIn) checkIn = new Date(rawIn).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true });
      if (rawOut) checkOut = new Date(rawOut).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true });
    }
  }

  let status: 'Present' | 'Absent' | 'Late' | 'Half Day' | 'On Leave' = 'Present';
  const rawStatus = (a.status || '').toLowerCase();
  if (rawStatus.includes('absent')) status = 'Absent';
  else if (rawStatus.includes('late')) status = 'Late';
  else if (rawStatus.includes('half')) status = 'Half Day';
  else if (rawStatus.includes('leave')) status = 'On Leave';
  else status = 'Present';

  const lastPunchType = punches.length > 0 ? String(punches[punches.length - 1]?.type || '').toUpperCase() : '';
  const isOnBreak = a.attendanceState === 'ON_BREAK' || Boolean(a.isOnBreak) || lastPunchType === 'BREAK' || lastPunchType === 'BREAK_START';
  const isCompleted = a.attendanceState === 'CLOCKED_OUT' || Boolean(a.isCompleted || checkOut) || lastPunchType === 'OUT';

  const punchPhoto = punches.find((p: any) => p?.photoUrl || p?.avatarUrl);
  return {
    id: a.id || `att-${Date.now()}`,
    companyId: a.companyId || sessionUser.companyId || '',
    employeeId: rootEmployee?.id || a.userId || a.employeeId || '',
    userId: rootEmployee?.id || a.userId || a.employeeId || '',
    employeeName: userName,
    avatarUrl:
      rootEmployee?.avatarUrl ||
      a.avatarUrl ||
      a.photoUrl ||
      a.avatar ||
      a.profilePic ||
      a.profilePicture ||
      a.user?.avatarUrl ||
      a.user?.photoUrl ||
      a.user?.avatar ||
      a.user?.profilePic ||
      a.user?.profilePicture ||
      a.employee?.avatarUrl ||
      a.employee?.photoUrl ||
      a.employee?.avatar ||
      punchPhoto?.photoUrl ||
      punchPhoto?.avatarUrl ||
      sessionUser.avatarUrl ||
      '',
    employeeCode: a.employeeCode || (a.user?.employeeCode) || 'EMP',
    departmentName: a.departmentName || (a.user?.departmentName) || 'General',
    date: (() => {
      const raw = a.workDate || a.date || a.attendanceDate || a.startTime || a.createdAt || '';
      if (!raw) return new Date().toISOString().split('T')[0];
      if (typeof raw === 'string' && raw.includes('T')) {
        const parsed = new Date(raw);
        if (!isNaN(parsed.getTime())) {
          return `${parsed.getFullYear()}-${String(parsed.getMonth() + 1).padStart(2, '0')}-${String(parsed.getDate()).padStart(2, '0')}`;
        }
        return raw.split('T')[0];
      }
      return String(raw).slice(0, 10);
    })(),
    checkIn: checkIn && checkIn !== '--:--' ? checkIn : undefined,
    checkOut: checkOut && checkOut !== '--:--' ? checkOut : undefined,
    checkInTime: a.checkInTime ?? (checkIn && checkIn !== '--:--' ? checkIn : null),
    checkOutTime: a.checkOutTime ?? (checkOut && checkOut !== '--:--' ? checkOut : null),
    isOnBreak,
    isCompleted,
    breakDurationMinutes: a.breakDurationMinutes || a.breakMinutes || 0,
    breakSeconds: typeof a.breakSecondsAtServerTime === 'number' ? a.breakSecondsAtServerTime : Number(a.breakSeconds || 0),
    activeSeconds: typeof a.workedSecondsAtServerTime === 'number' ? a.workedSecondsAtServerTime : Number(a.activeSeconds || 0),
    workedSecondsAtServerTime: typeof a.workedSecondsAtServerTime === 'number' ? a.workedSecondsAtServerTime : undefined,
    breakSecondsAtServerTime: typeof a.breakSecondsAtServerTime === 'number' ? a.breakSecondsAtServerTime : undefined,
    attendanceState: a.attendanceState || undefined,
    stateVersion: typeof a.stateVersion === 'number' ? a.stateVersion : undefined,
    workingHours: typeof a.workingHours === 'number' ? a.workingHours : (typeof a.workHours === 'number' ? a.workHours : (typeof a.workedSecondsAtServerTime === 'number' ? Math.round((a.workedSecondsAtServerTime / 3600) * 100) / 100 : (a.totalMinutes ? Math.round((Number(a.totalMinutes) / 60) * 100) / 100 : 0))),
    formattedWorkingHours: typeof a.workingHours === 'string' ? a.workingHours : undefined,
    breakHours: typeof a.breakHours === 'string' ? a.breakHours : undefined,
    lateHours: typeof a.lateHours === 'string' ? a.lateHours : undefined,
    overtimeHours: typeof a.overtimeHours === 'number' ? a.overtimeHours : 0,
    formattedOvertimeHours: typeof a.overtimeHours === 'string' ? a.overtimeHours : undefined,
    status: status,
    isWFH: Boolean(a.isWFH) || String(a.workMode || '').toLowerCase().includes('home'),
    remarks: a.note || a.remarks || '',
    createdAt: a.createdAt || new Date().toISOString(),
    punches,
    checkInAt: a.checkInAt || null,
    checkOutAt: a.checkOutAt || null,
    totalMinutes: Number(a.totalMinutes || 0),
    totalHours: a.totalHours || '',
    lateMinutes: Number(a.lateMinutes || 0),
    earlyMinutes: Number(a.earlyMinutes || 0),
    missingPunch: Boolean(a.missingPunch),
  };
}

// 27. GET /attendance (List attendance)
async function listAttendance(params?: {
  page?: number;
  limit?: number;
  date?: string;
  startDate?: string;
  endDate?: string;
  month?: number | string;
  year?: number | string;
  userId?: string;
  employeeId?: string;
  search?: string;
}) {
  try {
    const targetEmployeeId = params?.employeeId || params?.userId;
    if (isAttendanceSocketConnected() && !params?.search) {
      try {
        return await emitAttendanceSocket('attendance_list', {
          page: params?.page,
          limit: params?.limit,
          date: params?.date,
          startDate: params?.startDate,
          endDate: params?.endDate,
          month: params?.month,
          year: params?.year,
          employeeId: targetEmployeeId,
          all: params?.date === 'all',
        });
      } catch (socketErr) {
        if ((socketErr as Error & { status?: number })?.status === 403) throw socketErr;
      }
    }
    return await deduplicatedGet('/attendance', {
      params: {
        ...params,
        ...(targetEmployeeId ? { employeeId: targetEmployeeId } : {}),
      },
    });
  } catch (error) {
    const message = axios.isAxiosError(error)
      ? error.response?.data?.message
      : error instanceof Error
        ? error.message
        : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Attendance records could not be loaded.');
  }
}

// 28. GET /attendance/:attendanceId (Get attendance)
async function getAttendanceRecord(attendanceId: string) {
  try {
    if (isAttendanceSocketConnected()) {
      try {
        return await emitAttendanceSocket('attendance_details', { id: attendanceId, attendanceId });
      } catch (socketErr) {
        if ((socketErr as Error & { status?: number })?.status === 403) throw socketErr;
      }
    }
    return await deduplicatedGet(`/attendance/${attendanceId}`);
  } catch (error) {
    const message = axios.isAxiosError(error)
      ? error.response?.data?.message
      : error instanceof Error
        ? error.message
        : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Attendance record could not be loaded.');
  }
}

// 29. PUT /attendance/:attendanceId (Update attendance)
async function updateAttendance(attendanceId: string, data: { status?: string; workMode?: string; note?: string }) {
  try {
    const response = await http.patch(`/attendance/${attendanceId}`, data, {
      headers: { 'Content-Type': 'application/json' },
    });
    clearApiCache('/attendance');
    return response.data;
  } catch (error) {
    const message = axios.isAxiosError(error)
      ? error.response?.data?.message
      : error instanceof Error
        ? error.message
        : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Attendance record could not be updated.');
  }
}

// 30. PATCH /attendance/:attendanceId/correction (Correct attendance)
async function correctAttendance(attendanceId: string, data: {
  reason: string;
  status?: string;
  workMode?: string;
  note?: string;
  punches?: Array<{ type: string; punchedAt: string }>;
}) {
  try {
    const response = await http.patch(`/attendance/${attendanceId}/correction`, data, {
      headers: { 'Content-Type': 'application/json' },
    });
    clearApiCache('/attendance');
    clearApiCache('/dashboard');
    return response.data;
  } catch (error) {
    const message = axios.isAxiosError(error)
      ? error.response?.data?.message
      : error instanceof Error
        ? error.message
        : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Attendance correction could not be submitted.');
  }
}

// 30b. DELETE /attendance/:attendanceId (Temporary delete clock-in log)
async function deleteAttendance(attendanceId: string) {
  try {
    const response = await http.delete(`/attendance/${attendanceId}`);
    clearApiCache('/attendance');
    clearApiCache('/dashboard');
    return response.data;
  } catch (error) {
    const message = axios.isAxiosError(error)
      ? error.response?.data?.message
      : error instanceof Error
        ? error.message
        : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Attendance log could not be deleted.');
  }
}

/* ==========================================================================
   MODULE 5: LEAVE TYPES (4 ENDPOINTS)
   ========================================================================== */

function backendLeaveTypeToFrontend(lt: any) {
  if (!lt) return lt;
  const days = lt.daysPerYear !== undefined
    ? Number(lt.daysPerYear)
    : (lt.daysAllowed !== undefined
      ? Number(lt.daysAllowed)
      : (lt.quota !== undefined
        ? Number(lt.quota)
        : (lt.days !== undefined ? Number(lt.days) : 0)));

  const rawId = lt.id || lt._id || lt.slug || lt.leaveTypeId || lt.key || lt.code || '';

  const rawUsed = lt.usedDays !== undefined
    ? Number(lt.usedDays)
    : (lt.used !== undefined ? Number(lt.used) : undefined);

  const rawRemaining = lt.remainingDays !== undefined
    ? Number(lt.remainingDays)
    : (lt.remaining !== undefined
      ? Number(lt.remaining)
      : (lt.available !== undefined ? Number(lt.available) : undefined));

  const rawApplyType = String(lt.applyType || lt.applyMode || 'both').toLowerCase();
  const applyType: 'pre' | 'post' | 'both' =
    rawApplyType === 'pre' || rawApplyType === 'post' ? rawApplyType : 'both';
  const rawApplyDays =
    lt.applyDays !== undefined
      ? Number(lt.applyDays)
      : lt.preApplyDays !== undefined
        ? Number(lt.preApplyDays)
        : lt.postApplyDays !== undefined
          ? Number(lt.postApplyDays)
          : 0;

  return {
    id: rawId || `lt-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    _id: lt._id || rawId,
    slug: lt.slug || (typeof lt.id === 'string' && !lt.id.startsWith('lt-') ? lt.id : ''),
    name: lt.name || lt.title || lt.leaveType || '',
    daysPerYear: days,
    daysAllowed: days,
    preDays: lt.preDays !== undefined && lt.preDays !== null && lt.preDays !== '' ? Number(lt.preDays) : null,
    postDays: lt.postDays !== undefined && lt.postDays !== null && lt.postDays !== '' ? Number(lt.postDays) : null,
    companyId: lt.companyId || '',
    createdAt: lt.createdAt || '',
    code: lt.code || '',
    color: lt.color || '',
    isPaid: lt.isPaid !== undefined ? Boolean(lt.isPaid) : true,
    usedDays: rawUsed !== undefined && !isNaN(rawUsed) ? rawUsed : undefined,
    remainingDays: rawRemaining !== undefined && !isNaN(rawRemaining) ? rawRemaining : undefined,
  };
}

type LeaveTypeWriteInput = {
  name: string;
  daysPerYear?: number;
  preDays?: number | null;
  postDays?: number | null;
  code?: string | null;
  description?: string | null;
  color?: string | null;
  isPaid?: boolean;
  paidPercentage?: number;
  maxEntitlement?: number | null;
  allowHalfDay?: boolean;
  requiresDocument?: boolean;
  requiresApproval?: boolean;
  eligibility?: Record<string, unknown> | null;
  isActive?: boolean;
};

function buildLeaveTypePayload(
  dataOrName: LeaveTypeWriteInput | string,
  maybeDays?: number,
) {
  let name = '';
  let daysPerYear: number | undefined = undefined;
  let preDays: number | null | undefined = undefined;
  let postDays: number | null | undefined = undefined;

  if (typeof dataOrName === 'string') {
    name = dataOrName;
    if (maybeDays !== undefined) daysPerYear = Number(maybeDays);
  } else if (dataOrName && typeof dataOrName === 'object') {
    name = dataOrName.name;
    if (dataOrName.daysPerYear !== undefined) {
      daysPerYear = Number(dataOrName.daysPerYear);
    } else if (maybeDays !== undefined) {
      daysPerYear = Number(maybeDays);
    }
    if ('preDays' in dataOrName) preDays = dataOrName.preDays;
    if ('postDays' in dataOrName) postDays = dataOrName.postDays;
  }

  if (!name || !name.trim()) {
    throw new Error('Leave type name is required.');
  }

  const payload: Record<string, unknown> = { name: name.trim() };
  if (daysPerYear !== undefined && !isNaN(daysPerYear)) {
    payload.daysPerYear = daysPerYear;
  }
  if (preDays !== undefined && preDays !== null && !isNaN(Number(preDays))) {
    payload.preDays = Number(preDays);
  }
  if (postDays !== undefined && postDays !== null && !isNaN(Number(postDays))) {
    payload.postDays = Number(postDays);
  }

  if (typeof dataOrName === 'object' && dataOrName) {
    const optionalKeys = [
      'code',
      'description',
      'color',
      'isPaid',
      'paidPercentage',
      'maxEntitlement',
      'allowHalfDay',
      'requiresDocument',
      'requiresApproval',
      'eligibility',
      'isActive',
    ] as const;
    for (const key of optionalKeys) {
      if (key in dataOrName && dataOrName[key] !== undefined) {
        payload[key] = dataOrName[key];
      }
    }
  }

  return payload;
}

// 31. POST /leave-types (Create leave type - Admin/HR only)
async function createLeaveType(
  dataOrName: LeaveTypeWriteInput | string,
  maybeDays?: number,
) {
  const payload = buildLeaveTypePayload(dataOrName, maybeDays);

  try {
    const response = await http.post(
      '/leave-types',
      payload,
      {
        headers: {
          'Content-Type': 'application/json',
        },
      }
    );
    clearApiCache('/leave-types');
    const res = response.data;
    return backendLeaveTypeToFrontend(res?.leaveType || res?.data || res);
  } catch (error) {
    const message = axios.isAxiosError(error) ? (error.response?.data?.message || error.response?.data?.error) : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Leave type could not be created.');
  }
}

// 32. GET /leave-types (List leave types - Admin/HR/Employee)
async function listLeaveTypes(params?: { companyId?: string }) {
  try {
    let data: any;
    if (params?.companyId) {
      try {
        data = await deduplicatedGet('/leave-types', { params: { companyId: params.companyId } });
      } catch (_) { }
    }
    if (!data || (Array.isArray(data) && data.length === 0) || (data?.data && Array.isArray(data.data) && data.data.length === 0)) {
      try {
        const fallbackData = await deduplicatedGet('/leave-types');
        if (
          fallbackData &&
          ((Array.isArray(fallbackData) && fallbackData.length > 0) ||
            (Array.isArray(fallbackData?.data) && fallbackData.data.length > 0) ||
            (Array.isArray(fallbackData?.leaveTypes) && fallbackData.leaveTypes.length > 0))
        ) {
          data = fallbackData;
        } else if (!data) {
          data = fallbackData;
        }
      } catch (_) { }
    }
    const rawList = Array.isArray(data)
      ? data
      : Array.isArray(data?.leaveTypes)
        ? data.leaveTypes
        : Array.isArray(data?.data)
          ? data.data
          : Array.isArray(data?.items)
            ? data.items
            : [];
    return rawList.map(backendLeaveTypeToFrontend);
  } catch (error) {
    console.error('Failed to list leave types:', error);
    return [];
  }
}

// 33. PATCH / PUT /leave-types/:leaveTypeId (Edit leave type - Admin/HR)
async function updateLeaveType(
  leaveTypeId: string,
  dataOrName: LeaveTypeWriteInput | string,
  maybeDays?: number,
) {
  const payload = buildLeaveTypePayload(dataOrName, maybeDays);

  try {
    let response;
    try {
      response = await http.patch(
        `/leave-types/${leaveTypeId}`,
        payload,
        {
          headers: { 'Content-Type': 'application/json' },
        }
      );
    } catch (patchErr: any) {
      if (patchErr?.response?.status === 404 || patchErr?.response?.status === 405) {
        response = await http.put(
          `/leave-types/${leaveTypeId}`,
          payload,
          {
            headers: { 'Content-Type': 'application/json' },
          }
        );
      } else {
        throw patchErr;
      }
    }
    clearApiCache('/leave-types');
    const res = response.data;
    return backendLeaveTypeToFrontend(res?.leaveType || res?.data || res);
  } catch (error) {
    const message = axios.isAxiosError(error) ? (error.response?.data?.message || error.response?.data?.error) : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Leave type could not be updated.');
  }
}

// 34. DELETE /leave-types/:leaveTypeId (Delete leave type - Admin/HR)
async function deleteLeaveType(leaveTypeId: string | { id?: string; _id?: string; slug?: string; code?: string }) {
  const targetId = typeof leaveTypeId === 'object' && leaveTypeId !== null
    ? (leaveTypeId.slug || leaveTypeId.id || leaveTypeId._id || leaveTypeId.code || '')
    : String(leaveTypeId || '').trim();

  if (!targetId) {
    throw new Error('Leave type ID is required.');
  }

  try {
    const response = await http.delete(`/leave-types/${encodeURIComponent(targetId)}`);
    clearApiCache('/leave-types');
    return response.data;
  } catch (error) {
    // If targetId failed and an alternative identifier is present, try fallback
    if (axios.isAxiosError(error) && (error.response?.status === 404 || error.response?.status === 400) && typeof leaveTypeId === 'object') {
      const altId = leaveTypeId.id || leaveTypeId._id || leaveTypeId.slug || leaveTypeId.code;
      if (altId && altId !== targetId) {
        try {
          const altResponse = await http.delete(`/leave-types/${encodeURIComponent(altId)}`);
          clearApiCache('/leave-types');
          return altResponse.data;
        } catch (_) { }
      }
    }
    const message = axios.isAxiosError(error) ? (error.response?.data?.message || error.response?.data?.error) : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Leave type could not be deleted.');
  }
}

/* ==========================================================================
   MODULE 6: LEAVES (5 ENDPOINTS)
   ========================================================================== */

function backendLeaveToFrontend(l: any): LeaveRequest {
  if (!l) return l;
  const hasEmployeeObj = Boolean(l.employee && typeof l.employee === 'object');
  const sessionFallback =
    !hasEmployeeObj && !l.userId && !l.userName
      ? readSessionProfileFallback()
      : { id: '', companyId: '', name: '', avatarUrl: '' };
  const userName =
    l.employee?.name ||
    l.userName ||
    (l.user ? `${l.user.firstName || ''} ${l.user.lastName || ''}`.trim() : '') ||
    l.employeeName ||
    sessionFallback.name ||
    'Staff Member';
  const daysList: Array<{ date: string; portion?: string }> = Array.isArray(l.days) ? l.days : [];
  let startDate = l.startDate || '';
  let endDate = l.endDate || '';
  let daysCount = typeof l.daysCount === 'number' ? l.daysCount : (daysList.length > 0 ? daysList.length : 1);

  const dayBreakdown: LeaveDayBreakdown[] = daysList.map((d: any) => {
    const portion = d.portion || (d.isHalfDay ? (d.halfDaySession || 'First Half') : 'Full Day');
    const pLower = String(portion).toLowerCase();
    const isFirstHalf = pLower.includes('first') || portion === 'SESSION_1' || portion === 'FIRST_HALF';
    const isSecondHalf = pLower.includes('second') || portion === 'SESSION_2' || portion === 'SECOND_HALF';
    const isHalf = isFirstHalf || isSecondHalf || pLower.includes('half');
    const session: LeaveDaySession = isFirstHalf ? 'FIRST_HALF' : isSecondHalf ? 'SECOND_HALF' : 'FULL_DAY';
    return {
      date: d.date,
      session,
      duration: isHalf ? 0.5 : 1,
    };
  });

  if (daysList.length > 0) {
    const dates = daysList.map((d: any) => d.date).filter(Boolean).sort();
    if (!startDate && dates.length > 0) startDate = dates[0];
    if (!endDate && dates.length > 0) endDate = dates[dates.length - 1];
    const computedCount = dayBreakdown.reduce((sum, item) => sum + item.duration, 0);
    if (computedCount > 0) daysCount = computedCount;
  }

  const hasHalfDays = dayBreakdown.some((d) => d.session !== 'FULL_DAY') || Boolean(l.isHalfDay);
  const nonFullSession = dayBreakdown.find((d) => d.session !== 'FULL_DAY')?.session;
  const firstHalfSession: 'FIRST_HALF' | 'SECOND_HALF' =
    nonFullSession === 'SECOND_HALF'
      ? 'SECOND_HALF'
      : nonFullSession === 'FIRST_HALF'
        ? 'FIRST_HALF'
        : l.halfDaySession === 'SECOND_HALF'
          ? 'SECOND_HALF'
          : 'FIRST_HALF';

  let status: 'Pending' | 'Approved' | 'Rejected' | 'Cancelled' = 'Pending';
  const rawStatus = (l.status || '').toUpperCase();
  if (rawStatus === 'ACCEPTED' || rawStatus === 'APPROVED') status = 'Approved';
  else if (rawStatus === 'REJECTED') status = 'Rejected';
  else if (rawStatus === 'CANCELLED' || rawStatus === 'CANCELED' || rawStatus === 'CANCEL') status = 'Cancelled';
  else status = 'Pending';

  const adminResponse =
    l.response ||
    l.adminResponse ||
    l.comments ||
    l.rejectionReason ||
    l.rejectionRemarks ||
    l.approvalRemarks ||
    l.remarks ||
    '';

  const approversList = Array.isArray(l.approvers)
    ? l.approvers.map((a: any) => ({
      approverId: String(a.approverId || ''),
      approverName: a.approverName || null,
      approverRole: a.approverRole || null,
      status: (a.status === 'Approved' || a.status === 'Rejected' ? a.status : 'Pending') as 'Pending' | 'Approved' | 'Rejected',
      response: a.response || null,
      reviewedAt: a.reviewedAt || null,
    }))
    : [];
  const primaryApprover = l.assignedTo
    ? approversList.find((a: any) => a.approverId === String(l.assignedTo))
    : approversList[0];

  return {
    id: l.id || `leave-${Date.now()}`,
    employeeId: l.employee?.id || l.userId || l.employeeId || sessionFallback.id || '',
    employeeName: userName,
    employeeAvatar: l.employee?.avatarUrl || l.avatarUrl || l.user?.avatarUrl || sessionFallback.avatarUrl || undefined,
    departmentName: l.departmentName || (l.user?.departmentName) || 'General',
    leaveType: l.leaveType || 'Casual Leave',
    startDate: startDate || new Date().toISOString().split('T')[0],
    endDate: endDate || startDate || new Date().toISOString().split('T')[0],
    daysCount: Number(daysCount.toFixed(2)),
    isHalfDay: hasHalfDays,
    halfDaySession: hasHalfDays ? firstHalfSession : undefined,
    dayBreakdown: dayBreakdown.length > 0 ? dayBreakdown : undefined,
    days: daysList,
    reason: l.reason || '',
    status: status,
    appliedDate: l.appliedDate || (l.createdAt ? new Date(l.createdAt).toISOString().split('T')[0] : new Date().toISOString().split('T')[0]),
    assignedTo: l.assignedTo || null,
    assignedToName: l.assignedToName || primaryApprover?.approverName || null,
    assignedToRole: l.assignedToRole || primaryApprover?.approverRole || null,
    approvers: approversList,
    reviewedBy: l.reviewer?.id || l.reviewedBy || null,
    reviewedByName: l.reviewer?.name || l.reviewedByName || null,
    reviewedByRole: l.reviewer?.role || l.reviewedByRole || null,
    comments: adminResponse,
    response: adminResponse,
  };
}

// 35. POST /leaves (Apply leave)
export interface ApplyLeaveInput {
  userId?: string;
  assignedTo?: string;
  assignedToIds?: string[];
  leaveType: string;
  reason: string;
  days?: Array<{ date: string; portion: string }>;
  startDate?: string;
  endDate?: string;
  isHalfDay?: boolean;
  halfDaySession?: string;
  dayBreakdown?: Array<{ date: string; session: string; duration?: number }>;
}

async function applyLeave(data: ApplyLeaveInput) {
  try {
    let daysArray = data.days;
    if (!daysArray || daysArray.length === 0) {
      if (Array.isArray(data.dayBreakdown) && data.dayBreakdown.length > 0) {
        daysArray = data.dayBreakdown.map((d) => {
          const s = String(d.session || '').toUpperCase();
          const isFirst = s === 'FIRST_HALF' || s === 'SESSION_1' || s.includes('FIRST');
          const isSecond = s === 'SECOND_HALF' || s === 'SESSION_2' || s.includes('SECOND');
          const portion = isFirst ? 'First Half' : isSecond ? 'Second Half' : 'Full Day';
          return {
            date: d.date,
            portion,
          };
        });
      } else if (data.startDate && data.endDate) {
        const start = new Date(data.startDate);
        const end = new Date(data.endDate);
        daysArray = [];
        for (let dt = new Date(start); dt <= end; dt.setDate(dt.getDate() + 1)) {
          const dateStr = dt.toISOString().split('T')[0];
          let portion = 'Full Day';
          if (data.isHalfDay) {
            portion = data.halfDaySession === 'SECOND_HALF' ? 'Second Half' : 'First Half';
          }
          daysArray.push({
            date: dateStr,
            portion,
          });
        }
      } else if (data.startDate) {
        let portion = 'Full Day';
        if (data.isHalfDay) {
          portion = data.halfDaySession === 'SECOND_HALF' ? 'Second Half' : 'First Half';
        }
        daysArray = [{ date: data.startDate, portion }];
      } else {
        daysArray = [];
      }
    }

    const assignedToIds = Array.isArray(data.assignedToIds)
      ? Array.from(new Set(data.assignedToIds.map((id) => String(id || '').trim()).filter(Boolean)))
      : data.assignedTo
        ? [data.assignedTo]
        : [];
    const payload = {
      userId: data.userId || undefined,
      assignedTo: assignedToIds[0] || undefined,
      assignedToIds: assignedToIds.length ? assignedToIds : undefined,
      leaveType: data.leaveType,
      reason: data.reason,
      days: daysArray,
    };

    const response = await http.post('/apply-leave', payload, {
      headers: { 'Content-Type': 'application/json' },
    });
    clearApiCache('/apply-leave');
    clearApiCache('/dashboard');
    return response.data;
  } catch (error) {
    const message = axios.isAxiosError(error)
      ? error.response?.data?.message
      : error instanceof Error
        ? error.message
        : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Leave application failed.');
  }
}

// 36b. GET /leaves/approvers (List Team Leaders / Approvers / Employees)
type LeaveApproverOption = {
  id: string;
  firstName: string;
  lastName: string;
  fullName: string;
  role: string;
  avatarUrl: string | null;
  isMyTeamLeader: boolean;
};

async function listLeaveApprovers(): Promise<LeaveApproverOption[]> {
  try {
    const data = await deduplicatedGet('/apply-leave', { params: { type: 'approvers' } });
    if (Array.isArray(data)) return data;
    return Array.isArray(data?.data) ? data.data : [];
  } catch {
    return [];
  }
}

async function listLeaveApproversPaginated(params?: {
  page?: number;
  limit?: number;
  search?: string;
}): Promise<{
  approvers: LeaveApproverOption[];
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}> {
  const page = Math.max(1, params?.page || 1);
  const limit = Math.max(1, params?.limit || 10);
  try {
    const res = await deduplicatedGet('/apply-leave', {
      params: {
        type: 'approvers',
        page,
        limit,
        ...(params?.search?.trim() ? { search: params.search.trim() } : {}),
      },
    });
    if (Array.isArray(res)) {
      return { approvers: res, page: 1, limit: res.length || limit, total: res.length, totalPages: 1 };
    }
    const list = Array.isArray(res?.data) ? res.data : [];
    const total = Number(res?.total ?? list.length);
    const totalPages = Math.max(1, Number(res?.totalPages ?? Math.ceil(total / limit)));
    return { approvers: list, page: Number(res?.page ?? page), limit: Number(res?.limit ?? limit), total, totalPages };
  } catch {
    return { approvers: [], page, limit, total: 0, totalPages: 1 };
  }
}

// 36. GET /leaves (List leave)
async function listLeaves(params?: { page?: number; limit?: number; userId?: string; status?: string; year?: number | string; month?: number | string; search?: string }) {
  try {
    const data = await deduplicatedGet('/apply-leave', { params });
    const rawList = Array.isArray(data)
      ? data
      : Array.isArray(data?.leaves)
        ? data.leaves
        : Array.isArray(data?.data)
          ? data.data
          : Array.isArray(data?.items)
            ? data.items
            : Array.isArray(data?.records)
              ? data.records
              : [];
    return rawList.map(backendLeaveToFrontend);
  } catch {
    return [];
  }
}

// 37. GET /leaves/:leaveId (Get leave)
async function getLeave(leaveId: string) {
  try {
    const res = await deduplicatedGet(`/apply-leave/${leaveId}`);
    return backendLeaveToFrontend(res);
  } catch (error) {
    const message = axios.isAxiosError(error)
      ? error.response?.data?.message
      : error instanceof Error
        ? error.message
        : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Leave details could not be loaded.');
  }
}

// 38. POST /leaves/:leaveId/accept (Accept leave)
async function acceptLeave(leaveId: string, responseText?: string, ...rest: any[]) {
  try {
    const finalResponse =
      rest.length > 0 && typeof rest[rest.length - 1] === 'string'
        ? rest[rest.length - 1]
        : typeof responseText === 'string' && responseText.trim().length > 0
          ? responseText.trim()
          : 'Accepted. Take care.';

    const response = await http.post(`/apply-leave/${leaveId}/action`, {
      type: 'accept',
      response: finalResponse,
    }, {
      headers: { 'Content-Type': 'application/json' },
    });
    clearApiCache('/apply-leave');
    clearApiCache('/leave-management');
    clearApiCache('/dashboard');
    return response.data;
  } catch (error) {
    const message = axios.isAxiosError(error)
      ? error.response?.data?.message
      : error instanceof Error
        ? error.message
        : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Failed to accept leave.');
  }
}

// 39b. POST /leaves/:leaveId/cancel (Cancel own leave)
async function cancelLeave(leaveId: string, reason: string) {
  try {
    const response = await http.post(`/apply-leave/${leaveId}/action`, { type: 'cancel', reason }, {
      headers: { 'Content-Type': 'application/json' },
    });
    clearApiCache('/apply-leave');
    clearApiCache('/leave-management');
    clearApiCache('/dashboard');
    return response.data;
  } catch (error) {
    const message = axios.isAxiosError(error)
      ? error.response?.data?.message
      : error instanceof Error
        ? error.message
        : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Failed to cancel leave.');
  }
}

// 39. POST /leaves/:leaveId/reject (Reject leave)
async function rejectLeave(leaveId: string, responseText?: string, ...rest: any[]) {
  try {
    const finalResponse =
      rest.length > 0 && typeof rest[rest.length - 1] === 'string'
        ? rest[rest.length - 1]
        : typeof responseText === 'string' && responseText.trim().length > 0
          ? responseText.trim()
          : 'Rejected.';

    const response = await http.post(`/apply-leave/${leaveId}/action`, {
      type: 'reject',
      response: finalResponse,
    }, {
      headers: { 'Content-Type': 'application/json' },
    });
    clearApiCache('/apply-leave');
    clearApiCache('/leave-management');
    clearApiCache('/dashboard');
    return response.data;
  } catch (error) {
    const message = axios.isAxiosError(error)
      ? error.response?.data?.message
      : error instanceof Error
        ? error.message
        : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Failed to reject leave.');
  }
}

/* ==========================================================================
   MODULE 7: HEALTH (1 ENDPOINT)
   ========================================================================== */

// 40. GET /health
async function getHealth() {
  try {
    return await deduplicatedGet('/health');
  } catch (error) {
    const message = axios.isAxiosError(error)
      ? error.response?.data?.message
      : error instanceof Error
        ? error.message
        : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Health check failed.');
  }
}

/* ==========================================================================
   MODULE 8: SYSTEM (1 ENDPOINT)
   ========================================================================== */

// 41. GET / (API Root)
async function getApiRoot() {
  try {
    return await deduplicatedGet('/');
  } catch (error) {
    const message = axios.isAxiosError(error)
      ? error.response?.data?.message
      : error instanceof Error
        ? error.message
        : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'API root unavailable.');
  }
}

/* ==========================================================================
   MODULE 9: DEPARTMENTS (4 ENDPOINTS)
   ========================================================================== */

// 42. POST /departments (Create department)
async function createDepartment(payload: { name: string;[key: string]: any }) {
  try {
    const res = await http.post('/departments', { name: payload.name?.trim() }, {
      headers: { 'Content-Type': 'application/json' },
    });
    clearApiCache('/departments');
    return res.data;
  } catch (error) {
    const message = axios.isAxiosError(error)
      ? error.response?.data?.message
      : error instanceof Error
        ? error.message
        : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Failed to create department.');
  }
}

// 43. GET /departments (List departments)
async function listDepartments() {
  try {
    const res = await deduplicatedGet('/departments', undefined, 30000);
    const raw = Array.isArray(res)
      ? res
      : Array.isArray(res?.data)
        ? res.data
        : Array.isArray(res?.departments)
          ? res.departments
          : Array.isArray(res?.items)
            ? res.items
            : [];
    return raw.map((d: any) => ({
      ...d,
      id: d.id || d._id,
      name: d.name || '',
      code: d.code || '',
      employeeCount: typeof d.employeeCount === 'number' ? d.employeeCount : (d._count?.employees || d.employees?.length || 0),
      headName: d.headName || d.head?.name || '',
      description: d.description || '',
      createdAt: d.createdAt || '',
    }));
  } catch (error) {
    const message = axios.isAxiosError(error)
      ? error.response?.data?.message
      : error instanceof Error
        ? error.message
        : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Failed to list departments.');
  }
}

// 44. PATCH /departments/:departmentId (Edit department)
async function editDepartment(departmentId: string, payload: { name: string;[key: string]: any }) {
  try {
    const res = await http.patch(`/departments/${departmentId}`, { name: payload.name?.trim() }, {
      headers: { 'Content-Type': 'application/json' },
    });
    clearApiCache('/departments');
    return res.data;
  } catch (error) {
    const message = axios.isAxiosError(error)
      ? error.response?.data?.message
      : error instanceof Error
        ? error.message
        : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Failed to update department.');
  }
}

// 45. DELETE /departments/:departmentId (Delete department)
async function deleteDepartment(departmentId: string) {
  try {
    const res = await http.delete(`/departments/${departmentId}`);
    clearApiCache('/departments');
    return res.data;
  } catch (error) {
    const message = axios.isAxiosError(error)
      ? error.response?.data?.message
      : error instanceof Error
        ? error.message
        : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Failed to delete department.');
  }
}

/* ==========================================================================
   MODULE 10: TEAMS (8 ENDPOINTS)
   ========================================================================== */

// 46. POST /teams (Create team)
async function createTeam(payload: { name: string; departmentId: string }) {
  try {
    const res = await http.post('/teams', payload, {
      headers: { 'Content-Type': 'application/json' },
    });
    clearApiCache('/teams');
    return res.data;
  } catch (error) {
    const message = axios.isAxiosError(error)
      ? error.response?.data?.message
      : error instanceof Error
        ? error.message
        : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Failed to create team.');
  }
}

async function listChatGroups() {
  try {
    return await deduplicatedGet('/chat/groups');
  } catch (error) {
    const message = axios.isAxiosError(error)
      ? error.response?.data?.message
      : error instanceof Error
        ? error.message
        : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Failed to load groups.');
  }
}

async function createChatGroup(payload: { name: string; memberIds: string[]; photo?: File | null }) {
  try {
    if (payload.photo) {
      const form = new FormData();
      form.append('name', payload.name);
      form.append('memberIds', JSON.stringify(payload.memberIds));
      form.append('photo', payload.photo);
      const res = await http.post('/chat/groups', form);
      clearApiCache('/chat/groups');
      return res.data;
    }
    const res = await http.post(
      '/chat/groups',
      { name: payload.name, memberIds: payload.memberIds },
      { headers: { 'Content-Type': 'application/json' } },
    );
    clearApiCache('/chat/groups');
    return res.data;
  } catch (error) {
    const message = axios.isAxiosError(error)
      ? error.response?.data?.message
      : error instanceof Error
        ? error.message
        : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Failed to create group.');
  }
}

async function updateChatGroup(groupId: string, payload: { name?: string; photo?: File | null; avatarUrl?: string | null }) {
  try {
    if (payload.photo) {
      const form = new FormData();
      if (payload.name !== undefined) form.append('name', payload.name);
      form.append('photo', payload.photo);
      const res = await http.patch(`/chat/groups/${groupId}`, form);
      clearApiCache('/chat/groups');
      return res.data;
    }
    const res = await http.patch(
      `/chat/groups/${groupId}`,
      { name: payload.name, avatarUrl: payload.avatarUrl },
      { headers: { 'Content-Type': 'application/json' } },
    );
    clearApiCache('/chat/groups');
    return res.data;
  } catch (error) {
    const message = axios.isAxiosError(error)
      ? error.response?.data?.message
      : error instanceof Error
        ? error.message
        : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Failed to update group profile.');
  }
}

async function addChatGroupMember(groupId: string, userId: string) {
  try {
    const res = await http.post(`/chat/groups/${groupId}/members`, { userId }, { headers: { 'Content-Type': 'application/json' } });
    clearApiCache('/chat/groups');
    return res.data;
  } catch (error) {
    const message = axios.isAxiosError(error)
      ? error.response?.data?.message
      : error instanceof Error
        ? error.message
        : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Failed to add member.');
  }
}

async function listChatGroupMembers(groupId: string) {
  try {
    return await deduplicatedGet(`/chat/groups/${groupId}/members`, undefined, 3000);
  } catch (error) {
    const message = axios.isAxiosError(error)
      ? error.response?.data?.message
      : error instanceof Error
        ? error.message
        : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Failed to load group members.');
  }
}

async function removeChatGroupMember(groupId: string, userId: string) {
  try {
    const res = await http.delete(`/chat/groups/${groupId}/members/${userId}`);
    clearApiCache('/chat/groups');
    return res.data;
  } catch (error) {
    const message = axios.isAxiosError(error)
      ? error.response?.data?.message
      : error instanceof Error
        ? error.message
        : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Failed to remove member.');
  }
}

async function leaveChatGroup(groupId: string) {
  try {
    const res = await http.post(`/chat/groups/${groupId}/leave`, {}, { headers: { 'Content-Type': 'application/json' } });
    clearApiCache('/chat/groups');
    return res.data;
  } catch (error) {
    const message = axios.isAxiosError(error)
      ? error.response?.data?.message
      : error instanceof Error
        ? error.message
        : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Failed to leave group.');
  }
}

async function deleteChatGroup(groupId: string) {
  try {
    const res = await http.delete(`/chat/groups/${groupId}`);
    clearApiCache('/chat/groups');
    return res.data;
  } catch (error) {
    const message = axios.isAxiosError(error)
      ? error.response?.data?.message
      : error instanceof Error
        ? error.message
        : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Failed to delete group.');
  }
}

async function clearGroupChat(groupId: string) {
  try {
    const res = await http.delete(`/chat/groups/${groupId}/messages`);
    clearApiCache(`/chat/groups/${groupId}/messages`);
    clearApiCache('/chat/groups');
    return res.data;
  } catch (error) {
    const message = axios.isAxiosError(error) ? error.response?.data?.message : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Failed to clear group chat.');
  }
}

async function listGroupChat(groupId: string) {
  try {
    return await deduplicatedGet(`/chat/groups/${groupId}/messages`, undefined, 2000);
  } catch (error) {
    const message = axios.isAxiosError(error)
      ? error.response?.data?.message
      : error instanceof Error
        ? error.message
        : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Failed to load group chat.');
  }
}

async function sendGroupChat(groupId: string, payload: { text?: string; attachment?: any }) {
  try {
    const res = await http.post(`/chat/groups/${groupId}/messages`, payload, { headers: { 'Content-Type': 'application/json' } });
    clearApiCache('/chat/groups');
    return res.data;
  } catch (error) {
    const message = axios.isAxiosError(error)
      ? error.response?.data?.message
      : error instanceof Error
        ? error.message
        : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Failed to send group message.');
  }
}

async function clearChatGroupMessages(groupId: string) {
  try {
    const res = await http.delete(`/chat/groups/${groupId}/messages`);
    clearApiCache('/chat/groups');
    return res.data;
  } catch (error) {
    const message = axios.isAxiosError(error)
      ? error.response?.data?.message
      : error instanceof Error
        ? error.message
        : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Failed to clear group chat.');
  }
}

async function getResignations(params?: { search?: string }) {
  try {
    const query = params?.search?.trim() ? { search: params.search.trim() } : undefined;
    const data = await deduplicatedGet('/resignations', query ? { params: query } : undefined);
    const rows = Array.isArray(data) ? data : Array.isArray(data?.data) ? data.data : [];
    return rows.filter((row: any) => row && row.id);
  } catch (error) {
    const data = axios.isAxiosError(error) ? error.response?.data : undefined;
    const message = data && typeof data === 'object' ? data.message : undefined;
    const text = Array.isArray(message) ? message.join(' ') : message || (axios.isAxiosError(error) ? error.message : '');
    throw new Error(text || 'Failed to load resignations.');
  }
}

async function submitResignation(payload: { employeeId?: string; reason: string }) {
  try {
    const res = await http.post('/resignations', payload, { headers: { 'Content-Type': 'application/json' } });
    clearApiCache('/resignations');
    return res.data?.resignation || res.data;
  } catch (error) {
    const message = axios.isAxiosError(error)
      ? error.response?.data?.message
      : error instanceof Error
        ? error.message
        : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Could not file resignation.');
  }
}

async function assignResignationNotice(id: string, noticePeriodDays: number) {
  try {
    const res = await http.patch(`/resignations/${id}/notice`, { noticePeriodDays }, { headers: { 'Content-Type': 'application/json' } });
    clearApiCache('/resignations');
    return res.data?.resignation || res.data;
  } catch (error) {
    const message = axios.isAxiosError(error)
      ? error.response?.data?.message
      : error instanceof Error
        ? error.message
        : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Could not assign notice period.');
  }
}

async function approveResignation(id: string, actorName?: string) {
  try {
    const res = await http.post(`/resignations/${id}/action`, { type: 'approve', actorName }, { headers: { 'Content-Type': 'application/json' } });
    clearApiCache('/resignations');
    return res.data?.resignation || res.data || { success: true };
  } catch (error) {
    const data = axios.isAxiosError(error) ? error.response?.data : undefined;
    const message = data && typeof data === 'object' ? data.message : undefined;
    const text = Array.isArray(message) ? message.join(' ') : message || (axios.isAxiosError(error) ? error.message : '');
    if (text.toLowerCase().includes('already approved') || text.toLowerCase().includes('already')) {
      return { alreadyApproved: true, success: true, message: text };
    }
    throw new Error(text || 'Could not approve resignation.');
  }
}

async function updateResignationClearance(id: string, payload: { clearance: Record<string, boolean>; actorName?: string }) {
  try {
    const res = await http.patch(`/resignations/${id}/clearance`, payload, { headers: { 'Content-Type': 'application/json' } });
    clearApiCache('/resignations');
    return res.data?.resignation || res.data;
  } catch (error) {
    const message = axios.isAxiosError(error)
      ? error.response?.data?.message
      : error instanceof Error
        ? error.message
        : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Could not update clearance.');
  }
}

async function createAnnouncement(payload: {
  title: string;
  content: string;
  priority: string;
  targetAudience: string;
  targetEmployeeId?: string;
  targetUserId?: string;
  departmentName?: string;
}) {
  try {
    const body: Record<string, string> = {
      title: payload.title,
      content: payload.content,
      priority: payload.priority,
      targetAudience: payload.targetAudience,
    };
    const targetId = payload.targetEmployeeId || payload.targetUserId;
    if (targetId) {
      body.targetEmployeeId = targetId;
      body.targetUserId = targetId;
    }
    if (payload.departmentName) {
      body.departmentName = payload.departmentName;
    }
    const res = await http.post('/notices', body, { headers: { 'Content-Type': 'application/json' } });
    clearApiCache('/notices');
    clearApiCache('/dashboard');
    return res.data?.notice || res.data;
  } catch (error) {
    const message = axios.isAxiosError(error)
      ? error.response?.data?.message
      : error instanceof Error
        ? error.message
        : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Could not publish notice.');
  }
}

async function getAnnouncements(_employeeId?: string, params?: { search?: string }) {
  try {
    const query = params?.search?.trim() ? { search: params.search.trim() } : undefined;
    const data = await deduplicatedGet('/notices/board', query ? { params: query } : undefined);
    return Array.isArray(data) ? data : [];
  } catch (error) {
    const message = axios.isAxiosError(error)
      ? error.response?.data?.message
      : error instanceof Error
        ? error.message
        : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Failed to load notices.');
  }
}

async function deleteAnnouncement(id: string) {
  try {
    const res = await http.delete(`/notices/board/${id}`);
    clearApiCache('/notices');
    return res.data;
  } catch (error) {
    const message = axios.isAxiosError(error)
      ? error.response?.data?.message
      : error instanceof Error
        ? error.message
        : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Could not delete notice.');
  }
}

async function saveFcmToken(token: string) {
  const res = await http.post('/notifications/fcm-token', { token }, { headers: { 'Content-Type': 'application/json' } });
  return res.data;
}

async function removeFcmToken(token?: string) {
  const res = await http.delete('/notifications/fcm-token', {
    data: token ? { token } : {},
    headers: { 'Content-Type': 'application/json' },
  });
  return res.data;
}

async function listDirectChats() {
  try {
    return await deduplicatedGet('/chat/direct');
  } catch (error) {
    const message = axios.isAxiosError(error)
      ? error.response?.data?.message
      : error instanceof Error
        ? error.message
        : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Failed to load chats.');
  }
}

async function listDirectChat(userId: string) {
  try {
    return await deduplicatedGet(`/chat/direct/${userId}`);
  } catch (error) {
    const message = axios.isAxiosError(error)
      ? error.response?.data?.message
      : error instanceof Error
        ? error.message
        : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Failed to load messages.');
  }
}

async function sendDirectChat(userId: string, payload: { text?: string; attachment?: any }) {
  try {
    const res = await http.post(`/chat/direct/${userId}`, payload, {
      headers: { 'Content-Type': 'application/json' },
    });
    clearApiCache('/chat/direct');
    return res.data;
  } catch (error) {
    const message = axios.isAxiosError(error)
      ? error.response?.data?.message
      : error instanceof Error
        ? error.message
        : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Failed to send message.');
  }
}

async function blockDirectUser(userId: string) {
  try {
    const res = await http.post(`/chat/direct/${userId}/block`);
    clearApiCache('/chat/direct');
    return res.data;
  } catch (error) {
    const message = axios.isAxiosError(error)
      ? error.response?.data?.message
      : error instanceof Error
        ? error.message
        : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Failed to block user.');
  }
}

async function unblockDirectUser(userId: string) {
  try {
    const res = await http.delete(`/chat/direct/${userId}/block`);
    clearApiCache('/chat/direct');
    return res.data;
  } catch (error) {
    const message = axios.isAxiosError(error)
      ? error.response?.data?.message
      : error instanceof Error
        ? error.message
        : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Failed to unblock user.');
  }
}

async function deleteDirectMessage(userId: string, messageId: string) {
  try {
    const res = await http.delete(`/chat/direct/${userId}/messages/${messageId}`);
    clearApiCache('/chat/direct');
    return res.data;
  } catch (error) {
    const message = axios.isAxiosError(error)
      ? error.response?.data?.message
      : error instanceof Error
        ? error.message
        : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Failed to delete message.');
  }
}

async function deleteGroupMessage(groupId: string, messageId: string) {
  try {
    const res = await http.delete(`/chat/groups/${groupId}/messages/${messageId}`);
    clearApiCache('/chat/groups');
    return res.data;
  } catch (error) {
    const message = axios.isAxiosError(error)
      ? error.response?.data?.message
      : error instanceof Error
        ? error.message
        : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Failed to delete message.');
  }
}

async function deleteDirectChat(userId: string) {
  try {
    const res = await http.delete(`/chat/direct/${userId}`);
    clearApiCache('/chat/direct');
    return res.data;
  } catch (error) {
    const message = axios.isAxiosError(error)
      ? error.response?.data?.message
      : error instanceof Error
        ? error.message
        : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Failed to delete chat.');
  }
}

async function deleteAllDirectChats() {
  try {
    const res = await http.delete('/chat/direct');
    clearApiCache('/chat/direct');
    return res.data;
  } catch (error) {
    const message = axios.isAxiosError(error)
      ? error.response?.data?.message
      : error instanceof Error
        ? error.message
        : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Failed to delete all chats.');
  }
}

async function deleteEmptyDirectChats() {
  const res = await http.delete('/chat/direct/empty');
  clearApiCache('/chat/direct');
  return res.data as { deletedCount: number; message: string };
}

async function deleteDirectConversation(userId: string) {
  const res = await http.delete(`/chat/direct/${encodeURIComponent(userId)}/conversation`);
  clearApiCache('/chat/direct');
  return res.data as { deleted: boolean; userId: string; message: string };
}

async function listStaffThreads() {
  try {
    return await deduplicatedGet('/chat/staff');
  } catch (error) {
    const message = axios.isAxiosError(error)
      ? error.response?.data?.message
      : error instanceof Error
        ? error.message
        : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Failed to load chats.');
  }
}

async function listStaffChat(employeeId: string) {
  try {
    return await deduplicatedGet(`/chat/staff/${employeeId}`, undefined, 2000);
  } catch (error) {
    const message = axios.isAxiosError(error)
      ? error.response?.data?.message
      : error instanceof Error
        ? error.message
        : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Failed to load messages.');
  }
}

async function sendStaffChat(employeeId: string, payload: { text: string }) {
  try {
    const res = await http.post(`/chat/staff/${employeeId}`, payload, {
      headers: { 'Content-Type': 'application/json' },
    });
    clearApiCache('/chat/staff');
    return res.data;
  } catch (error) {
    const message = axios.isAxiosError(error)
      ? error.response?.data?.message
      : error instanceof Error
        ? error.message
        : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Failed to send message.');
  }
}

// 47b. GET /teams/mine (Teams this user can chat in)
async function listMyTeams(params?: { search?: string }) {
  try {
    const query = params?.search?.trim() ? { search: params.search.trim() } : undefined;
    return await deduplicatedGet('/teams/mine', query ? { params: query } : undefined);
  } catch (error) {
    const message = axios.isAxiosError(error)
      ? error.response?.data?.message
      : error instanceof Error
        ? error.message
        : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Failed to load your teams.');
  }
}

function canAccessTeamCandidates() {
  const teamPerm = cookiePermissionState('team.manage');
  const taskPerm = cookiePermissionState('task.manage');
  if (teamPerm !== null || taskPerm !== null) {
    return teamPerm === true || taskPerm === true;
  }
  const role = String(getCookie('hrms_current_role') || '').toUpperCase();
  return ['ADMIN', 'SUPER_ADMIN', 'COMPANY_ADMIN', 'ORG_ADMIN', 'MANAGER', 'TEAM_LEADER', 'SUPERVISOR'].includes(role);
}

// 46b. GET /teams/candidates (Employees & Team Leaders list for Team management)
async function getTeamCandidates() {
  if (!canAccessTeamCandidates()) return [];
  try {
    const data = await deduplicatedGet('/teams/candidates');
    const rows = Array.isArray(data) ? data : (data?.data || []);
    return rows.map((u: any) => ({
      id: String(u.id || ''),
      employeeCode: '',
      firstName: String(u.firstName || ''),
      lastName: String(u.lastName || ''),
      email: '',
      phone: '',
      avatarUrl: u.avatarUrl || '',
      role: 'EMPLOYEE',
      roles: ['EMPLOYEE'],
      departmentId: '',
      departmentName: u.departmentName || 'General',
      designationId: '',
      designationTitle: '',
      status: 'Active',
      joiningDate: '',
    }));
  } catch {
    return [];
  }
}

// 47. GET /teams (List teams)
async function listTeams(params?: { search?: string }) {
  try {
    const query = params?.search?.trim() ? { search: params.search.trim() } : undefined;
    return await deduplicatedGet('/teams', query ? { params: query } : undefined);
  } catch (error) {
    const message = axios.isAxiosError(error)
      ? error.response?.data?.message
      : error instanceof Error
        ? error.message
        : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Failed to list teams.');
  }
}

// 48. POST /teams/:teamId/leader (Set team leader)
async function setTeamLeader(teamId: string, payload: { userId: string }) {
  try {
    const res = await http.patch(`/teams/${teamId}/leader`, payload, {
      headers: { 'Content-Type': 'application/json' },
    });
    clearApiCache('/teams');
    return res.data;
  } catch (error) {
    const message = axios.isAxiosError(error)
      ? error.response?.data?.message
      : error instanceof Error
        ? error.message
        : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Failed to set team leader.');
  }
}

// 49. POST /teams/:teamId/members (Add team member)
async function addTeamMember(teamId: string, payload: { userId: string }) {
  try {
    const res = await http.post(`/teams/${teamId}/members`, payload, {
      headers: { 'Content-Type': 'application/json' },
    });
    clearApiCache('/teams');
    return res.data;
  } catch (error) {
    const message = axios.isAxiosError(error)
      ? error.response?.data?.message
      : error instanceof Error
        ? error.message
        : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Failed to add team member.');
  }
}

// 50. DELETE /teams/:teamId/members/:employeeId (Remove team member)
async function removeTeamMember(teamId: string, employeeId: string) {
  try {
    const res = await http.delete(`/teams/${teamId}/members/${employeeId}`);
    clearApiCache('/teams');
    return res.data;
  } catch (error) {
    const message = axios.isAxiosError(error)
      ? error.response?.data?.message
      : error instanceof Error
        ? error.message
        : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Failed to remove team member.');
  }
}

// 51. GET /teams/:teamId (Get team)
async function getTeam(teamId: string) {
  try {
    return await deduplicatedGet(`/teams/${teamId}`);
  } catch (error) {
    const message = axios.isAxiosError(error)
      ? error.response?.data?.message
      : error instanceof Error
        ? error.message
        : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Failed to get team.');
  }
}

// 52. PATCH /teams/:teamId (Edit team)
async function editTeam(teamId: string, payload: { name?: string; departmentId?: string }) {
  try {
    const res = await http.patch(`/teams/${teamId}`, payload, {
      headers: { 'Content-Type': 'application/json' },
    });
    clearApiCache('/teams');
    return res.data;
  } catch (error) {
    const message = axios.isAxiosError(error)
      ? error.response?.data?.message
      : error instanceof Error
        ? error.message
        : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Failed to update team.');
  }
}

// 53b. GET /teams/:teamId/chat (List team chat)
async function listTeamChat(teamId: string, params?: { page?: number; limit?: number }) {
  try {
    return await deduplicatedGet(`/teams/${teamId}/chat`, { params });
  } catch (error) {
    const message = axios.isAxiosError(error)
      ? error.response?.data?.message
      : error instanceof Error
        ? error.message
        : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Failed to load team chat.');
  }
}

// 53c. POST /teams/:teamId/chat (Send team chat)
async function sendTeamChat(teamId: string, payload: { text: string }) {
  try {
    const res = await http.post(`/teams/${teamId}/chat`, payload, {
      headers: { 'Content-Type': 'application/json' },
    });
    clearApiCache(`/teams/${teamId}/chat`);
    return res.data;
  } catch (error) {
    const message = axios.isAxiosError(error)
      ? error.response?.data?.message
      : error instanceof Error
        ? error.message
        : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Failed to send team chat.');
  }
}

// 53. DELETE /teams/:teamId (Delete team)
async function deleteTeam(teamId: string) {
  try {
    const res = await http.delete(`/teams/${teamId}`);
    clearApiCache('/teams');
    return res.data;
  } catch (error) {
    const message = axios.isAxiosError(error)
      ? error.response?.data?.message
      : error instanceof Error
        ? error.message
        : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Failed to delete team.');
  }
}

/* ==========================================================================
   MODULE 11: TASKS (5 ENDPOINTS)
   ========================================================================== */

function toApiTaskStatus(status?: string) {
  const text = String(status || '').trim().toLowerCase().replace(/_/g, ' ');
  if (!text) return undefined;
  if (text === 'todo' || text === 'to do' || text === 'pending') return 'Pending';
  if (text === 'in progress') return 'In Progress';
  if (text === 'in review') return 'In Review';
  if (text === 'completed' || text === 'done') return 'Done';
  return status;
}

function toApiTaskPriority(priority?: string) {
  const text = String(priority || '').trim().toLowerCase();
  if (!text) return undefined;
  if (text === 'low') return 'Low';
  if (text === 'medium') return 'Medium';
  if (text === 'high' || text === 'urgent') return 'High';
  return priority;
}

function fromApiTask(task: any) {
  if (!task || typeof task !== 'object') return task;
  const status = String(task.status || '');
  const priority = String(task.priority || '');
  return {
    ...task,
    assignee:
      task.assignee ||
      (task.assigneeName
        ? { id: String(task.assigneeId || ''), fullName: String(task.assigneeName) }
        : undefined),
    team:
      task.team ||
      (task.teamName
        ? { id: String(task.teamId || ''), name: String(task.teamName) }
        : undefined),
    status: status === 'Pending' ? 'TODO' : status === 'In Progress' ? 'IN_PROGRESS' : status === 'In Review' ? 'IN_REVIEW' : status === 'Done' ? 'COMPLETED' : status,
    priority: priority === 'Low' ? 'LOW' : priority === 'Medium' ? 'MEDIUM' : priority === 'High' ? 'HIGH' : priority,
  };
}

function taskPayload(payload: Record<string, unknown>) {
  return {
    ...payload,
    status: payload.status == null ? undefined : toApiTaskStatus(String(payload.status)),
    priority: payload.priority == null ? undefined : toApiTaskPriority(String(payload.priority)),
  };
}

// 54. POST /tasks (Create task)
async function createTask(payload: {
  teamId?: string;
  assigneeId?: string;
  title: string;
  description?: string;
  priority?: string;
  status?: string;
  startDate?: string;
  dueDate?: string;
}) {
  try {
    const res = await http.post('/tasks', taskPayload(payload), {
      headers: { 'Content-Type': 'application/json' },
    });
    clearApiCache('/tasks');
    return res.data;
  } catch (error) {
    const message = axios.isAxiosError(error)
      ? error.response?.data?.message
      : error instanceof Error
        ? error.message
        : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Failed to create task.');
  }
}

// 55. GET /tasks (List tasks)
async function listTasks(params?: any) {
  try {
    const res = await deduplicatedGet('/tasks', { params });
    if (Array.isArray(res)) return res.map(fromApiTask);
    if (Array.isArray(res?.data)) return { ...res, data: res.data.map(fromApiTask) };
    return res;
  } catch (error) {
    const message = axios.isAxiosError(error)
      ? error.response?.data?.message
      : error instanceof Error
        ? error.message
        : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Failed to list tasks.');
  }
}

// 56. GET /tasks/:taskId (Get task)
async function getTask(taskId: string) {
  try {
    return fromApiTask(await deduplicatedGet(`/tasks/${taskId}`));
  } catch (error) {
    const message = axios.isAxiosError(error)
      ? error.response?.data?.message
      : error instanceof Error
        ? error.message
        : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Failed to get task.');
  }
}

// 57. PATCH /tasks/:taskId (Edit task)
async function editTask(taskId: string, payload: any) {
  try {
    const res = await http.patch(`/tasks/${taskId}`, taskPayload(payload), {
      headers: { 'Content-Type': 'application/json' },
    });
    clearApiCache('/tasks');
    return res.data;
  } catch (error) {
    const message = axios.isAxiosError(error)
      ? error.response?.data?.message
      : error instanceof Error
        ? error.message
        : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Failed to update task.');
  }
}

// 58. DELETE /tasks/:taskId (Delete task)
async function deleteTask(taskId: string) {
  try {
    const res = await http.delete(`/tasks/${taskId}`);
    clearApiCache('/tasks');
    return res.data;
  } catch (error) {
    const message = axios.isAxiosError(error)
      ? error.response?.data?.message
      : error instanceof Error
        ? error.message
        : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Failed to delete task.');
  }
}

/* ==========================================================================
   MODULE 12: OPENINGS (7 ENDPOINTS)
   ========================================================================== */

// 59. POST /openings (Create job opening)
async function createOpening(payload: {
  title: string;
  description?: string;
  requirements?: string;
  location?: string;
  employmentType?: string;
  vacancy?: number;
}) {
  try {
    const res = await http.post('/openings', payload, {
      headers: { 'Content-Type': 'application/json' },
    });
    clearApiCache('/openings');
    return res.data;
  } catch (error) {
    const message = axios.isAxiosError(error)
      ? error.response?.data?.message
      : error instanceof Error
        ? error.message
        : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Failed to create job opening.');
  }
}

// 60. GET /openings (List job openings)
async function listOpenings() {
  try {
    return await deduplicatedGet('/openings');
  } catch (error) {
    const message = axios.isAxiosError(error)
      ? error.response?.data?.message
      : error instanceof Error
        ? error.message
        : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Failed to list job openings.');
  }
}

// 61. GET /openings/:openingId/public (Public job opening)
async function getPublicOpening(openingId: string) {
  try {
    return await deduplicatedGet(`/openings/${openingId}/public`);
  } catch (error) {
    const message = axios.isAxiosError(error)
      ? error.response?.data?.message
      : error instanceof Error
        ? error.message
        : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Failed to get public job opening.');
  }
}

// 62. POST /openings/:openingId/apply (Apply for job)
async function applyForOpening(openingId: string, data: FormData | any) {
  try {
    const res = await http.post(`/openings/${openingId}/apply`, data);
    clearApiCache('/applications');
    return res.data;
  } catch (error) {
    const message = axios.isAxiosError(error)
      ? error.response?.data?.message
      : error instanceof Error
        ? error.message
        : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Failed to submit application.');
  }
}

// 63. GET /openings/:openingId (Get job opening)
async function getOpening(openingId: string) {
  try {
    return await deduplicatedGet(`/openings/${openingId}`);
  } catch (error) {
    const message = axios.isAxiosError(error)
      ? error.response?.data?.message
      : error instanceof Error
        ? error.message
        : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Failed to get job opening.');
  }
}

// 64. PATCH /openings/:openingId (Edit job opening)
async function editOpening(openingId: string, payload: any) {
  try {
    const res = await http.patch(`/openings/${openingId}`, payload, {
      headers: { 'Content-Type': 'application/json' },
    });
    clearApiCache('/openings');
    return res.data;
  } catch (error) {
    const message = axios.isAxiosError(error)
      ? error.response?.data?.message
      : error instanceof Error
        ? error.message
        : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Failed to update job opening.');
  }
}

// 65. DELETE /openings/:openingId (Delete job opening)
async function deleteOpening(openingId: string) {
  try {
    const res = await http.delete(`/openings/${openingId}`);
    clearApiCache('/openings');
    return res.data;
  } catch (error) {
    const message = axios.isAxiosError(error)
      ? error.response?.data?.message
      : error instanceof Error
        ? error.message
        : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Failed to delete job opening.');
  }
}

/* ==========================================================================
   MODULE 13: APPLICATIONS (8 ENDPOINTS)
   ========================================================================== */

// 67. GET /applications (List applications)
async function listApplications(params?: any) {
  try {
    return await deduplicatedGet('/applications', { params });
  } catch (error) {
    const message = axios.isAxiosError(error)
      ? error.response?.data?.message
      : error instanceof Error
        ? error.message
        : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Failed to list applications.');
  }
}

// 68. GET /applications?type=selected (List selected candidates)
async function listSelectedCandidates() {
  try {
    return await deduplicatedGet('/applications', { params: { type: 'selected' } });
  } catch (error) {
    const message = axios.isAxiosError(error)
      ? error.response?.data?.message
      : error instanceof Error
        ? error.message
        : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Failed to list selected candidates.');
  }
}

// 69. PATCH /applications/:applicationId/status (Update application status)
async function updateApplicationStatus(applicationId: string, payload: { status: string; interviewerId?: string }) {
  try {
    const res = await http.patch(`/applications/${applicationId}/status`, payload, {
      headers: { 'Content-Type': 'application/json' },
    });
    clearApiCache('/applications');
    return res.data;
  } catch (error) {
    const message = axios.isAxiosError(error)
      ? error.response?.data?.message
      : error instanceof Error
        ? error.message
        : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Failed to update application status.');
  }
}

// 70. GET /applications/:applicationId/offer (Offer letter form)
async function getApplicationOfferForm(applicationId: string) {
  try {
    return await deduplicatedGet(`/applications/${applicationId}/offer`);
  } catch (error) {
    const message = axios.isAxiosError(error)
      ? error.response?.data?.message
      : error instanceof Error
        ? error.message
        : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Failed to load offer form.');
  }
}

// 71. GET /applications/:applicationId/employee (Add employee form)
async function getApplicationEmployeeForm(applicationId: string) {
  try {
    return await deduplicatedGet(`/applications/${applicationId}/employee`);
  } catch (error) {
    const message = axios.isAxiosError(error)
      ? error.response?.data?.message
      : error instanceof Error
        ? error.message
        : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Failed to load employee onboarding form.');
  }
}

// 72. POST /applications/:applicationId/offer (Send offer letter)
async function sendOfferLetter(applicationId: string, payload: {
  designation: string;
  joiningDate: string;
  location?: string;
  employmentType?: string;
  reportingTo?: string;
  basicSalary?: number;
  hra?: number;
  allowances?: number;
  bonus?: number;
  deductions?: number;
}) {
  try {
    const res = await http.post(`/applications/${applicationId}/offer`, payload, {
      headers: { 'Content-Type': 'application/json' },
    });
    clearApiCache('/applications');
    return res.data;
  } catch (error) {
    const message = axios.isAxiosError(error)
      ? error.response?.data?.message
      : error instanceof Error
        ? error.message
        : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Failed to send offer letter.');
  }
}

// 73. GET /applications/:applicationId (Get application)
async function getApplication(applicationId: string) {
  try {
    return await deduplicatedGet(`/applications/${applicationId}`);
  } catch (error) {
    const message = axios.isAxiosError(error)
      ? error.response?.data?.message
      : error instanceof Error
        ? error.message
        : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Failed to get application.');
  }
}

/* ==========================================================================
   MODULE 14: PAYROLL (7 ENDPOINTS)
   ========================================================================== */

// 74. PUT /payroll/salaries/:employeeId (Save salary)
async function saveSalary(employeeId: string, payload: Record<string, any>) {
  try {
    const res = await http.put(`/payroll/salaries/${employeeId}`, payload, {
      headers: { 'Content-Type': 'application/json' },
    });
    clearApiCache('/payroll');
    return res.data;
  } catch (error) {
    const message = axios.isAxiosError(error)
      ? error.response?.data?.message
      : error instanceof Error
        ? error.message
        : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Failed to save salary.');
  }
}

// 75. GET /payroll/salaries (List salaries)
async function listSalaries(params?: { search?: string }) {
  try {
    const query = params?.search?.trim() ? { search: params.search.trim() } : undefined;
    return await deduplicatedGet('/payroll/salaries', query ? { params: query } : undefined);
  } catch (error) {
    const message = axios.isAxiosError(error)
      ? error.response?.data?.message
      : error instanceof Error
        ? error.message
        : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Failed to list salaries.');
  }
}

// 76. GET /payroll/salaries/:employeeId (Salary history)
async function getSalaryHistory(employeeId: string) {
  try {
    return await deduplicatedGet(`/payroll/salaries/${employeeId}`);
  } catch (error) {
    const message = axios.isAxiosError(error)
      ? error.response?.data?.message
      : error instanceof Error
        ? error.message
        : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Failed to get salary history.');
  }
}

async function getSalaryRevisions(idOrUserId: string) {
  const res = await deduplicatedGet(`/payroll/salary-structures/${idOrUserId}/revisions`);
  return Array.isArray(res) ? res : res?.data || [];
}

// 77. POST /payroll/runs (Generate payroll)
async function generatePayroll(
  payload: {
    year: number;
    month: number;
    periodStart?: string;
    periodEnd?: string;
    userIds?: string[];
    calculationBasis?: 'HOURS' | 'DAYS';
  } | string,
) {
  try {
    const body = typeof payload === 'string'
      ? { year: parseInt(payload.split('-')[0]), month: parseInt(payload.split('-')[1]) }
      : payload;
    const res = await http.post('/payroll/runs', body, {
      headers: { 'Content-Type': 'application/json' },
    });
    clearApiCache('/payroll');
    return res.data;
  } catch (error) {
    const message = axios.isAxiosError(error)
      ? error.response?.data?.message
      : error instanceof Error
        ? error.message
        : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Failed to generate payroll.');
  }
}

async function previewPayroll(payload: {
  year: number;
  month: number;
  periodStart?: string;
  periodEnd?: string;
  userIds?: string[];
  calculationBasis?: 'HOURS' | 'DAYS';
}) {
  try {
    const res = await http.post('/payroll/preview', payload, { headers: { 'Content-Type': 'application/json' } });
    return res.data;
  } catch (error) {
    const message = axios.isAxiosError(error)
      ? error.response?.data?.message
      : error instanceof Error
        ? error.message
        : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Failed to preview payroll.');
  }
}

async function getPayrollDashboard(year: number, month: number) {
  return await deduplicatedGet('/payroll', { params: { type: 'dashboard', year, month } });
}

// 78. GET /payroll?type=payslips (List payslips)
async function listPayslips(mine = false, params?: { year?: number; month?: number; status?: string; search?: string }) {
  try {
    const query: Record<string, unknown> = { type: 'payslips', ...(params || {}) };
    if (mine) query.mine = 1;
    return await deduplicatedGet('/payroll', { params: query });
  } catch (error) {
    const message = axios.isAxiosError(error)
      ? error.response?.data?.message
      : error instanceof Error
        ? error.message
        : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Failed to list payslips.');
  }
}

// 79. POST /payroll/:payslipId/action (Mark payslip paid)
async function markPayslipPaid(
  payslipId: string,
  payment?: { paymentMethod?: string; paymentReference?: string; paymentDate?: string; paymentNotes?: string },
) {
  try {
    const res = await http.post(`/payroll/${payslipId}/action`, { type: 'mark-paid', ...(payment || {}) }, {
      headers: { 'Content-Type': 'application/json' },
    });
    clearApiCache('/payroll');
    return res.data;
  } catch (error) {
    const message = axios.isAxiosError(error)
      ? error.response?.data?.message
      : error instanceof Error
        ? error.message
        : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Failed to mark payslip as paid.');
  }
}

async function approvePayroll(id: string) {
  try {
    const res = await http.post(`/payroll/${id}/action`, { type: 'approve' }, { headers: { 'Content-Type': 'application/json' } });
    clearApiCache('/payroll');
    return res.data;
  } catch (error) {
    const message = axios.isAxiosError(error)
      ? error.response?.data?.message
      : error instanceof Error
        ? error.message
        : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Failed to approve payroll.');
  }
}

async function rejectPayroll(id: string, reason: string) {
  try {
    const res = await http.post(`/payroll/${id}/action`, { type: 'reject', reason }, { headers: { 'Content-Type': 'application/json' } });
    clearApiCache('/payroll');
    return res.data;
  } catch (error) {
    const message = axios.isAxiosError(error)
      ? error.response?.data?.message
      : error instanceof Error
        ? error.message
        : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Failed to reject payroll.');
  }
}

async function holdPayrollRecord(id: string, hold: boolean, reason?: string) {
  try {
    const res = await http.post(
      `/payroll/${id}/action`,
      hold ? { type: 'hold', reason } : { type: 'unhold' },
      { headers: { 'Content-Type': 'application/json' } },
    );
    clearApiCache('/payroll');
    return res.data;
  } catch (error) {
    const message = axios.isAxiosError(error)
      ? error.response?.data?.message
      : error instanceof Error
        ? error.message
        : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Failed to update hold status.');
  }
}

async function holdSalaryStructure(id: string, hold: boolean, reason?: string) {
  try {
    const res = await http.patch(
      `/payroll/salary-structures/${id}/hold`,
      { hold, reason },
      { headers: { 'Content-Type': 'application/json' } },
    );
    clearApiCache('/payroll');
    return res.data;
  } catch (error) {
    const message = axios.isAxiosError(error)
      ? error.response?.data?.message
      : error instanceof Error
        ? error.message
        : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Failed to update salary hold.');
  }
}

async function listAdvances(userId?: string) {
  const res = await deduplicatedGet('/payroll/advances', userId ? { params: { userId } } : undefined);
  return Array.isArray(res) ? res : res?.data || [];
}

async function createAdvance(payload: { userId: string; amount: number; recoveryPerMonth?: number; advanceDate?: string; reason?: string }) {
  try {
    const res = await http.post('/payroll/advances', payload, { headers: { 'Content-Type': 'application/json' } });
    clearApiCache('/payroll');
    return res.data;
  } catch (error) {
    const message = axios.isAxiosError(error)
      ? error.response?.data?.message
      : error instanceof Error
        ? error.message
        : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Failed to create advance.');
  }
}

async function recoverAdvanceManually(id: string, amount: number, note?: string) {
  try {
    const res = await http.post(`/payroll/advances/${id}/recover`, { amount, note }, { headers: { 'Content-Type': 'application/json' } });
    clearApiCache('/payroll');
    return res.data;
  } catch (error) {
    const message = axios.isAxiosError(error)
      ? error.response?.data?.message
      : error instanceof Error
        ? error.message
        : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Failed to record recovery.');
  }
}

async function listAdvanceRecoveries(userId?: string) {
  const res = await deduplicatedGet('/payroll/advances/recoveries', userId ? { params: { userId } } : undefined);
  return Array.isArray(res) ? res : res?.data || [];
}

async function getPayrollMonthlyReport(year: number, month: number) {
  return await deduplicatedGet('/payroll/reports', { params: { type: 'monthly', year, month } });
}

async function getPayrollYearlyReport(year: number) {
  return await deduplicatedGet('/payroll/reports', { params: { type: 'yearly', year } });
}

async function getPayrollDepartmentReport(year: number, month: number) {
  return await deduplicatedGet('/payroll/reports', { params: { type: 'departments', year, month } });
}

async function getPayrollPfReport(year: number, month: number) {
  return await deduplicatedGet('/payroll/reports', { params: { type: 'pf', year, month } });
}

async function downloadBackendExport(path: string, params?: Record<string, any>, fallbackFilename = 'export.csv') {
  const response = await http.get(path, { params, responseType: 'blob' });
  const disposition = String((response.headers as Record<string, unknown>)?.['content-disposition'] || '');
  const match = disposition.match(/filename="?([^";]+)"?/i);
  const filename = match?.[1] || fallbackFilename;
  const link = document.createElement('a');
  const url = URL.createObjectURL(response.data as Blob);
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

async function exportPayrollCsv(year: number, month: number) {
  await downloadBackendExport('/payroll/reports/export', { year, month }, `payroll-${year}-${String(month).padStart(2, '0')}.csv`);
}

async function exportAttendanceCsv(params?: {
  date?: string;
  startDate?: string;
  endDate?: string;
  month?: number | string;
  year?: number | string;
  employeeId?: string;
  departmentId?: string;
}) {
  await downloadBackendExport('/attendance/export', params, 'attendance-export.csv');
}

async function exportLeavesCsv(params?: {
  status?: string;
  year?: number | string;
  month?: number | string;
  dateFrom?: string;
  dateTo?: string;
  employeeId?: string;
}) {
  await downloadBackendExport('/leaves/export', params, 'leaves-export.csv');
}

async function exportUsersCsv(params?: { search?: string; status?: string }) {
  await downloadBackendExport('/users/export', params, 'employees-export.csv');
}

async function saveBankDetails(payload: { bankName: string; accountHolderName: string; accountNumber: string; ifsc: string }) {
  try {
    const response = await http.post('/payroll/bank', payload, { headers: { 'Content-Type': 'application/json' } });
    clearApiCache('/payroll/bank');
    return response.data;
  } catch (error) {
    const message = axios.isAxiosError(error)
      ? error.response?.data?.message
      : error instanceof Error
        ? error.message
        : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Bank details could not be saved.');
  }
}

async function getBankDetails(userId?: string) {
  try {
    return await deduplicatedGet('/payroll/bank', userId ? { params: { userId } } : undefined);
  } catch (error) {
    const message = axios.isAxiosError(error)
      ? error.response?.data?.message
      : error instanceof Error
        ? error.message
        : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Bank details could not be loaded.');
  }
}

async function saveBankFormDate(date: string) {
  try {
    const response = await http.patch('/payroll/bank-date', { date }, { headers: { 'Content-Type': 'application/json' } });
    clearApiCache('/payroll/bank');
    return response.data;
  } catch (error) {
    const message = axios.isAxiosError(error)
      ? error.response?.data?.message
      : error instanceof Error
        ? error.message
        : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Bank form date could not be saved.');
  }
}

async function downloadPayslipFile(id: string) {
  try {
    const response = await http.get(`/payroll/payslips/${id}/pdf`, { responseType: 'blob' });
    const blob = response.data as Blob;
    if (blob.type.includes('json')) {
      const text = await blob.text();
      let message = 'Salary slip PDF could not be downloaded.';
      try {
        const body = JSON.parse(text);
        message = Array.isArray(body.message) ? body.message.join(' ') : body.message || message;
      } catch {
        message = text || message;
      }
      throw new Error(message);
    }
    const header = String(response.headers['content-disposition'] || '');
    const match = /filename="([^"]+)"/.exec(header);
    const link = document.createElement('a');
    const url = URL.createObjectURL(blob);
    link.href = url;
    link.download = match?.[1] || `salary-slip-${id}.pdf`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  } catch (error) {
    if (error instanceof Error && error.message && !axios.isAxiosError(error)) throw error;
    const message = axios.isAxiosError(error)
      ? error.response?.data?.message
      : error instanceof Error
        ? error.message
        : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Salary slip PDF could not be downloaded.');
  }
}
async function getPayslip(payslipId: string) {
  try {
    return await deduplicatedGet(`/payroll/payslips/${payslipId}`);
  } catch (error) {
    const message = axios.isAxiosError(error)
      ? error.response?.data?.message
      : error instanceof Error
        ? error.message
        : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Failed to get payslip.');
  }
}

function payrollError(error: unknown, fallback: string): Error {
  const message = axios.isAxiosError(error)
    ? error.response?.data?.message
    : error instanceof Error
      ? error.message
      : undefined;
  return new Error(Array.isArray(message) ? message.join(' ') : message || fallback);
}

async function getPayrollSettings() {
  try {
    return await deduplicatedGet('/payroll/settings');
  } catch (error) {
    throw payrollError(error, 'Failed to load payroll settings.');
  }
}

async function savePayrollSettings(payload: Record<string, any>) {
  try {
    const res = await http.put('/payroll/settings', payload, { headers: { 'Content-Type': 'application/json' } });
    clearApiCache('/payroll');
    return res.data;
  } catch (error) {
    throw payrollError(error, 'Failed to save payroll settings.');
  }
}

async function listPayrollComponents() {
  try {
    const res = await deduplicatedGet('/payroll/components');
    return Array.isArray(res) ? res : res?.data || [];
  } catch (error) {
    throw payrollError(error, 'Failed to load salary components.');
  }
}

async function savePayrollComponent(payload: Record<string, any>) {
  try {
    const res = await http.post('/payroll/components', payload, { headers: { 'Content-Type': 'application/json' } });
    clearApiCache('/payroll/components');
    return res.data;
  } catch (error) {
    throw payrollError(error, 'Failed to save salary component.');
  }
}

async function deletePayrollComponent(id: string) {
  try {
    const res = await http.delete(`/payroll/components/${id}`);
    clearApiCache('/payroll/components');
    return res.data;
  } catch (error) {
    throw payrollError(error, 'Failed to delete salary component.');
  }
}

async function listPayrollTemplates() {
  try {
    const res = await deduplicatedGet('/payroll/templates');
    return Array.isArray(res) ? res : res?.data || [];
  } catch (error) {
    throw payrollError(error, 'Failed to load salary templates.');
  }
}

async function savePayrollTemplate(payload: Record<string, any>) {
  try {
    const res = await http.post('/payroll/templates', payload, { headers: { 'Content-Type': 'application/json' } });
    clearApiCache('/payroll/templates');
    return res.data;
  } catch (error) {
    throw payrollError(error, 'Failed to save salary template.');
  }
}

async function listPayrollLoans(userId?: string) {
  try {
    const res = await deduplicatedGet('/payroll/loans', userId ? { params: { userId } } : undefined);
    return Array.isArray(res) ? res : res?.data || [];
  } catch (error) {
    throw payrollError(error, 'Failed to load payroll loans.');
  }
}

async function requestPayrollLoan(payload: Record<string, any>) {
  try {
    const res = await http.post('/payroll/loans', payload, { headers: { 'Content-Type': 'application/json' } });
    clearApiCache('/payroll/loans');
    return res.data;
  } catch (error) {
    throw payrollError(error, 'Failed to submit loan request.');
  }
}

async function decidePayrollLoan(id: string, action: 'APPROVE' | 'REJECT' | 'RECOVER', amount?: number) {
  try {
    const res = await http.post(`/payroll/loans/${id}/action`, { action, amount }, { headers: { 'Content-Type': 'application/json' } });
    clearApiCache('/payroll/loans');
    return res.data;
  } catch (error) {
    throw payrollError(error, 'Failed to update loan.');
  }
}

async function listPayrollReimbursements(userId?: string) {
  try {
    const res = await deduplicatedGet('/payroll/reimbursements', userId ? { params: { userId } } : undefined);
    return Array.isArray(res) ? res : res?.data || [];
  } catch (error) {
    throw payrollError(error, 'Failed to load reimbursements.');
  }
}

async function submitPayrollReimbursement(payload: Record<string, any>) {
  try {
    const res = await http.post('/payroll/reimbursements', payload, { headers: { 'Content-Type': 'application/json' } });
    clearApiCache('/payroll/reimbursements');
    return res.data;
  } catch (error) {
    throw payrollError(error, 'Failed to submit reimbursement.');
  }
}

async function decidePayrollReimbursement(id: string, status: 'APPROVED' | 'REJECTED') {
  try {
    const res = await http.post(`/payroll/reimbursements/${id}/action`, { status }, { headers: { 'Content-Type': 'application/json' } });
    clearApiCache('/payroll/reimbursements');
    return res.data;
  } catch (error) {
    throw payrollError(error, 'Failed to update reimbursement.');
  }
}

async function listPayrollSettlements(userId?: string) {
  try {
    const res = await deduplicatedGet('/payroll/settlements', userId ? { params: { userId } } : undefined);
    return Array.isArray(res) ? res : res?.data || [];
  } catch (error) {
    throw payrollError(error, 'Failed to load settlements.');
  }
}

async function createPayrollSettlement(payload: Record<string, any>) {
  try {
    const res = await http.post('/payroll/settlements', payload, { headers: { 'Content-Type': 'application/json' } });
    clearApiCache('/payroll/settlements');
    return res.data;
  } catch (error) {
    throw payrollError(error, 'Failed to create settlement.');
  }
}

async function decidePayrollSettlement(id: string, status: 'APPROVED' | 'PAID') {
  try {
    const res = await http.post(`/payroll/settlements/${id}/action`, { status }, { headers: { 'Content-Type': 'application/json' } });
    clearApiCache('/payroll/settlements');
    return res.data;
  } catch (error) {
    throw payrollError(error, 'Failed to update settlement.');
  }
}

async function listPayrollDisputes(userId?: string) {
  try {
    const res = await deduplicatedGet('/payroll/disputes', userId ? { params: { userId } } : undefined);
    return Array.isArray(res) ? res : res?.data || [];
  } catch (error) {
    throw payrollError(error, 'Failed to load payroll disputes.');
  }
}

async function createPayrollDispute(payload: { payrollRecordId: string; category?: string; reason: string }) {
  try {
    const res = await http.post('/payroll/disputes', payload, { headers: { 'Content-Type': 'application/json' } });
    clearApiCache('/payroll/disputes');
    return res.data;
  } catch (error) {
    throw payrollError(error, 'Failed to submit payroll dispute.');
  }
}

async function resolvePayrollDispute(id: string, status: 'UNDER_REVIEW' | 'RESOLVED' | 'REJECTED', resolutionNote?: string) {
  try {
    const res = await http.post(`/payroll/disputes/${id}/resolve`, { status, resolutionNote }, { headers: { 'Content-Type': 'application/json' } });
    clearApiCache('/payroll/disputes');
    return res.data;
  } catch (error) {
    throw payrollError(error, 'Failed to resolve payroll dispute.');
  }
}

async function listPayrollIncrementRequests(userId?: string) {
  try {
    const res = await deduplicatedGet('/payroll/increment-requests', userId ? { params: { userId } } : undefined);
    return Array.isArray(res) ? res : res?.data || [];
  } catch (error) {
    throw payrollError(error, 'Failed to load increment requests.');
  }
}

async function createPayrollIncrementRequest(payload: Record<string, any>) {
  try {
    const res = await http.post('/payroll/increment-requests', payload, { headers: { 'Content-Type': 'application/json' } });
    clearApiCache('/payroll/increment-requests');
    return res.data;
  } catch (error) {
    throw payrollError(error, 'Failed to submit increment request.');
  }
}

async function decidePayrollIncrementRequest(id: string, status: 'APPROVED' | 'REJECTED') {
  try {
    const res = await http.post(`/payroll/increment-requests/${id}/action`, { status }, { headers: { 'Content-Type': 'application/json' } });
    clearApiCache('/payroll/increment-requests');
    return res.data;
  } catch (error) {
    throw payrollError(error, 'Failed to update increment request.');
  }
}

async function getPayrollExceptions(year: number, month: number) {
  try {
    const res = await deduplicatedGet('/payroll/exceptions', { params: { year, month } });
    return Array.isArray(res) ? res : res?.data || [];
  } catch (error) {
    throw payrollError(error, 'Failed to load payroll exceptions.');
  }
}

async function comparePayrollMonth(year: number, month: number, userId?: string) {
  try {
    return await deduplicatedGet('/payroll/compare', { params: { year, month, ...(userId ? { userId } : {}) } });
  } catch (error) {
    throw payrollError(error, 'Failed to compare payroll month.');
  }
}

async function simulatePayroll(payload: Record<string, any>) {
  try {
    const res = await http.post('/payroll/simulate', payload, { headers: { 'Content-Type': 'application/json' } });
    return res.data;
  } catch (error) {
    throw payrollError(error, 'Failed to simulate payroll.');
  }
}

async function publishPayrolls(payrollIds: string[], published = true) {
  try {
    const res = await http.post('/payroll/publish', { payrollIds, published }, { headers: { 'Content-Type': 'application/json' } });
    clearApiCache('/payroll');
    return res.data;
  } catch (error) {
    throw payrollError(error, 'Failed to publish payslips.');
  }
}

async function lockPayroll(id: string) {
  try {
    const res = await http.post(`/payroll/${id}/lock`);
    clearApiCache('/payroll');
    return res.data;
  } catch (error) {
    throw payrollError(error, 'Failed to lock payroll.');
  }
}

async function unlockPayroll(id: string) {
  try {
    const res = await http.post(`/payroll/${id}/unlock`);
    clearApiCache('/payroll');
    return res.data;
  } catch (error) {
    throw payrollError(error, 'Failed to unlock payroll.');
  }
}

async function recordPartialPayment(id: string, payload: { amount: number; paymentMethod?: string; referenceNo?: string; note?: string }) {
  try {
    const res = await http.post(`/payroll/${id}/partial-payment`, payload, { headers: { 'Content-Type': 'application/json' } });
    clearApiCache('/payroll');
    return res.data;
  } catch (error) {
    throw payrollError(error, 'Failed to record partial payment.');
  }
}

async function exportBankTransferExcel(year: number, month: number) {
  try {
    const response = await http.get('/payroll/bank-transfer/export', { params: { year, month }, responseType: 'blob' });
    const blob = response.data as Blob;
    const link = document.createElement('a');
    const url = URL.createObjectURL(blob);
    link.href = url;
    link.download = `bank-transfer-${year}-${String(month).padStart(2, '0')}.xlsx`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  } catch (error) {
    throw payrollError(error, 'Failed to export bank transfer Excel.');
  }
}

async function downloadBulkPayslipsZip(year: number, month: number) {
  try {
    const response = await http.get('/payroll/payslips/bulk-zip', { params: { year, month }, responseType: 'blob' });
    const blob = response.data as Blob;
    const link = document.createElement('a');
    const url = URL.createObjectURL(blob);
    link.href = url;
    link.download = `payslips-${year}-${String(month).padStart(2, '0')}.zip`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  } catch (error) {
    throw payrollError(error, 'Failed to download bulk payslips ZIP.');
  }
}

/* ==========================================================================
   MODULE 15: PLANS (5 ENDPOINTS)
   ========================================================================== */

// 81. POST /plans (Create plan)
async function createPlan(payload: {
  name: string;
  price: number;
  durationMonths: number;
  description?: string;
  features?: string[];
}) {
  try {
    const res = await http.post('/plans', payload, {
      headers: { 'Content-Type': 'application/json' },
    });
    clearApiCache('/plans');
    return res.data;
  } catch (error) {
    const message = axios.isAxiosError(error)
      ? error.response?.data?.message
      : error instanceof Error
        ? error.message
        : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Failed to create plan.');
  }
}

// 82. GET /plans (List plans)
async function listPlans() {
  try {
    return await deduplicatedGet('/plans');
  } catch (error) {
    const message = axios.isAxiosError(error)
      ? error.response?.data?.message
      : error instanceof Error
        ? error.message
        : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Failed to list plans.');
  }
}

// 83. POST /plans/:planId/sell (Sell plan)
async function sellPlan(planId: string, payload: { companyId: string }) {
  try {
    const res = await http.post(`/plans/${planId}/sell`, payload, {
      headers: { 'Content-Type': 'application/json' },
    });
    clearApiCache('/plans');
    return res.data;
  } catch (error) {
    const message = axios.isAxiosError(error)
      ? error.response?.data?.message
      : error instanceof Error
        ? error.message
        : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Failed to sell plan.');
  }
}

// 84. PATCH /plans/:planId (Edit plan)
async function editPlan(planId: string, payload: any) {
  try {
    const res = await http.patch(`/plans/${planId}`, payload, {
      headers: { 'Content-Type': 'application/json' },
    });
    clearApiCache('/plans');
    return res.data;
  } catch (error) {
    const message = axios.isAxiosError(error)
      ? error.response?.data?.message
      : error instanceof Error
        ? error.message
        : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Failed to update plan.');
  }
}

// 85. DELETE /plans/:planId (Delete plan)
async function deletePlan(planId: string) {
  try {
    const res = await http.delete(`/plans/${planId}`);
    clearApiCache('/plans');
    return res.data;
  } catch (error) {
    const message = axios.isAxiosError(error)
      ? error.response?.data?.message
      : error instanceof Error
        ? error.message
        : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Failed to delete plan.');
  }
}

/* ==========================================================================
   MODULE 16: PREMIUM (7 ENDPOINTS)
   ========================================================================== */

// 86. GET /plans/current (Company premium)
async function getCompanyPremium() {
  try {
    return await deduplicatedGet('/plans/current');
  } catch (error) {
    const message = axios.isAxiosError(error)
      ? error.response?.data?.message
      : error instanceof Error
        ? error.message
        : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Failed to get company premium status.');
  }
}

// 87. GET /plans/available (Plans for purchase)
async function getPremiumPlans() {
  try {
    return await deduplicatedGet('/plans/available');
  } catch (error) {
    const message = axios.isAxiosError(error)
      ? error.response?.data?.message
      : error instanceof Error
        ? error.message
        : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Failed to get premium plans.');
  }
}

// 88. POST /plans/checkout (Start plan purchase)
async function startPlanCheckout(payload: { planId: string }) {
  try {
    const res = await http.post('/plans/checkout', payload, {
      headers: { 'Content-Type': 'application/json' },
    });
    return res.data;
  } catch (error) {
    const message = axios.isAxiosError(error)
      ? error.response?.data?.message
      : error instanceof Error
        ? error.message
        : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Failed to start plan purchase.');
  }
}

// 89. POST /premium/verify (Verify plan payment)
async function verifyPlanPayment(payload: {
  razorpayOrderId: string;
  razorpayPaymentId: string;
  razorpaySignature: string;
}) {
  try {
    const res = await http.post('/plans/verify', payload, {
      headers: { 'Content-Type': 'application/json' },
    });
    clearApiCache('/plans');
    clearApiCache('/premium');
    return res.data;
  } catch (error) {
    const message = axios.isAxiosError(error)
      ? error.response?.data?.message
      : error instanceof Error
        ? error.message
        : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Failed to verify plan payment.');
  }
}

// 90. GET /plans/orders (List plan orders)
async function listPremiumOrders(params?: { search?: string }) {
  try {
    const query = params?.search?.trim() ? { search: params.search.trim() } : undefined;
    return await deduplicatedGet('/plans/orders', query ? { params: query } : undefined);
  } catch (error) {
    const message = axios.isAxiosError(error)
      ? error.response?.data?.message
      : error instanceof Error
        ? error.message
        : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Failed to list premium orders.');
  }
}

// 91. POST /premium/orders (Place premium order)
async function placePremiumOrder(payload: { planId: string }) {
  try {
    const res = await http.post('/plans/orders', payload, {
      headers: { 'Content-Type': 'application/json' },
    });
    clearApiCache('/plans');
    clearApiCache('/premium');
    return res.data;
  } catch (error) {
    const message = axios.isAxiosError(error)
      ? error.response?.data?.message
      : error instanceof Error
        ? error.message
        : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Failed to place premium order.');
  }
}

// 92. PATCH /premium/orders/:premiumOrderId (Update premium order)
async function updatePremiumOrder(premiumOrderId: string, payload: { status: string }) {
  try {
    const res = await http.patch(`/plans/orders/${premiumOrderId}`, payload, {
      headers: { 'Content-Type': 'application/json' },
    });
    clearApiCache('/plans');
    clearApiCache('/premium');
    return res.data;
  } catch (error) {
    const message = axios.isAxiosError(error)
      ? error.response?.data?.message
      : error instanceof Error
        ? error.message
        : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Failed to update premium order.');
  }
}

/* ==========================================================================
   MODULE 17: SUPPORT (4 ENDPOINTS)
   ========================================================================== */

// 93. POST /support (Send demo or contact request)
async function sendSupportRequest(payload: {
  kind?: string;
  name: string;
  email: string;
  phone?: string;
  companyName?: string;
  message: string;
}) {
  try {
    const res = await http.post('/support', payload, {
      headers: { 'Content-Type': 'application/json' },
    });
    clearApiCache('/support');
    return res.data;
  } catch (error) {
    const message = axios.isAxiosError(error)
      ? error.response?.data?.message
      : error instanceof Error
        ? error.message
        : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Failed to submit support request.');
  }
}

// 94. GET /support (List support requests)
async function listSupportRequests(params?: { kind?: string; status?: string; search?: string; page?: number; limit?: number }) {
  try {
    return await deduplicatedGet('/support', { params }, 0);
  } catch (error) {
    const message = axios.isAxiosError(error)
      ? error.response?.data?.message
      : error instanceof Error
        ? error.message
        : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Failed to list support requests.');
  }
}

// 95. GET /support/:supportId (Get support request)
async function getSupportRequest(supportId: string) {
  try {
    return await deduplicatedGet(`/support/${supportId}`);
  } catch (error) {
    const message = axios.isAxiosError(error)
      ? error.response?.data?.message
      : error instanceof Error
        ? error.message
        : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Failed to get support request.');
  }
}

// 96. PATCH /support/:supportId (Update support request)
async function updateSupportRequest(supportId: string, payload: { status: string }) {
  try {
    const res = await http.patch(`/support/${supportId}`, payload, {
      headers: { 'Content-Type': 'application/json' },
    });
    clearApiCache('/support');
    return res.data;
  } catch (error) {
    const message = axios.isAxiosError(error)
      ? error.response?.data?.message
      : error instanceof Error
        ? error.message
        : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Failed to update support request.');
  }
}

/* ==========================================================================
   INTEGRATION ALIASES & HELPERS
   ========================================================================== */

function userToEmployee(u: any, rootCompany?: { id?: string; name?: string }): any {
  if (!u) return u;
  const roles = Array.isArray(u.roles) && u.roles.length ? u.roles : [u.role || 'EMPLOYEE'];
  return {
    ...u,
    employeeCode: u.employeeCode || `EMP-${(u.id || '').slice(0, 6).toUpperCase()}`,
    companyId: u.companyId || rootCompany?.id || '',
    companyName: u.companyName || rootCompany?.name || '',
    role: u.role || roles[0] || 'EMPLOYEE',
    roles,
    firstName: u.firstName || '',
    lastName: u.lastName || '',
    email: u.email || '',
    phone: u.phone || '',
    avatarUrl: u.avatarUrl || '',
    gender: u.gender || 'Other',
    status: u.status === 'Inactive' ? 'Inactive' : 'Active',
    departmentId: u.departmentId || '',
    departmentName: u.departmentName || 'General',
    designationId: u.designationId || '',
    designationTitle: u.designationTitle || u.role || 'Staff',
    customModules: Array.isArray(u.customModules) ? u.customModules : undefined,
    customPermissions: Array.isArray(u.customPermissions) ? u.customPermissions : undefined,
  };
}

function canListUsers() {
  const perm = cookiePermissionState('users.manage');
  if (perm === true) return true;
  if (typeof window !== 'undefined') {
    try {
      const rawUser = sessionStorage.getItem('hrms_auth_user_full') || getCookie('hrms_auth_user');
      if (rawUser) {
        const parsed = JSON.parse(rawUser);
        const mods = Array.isArray(parsed?.allowedModules) ? parsed.allowedModules : [];
        if (mods.includes('employees') || mods.includes('team-directory')) return true;
        const empMatrix = parsed?.permissionMatrix?.employees;
        if (Array.isArray(empMatrix) && empMatrix.length > 0) return true;
        if (empMatrix && typeof empMatrix === 'object' && Object.values(empMatrix).some(Boolean)) return true;
      }
    } catch { }
  }
  if (perm !== null) return perm;
  const role = String(getCookie('hrms_current_role') || '').toUpperCase();
  return ['ADMIN', 'SUPER_ADMIN', 'COMPANY_ADMIN', 'ORG_ADMIN', 'HR', 'HR_ADMIN'].includes(role);
}

async function getDashboard(params?: { page?: number; limit?: number }) {
  try {
    const data = await deduplicatedGet('/dashboard', params ? { params } : undefined, 15000);
    const staff = Array.isArray(data?.staff) ? data.staff.map(userToEmployee) : [];
    const staffNameById = new Map<string, string>(
      staff.map((emp: any) => [String(emp.id), `${emp.firstName || ''} ${emp.lastName || ''}`.trim()]),
    );
    const rootDate = typeof data?.date === 'string' ? data.date : undefined;
    const leaves = (Array.isArray(data?.leaves) ? data.leaves : []).map(backendLeaveToFrontend);
    const attendance = (Array.isArray(data?.attendance) ? data.attendance : []).map((row: any) => {
      const enrichedRow = {
        ...row,
        userName: row.userName || staffNameById.get(String(row.userId || '')) || undefined,
        workDate: row.workDate || rootDate,
      };
      const record = backendAttendanceToFrontend(enrichedRow);
      return {
        ...record,
        isOnBreak: row.state === 'break',
        isCompleted: row.state === 'done',
      };
    });
    const rawShift = data?.shiftSettings ?? null;
    const shiftSettings = rawShift
      ? {
        ...rawShift,
        targetHours:
          rawShift.targetHours ??
          (rawShift.targetMinutes !== undefined
            ? Math.round((Number(rawShift.targetMinutes || 0) / 60) * 10) / 10
            : undefined),
      }
      : null;
    return {
      role: data?.role,
      date: rootDate,
      stats: data?.stats || {},
      employees: staff,
      leaves,
      attendance,
      notices: Array.isArray(data?.notices) ? data.notices : [],
      celebrations: Array.isArray(data?.celebrations)
        ? data.celebrations
        : Array.isArray(data?.celebration)
          ? data.celebration
          : [],
      holidays: Array.isArray(data?.holidays) ? data.holidays : [],
      events: Array.isArray(data?.events)
        ? data.events
        : Array.isArray(data?.calendarEvents)
          ? data.calendarEvents
          : [],
      leaveBalance: data?.leaveBalance ?? data?.stats?.leaveBalance ?? null,
      pagination: data?.pagination ?? data?.staffPagination ?? null,
      meetings: Array.isArray(data?.meetings) ? data.meetings : [],
      payslips: Array.isArray(data?.payslips) ? data.payslips : [],
      tasks: Array.isArray(data?.tasks) ? data.tasks : [],
      shiftSettings,
      designations: Array.isArray(data?.designations) ? data.designations : [],
      photoRequests: Array.isArray(data?.photoRequests) ? data.photoRequests : [],
      companies: Array.isArray(data?.companies) ? data.companies : [],
      plans: Array.isArray(data?.plans) ? data.plans : [],
      orders: Array.isArray(data?.orders) ? data.orders : [],
      support: Array.isArray(data?.support) ? data.support : [],
      charts: data?.charts || null,
    };
  } catch (error) {
    const message = axios.isAxiosError(error)
      ? error.response?.data?.message
      : error instanceof Error
        ? error.message
        : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Dashboard could not be loaded.');
  }
}

function extractPaginationMeta(res: any, itemCount: number, fallbackPage = 1, fallbackLimit = 10) {
  const totalRaw =
    res?.total ??
    res?.totalCount ??
    res?.count ??
    res?.meta?.total ??
    res?.meta?.totalCount ??
    res?.pagination?.total ??
    res?.pagination?.totalCount;
  const total = typeof totalRaw === 'number' && Number.isFinite(totalRaw) ? totalRaw : itemCount;
  const pageRaw = res?.page ?? res?.currentPage ?? res?.meta?.page ?? res?.pagination?.page;
  const page = typeof pageRaw === 'number' && pageRaw > 0 ? pageRaw : fallbackPage;
  const totalPagesRaw = res?.totalPages ?? res?.meta?.totalPages ?? res?.pagination?.totalPages;
  const totalPages =
    typeof totalPagesRaw === 'number' && totalPagesRaw > 0
      ? totalPagesRaw
      : Math.max(1, Math.ceil(total / Math.max(1, fallbackLimit)));
  return { total, page, totalPages };
}

async function listUsersPaginated(params?: {
  page?: number;
  limit?: number;
  search?: string;
  status?: string;
  companyId?: string;
}) {
  const page = params?.page || 1;
  const limit = params?.limit || 10;
  try {
    if (!canListUsers()) {
      return { employees: [], total: 0, page: 1, totalPages: 1 };
    }
    const res = await listUsers({ ...params, page, limit });
    const users = Array.isArray(res?.data) ? res.data : Array.isArray(res?.users) ? res.users : Array.isArray(res) ? res : [];
    const mapped = users.map((u: any) => userToEmployee(u, res?.company));
    const meta = extractPaginationMeta(res, mapped.length, page, limit);
    return { employees: mapped, ...meta };
  } catch {
    return { employees: [], total: 0, page, totalPages: 1 };
  }
}

async function listLeavesPaginated(params?: {
  page?: number;
  limit?: number;
  userId?: string;
  status?: string;
  year?: number | string;
  month?: number | string;
  search?: string;
}) {
  const page = params?.page || 1;
  const limit = params?.limit || 10;
  try {
    const res = await deduplicatedGet('/apply-leave', { params: { ...params, page, limit } });
    const rawList = Array.isArray(res)
      ? res
      : Array.isArray(res?.leaves)
        ? res.leaves
        : Array.isArray(res?.data)
          ? res.data
          : [];
    const mapped = rawList.map(backendLeaveToFrontend);
    const meta = extractPaginationMeta(res, mapped.length, page, limit);
    let balance = res?.balance || null;
    if (balance && Array.isArray(balance.data) && Array.isArray(res?.applyOptions) && res.applyOptions.length > 0) {
      const optionById = new Map<string, { preDays?: number | null; postDays?: number | null }>();
      for (const opt of res.applyOptions) {
        if (opt && opt.id) {
          optionById.set(String(opt.id), {
            preDays: opt.preDays ?? null,
            postDays: opt.postDays ?? null,
          });
        }
      }
      balance = {
        ...balance,
        data: balance.data.map((item: any) => {
          const opt = optionById.get(String(item?.id || ''));
          return opt ? { ...item, ...opt } : item;
        }),
      };
    }
    return { leaves: mapped, balance, ...meta };
  } catch {
    return { leaves: [], balance: null, total: 0, page, totalPages: 1 };
  }
}

async function listAttendancePaginated(params?: {
  page?: number;
  limit?: number;
  date?: string;
  startDate?: string;
  endDate?: string;
  month?: number | string;
  year?: number | string;
  userId?: string;
  search?: string;
}) {
  const page = params?.page || 1;
  const limit = params?.limit || 10;
  try {
    const res = await listAttendance({ ...params, page, limit });
    const rawList = Array.isArray(res)
      ? res
      : Array.isArray(res?.attendance)
        ? res.attendance
        : Array.isArray(res?.records)
          ? res.records
          : Array.isArray(res?.data)
            ? res.data
            : [];
    const mapped = rawList.map((row: any) => backendAttendanceToFrontend(row, res?.employee));
    const meta = extractPaginationMeta(res, mapped.length, page, limit);
    return { records: mapped, summary: res?.summary || null, ...meta };
  } catch {
    return { records: [], summary: null, total: 0, page, totalPages: 1 };
  }
}

async function getAttendanceStaff() {
  const managePerm = cookiePermissionState('attendance.manage');
  const companyPerm = cookiePermissionState('company.manage');
  if (managePerm !== null || companyPerm !== null) {
    if (managePerm !== true && companyPerm !== true) return [];
  } else {
    const role = String(getCookie('hrms_current_role') || '').toUpperCase();
    if (!['ADMIN', 'SUPER_ADMIN', 'COMPANY_ADMIN', 'ORG_ADMIN', 'HR', 'HR_ADMIN'].includes(role)) {
      return [];
    }
  }
  try {
    const res = await deduplicatedGet('/attendance', { params: { type: 'staff' } });
    const users = Array.isArray(res?.data) ? res.data : Array.isArray(res) ? res : [];
    return users.map(userToEmployee);
  } catch {
    return [];
  }
}

async function getPayrollStaff() {
  const managePerm = cookiePermissionState('payroll.manage');
  const companyPerm = cookiePermissionState('company.manage');
  if (managePerm !== null || companyPerm !== null) {
    if (managePerm !== true && companyPerm !== true) return [];
  } else {
    const role = String(getCookie('hrms_current_role') || '').toUpperCase();
    if (!['ADMIN', 'SUPER_ADMIN', 'COMPANY_ADMIN', 'ORG_ADMIN', 'HR', 'HR_ADMIN'].includes(role)) {
      return [];
    }
  }
  try {
    const res = await deduplicatedGet('/payroll', { params: { type: 'staff' } });
    const users = Array.isArray(res?.data) ? res.data : Array.isArray(res) ? res : [];
    return users.map(userToEmployee);
  } catch {
    return [];
  }
}

async function getEmployees() {
  if (!canListUsers()) return [];
  try {
    const res = await listUsers({ limit: 100 });
    const users = Array.isArray(res?.data) ? res.data : Array.isArray(res?.users) ? res.users : Array.isArray(res) ? res : [];
    return users.map((u: any) => userToEmployee(u, res?.company));
  } catch {
    return [];
  }
}

async function listCompanyDirectory() {
  const sanitizeDirectoryUser = (u: any) => {
    const mapped = userToEmployee(u);
    return {
      id: mapped?.id || '',
      userId: mapped?.userId || mapped?.id || '',
      employeeId: mapped?.employeeId || mapped?.id || '',
      employeeCode: mapped?.employeeCode || '',
      companyId: mapped?.companyId || '',
      companyName: mapped?.companyName || '',
      role: mapped?.role || 'EMPLOYEE',
      firstName: mapped?.firstName || '',
      lastName: mapped?.lastName || '',
      name: mapped?.name || '',
      email: mapped?.email || '',
      phone: mapped?.phone || '',
      avatarUrl: mapped?.avatarUrl || '',
      status: mapped?.status || 'Active',
      departmentId: mapped?.departmentId || '',
      departmentName: mapped?.departmentName || 'General',
      designationId: mapped?.designationId || '',
      designationTitle: mapped?.designationTitle || mapped?.role || 'Staff',
      teamId: mapped?.teamId || '',
      teamName: mapped?.teamName || '',
      reportingManagerId: mapped?.reportingManagerId || '',
      reportingManagerName: mapped?.reportingManagerName || '',
      joiningDate: mapped?.joiningDate || mapped?.createdAt || '',
    };
  };

  try {
    const dirRes = await deduplicatedGet('/employees/directory');
    const dirUsers = Array.isArray(dirRes?.data)
      ? dirRes.data
      : Array.isArray(dirRes?.employees)
        ? dirRes.employees
        : Array.isArray(dirRes?.users)
          ? dirRes.users
          : Array.isArray(dirRes)
            ? dirRes
            : [];
    if (dirUsers.length > 0) return dirUsers.map(sanitizeDirectoryUser);
  } catch {
    // Fallback to /users when /employees/directory is not present
  }

  try {
    const res = await deduplicatedGet('/users', { params: { limit: 100 } });
    const users = Array.isArray(res?.data)
      ? res.data
      : Array.isArray(res?.users)
        ? res.users
        : Array.isArray(res)
          ? res
          : [];
    return users.map(sanitizeDirectoryUser);
  } catch {
    return [];
  }
}

async function createEmployee(data: any) {
  return createUser({
    firstName: data.firstName || '',
    lastName: data.lastName || '',
    email: data.email || '',
    phone: data.phone || undefined,
    gender: data.gender || undefined,
    dateOfBirth: data.dateOfBirth || undefined,
    address: data.address || undefined,
    role: data.role || 'EMPLOYEE',
    roles: Array.isArray(data.roles) ? data.roles : undefined,
    status: data.status || 'Active',
    photo: data.photo || undefined,
    faceDescriptor: data.faceDescriptor || undefined,
    companyId: data.companyId || undefined,
    password: data.password || undefined,
    salary: data.salary || undefined,
  });
}

async function deleteEmployee(id: string) {
  try {
    const response = await http.delete(`/users/${id}`);
    clearApiCache('/users');
    return response.data;
  } catch (error) {
    const message = axios.isAxiosError(error)
      ? error.response?.data?.message
      : error instanceof Error
        ? error.message
        : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Employee could not be deleted.');
  }
}

const deleteUser = deleteEmployee;

async function updateEmployee(id: string, data: Record<string, unknown>) {
  const payload: Record<string, unknown> = {};
  for (const key of ['firstName', 'lastName', 'email', 'phone', 'gender', 'dateOfBirth', 'address', 'role', 'roles', 'status']) {
    if (data[key] !== undefined) payload[key] = data[key];
  }
  if (!Object.keys(payload).length) {
    return { message: 'Nothing to update.' };
  }
  try {
    const response = await http.patch(`/users/${id}`, payload, { headers: { 'Content-Type': 'application/json' } });
    clearApiCache('/users');
    return response.data;
  } catch (error) {
    const message = axios.isAxiosError(error)
      ? error.response?.data?.message
      : error instanceof Error
        ? error.message
        : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'User could not be updated.');
  }
}

async function updateEmployeeAccess(
  id: string,
  payload: { customModules: string[] | null; customPermissions: string[] | null },
) {
  try {
    const response = await http.patch(`/users/${id}/access`, payload, {
      headers: { 'Content-Type': 'application/json' },
    });
    clearApiCache('/users');
    return response.data;
  } catch (error) {
    const message = axios.isAxiosError(error)
      ? error.response?.data?.message
      : error instanceof Error
        ? error.message
        : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Employee access could not be updated.');
  }
}

async function getGlobalEmployeeAccess(roleScope: 'ALL_NON_ADMIN' | 'EMPLOYEE' = 'ALL_NON_ADMIN') {
  try {
    return await deduplicatedGet('/users/access/global', {
      params: { roleScope },
    }, 5000);
  } catch (error) {
    const message = axios.isAxiosError(error)
      ? error.response?.data?.message
      : error instanceof Error
        ? error.message
        : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Global access settings could not be loaded.');
  }
}

async function updateGlobalEmployeeAccess(payload: {
  featureKey: string;
  enabled: boolean;
  roleScope?: 'ALL_NON_ADMIN' | 'EMPLOYEE';
}) {
  try {
    const response = await http.patch('/users/access/global', payload, {
      headers: { 'Content-Type': 'application/json' },
    });
    clearApiCache('/users');
    return response.data;
  } catch (error) {
    const message = axios.isAxiosError(error)
      ? error.response?.data?.message
      : error instanceof Error
        ? error.message
        : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Global access could not be updated.');
  }
}

export type RolePermissionAction = 'view' | 'create' | 'edit' | 'delete' | 'approve' | 'manage';
export type RolePermissionMatrix = Record<string, Partial<Record<RolePermissionAction, boolean>>>;

export interface RolePermissionCatalogItem {
  id: string;
  label: string;
  description: string;
  category: string;
  actions: RolePermissionAction[];
}

export interface RolePermissionConfig {
  role: 'HR' | 'EMPLOYEE' | 'TEAM_LEADER' | 'MANAGER';
  label: string;
  description: string;
  isCustomized: boolean;
  modules: string[];
  permissions: string[];
  matrix: RolePermissionMatrix;
  defaultMatrix: RolePermissionMatrix;
  userCount: number;
  customOverrideCount: number;
  updatedAt: string | null;
}

async function getRolePermissions(companyId?: string) {
  try {
    return await deduplicatedGet('/users/role-permissions', {
      params: companyId ? { companyId } : undefined,
    }, 5000) as {
      companyId: string;
      actions: RolePermissionAction[];
      catalog: RolePermissionCatalogItem[];
      roles: RolePermissionConfig[];
    };
  } catch (error) {
    const message = axios.isAxiosError(error)
      ? error.response?.data?.message
      : error instanceof Error
        ? error.message
        : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Role permissions could not be loaded.');
  }
}

async function saveRolePermissions(
  role: 'HR' | 'EMPLOYEE' | 'TEAM_LEADER' | 'MANAGER',
  payload: { matrix: RolePermissionMatrix; overwriteCustom?: boolean; companyId?: string },
) {
  try {
    const response = await http.patch(`/users/role-permissions/${role}`, payload, {
      headers: { 'Content-Type': 'application/json' },
    });
    clearApiCache('/users');
    return response.data;
  } catch (error) {
    const message = axios.isAxiosError(error)
      ? error.response?.data?.message
      : error instanceof Error
        ? error.message
        : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Role permissions could not be saved.');
  }
}

async function resetRolePermissions(
  role: 'HR' | 'EMPLOYEE' | 'TEAM_LEADER' | 'MANAGER',
  payload?: { overwriteCustom?: boolean; companyId?: string },
) {
  try {
    const response = await http.post(`/users/role-permissions/${role}/reset`, payload || {}, {
      headers: { 'Content-Type': 'application/json' },
    });
    clearApiCache('/users');
    return response.data;
  } catch (error) {
    const message = axios.isAxiosError(error)
      ? error.response?.data?.message
      : error instanceof Error
        ? error.message
        : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Role permissions could not be reset.');
  }
}

/* ==========================================================================
   ADVANCED LEAVE MANAGEMENT & POLICY ENGINE APIs
   ========================================================================== */
async function listLeavePolicies(leaveTypeId?: string) {
  const data = await deduplicatedGet('/leave-policies', { params: leaveTypeId ? { leaveTypeId } : undefined }, 4000);
  return Array.isArray(data) ? data : [];
}
async function previewLeavePolicy(payload: Record<string, unknown>) {
  const res = await http.post('/leave-policies/preview', payload);
  return res.data;
}
async function createLeavePolicy(payload: Record<string, unknown>) {
  const res = await http.post('/leave-policies', payload);
  clearApiCache('/leave-policies');
  clearApiCache('/leave-management');
  return res.data;
}
async function updateLeavePolicy(id: string, payload: Record<string, unknown>) {
  const res = await http.put(`/leave-policies/${id}`, payload);
  clearApiCache('/leave-policies');
  clearApiCache('/leave-management');
  return res.data;
}
async function deleteLeavePolicy(id: string) {
  const res = await http.delete(`/leave-policies/${id}`);
  clearApiCache('/leave-policies');
  clearApiCache('/leave-management');
  return res.data;
}
async function getLeavePolicyVersions(id: string) {
  const data = await deduplicatedGet(`/leave-policies/${id}/versions`, undefined, 4000);
  return Array.isArray(data) ? data : [];
}
async function getLeaveManagementDashboard(year?: number) {
  return await deduplicatedGet('/leave-management/dashboard', { params: year ? { year } : undefined }, 4000);
}
async function getLeaveBalances(params?: { userId?: string; leaveTypeId?: string; year?: number; search?: string }) {
  const data = await deduplicatedGet('/leave-management/balances', { params }, 4000);
  return Array.isArray(data) ? data : [];
}
async function getMyLeaveBalances(year?: number) {
  const data = await deduplicatedGet('/leave-management/balances', { params: { type: 'me', ...(year ? { year } : {}) } }, 4000);
  return Array.isArray(data) ? data : [];
}
async function allocateLeavesBulk(payload: { userIds: string[]; leaveTypeId: string; days: number; year?: number; note?: string }) {
  const res = await http.post('/leave-management/allocations', payload);
  clearApiCache('/leave-management');
  return res.data;
}
async function adjustLeaveBalance(payload: { userId: string; leaveTypeId: string; days: number; year?: number; note?: string }) {
  const res = await http.post('/leave-management/balances/adjust', payload);
  clearApiCache('/leave-management');
  return res.data;
}
async function getLeaveTransactions(params?: { userId?: string; leaveTypeId?: string; txType?: string; year?: number; page?: number; limit?: number }) {
  return await deduplicatedGet('/leave-management/transactions', { params }, 4000);
}
async function calculateLeaveBreakdown(payload: { leaveType: string; startDate: string; endDate: string; days?: Array<{ date: string; portion: string }>; userId?: string }) {
  const res = await http.post('/leave-management/calculate-preview', payload);
  return res.data;
}
async function listCarryForwardRecords(year?: number) {
  const data = await deduplicatedGet('/leave-management/carry-forward', { params: year ? { year } : undefined }, 4000);
  return Array.isArray(data) ? data : [];
}
async function processCarryForwardRun(fromYear: number) {
  const res = await http.post('/leave-management/carry-forward/process', { fromYear });
  clearApiCache('/leave-management');
  return res.data;
}
async function listLeaveEncashments(params?: { userId?: string; status?: string }) {
  const data = await deduplicatedGet('/leave-management/encashments', { params }, 4000);
  return Array.isArray(data) ? data : [];
}
async function requestLeaveEncashment(payload: { leaveTypeId: string; days: number; reason?: string; payrollMonth?: string }) {
  const res = await http.post('/leave-management/encashments', payload);
  clearApiCache('/leave-management');
  return res.data;
}
async function decideLeaveEncashment(id: string, action: 'approve' | 'reject', response?: string) {
  const res = await http.post(`/leave-management/encashments/${id}/action`, { type: action, response });
  clearApiCache('/leave-management');
  return res.data;
}
async function listLeaveCompOffs(params?: { userId?: string; status?: string }) {
  const data = await deduplicatedGet('/leave-management/comp-off', { params }, 4000);
  return Array.isArray(data) ? data : [];
}
async function requestLeaveCompOff(payload: { workedDate: string; days?: number; reason?: string }) {
  const res = await http.post('/leave-management/comp-off', payload);
  clearApiCache('/leave-management');
  return res.data;
}
async function decideLeaveCompOff(id: string, action: 'approve' | 'reject', response?: string) {
  const res = await http.post(`/leave-management/comp-off/${id}/action`, { type: action, response });
  clearApiCache('/leave-management');
  return res.data;
}
async function getLeaveCalendar(year: number, month: number) {
  return await deduplicatedGet('/leave-management/calendar', { params: { year, month } }, 4000);
}
async function getLeavePayrollSettings() {
  return await deduplicatedGet('/leave-management/payroll-settings', undefined, 4000);
}
async function saveLeavePayrollSettings(payload: Record<string, unknown>) {
  const res = await http.put('/leave-management/payroll-settings', payload);
  clearApiCache('/leave-management');
  return res.data;
}
async function getLeaveSchedulerHistory() {
  const data = await deduplicatedGet('/leave-management/scheduler-history', undefined, 4000);
  return Array.isArray(data) ? data : [];
}
async function runLeaveSchedulerNow() {
  const res = await http.post('/leave-management/scheduler/run', {});
  clearApiCache('/leave-management');
  return res.data;
}
async function getLeaveAuditLogs() {
  const data = await deduplicatedGet('/leave-management/audit-logs', undefined, 4000);
  return Array.isArray(data) ? data : [];
}

export interface AuditLogListParams {
  page?: number;
  limit?: number;
  search?: string;
  userId?: string;
  role?: string;
  module?: string;
  action?: string;
  status?: string;
  severity?: string;
  ipAddress?: string;
  startDate?: string;
  endDate?: string;
  sortOrder?: 'asc' | 'desc';
}

async function getAuditLogs(params: AuditLogListParams = {}, signal?: AbortSignal) {
  const response = await http.get('/v1/admin/audit-logs', { params, signal });
  return response.data;
}

async function getAuditLogDetails(id: string, signal?: AbortSignal) {
  const response = await http.get(`/v1/admin/audit-logs/${encodeURIComponent(id)}`, { signal });
  return response.data;
}

async function exportAuditLogs(params: AuditLogListParams = {}, format: 'xlsx' | 'csv' = 'xlsx') {
  const response = await http.get('/v1/admin/audit-logs/export', {
    params: { ...params, format },
    responseType: 'blob',
  });
  return response.data as Blob;
}
async function getLeaveReport(year: number, month?: number) {
  const data = await deduplicatedGet('/leave-management/reports', { params: { year, ...(month ? { month } : {}) } }, 4000);
  return Array.isArray(data) ? data : [];
}
export function getLeaveReportExportUrl(year: number, month?: number) {
  return `/api/leave-management/reports/export?year=${year}${month ? `&month=${month}` : ''}`;
}

async function deactivateEmployee(id: string) {
  try {
    const response = await http.patch(
      `/users/${id}`,
      { status: 'Inactive' },
      { headers: { 'Content-Type': 'application/json' } },
    );
    clearApiCache('/users');
    return response.data;
  } catch (error) {
    const message = axios.isAxiosError(error)
      ? error.response?.data?.message
      : error instanceof Error
        ? error.message
        : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Employee could not be deactivated.');
  }
}

async function activateEmployee(id: string) {
  try {
    const response = await http.patch(
      `/users/${id}`,
      { status: 'Active' },
      { headers: { 'Content-Type': 'application/json' } },
    );
    clearApiCache('/users');
    return response.data;
  } catch (error) {
    const message = axios.isAxiosError(error)
      ? error.response?.data?.message
      : error instanceof Error
        ? error.message
        : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Employee could not be activated.');
  }
}

async function getNextEmployeeCode() {
  return `EMP-${Math.floor(100000 + Math.random() * 900000)}`;
}

async function uploadProfilePhoto(file: File, faceDescriptor?: number[] | null) {
  try {
    const descriptor = faceDescriptor === null
      ? null
      : (faceDescriptor || await (await import('./faceMatch')).assertFaceInPhoto(file));
    const form = new FormData();
    form.append('photo', file);
    if (descriptor?.length) form.append('faceDescriptor', JSON.stringify(descriptor));
    const response = await http.post('/users/profile/photo', form);
    clearApiCache('/users');
    return response.data as { message?: string; avatarUrl?: string; photoChangeAllowed?: boolean };
  } catch (error) {
    const message = axios.isAxiosError(error)
      ? error.response?.data?.message
      : error instanceof Error
        ? error.message
        : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Profile photo could not be uploaded.');
  }
}

async function uploadEmployeePhoto(userId: string, file: File) {
  try {
    const form = new FormData();
    form.append('photo', file);
    const response = await http.post(`/users/${userId}/photo`, form);
    clearApiCache('/users');
    return response.data as { message?: string; avatarUrl?: string };
  } catch (error) {
    const message = axios.isAxiosError(error)
      ? error.response?.data?.message
      : error instanceof Error
        ? error.message
        : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Employee photo could not be updated.');
  }
}

async function getPhotoAccess() {
  try {
    return await deduplicatedGet('/users/profile/photo-access', undefined, 5000) as {
      canUpload: boolean;
      locked: boolean;
      requestStatus: string | null;
    };
  } catch (error) {
    const message = axios.isAxiosError(error)
      ? error.response?.data?.message
      : error instanceof Error
        ? error.message
        : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Photo access could not be loaded.');
  }
}

async function requestPhotoChange() {
  try {
    const response = await http.post('/users/profile/photo-request', {}, { headers: { 'Content-Type': 'application/json' } });
    clearApiCache('/users/profile/photo-access');
    clearApiCache('/users/photo-requests');
    return response.data as { message: string; status: string };
  } catch (error) {
    const message = axios.isAxiosError(error)
      ? error.response?.data?.message
      : error instanceof Error
        ? error.message
        : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Photo change request could not be sent.');
  }
}

async function listPhotoRequests() {
  try {
    const data = await deduplicatedGet('/users/photo-requests', undefined, 5000);
    return (Array.isArray(data) ? data : []) as Array<{ id: string; userId: string; userName: string; role: string; email: string }>;
  } catch (error) {
    const message = axios.isAxiosError(error)
      ? error.response?.data?.message
      : error instanceof Error
        ? error.message
        : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Photo requests could not be loaded.');
  }
}

async function reviewPhotoRequest(id: string, approve: boolean) {
  try {
    const response = await http.post(`/users/photo-requests/${id}/action`, { type: approve ? 'approve' : 'reject' }, { headers: { 'Content-Type': 'application/json' } });
    clearApiCache('/users');
    return response.data as { message: string };
  } catch (error) {
    const message = axios.isAxiosError(error)
      ? error.response?.data?.message
      : error instanceof Error
        ? error.message
        : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Photo request could not be updated.');
  }
}

async function getDocuments(userId?: string, search?: string) {
  try {
    const params: { userId?: string; search?: string } = {};
    if (userId) params.userId = userId;
    if (search?.trim()) params.search = search.trim();
    const res = await listDocuments(Object.keys(params).length ? params : undefined);
    const raw = Array.isArray(res?.data) ? res.data : Array.isArray(res?.documents) ? res.documents : Array.isArray(res) ? res : [];
    return raw.map(backendDocToEmployeeDocument).filter(Boolean);
  } catch {
    return [];
  }
}

async function uploadDocumentFile(data: FormData | { title: string; file: File; userId?: string; companyId?: string }) {
  return createDocument(data);
}

async function verifyDocument(id: string, status: string) {
  return updateDocument(id, { status });
}

// Attendance aliases mapping directly to collection endpoints
const clockIn = (data?: { workMode?: string; note?: string; latitude?: number; longitude?: number; accuracy?: number; faceDescriptor?: number[]; photo?: string }) => clock({ flag: 'clock-in', ...data });
const checkIn = clockIn;
const clockOut = (data?: { workMode?: string; note?: string; latitude?: number; longitude?: number; accuracy?: number; faceDescriptor?: number[]; photo?: string }) => clock({ flag: 'clock-out', ...data });
const checkOut = clockOut;
const startWork = clockIn;
const stopWork = clockOut;
const startBreak = (data?: { workMode?: string; note?: string; latitude?: number; longitude?: number; accuracy?: number; faceDescriptor?: number[]; photo?: string }) => clock({ flag: 'break-in', ...data });
const endBreak = (data?: { workMode?: string; note?: string; latitude?: number; longitude?: number; accuracy?: number; faceDescriptor?: number[]; photo?: string }) => clock({ flag: 'break-out', ...data });
const resumeBreak = endBreak;
const toggleBreak = startBreak;
const getWorkStatus = getAttendanceLogic;

async function getWorkHistory(page = 1, limit = 100) {
  try {
    return await deduplicatedGet('/attendance', { params: { page, limit, date: 'all' } });
  } catch {
    return { sessions: [] };
  }
}

async function getAttendance(params?: any) {
  try {
    const res = await listAttendance(params);
    const rawList = Array.isArray(res)
      ? res
      : Array.isArray(res?.data)
        ? res.data
        : Array.isArray(res?.attendance)
          ? res.attendance
          : Array.isArray(res?.sessions)
            ? res.sessions
            : Array.isArray(res?.records)
              ? res.records
              : [];
    const targetEmployeeId = String(params?.employeeId || params?.userId || '').trim();
    const mapped = rawList.map((row: any) => backendAttendanceToFrontend(row, res?.employee));
    if (!targetEmployeeId) return mapped;
    return mapped.filter((row: any) => String(row?.employeeId || row?.userId || '') === targetEmployeeId);
  } catch {
    return [];
  }
}

async function getEmployeeAttendancePage(params: {
  employeeId: string;
  month?: number | string;
  year?: number | string;
  limit?: number;
  page?: number;
}) {
  const res = await listAttendance(params);
  const rawList = Array.isArray(res?.data) ? res.data : Array.isArray(res) ? res : [];
  const targetId = String(params.employeeId).trim();
  const rootEmp = res?.employee && String(res.employee.id) === targetId ? res.employee : { id: targetId };
  const records = rawList
    .map((row: any) => backendAttendanceToFrontend(row, rootEmp))
    .filter((row: any) => String(row?.employeeId || row?.userId || '') === targetId);
  return {
    records,
    employeeSummary: res?.employeeSummary || null,
    employee: res?.employee || null,
    serverTime: res?.serverTime || null,
  };
}

// Leave aliases
const getLeaves = listLeaves;
const getLeaveTypes = listLeaveTypes;
const approveLeave = (leaveId: string, ...args: any[]) =>
  acceptLeave(leaveId, ...args);

// Attendance settings & holidays aliases
const getSettings = getAttendanceSettings;
const updateSettings = saveAttendanceSettings;
const getHolidays = listHolidays;
const createHoliday = addHoliday;

// Regularization mapping to correctAttendance or updateAttendance
async function regularizeAttendance(payload: {
  id?: string;
  attendanceId?: string;
  employeeId?: string;
  date?: string;
  status?: string;
  remarks?: string;
  workMode?: string;
  checkIn?: string;
  checkOut?: string;
}) {
  const attId = payload.attendanceId || payload.id;
  if (attId) {
    return correctAttendance(attId, {
      reason: payload.remarks || 'Attendance Regularization',
      status: payload.status || 'Present',
      workMode: payload.workMode || 'Office',
      punches: [
        ...(payload.checkIn ? [{ type: 'IN', punchedAt: `${payload.date || new Date().toISOString().split('T')[0]}T${payload.checkIn}:00` }] : []),
        ...(payload.checkOut ? [{ type: 'OUT', punchedAt: `${payload.date || new Date().toISOString().split('T')[0]}T${payload.checkOut}:00` }] : []),
      ],
    });
  }
  return { success: true };
}

// WFH Requests (Day-wise Work From Home)
async function listFaceKioskUsers() {
  try {
    const data = await deduplicatedGet('/users/face-kiosk-users', undefined, 5000);
    return Array.isArray(data) ? data : (data?.data || []);
  } catch {
    return [];
  }
}

async function createFaceKioskUser(payload: {
  firstName: string;
  lastName: string;
  email: string;
  password: string;
}) {
  try {
    const res = await http.post('/users/face-kiosk-user', payload, {
      headers: { 'Content-Type': 'application/json' },
    });
    clearApiCache('/users');
    return res.data;
  } catch (error) {
    const message = axios.isAxiosError(error) ? error.response?.data?.message : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Failed to create Face Kiosk user.');
  }
}

async function getAppClockSetting(userId?: string) {
  try {
    return await deduplicatedGet('/attendance/config', {
      params: userId ? { type: 'app-clock', userId } : { type: 'app-clock' },
    }, 5000) as { userId?: string; companyId: string; appClockEnabled: boolean; updatedAt?: string | null };
  } catch {
    return { userId: userId || '', companyId: '', appClockEnabled: false, updatedAt: null };
  }
}

async function saveAppClockSetting(enabled: boolean, userId?: string) {
  try {
    const res = await http.patch(
      '/attendance/config',
      userId ? { type: 'app-clock', userId, enabled } : { type: 'app-clock', enabled },
      { headers: { 'Content-Type': 'application/json' } },
    );
    clearApiCache('/attendance');
    clearApiCache('/users');
    return res.data as { message: string; userId?: string; companyId: string; appClockEnabled: boolean; updatedAt?: string | null };
  } catch (error) {
    const message = axios.isAxiosError(error) ? error.response?.data?.message : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Failed to update app clock-in setting.');
  }
}

async function getTodayCelebrations() {
  try {
    const data = await deduplicatedGet('/attendance', { params: { type: 'celebrations' } }, 5000);
    return Array.isArray(data) ? data : (data?.data || []);
  } catch {
    return [];
  }
}

async function getMyWfhToday() {
  try {
    return await deduplicatedGet('/attendance/wfh-requests', { params: { type: 'today' } }, 5000) as {
      isWfhToday: boolean;
      date: string;
      request?: any;
    };
  } catch {
    return { isWfhToday: false, date: '' };
  }
}

async function listWfhRequests(params?: { status?: string; userId?: string }) {
  try {
    const data = await deduplicatedGet('/attendance/wfh-requests', { params });
    return Array.isArray(data) ? data : (data?.data || []);
  } catch (error) {
    const message = axios.isAxiosError(error) ? error.response?.data?.message : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Failed to load WFH requests.');
  }
}

async function createWfhRequest(payload: { startDate: string; endDate?: string; reason: string }) {
  try {
    const res = await http.post('/attendance/wfh-requests', payload, {
      headers: { 'Content-Type': 'application/json' },
    });
    clearApiCache('/attendance');
    return res.data;
  } catch (error) {
    const message = axios.isAxiosError(error) ? error.response?.data?.message : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Failed to submit WFH request.');
  }
}

async function acceptWfhRequest(id: string, response?: string) {
  try {
    const res = await http.post(`/attendance/wfh-requests/${id}/action`, {
      type: 'accept',
      response: (response || '').trim() || 'Approved.',
    });
    clearApiCache('/attendance');
    return res.data;
  } catch (error) {
    const message = axios.isAxiosError(error) ? error.response?.data?.message : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Failed to approve WFH request.');
  }
}

async function rejectWfhRequest(id: string, response?: string) {
  try {
    const res = await http.post(`/attendance/wfh-requests/${id}/action`, {
      type: 'reject',
      response: (response || '').trim() || 'Rejected.',
    });
    clearApiCache('/attendance');
    return res.data;
  } catch (error) {
    const message = axios.isAxiosError(error) ? error.response?.data?.message : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Failed to reject WFH request.');
  }
}

async function cancelWfhRequest(id: string) {
  try {
    const res = await http.post(`/attendance/wfh-requests/${id}/action`, { type: 'cancel' });
    clearApiCache('/attendance');
    return res.data;
  } catch (error) {
    const message = axios.isAxiosError(error) ? error.response?.data?.message : undefined;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || 'Failed to cancel WFH request.');
  }
}

async function getMe() {
  return getProfile();
}

async function getMyCompany() {
  try {
    const profile = await getProfile();
    if (!profile?.company) return null;
    const company = { ...profile.company };
    const role = String(profile?.user?.role || '').trim().toUpperCase();
    if (
      ['ADMIN', 'SUPER_ADMIN', 'COMPANY_ADMIN', 'ORG_ADMIN'].includes(role) &&
      profile?.user?.avatarUrl &&
      !company.adminAvatarUrl &&
      !company.logoUrl
    ) {
      company.adminAvatarUrl = profile.user.avatarUrl;
    } else if (!company.adminAvatarUrl && !company.logoUrl) {
      const adminRoles = ['ADMIN', 'SUPER_ADMIN', 'COMPANY_ADMIN', 'ORG_ADMIN'];
      const pickAvatar = (entry: any) =>
        entry?.avatarUrl ||
        entry?.avatar ||
        entry?.profileImage ||
        entry?.user?.avatarUrl ||
        entry?.employee?.avatarUrl ||
        '';
      const findAdminAvatar = (list: any[]) => {
        const match = list.find((s: any) => {
          const r = String(s?.role || s?.user?.role || '').trim().toUpperCase();
          return adminRoles.includes(r) && Boolean(pickAvatar(s));
        });
        return match ? pickAvatar(match) : '';
      };

      try {
        const staffRes = await listStaffThreads();
        const staffList = Array.isArray(staffRes)
          ? staffRes
          : Array.isArray(staffRes?.staff)
            ? staffRes.staff
            : Array.isArray(staffRes?.data)
              ? staffRes.data
              : Array.isArray(staffRes?.items)
                ? staffRes.items
                : Array.isArray(staffRes?.users)
                  ? staffRes.users
                  : [];
        const foundAvatar = findAdminAvatar(staffList);
        if (foundAvatar) {
          company.adminAvatarUrl = foundAvatar;
        }
      } catch {
        // ignore if /chat/staff is unavailable
      }

      if (!company.adminAvatarUrl) {
        try {
          const dirRes = await listCompanyDirectory();
          const dirList = Array.isArray(dirRes)
            ? dirRes
            : Array.isArray(dirRes?.users)
              ? dirRes.users
              : Array.isArray(dirRes?.employees)
                ? dirRes.employees
                : Array.isArray(dirRes?.data)
                  ? dirRes.data
                  : [];
          const dirAvatar = findAdminAvatar(dirList);
          if (dirAvatar) {
            company.adminAvatarUrl = dirAvatar;
          }
        } catch {
          // ignore if /users/directory is unavailable
        }
      }
    }
    return company;
  } catch {
    return null;
  }
}

/* ==========================================================================
   MEETINGS MODULE
   ========================================================================== */

async function createMeeting(payload: Record<string, unknown>) {
  const res = await http.post('/meetings', payload);
  clearApiCache('/meetings');
  return res.data;
}

async function getMeetings(status?: string) {
  return deduplicatedGet('/meetings', { params: status ? { status } : undefined });
}

async function getMeetingDetails(codeOrId: string) {
  return await deduplicatedGet(`/meetings/${encodeURIComponent(codeOrId)}`, undefined, 3000);
}

async function validateMeetingLink(code: string) {
  return await deduplicatedGet(`/meetings/validate/${encodeURIComponent(code)}`, undefined, 3000);
}

async function updateMeeting(id: string, payload: Record<string, unknown>) {
  const res = await http.patch(`/meetings/${encodeURIComponent(id)}`, payload);
  clearApiCache('/meetings');
  return res.data;
}

async function joinMeeting(idOrCode: string) {
  const res = await http.post(`/meetings/${encodeURIComponent(idOrCode)}/action`, { type: 'join' });
  clearApiCache('/meetings');
  return res.data;
}

async function startMeeting(id: string) {
  const res = await http.post(`/meetings/${encodeURIComponent(id)}/action`, { type: 'start' });
  clearApiCache('/meetings');
  return res.data;
}

async function endMeeting(id: string) {
  const res = await http.post(`/meetings/${encodeURIComponent(id)}/action`, { type: 'end' });
  clearApiCache('/meetings');
  return res.data;
}

async function cancelMeeting(id: string) {
  const res = await http.post(`/meetings/${encodeURIComponent(id)}/action`, { type: 'cancel' });
  clearApiCache('/meetings');
  return res.data;
}

async function extendMeeting(id: string, extraMinutes = 15) {
  const res = await http.post(`/meetings/${encodeURIComponent(id)}/action`, { type: 'extend', extraMinutes });
  return res.data;
}

async function inviteMeetingParticipants(id: string, participants: string[]) {
  const res = await http.post(`/meetings/${encodeURIComponent(id)}/participants`, { participants });
  return res.data;
}

async function decideMeetingParticipant(
  id: string,
  userId: string,
  decision: 'APPROVED' | 'REJECTED' | 'REMOVED',
) {
  const res = await http.post(
    `/meetings/${encodeURIComponent(id)}/participants/${encodeURIComponent(userId)}/decision`,
    { decision },
  );
  return res.data;
}

/* ==========================================================================
   CENTRAL EXPORTED PROXY
   ========================================================================== */

export const api = new Proxy({
  // Users (10)
  forgotPassword,
  createUser,
  login,
  googleLogin,
  getResetPasswordForm,
  resetPassword,
  logout,
  refreshToken,
  listUsers,
  listUsersPaginated,
  getAttendanceStaff,
  getPayrollStaff,
  getProfile,
  getUser,
  getMe,
  getMyCompany,
  getEmployees,
  listCompanyDirectory,
  getDashboard,
  updateOwnProfile,
  createEmployee,
  updateEmployee,
  updateEmployeeAccess,
  getGlobalEmployeeAccess,
  updateGlobalEmployeeAccess,
  getRolePermissions,
  saveRolePermissions,
  resetRolePermissions,
  listLeavePolicies,
  previewLeavePolicy,
  createLeavePolicy,
  updateLeavePolicy,
  deleteLeavePolicy,
  getLeavePolicyVersions,
  getLeaveManagementDashboard,
  getLeaveBalances,
  getMyLeaveBalances,
  allocateLeavesBulk,
  adjustLeaveBalance,
  getLeaveTransactions,
  calculateLeaveBreakdown,
  listCarryForwardRecords,
  processCarryForwardRun,
  listLeaveEncashments,
  requestLeaveEncashment,
  decideLeaveEncashment,
  listLeaveCompOffs,
  requestLeaveCompOff,
  decideLeaveCompOff,
  getLeaveCalendar,
  getLeavePayrollSettings,
  saveLeavePayrollSettings,
  getLeaveSchedulerHistory,
  runLeaveSchedulerNow,
  getLeaveAuditLogs,
  getLeaveReport,
  deleteEmployee,
  deleteUser,
  deactivateEmployee,
  activateEmployee,
  getNextEmployeeCode,
  uploadProfilePhoto,
  uploadEmployeePhoto,
  getPhotoAccess,
  requestPhotoChange,
  listPhotoRequests,
  reviewPhotoRequest,

  // Companies (1)
  registerCompany,
  createCompany,
  listIndustries,
  listCompanies,
  updateCompanyStatus,
  deleteCompany,
  getMyIp,
  getGeofence,
  saveGeofence,
  addCurrentOfficeIp,
  listIpHistory,
  syncOfficeIp,

  // Documents (5)
  createDocument,
  listDocuments,
  getDocument,
  updateDocument,
  deleteDocument,
  getDocuments,
  uploadDocumentFile,
  verifyDocument,

  // Attendance (14)
  verifyFace,
  analyzeFaceFrame,
  getFaceBiometricStatus,
  enrollFaceBiometrics,
  deleteFaceBiometrics,
  verifyFaceSelfie,
  faceKioskClock,
  getKioskSession,
  clock,
  clockIn,
  checkIn,
  clockOut,
  checkOut,
  startWork,
  stopWork,
  toggleBreak,
  startBreak,
  endBreak,
  resumeBreak,
  getAttendanceLogic,
  getMyAttendanceLogic,
  getMyAttendance,
  getMyAttendanceCalendar,
  getMyAttendanceSummary,
  getAdminAttendance,
  getAdminAttendanceCalendar,
  getAdminAttendanceSummary,
  getWorkStatus,
  getAttendanceCalendar,
  getAttendanceSummary,
  getAttendanceSettings,
  saveAttendanceSettings,
  getSettings,
  updateSettings,
  getWeekendRules,
  saveWeekendRules,
  listHolidays,
  getHolidays,
  addHoliday,
  createHoliday,
  deleteHoliday,
  getCalendarEvents,
  createCalendarEvent,
  deleteCalendarEvent,
  listAttendance,
  listAttendancePaginated,
  getAttendance,
  getEmployeeAttendancePage,
  getAttendanceRecord,
  updateAttendance,
  deleteAttendance,
  correctAttendance,
  regularizeAttendance,
  getWorkHistory,
  getKioskVoice,
  saveKioskVoice,
  getAppClockSetting,
  saveAppClockSetting,
  listFaceKioskUsers,
  createFaceKioskUser,
  getTodayCelebrations,
  getMyWfhToday,
  listWfhRequests,
  createWfhRequest,
  acceptWfhRequest,
  rejectWfhRequest,
  cancelWfhRequest,
  listRegisteredDevices,
  registerAttendanceDevice,
  updateRegisteredDevice,
  deleteRegisteredDevice,
  listVerificationAudits,
  getAuditLogs,
  getAuditLogDetails,
  exportAuditLogs,

  // Leave Types (4)
  createLeaveType,
  listLeaveTypes,
  getLeaveTypes,
  updateLeaveType,
  deleteLeaveType,

  // Leaves (5)
  applyLeave,
  listLeaveApprovers,
  listLeaveApproversPaginated,
  listLeaves,
  listLeavesPaginated,
  getLeaves,
  getLeave,
  acceptLeave,
  approveLeave,
  rejectLeave,
  cancelLeave,

  // Health (1)
  getHealth,

  // System (1)
  getApiRoot,

  // Departments (4)
  createDepartment,
  listDepartments,
  getDepartments: listDepartments,
  editDepartment,
  updateDepartment: editDepartment,
  deleteDepartment,

  // Teams (8)
  createTeam,
  listTeams,
  getTeams: listTeams,
  getTeamCandidates,
  listMyTeams,
  listChatGroups,
  createChatGroup,
  updateChatGroup,
  addChatGroupMember,
  listChatGroupMembers,
  removeChatGroupMember,
  leaveChatGroup,
  deleteChatGroup,
  clearGroupChat,
  listGroupChat,
  sendGroupChat,
  clearChatGroupMessages,
  listDirectChats,
  clearDirectChat: deleteDirectChat,
  clearAllDirectChats: deleteAllDirectChats,
  deleteEmptyDirectChats,
  deleteDirectConversation,
  getResignations,
  submitResignation,
  assignResignationNotice,
  approveResignation,
  updateResignationClearance,
  createAnnouncement,
  getAnnouncements,
  deleteAnnouncement,
  saveFcmToken,
  removeFcmToken,
  listDirectChat,
  sendDirectChat,
  blockDirectUser,
  unblockDirectUser,
  deleteDirectMessage,
  deleteGroupMessage,
  deleteDirectChat,
  deleteAllDirectChats,
  listStaffThreads,
  listStaffChat,
  sendStaffChat,
  setTeamLeader,
  addTeamMember,
  removeTeamMember,
  getTeam,
  listTeamChat,
  getTeamChat: listTeamChat,
  sendTeamChat,
  editTeam,
  updateTeam: editTeam,
  deleteTeam,

  // Tasks (5)
  createTask,
  listTasks,
  getTasks: listTasks,
  getTask,
  editTask,
  updateTask: editTask,
  deleteTask,

  // Openings (7)
  createOpening,
  createJob: createOpening,
  listOpenings,
  getOpenings: listOpenings,
  getJobs: listOpenings,
  getPublicOpening,
  applyForOpening,
  getOpening,
  editOpening,
  updateOpening: editOpening,
  deleteOpening,

  // Applications (8)
  listApplications,
  getApplications: listApplications,
  getCandidates: listApplications,
  listSelectedCandidates,
  updateApplicationStatus,
  updateCandidateStatus: (id: string, status: any) => updateApplicationStatus(id, typeof status === 'string' ? { status } : status),
  getApplicationOfferForm,
  getApplicationEmployeeForm,
  sendOfferLetter,
  getApplication,

  // Payroll
  saveSalary,
  listSalaries,
  getSalaries: listSalaries,
  getSalaryHistory,
  getSalaryRevisions,
  generatePayroll,
  previewPayroll,
  getPayrollDashboard,
  listPayslips,
  getPayslips: listPayslips,
  getPayroll: listPayslips,
  markPayslipPaid,
  approvePayroll,
  rejectPayroll,
  holdPayrollRecord,
  holdSalaryStructure,
  listAdvances,
  createAdvance,
  recoverAdvanceManually,
  listAdvanceRecoveries,
  getPayrollMonthlyReport,
  getPayrollYearlyReport,
  getPayrollDepartmentReport,
  getPayrollPfReport,
  exportPayrollCsv,
  exportAttendanceCsv,
  exportLeavesCsv,
  exportUsersCsv,
  updatePayrollStatus: (id: string, _payload?: any) => markPayslipPaid(id),
  getPayslip,
  downloadPayslipFile,
  getBankDetails,
  saveBankDetails,
  saveBankFormDate,
  getPayrollSettings,
  savePayrollSettings,
  listPayrollComponents,
  savePayrollComponent,
  deletePayrollComponent,
  listPayrollTemplates,
  savePayrollTemplate,
  listPayrollLoans,
  requestPayrollLoan,
  decidePayrollLoan,
  listPayrollReimbursements,
  submitPayrollReimbursement,
  decidePayrollReimbursement,
  listPayrollSettlements,
  createPayrollSettlement,
  decidePayrollSettlement,
  listPayrollDisputes,
  createPayrollDispute,
  resolvePayrollDispute,
  listPayrollIncrementRequests,
  createPayrollIncrementRequest,
  decidePayrollIncrementRequest,
  getPayrollExceptions,
  comparePayrollMonth,
  simulatePayroll,
  publishPayrolls,
  lockPayroll,
  unlockPayroll,
  recordPartialPayment,
  exportBankTransferExcel,
  downloadBulkPayslipsZip,

  // Plans (5)
  createPlan,
  listPlans,
  getPlans: listPlans,
  sellPlan,
  editPlan,
  updatePlan: editPlan,
  deletePlan,

  // Premium (7)
  getCompanyPremium,
  getPremium: getCompanyPremium,
  getPremiumPlans,
  startPlanCheckout,
  verifyPlanPayment,
  listPremiumOrders,
  getPremiumOrders: listPremiumOrders,
  placePremiumOrder,
  updatePremiumOrder,

  // Support (4)
  sendSupportRequest,
  createSupportRequest: sendSupportRequest,
  listSupportRequests,
  getSupportRequests: listSupportRequests,
  getSupportRequest,
  updateSupportRequest,

  // Meetings (12)
  createMeeting,
  getMeetings,
  getMeetingDetails,
  validateMeetingLink,
  updateMeeting,
  joinMeeting,
  startMeeting,
  endMeeting,
  cancelMeeting,
  extendMeeting,
  inviteMeetingParticipants,
  decideMeetingParticipant,
} as Record<string, (...args: any[]) => Promise<any>>, {
  get(target, prop) {
    if (typeof prop !== 'string') return undefined;
    if (!target[prop]) target[prop] = notConnected;
    return target[prop];
  },
});
