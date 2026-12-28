'use client';

import React, { useState, useEffect, useCallback, useRef } from 'react';
import dynamic from 'next/dynamic';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { AlertTriangle, LogOut } from 'lucide-react';
import { Sidebar } from '../../components/Sidebar';
import { Header } from '../../components/Header';
import { DashboardView } from '../../components/DashboardView';
import { getTotalUnreadChatCount, ADMIN_USER_ID } from '../../lib/chatService';
import { moduleFromPath, pathForModule } from '../../lib/appRoutes';
import { LandingPage } from '../../components/landing/LandingPage';
import { MobileBottomNav } from '../../components/common/MobileBottomNav';

const ModuleLoadingSkeleton = () => (
  <div className="space-y-4 animate-pulse">
    <div className="h-24 rounded-2xl bg-white border border-slate-200/80" />
    <div className="h-64 rounded-2xl bg-white border border-slate-200/80" />
  </div>
);

const CalendarModule = dynamic(() => import('../../components/modules/CalendarModule').then((m) => m.CalendarModule), { loading: () => <ModuleLoadingSkeleton /> });
const EmployeesModule = dynamic(() => import('../../components/modules/EmployeesModule').then((m) => m.EmployeesModule), { loading: () => <ModuleLoadingSkeleton /> });
const AttendanceModule = dynamic(() => import('../../components/modules/AttendanceModule').then((m) => m.AttendanceModule), { loading: () => <ModuleLoadingSkeleton /> });
const LeaveModule = dynamic(() => import('../../components/modules/LeaveModule').then((m) => m.LeaveModule), { loading: () => <ModuleLoadingSkeleton /> });
const PayrollModule = dynamic(() => import('../../components/modules/PayrollModule').then((m) => m.PayrollModule), { loading: () => <ModuleLoadingSkeleton /> });
const EmployeePayslipsModule = dynamic(() => import('../../components/modules/EmployeePayslipsModule').then((m) => m.EmployeePayslipsModule), { loading: () => <ModuleLoadingSkeleton /> });
const RecruitmentModule = dynamic(() => import('../../components/modules/RecruitmentModule').then((m) => m.RecruitmentModule), { loading: () => <ModuleLoadingSkeleton /> });
const PerformanceModule = dynamic(() => import('../../components/modules/PerformanceModule').then((m) => m.PerformanceModule), { loading: () => <ModuleLoadingSkeleton /> });
const OrganizationModule = dynamic(() => import('../../components/modules/OrganizationModule').then((m) => m.OrganizationModule), { loading: () => <ModuleLoadingSkeleton /> });
const TrainingModule = dynamic(() => import('../../components/modules/TrainingModule').then((m) => m.TrainingModule), { loading: () => <ModuleLoadingSkeleton /> });
const DocumentsModule = dynamic(() => import('../../components/modules/DocumentsModule').then((m) => m.DocumentsModule), { loading: () => <ModuleLoadingSkeleton /> });
const AssetsModule = dynamic(() => import('../../components/modules/AssetsModule').then((m) => m.AssetsModule), { loading: () => <ModuleLoadingSkeleton /> });
const ResignationsModule = dynamic(() => import('../../components/modules/ResignationsModule').then((m) => m.ResignationsModule), { loading: () => <ModuleLoadingSkeleton /> });
const AnnouncementsModule = dynamic(() => import('../../components/modules/AnnouncementsModule').then((m) => m.AnnouncementsModule), { loading: () => <ModuleLoadingSkeleton /> });
const ChatModule = dynamic(() => import('../../components/modules/ChatModule').then((m) => m.ChatModule), { loading: () => <ModuleLoadingSkeleton /> });
const MeetingsModule = dynamic(() => import('../../components/modules/MeetingsModule').then((m) => m.MeetingsModule), { loading: () => <ModuleLoadingSkeleton /> });
const ReportsModule = dynamic(() => import('../../components/modules/ReportsModule').then((m) => m.ReportsModule), { loading: () => <ModuleLoadingSkeleton /> });
const AuditLogsModule = dynamic(() => import('../../components/modules/AuditLogsModule').then((m) => m.AuditLogsModule), { loading: () => <ModuleLoadingSkeleton /> });
const SettingsModule = dynamic(() => import('../../components/modules/SettingsModule').then((m) => m.SettingsModule), { loading: () => <ModuleLoadingSkeleton /> });
const CompaniesModule = dynamic(() => import('../../components/modules/CompaniesModule').then((m) => m.CompaniesModule), { loading: () => <ModuleLoadingSkeleton /> });
const PlansModule = dynamic(() => import('../../components/modules/PlansModule').then((m) => m.PlansModule), { loading: () => <ModuleLoadingSkeleton /> });
const OrdersModule = dynamic(() => import('../../components/modules/OrdersModule').then((m) => m.OrdersModule), { loading: () => <ModuleLoadingSkeleton /> });
const SupportModule = dynamic(() => import('../../components/modules/SupportModule').then((m) => m.SupportModule), { loading: () => <ModuleLoadingSkeleton /> });
const TasksModule = dynamic(() => import('../../components/modules/TasksModule').then((m) => m.TasksModule), { loading: () => <ModuleLoadingSkeleton /> });
const TeamDirectoryModule = dynamic(() => import('../../components/modules/TeamDirectoryModule').then((m) => m.TeamDirectoryModule), { loading: () => <ModuleLoadingSkeleton /> });
const ProfileModule = dynamic(() => import('../../components/modules/ProfileModule').then((m) => m.ProfileModule), { loading: () => <ModuleLoadingSkeleton /> });
const NotificationsModule = dynamic(() => import('../../components/modules/NotificationsModule').then((m) => m.NotificationsModule), { loading: () => <ModuleLoadingSkeleton /> });

const AttendanceModal = dynamic(() => import('../../components/modals/AttendanceModal').then((m) => m.AttendanceModal), { ssr: false });
const LeaveModal = dynamic(() => import('../../components/modals/LeaveModal').then((m) => m.LeaveModal), { ssr: false });
const EmployeeDrawer = dynamic(() => import('../../components/modals/EmployeeDrawer').then((m) => m.EmployeeDrawer), { ssr: false });
const EmployeeProfileModal = dynamic(() => import('../../components/modals/EmployeeProfileModal').then((m) => m.EmployeeProfileModal), { ssr: false });
const GlobalSearchModal = dynamic(() => import('../../components/modals/GlobalSearchModal').then((m) => m.GlobalSearchModal), { ssr: false });
const UpgradePlanModal = dynamic(() => import('../../components/modals/UpgradePlanModal').then((m) => m.UpgradePlanModal), { ssr: false });
const MandatoryProfilePhotoModal = dynamic(() => import('../../components/modals/MandatoryProfilePhotoModal').then((m) => m.MandatoryProfilePhotoModal), { ssr: false });
import { WavyBackground } from '../../components/common/WavyBackground';
import { BouncingDotsLoader } from '../../components/common/BouncingDotsLoader';
import { checkEmployeePunchEligibility } from '../../lib/attendanceService';
import { useAuth, isUserAdminRole } from '../../context/AuthContext';
import { canManagePayroll, isModuleAllowedForUser } from '../../lib/rolePermissions';
import { useCompanyLive } from '../../lib/useCompanyLive';
import { useSocket } from '../../context/SocketContext';
import { api, clearApiCache } from '../../lib/api';
import {
  Employee,
  Department,
  Designation,
  Location,
  LeaveRequest,
  AttendanceRecord,
  PayrollRecord,
  JobOpening,
  Candidate,
  CompanyAsset,
} from '../../types/hrms';

export function WorkspaceApp() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const urlTab = searchParams?.get('tab') || '';
  const { user, isAuthenticated, isLoading, portalMode, setPortalMode, logout, planStatus: planGate, refreshPlanStatus: refreshPlanGate } = useAuth();
  const activeModule = moduleFromPath(pathname);
  const [subTab, setSubTab] = useState<string>(() => urlTab || '');
  const [sidebarOpen, setSidebarOpen] = useState(false);

  useEffect(() => {
    setSidebarOpen(false);
  }, [pathname, urlTab]);

  useEffect(() => {
    if (activeModule === 'organization') {
      setSubTab(urlTab || 'about');
    } else {
      setSubTab(urlTab || '');
    }
  }, [activeModule, urlTab]);

  // Backward compatibility: If an old URL such as /?module=attendance is accessed, redirect to clean path /attendance
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const urlParams = new URLSearchParams(window.location.search);
    if (urlParams.get('login') === 'true' || window.location.hash === '#login') {
      router.push('/login');
    }
  }, [router]);

  useEffect(() => {
    if (!isLoading && !isAuthenticated && pathname && pathname !== '/') {
      router.replace('/login');
    }
  }, [isLoading, isAuthenticated, pathname, router]);

  useEffect(() => {
    if (!isAuthenticated || typeof window === 'undefined') return;
    if ((user as any)?.faceKioskOnly) {
      router.replace('/face-clock');
      return;
    }
    const initMod = localStorage.getItem('hrms_initial_module');
    if (initMod) {
      localStorage.removeItem('hrms_initial_module');
      const nextPath = pathForModule(initMod);
      if (pathname !== nextPath) router.replace(nextPath);
      return;
    }
    const segment = pathname.split('/').filter(Boolean)[0] || '';
    if (!segment || pathname === '/') {
      router.replace('/dashboard');
      return;
    }
    if (segment !== activeModule) {
      router.replace(pathForModule(activeModule));
    }
  }, [isAuthenticated, pathname, activeModule, router]);

  // Data state
  const [stats, setStats] = useState<any>(null);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [designations, setDesignations] = useState<Designation[]>([]);
  const [locations, setLocations] = useState<Location[]>([]);
  const [leaves, setLeaves] = useState<LeaveRequest[]>([]);
  const [attendance, setAttendance] = useState<AttendanceRecord[]>([]);
  const [payroll, setPayroll] = useState<PayrollRecord[]>([]);
  const [jobs, setJobs] = useState<JobOpening[]>([]);
  const [candidates, setCandidates] = useState<Candidate[]>([]);
  const [assets, setAssets] = useState<CompanyAsset[]>([]);

  // Modals state
  const [clockModalOpen, setClockModalOpen] = useState(false);
  const [leaveModalOpen, setLeaveModalOpen] = useState(false);
  const [dismissedProfilePhotoModal, setDismissedProfilePhotoModal] = useState(false);

  useEffect(() => {
    setDismissedProfilePhotoModal(false);
  }, [user?.id]);
  const [preselectedLeaveType, setPreselectedLeaveType] = useState<string>('');
  const [addEmployeeModalOpen, setAddEmployeeModalOpen] = useState(false);
  const [searchModalOpen, setSearchModalOpen] = useState(false);
  const [selectedEmployee, setSelectedEmployee] = useState<Employee | null>(null);

  // Chat integration state
  const [unreadChatCount, setUnreadChatCount] = useState<number>(0);
  const [targetChatEmployeeId, setTargetChatEmployeeId] = useState<string | null>(null);
  const [targetChatPersonMeta, setTargetChatPersonMeta] = useState<{ name?: string; email?: string } | null>(null);

  const pendingLeavesCount = leaves.filter((l) => (l.status || '').toLowerCase() === 'pending').length;

  // Strict role guard: prevent unauthorized modules (e.g. Super Admin on /leaves, or Employee on admin views)
  useEffect(() => {
    const isAdmin = isUserAdminRole(user?.role);
    if (!isAdmin && portalMode === 'admin') {
      setPortalMode('employee');
      return;
    }

    if (!isLoading && isAuthenticated && user?.id && activeModule !== 'dashboard' && !isModuleAllowedForUser(activeModule, user)) {
      router.replace('/dashboard');
      return;
    }
  }, [portalMode, activeModule, user, setPortalMode, router, isLoading, isAuthenticated]);

const { showToast } = useSocket();

// Chat unread count synchronization
useEffect(() => {
  if (isAuthenticated) {
    const currentUserId = portalMode === 'admin' ? ADMIN_USER_ID : user?.employeeId || user?.id || '';
    const updateChatUnread = () => {
      setUnreadChatCount(getTotalUnreadChatCount(currentUserId));
    };
    updateChatUnread();
    window.addEventListener('hrms_chat_updated', updateChatUnread);
    return () => {
      window.removeEventListener('hrms_chat_updated', updateChatUnread);
    };
  }
}, [isAuthenticated, portalMode, user]);

// Auto-sync office Wi-Fi IP when Admin opens the workspace from office geofence
useEffect(() => {
  if (!isAuthenticated || isLoading || !user?.id) return;
  if (String(user.role || '').toUpperCase() !== 'ADMIN') return;
  if (!planGate.checked || !planGate.premium) return;
  if (typeof navigator === 'undefined' || !navigator.geolocation) return;
  navigator.geolocation.getCurrentPosition(
    (pos) => {
      void api
        .syncOfficeIp({
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
          accuracy: pos.coords.accuracy,
        })
        .catch(() => {});
    },
    () => {},
    { enableHighAccuracy: false, timeout: 6000, maximumAge: 60000 },
  );
}, [isAuthenticated, isLoading, user?.id, user?.role, planGate.checked, planGate.premium]);

// Global keyboard shortcut for Global Search (Ctrl+K or Cmd+K)
useEffect(() => {
  const handleGlobalKeyDown = (e: KeyboardEvent) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      setSearchModalOpen((prev) => !prev);
    }
  };
  window.addEventListener('keydown', handleGlobalKeyDown);
  return () => window.removeEventListener('keydown', handleGlobalKeyDown);
}, []);

const isFetchingDataRef = useRef(false);
const activeModuleRef = useRef(activeModule);
activeModuleRef.current = activeModule;
const employeesRef = useRef<Employee[]>([]);
employeesRef.current = employees;
const leavesRef = useRef<LeaveRequest[]>([]);
leavesRef.current = leaves;

const loadData = async (targetModule: string = activeModuleRef.current) => {
  if (isFetchingDataRef.current) return;
  isFetchingDataRef.current = true;
  try {
    const role = String(user?.role || '').toUpperCase();
    const isSuperAdmin = role === 'SUPER_ADMIN';
    if (!isSuperAdmin && (!planGate.checked || !planGate.premium)) {
      return;
    }
    const canReadCompanyLists = ['ADMIN', 'COMPANY_ADMIN', 'ORG_ADMIN', 'HR', 'MANAGER'].includes(role);
    const hasPayroll = isSuperAdmin || planGate.features.includes('payroll');
    const hasRecruitment = isSuperAdmin || planGate.features.includes('recruitment');

    const needStats = false;
    const needEmployees =
      canReadCompanyLists &&
      (targetModule === 'team' ||
        targetModule === 'assets' ||
        ((targetModule === 'attendance' || targetModule === 'organization') && employeesRef.current.length === 0));
    const needDepartments =
      canReadCompanyLists &&
      ['team', 'recruitment', 'organization', 'tasks'].includes(targetModule) &&
      departments.length === 0;
    const needDesignations =
      canReadCompanyLists &&
      ['team', 'organization'].includes(targetModule) &&
      designations.length === 0;
    const needLeaves = false;
    const needAttendance = !isSuperAdmin && targetModule === 'attendance';
    const needPayroll = false;
    const needJobsAndCandidates =
      canReadCompanyLists && hasRecruitment && targetModule === 'recruitment';
    const needAssets = canReadCompanyLists && targetModule === 'assets';

    const userPermKeys = new Set(
      (Array.isArray(user?.customPermissions)
        ? user.customPermissions
        : Array.isArray((user as any)?.permissions)
          ? (user as any).permissions.map((p: any) => (typeof p === 'string' ? p : p?.key))
          : []
      ).filter(Boolean),
    );
    const hasTeamOrTaskPerm =
      userPermKeys.size > 0
        ? userPermKeys.has('team.manage') || userPermKeys.has('task.manage')
        : ['ADMIN', 'COMPANY_ADMIN', 'ORG_ADMIN', 'MANAGER', 'TEAM_LEADER', 'SUPERVISOR'].includes(role);
    const canManageTeamOrTasks = hasTeamOrTaskPerm;
    const [
      statsData,
      employeesData,
      departmentsData,
      designationsData,
      leavesData,
      attendanceData,
      payrollData,
      jobsData,
      candidatesData,
      assetsData,
    ] = await Promise.all([
      needStats ? api.getDashboardStats().catch(() => null) : Promise.resolve(null),
      needEmployees
        ? api.getEmployees()
            .then((list) => {
              if (Array.isArray(list) && list.length > 0) return list;
              if (targetModule === 'attendance' && (userPermKeys.has('attendance.manage') || userPermKeys.has('company.manage'))) {
                return api.getAttendanceStaff().catch(() => []);
              }
              return canManageTeamOrTasks ? api.getTeamCandidates().catch(() => []) : [];
            })
            .catch(() => {
              if (targetModule === 'attendance' && (userPermKeys.has('attendance.manage') || userPermKeys.has('company.manage'))) {
                return api.getAttendanceStaff().catch(() => []);
              }
              return canManageTeamOrTasks ? api.getTeamCandidates().catch(() => []) : [];
            })
        : (targetModule === 'organization' || targetModule === 'tasks') && canManageTeamOrTasks && employeesRef.current.length === 0
          ? api.getTeamCandidates().catch(() => [])
          : Promise.resolve(null),
      needDepartments ? api.getDepartments().catch(() => []) : Promise.resolve(null),
      needDesignations ? api.getDesignations().catch(() => []) : Promise.resolve(null),
      needLeaves ? api.getLeaves().catch(() => []) : Promise.resolve(null),
      needAttendance ? api.getAttendance().catch(() => []) : Promise.resolve(null),
      needPayroll ? api.getPayroll().catch(() => []) : Promise.resolve(null),
      needJobsAndCandidates ? api.getJobs().catch(() => []) : Promise.resolve(null),
      needJobsAndCandidates ? api.getCandidates().catch(() => []) : Promise.resolve(null),
      needAssets ? api.getAssets().catch(() => []) : Promise.resolve(null),
    ]);

    // Multi-Tenant Isolation: Scope data to the logged-in company
    const activeCompanyId =
      user?.companyId ||
      (typeof window !== 'undefined' ? localStorage.getItem('hrms_company_id') : null) ||
      'comp-paneliya';

    let scopedEmployees = employeesRef.current;
    if (employeesData !== null) {
      const seenEmpIds = new Set<string>();
      const safeEmployees = Array.isArray(employeesData)
        ? employeesData.filter((emp) => {
          if (!emp || !emp.id || seenEmpIds.has(emp.id)) return false;
          seenEmpIds.add(emp.id);
          return true;
        })
        : [];

      if (activeCompanyId === 'comp-paneliya' || activeCompanyId === 'cmp-1') {
        scopedEmployees = safeEmployees.filter(
          (e) => !e.companyId || e.companyId === 'comp-paneliya' || e.companyId === 'cmp-1'
        );
      } else {
        scopedEmployees = safeEmployees.filter(
          (e) =>
            e.companyId === activeCompanyId ||
            (e as any).companyCode === activeCompanyId ||
            (user?.companyCode && (e as any).companyCode === user.companyCode)
        );
      }
      setEmployees(scopedEmployees);
    }

    const scopedEmpIds = new Set(scopedEmployees.map((e) => e.id));
    if (user?.employeeId) scopedEmpIds.add(user.employeeId);
    if (user?.id) scopedEmpIds.add(user.id);

    let scopedLeaves = leavesRef.current;
    if (leavesData !== null) {
      const rawLeaves = Array.isArray(leavesData) ? leavesData : [];
      scopedLeaves = rawLeaves.filter((l) => {
        if (scopedEmpIds.has(l.employeeId)) return true;
        if ((l as any).companyId && (l as any).companyId === activeCompanyId) return true;
        if (user?.companyCode && (l as any).companyCode === user.companyCode) return true;
        if (user?.email && (l as any).employeeEmail?.toLowerCase() === user.email.toLowerCase()) return true;
        if (activeCompanyId === 'comp-paneliya' && (!(l as any).companyId || (l as any).companyId === 'cmp-1')) return true;
        return false;
      });
      setLeaves(scopedLeaves);
    }

    if (attendanceData !== null) {
      const rawAttendance = Array.isArray(attendanceData) ? attendanceData : [];
      const scopedAttendance = rawAttendance.filter(
        (a) => scopedEmpIds.has(a.employeeId) || ((a as any).companyId && (a as any).companyId === activeCompanyId)
      );
      setAttendance(scopedAttendance);
    }

    if (payrollData !== null) {
      const rawPayroll = Array.isArray(payrollData) ? payrollData : [];
      const scopedPayroll = rawPayroll.filter(
        (p) => scopedEmpIds.has(p.employeeId) || ((p as any).companyId && (p as any).companyId === activeCompanyId)
      );
      setPayroll(scopedPayroll);
    }

    if (needStats) {
      if (activeCompanyId !== 'comp-paneliya') {
        const anyStats = statsData as any;
        setStats({
          totalEmployees: scopedEmployees.length,
          onLeave: scopedLeaves.filter((l) => (l.status || '').toLowerCase() === 'approved').length,
          pendingLeaves: scopedLeaves.filter((l) => (l.status || '').toLowerCase() === 'pending').length,
          attendanceRate: scopedEmployees.length > 0 ? (anyStats?.attendanceRate || 0) : 0,
          totalHours: scopedEmployees.length > 0 ? (anyStats?.totalHours || 0) : 0,
          overtimeHours: 0,
          lateArrivals: 0,
          earlyDepartures: 0,
        });
      } else if (statsData) {
        setStats(statsData);
      }
    }

    if (departmentsData !== null) setDepartments(Array.isArray(departmentsData) ? departmentsData : []);
    if (designationsData !== null) setDesignations(Array.isArray(designationsData) ? designationsData : []);
    if (jobsData !== null) setJobs(Array.isArray(jobsData) ? jobsData : []);
    if (candidatesData !== null) setCandidates(Array.isArray(candidatesData) ? candidatesData : []);
    if (assetsData !== null) setAssets(Array.isArray(assetsData) ? assetsData : []);
  } catch (err) {
    console.warn('API sync warning (using real data fallback):', err);
  } finally {
    isFetchingDataRef.current = false;
  }
};

useEffect(() => {
  const isSuperAdmin = String(user?.role || '').toUpperCase() === 'SUPER_ADMIN';
  if (isAuthenticated && (isSuperAdmin || (planGate.checked && planGate.premium))) {
    void loadData(activeModule);
    const pollInterval = setInterval(() => {
      if (document.visibilityState === 'visible') {
        void loadData(activeModuleRef.current);
      }
    }, 60000);
    const handleUpdate = () => void loadData(activeModuleRef.current);
    let lastResumeAt = 0;
    const handleResumeSync = () => {
      if (document.visibilityState && document.visibilityState !== 'visible') return;
      const now = Date.now();
      if (now - lastResumeAt < 30000) return;
      lastResumeAt = now;
      void loadData(activeModuleRef.current);
    };
    window.addEventListener('hrms_employees_updated', handleUpdate);
    window.addEventListener('hrms_announcements_updated', handleUpdate);
    window.addEventListener('hrms_leaves_updated', handleUpdate);
    document.addEventListener('visibilitychange', handleResumeSync);
    window.addEventListener('focus', handleResumeSync);
    return () => {
      clearInterval(pollInterval);
      window.removeEventListener('hrms_employees_updated', handleUpdate);
      window.removeEventListener('hrms_announcements_updated', handleUpdate);
      window.removeEventListener('hrms_leaves_updated', handleUpdate);
      document.removeEventListener('visibilitychange', handleResumeSync);
      window.removeEventListener('focus', handleResumeSync);
    };
  } else if (!isAuthenticated) {
    setEmployees([]);
    setDepartments([]);
    setDesignations([]);
    setLocations([]);
    setLeaves([]);
    setAttendance([]);
    setPayroll([]);
    setJobs([]);
    setCandidates([]);
    setAssets([]);
    setSelectedEmployee(null);
  }
}, [isAuthenticated, activeModule, user?.employeeId, user?.id, user?.role, planGate.checked, planGate.premium]);

useCompanyLive(['all'], () => {
  const isSuperAdmin = String(user?.role || '').toUpperCase() === 'SUPER_ADMIN';
  if (isAuthenticated && (isSuperAdmin || (planGate.checked && planGate.premium))) {
    void loadData();
  }
});

useEffect(() => {
  const handleLogout = () => {
    setEmployees([]);
    setDepartments([]);
    setDesignations([]);
    setLocations([]);
    setLeaves([]);
    setAttendance([]);
    setPayroll([]);
    setJobs([]);
    setCandidates([]);
    setAssets([]);
    setSelectedEmployee(null);
  };
  window.addEventListener('hrms_auth_logout', handleLogout);
  const handleOpenClock = () => setClockModalOpen(true);
  window.addEventListener('hrms_open_clock_modal', handleOpenClock);
  return () => {
    window.removeEventListener('hrms_auth_logout', handleLogout);
    window.removeEventListener('hrms_open_clock_modal', handleOpenClock);
  };
}, []);

const [mounted, setMounted] = useState(false);

useEffect(() => {
  setMounted(true);
}, []);

if (!mounted || (isLoading && isAuthenticated)) {
  return (
    <div className="h-screen w-full bg-[#e9ecef] flex flex-col items-center justify-center gap-3">
      <BouncingDotsLoader size="lg" />
      <img src="/brand-name.png" alt="myown hrms" className="h-5 w-auto object-contain" />
    </div>
  );
}

if (!isAuthenticated) {
  if (pathname && pathname !== '/') {
    return (
      <div className="h-screen w-full bg-[#e9ecef] flex flex-col items-center justify-center gap-3">
        <BouncingDotsLoader size="lg" />
        <img src="/brand-name.png" alt="myown hrms" className="h-5 w-auto object-contain" />
      </div>
    );
  }
  return <LandingPage onOpenLogin={() => router.push('/login')} />;
}

const currentRole = String(user?.role || '').toUpperCase();
if (user && currentRole !== 'SUPER_ADMIN') {
  if (!planGate.checked) {
    return (
      <div className="h-screen w-full bg-[#e9ecef] flex flex-col items-center justify-center gap-3">
        <BouncingDotsLoader size="lg" />
        <img src="/brand-name.png" alt="myown hrms" className="h-5 w-auto object-contain" />
      </div>
    );
  }

  if (!planGate.premium) {
    if (currentRole === 'ADMIN' || currentRole === 'HR') {
      return (
        <div className="h-screen w-full bg-[#f2f9f5] relative">
          <WavyBackground />
          <UpgradePlanModal
            isOpen={true}
            mandatory={true}
            expired={planGate.expired}
            onClose={() => undefined}
            onLogout={logout}
            onPlanUpdated={() => {
              void refreshPlanGate();
            }}
          />
        </div>
      );
    }

    return (
      <div className="h-screen w-full bg-[#f2f9f5] relative flex items-center justify-center p-4">
        <WavyBackground />
        <div className="relative z-10 w-full max-w-md rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl text-center space-y-4">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-50 text-rose-600">
            <AlertTriangle className="h-6 w-6" />
          </div>
          <div>
            <h2 className="text-lg font-extrabold text-slate-900">
              {planGate.expired ? 'Your Plan Is Expired' : 'No Active Plan'}
            </h2>
            <p className="mt-2 text-sm text-slate-600">
              Your plan is expired. Please contact HR and Admin.
            </p>
          </div>
          <button
            type="button"
            onClick={logout}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-rose-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-rose-700 cursor-pointer"
          >
            <LogOut className="h-4 w-4" />
            Logout
          </button>
        </div>
      </div>
    );
  }
}

  const navigateToModule = (mod: string, targetSubTab?: string) => {
    const basePath = pathForModule(mod);
    const nextUrl =
      mod === 'organization' && targetSubTab && targetSubTab !== 'about'
        ? `${basePath}?tab=${encodeURIComponent(targetSubTab)}`
        : basePath;
    const currentUrl = urlTab ? `${pathname}?tab=${encodeURIComponent(urlTab)}` : pathname;
    if (currentUrl !== nextUrl) router.push(nextUrl);
  };

  const handleSelectSubTab = (tab: string) => {
    setSubTab(tab);
    if (activeModule === 'organization') {
      const nextUrl = tab && tab !== 'about' ? `/organization?tab=${encodeURIComponent(tab)}` : '/organization';
      const currentUrl = urlTab ? `${pathname}?tab=${encodeURIComponent(urlTab)}` : pathname;
      if (currentUrl !== nextUrl) router.replace(nextUrl);
    }
  };

return (
  <div className="h-[100dvh] w-full bg-[#f2f9f5] text-[#0d271d] flex font-sans antialiased overflow-hidden relative">
    {/* Random Wavy Line Luxury Background Layer */}
    <WavyBackground />

    {/* Left Sidebar (Full height from top to bottom) */}
    <Sidebar
      activeModule={activeModule}
      activeSubTab={subTab}
      setActiveModule={navigateToModule}
      isOpen={sidebarOpen}
      setIsOpen={setSidebarOpen}
      onSelectSubTab={handleSelectSubTab}
      portalMode={portalMode}
      pendingLeavesCount={pendingLeavesCount}
      unreadChatCount={unreadChatCount}
    />

    {/* Right Content Area: Header on top, Scrollable main below */}
    <div className="flex-1 flex flex-col h-full min-w-0 overflow-hidden">
      {/* Top Navbar */}
      <Header
        onOpenSidebar={() => setSidebarOpen(true)}
        onOpenClockModal={() => setClockModalOpen(true)}
        onOpenLeaveModal={() => setLeaveModalOpen(true)}
        onOpenAddEmployeeModal={() => setAddEmployeeModalOpen(true)}
        onOpenProfile={() => {
          const myEmp = employees.find((e) =>
            (user?.employeeId && (e.id === user.employeeId || (e as any)._id === user.employeeId)) ||
            (user?.id && (e.id === user.id || (e as any)._id === user.id)) ||
            ((user as any)?.employeeCode && e.employeeCode === (user as any).employeeCode) ||
            (user?.email && e.email?.toLowerCase() === user.email.toLowerCase())
          );
          if (myEmp) {
            setSelectedEmployee(myEmp);
          } else if (user) {
            setSelectedEmployee({
              id: user.employeeId || user.id || 'emp-self',
              employeeCode: (user as any)?.employeeCode || 'EMP-SELF',
              firstName: user.firstName || 'Employee',
              lastName: user.lastName || '',
              email: user.email || '',
              phone: (user as any)?.phone || '',
              avatarUrl: user.avatarUrl || '',
              gender: (user as any)?.gender || 'Other',
              dateOfBirth: (user as any)?.dateOfBirth ? String((user as any).dateOfBirth).slice(0, 10) : '',
              address: (user as any)?.address || '',
              emergencyContact: { name: '', relationship: '', phone: '' },
              joiningDate: (user as any)?.joiningDate || ((user as any)?.createdAt ? String((user as any).createdAt).slice(0, 10) : ''),
              employmentType: 'Full-time',
              status: 'Active',
              departmentId: (user as any)?.departmentId || 'dept-1',
              departmentName: (user as any)?.departmentName || 'General',
              designationId: (user as any)?.designationId || 'des-1',
              designationTitle: (user as any)?.designationTitle || 'Staff',
              reportingManagerId: '',
              reportingManagerName: '—',
              workLocationId: 'loc-1',
              workLocationName: 'Corporate HQ',
              shift: 'General Shift (09:00 AM – 06:00 PM)',
              bankDetails: { bankName: '', accountNumber: '', ifscOrRouting: '', accountHolderName: '' },
              taxInformation: { taxId: '', panOrSsn: '', taxRegime: 'New Regime' },
              education: [],
              previousExperience: [],
              skills: [],
              salary: { basic: 0, hra: 0, allowances: 0, bonus: 0, pf: 0, tax: 0, professionalTax: 0, gross: 0, net: 0 },
              createdAt: '2026-01-01',
              updatedAt: '2026-01-01',
            });
          }
        }}
        onNavigateSettings={() => navigateToModule('settings')}
        onOpenChat={() => navigateToModule('chat')}
        onOpenSearchModal={() => setSearchModalOpen(true)}
        onNavigateModule={navigateToModule}
        onSelectEmployee={setSelectedEmployee}
        employees={employees}
        portalMode={portalMode}
        activeModule={activeModule}
        pendingLeavesCount={pendingLeavesCount}
        unreadChatCount={unreadChatCount}
      />

      <main
        className={`flex-1 overflow-x-hidden w-full min-w-0 [scrollbar-width:thin] bg-transparent relative ${activeModule === 'chat'
          ? 'overflow-hidden p-0 pb-[68px] lg:pb-0'
          : activeModule === 'dashboard'
            ? 'overflow-y-auto px-3 sm:px-5 lg:px-6 pt-2 sm:pt-2.5 pb-28 lg:pb-6'
            : 'overflow-y-auto p-0 pb-[72px] lg:pb-0'
          }`}
      >
        <div
          key={activeModule}
          className={`${activeModule === 'dashboard'
            ? 'max-w-[1700px] mx-auto'
            : activeModule === 'chat'
              ? 'w-full min-h-full h-full'
              : 'w-full min-h-full'
            } animate-module-fade-in`}
        >
          {activeModule === 'dashboard' && (
            <DashboardView
              stats={stats}
              employees={employees}
              leaves={leaves}
              attendance={attendance}
              onNavigateModule={navigateToModule}
              onOpenClockModal={() => setClockModalOpen(true)}
              onOpenLeaveModal={() => setLeaveModalOpen(true)}
              onOpenAddEmployeeModal={() => setAddEmployeeModalOpen(true)}
              onSelectEmployee={setSelectedEmployee}
              onRefreshData={loadData}
              onOpenChatWithEmployee={(empId) => {
                setTargetChatEmployeeId(empId);
                navigateToModule('chat');
              }}
              portalMode={portalMode}
            />
          )}

          {activeModule === 'calendar' && (
            <CalendarModule
              attendance={attendance}
              leaves={leaves}
              onOpenLeaveModal={() => setLeaveModalOpen(true)}
              onOpenClockModal={() => setClockModalOpen(true)}
              portalMode={portalMode}
            />
          )}

          {activeModule === 'employees' && (
            <EmployeesModule
              employees={employees}
              departments={departments}
              onSelectEmployee={setSelectedEmployee}
              onOpenAddModal={() => setAddEmployeeModalOpen(true)}
              onRefresh={loadData}
              onOpenChatWithEmployee={(empId) => {
                setTargetChatEmployeeId(empId);
                navigateToModule('chat');
              }}
              portalMode={portalMode}
            />
          )}

          {activeModule === 'attendance' && (
            <AttendanceModule
              records={attendance}
              employees={employees}
              initialTab={(subTab as any) || (portalMode === 'employee' ? 'today' : 'summary')}
              onOpenPunchModal={() => setClockModalOpen(true)}
              onRefresh={loadData}
              portalMode={portalMode}
            />
          )}

          {activeModule === 'leaves' && (
            <LeaveModule
              leaves={leaves}
              onOpenApplyModal={(leaveType) => {
                setPreselectedLeaveType(leaveType || '');
                setLeaveModalOpen(true);
              }}
              onRefresh={loadData}
              portalMode={portalMode}
            />
          )}

          {(activeModule === 'payroll' || activeModule === 'payslips') && (
            !planGate.features.includes('payroll') && currentRole !== 'SUPER_ADMIN' ? (
              <div className="bg-white rounded-3xl border border-slate-200 p-8 text-center max-w-md mx-auto mt-10 space-y-2">
                <h3 className="text-base font-bold text-slate-900">Payroll &amp; Payslips Not Included</h3>
                <p className="text-xs text-slate-500">Your current plan does not include Payroll &amp; Payslips. Upgrade your plan in Settings to unlock it.</p>
              </div>
            ) : (!canManagePayroll(user) || activeModule === 'payslips') ? (
              <EmployeePayslipsModule employees={employees} onRefresh={loadData} />
            ) : (
              <PayrollModule
                payrollRecords={payroll}
                onRefresh={loadData}
              />
            )
          )}

          {activeModule === 'recruitment' && (
            !planGate.features.includes('recruitment') && currentRole !== 'SUPER_ADMIN' ? (
              <div className="bg-white rounded-3xl border border-slate-200 p-8 text-center max-w-md mx-auto mt-10 space-y-2">
                <h3 className="text-base font-bold text-slate-900">Recruitment &amp; Hiring Not Included</h3>
                <p className="text-xs text-slate-500">Your current plan does not include Recruitment &amp; Hiring. Upgrade your plan in Settings to unlock it.</p>
              </div>
            ) : (
              <RecruitmentModule
                jobs={jobs}
                candidates={candidates}
                onRefresh={loadData}
              />
            )
          )}

          {activeModule === 'performance' && (
            <PerformanceModule
              reviews={[]}
              onRefresh={loadData}
            />
          )}

          {activeModule === 'organization' && (
            <OrganizationModule
              departments={departments}
              designations={designations}
              locations={locations}
              initialTab={(subTab as any) || 'about'}
              onRefresh={loadData}
              portalMode={portalMode}
              employees={employees}
            />
          )}

          {activeModule === 'training' && (
            <TrainingModule
              programs={[]}
              onRefresh={loadData}
            />
          )}

          {activeModule === 'documents' && (
            <DocumentsModule
              portalMode={portalMode}
              currentEmployeeId={user?.employeeId || user?.id}
            />
          )}
          {activeModule === 'assets' && <AssetsModule />}
          {activeModule === 'resignations' && <ResignationsModule portalMode={portalMode} />}
          {activeModule === 'announcements' && (
            <AnnouncementsModule employees={employees} portalMode={portalMode} />
          )}
          {activeModule === 'chat' && (
            <ChatModule
              employees={employees}
              initialEmployeeId={targetChatEmployeeId}
              initialEmployeeMeta={targetChatPersonMeta}
              onClearInitialEmployee={() => {
                setTargetChatEmployeeId(null);
                setTargetChatPersonMeta(null);
              }}
              portalMode={portalMode}
            />
          )}
          {activeModule === 'meetings' && <MeetingsModule />}
          {activeModule === 'reports' && <ReportsModule />}
          {activeModule === 'audit-logs' && <AuditLogsModule />}
          {activeModule === 'settings' && <SettingsModule portalMode={portalMode} />}
          {activeModule === 'companies' && <CompaniesModule />}
          {activeModule === 'plans' && <PlansModule />}
          {activeModule === 'orders' && <OrdersModule />}
          {activeModule === 'support' && <SupportModule />}
          {activeModule === 'tasks' && (
            <TasksModule
              employees={employees}
              departments={departments}
              portalMode={portalMode}
            />
          )}
          {activeModule === 'team-directory' && (
            <TeamDirectoryModule
              employees={employees}
              onOpenChatWithEmployee={(empId, meta) => {
                setTargetChatEmployeeId(empId);
                setTargetChatPersonMeta(meta || null);
                navigateToModule('chat');
              }}
            />
          )}
          {activeModule === 'profile' && <ProfileModule />}
          {activeModule === 'notifications' && (
            <NotificationsModule onNavigateModule={navigateToModule} />
          )}
        </div>
      </main>

      {/* Mobile App Bottom Navigation Bar */}
      <MobileBottomNav
        activeModule={activeModule}
        setActiveModule={navigateToModule}
        onOpenClockModal={() => setClockModalOpen(true)}
        onOpenSidebar={() => setSidebarOpen(true)}
        portalMode={portalMode}
        pendingLeavesCount={pendingLeavesCount}
        unreadChatCount={unreadChatCount}
        punchStatus={checkEmployeePunchEligibility(user?.employeeId || user?.id || '')?.status}
      />
    </div>

    {/* Global Modals & Drawers */}
    <MandatoryProfilePhotoModal
      isOpen={
        !dismissedProfilePhotoModal &&
        isAuthenticated &&
        !isLoading &&
        Boolean(user?.id) &&
        !['ADMIN', 'SUPER_ADMIN', 'COMPANY_ADMIN', 'ORG_ADMIN'].includes(String(user?.role || '').toUpperCase()) &&
        planGate.checked &&
        planGate.premium &&
        (!user?.avatarUrl || String(user.avatarUrl).trim() === '')
      }
      onClose={() => setDismissedProfilePhotoModal(true)}
    />

    {/* Global Modals & Drawers */}
    <AttendanceModal
      isOpen={clockModalOpen}
      onClose={() => setClockModalOpen(false)}
      onRefresh={loadData}
    />

    <LeaveModal
      isOpen={leaveModalOpen}
      onClose={() => {
        setLeaveModalOpen(false);
        setPreselectedLeaveType('');
      }}
      onRefresh={loadData}
      initialLeaveType={preselectedLeaveType}
    />

    <EmployeeDrawer
      isOpen={addEmployeeModalOpen}
      onClose={() => setAddEmployeeModalOpen(false)}
      onRefresh={loadData}
      departments={departments}
      designations={designations}
      employees={employees}
    />

    <EmployeeProfileModal
      employee={selectedEmployee}
      isOpen={Boolean(selectedEmployee)}
      onClose={() => setSelectedEmployee(null)}
      onRefresh={loadData}
    />

    <GlobalSearchModal
      isOpen={searchModalOpen}
      onClose={() => setSearchModalOpen(false)}
      employees={employees}
      onSelectEmployee={setSelectedEmployee}
      onNavigateModule={navigateToModule}
      portalMode={portalMode}
    />

  </div>
);
}
