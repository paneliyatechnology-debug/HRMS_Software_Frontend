'use client';

import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import {
  Search,
  Plus,
  ChevronDown,
  Info,
  Check,
  Trash2,
  Bell,
  X,
  AlertCircle,
  Send,
  MessageSquare,
  Shield,
  RotateCcw,
  Pencil,
  KeyRound,
  Smartphone,
  Copy,
  Globe2,
} from 'lucide-react';
import { Employee, Department } from '../../types/hrms';
import { useAuth } from '../../context/AuthContext';
import { useSocket } from '../../context/SocketContext';
import { api, clearApiCache } from '../../lib/api';
import { getSharpAvatarUrl } from '../../lib/imageUtils';
import { useCompanyLive } from '../../lib/useCompanyLive';
import { getRoleDefinition } from '../../lib/roleConfig';
import { canDeleteUser, pickPrimaryRole } from '../../lib/rolePermissions';
import { ThemedSelect, ThemedDateInput } from '../common/ThemedControls';
import { CustomAccessModal } from '../modals/CustomAccessModal';
import { GlobalAccessModal } from '../modals/GlobalAccessModal';
import { ConfirmDialog } from '../common/ConfirmDialog';

interface EmployeesModuleProps {
  employees: Employee[];
  departments: Department[];
  onSelectEmployee: (emp: Employee) => void;
  onOpenAddModal: () => void;
  onRefresh?: () => void;
  onOpenChatWithEmployee?: (empId: string, meta?: { name?: string; email?: string }) => void;
  portalMode?: 'employee' | 'admin';
  loading?: boolean;
}

export const EmployeesModule: React.FC<EmployeesModuleProps> = ({
  employees,
  departments,
  onSelectEmployee,
  onOpenAddModal,
  onRefresh,
  onOpenChatWithEmployee,
  portalMode = 'admin',
  loading = false,
}) => {
  const { user } = useAuth();
  const { showToast } = useSocket();
  const [localEmployees, setLocalEmployees] = useState<Employee[]>(employees || []);
  const [fetchLoading, setFetchLoading] = useState(false);
  const [mounted, setMounted] = useState(false);
  const PAGE_SIZE = 10;
  const [currentPage, setCurrentPage] = useState(1);
  const [serverPageEmployees, setServerPageEmployees] = useState<Employee[] | null>(null);
  const [serverTotal, setServerTotal] = useState<number | null>(null);
  const [serverTotalPages, setServerTotalPages] = useState<number | null>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  const canReviewPhotos = ['ADMIN', 'SUPER_ADMIN', 'HR', 'HR_ADMIN', 'COMPANY_ADMIN', 'ORG_ADMIN'].includes(String(user?.role || '').toUpperCase());
  const loadPhotoRequests = async () => {
    if (!canReviewPhotos) return;
    try {
      setPhotoRequests(await api.listPhotoRequests());
    } catch {
      setPhotoRequests([]);
    }
  };
  useEffect(() => {
    void loadPhotoRequests();
  }, [canReviewPhotos]);
  useCompanyLive(['employees'], () => {
    void loadPhotoRequests();
    setServerRefreshTick((n) => n + 1);
  });
  const [search, setSearch] = useState('');
  const [selectedStatus, setSelectedStatus] = useState('All');
  const [selectedRole, setSelectedRole] = useState('All');
  const [selectedJoining, setSelectedJoining] = useState('Any');
  const [statusLoadingId, setStatusLoadingId] = useState<string | null>(null);
  const [appClockLoadingId, setAppClockLoadingId] = useState<string | null>(null);
  const [appClockConfirmEmp, setAppClockConfirmEmp] = useState<Employee | null>(null);

  const handleToggleEmployeeAppClock = (emp: Employee) => {
    const empId = String(emp.id || '').trim();
    if (!empId || appClockLoadingId === empId) return;
    setAppClockConfirmEmp(emp);
  };

  const confirmToggleEmployeeAppClock = async () => {
    const emp = appClockConfirmEmp;
    if (!emp) return;
    const empId = String(emp.id || '').trim();
    if (!empId || appClockLoadingId === empId) return;
    const nextVal = !Boolean((emp as any).appClockEnabled);
    setAppClockLoadingId(empId);
    try {
      await api.saveAppClockSetting(nextVal, empId);
      setLocalEmployees((prev) =>
        prev.map((item) => (item.id === empId ? { ...item, appClockEnabled: nextVal } : item))
      );
      setServerPageEmployees((prev) =>
        prev ? prev.map((item) => (item.id === empId ? { ...item, appClockEnabled: nextVal } : item)) : prev
      );
      showToast({
        type: 'success',
        title: nextVal ? 'App Clock-In Enabled' : 'App Clock-In Disabled',
        message: `${emp.firstName} ${emp.lastName} ${nextVal ? 'can now clock in from the mobile app.' : 'mobile app clock-in has been disabled.'}`,
      });
      setAppClockConfirmEmp(null);
    } catch (err: any) {
      showToast({
        type: 'error',
        title: 'Update Failed',
        message: err?.message || 'Could not update mobile app clock-in.',
      });
    } finally {
      setAppClockLoadingId(null);
    }
  };
  const [serverRefreshTick, setServerRefreshTick] = useState(0);
  const [copiedEmail, setCopiedEmail] = useState<string | null>(null);
  const copyEmail = (email: string | undefined, e: React.MouseEvent) => {
    e.stopPropagation();
    const clean = String(email || '').trim();
    if (!clean) return;
    void navigator.clipboard?.writeText(clean).then(() => {
      setCopiedEmail(clean);
      showToast({ type: 'success', title: 'Copied', message: `${clean} copied to clipboard.`, module: 'employees' });
      window.setTimeout(() => setCopiedEmail((curr) => (curr === clean ? null : curr)), 1800);
    }).catch(() => {});
  };
  const [photoRequests, setPhotoRequests] = useState<Array<{ id: string; userName: string; role: string; email: string }>>([]);
  const [photoRequestBusy, setPhotoRequestBusy] = useState<string | null>(null);
  const [editingEmp, setEditingEmp] = useState<Employee | null>(null);
  const [accessEmp, setAccessEmp] = useState<Employee | null>(null);
  const [globalAccessOpen, setGlobalAccessOpen] = useState(false);
  const [editSaving, setEditSaving] = useState(false);
  const [editForm, setEditForm] = useState({
    firstName: '',
    lastName: '',
    email: '',
    phone: '',
    gender: 'Male',
    dateOfBirth: '',
    address: '',
    role: 'EMPLOYEE',
    roles: ['EMPLOYEE'] as string[],
    status: 'Active',
  });
  const searchInputRef = useRef<HTMLInputElement>(null);

  const handleOpenEditModal = (emp: Employee) => {
    setEditingEmp(emp);
    const empRoles = Array.isArray(emp.roles) && emp.roles.length
      ? emp.roles.map((r) => String(r).toUpperCase())
      : [String(emp.role || 'EMPLOYEE').toUpperCase()];
    setEditForm({
      firstName: emp.firstName || '',
      lastName: emp.lastName || '',
      email: emp.email || '',
      phone: emp.phone || '',
      gender: emp.gender || 'Male',
      dateOfBirth: emp.dateOfBirth ? String(emp.dateOfBirth).slice(0, 10) : '',
      address: emp.address || '',
      role: String(emp.role || 'EMPLOYEE').toUpperCase(),
      roles: empRoles,
      status: emp.status || 'Active',
    });
  };

  const handleSaveEditEmployee = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingEmp) return;
    setEditSaving(true);
    const nextPrimaryRole = pickPrimaryRole(editForm.roles);
    try {
      await api.updateEmployee(editingEmp.id, {
        firstName: editForm.firstName.trim(),
        lastName: editForm.lastName.trim(),
        email: editForm.email.trim().toLowerCase(),
        phone: editForm.phone.trim() || null,
        gender: editForm.gender,
        dateOfBirth: editForm.dateOfBirth || null,
        address: editForm.address.trim() || null,
        role: nextPrimaryRole,
        roles: editForm.roles,
        status: editForm.status,
      });
      clearApiCache('/attendance/events');
      setLocalEmployees((prev) =>
        prev.map((item) =>
          item.id === editingEmp.id
            ? {
              ...item,
              firstName: editForm.firstName.trim(),
              lastName: editForm.lastName.trim(),
              email: editForm.email.trim().toLowerCase(),
              phone: editForm.phone.trim(),
              gender: editForm.gender as any,
              dateOfBirth: editForm.dateOfBirth || '',
              address: editForm.address.trim(),
              role: nextPrimaryRole as any,
              roles: editForm.roles as any,
              status: editForm.status as any,
            }
            : item,
        ),
      );
      setServerPageEmployees((prev) =>
        prev
          ? prev.map((item) =>
              item.id === editingEmp.id
                ? {
                    ...item,
                    firstName: editForm.firstName.trim(),
                    lastName: editForm.lastName.trim(),
                    email: editForm.email.trim().toLowerCase(),
                    phone: editForm.phone.trim(),
                    gender: editForm.gender as any,
                    dateOfBirth: editForm.dateOfBirth || '',
                    address: editForm.address.trim(),
                    role: nextPrimaryRole as any,
                    roles: editForm.roles as any,
                    status: editForm.status as any,
                  }
                : item,
            )
          : prev,
      );
      setServerRefreshTick((n) => n + 1);
      showToast({ type: 'success', title: 'Employee Updated', message: `${editForm.firstName} ${editForm.lastName} updated.` });
      setEditingEmp(null);
      window.dispatchEvent(new CustomEvent('hrms_employees_updated'));
      onRefresh?.();
    } catch (err: any) {
      showToast({ type: 'error', title: 'Update Failed', message: err?.message || 'Could not update employee.' });
    } finally {
      setEditSaving(false);
    }
  };

  useEffect(() => {
    if (employees && employees.length > 0) {
      setLocalEmployees(employees);
    }
  }, [employees]);

  // Live backend API fetch
  const loadLiveEmployees = async () => {
    try {
      setFetchLoading(true);
      const res = await api.getEmployees();
      if (Array.isArray(res) && res.length > 0) {
        setLocalEmployees(res);
      }
    } catch (err) {
      console.warn('EmployeesModule live fetch error:', err);
    } finally {
      setFetchLoading(false);
    }
  };

  useEffect(() => {
    if (!employees || employees.length === 0) {
      loadLiveEmployees();
    }
  }, [employees]);

  // Focus search on '/' key press
  useEffect(() => {
    const handleSlashKey = (e: KeyboardEvent) => {
      if (
        e.key === '/' &&
        document.activeElement?.tagName !== 'INPUT' &&
        document.activeElement?.tagName !== 'TEXTAREA'
      ) {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', handleSlashKey);
    return () => window.removeEventListener('keydown', handleSlashKey);
  }, []);

  // State for removing employee
  const [removingEmp, setRemovingEmp] = useState<Employee | null>(null);
  const [removeLoading, setRemoveLoading] = useState(false);

  // State for sending notice to employee
  const [noticeTargetEmp, setNoticeTargetEmp] = useState<Employee | null>(null);
  useEffect(() => {
    const isAnyOpen = !!removingEmp || !!noticeTargetEmp;
    if (!isAnyOpen) return;
    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (removingEmp) setRemovingEmp(null);
        if (noticeTargetEmp) setNoticeTargetEmp(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = originalOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [removingEmp, noticeTargetEmp]);

  const [noticeTitle, setNoticeTitle] = useState('');
  const [noticeContent, setNoticeContent] = useState('');
  const [noticePriority, setNoticePriority] = useState<'Low' | 'Medium' | 'High' | 'Urgent'>('Medium');
  const [noticeLoading, setNoticeLoading] = useState(false);

  useEffect(() => {
    setCurrentPage(1);
  }, [search, selectedStatus, selectedRole, selectedJoining]);

  useEffect(() => {
    if (portalMode !== 'admin') return;
    let active = true;
    const statusParam = selectedStatus !== 'All' ? selectedStatus : undefined;
    const searchParam = search.trim() || undefined;
    setFetchLoading(true);
    api
      .listUsersPaginated({
        page: currentPage,
        limit: PAGE_SIZE,
        search: searchParam,
        status: statusParam,
        companyId: user?.companyId,
      })
      .then((res) => {
        if (!active) return;
        if (res.employees.length > 0 || res.total === 0) {
          setServerPageEmployees(res.employees);
          setServerTotal(res.total);
          setServerTotalPages(res.totalPages);
        }
      })
      .catch(() => {
        if (!active) return;
        setServerPageEmployees(null);
      })
      .finally(() => {
        if (active) setFetchLoading(false);
      });
    return () => {
      active = false;
    };
  }, [currentPage, search, selectedStatus, portalMode, user?.companyId, serverRefreshTick]);

  const isBackendPaginated =
    portalMode === 'admin' &&
    selectedRole === 'All' &&
    serverPageEmployees !== null &&
    serverTotal !== null;

  const sourceEmployees = isBackendPaginated
    ? serverPageEmployees
    : localEmployees.length > 0
      ? localEmployees
      : (employees || []);
  const query = search.trim().toLowerCase();
  const filtered = sourceEmployees.filter((emp) => {
    const fullName = `${emp.firstName || ''} ${emp.lastName || ''}`.toLowerCase();
    const email = (emp.email || '').toLowerCase();
    const code = (emp.employeeCode || '').toLowerCase();
    const dept = (emp.departmentName || '').toLowerCase();
    const desig = (emp.designationTitle || '').toLowerCase();
    const phone = (emp.phone || '').toLowerCase();
    const role = (emp.role || '').toLowerCase();

    const matchesSearch =
      !query ||
      fullName.includes(query) ||
      email.includes(query) ||
      code.includes(query) ||
      dept.includes(query) ||
      desig.includes(query) ||
      phone.includes(query) ||
      role.includes(query);

    let matchesStatus = true;
    if (selectedStatus === 'Active') {
      matchesStatus = (emp.status || '').toLowerCase() === 'active' || (emp.status || '').toLowerCase() === 'probation';
    } else if (selectedStatus === 'Inactive') {
      matchesStatus = (emp.status || '').toLowerCase() === 'inactive';
    } else if (selectedStatus === 'All') {
      matchesStatus = true;
    }

    let matchesRole = true;
    if (selectedRole !== 'All') {
      const targetRole = selectedRole.toUpperCase();
      const empRolesList = Array.isArray(emp.roles) && emp.roles.length
        ? emp.roles.map((r) => String(r).toUpperCase())
        : [String(emp.role || 'EMPLOYEE').toUpperCase()];
      matchesRole = targetRole === 'TEAM_LEADER'
        ? empRolesList.includes('TEAM_LEADER') || empRolesList.includes('SUPERVISOR')
        : empRolesList.includes(targetRole);
    }

    return matchesSearch && matchesStatus && matchesRole;
  });

  const totalItems = isBackendPaginated ? (serverTotal ?? filtered.length) : filtered.length;
  const totalPages = isBackendPaginated
    ? Math.max(1, serverTotalPages ?? Math.ceil(totalItems / PAGE_SIZE))
    : Math.max(1, Math.ceil(totalItems / PAGE_SIZE));
  const safePage = Math.min(Math.max(1, currentPage), totalPages);
  const paginatedEmployees = isBackendPaginated
    ? filtered.slice(0, PAGE_SIZE)
    : filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);
  const startItem = totalItems === 0 ? 0 : (safePage - 1) * PAGE_SIZE + 1;
  const endItem = isBackendPaginated
    ? Math.min(totalItems, (safePage - 1) * PAGE_SIZE + paginatedEmployees.length)
    : Math.min(totalItems, safePage * PAGE_SIZE);

  const handleOpenRemoveModal = (emp: Employee) => {
    setRemovingEmp(emp);
  };

  const handleConfirmRemoveEmployee = async () => {
    if (!removingEmp) return;
    if (!canDeleteUser(user)) {
      showToast({
        type: 'error',
        title: 'Permission Denied',
        message: 'Only Admin and HR have permission to delete users.',
      });
      return;
    }
    setRemoveLoading(true);
    try {
      const empIdToDelete = removingEmp.id || (removingEmp as any).userId || (removingEmp as any)._id || (removingEmp as any).employeeId || '';
      const payload = {
        firstName: removingEmp.firstName || '',
        lastName: removingEmp.lastName || '',
        phone: removingEmp.phone || '',
        status: removingEmp.status || 'Active',
      };
      const res = await api.deleteEmployee(empIdToDelete);

      showToast({
        type: 'success',
        title: 'Employee Removed',
        message: res?.message || `${removingEmp.firstName} ${removingEmp.lastName} removed from staff.`,
      });

      // Optimistically remove from local state immediately
      setLocalEmployees((prev) => prev.filter((e) => e.id !== removingEmp.id && e.id !== empIdToDelete));
      setRemovingEmp(null);

      // Re-fetch live employees from backend to maintain absolute data integrity
      await loadLiveEmployees();
      if (onRefresh) onRefresh();
    } catch (err: any) {
      showToast({
        type: 'error',
        title: 'Remove Failed',
        message: err.message || 'Failed to remove employee.',
      });
    } finally {
      setRemoveLoading(false);
    }
  };

  const handleToggleEmployeeStatus = async (emp: Employee, targetStatus: 'Active' | 'Inactive') => {
    const empId = emp.id || (emp as any).employeeId;
    if (!empId) return;

    setStatusLoadingId(empId);
    try {
      if (targetStatus === 'Inactive') {
        // EXACT API: DELETE /api/employees/{id}
        await api.deactivateEmployee(empId);
        showToast({
          type: 'success',
          title: 'Status Updated',
          message: `${emp.firstName} ${emp.lastName} marked as Inactive.`,
        });
      } else {
        // Activate: PUT /api/employees/{id}
        await api.activateEmployee(empId);
        showToast({
          type: 'success',
          title: 'Status Updated',
          message: `${emp.firstName} ${emp.lastName} marked as Active.`,
        });
      }

      setLocalEmployees((prev) =>
        prev.map((e) => (e.id === empId ? { ...e, status: targetStatus } : e))
      );
      setServerPageEmployees((prev) =>
        prev ? prev.map((e) => (e.id === empId ? { ...e, status: targetStatus } : e)) : prev
      );
      setServerRefreshTick((n) => n + 1);

      await loadLiveEmployees();
      if (onRefresh) onRefresh();
    } catch (err: any) {
      showToast({
        type: 'error',
        title: 'Action Failed',
        message: err.message || `Failed to update status to ${targetStatus}.`,
      });
    } finally {
      setStatusLoadingId(null);
    }
  };

  const handleOpenNoticeModal = (emp: Employee) => {
    setNoticeTargetEmp(emp);
    setNoticeTitle(`Official Circular for ${emp.firstName} ${emp.lastName}`);
    setNoticeContent('');
    setNoticePriority('Medium');
  };

  const handleConfirmSendNotice = async () => {
    if (!noticeTargetEmp) return;
    if (!noticeTitle.trim() || !noticeContent.trim()) {
      showToast({
        type: 'warning',
        title: 'Incomplete Notice',
        message: 'Please provide both notice title and content.',
      });
      return;
    }

    setNoticeLoading(true);
    try {
      await api.createAnnouncement({
        title: noticeTitle.trim(),
        content: noticeContent.trim(),
        targetAudience: 'Individual',
        targetEmployeeId: noticeTargetEmp.id,
        targetEmployeeName: `${noticeTargetEmp.firstName} ${noticeTargetEmp.lastName}`,
        departmentName: noticeTargetEmp.departmentName,
        priority: noticePriority,
        authorName: `${user.firstName || 'HR'} ${user.lastName || 'Admin'} (HR & Admin)`,
        authorRole: 'Administration',
      });

      showToast({
        type: 'success',
        title: 'Notice Sent',
        message: `Notice dispatched to ${noticeTargetEmp.firstName} ${noticeTargetEmp.lastName}.`,
      });
      setNoticeTargetEmp(null);
      setNoticeTitle('');
      setNoticeContent('');
      if (onRefresh) onRefresh();
    } catch (err: any) {
      showToast({
        type: 'error',
        title: 'Send Failed',
        message: err.message || 'Could not send notice.',
      });
    } finally {
      setNoticeLoading(false);
    }
  };

  return (
    <div className="min-h-[calc(100dvh-64px)] w-full bg-white p-4 sm:p-6 space-y-5 select-none">
      {/* Top Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-2 border-b border-[#e9ecef]">
        <div className="flex items-baseline gap-2.5">
          <span className="text-xs text-slate-500 font-medium">
            {filtered.length} {filtered.length === 1 ? 'employee' : 'employees'}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {(String(user?.role || '').toUpperCase() === 'ADMIN' || String(user?.role || '').toUpperCase() === 'SUPER_ADMIN') && (
            <button
              type="button"
              onClick={() => setGlobalAccessOpen(true)}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#CBE4D3] bg-[#EEF8F1] hover:bg-[#DFF2E5] text-[#0A4D33] font-bold text-xs sm:text-sm transition-all active:scale-95 cursor-pointer"
            >
              <Globe2 className="w-4 h-4 shrink-0" />
              <span>Global Access</span>
            </button>
          )}
          <button
            onClick={onOpenAddModal}
            className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs sm:text-sm shadow-xs transition-all active:scale-95 cursor-pointer"
          >
            <Plus className="w-4 h-4 stroke-[2.5]" />
            <span>Add Employee</span>
          </button>
        </div>
      </div>

      {canReviewPhotos && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 space-y-2">
          <p className="text-xs font-black text-amber-950">Profile photo change requests</p>
          <p className="text-[11px] text-amber-900">Employee, HR, and Manager can upload a photo once. Admin or HR can approve one new upload.</p>
          {photoRequests.length === 0 && (
            <p className="text-xs font-semibold text-slate-500">No pending requests.</p>
          )}
          {photoRequests.map((item) => (
            <div key={item.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-white border border-amber-100 px-3 py-2">
              <div className="min-w-0">
                <p className="text-sm font-bold text-slate-900 truncate">{item.userName || item.email}</p>
                <p className="text-[11px] text-slate-500">{item.role} Â· {item.email}</p>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={photoRequestBusy === item.id}
                  onClick={async () => {
                    setPhotoRequestBusy(item.id);
                    try {
                      const result = await api.reviewPhotoRequest(item.id, true);
                      showToast({ type: 'success', title: 'Approved', message: result.message });
                      await loadPhotoRequests();
                    } catch (err: any) {
                      showToast({ type: 'error', title: 'Could not approve', message: err.message || 'Try again.' });
                    } finally {
                      setPhotoRequestBusy(null);
                    }
                  }}
                  className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-bold disabled:opacity-60"
                >
                  Approve
                </button>
                <button
                  type="button"
                  disabled={photoRequestBusy === item.id}
                  onClick={async () => {
                    setPhotoRequestBusy(item.id);
                    try {
                      const result = await api.reviewPhotoRequest(item.id, false);
                      showToast({ type: 'success', title: 'Rejected', message: result.message });
                      await loadPhotoRequests();
                    } catch (err: any) {
                      showToast({ type: 'error', title: 'Could not reject', message: err.message || 'Try again.' });
                    } finally {
                      setPhotoRequestBusy(null);
                    }
                  }}
                  className="px-3 py-1.5 rounded-lg bg-white border border-rose-200 text-rose-600 text-xs font-bold disabled:opacity-60"
                >
                  Reject
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Filter and Search Bar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        {/* Search Input matching Clan.biz */}
        <div className="relative flex-1 max-w-lg">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            ref={searchInputRef}
            type="text"
            placeholder="Search name, email, department, role, or ID (Press /)"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-9 pr-9 py-2 rounded-xl bg-white border border-slate-200 text-xs sm:text-sm text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 shadow-2xs"
          />
          {search ? (
            <button
              onClick={() => setSearch('')}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-0.5 rounded transition"
              title="Clear search"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          ) : (
            <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-slate-400 font-mono pointer-events-none">
              /
            </span>
          )}
        </div>

        {/* Dropdown Filters and View Mode Controls */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Active status dropdown */}
          <div className="relative">
            <ThemedSelect
              value={selectedStatus}
              onChange={(e) => setSelectedStatus(e.target.value)}
              className="px-3 py-2 rounded-xl bg-white border border-slate-200 text-xs font-semibold text-slate-700 hover:border-slate-300 focus:outline-none cursor-pointer shadow-2xs"
            >
              <option value="All">All Statuses</option>
              <option value="Active">Active</option>
              <option value="Inactive">Inactive</option>
            </ThemedSelect>
          </div>

          {/* Role filter dropdown */}
          <div className="relative">
            <ThemedSelect
              value={selectedRole}
              onChange={(e) => setSelectedRole(e.target.value)}
              className="px-3 py-2 rounded-xl bg-white border border-slate-200 text-xs font-semibold text-slate-700 hover:border-slate-300 focus:outline-none cursor-pointer shadow-2xs"
            >
              <option value="All">All Roles</option>
              <option value="ADMIN">Admin</option>
              <option value="HR">HR</option>
              <option value="MANAGER">Manager</option>
              <option value="TEAM_LEADER">Team Leader</option>
              <option value="EMPLOYEE">Employee</option>
            </ThemedSelect>
          </div>

          {/* Any joining date dropdown */}
          <div className="relative">
            <ThemedSelect
              value={selectedJoining}
              onChange={(e) => setSelectedJoining(e.target.value)}
              className="px-3 py-2 rounded-xl bg-white border border-slate-200 text-xs font-semibold text-slate-700 hover:border-slate-300 focus:outline-none cursor-pointer shadow-2xs"
            >
              <option value="Any">Any joining date</option>
              <option value="Oct2026">October 2026</option>
              <option value="ThisYear">This Year</option>
            </ThemedSelect>
          </div>
        </div>
      </div>

      {/* Main Table */}
      <div className="bg-white border border-slate-200/90 rounded-2xl shadow-2xs overflow-hidden">
        {/* Table info header */}
        <div className="px-4 py-2 border-b border-slate-100 text-xs text-slate-500 font-medium flex items-center justify-between">
          <span>1-{filtered.length} of {filtered.length}</span>
          <span className="text-[11px] text-slate-400 md:hidden">Tap card to view full profile</span>
        </div>

        {/* Mobile Cards Roster (< md) */}
        <div className="md:hidden divide-y divide-slate-100">
          {(loading || fetchLoading) && localEmployees.length === 0 ? (
            <div className="divide-y divide-slate-100">
              {Array.from({ length: 4 }).map((_, idx) => (
                <div key={`skel-emp-m-${idx}`} className="p-3.5 space-y-2.5 animate-pulse">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <div className="w-9 h-9 rounded-full bg-slate-200 shrink-0" />
                      <div className="space-y-1">
                        <div className="w-28 h-3.5 bg-slate-200 rounded" />
                        <div className="w-16 h-2.5 bg-slate-100 rounded" />
                      </div>
                    </div>
                    <div className="w-14 h-5 bg-slate-100 rounded-full" />
                  </div>
                </div>
              ))}
            </div>
          ) : filtered.length === 0 ? (
            <div className="p-8 text-center space-y-3">
              <div className="w-10 h-10 rounded-xl text-slate-400 border border-slate-200 flex items-center justify-center mx-auto">
                <Search className="w-5 h-5" />
              </div>
              <p className="text-xs font-bold text-slate-800">No employees found</p>
              <p className="text-[11px] text-slate-400 max-w-xs mx-auto">
                No staff members match &quot;{search || selectedRole || selectedStatus}&quot;. Try resetting your filters.
              </p>
              {(search || selectedStatus !== 'Active' || selectedRole !== 'All') && (
                <button
                  type="button"
                  onClick={() => {
                    setSearch('');
                    setSelectedStatus('Active');
                    setSelectedRole('All');
                  }}
                  className="px-3 py-1 rounded-lg text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 transition inline-flex items-center gap-1.5 cursor-pointer shadow-2xs"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Clear Filters</span>
                </button>
              )}
            </div>
          ) : (
            paginatedEmployees.map((emp, empIdx) => {
              const isCurrentUser =
                emp.email === user.email ||
                emp.id === user.employeeId ||
                emp.id === user.id;
              const roleDef = getRoleDefinition(emp.role || 'EMPLOYEE');

              return (
                <div
                  key={emp.id ? `${emp.id}-${empIdx}` : empIdx}
                  className="p-3.5 space-y-2.5 transition-colors cursor-pointer hover:bg-slate-50/70"
                  onClick={() => onSelectEmployee(emp)}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-9 h-9 rounded-full font-bold text-xs border flex items-center justify-center shrink-0 bg-slate-100 text-slate-700 border-slate-200 overflow-hidden">
                        {emp.avatarUrl ? (
                          <img src={getSharpAvatarUrl(emp.avatarUrl, 128)} alt={emp.firstName} className="w-full h-full object-cover" />
                        ) : (
                          <>
                            {emp.firstName[0]}
                            {emp.lastName ? emp.lastName[0] : ''}
                          </>
                        )}
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="font-bold text-xs text-slate-900 truncate">
                            {emp.firstName} {emp.lastName}
                          </span>
                          {isCurrentUser && (
                            <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200">
                              You
                            </span>
                          )}
                        </div>
                        <p className="text-[10px] text-slate-400 font-mono">
                          {emp.employeeCode || 'EMP'} • {emp.departmentName || 'General'}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0" onClick={(e) => e.stopPropagation()}>
                      {portalMode === 'admin' ? (
                        <button
                          type="button"
                          role="switch"
                          aria-checked={(emp.status || '').toLowerCase() === 'active' || (emp.status || '').toLowerCase() === 'probation'}
                          disabled={statusLoadingId === emp.id}
                          onClick={() => {
                            const isAct = (emp.status || '').toLowerCase() === 'active' || (emp.status || '').toLowerCase() === 'probation';
                            handleToggleEmployeeStatus(emp, isAct ? 'Inactive' : 'Active');
                          }}
                          className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors duration-200 ease-in-out focus:outline-none cursor-pointer disabled:opacity-50 ${(emp.status || '').toLowerCase() === 'active' || (emp.status || '').toLowerCase() === 'probation'
                              ? 'bg-[#2d6a4f]'
                              : 'bg-slate-300'
                            }`}
                          title={
                            (emp.status || '').toLowerCase() === 'active' || (emp.status || '').toLowerCase() === 'probation'
                              ? 'Active - Click to deactivate'
                              : 'Inactive - Click to activate'
                          }
                        >
                          <span
                            className={`inline-flex items-center justify-center h-3.5 w-3.5 transform rounded-full bg-white shadow-xs transition duration-200 ease-in-out ${(emp.status || '').toLowerCase() === 'active' || (emp.status || '').toLowerCase() === 'probation'
                                ? 'translate-x-4.5'
                                : 'translate-x-1'
                              }`}
                          >
                            {statusLoadingId === emp.id ? (
                              <span className="block w-2 h-2 border border-slate-500 border-t-transparent rounded-full animate-spin" />
                            ) : (emp.status || '').toLowerCase() === 'active' || (emp.status || '').toLowerCase() === 'probation' ? (
                              <Check className="w-2.5 h-2.5 text-[#2d6a4f]" strokeWidth={3} />
                            ) : (
                              <X className="w-2.5 h-2.5 text-slate-400" strokeWidth={3} />
                            )}
                          </span>
                        </button>
                      ) : (
                        emp.status?.toLowerCase() === 'inactive' ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-600">
                            <span className="w-1.5 h-1.5 rounded-full bg-slate-400" />
                            <span>Inactive</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700">
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                            <span>Active</span>
                          </span>
                        )
                      )}
                    </div>
                  </div>

                  <div className="flex items-center justify-between text-xs text-slate-500 gap-2 pt-1 border-t border-slate-50">
                    <button
                      type="button"
                      onClick={(e) => copyEmail(emp.email, e)}
                      title="Copy email"
                      className="inline-flex items-center gap-1.5 min-w-0 text-[11px] text-slate-600 hover:text-[#166534] transition cursor-pointer"
                    >
                      <span className="truncate">{emp.email}</span>
                      {copiedEmail === emp.email ? (
                        <Check className="w-3 h-3 text-[#166534] shrink-0" />
                      ) : (
                        <Copy className="w-3 h-3 text-slate-400 shrink-0" />
                      )}
                    </button>
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-bold border shrink-0 ${roleDef.badgeClass}`}
                      title={roleDef.description}
                    >
                      <Shield className="w-2.5 h-2.5 shrink-0" />
                      <span>{roleDef.label}</span>
                    </span>
                  </div>

                  {portalMode === 'admin' && (
                    <div className="flex flex-wrap items-center justify-end gap-1.5 pt-1" onClick={(e) => e.stopPropagation()}>
                      {onOpenChatWithEmployee && (
                        <button
                          type="button"
                          onClick={() =>
                            onOpenChatWithEmployee(emp.userId || emp.id, {
                              name: `${emp.firstName || ''} ${emp.lastName || ''}`.trim(),
                              email: emp.email,
                            })
                          }
                          aria-label="Chat"
                          className="group relative inline-flex items-center justify-center rounded-xl border border-slate-200 bg-white hover:bg-emerald-50 hover:border-emerald-300 text-xs font-semibold text-slate-700 hover:text-emerald-800 p-2 transition-all duration-200 ease-out hover:-translate-y-0.5 hover:shadow-sm active:scale-95 cursor-pointer"
                        >
                          <MessageSquare className="w-3.5 h-3.5 text-[#2d6a4f] shrink-0 transition-transform duration-200 group-hover:scale-110" />
                          <span className="pointer-events-none absolute bottom-full left-1/2 -translate-x-1/2 mb-2 px-2.5 py-1 rounded-lg bg-slate-900 text-white text-[10px] font-semibold whitespace-nowrap opacity-0 translate-y-1.5 scale-95 group-hover:opacity-100 group-hover:translate-y-0 group-hover:scale-100 transition-all duration-200 ease-out shadow-lg z-20">
                            Chat
                            <span className="absolute top-full left-1/2 -translate-x-1/2 border-4 border-transparent border-t-slate-900" />
                          </span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleOpenNoticeModal(emp)}
                        aria-label="Notice"
                        className="group relative inline-flex items-center justify-center rounded-xl border border-slate-200 bg-white hover:bg-emerald-50 hover:border-emerald-300 text-xs font-semibold text-slate-700 hover:text-emerald-800 p-2 transition-all duration-200 ease-out hover:-translate-y-0.5 hover:shadow-sm active:scale-95 cursor-pointer"
                      >
                        <Bell className="w-3.5 h-3.5 text-[#2d6a4f] shrink-0 transition-transform duration-200 group-hover:scale-110" />
                        <span className="pointer-events-none absolute bottom-full left-1/2 -translate-x-1/2 mb-2 px-2.5 py-1 rounded-lg bg-slate-900 text-white text-[10px] font-semibold whitespace-nowrap opacity-0 translate-y-1.5 scale-95 group-hover:opacity-100 group-hover:translate-y-0 group-hover:scale-100 transition-all duration-200 ease-out shadow-lg z-20">
                          Notice
                          <span className="absolute top-full left-1/2 -translate-x-1/2 border-4 border-transparent border-t-slate-900" />
                        </span>
                      </button>
                      {!isCurrentUser && String(emp.role || '').toUpperCase() !== 'ADMIN' && (
                        <button
                          type="button"
                          disabled={appClockLoadingId === emp.id}
                          onClick={() => handleToggleEmployeeAppClock(emp)}
                          aria-label="Toggle Mobile App Clock-In"
                          className={`group relative inline-flex items-center justify-center rounded-xl border text-xs font-semibold p-2 transition-all duration-200 ease-out hover:-translate-y-0.5 hover:shadow-sm active:scale-95 cursor-pointer disabled:opacity-50 ${
                            (emp as any).appClockEnabled
                              ? 'border-emerald-300 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                              : 'border-slate-200 bg-white text-slate-500 hover:bg-slate-50 hover:text-slate-700'
                          }`}
                          title={(emp as any).appClockEnabled ? 'App Clock: ON' : 'App Clock: OFF'}
                        >
                          <Smartphone className="w-3.5 h-3.5 shrink-0 transition-transform duration-200 group-hover:scale-110" />
                        </button>
                      )}
                      {!isCurrentUser && String(emp.role || '').toUpperCase() !== 'ADMIN' && (String(user?.role || '').toUpperCase() === 'ADMIN' || String(user?.role || '').toUpperCase() === 'SUPER_ADMIN') && (
                        <button
                          type="button"
                          onClick={() => setAccessEmp(emp)}
                          aria-label="Custom Access"
                          className="group relative inline-flex items-center justify-center rounded-xl border border-amber-200 bg-amber-50/70 hover:bg-amber-100 hover:border-amber-300 text-xs font-semibold text-amber-700 hover:text-amber-800 p-2 transition-all duration-200 ease-out hover:-translate-y-0.5 hover:shadow-sm active:scale-95 cursor-pointer"
                          title="Custom Access"
                        >
                          <KeyRound className="w-3.5 h-3.5 shrink-0 transition-transform duration-200 group-hover:scale-110" />
                        </button>
                      )}
                      {canDeleteUser(user) && !isCurrentUser && (
                        <button
                          type="button"
                          onClick={() => handleOpenRemoveModal(emp)}
                          aria-label="Remove"
                          className="group relative inline-flex items-center justify-center rounded-xl border border-rose-200 bg-rose-50/70 hover:bg-rose-100 hover:border-rose-300 text-xs font-semibold text-rose-600 hover:text-rose-700 p-2 transition-all duration-200 ease-out hover:-translate-y-0.5 hover:shadow-sm active:scale-95 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5 shrink-0 transition-transform duration-200 group-hover:scale-110" />
                          <span className="pointer-events-none absolute bottom-full left-1/2 -translate-x-1/2 mb-2 px-2.5 py-1 rounded-lg bg-slate-900 text-white text-[10px] font-semibold whitespace-nowrap opacity-0 translate-y-1.5 scale-95 group-hover:opacity-100 group-hover:translate-y-0 group-hover:scale-100 transition-all duration-200 ease-out shadow-lg z-20">
                            Remove
                            <span className="absolute top-full left-1/2 -translate-x-1/2 border-4 border-transparent border-t-slate-900" />
                          </span>
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>

        {/* Desktop Table View (>= md) */}
        <div className="hidden md:block overflow-x-auto [scrollbar-width:thin]">
          <table className="w-full min-w-[850px] text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-100 bg-slate-50/50 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                <th className="py-3 px-4 font-bold">EMPLOYEE ID</th>
                <th className="py-3 px-4 font-bold">NAME</th>
                <th className="py-3 px-4 font-bold">EMAIL</th>
                <th className="py-3 px-4 font-bold">USER ROLE</th>
                <th className="py-3 px-4 font-bold">REPORTING TO</th>
                <th className="py-3 px-4 font-bold">STATUS</th>
                {portalMode === 'admin' && (
                  <th className="py-3 px-4 font-bold text-right">ACTIONS</th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {(loading || fetchLoading) && localEmployees.length === 0 ? (
                Array.from({ length: 6 }).map((_, idx) => (
                  <tr key={`skel-emp-d-${idx}`} className="animate-pulse">
                    <td className="py-3 px-4 flex items-center gap-2.5">
                      <div className="w-8 h-8 rounded-full bg-slate-200 shrink-0" />
                      <div className="space-y-1">
                        <div className="w-28 h-3.5 bg-slate-200 rounded" />
                        <div className="w-16 h-2.5 bg-slate-100 rounded" />
                      </div>
                    </td>
                    <td className="py-3 px-4"><div className="w-20 h-3.5 bg-slate-100 rounded" /></td>
                    <td className="py-3 px-4"><div className="w-24 h-3.5 bg-slate-100 rounded" /></td>
                    <td className="py-3 px-4"><div className="w-24 h-3.5 bg-slate-100 rounded" /></td>
                    <td className="py-3 px-4"><div className="w-16 h-5 bg-slate-100 rounded-full" /></td>
                    <td className="py-3 px-4 text-right"><div className="w-14 h-6 bg-slate-100 rounded-lg ml-auto" /></td>
                  </tr>
                ))
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={portalMode === 'admin' ? 7 : 6} className="py-14 text-center">
                    <div className="max-w-sm mx-auto space-y-3">
                      <div className="w-12 h-12 rounded-2xl text-slate-400 border border-slate-200 flex items-center justify-center mx-auto">
                        <Search className="w-6 h-6" />
                      </div>
                      <div>
                        <h4 className="text-sm font-bold text-slate-800">No Employees Found</h4>
                        <p className="text-xs text-slate-400 mt-1">
                          No staff members match your search &quot;{search || selectedRole || selectedStatus}&quot;.
                        </p>
                      </div>
                      {(search || selectedStatus !== 'Active' || selectedRole !== 'All') && (
                        <button
                          type="button"
                          onClick={() => {
                            setSearch('');
                            setSelectedStatus('Active');
                            setSelectedRole('All');
                          }}
                          className="px-3.5 py-1.5 rounded-lg text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 transition inline-flex items-center gap-1.5 cursor-pointer shadow-2xs"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          <span>Clear Filters</span>
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ) : (
                paginatedEmployees.map((emp, empIdx) => {
                  const isCurrentUser =
                    emp.email === user.email ||
                    emp.id === user.employeeId ||
                    emp.id === user.id;

                  return (
                    <tr
                      key={emp.id ? `${emp.id}-${empIdx}` : empIdx}
                      className="transition-colors cursor-pointer hover:bg-slate-50/70"
                      onClick={() => onSelectEmployee(emp)}
                    >
                      <td className="py-3 px-4">
                        <span className="font-bold text-slate-900">{emp.employeeCode || 'EMP-1'}</span>
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-2.5">
                          <div className="w-8 h-8 rounded-full font-semibold text-xs border flex items-center justify-center shrink-0 bg-slate-100 text-slate-700 border-slate-200 overflow-hidden">
                            {emp.avatarUrl ? (
                              <img src={getSharpAvatarUrl(emp.avatarUrl, 128)} alt={emp.firstName} className="w-full h-full object-cover" />
                            ) : (
                              <>
                                {emp.firstName[0]}
                                {emp.lastName ? emp.lastName[0] : ''}
                              </>
                            )}
                          </div>
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="font-bold text-slate-900">
                              {emp.firstName} {emp.lastName}
                            </span>
                            {isCurrentUser && (
                              <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200">
                                You
                              </span>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-4 text-slate-600 font-medium">
                        <button
                          type="button"
                          onClick={(e) => copyEmail(emp.email, e)}
                          title="Click to copy email"
                          className="group inline-flex items-center gap-1.5 text-left hover:text-[#166534] transition cursor-pointer"
                        >
                          <span>{emp.email}</span>
                          {copiedEmail === emp.email ? (
                            <Check className="w-3.5 h-3.5 text-[#166534] shrink-0" />
                          ) : (
                            <Copy className="w-3.5 h-3.5 text-slate-400 opacity-70 group-hover:opacity-100 group-hover:text-[#166534] shrink-0" />
                          )}
                        </button>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        {(() => {
                          const roleList = Array.isArray(emp.roles) && emp.roles.length
                            ? emp.roles
                            : [emp.role || 'EMPLOYEE'];
                          return (
                            <div className="inline-flex items-center gap-1.5 flex-nowrap whitespace-nowrap">
                              {roleList.map((r) => {
                                const roleDef = getRoleDefinition(r);
                                return (
                                  <span
                                    key={r}
                                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold border whitespace-nowrap ${roleDef.badgeClass}`}
                                    title={roleDef.description}
                                  >
                                    <Shield className="w-3 h-3 shrink-0" />
                                    <span>{roleDef.label}</span>
                                  </span>
                                );
                              })}
                            </div>
                          );
                        })()}
                      </td>
                      <td className="py-3 px-4 text-slate-400">
                        {emp.reportingManagerName || '-'}
                      </td>
                      <td className="py-3 px-4" onClick={(e) => e.stopPropagation()}>
                        {portalMode === 'admin' ? (
                          <div className="flex items-center">
                            <button
                              type="button"
                              role="switch"
                              aria-checked={(emp.status || '').toLowerCase() === 'active' || (emp.status || '').toLowerCase() === 'probation'}
                              disabled={statusLoadingId === emp.id}
                              onClick={() => {
                                const isAct = (emp.status || '').toLowerCase() === 'active' || (emp.status || '').toLowerCase() === 'probation';
                                handleToggleEmployeeStatus(emp, isAct ? 'Inactive' : 'Active');
                              }}
                              className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors duration-200 ease-in-out focus:outline-none cursor-pointer disabled:opacity-50 ${(emp.status || '').toLowerCase() === 'active' || (emp.status || '').toLowerCase() === 'probation'
                                  ? 'bg-[#2d6a4f]'
                                  : 'bg-slate-300'
                                }`}
                              title={
                                (emp.status || '').toLowerCase() === 'active' || (emp.status || '').toLowerCase() === 'probation'
                                  ? 'Active - Click to deactivate'
                                  : 'Inactive - Click to activate'
                              }
                            >
                              <span
                                className={`inline-flex items-center justify-center h-3.5 w-3.5 transform rounded-full bg-white shadow-xs transition duration-200 ease-in-out ${(emp.status || '').toLowerCase() === 'active' || (emp.status || '').toLowerCase() === 'probation'
                                    ? 'translate-x-4.5'
                                    : 'translate-x-1'
                                  }`}
                              >
                                {statusLoadingId === emp.id ? (
                                  <span className="block w-2 h-2 border border-slate-500 border-t-transparent rounded-full animate-spin" />
                                ) : (emp.status || '').toLowerCase() === 'active' || (emp.status || '').toLowerCase() === 'probation' ? (
                                  <Check className="w-2.5 h-2.5 text-[#2d6a4f]" strokeWidth={3} />
                                ) : (
                                  <X className="w-2.5 h-2.5 text-slate-400" strokeWidth={3} />
                                )}
                              </span>
                            </button>
                          </div>
                        ) : (
                          emp.status?.toLowerCase() === 'inactive' ? (
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-medium bg-slate-100 text-slate-600">
                              <span className="w-1.5 h-1.5 rounded-full bg-slate-400" />
                              <span>Inactive</span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700">
                              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                              <span>Active</span>
                            </span>
                          )
                        )}
                      </td>

                      {portalMode === 'admin' && (
                        <td className="py-3 px-4 text-right">
                          <div
                            className="flex items-center justify-end gap-1.5"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <button
                              type="button"
                              id={`btn-chat-${emp.id}`}
                              onClick={() =>
                                onOpenChatWithEmployee?.(emp.userId || emp.id, {
                                  name: `${emp.firstName || ''} ${emp.lastName || ''}`.trim(),
                                  email: emp.email,
                                })
                              }
                              aria-label="Chat"
                              className="group relative inline-flex items-center justify-center rounded-xl border border-slate-200 bg-white hover:bg-emerald-50 hover:border-emerald-300 text-xs font-semibold text-slate-700 hover:text-emerald-800 p-2 transition-all duration-200 ease-out hover:-translate-y-0.5 hover:shadow-sm active:scale-95 cursor-pointer"
                            >
                              <MessageSquare className="w-3.5 h-3.5 text-[#2d6a4f] shrink-0 transition-transform duration-200 group-hover:scale-110" />
                              <span className="pointer-events-none absolute bottom-full left-1/2 -translate-x-1/2 mb-2 px-2.5 py-1 rounded-lg bg-slate-900 text-white text-[10px] font-semibold whitespace-nowrap opacity-0 translate-y-1.5 scale-95 group-hover:opacity-100 group-hover:translate-y-0 group-hover:scale-100 transition-all duration-200 ease-out shadow-lg z-20">
                                Chat
                                <span className="absolute top-full left-1/2 -translate-x-1/2 border-4 border-transparent border-t-slate-900" />
                              </span>
                            </button>

                            <button
                              type="button"
                              id={`btn-notice-${emp.id}`}
                              onClick={() => handleOpenNoticeModal(emp)}
                              aria-label="Notice"
                              className="group relative inline-flex items-center justify-center rounded-xl border border-slate-200 bg-white hover:bg-emerald-50 hover:border-emerald-300 text-xs font-semibold text-slate-700 hover:text-emerald-800 p-2 transition-all duration-200 ease-out hover:-translate-y-0.5 hover:shadow-sm active:scale-95 cursor-pointer"
                            >
                              <Bell className="w-3.5 h-3.5 text-[#2d6a4f] shrink-0 transition-transform duration-200 group-hover:scale-110" />
                              <span className="pointer-events-none absolute bottom-full left-1/2 -translate-x-1/2 mb-2 px-2.5 py-1 rounded-lg bg-slate-900 text-white text-[10px] font-semibold whitespace-nowrap opacity-0 translate-y-1.5 scale-95 group-hover:opacity-100 group-hover:translate-y-0 group-hover:scale-100 transition-all duration-200 ease-out shadow-lg z-20">
                                Notice
                                <span className="absolute top-full left-1/2 -translate-x-1/2 border-4 border-transparent border-t-slate-900" />
                              </span>
                            </button>

                            {!isCurrentUser && String(emp.role || '').toUpperCase() !== 'ADMIN' && (
                              <button
                                type="button"
                                id={`btn-app-clock-${emp.id}`}
                                disabled={appClockLoadingId === emp.id}
                                onClick={() => handleToggleEmployeeAppClock(emp)}
                                aria-label="Toggle Mobile App Clock-In"
                                className={`group relative inline-flex items-center justify-center rounded-xl border text-xs font-semibold p-2 transition-all duration-200 ease-out hover:-translate-y-0.5 hover:shadow-sm active:scale-95 cursor-pointer disabled:opacity-50 ${
                                  (emp as any).appClockEnabled
                                    ? 'border-emerald-300 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                                    : 'border-slate-200 bg-white text-slate-500 hover:bg-slate-50 hover:text-slate-700'
                                }`}
                              >
                                <Smartphone className="w-3.5 h-3.5 shrink-0 transition-transform duration-200 group-hover:scale-110" />
                                <span className="pointer-events-none absolute bottom-full left-1/2 -translate-x-1/2 mb-2 px-2.5 py-1 rounded-lg bg-slate-900 text-white text-[10px] font-semibold whitespace-nowrap opacity-0 translate-y-1.5 scale-95 group-hover:opacity-100 group-hover:translate-y-0 group-hover:scale-100 transition-all duration-200 ease-out shadow-lg z-20">
                                  {(emp as any).appClockEnabled ? 'App Clock: ON' : 'App Clock: OFF'}
                                  <span className="absolute top-full left-1/2 -translate-x-1/2 border-4 border-transparent border-t-slate-900" />
                                </span>
                              </button>
                            )}

                            {!isCurrentUser && String(emp.role || '').toUpperCase() !== 'ADMIN' && (String(user.role || '').toUpperCase() === 'ADMIN' || String(user.role || '').toUpperCase() === 'SUPER_ADMIN') && (
                              <button
                                type="button"
                                id={`btn-access-${emp.id}`}
                                onClick={() => setAccessEmp(emp)}
                                aria-label="Custom Access"
                                className="group relative inline-flex items-center justify-center rounded-xl border border-amber-200 bg-amber-50/70 hover:bg-amber-100 hover:border-amber-300 text-xs font-semibold text-amber-700 hover:text-amber-800 p-2 transition-all duration-200 ease-out hover:-translate-y-0.5 hover:shadow-sm active:scale-95 cursor-pointer"
                              >
                                <KeyRound className="w-3.5 h-3.5 shrink-0 transition-transform duration-200 group-hover:scale-110" />
                                <span className="pointer-events-none absolute bottom-full left-1/2 -translate-x-1/2 mb-2 px-2.5 py-1 rounded-lg bg-slate-900 text-white text-[10px] font-semibold whitespace-nowrap opacity-0 translate-y-1.5 scale-95 group-hover:opacity-100 group-hover:translate-y-0 group-hover:scale-100 transition-all duration-200 ease-out shadow-lg z-20">
                                  Custom Access
                                  <span className="absolute top-full left-1/2 -translate-x-1/2 border-4 border-transparent border-t-slate-900" />
                                </span>
                              </button>
                            )}

                            {canDeleteUser(user) && !isCurrentUser && (
                              <button
                                type="button"
                                id={`btn-remove-${emp.id}`}
                                onClick={() => handleOpenRemoveModal(emp)}
                                aria-label="Remove"
                                className="group relative inline-flex items-center justify-center rounded-xl border border-rose-200 bg-rose-50/70 hover:bg-rose-100 hover:border-rose-300 text-xs font-semibold text-rose-600 hover:text-rose-700 p-2 transition-all duration-200 ease-out hover:-translate-y-0.5 hover:shadow-sm active:scale-95 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5 shrink-0 transition-transform duration-200 group-hover:scale-110" />
                                <span className="pointer-events-none absolute bottom-full left-1/2 -translate-x-1/2 mb-2 px-2.5 py-1 rounded-lg bg-slate-900 text-white text-[10px] font-semibold whitespace-nowrap opacity-0 translate-y-1.5 scale-95 group-hover:opacity-100 group-hover:translate-y-0 group-hover:scale-100 transition-all duration-200 ease-out shadow-lg z-20">
                                  Remove
                                  <span className="absolute top-full left-1/2 -translate-x-1/2 border-4 border-transparent border-t-slate-900" />
                                </span>
                              </button>
                            )}
                          </div>
                        </td>
                      )}
                    </tr>
                  );
                }))}
            </tbody>
          </table>
        </div>

        {/* Pagination Footer (Fixed 10 per page + Backend Pagination) */}
        <div className="px-4 py-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500">
          <div className="flex items-center gap-2">
            <span className="py-1 px-2.5 rounded-lg border border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-600">
              10 / page
            </span>
          </div>

          <div className="flex items-center gap-3">
            <span>
              {startItem}-{endItem} of {totalItems}
            </span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                disabled={safePage <= 1 || fetchLoading}
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                className="w-7 h-7 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 flex items-center justify-center cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed transition"
                aria-label="Previous page"
              >
                â€¹
              </button>
              {Array.from({ length: totalPages }, (_, i) => i + 1).map((pageNum) => {
                if (
                  totalPages > 7 &&
                  pageNum !== 1 &&
                  pageNum !== totalPages &&
                  Math.abs(pageNum - safePage) > 1
                ) {
                  if (pageNum === 2 || pageNum === totalPages - 1) {
                    return (
                      <span key={pageNum} className="px-1 text-slate-400 select-none">
                        ...
                      </span>
                    );
                  }
                  return null;
                }
                const isAct = pageNum === safePage;
                return (
                  <button
                    key={pageNum}
                    type="button"
                    disabled={fetchLoading}
                    onClick={() => setCurrentPage(pageNum)}
                    className={`w-7 h-7 rounded-lg text-xs font-bold flex items-center justify-center cursor-pointer transition ${
                      isAct
                        ? 'bg-[#2d6a4f] text-white shadow-xs'
                        : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {pageNum}
                  </button>
                );
              })}
              <button
                type="button"
                disabled={safePage >= totalPages || fetchLoading}
                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                className="w-7 h-7 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 flex items-center justify-center cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed transition"
                aria-label="Next page"
              >
                â€º
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Modern In-App Remove Employee Confirmation Modal */}
      {mounted && removingEmp && typeof document !== 'undefined' && createPortal(
        <div
          id="remove-employee-modal"
          onClick={(e) => {
            if (e.target === e.currentTarget) setRemovingEmp(null);
          }}
          className="fixed inset-0 z-[200] flex items-center justify-center p-3 sm:p-4 bg-slate-900/15 animate-in fade-in duration-200 cursor-pointer"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl sm:rounded-3xl max-w-sm w-full shadow-2xl border border-slate-200/80 overflow-hidden cursor-default transition-all my-auto max-h-[90vh] flex flex-col"
          >
            <div className="p-4 sm:p-5 border-b border-slate-100 flex items-center justify-between gap-3 shrink-0 bg-white">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl text-rose-600 border border-rose-200 flex items-center justify-center shrink-0">
                  <Trash2 className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-base font-bold text-slate-900 truncate">Remove Employee?</h3>
                  <p className="text-xs text-slate-500 truncate mt-0.5">Staff roster modification</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setRemovingEmp(null)}
                className="p-2 rounded-xl text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 sm:p-6 flex-1 overflow-y-auto space-y-4 text-xs">
              <p className="text-slate-600 leading-relaxed">
                Are you sure you want to remove <strong className="text-slate-900">{removingEmp.firstName} {removingEmp.lastName}</strong> ({removingEmp.employeeCode}) from the company staff roster?
              </p>
            </div>

            <div className="p-4 bg-slate-50/80 border-t border-slate-100 flex items-center justify-end gap-2.5 shrink-0">
              <button
                id="btn-cancel-remove-emp"
                type="button"
                onClick={() => setRemovingEmp(null)}
                className="px-4 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-semibold text-xs sm:text-sm transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                id="btn-confirm-remove-emp"
                type="button"
                onClick={handleConfirmRemoveEmployee}
                disabled={removeLoading}
                className="px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 active:scale-95 text-white font-bold text-xs sm:text-sm shadow-xs transition-all cursor-pointer disabled:opacity-50"
              >
                {removeLoading ? 'Removing...' : 'Confirm Remove'}
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* Modern In-App Send Notice Modal */}
      {mounted && noticeTargetEmp && typeof document !== 'undefined' && createPortal(
        <div
          id="send-notice-modal"
          onClick={(e) => {
            if (e.target === e.currentTarget) setNoticeTargetEmp(null);
          }}
          className="fixed inset-0 z-[200] flex items-center justify-center p-3 sm:p-4 bg-slate-900/15 animate-in fade-in duration-200 cursor-pointer"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl sm:rounded-3xl max-w-lg w-full shadow-2xl border border-slate-200/80 overflow-hidden cursor-default transition-all my-auto max-h-[90vh] flex flex-col"
          >
            {/* Header */}
            <div className="p-4 sm:p-5 border-b border-slate-100 flex items-center justify-between gap-3 shrink-0 bg-white">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl text-indigo-600 border border-indigo-200 flex items-center justify-center shrink-0">
                  <Bell className="w-5 h-5 stroke-[2.2]" />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <h3 className="text-base sm:text-lg font-bold text-slate-900 truncate">
                      Send Notice
                    </h3>
                    <span className="px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 text-[10px] font-bold uppercase tracking-wider shrink-0">
                      Direct Notice
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 truncate mt-0.5">
                    To: <strong className="text-slate-700">{noticeTargetEmp.firstName} {noticeTargetEmp.lastName}</strong> ({noticeTargetEmp.employeeCode} • {noticeTargetEmp.departmentName || 'Staff'})
                  </p>
                </div>
              </div>
              <button
                onClick={() => setNoticeTargetEmp(null)}
                className="p-2 rounded-xl text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 sm:p-5 space-y-4 text-xs overflow-y-auto flex-1">
              <div>
                <label className="font-bold text-slate-700 block mb-1.5 text-xs">
                  Notice Subject / Title *
                </label>
                <input
                  id="input-notice-title"
                  type="text"
                  value={noticeTitle}
                  onChange={(e) => setNoticeTitle(e.target.value)}
                  placeholder="e.g. Schedule Update, Mandatory Training, Performance Note..."
                  className="w-full px-3.5 py-2.5 text-xs rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 font-medium placeholder:text-slate-400"
                />
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1.5 text-xs">
                  Urgency / Priority Level
                </label>
                <ThemedSelect
                  id="select-notice-priority"
                  value={noticePriority}
                  onChange={(e) => setNoticePriority(e.target.value as any)}
                  className="w-full px-3.5 py-2.5 text-xs rounded-xl border border-slate-200 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 font-medium cursor-pointer"
                >
                  <option value="Low">Low Priority (General Notice)</option>
                  <option value="Medium">Medium Priority (Standard Notice)</option>
                  <option value="High">High Priority (Action Required)</option>
                  <option value="Urgent">Urgent Notice (Immediate Attention)</option>
                </ThemedSelect>
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1.5 text-xs">
                  Notice Details / Content *
                </label>
                <textarea
                  id="textarea-notice-content"
                  rows={4}
                  value={noticeContent}
                  onChange={(e) => setNoticeContent(e.target.value)}
                  placeholder="Type the message or instructions for the employee..."
                  className="w-full p-3 text-xs rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 font-medium placeholder:text-slate-400 resize-none leading-relaxed"
                />
              </div>
            </div>

            <div className="p-4 bg-slate-50/80 border-t border-slate-100 flex items-center justify-end gap-2.5 shrink-0">
              <button
                id="btn-cancel-send-notice"
                type="button"
                onClick={() => setNoticeTargetEmp(null)}
                className="px-4 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-semibold text-xs sm:text-sm transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                id="btn-confirm-send-notice"
                type="button"
                onClick={handleConfirmSendNotice}
                disabled={noticeLoading}
                className="flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 active:scale-95 text-white font-bold text-xs sm:text-sm shadow-xs transition-all cursor-pointer disabled:opacity-50"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{noticeLoading ? 'Sending...' : 'Send Notice'}</span>
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {editingEmp && typeof document !== 'undefined' && createPortal(
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget) setEditingEmp(null);
          }}
          className="fixed inset-0 z-[9999] flex items-center justify-center bg-slate-900/15 p-3 sm:p-4 overflow-y-auto"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl max-w-lg w-full shadow-2xl border border-slate-200 overflow-hidden my-auto"
          >
            <div className="p-4 sm:p-5 border-b border-slate-100 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl text-emerald-700 border border-emerald-200 flex items-center justify-center">
                  <Pencil className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900">Edit Employee</h3>
                  <p className="text-xs text-slate-500">{editingEmp.firstName} {editingEmp.lastName}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setEditingEmp(null)}
                className="p-2 rounded-xl text-slate-400 hover:text-slate-600 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveEditEmployee} className="p-5 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">First Name</label>
                <input
                  type="text"
                  required
                  value={editForm.firstName}
                  onChange={(e) => setEditForm((f) => ({ ...f, firstName: e.target.value }))}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Last Name</label>
                <input
                  type="text"
                  required
                  value={editForm.lastName}
                  onChange={(e) => setEditForm((f) => ({ ...f, lastName: e.target.value }))}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Email</label>
                <input
                  type="email"
                  required
                  value={editForm.email}
                  onChange={(e) => setEditForm((f) => ({ ...f, email: e.target.value }))}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Phone</label>
                <input
                  type="text"
                  value={editForm.phone}
                  onChange={(e) => setEditForm((f) => ({ ...f, phone: e.target.value }))}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Date of Birth (Birthday)</label>
                <ThemedDateInput
                  value={editForm.dateOfBirth}
                  max={new Date().toISOString().slice(0, 10)}
                  onChange={(e) => setEditForm((f) => ({ ...f, dateOfBirth: e.target.value }))}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Gender</label>
                <ThemedSelect
                  value={editForm.gender}
                  onChange={(e) => setEditForm((f) => ({ ...f, gender: e.target.value }))}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white"
                >
                  <option value="Male">Male</option>
                  <option value="Female">Female</option>
                  <option value="Other">Other</option>
                </ThemedSelect>
              </div>
              <div className="sm:col-span-2">
                <label className="block font-semibold text-slate-700 mb-1.5">Roles (Select one or more)</label>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                  {[
                    { value: 'EMPLOYEE', label: 'Employee' },
                    { value: 'TEAM_LEADER', label: 'Team Leader' },
                    { value: 'MANAGER', label: 'Manager' },
                    { value: 'HR', label: 'HR' },
                    { value: 'ADMIN', label: 'Admin' },
                  ].map((opt) => {
                    const active = editForm.roles.includes(opt.value);
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => {
                          setEditForm((f) => {
                            const exists = f.roles.includes(opt.value);
                            if (exists && f.roles.length === 1) return f;
                            const nextRoles = exists
                              ? f.roles.filter((r) => r !== opt.value)
                              : [...f.roles, opt.value];
                            return { ...f, roles: nextRoles, role: pickPrimaryRole(nextRoles) };
                          });
                        }}
                        className={`flex items-center gap-2 px-3 py-2 rounded-xl border text-xs font-semibold transition cursor-pointer ${
                          active
                            ? 'bg-emerald-50 border-emerald-400 text-emerald-900'
                            : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        <span
                          className={`w-3.5 h-3.5 rounded flex items-center justify-center shrink-0 border ${
                            active
                              ? 'bg-[#2d6a4f] border-[#2d6a4f] text-white'
                              : 'bg-white border-slate-300'
                          }`}
                        >
                          {active && <Check className="w-2.5 h-2.5" strokeWidth={3} />}
                        </span>
                        <span>{opt.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Status</label>
                <ThemedSelect
                  value={editForm.status}
                  onChange={(e) => setEditForm((f) => ({ ...f, status: e.target.value }))}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white"
                >
                  <option value="Active">Active</option>
                  <option value="Inactive">Inactive</option>
                </ThemedSelect>
              </div>
              <div className="sm:col-span-2">
                <label className="block font-semibold text-slate-700 mb-1">Address</label>
                <input
                  type="text"
                  value={editForm.address}
                  onChange={(e) => setEditForm((f) => ({ ...f, address: e.target.value }))}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200"
                />
              </div>
              <div className="sm:col-span-2 flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingEmp(null)}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 font-semibold hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={editSaving}
                  className="px-5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-semibold disabled:opacity-50 cursor-pointer"
                >
                  {editSaving ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}
      {typeof document !== 'undefined' && accessEmp && createPortal(
        <CustomAccessModal
          employee={accessEmp}
          isOpen={Boolean(accessEmp)}
          onClose={() => setAccessEmp(null)}
          onSaved={({ id, customModules, customPermissions }) => {
            setLocalEmployees((prev) =>
              prev.map((item) =>
                item.id === id ? { ...item, customModules, customPermissions } : item,
              ),
            );
            setServerPageEmployees((prev) =>
              prev
                ? prev.map((item) =>
                    item.id === id ? { ...item, customModules, customPermissions } : item,
                  )
                : prev,
            );
            onRefresh?.();
          }}
          onToast={(toast) => showToast({ ...toast, module: 'employees' })}
          onOpenGlobal={() => setGlobalAccessOpen(true)}
        />,
        document.body,
      )}
      {typeof document !== 'undefined' && globalAccessOpen && createPortal(
        <GlobalAccessModal
          isOpen={globalAccessOpen}
          onClose={() => setGlobalAccessOpen(false)}
          onUpdated={() => {
            clearApiCache('/users');
            void loadLiveEmployees();
            onRefresh?.();
          }}
          onToast={(toast) => showToast({ ...toast, module: 'employees' })}
        />,
        document.body,
      )}

      <ConfirmDialog
        isOpen={Boolean(appClockConfirmEmp)}
        title={
          Boolean((appClockConfirmEmp as any)?.appClockEnabled)
            ? 'Turn Off App Clock Permission'
            : 'Turn On App Clock Permission'
        }
        message={
          appClockConfirmEmp
            ? `Are you sure you want to ${
                Boolean((appClockConfirmEmp as any)?.appClockEnabled) ? 'disable' : 'enable'
              } mobile App Clock permission for ${appClockConfirmEmp.firstName} ${appClockConfirmEmp.lastName}?`
            : ''
        }
        confirmLabel={
          Boolean((appClockConfirmEmp as any)?.appClockEnabled) ? 'Turn Off' : 'Turn On'
        }
        variant={Boolean((appClockConfirmEmp as any)?.appClockEnabled) ? 'danger' : 'primary'}
        busy={Boolean(appClockLoadingId)}
        onCancel={() => setAppClockConfirmEmp(null)}
        onConfirm={confirmToggleEmployeeAppClock}
      />
    </div>
  );
};
