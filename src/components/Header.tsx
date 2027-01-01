'use client';

import React, { useState, useEffect, useRef, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { useRouter } from 'next/navigation';
import { ConfirmDialog } from './common/ConfirmDialog';
import {
  Menu,
  Bell,
  ChevronDown,
  ChevronRight,
  User,
  Settings,
  LogOut,
  Clock,
  Calendar,
  CalendarCheck,
  UserPlus,
  Building2,
  MessageSquare,
  Video,
  AlertTriangle,
  Smartphone,
  Receipt,
  Home,
  Users,
  CalendarOff,
  CircleDollarSign,
  Award,
  BarChart3,
  UserCheck,
  Sparkles,
  Briefcase,
  FolderLock,
  ShieldCheck,
  FileText,
  Layers,
  Plus,
  Play,
  Wallet,
  Coffee,
  LogIn,
  Download,
} from 'lucide-react';
import { triggerPwaInstall, isStandaloneMode } from './common/PwaInstallPrompt';
import { useAuth } from '../context/AuthContext';
import { useSocket } from '../context/SocketContext';
import { useWorkSession } from '../context/WorkSessionContext';
import { LiveClock } from './common/LiveClock';
import { getAllCompanies, resolveCompanyBrandAvatar } from '../lib/companyService';
import { isModuleAllowedForUser, canCreateUser, canManageTasks, canManageLeaveTypes, canApplyOwnLeave } from '../lib/rolePermissions';
import { api } from '../lib/api';
import { getSharpAvatarUrl } from '../lib/imageUtils';

function readableInitials(firstName?: string | null, lastName?: string | null, email?: string | null) {
  const f = String(firstName || '').trim();
  const l = String(lastName || '').trim();
  if (f || l) return `${f[0] || ''}${l[0] || ''}`.toUpperCase() || 'U';
  const e = String(email || '').trim();
  return e ? e[0].toUpperCase() : 'U';
}

interface HeaderProps {
  onOpenSidebar: () => void;
  onOpenClockModal: () => void;
  onOpenLeaveModal: () => void;
  onOpenAddEmployeeModal: () => void;
  onOpenProfile?: () => void;
  onNavigateSettings?: () => void;
  onOpenChat?: () => void;
  onOpenSearchModal?: () => void;
  onOpenMobileModal?: () => void;
  onNavigateModule?: (moduleName: string, subTab?: string) => void;
  onSelectEmployee?: (emp: any) => void;
  employees?: any[];
  portalMode?: 'employee' | 'admin';
  activeModule?: string;
  isAddEmployeeModalOpen?: boolean;
  isLeaveModalOpen?: boolean;
  pendingLeavesCount?: number;
  unreadChatCount?: number;
  company?: any;
  isScrolled?: boolean;
  pageTitle?: string;
  activeSubTab?: string;
  onScrollToTop?: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  onOpenSidebar,
  onOpenClockModal,
  onOpenLeaveModal,
  onOpenAddEmployeeModal,
  onOpenProfile,
  onNavigateSettings,
  onOpenChat,
  onOpenSearchModal,
  onNavigateModule,
  onSelectEmployee,
  employees = [],
  portalMode = 'admin',
  activeModule = '',
  isAddEmployeeModalOpen = false,
  isLeaveModalOpen = false,
  pendingLeavesCount = 0,
  unreadChatCount = 0,
  company,
  isScrolled = false,
  pageTitle = '',
  activeSubTab = '',
  onScrollToTop,
}) => {
  const router = useRouter();
  const { user, logout } = useAuth();
  const resigned = Boolean(user?.resigned);
  const {
    notices,
    noticesLoading,
    noticesError,
    readNoticeIds,
    unreadNoticesCount,
    markNoticeRead,
    markAllNoticesRead,
    refreshNotices,
    showToast,
  } = useSocket();
  const {
    status: punchStatus,
    actionLoading: punchActionLoading,
    checkIn,
    takeBreak,
    resumeWork,
    checkOut,
  } = useWorkSession();
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [breakConfirmAction, setBreakConfirmAction] = useState<'start_break' | 'resume_work' | null>(null);
  const [logoutConfirmOpen, setLogoutConfirmOpen] = useState(false);
  const [logoutLoading, setLogoutLoading] = useState(false);
  const [subRoute, setSubRoute] = useState<{ title: string; onBack?: () => void } | null>(null);
  const [wfhPendingCount, setWfhPendingCount] = useState(0);

  useEffect(() => {
    const onWfhCount = (e: Event) => {
      const count = Number((e as CustomEvent).detail || 0);
      setWfhPendingCount(Number.isFinite(count) ? count : 0);
    };
    window.addEventListener('hrms_wfh_pending_count', onWfhCount);
    return () => window.removeEventListener('hrms_wfh_pending_count', onWfhCount);
  }, []);

  useEffect(() => {
    setSubRoute(null);
  }, [activeModule]);

  useEffect(() => {
    const onSubRoute = (e: Event) => {
      const detail = (e as CustomEvent).detail;
      if (detail && detail.title) {
        setSubRoute({ title: String(detail.title), onBack: detail.onBack });
      } else {
        setSubRoute(null);
      }
    };
    window.addEventListener('hrms_header_subroute', onSubRoute);
    return () => window.removeEventListener('hrms_header_subroute', onSubRoute);
  }, []);

  useEffect(() => {
    const onConfirmBreak = (e: Event) => {
      const action = (e as CustomEvent).detail;
      if (action === 'start_break' || action === 'resume_work') {
        setBreakConfirmAction(action);
      }
    };
    window.addEventListener('hrms_confirm_break_action', onConfirmBreak);
    return () => window.removeEventListener('hrms_confirm_break_action', onConfirmBreak);
  }, []);
  const [canInstallPwa, setCanInstallPwa] = useState(false);
  const [payrollTab, setPayrollTab] = useState<'runs' | 'salaries' | 'advances' | 'reports' | 'my-payslips'>('runs');

  useEffect(() => {
    const syncInstall = () => {
      setCanInstallPwa(Boolean(window.__hrmsDeferredInstallPrompt) && !isStandaloneMode());
    };
    syncInstall();
    window.addEventListener('hrms:pwa-availability-change', syncInstall);
    return () => window.removeEventListener('hrms:pwa-availability-change', syncInstall);
  }, []);

  useEffect(() => {
    const onPayrollTabChanged = (e: Event) => {
      const next = (e as CustomEvent).detail;
      if (next) setPayrollTab(next);
    };
    window.addEventListener('hrms_payroll_tab_changed', onPayrollTabChanged);
    return () => window.removeEventListener('hrms_payroll_tab_changed', onPayrollTabChanged);
  }, []);
  const profileMenuRef = useRef<HTMLDivElement>(null);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const noticeRef = useRef<HTMLDivElement>(null);

  // Close profile dropdown on outside click or Escape key
  useEffect(() => {
    if (!profileMenuOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (profileMenuRef.current && !profileMenuRef.current.contains(e.target as Node)) {
        setProfileMenuOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setProfileMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [profileMenuOpen]);

  useEffect(() => {
    if (!notificationsOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (noticeRef.current && !noticeRef.current.contains(e.target as Node)) setNotificationsOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [notificationsOpen]);

  // Dynamic White-label Company Branding
  const [companyInfo, setCompanyInfo] = useState<{ name: string; logoUrl?: string }>({
    name: company?.name || user?.companyName || '',
    logoUrl: company?.logoUrl,
  });

  useEffect(() => {
    let isMounted = true;

    const cachedProfileCompany = (user as { companyProfile?: { name?: string; logoUrl?: string; adminAvatarUrl?: string; avatarUrl?: string; logo?: string } } | null)?.companyProfile;
    const resolvedCompany = company?.name ? company : cachedProfileCompany?.name ? cachedProfileCompany : null;
    if (resolvedCompany && resolvedCompany.name) {
      setCompanyInfo({
        name: resolvedCompany.name.replace(/\s+Inc\.?$/i, '').trim(),
        logoUrl:
          resolvedCompany.logoUrl ||
          (resolvedCompany as any).adminAvatarUrl ||
          (resolvedCompany as any).avatarUrl ||
          (resolvedCompany as any).logo,
      });
      return;
    }

    const updateBrand = async () => {
      try {
        let backendComp = null;
        try {
          backendComp = await api.getMyCompany();
        } catch {
          // ignore
        }

        if (isMounted && backendComp && backendComp.name) {
          setCompanyInfo({
            name: backendComp.name.replace(/\s+Inc\.?$/i, '').trim(),
            logoUrl:
              backendComp.logoUrl ||
              backendComp.adminAvatarUrl ||
              backendComp.avatarUrl ||
              (backendComp as any).logo,
          });
          return;
        }

        const companies = getAllCompanies();
        let matched = companies.find((c) => c.id === user?.companyId);
        if (!matched && user?.companyName) {
          matched = companies.find(
            (c) => c.name.toLowerCase() === user.companyName?.toLowerCase()
          );
        }
        if (!matched && user?.email) {
          matched = companies.find(
            (c) => c.adminUser?.email?.toLowerCase() === user.email.toLowerCase()
          );
        }

        const resolvedName =
          matched?.name ||
          user?.companyName ||
          'My Organization';
        const resolvedLogo = matched?.logoUrl;

        if (isMounted) {
          setCompanyInfo({
            name: resolvedName.replace(/\s+Inc\.?$/i, '').trim(),
            logoUrl: resolvedLogo,
          });
        }
      } catch {
        // fallback
      }
    };

    updateBrand();
    window.addEventListener('hrms_companies_updated', updateBrand);
    return () => {
      isMounted = false;
      window.removeEventListener('hrms_companies_updated', updateBrand);
    };
  }, [company, user?.companyId, user?.companyName]);

  // Dynamic Work Availability Status
  const [workStatus, setWorkStatus] = useState<string>('Working in Office');

  const displayCompanyName = (
    companyInfo.name ||
    company?.name ||
    user?.companyName ||
    (user as any)?.companyProfile?.name ||
    'My Organization'
  ).replace(/\s+Inc\.?$/i, '').trim();
  const companyInitial = (displayCompanyName[0] || 'O').toUpperCase();
  const companyLogo = resolveCompanyBrandAvatar(
    { ...company, logoUrl: company?.logoUrl || companyInfo.logoUrl },
    user,
    employees
  );

  const isDashboard = !activeModule || activeModule === 'dashboard';

  // Resolve page heading and icon for the animated morphing header slot
  const { title: resolvedPageTitle, icon: resolvedPageIcon } = useMemo(() => {
    let icon = <Clock className="w-3.5 h-3.5" />;
    switch (activeModule) {
      case 'dashboard':
        icon = <Home className="w-3.5 h-3.5" />;
        break;
      case 'attendance':
        icon = <Clock className="w-3.5 h-3.5" />;
        break;
      case 'employees':
        icon = <Users className="w-3.5 h-3.5" />;
        break;
      case 'team-directory':
        icon = <Users className="w-3.5 h-3.5" />;
        break;
      case 'leaves':
      case 'leave':
        icon = <CalendarOff className="w-3.5 h-3.5" />;
        break;
      case 'calendar':
        icon = <Calendar className="w-3.5 h-3.5" />;
        break;
      case 'notifications':
        icon = <Bell className="w-3.5 h-3.5" />;
        break;
      case 'payroll':
        icon = <CircleDollarSign className="w-3.5 h-3.5" />;
        break;
      case 'payslips':
        icon = <Receipt className="w-3.5 h-3.5" />;
        break;
      case 'organization':
        icon = <Building2 className="w-3.5 h-3.5" />;
        break;
      case 'announcements':
        icon = <Award className="w-3.5 h-3.5" />;
        break;
      case 'chat':
        icon = <MessageSquare className="w-3.5 h-3.5" />;
        break;
      case 'meetings':
        icon = <Video className="w-3.5 h-3.5" />;
        break;
      case 'reports':
        icon = <BarChart3 className="w-3.5 h-3.5" />;
        break;
      case 'recruitment':
        icon = <UserCheck className="w-3.5 h-3.5" />;
        break;
      case 'performance':
        icon = <Sparkles className="w-3.5 h-3.5" />;
        break;
      case 'training':
        icon = <Briefcase className="w-3.5 h-3.5" />;
        break;
      case 'documents':
        icon = <FolderLock className="w-3.5 h-3.5" />;
        break;
      case 'assets':
        icon = <ShieldCheck className="w-3.5 h-3.5" />;
        break;
      case 'resignations':
        icon = <LogOut className="w-3.5 h-3.5" />;
        break;
      case 'audit-logs':
        icon = <FileText className="w-3.5 h-3.5" />;
        break;
      case 'settings':
        icon = <Settings className="w-3.5 h-3.5" />;
        break;
      case 'profile':
        icon = <User className="w-3.5 h-3.5" />;
        break;
      default:
        icon = <Layers className="w-3.5 h-3.5" />;
    }

    if (pageTitle && pageTitle.trim()) {
      return { title: pageTitle.trim(), icon };
    }

    const userName = user?.firstName || (portalMode === 'admin' ? 'Admin' : 'Employee');
    switch (activeModule) {
      case 'dashboard':
        return {
          title: 'Dashboard',
          icon,
        };
      case 'attendance':
        return { title: 'Attendance', icon };
      case 'employees':
        return { title: 'Employees', icon };
      case 'team-directory':
        return { title: 'Team & Directory', icon };
      case 'leaves':
      case 'leave':
        return {
          title: portalMode === 'admin' ? 'Leave Requests' : 'My Leaves',
          icon,
        };
      case 'calendar':
        return { title: 'Calendar & Holidays', icon };
      case 'notifications':
        return { title: 'Notifications', icon };
      case 'payroll':
        return { title: 'Payroll', icon };
      case 'payslips':
        return { title: 'My Payslips', icon };
      case 'organization':
        return {
          title:
            activeSubTab === 'departments' || activeSubTab === 'teams'
              ? 'Employees'
              : activeSubTab === 'designations'
                ? 'Designations'
                : 'About Organisation',
          icon,
        };
      case 'announcements':
        return { title: 'Notice Board & Circulars', icon };
      case 'chat':
        return { title: 'Team Chat', icon };
      case 'meetings':
        return { title: 'Meetings', icon };
      case 'reports':
        return { title: 'Reports & Analytics', icon };
      case 'recruitment':
        return { title: 'Recruitment', icon };
      case 'performance':
        return { title: 'Performance Reviews', icon };
      case 'training':
        return { title: 'Training Programs', icon };
      case 'documents':
        return { title: 'Company Documents', icon };
      case 'assets':
        return { title: 'Assets', icon };
      case 'resignations':
        return {
          title: portalMode === 'admin' ? 'Resignations & Clearance' : 'My Resignation',
          icon,
        };
      case 'audit-logs':
        return { title: 'Audit Logs', icon };
      case 'settings':
        return { title: 'Settings & Preferences', icon };
      case 'profile':
        return { title: 'My Profile', icon };
      default:
        return {
          title: activeModule ? activeModule.charAt(0).toUpperCase() + activeModule.slice(1) : 'HRMS',
          icon,
        };
    }
  }, [activeModule, activeSubTab, portalMode, user?.firstName, pageTitle]);

  return (
    <header className="min-h-[56px] sm:min-h-[66px] pt-[env(safe-area-inset-top)] bg-white border-b border-[#e9ecef] px-2 sm:px-6 flex items-center justify-between sticky top-0 z-40 select-none shadow-2xs">
      {/* Left: Mobile Toggle, Back Button (nested pages), Brand Logo & Page Heading */}
      <div className="flex items-center gap-1.5 sm:gap-4 shrink-0 min-w-0">
        <button
          onClick={onOpenSidebar}
          className="min-w-[42px] min-h-[42px] flex items-center justify-center rounded-[10px] text-[#343a40] hover:text-[#212529] hover:bg-[#f8f9fa] md:hidden transition-colors cursor-pointer shrink-0 active:scale-95"
          title="Toggle navigation drawer"
          aria-label="Toggle navigation drawer"
        >
          <Menu className="w-5 h-5" />
        </button>
        <div className={`flex items-center gap-2 md:hidden min-w-0 transition-all duration-300 ${isScrolled ? 'max-w-[32px]' : 'max-w-[140px] min-[400px]:max-w-[190px] sm:max-w-none'}`}>
          <div className={`w-7 h-7 rounded-[8px] bg-white border border-slate-200 flex items-center justify-center font-black text-slate-800 text-xs shadow-xs shrink-0 overflow-hidden ${companyLogo ? '' : 'p-0.5'}`}>
            {companyLogo ? (
              <img
                src={companyLogo}
                alt={displayCompanyName}
                className="w-full h-full object-cover"
              />
            ) : (
              <span className="text-[11px] font-bold text-slate-700">{companyInitial}</span>
            )}
          </div>
          <div className={`min-w-0 ${isScrolled ? 'hidden' : 'hidden min-[340px]:block'}`}>
            {!displayCompanyName || /^(my\s*own\s*hrms|my\s*organization)$/i.test(displayCompanyName.trim()) ? (
              <img src="/brand-name.png" alt="myown hrms" className="h-3.5 w-auto object-contain" />
            ) : (
              <span className="font-semibold text-xs text-[#212529] tracking-tight block truncate leading-tight">
                {displayCompanyName}
              </span>
            )}
          </div>
        </div>

        {/* Header Title Slot: Live Clock on Dashboard; Module Name & Icon on All Other Pages */}
        <div className="flex items-center h-10 min-w-0">
          {isDashboard ? (
            <div className="hidden sm:flex items-center shrink-0">
              <LiveClock showIndicator={false} showTimezone={false} />
            </div>
          ) : (
            <div className="hidden sm:flex items-center min-w-0">
              <button
                type="button"
                onClick={subRoute?.onBack || onScrollToTop}
                title={subRoute?.onBack ? `Back to ${resolvedPageTitle}` : 'Click to scroll to top'}
                className="flex items-center gap-2 px-1.5 sm:px-2 py-1.5 rounded-[10px] hover:bg-[#f8f9fa] transition-all active:scale-95 cursor-pointer text-left group shrink-0"
              >
                <span className="w-6 h-6 text-[#1b4332] flex items-center justify-center shrink-0 transition-colors">
                  {resolvedPageIcon}
                </span>
                <span
                  className={`hrms-header-page-title text-xs sm:text-sm font-semibold tracking-tight truncate max-w-[140px] min-[400px]:max-w-[190px] sm:max-w-[240px] ${
                    subRoute ? 'text-[#64748B] group-hover:text-[#166534]' : 'text-[#0f172a]'
                  }`}
                >
                  {resolvedPageTitle}
                </span>
              </button>
              {subRoute && (
                <div className="flex items-center gap-1.5 min-w-0">
                  <ChevronRight className="w-3.5 h-3.5 text-[#94A3B8] shrink-0" />
                  <span className="text-xs sm:text-sm font-semibold tracking-tight text-[#0f172a] truncate max-w-[160px] md:max-w-[260px]">
                    {subRoute.title}
                  </span>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Right: Actions, Notifications, Profile */}
      <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
        {activeModule === 'attendance' && (
          <button
            type="button"
            onClick={() => window.dispatchEvent(new CustomEvent('hrms_open_wfh_modal'))}
            className="h-8 inline-flex items-center gap-1.5 px-2.5 rounded-[10px] border border-[#E2EAE5] bg-white hover:bg-[#E5F5EB]/60 text-[#111827] text-xs font-semibold shadow-2xs transition-colors cursor-pointer shrink-0"
          >
            <Home className="w-3.5 h-3.5 text-[#166534]" />
            <span className="hidden sm:inline">
              {portalMode === 'employee' && !['ADMIN', 'HR', 'MANAGER', 'TEAM_LEADER', 'SUPERVISOR', 'HR_ADMIN', 'COMPANY_ADMIN', 'ORG_ADMIN', 'SUPER_ADMIN'].includes(String(user?.role || '').toUpperCase())
                ? 'Request WFH'
                : 'WFH Requests'}
            </span>
            {wfhPendingCount > 0 && portalMode === 'admin' && (
              <span className="min-w-[16px] h-[16px] px-1 rounded-full bg-amber-500 text-white text-[10px] font-bold inline-flex items-center justify-center">
                {wfhPendingCount}
              </span>
            )}
          </button>
        )}
        {activeModule === 'tasks' && canManageTasks(user) && (
          <button
            type="button"
            onClick={() => window.dispatchEvent(new CustomEvent('hrms_open_add_task_modal'))}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-[10px] bg-[#2d6a4f] hover:bg-[#1b4332] text-white text-xs font-bold shadow-xs transition active:scale-95 cursor-pointer shrink-0"
          >
            <Plus className="w-3.5 h-3.5 stroke-[2.5]" />
            <span className="hidden sm:inline">Add New Task</span>
          </button>
        )}

        {(activeModule === 'leaves' || activeModule === 'leave') && (
          <>
            {canManageLeaveTypes(user) && (
              <button
                type="button"
                onClick={() => window.dispatchEvent(new CustomEvent('hrms_open_add_leave_type_modal'))}
                className="h-8 inline-flex items-center gap-1.5 px-3 rounded-[10px] border border-[#95D5B2] bg-[#E5F5EB] hover:bg-[#D1F0DC] text-[#14532D] text-xs font-bold shadow-2xs transition-colors cursor-pointer shrink-0 whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5 text-[#14532D]" />
                <span className="hidden sm:inline">Add Leave Type</span>
              </button>
            )}
            {canApplyOwnLeave(user) && !['ADMIN', 'SUPER_ADMIN', 'COMPANY_ADMIN', 'ORG_ADMIN'].includes(String(user?.role || '').toUpperCase()) && (
              <button
                type="button"
                onClick={onOpenLeaveModal}
                className="h-8 inline-flex items-center gap-1.5 px-3 rounded-[10px] bg-[#166534] hover:bg-[#14532D] text-white text-xs font-semibold shadow-2xs transition-colors cursor-pointer shrink-0 whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5 stroke-[2.5]" />
                <span className="hidden sm:inline">{portalMode === 'employee' ? 'Apply for Leave' : 'Apply Leave'}</span>
              </button>
            )}
          </>
        )}

        {activeModule === 'payroll' && (
          <div className="hidden md:inline-flex items-center gap-1 bg-slate-100 p-1 rounded-xl border border-slate-200 text-xs font-semibold whitespace-nowrap shrink-0">
            {([
              ['runs', 'Payroll Runs', Play],
              ['salaries', 'Salary & PF', Users],
              ['advances', 'Advances', Wallet],
              ['reports', 'Reports', BarChart3],
              ...(!['ADMIN', 'SUPER_ADMIN'].includes(String(user?.role || '').toUpperCase())
                ? ([['my-payslips', 'My Payslips', FileText]] as const)
                : []),
            ] as const).map(([key, label, Icon]) => (
              <button
                key={key}
                type="button"
                onClick={() => {
                  setPayrollTab(key);
                  window.dispatchEvent(new CustomEvent('hrms_payroll_tab', { detail: key }));
                }}
                className={`px-2.5 py-1.5 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition cursor-pointer ${
                  payrollTab === key ? 'bg-white text-emerald-800 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span>{label}</span>
              </button>
            ))}
          </div>
        )}

        {/* Admin Quick Action Buttons in Top Header */}
        {portalMode === 'admin' && (() => {
          const isLeavesActive = activeModule === 'leaves' && !isAddEmployeeModalOpen;
          const isAddStaffActive = isAddEmployeeModalOpen;
          const isHolidaysActive = activeModule === 'calendar' && !isAddEmployeeModalOpen;
          const getBtnCls = (active: boolean) =>
            `group relative inline-flex items-center justify-center p-2 rounded-[10px] active:scale-95 border shadow-2xs transition-all cursor-pointer shrink-0 ${active
              ? 'bg-[#1b4332] text-white border-[#1b4332]'
              : 'bg-[#f8f9fa] hover:bg-[#d8f3dc] text-[#343a40] hover:text-[#1b4332] border-[#dee2e6] hover:border-[#95d5b2]'
            }`;
          const tooltipCls =
            'pointer-events-none absolute top-full left-1/2 -translate-x-1/2 mt-2 px-2.5 py-1 rounded-lg bg-slate-900 text-white text-[10px] font-semibold whitespace-nowrap shadow-lg opacity-0 -translate-y-1 scale-95 group-hover:opacity-100 group-hover:translate-y-0 group-hover:scale-100 transition-all duration-150 z-50';
          return (
            <div className="flex items-center gap-1.5 shrink-0">
              {isModuleAllowedForUser('companies', user) && (
                <button
                  type="button"
                  onClick={() => onNavigateModule?.('companies')}
                  className={getBtnCls(activeModule === 'companies')}
                  aria-label="Companies"
                >
                  <Building2 className={`w-4 h-4 shrink-0 ${activeModule === 'companies' ? 'text-white' : 'text-[#2d6a4f]'}`} />
                  <span className={tooltipCls}>
                    <span className="absolute bottom-full left-1/2 -translate-x-1/2 border-4 border-transparent border-b-slate-900" />
                    Companies
                  </span>
                </button>
              )}

              {isModuleAllowedForUser('plans', user) && (
                <button
                  type="button"
                  onClick={() => onNavigateModule?.('plans')}
                  className={getBtnCls(activeModule === 'plans')}
                  aria-label="Plans"
                >
                  <Receipt className={`w-4 h-4 shrink-0 ${activeModule === 'plans' ? 'text-white' : 'text-[#2d6a4f]'}`} />
                  <span className={tooltipCls}>
                    <span className="absolute bottom-full left-1/2 -translate-x-1/2 border-4 border-transparent border-b-slate-900" />
                    Plans
                  </span>
                </button>
              )}

              {isModuleAllowedForUser('orders', user) && (
                <button
                  type="button"
                  onClick={() => onNavigateModule?.('orders')}
                  className={getBtnCls(activeModule === 'orders')}
                  aria-label="Orders"
                >
                  <CalendarCheck className={`w-4 h-4 shrink-0 ${activeModule === 'orders' ? 'text-white' : 'text-[#2d6a4f]'}`} />
                  <span className={tooltipCls}>
                    <span className="absolute bottom-full left-1/2 -translate-x-1/2 border-4 border-transparent border-b-slate-900" />
                    Orders
                  </span>
                </button>
              )}

              {isModuleAllowedForUser('leaves', user) && (
                <button
                  id="btn-header-admin-leaves"
                  type="button"
                  onClick={() => onNavigateModule?.('leaves')}
                  className={getBtnCls(isLeavesActive)}
                  aria-label="Leave Requests"
                >
                  <CalendarCheck className={`w-4 h-4 shrink-0 ${isLeavesActive ? 'text-white' : 'text-[#2d6a4f]'}`} />
                  {pendingLeavesCount > 0 && (
                    <span
                      className={`absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full text-[10px] font-bold flex items-center justify-center leading-none ${
                        isLeavesActive ? 'bg-emerald-400 text-[#1b4332]' : 'bg-[#2d6a4f] text-white'
                      }`}
                    >
                      {pendingLeavesCount}
                    </span>
                  )}
                  <span className={tooltipCls}>
                    <span className="absolute bottom-full left-1/2 -translate-x-1/2 border-4 border-transparent border-b-slate-900" />
                    Leave Requests
                  </span>
                </button>
              )}

              {canCreateUser(user) && isModuleAllowedForUser('employees', user) && (
                <button
                  id="btn-header-admin-add-staff"
                  type="button"
                  onClick={onOpenAddEmployeeModal}
                  className={getBtnCls(isAddStaffActive)}
                  aria-label="Add Staff"
                >
                  <UserPlus className={`w-4 h-4 shrink-0 ${isAddStaffActive ? 'text-white' : 'text-[#2d6a4f]'}`} />
                  <span className={tooltipCls}>
                    <span className="absolute bottom-full left-1/2 -translate-x-1/2 border-4 border-transparent border-b-slate-900" />
                    Add Staff
                  </span>
                </button>
              )}

              {isModuleAllowedForUser('calendar', user) && (
                <button
                  id="btn-header-admin-holidays"
                  type="button"
                  onClick={() => onNavigateModule?.('calendar')}
                  className={`hidden sm:inline-flex ${getBtnCls(isHolidaysActive).replace('inline-flex ', '')}`}
                  aria-label="Holidays"
                >
                  <Calendar className={`w-4 h-4 shrink-0 ${isHolidaysActive ? 'text-white' : 'text-[#2d6a4f]'}`} />
                  <span className={tooltipCls}>
                    <span className="absolute bottom-full left-1/2 -translate-x-1/2 border-4 border-transparent border-b-slate-900" />
                    Holidays
                  </span>
                </button>
              )}
            </div>
          );
        })()}

        {/* Shortcut Action Buttons (Transferred from Employee Dashboard Banner) */}
        {portalMode !== 'admin' && (() => {
          const isApplyLeaveActive = isLeaveModalOpen;
          const isPayslipsActive = (activeModule === 'payslips' || activeModule === 'payroll') && !isLeaveModalOpen;
          const getBtnCls = (active: boolean) =>
            `group relative inline-flex items-center justify-center w-9 h-9 rounded-full active:scale-95 border shadow-2xs transition-all cursor-pointer shrink-0 ${active
              ? 'bg-[#075B3D] text-white border-[#075B3D]'
              : 'bg-[#f4f8f5] hover:bg-[#ddf3e5] text-[#176b4d] hover:text-[#075B3D] border-[#dce6df] hover:border-[#b7dec7]'
            }`;
          const tooltipCls =
            'pointer-events-none absolute top-full left-1/2 -translate-x-1/2 mt-2 px-2.5 py-1 rounded-lg bg-slate-900 text-white text-[10px] font-semibold whitespace-nowrap shadow-lg opacity-0 -translate-y-1 scale-95 group-hover:opacity-100 group-hover:translate-y-0 group-hover:scale-100 transition-all duration-150 z-50';
          return (
            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
              {!resigned && isModuleAllowedForUser('attendance', user) && (
                <>
                  {(punchStatus === 'not_started' || punchStatus === 'completed') && (
                    <button
                      id="btn-header-clock-in"
                      type="button"
                      disabled={punchActionLoading}
                      onClick={() => void checkIn()}
                      className="group relative inline-flex items-center justify-center h-9 px-2.5 md:px-3.5 rounded-full bg-[#166534] hover:bg-[#14532D] text-white text-xs font-semibold gap-1.5 shadow-2xs transition-all active:scale-95 disabled:opacity-50 cursor-pointer shrink-0"
                      aria-label="Clock In"
                    >
                      <LogIn className="w-3.5 h-3.5 shrink-0" />
                      <span className="hidden md:inline">{punchActionLoading ? 'Clocking In...' : 'Clock In'}</span>
                      <span className={tooltipCls}>
                        <span className="absolute bottom-full left-1/2 -translate-x-1/2 border-4 border-transparent border-b-slate-900" />
                        Clock In
                      </span>
                    </button>
                  )}

                  {punchStatus === 'working' && (
                    <>
                      <button
                        id="btn-header-take-break"
                        type="button"
                        disabled={punchActionLoading}
                        onClick={() => setBreakConfirmAction('start_break')}
                        className="group relative inline-flex items-center justify-center h-9 px-2.5 md:px-3 rounded-full bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 text-xs font-semibold gap-1.5 shadow-2xs transition-all active:scale-95 disabled:opacity-50 cursor-pointer shrink-0"
                        aria-label="Take Break"
                      >
                        <Coffee className="w-3.5 h-3.5 shrink-0" />
                        <span className="hidden md:inline">Break</span>
                        <span className={tooltipCls}>
                          <span className="absolute bottom-full left-1/2 -translate-x-1/2 border-4 border-transparent border-b-slate-900" />
                          Take Break
                        </span>
                      </button>

                      <button
                        id="btn-header-clock-out"
                        type="button"
                        disabled={punchActionLoading}
                        onClick={() => void checkOut()}
                        className="group relative inline-flex items-center justify-center h-9 px-2.5 md:px-3 rounded-full bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-semibold gap-1.5 shadow-2xs transition-all active:scale-95 disabled:opacity-50 cursor-pointer shrink-0"
                        aria-label="Clock Out"
                      >
                        <LogOut className="w-3.5 h-3.5 shrink-0" />
                        <span className="hidden md:inline">Clock Out</span>
                        <span className={tooltipCls}>
                          <span className="absolute bottom-full left-1/2 -translate-x-1/2 border-4 border-transparent border-b-slate-900" />
                          Clock Out
                        </span>
                      </button>
                    </>
                  )}

                  {punchStatus === 'on_break' && (
                    <>
                      <button
                        id="btn-header-resume-work"
                        type="button"
                        disabled={punchActionLoading}
                        onClick={() => setBreakConfirmAction('resume_work')}
                        className="group relative inline-flex items-center justify-center h-9 px-2.5 md:px-3 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold gap-1.5 shadow-2xs transition-all active:scale-95 disabled:opacity-50 cursor-pointer shrink-0"
                        aria-label="Resume Work"
                      >
                        <Play className="w-3.5 h-3.5 fill-current shrink-0" />
                        <span className="hidden md:inline">Resume</span>
                        <span className={tooltipCls}>
                          <span className="absolute bottom-full left-1/2 -translate-x-1/2 border-4 border-transparent border-b-slate-900" />
                          Resume Work
                        </span>
                      </button>

                      <button
                        id="btn-header-clock-out-disabled"
                        type="button"
                        disabled
                        className="group relative inline-flex items-center justify-center h-9 px-2.5 md:px-3 rounded-full bg-slate-100 text-slate-400 border border-slate-200 text-xs font-semibold gap-1.5 cursor-not-allowed shrink-0"
                        aria-label="Clock Out (Resume work first)"
                        title="Resume work before clocking out"
                      >
                        <LogOut className="w-3.5 h-3.5 shrink-0" />
                        <span className="hidden md:inline">Clock Out</span>
                      </button>
                    </>
                  )}
                </>
              )}

              {!resigned && isModuleAllowedForUser('leaves', user) && (
                <button
                  id="btn-header-apply-leave"
                  type="button"
                  onClick={onOpenLeaveModal}
                  className={getBtnCls(isApplyLeaveActive)}
                  aria-label="Apply Leave"
                >
                  <Calendar className={`w-4 h-4 shrink-0 ${isApplyLeaveActive ? 'text-white' : 'text-[#176b4d]'}`} />
                  <span className={tooltipCls}>
                    <span className="absolute bottom-full left-1/2 -translate-x-1/2 border-4 border-transparent border-b-slate-900" />
                    Apply Leave
                  </span>
                </button>
              )}

              {isModuleAllowedForUser('payslips', user) && (
                <button
                  id="btn-header-payslips"
                  type="button"
                  onClick={() => onNavigateModule?.('payslips')}
                  className={getBtnCls(isPayslipsActive)}
                  aria-label="My Payslips"
                >
                  <Receipt className={`w-4 h-4 shrink-0 ${isPayslipsActive ? 'text-white' : 'text-[#176b4d]'}`} />
                  <span className={tooltipCls}>
                    <span className="absolute bottom-full left-1/2 -translate-x-1/2 border-4 border-transparent border-b-slate-900" />
                    My Payslips
                  </span>
                </button>
              )}
            </div>
          );
        })()}

        {!resigned && (
        <div ref={noticeRef} className="relative shrink-0">
          <button
            id="btn-header-notifications"
            type="button"
            onClick={() => {
              setNotificationsOpen((open) => {
                const next = !open;
                if (next) void refreshNotices();
                return next;
              });
            }}
            className={`group relative inline-flex items-center justify-center active:scale-95 border shadow-2xs transition-all cursor-pointer shrink-0 ${
              portalMode === 'admin' ? 'p-2 rounded-[10px]' : 'w-9 h-9 rounded-full'
            } ${
              notificationsOpen
                ? 'bg-[#075B3D] text-white border-[#075B3D]'
                : portalMode === 'admin'
                  ? 'bg-[#f8f9fa] hover:bg-[#d8f3dc] text-[#343a40] hover:text-[#1b4332] border-[#dee2e6] hover:border-[#95d5b2]'
                  : 'bg-[#f4f8f5] hover:bg-[#ddf3e5] text-[#176b4d] hover:text-[#075B3D] border-[#dce6df] hover:border-[#b7dec7]'
            }`}
            aria-label="Notifications"
          >
            <Bell className={`w-4 h-4 shrink-0 ${notificationsOpen ? 'text-white' : 'text-[#176b4d]'}`} />
            {unreadNoticesCount > 0 && (
              <span className="absolute -top-0.5 -right-0.5 min-w-[17px] h-[17px] px-1 rounded-full bg-[#EF4444] text-white text-[10px] font-bold flex items-center justify-center ring-2 ring-white">
                {unreadNoticesCount > 9 ? '9+' : unreadNoticesCount}
              </span>
            )}
            {!notificationsOpen && (
              <span className="pointer-events-none absolute top-full left-1/2 -translate-x-1/2 mt-2 px-2.5 py-1 rounded-lg bg-slate-900 text-white text-[10px] font-semibold whitespace-nowrap shadow-lg opacity-0 -translate-y-1 scale-95 group-hover:opacity-100 group-hover:translate-y-0 group-hover:scale-100 transition-all duration-150 z-50">
                <span className="absolute bottom-full left-1/2 -translate-x-1/2 border-4 border-transparent border-b-slate-900" />
                Notifications
              </span>
            )}
          </button>
          {notificationsOpen && (
            <div className="fixed sm:absolute left-3 right-3 sm:left-auto sm:right-0 top-[62px] sm:top-11 z-50 sm:w-[340px] max-w-[calc(100vw-24px)] rounded-2xl border border-[#dee2e6] bg-white shadow-xl overflow-hidden">
              <div className="px-3 py-2 border-b border-[#e9ecef] flex items-center justify-between gap-2">
                <p className="text-sm font-semibold text-[#212529]">Notifications</p>
                {notices.length > 0 && (
                  <div className="flex items-center gap-2.5">
                    {unreadNoticesCount > 0 && (
                      <button type="button" onClick={markAllNoticesRead} className="text-[11px] font-semibold text-slate-600 hover:text-[#2d6a4f] cursor-pointer">
                        Mark all read
                      </button>
                    )}
                  </div>
                )}
              </div>
              <div className="max-h-80 overflow-y-auto">
                {noticesLoading && notices.length === 0 ? (
                  <p className="px-3 py-6 text-center text-xs text-[#6c757d]">Loading notifications...</p>
                ) : noticesError ? (
                  <p className="px-3 py-6 text-center text-xs text-rose-600">{noticesError}</p>
                ) : notices.length === 0 ? (
                  <p className="px-3 py-6 text-center text-xs text-[#6c757d]">No new notifications.</p>
                ) : notices.map((notice) => {
                  const isUnread = !readNoticeIds.includes(notice.id);
                  return (
                    <button
                      key={notice.id}
                      type="button"
                      onClick={() => {
                        markNoticeRead(notice.id);
                        setNotificationsOpen(false);
                        if (notice.module === 'chat') {
                          onOpenChat ? onOpenChat() : onNavigateModule?.('chat');
                        } else if (notice.module) {
                          onNavigateModule?.(notice.module);
                        }
                      }}
                      className={`w-full text-left px-3 py-2.5 border-b border-[#f1f3f5] hover:bg-[#f8f9fa] cursor-pointer flex items-start gap-2 ${
                        isUnread ? 'bg-emerald-50/35' : ''
                      }`}
                    >
                      <span className={`mt-1.5 w-2 h-2 rounded-full shrink-0 ${isUnread ? 'bg-[#2d6a4f]' : 'bg-transparent'}`} />
                      <div className="min-w-0 flex-1">
                        <p className="text-[13px] font-semibold text-[#212529] truncate">{notice.title}</p>
                        <p className="text-[12px] text-[#495057] line-clamp-2">{notice.message}</p>
                        {(notice.displayDate || notice.createdAt) && (
                          <p className="text-[10px] text-[#868e96] mt-0.5">
                            {notice.displayDate && notice.displayTime
                              ? `${notice.displayDate} · ${notice.displayTime}`
                              : new Date(notice.createdAt).toLocaleString()}
                          </p>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
        )}

        {/* User Profile Dropdown */}
        <div ref={profileMenuRef} className="relative shrink-0">
          <button
            onClick={() => setProfileMenuOpen(!profileMenuOpen)}
            className="flex items-center gap-1.5 sm:gap-2 p-1 rounded-[10px] hover:bg-[#f8f9fa] transition-colors cursor-pointer shrink-0"
          >
            <div className="w-[32px] sm:w-[34px] h-[32px] sm:h-[34px] rounded-full bg-[#d8f3dc] text-[#1b4332] font-extrabold text-xs flex items-center justify-center shrink-0 shadow-2xs border border-[#95d5b2] overflow-hidden">
              {user.avatarUrl ? (
                <img
                  src={getSharpAvatarUrl(user.avatarUrl, 128)}
                  alt={user.firstName || 'User'}
                  className="w-full h-full object-cover object-top"
                />
              ) : (
                <>{readableInitials(user.firstName, user.lastName, user.email)}</>
              )}
            </div>
            <div className="hidden md:block text-left min-w-0 max-w-[110px] lg:max-w-[140px]">
              <span className="text-xs font-semibold text-[#212529] leading-tight block truncate">
                {user.firstName || 'User'} {user.lastName || ''}
              </span>
              <span className="text-[10px] text-[#343a40] leading-none block truncate">
                {user.role ? (user.role === 'ADMIN' ? 'Administrator' : user.role === 'HR' ? 'HR Manager' : user.role === 'MANAGER' ? 'Manager' : user.role === 'TEAM_LEADER' ? 'Team Leader' : user.role === 'SUPERVISOR' ? 'Supervisor' : user.role === 'SUPER_ADMIN' ? 'Super Admin' : 'Employee') : (portalMode === 'admin' ? 'Administrator' : 'Employee')}
              </span>
            </div>
            <ChevronDown className="w-3.5 h-3.5 text-[#343a40] shrink-0" />
          </button>

          {profileMenuOpen && (
            <div className="absolute right-0 mt-2 w-56 max-w-[calc(100vw-24px)] rounded-[13px] bg-white border border-[#e9ecef] shadow-xl py-1.5 z-50 animate-in fade-in zoom-in-95 duration-150">
              <div className="px-3.5 py-2.5 border-b border-[#f8f9fa] flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-full bg-[#f8f9fa] text-[#343a40] font-bold text-xs flex items-center justify-center shrink-0 border border-[#dee2e6] overflow-hidden">
                  {user.avatarUrl ? (
                    <img src={getSharpAvatarUrl(user.avatarUrl, 128)} alt="Avatar" className="w-full h-full object-cover object-top" />
                  ) : (
                    <>{readableInitials(user.firstName, user.lastName, user.email)}</>
                  )}
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-bold text-[#212529] truncate">
                    {user.firstName || 'User'} {user.lastName || ''}
                  </p>
                  <p className="text-[11px] text-[#343a40] truncate">
                    {user.email || ''}
                  </p>
                </div>
              </div>

              {(onNavigateModule || onOpenProfile) && (
                <button
                  onClick={() => {
                    setProfileMenuOpen(false);
                    if (onNavigateModule) {
                      onNavigateModule('profile');
                    } else {
                      onOpenProfile?.();
                    }
                  }}
                  className="w-full px-3.5 py-2 text-left text-xs font-medium text-[#212529] hover:bg-[#f8f9fa] flex items-center gap-2 transition-colors cursor-pointer"
                >
                  <User className="w-3.5 h-3.5 text-[#343a40]" />
                  My Profile
                </button>
              )}

              {portalMode === 'admin' && isModuleAllowedForUser('settings', user) && onNavigateSettings && (
                <button
                  onClick={() => {
                    setProfileMenuOpen(false);
                    onNavigateSettings();
                  }}
                  className="w-full px-3.5 py-2 text-left text-xs font-medium text-[#212529] hover:bg-[#f8f9fa] flex items-center gap-2 transition-colors cursor-pointer"
                >
                  <Settings className="w-3.5 h-3.5 text-[#343a40]" />
                  Settings
                </button>
              )}

              {canInstallPwa && (
                <button
                  onClick={async () => {
                    setProfileMenuOpen(false);
                    await triggerPwaInstall();
                  }}
                  className="w-full px-3.5 py-2 text-left text-xs font-semibold text-[#166534] hover:bg-[#f0f9f4] flex items-center gap-2 transition-colors cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5 text-[#166534]" />
                  Install Web App
                </button>
              )}

              <div className="border-t border-[#f8f9fa] my-1" />

              <button
                onClick={() => {
                  setProfileMenuOpen(false);
                  setLogoutConfirmOpen(true);
                }}
                className="w-full px-3.5 py-2 text-left text-xs font-semibold text-[#ef4444] hover:bg-[#fee2e2] flex items-center gap-2 transition-colors cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5 text-[#ef4444]" />
                Sign Out
              </button>
            </div>
          )}
        </div>
      </div>

      <ConfirmDialog
        isOpen={logoutConfirmOpen}
        title="Sign Out"
        message="Are you sure you want to sign out of your account?"
        confirmLabel={logoutLoading ? 'Signing Out...' : 'Sign Out'}
        cancelLabel="Cancel"
        variant="danger"
        onCancel={() => {
          if (!logoutLoading) setLogoutConfirmOpen(false);
        }}
        onConfirm={async () => {
          setLogoutLoading(true);
          try {
            await logout();
            if (typeof window !== 'undefined') {
              window.location.replace('/login');
            } else {
              router.replace('/login');
            }
          } finally {
            setLogoutLoading(false);
            setLogoutConfirmOpen(false);
          }
        }}
      />

      {typeof document !== 'undefined' &&
        breakConfirmAction &&
        createPortal(
          <div
            onClick={() => {
              if (!punchActionLoading) setBreakConfirmAction(null);
            }}
            className="fixed inset-0 z-[200] flex items-center justify-center p-4 bg-slate-900/25 animate-in fade-in duration-150"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-sm rounded-2xl bg-white border border-slate-200 shadow-2xl p-5 space-y-4"
            >
              <div className="flex items-start gap-3">
                <div
                  className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 ${
                    breakConfirmAction === 'start_break'
                      ? 'border-amber-200 text-amber-700'
                      : 'border-emerald-200 text-emerald-700'
                  }`}
                >
                  {breakConfirmAction === 'start_break' ? (
                    <Coffee className="w-5 h-5" />
                  ) : (
                    <Play className="w-5 h-5 fill-current" />
                  )}
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm font-bold text-slate-900">
                    {breakConfirmAction === 'start_break' ? 'Start Break?' : 'Resume Work?'}
                  </h3>
                  <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                    {breakConfirmAction === 'start_break'
                      ? 'Your active work timer will pause and your break timer will start.'
                      : 'Your break will end and your active work timer will resume.'}
                  </p>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  disabled={punchActionLoading}
                  onClick={() => setBreakConfirmAction(null)}
                  className="px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 transition cursor-pointer disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={punchActionLoading}
                  onClick={async () => {
                    const action = breakConfirmAction;
                    const ok = action === 'start_break' ? await takeBreak() : await resumeWork();
                    if (ok) setBreakConfirmAction(null);
                  }}
                  className={`px-4 py-2 rounded-xl text-xs font-bold text-white shadow-xs transition active:scale-95 cursor-pointer disabled:opacity-50 ${
                    breakConfirmAction === 'start_break'
                      ? 'bg-amber-600 hover:bg-amber-700'
                      : 'bg-[#166534] hover:bg-[#14532D]'
                  }`}
                >
                  {punchActionLoading
                    ? breakConfirmAction === 'start_break'
                      ? 'Starting...'
                      : 'Resuming...'
                    : breakConfirmAction === 'start_break'
                      ? 'Confirm Break'
                      : 'Confirm Resume'}
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </header>
  );
};
