'use client';

import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { User, Role } from '../types/hrms';
import { api, clearApiCache } from '../lib/api';
import { signInWithGooglePopup } from '../lib/firebase';
import { findOrganizationByEmail } from '../lib/companyService';
import { purgeLocalBusinessData } from '../lib/storageCleanup';
import { getCookie, setCookie, removeCookie, purgeAuthLocalStorage } from '../lib/cookies';

export type PortalMode = 'admin' | 'employee';

export const isUserAdminRole = (role?: string): boolean => {
  if (!role) return false;
  const normalized = role.trim().toUpperCase();
  return (
    normalized === 'SUPER_ADMIN' ||
    normalized === 'ADMIN' ||
    normalized === 'HR' ||
    normalized === 'HR_ADMIN' ||
    normalized === 'COMPANY_ADMIN' ||
    normalized === 'ORG_ADMIN'
  );
};

export const isHrRole = (role?: string): boolean => {
  if (!role) return false;
  const normalized = role.trim().toUpperCase();
  return normalized === 'HR' || normalized === 'HR_ADMIN';
};

export const determinePortalMode = (role?: string): PortalMode => {
  return isUserAdminRole(role) ? 'admin' : 'employee';
};

function industryModuleKeys(industry: { modules?: { key?: string }[] } | null | undefined) {
  if (!Array.isArray(industry?.modules)) return [];
  return industry.modules.map((module) => String(module?.key || '')).filter(Boolean);
}

export function portalFromPermissions(permissions?: { key: string }[]): PortalMode | null {
  const keys = new Set((permissions || []).map((permission) => permission.key));
  if (keys.has('workspace.admin')) return 'admin';
  if (
    keys.has('workspace.hr') &&
    (keys.has('users.manage') ||
      keys.has('attendance.manage') ||
      keys.has('leave.manage') ||
      keys.has('payroll.manage') ||
      keys.has('recruitment.manage'))
  ) {
    return 'admin';
  }
  if (keys.has('workspace.employee')) return 'employee';
  if (keys.has('workspace.hr')) return 'employee';
  return null;
}

const emptyUser: User = {
  id: '',
  email: '',
  firstName: '',
  lastName: '',
  role: 'EMPLOYEE',
  avatarUrl: '',
};

export interface DemoUserAccount {
  key: 'admin' | 'employee';
  label: string;
  badge: string;
  identifier: string;
  aliases: string[];
  password: string;
  role: Role;
  portal: 'admin' | 'employee';
  user: User;
}

export const DEMO_USERS: DemoUserAccount[] = [];

interface AuthContextType {
  user: User;
  role: Role;
  portalMode: PortalMode;
  setPortalMode: (mode: PortalMode) => void;
  isAuthenticated: boolean;
  isLoading: boolean;
  login: (identifier: string, password?: string) => Promise<{ success: boolean; message?: string; role?: string; faceKioskOnly?: boolean; notInOrganization?: boolean }>;
  loginWithGoogle: () => Promise<{ success: boolean; message?: string; role?: string; faceKioskOnly?: boolean }>;
  loginAsAdmin: (emailOrPhone: string, password?: string) => Promise<{ success: boolean; message?: string; notInOrganization?: boolean }>;
  loginAsEmployee: (codeOrEmail: string, passwordOrPin?: string) => Promise<{ success: boolean; message?: string; notInOrganization?: boolean }>;
  loginWithDemoAccount: (accountKey: 'admin' | 'employee') => Promise<{ success: boolean; role?: string; message?: string }>;
  registerUser: (data: {
    firstName: string;
    lastName: string;
    email: string;
    password: string;
    role?: string;
    phone?: string;
    departmentId?: string;
    designationId?: string;
  }) => Promise<{ success: boolean; message?: string; user?: any; notInOrganization?: boolean }>;
  registerCompanyAccount: (data: {
    companyName: string;
    companyLegalName?: string;
    gstNumber?: string;
    gstin?: string;
    industry?: string;
    industrySector?: string;
    address?: string;
    officeAddress?: string;
    city?: string;
    state?: string;
    firstName: string;
    lastName: string;
    email: string;
    officialEmail?: string;
    phone: string;
    mobileNumber?: string;
    password?: string;
    confirmPassword?: string;
  }) => Promise<{ success: boolean; message?: string; user?: any; company?: any }>;
  switchRole: (newRole: Role) => void;
  updateUserProfile: (updates: Partial<User>) => void;
  hasPermission: (action: string) => boolean;
  allUsers: User[];
  logout: () => Promise<void>;
  planStatus: { checked: boolean; premium: boolean; expired: boolean; features: string[] };
  refreshPlanStatus: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

function saveAuthUserCookie(u: any): void {
  if (!u || !u.id) return;
  try {
    sessionStorage.setItem('hrms_auth_user_full', JSON.stringify(u));
  } catch { }
  const compact = {
    id: u.id,
    firstName: u.firstName || '',
    lastName: u.lastName || '',
    email: u.email || '',
    role: u.role || 'EMPLOYEE',
    status: u.status || 'Active',
    companyId: u.companyId || '',
    companyName: u.companyName || '',
    avatarUrl: typeof u.avatarUrl === 'string' && u.avatarUrl.length < 300 ? u.avatarUrl : '',
    employeeId: u.employeeId || '',
    employeeCode: u.employeeCode || '',
    departmentName: u.departmentName || '',
    designationTitle: u.designationTitle || '',
    faceKioskOnly: Boolean(u.faceKioskOnly),
  };
  setCookie('hrms_auth_user', JSON.stringify(compact));
}

function readCachedAuthUser(): User | null {
  if (typeof window === 'undefined') return null;
  try {
    const full = sessionStorage.getItem('hrms_auth_user_full');
    if (full) {
      const parsed = JSON.parse(full);
      if (parsed && parsed.id) return parsed;
    }
  } catch { }
  const raw = getCookie('hrms_auth_user');
  if (raw) {
    try {
      const parsed = JSON.parse(raw);
      if (parsed && parsed.id) return parsed;
    } catch { }
  }
  return null;
}

function hasSessionCookies(): boolean {
  if (typeof window === 'undefined') return false;
  const storedAuth = getCookie('hrms_is_authenticated') === 'true';
  const hasToken = Boolean(
    getCookie('hrms_auth_token') || getCookie('bearerToken') || getCookie('accessToken'),
  );
  return storedAuth || hasToken;
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User>(() => readCachedAuthUser() || emptyUser);
  const [portalMode, setPortalModeState] = useState<PortalMode>(() => {
    if (typeof window !== 'undefined') {
      const savedMode = getCookie('hrms_portal_mode');
      if (savedMode === 'admin' || savedMode === 'employee') return savedMode;
    }
    return 'employee';
  });
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(() => {
    if (typeof window !== 'undefined') {
      return hasSessionCookies() && Boolean(readCachedAuthUser());
    }
    return false;
  });

  const [isLoading, setIsLoading] = useState<boolean>(() => {
    if (typeof window !== 'undefined') {
      if (hasSessionCookies() && Boolean(readCachedAuthUser())) return false;
    }
    return true;
  });
  const [planStatus, setPlanStatus] = useState<{ checked: boolean; premium: boolean; expired: boolean; features: string[] }>({
    checked: false,
    premium: false,
    expired: false,
    features: [],
  });

  const refreshPlanStatus = useCallback(async () => {
    const roleUpper = String(user?.role || '').toUpperCase();
    if (!isAuthenticated || !user?.id) {
      setPlanStatus({ checked: false, premium: false, expired: false, features: [] });
      return;
    }
    if (roleUpper === 'SUPER_ADMIN') {
      setPlanStatus({ checked: true, premium: true, expired: false, features: [] });
      return;
    }
    try {
      const res = await api.getCompanyFeatures();
      const data = res?.data || res;
      const feats = Array.isArray(data?.features) ? (data.features as string[]) : [];
      setPlanStatus({
        checked: true,
        premium: Boolean(data?.premium),
        expired: Boolean(data?.expired),
        features: feats,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message.toLowerCase() : '';
      if (
        msg.includes('login') ||
        msg.includes('unauthorized') ||
        msg.includes('auth') ||
        msg.includes('user not found') ||
        msg.includes('401')
      ) {
        if (typeof window !== 'undefined') {
          removeCookie('hrms_is_authenticated');
          removeCookie('hrms_auth_user');
          removeCookie('hrms_auth_token');
          removeCookie('bearerToken');
          removeCookie('accessToken');
          purgeAuthLocalStorage();
        }
        setUser(emptyUser);
        setIsAuthenticated(false);
        setPlanStatus({ checked: false, premium: false, expired: false, features: [] });
        return;
      }
      if (msg.includes('plan') || msg.includes('expired')) {
        setPlanStatus({
          checked: true,
          premium: false,
          expired: msg.includes('expired'),
          features: [],
        });
        return;
      }
      console.warn('Could not check company plan status:', err);
      setPlanStatus((prev) => (prev.checked ? prev : { checked: true, premium: true, expired: false, features: [] }));
    }
  }, [isAuthenticated, user?.id, user?.role]);

  useEffect(() => {
    if (isLoading || !isAuthenticated) return;
    let lastCheckedAt = Date.now();
    void refreshPlanStatus();
  }, [isLoading, isAuthenticated, refreshPlanStatus]);

  const enrichUserData = async (baseUser: any) => {
    if (!baseUser) return baseUser;
    let enriched = { ...baseUser };
    if (enriched.id && (enriched.companyId || enriched.role === 'ADMIN')) {
      return enriched;
    }
    try {
      const backendEmps = await api.getEmployees().catch(() => []);
      const matched = backendEmps.find((e: any) =>
        (baseUser.email && e.email?.toLowerCase() === baseUser.email.toLowerCase()) ||
        (baseUser.id && (e.userId === baseUser.id || e.id === baseUser.id || (e as any)._id === baseUser.id)) ||
        (baseUser.employeeId && (e.id === baseUser.employeeId || (e as any)._id === baseUser.employeeId)) ||
        (baseUser.employeeCode && e.employeeCode?.toLowerCase() === baseUser.employeeCode.toLowerCase())
      );
      if (matched) {
        enriched.employeeId = matched.id;
        enriched.employeeCode = matched.employeeCode;
        enriched.departmentName = matched.departmentName;
        enriched.designationTitle = matched.designationTitle;
        enriched.avatarUrl = matched.avatarUrl || enriched.avatarUrl || '';
        enriched.phone = matched.phone || enriched.phone || '';
        enriched.companyId = matched.companyId || enriched.companyId;
        enriched.companyName = matched.companyName || enriched.companyName;
      }
      if (!enriched.companyId && enriched.email) {
        const org = findOrganizationByEmail(enriched.email);
        if (org.isMember && org.companyId) {
          enriched.companyId = org.companyId;
          enriched.companyName = org.companyName;
        }
      }
    } catch (err) {
      console.warn('Could not enrich employee profile:', err);
    }
    return enriched;
  };

  useEffect(() => {
    // Migration: If any legacy auth items exist in localStorage, migrate them to cookies and purge localStorage
    if (typeof window !== 'undefined') {
      try {
        const legacyToken = localStorage.getItem('hrms_auth_token') || localStorage.getItem('bearerToken');
        if (legacyToken && !getCookie('hrms_auth_token')) {
          setCookie('hrms_auth_token', legacyToken);
          setCookie('bearerToken', legacyToken);
        }
        const legacyAuth = localStorage.getItem('hrms_is_authenticated');
        if (legacyAuth && !getCookie('hrms_is_authenticated')) {
          setCookie('hrms_is_authenticated', legacyAuth);
        }
        const legacyUser = localStorage.getItem('hrms_auth_user');
        if (legacyUser && !getCookie('hrms_auth_user')) {
          setCookie('hrms_auth_user', legacyUser);
        }
        const legacyRole = localStorage.getItem('hrms_current_role');
        if (legacyRole && !getCookie('hrms_current_role')) {
          setCookie('hrms_current_role', legacyRole);
        }
        const legacyPortal = localStorage.getItem('hrms_portal_mode');
        if (legacyPortal && !getCookie('hrms_portal_mode')) {
          setCookie('hrms_portal_mode', legacyPortal);
        }

        // Purge all legacy auth keys and business caches from localStorage
        purgeAuthLocalStorage();
        purgeLocalBusinessData();

        // Purge any stale demo or fake offline sessions from cookies
        const savedToken = getCookie('hrms_auth_token') || '';
        if (
          savedToken.startsWith('demo_token_') ||
          savedToken.startsWith('token_admin-') ||
          savedToken.startsWith('token_emp-')
        ) {
          removeCookie('hrms_auth_token');
          removeCookie('bearerToken');
          removeCookie('hrms_is_authenticated');
          removeCookie('hrms_auth_user');
          removeCookie('hrms_current_role');
          removeCookie('hrms_portal_mode');
        }
      } catch { }
    }

    const cachedUser = readCachedAuthUser();
    const hasSession = hasSessionCookies();
    const currentPath = typeof window !== 'undefined' ? window.location.pathname : '';
    const isPublicAuthRoute =
      currentPath === '/login' ||
      currentPath === '/register' ||
      currentPath.startsWith('/reset-password') ||
      currentPath.startsWith('/set-password');

    if (hasSession && !isPublicAuthRoute) {
      let active = true;
      if (cachedUser?.id) {
        const allowedPortal = portalFromPermissions(cachedUser.permissions) || (getCookie('hrms_portal_mode') === 'admin' ? 'admin' : 'employee');
        setUser(cachedUser);
        setIsAuthenticated(true);
        setPortalModeState(allowedPortal);
        setIsLoading(false);
      }
      api.getProfile()
        .then((profile) => {
          if (!active || !profile?.user) {
            if (active && !cachedUser?.id) {
              setUser(emptyUser);
              setIsAuthenticated(false);
              setIsLoading(false);
            }
            return;
          }
          const role = profile.user.role || cachedUser?.role || 'EMPLOYEE';
          const permissions = profile.permissions || [];
          const portal = portalFromPermissions(permissions) || 'employee';
          const companyProfile = profile.company || null;
          const customMods = profile.user?.customModules;
          const dynamicModules = Array.isArray(profile.allowedModules)
            ? profile.allowedModules
            : Array.isArray(customMods)
              ? customMods
              : profile.user?.allowedModules ||
                profile.modules ||
                profile.user?.modules ||
                undefined;
          const next = {
            ...(cachedUser || {}),
            ...profile.user,
            customModules: customMods ?? null,
            customPermissions: profile.user?.customPermissions ?? null,
            hasCustomAccess: Boolean(profile.user?.hasCustomAccess),
            permissionMatrix: profile.permissionMatrix ?? profile.user?.permissionMatrix ?? null,
            industryModules: industryModuleKeys(profile.industry),
            allowedModules: dynamicModules,
            modules: profile.modules || profile.user?.modules || undefined,
            permissions: Array.isArray(permissions) ? permissions : [],
            companyProfile,
            companyName: companyProfile?.name || profile.user?.companyName || cachedUser?.companyName || '',
          };
          setUser(next);
          setIsAuthenticated(true);
          setPortalModeState(portal);
          setCookie('hrms_is_authenticated', 'true');
          saveAuthUserCookie(next);
          setCookie('hrms_current_role', role);
          setCookie('hrms_portal_mode', portal);
          setIsLoading(false);
        })
        .catch(() => {
          if (!active) return;
          if (!cachedUser?.id) {
            setUser(emptyUser);
            setIsAuthenticated(false);
          }
          setIsLoading(false);
        });
      return () => {
        active = false;
      };
    } else {
      setUser(emptyUser);
      setIsAuthenticated(false);
    }
    setIsLoading(false);
  }, []);

  // Live permission synchronization when Admin updates role or employee permissions
  useEffect(() => {
    if (!isAuthenticated || !user?.id) return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const syncPermissions = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(async () => {
        try {
          api.clearApiCache?.('/users/profile');
          const profile = await api.getProfile();
          if (!profile?.user) return;
          const permissions = profile.permissions || [];
          const portal = portalFromPermissions(permissions) || 'employee';
          const customMods = profile.user?.customModules;
          const dynamicModules = Array.isArray(profile.allowedModules)
            ? profile.allowedModules
            : Array.isArray(customMods)
              ? customMods
              : profile.user?.allowedModules || profile.modules || undefined;
          setUser((prev) => {
            const next = {
              ...prev,
              ...profile.user,
              customModules: customMods ?? null,
              customPermissions: profile.user?.customPermissions ?? null,
              hasCustomAccess: Boolean(profile.user?.hasCustomAccess),
              permissionMatrix: profile.permissionMatrix ?? profile.user?.permissionMatrix ?? null,
              industryModules: industryModuleKeys(profile.industry),
              allowedModules: dynamicModules,
              modules: profile.modules || profile.user?.modules || undefined,
              permissions: Array.isArray(permissions) ? permissions : [],
            };
            saveAuthUserCookie(next);
            setCookie('hrms_current_role', next.role || 'EMPLOYEE');
            setCookie('hrms_portal_mode', portal);
            return next;
          });
          setPortalModeState(portal);
        } catch {
          // Ignore transient refresh errors
        }
      }, 400);
    };
    window.addEventListener('hrms_employees_updated', syncPermissions);
    return () => {
      if (timer) clearTimeout(timer);
      window.removeEventListener('hrms_employees_updated', syncPermissions);
    };
  }, [isAuthenticated, user?.id]);

  useEffect(() => {
    const onSessionExpired = () => {
      setIsAuthenticated(false);
      setUser(emptyUser);
      removeCookie('hrms_is_authenticated');
      removeCookie('hrms_current_role');
      removeCookie('hrms_portal_mode');
      removeCookie('hrms_auth_user');
      removeCookie('hrms_auth_token');
      removeCookie('bearerToken');
      removeCookie('accessToken');
      purgeAuthLocalStorage();
      const path = window.location.pathname;
      if (path !== '/login' && path !== '/register' && !path.startsWith('/reset-password') && !path.startsWith('/set-password')) {
        window.location.assign('/login');
      }
    };
    window.addEventListener('hrms_session_expired', onSessionExpired);
    return () => window.removeEventListener('hrms_session_expired', onSessionExpired);
  }, []);

  useEffect(() => {
    let timer = 0;
    const onCompanyData = (event: Event) => {
      if (!isAuthenticated) return;
      const scope = String((event as CustomEvent).detail?.scope || '');
      if (scope !== 'all' && scope !== 'employees') return;
      clearApiCache('/users/profile');
      api.getProfile()
        .then((profile) => {
          if (!profile?.user) return;
          const permissions = profile.permissions || [];
          const nextPortal = portalFromPermissions(permissions) || 'employee';
          const customMods = profile.user?.customModules;
          const dynamicModules = Array.isArray(profile.allowedModules)
            ? profile.allowedModules
            : Array.isArray(customMods)
              ? customMods
              : profile.user?.allowedModules || undefined;
          setPortalModeState(nextPortal);
          setCookie('hrms_portal_mode', nextPortal);
          setUser((prev) => {
            const next = {
              ...prev,
              ...profile.user,
              customModules: customMods ?? null,
              customPermissions: profile.user?.customPermissions ?? null,
              hasCustomAccess: Boolean(profile.user?.hasCustomAccess),
              permissionMatrix: profile.permissionMatrix ?? profile.user?.permissionMatrix ?? null,
              industryModules: industryModuleKeys(profile.industry),
              allowedModules: dynamicModules,
              permissions: Array.isArray(permissions) ? permissions : [],
            };
            saveAuthUserCookie(next);
            return next;
          });
        })
        .catch(() => { });
    };
    window.addEventListener('hrms_company_data', onCompanyData);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('hrms_company_data', onCompanyData);
    };
  }, [isAuthenticated]);

  const setPortalMode = (mode: PortalMode) => {
    const allowed = portalFromPermissions(user?.permissions) || 'employee';
    const next = mode === allowed ? mode : allowed;
    setPortalModeState(next);
    setCookie('hrms_portal_mode', next);
    purgeAuthLocalStorage();
  };

  // 1-Click Instant Demo Login (Disabled in production mode)
  const loginWithDemoAccount = async (
    _accountKey: 'admin' | 'employee'
  ): Promise<{ success: boolean; role?: string; message?: string }> => {
    return { success: false, message: 'Demo accounts have been permanently removed.' };
  };

  const finalizeAuthSession = async (res: any, fallbackOrg?: { role?: string; companyId?: string; companyName?: string }) => {
    const token =
      res.token ||
      res.accessToken ||
      res.access_token ||
      res.data?.token ||
      res.data?.accessToken ||
      res.data?.access_token;
    if (token) {
      setCookie('hrms_auth_token', token);
      setCookie('bearerToken', token);
      setCookie('accessToken', token);
    }
    let profile: any = null;
    try {
      profile = await api.getProfile();
    } catch {
      profile = null;
    }
    const userRole = profile?.user?.role || res.user.role || fallbackOrg?.role || 'EMPLOYEE';
    const permissions = profile?.permissions || res.permissions || [];
    const targetPortal = portalFromPermissions(permissions) || 'employee';
    const companyProfile = profile?.company || res.company || null;
    const dynamicModules = Array.isArray(profile?.allowedModules)
      ? profile.allowedModules
      : Array.isArray(profile?.user?.customModules)
        ? profile.user.customModules
        : profile?.user?.allowedModules ||
          profile?.modules ||
          profile?.user?.modules ||
          (Array.isArray(res?.allowedModules) ? res.allowedModules : undefined) ||
          (Array.isArray(res?.user?.customModules) ? res.user.customModules : undefined) ||
          res.modules;
    const enriched = await enrichUserData({
      ...res.user,
      ...profile?.user,
      customModules: profile?.user?.customModules ?? res?.user?.customModules ?? null,
      customPermissions: profile?.user?.customPermissions ?? res?.user?.customPermissions ?? null,
      hasCustomAccess: Boolean(profile?.user?.hasCustomAccess ?? res?.user?.hasCustomAccess),
      permissionMatrix: profile?.permissionMatrix ?? profile?.user?.permissionMatrix ?? res?.permissionMatrix ?? null,
      industryModules: industryModuleKeys(profile?.industry),
      allowedModules: dynamicModules,
      modules: profile?.modules || profile?.user?.modules,
      permissions,
      companyProfile,
      companyId: profile?.user?.companyId || res.user.companyId || fallbackOrg?.companyId || '',
      companyName: companyProfile?.name || profile?.user?.companyName || res.user.companyName || fallbackOrg?.companyName || '',
    });

    setUser(enriched);
    setPortalModeState(targetPortal);
    setIsAuthenticated(true);
    setCookie('hrms_is_authenticated', 'true');
    setCookie('hrms_portal_mode', targetPortal);
    setCookie('hrms_current_role', userRole);
    saveAuthUserCookie(enriched);
    purgeAuthLocalStorage();
    return { userRole, faceKioskOnly: Boolean((enriched as any)?.faceKioskOnly) };
  };

  const login = async (
    identifier: string,
    password?: string
  ): Promise<{ success: boolean; message?: string; role?: string; faceKioskOnly?: boolean; notInOrganization?: boolean }> => {
    if (!password || password.trim().length === 0) {
      return { success: false, message: 'Password is required.' };
    }

    const org = findOrganizationByEmail(identifier);

    // 1. Direct login via backend API & database
    try {
      const res = await api.login(identifier.trim(), password);
      if (res && res.user) {
        const { userRole, faceKioskOnly } = await finalizeAuthSession(res, org);
        return { success: true, role: userRole, faceKioskOnly };
      }
      return { success: false, message: res?.message || 'Invalid credentials.' };
    } catch (err: any) {
      return { success: false, message: err?.message || 'Invalid credentials. User not found in database.' };
    }
  };

  const loginWithGoogle = async (): Promise<{ success: boolean; message?: string; role?: string; faceKioskOnly?: boolean }> => {
    try {
      const { idToken } = await signInWithGooglePopup();
      const res = await api.googleLogin(idToken, 'Web');
      if (res && res.user) {
        const org = findOrganizationByEmail(res.user.email || '');
        const { userRole, faceKioskOnly } = await finalizeAuthSession(res, org);
        return { success: true, role: userRole, faceKioskOnly };
      }
      return { success: false, message: res?.message || 'Google sign-in failed.' };
    } catch (err: any) {
      const code = err?.code ? String(err.code) : '';
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        return { success: false, message: 'Google sign-in popup was closed.' };
      }
      if (code === 'auth/popup-blocked') {
        return { success: false, message: 'Popup was blocked by browser. Please allow popups and try again.' };
      }
      if (code === 'auth/unauthorized-domain') {
        return {
          success: false,
          message: 'This domain is not authorized for Google Sign-In. Add this domain in Firebase Console -> Authentication -> Settings -> Authorized domains.',
        };
      }
      return { success: false, message: err?.message || 'Google sign-in failed.' };
    }
  };

  const loginAsAdmin = async (
    emailOrPhone: string,
    password?: string
  ): Promise<{ success: boolean; message?: string; notInOrganization?: boolean }> => {
    const trimmedInput = emailOrPhone.trim().toLowerCase();
    const trimmedPass = (password || '').trim();

    if (!password || password.trim().length === 0) {
      return { success: false, message: 'Password is required.' };
    }

    const org = findOrganizationByEmail(emailOrPhone);

    try {
      const res = await api.login(emailOrPhone.trim(), password);
      if (res && res.user) {
        const token = res.token || res.accessToken || res.data?.token || res.data?.accessToken;
        if (token) {
          setCookie('hrms_auth_token', token);
          setCookie('bearerToken', token);
        }
        const userRole = res.user.role || org.role || 'ADMIN';
        if (!isUserAdminRole(userRole)) {
          return { success: false, message: 'Access denied: You are registered as an Employee. Please use the Staff Employee Login tab.' };
        }

        const enriched = await enrichUserData({
          ...res.user,
          companyId: res.user.companyId || org.companyId || '',
          companyName: res.user.companyName || org.companyName || (res.user.companyId ? 'My Organization' : ''),
        });
        const targetPortal = determinePortalMode(userRole);
        setUser(enriched);
        setPortalModeState(targetPortal);
        setIsAuthenticated(true);
        setCookie('hrms_is_authenticated', 'true');
        setCookie('hrms_portal_mode', targetPortal);
        setCookie('hrms_current_role', userRole);
        saveAuthUserCookie(enriched);
        purgeAuthLocalStorage();
        return { success: true };
      }
      return { success: false, message: res?.message || 'Invalid Admin credentials.' };
    } catch (err: any) {
      return { success: false, message: err?.message || 'Invalid Admin credentials. User not found in database.' };
    }
  };

  const loginAsEmployee = async (
    codeOrEmail: string,
    passwordOrPin?: string
  ): Promise<{ success: boolean; message?: string; notInOrganization?: boolean }> => {
    const trimmed = codeOrEmail.trim().toLowerCase();
    const trimmedPass = (passwordOrPin || '').trim();

    if (!passwordOrPin || passwordOrPin.trim().length === 0) {
      return { success: false, message: 'Password / PIN is required.' };
    }

    const org = findOrganizationByEmail(codeOrEmail);

    try {
      const res = await api.login(codeOrEmail.trim(), passwordOrPin);
      if (res && res.user) {
        const token = res.token || res.accessToken || res.data?.token || res.data?.accessToken;
        if (token) {
          setCookie('hrms_auth_token', token);
          setCookie('bearerToken', token);
        }
        const userRole = res.user.role || org.role || 'EMPLOYEE';
        const targetPortal = determinePortalMode(userRole);
        const enriched = await enrichUserData({
          ...res.user,
          companyId: res.user.companyId || org.companyId || '',
          companyName: res.user.companyName || org.companyName || (res.user.companyId ? 'My Organization' : ''),
        });
        setUser(enriched);
        setPortalModeState(targetPortal);
        setIsAuthenticated(true);
        setCookie('hrms_is_authenticated', 'true');
        setCookie('hrms_portal_mode', targetPortal);
        setCookie('hrms_current_role', userRole);
        saveAuthUserCookie(enriched);
        purgeAuthLocalStorage();
        return { success: true };
      }
      return { success: false, message: res?.message || 'Invalid employee credentials.' };
    } catch (err: any) {
      return { success: false, message: err?.message || 'Invalid employee credentials. User not found in database.' };
    }
  };

  const registerUser = async (data: {
    firstName: string;
    lastName: string;
    email: string;
    password: string;
    role?: string;
    phone?: string;
    departmentId?: string;
    designationId?: string;
  }): Promise<{ success: boolean; message?: string; user?: any; notInOrganization?: boolean }> => {
    const org = findOrganizationByEmail(data.email);

    try {
      const res = await api.register(data);
      if (res && res.user) {
        const userRole = res.user.role || data.role || 'EMPLOYEE';
        const targetPortal = determinePortalMode(userRole);
        const enriched = await enrichUserData({
          ...res.user,
          companyId: res.user.companyId || org.companyId || '',
          companyName: res.user.companyName || org.companyName || (res.user.companyId ? 'My Organization' : ''),
        });

        setUser(enriched);
        setPortalModeState(targetPortal);
        setIsAuthenticated(true);
        setCookie('hrms_is_authenticated', 'true');
        setCookie('hrms_portal_mode', targetPortal);
        setCookie('hrms_current_role', userRole);
        saveAuthUserCookie(enriched);
        purgeAuthLocalStorage();

        window.dispatchEvent(new Event('hrms_employees_updated'));

        return { success: true, user: enriched };
      }
      return { success: true };
    } catch (err: any) {
      return {
        success: false,
        message: err.message || 'Registration failed. Please check your details.',
      };
    }
  };

  const registerCompanyAccount = async (data: {
    companyName: string;
    companyLegalName?: string;
    gstNumber?: string;
    gstin?: string;
    industry?: string;
    industrySector?: string;
    address?: string;
    officeAddress?: string;
    city?: string;
    state?: string;
    firstName: string;
    lastName: string;
    email: string;
    officialEmail?: string;
    phone: string;
    mobileNumber?: string;
    password?: string;
    confirmPassword?: string;
  }): Promise<{ success: boolean; message?: string; user?: any; company?: any }> => {
    try {
      const res = await api.registerCompany({
        companyName: data.companyName.trim(),
        email: (data.officialEmail || data.email).trim().toLowerCase(),
        phone: (data.mobileNumber || data.phone || '').trim(),
        gstNumber: (data.gstNumber || data.gstin || '').trim(),
        industrySector: (data.industrySector || data.industry || '').trim(),
        state: (data.state || '').trim(),
        city: (data.city || '').trim(),
        address: (data.address || data.officeAddress || '').trim(),
        firstName: data.firstName.trim(),
        lastName: data.lastName.trim(),
      });

      if (!res?.company) {
        return { success: false, message: 'Company registration failed. Please try again.' };
      }

      return {
        success: true,
        message: res.message || 'Company registered. The login password was sent to the company email.',
        user: res.admin,
        company: res.company,
      };
    } catch (err: any) {
      return {
        success: false,
        message: err.message || 'Company registration failed. Please try again.',
      };
    }
  };

  const switchRole = (newRole: Role) => {
    if (!user || !user.id) return;
    const updated = { ...user, role: newRole };
    setUser(updated);
    setCookie('hrms_current_role', newRole);
    saveAuthUserCookie(updated);
    purgeAuthLocalStorage();
  };

  const updateUserProfile = (updates: Partial<User>) => {
    setUser((prev) => {
      const updated = { ...prev, ...updates };
      if (typeof window !== 'undefined') {
        saveAuthUserCookie(updated);
        purgeAuthLocalStorage();
        window.dispatchEvent(new Event('hrms_auth_user_updated'));
      }
      return updated;
    });
  };

  const logout = async () => {
    let activeFcmToken: string | undefined;
    try {
      const savedPair = sessionStorage.getItem('hrms_fcm_saved_token') || '';
      const idx = savedPair.indexOf(':');
      if (idx > 0) activeFcmToken = savedPair.slice(idx + 1).trim() || undefined;
    } catch { }

    // Remove FCM token and revoke backend session BEFORE clearing auth cookies/storage
    try {
      await api.removeFcmToken(activeFcmToken);
    } catch { }
    try {
      await api.logout(activeFcmToken);
    } catch { }

    // Clear client session state & cookies so any refresh or route guard sees logged-out state
    setIsAuthenticated(false);
    setUser(emptyUser);
    removeCookie('hrms_is_authenticated');
    removeCookie('hrms_current_role');
    removeCookie('hrms_portal_mode');
    removeCookie('hrms_auth_user');
    removeCookie('hrms_auth_token');
    removeCookie('bearerToken');
    removeCookie('accessToken');
    removeCookie('refreshToken');
    removeCookie('token');
    try {
      sessionStorage.removeItem('hrms_auth_user_full');
      sessionStorage.removeItem('hrms_fcm_saved_token');
    } catch { }
    purgeAuthLocalStorage();
    window.dispatchEvent(new Event('hrms_auth_logout'));
  };

  const hasPermission = (action: string): boolean => {
    if (!user || !user.role) return false;
    const role = String(user.role).trim().toUpperCase();
    if (['SUPER_ADMIN', 'ADMIN', 'COMPANY_ADMIN'].includes(role)) return true;

    const customPerms = Array.isArray((user as any).customPermissions)
      ? ((user as any).customPermissions as string[])
      : null;
    const hasEffectivePerms =
      Array.isArray(user.permissions) &&
      (user.permissions.length > 0 || Boolean((user as any).hasCustomAccess));
    const permKeys = customPerms
      ? new Set(customPerms)
      : hasEffectivePerms
        ? new Set(user.permissions!.map((p: any) => (typeof p === 'string' ? p : p.key)))
        : null;

    if (permKeys) {
      if (permKeys.has(action)) return true;
      const actionMap: Record<string, string[]> = {
        MANAGE_EMPLOYEES: ['users.manage'],
        PROCESS_PAYROLL: ['payroll.manage'],
        APPROVE_LEAVES: ['leave.manage'],
        MANAGE_RECRUITMENT: ['recruitment.manage'],
        MANAGE_TASKS: ['task.manage'],
        VIEW_TEAM_REPORTS: ['attendance.manage', 'payroll.manage', 'leave.manage', 'users.manage'],
        VIEW_ALL_REPORTS: ['attendance.manage', 'payroll.manage', 'leave.manage', 'users.manage'],
        MANAGE_ASSETS: ['company.manage'],
        VIEW_AUDIT_LOGS: ['company.manage'],
      };
      if (action in actionMap) {
        return actionMap[action].some((k) => permKeys.has(k));
      }
      if (action.includes('.')) return permKeys.has(action);
      return true;
    }

    if (['HR', 'HR_ADMIN'].includes(role)) return true;

    if (role === 'MANAGER') {
      if (action === 'APPROVE_LEAVES') return true;
      if (action === 'VIEW_TEAM_REPORTS') return true;
      if (action === 'MANAGE_TASKS') return true;
    }

    switch (action) {
      case 'MANAGE_EMPLOYEES':
      case 'PROCESS_PAYROLL':
      case 'APPROVE_LEAVES':
      case 'MANAGE_RECRUITMENT':
      case 'MANAGE_ASSETS':
      case 'VIEW_AUDIT_LOGS':
      case 'VIEW_ALL_REPORTS':
        return false;
      default:
        return true;
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        role: user.role || 'EMPLOYEE',
        portalMode,
        setPortalMode,
        isAuthenticated,
        isLoading,
        login,
        loginWithGoogle,
        loginAsAdmin,
        loginAsEmployee,
        loginWithDemoAccount,
        registerUser,
        registerCompanyAccount,
        switchRole,
        updateUserProfile,
        hasPermission,
        allUsers: [],
        logout,
        planStatus,
        refreshPlanStatus,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
