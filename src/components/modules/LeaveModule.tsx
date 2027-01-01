'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import {
  Plus,
  Upload,
  Download,
  Filter,
  Calendar,
  User,
  Users,
  List,
  Search,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Check,
  X,
  Clock,
  Shield,
  ShieldCheck,
  CalendarOff,
  CheckCircle2,
  XCircle,
  AlertCircle,
  FileText,
  Sparkles,
  Edit2,
  Trash2,
  Loader2,
  Sun,
  RotateCcw,
  Eye,
  ArrowLeft,
  CalendarDays,
  Coins,
  Gift,
  HeartPulse,
  Stethoscope,
  Umbrella,
  History,
} from 'lucide-react';
import { LeaveRequest } from '../../types/hrms';
import { api } from '../../lib/api';
import { getSharpAvatarUrl } from '../../lib/imageUtils';
import { exportAutoFitExcel } from '../../lib/excelExport';
import { ThemedSelect } from '../common/ThemedControls';
import {
  fetchLeaveQuotaData,
  resolveLeaveQuotaSummary,
  calculateEmployeeLeaveBalances,
  RawLeaveQuotaPayload,
} from '../../lib/leaveQuotaUtils';
import { useSocket } from '../../context/SocketContext';
import { useAuth } from '../../context/AuthContext';
import { canApplyOwnLeave, canApproveRejectLeave, canManageLeaveTypes } from '../../lib/rolePermissions';
import { useCompanyLive } from '../../lib/useCompanyLive';
import { ExpandableSearchButton } from '../common/ExpandableSearchButton';

interface LeaveModuleProps {
  leaves: LeaveRequest[];
  leaveTypes?: Array<{ id: string; name: string; daysPerYear?: number; daysAllowed?: number; preDays?: number | null; postDays?: number | null; code?: string; color?: string; isPaid?: boolean; usedDays?: number; remainingDays?: number }>;
  onOpenApplyModal: (leaveType?: string) => void;
  onRefresh: () => void;
  portalMode?: 'employee' | 'admin';
  loading?: boolean;
}

const getLeaveCardStyle = (name: string) => {
  const n = (name || '').toLowerCase();
  if (n.includes('casual')) {
    return {
      card: 'bg-[#F2FBF5] border-[#D5EEE0]',
      iconBox: 'border border-[#A7DFBE] text-[#086B43]',
      badge: 'bg-[#D7F3E2] text-[#086B43]',
      badgeLabel: 'CASUAL',
      track: 'bg-[#DCF2E4]',
      bar: 'bg-[#086B43]',
      Icon: Umbrella,
    };
  }
  if (n.includes('paid') || n.includes('privilege')) {
    return {
      card: 'bg-[#F3F8FE] border-[#D6E6FB]',
      iconBox: 'border border-[#BFD9FC] text-[#1D63B8]',
      badge: 'bg-[#E2EEFD] text-[#1E40AF]',
      badgeLabel: 'EARNED',
      track: 'bg-[#DDEAFE]',
      bar: 'bg-[#2563EB]',
      Icon: CalendarDays,
    };
  }
  if (n.includes('earned')) {
    return {
      card: 'bg-[#FFF9F0] border-[#FADDB9]',
      iconBox: 'border border-[#F6CFA0] text-[#C26D15]',
      badge: 'bg-[#FCE6CA] text-[#9A3412]',
      badgeLabel: 'EARNED',
      track: 'bg-[#FDE6CC]',
      bar: 'bg-[#EA580C]',
      Icon: Gift,
    };
  }
  if (n.includes('sick') || n.includes('medical')) {
    return {
      card: 'bg-[#F8F5FE] border-[#E5DBFC]',
      iconBox: 'border border-[#D5C2FA] text-[#6D28D9]',
      badge: 'bg-[#EDE5FD] text-[#5B21B6]',
      badgeLabel: 'MEDICAL',
      track: 'bg-[#E8DFFE]',
      bar: 'bg-[#7C3AED]',
      Icon: Stethoscope,
    };
  }
  return {
    card: 'bg-[#F3F9F6] border-[#CEE4D8]',
    iconBox: 'border border-[#B3D9C4] text-[#086B43]',
    badge: 'bg-[#D8EDE1] text-[#086B43]',
    badgeLabel: 'LEAVE',
    track: 'bg-[#DCECE3]',
    bar: 'bg-[#086B43]',
    Icon: CalendarDays,
  };
};

const formatLeaveDate = (dateStr?: string): string => {
  if (!dateStr) return '--';
  const match = String(dateStr).match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return dateStr;
  return `${match[3]}-${match[2]}-${match[1]}`;
};

const HoverFilterDropdown: React.FC<{
  value: string;
  onChange: (value: string) => void;
  defaultLabel: string;
  options: Array<{ value: string; label: string }>;
  ariaLabel: string;
  buttonClassName?: string;
}> = ({ value, onChange, defaultLabel, options, ariaLabel, buttonClassName = 'h-8 rounded-[12px]' }) => {
  const [open, setOpen] = useState(false);
  const selectedLabel = options.find((o) => o.value === value)?.label || defaultLabel;

  return (
    <div
      className="relative inline-block shrink-0"
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
    >
      <button
        type="button"
        aria-label={ariaLabel}
        onClick={() => setOpen((prev) => !prev)}
        className={`inline-flex items-center justify-between gap-2 px-3 border bg-white text-xs font-semibold shadow-2xs transition-colors cursor-pointer whitespace-nowrap ${
          open || value
            ? 'border-[#166534]/50 bg-[#F4FAF6] text-[#166534]'
            : 'border-[#E2EAE5] text-[#111827] hover:bg-slate-50'
        } ${buttonClassName}`}
      >
        <span>{selectedLabel}</span>
        <ChevronDown
          className={`w-3.5 h-3.5 text-[#166534] transition-transform duration-150 ${open ? 'rotate-180' : ''}`}
        />
      </button>

      {open && (
        <div className="absolute right-0 top-full pt-1 z-50 min-w-[140px]">
          <div className="rounded-xl border border-[#DCE6E0] bg-white p-1 shadow-lg max-h-[260px] overflow-y-auto [scrollbar-width:thin] animate-in fade-in slide-in-from-top-1 zoom-in-95 duration-150 origin-top-right">
            {[{ value: '', label: defaultLabel }, ...options].map((opt) => {
              const active = value === opt.value;
              return (
                <button
                  key={opt.value || 'all'}
                  type="button"
                  onClick={() => {
                    onChange(opt.value);
                    setOpen(false);
                  }}
                  className={`w-full px-2.5 py-1.5 rounded-lg text-left text-xs font-semibold flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                    active ? 'bg-[#E8F7ED] text-[#166534]' : 'text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <span>{opt.label}</span>
                  {active && <Check className="w-3.5 h-3.5 text-[#166534] shrink-0" />}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};

const getLeaveDayDetails = (leave: LeaveRequest): Array<{ date: string; label: string; isHalf: boolean }> => {
  if (Array.isArray(leave.days) && leave.days.length > 0) {
    return leave.days.map((d) => {
      const portion = d.portion || 'Full Day';
      const pLower = portion.toLowerCase();
      const isHalf = pLower.includes('half') || pLower.includes('first') || pLower.includes('second');
      return {
        date: formatLeaveDate(d.date),
        label: portion,
        isHalf,
      };
    });
  }
  if (Array.isArray(leave.dayBreakdown) && leave.dayBreakdown.length > 0) {
    return leave.dayBreakdown.map((d) => {
      const isHalf = d.session !== 'FULL_DAY';
      const label =
        d.session === 'FIRST_HALF'
          ? 'First Half'
          : d.session === 'SECOND_HALF'
            ? 'Second Half'
            : 'Full Day';
      return {
        date: formatLeaveDate(d.date),
        label,
        isHalf,
      };
    });
  }
  const items: Array<{ date: string; label: string; isHalf: boolean }> = [];
  if (leave.startDate) {
    const [sy, sm, sd] = String(leave.startDate).split('-').map(Number);
    const [ey, em, ed] = String(leave.endDate || leave.startDate).split('-').map(Number);
    if (sy && sm && sd && ey && em && ed) {
      const cur = new Date(sy, sm - 1, sd);
      const end = new Date(ey, em - 1, ed);
      let guard = 0;
      while (cur <= end && guard < 60) {
        const yyyy = cur.getFullYear();
        const mm = String(cur.getMonth() + 1).padStart(2, '0');
        const dd = String(cur.getDate()).padStart(2, '0');
        const isSingleHalf = Boolean(leave.isHalfDay && leave.startDate === leave.endDate);
        items.push({
          date: `${dd}-${mm}-${yyyy}`,
          label: isSingleHalf
            ? leave.halfDaySession === 'SECOND_HALF'
              ? 'Second Half'
              : 'First Half'
            : 'Full Day',
          isHalf: isSingleHalf,
        });
        cur.setDate(cur.getDate() + 1);
        guard += 1;
      }
    }
  }
  return items;
};

export const LeaveModule: React.FC<LeaveModuleProps> = ({
  leaves,
  leaveTypes: initialLeaveTypes,
  onOpenApplyModal,
  onRefresh,
  portalMode = 'admin',
  loading = false,
}) => {
  const { user } = useAuth();
  const { showToast, emitLeaveStatusUpdated } = useSocket();

  const [duration, setDuration] = useState('');
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(search), 300);
    return () => clearTimeout(timer);
  }, [search]);
  const [statusFilter, setStatusFilter] = useState<'All' | 'Pending' | 'Approved' | 'Rejected' | 'Cancelled'>('All');
  const [statusDropdownOpen, setStatusDropdownOpen] = useState(false);
  const statusDropdownRef = React.useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!statusDropdownOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (statusDropdownRef.current && !statusDropdownRef.current.contains(e.target as Node)) {
        setStatusDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [statusDropdownOpen]);
  const currentYearNum = new Date().getFullYear();
  const [selectedYear, setSelectedYear] = useState<string>('');
  const [selectedMonth, setSelectedMonth] = useState<string>('');
  const yearOptions = useMemo(() => [currentYearNum + 1, currentYearNum, currentYearNum - 1, currentYearNum - 2, currentYearNum - 3], [currentYearNum]);
  const monthOptions = useMemo(
    () => [
      { value: '1', label: 'January' },
      { value: '2', label: 'February' },
      { value: '3', label: 'March' },
      { value: '4', label: 'April' },
      { value: '5', label: 'May' },
      { value: '6', label: 'June' },
      { value: '7', label: 'July' },
      { value: '8', label: 'August' },
      { value: '9', label: 'September' },
      { value: '10', label: 'October' },
      { value: '11', label: 'November' },
      { value: '12', label: 'December' },
    ],
    [],
  );
  const [selectedRows, setSelectedRows] = useState<string[]>([]);
  const [processingId, setProcessingId] = useState<string | null>(null);
  const [viewingLeave, setViewingLeave] = useState<LeaveRequest | null>(null);
  const [fetchedLeaves, setFetchedLeaves] = useState<LeaveRequest[] | null>(null);
  const [leavesListLoading, setLeavesListLoading] = useState<boolean>(false);
  const [showConfiguredTypes, setShowConfiguredTypes] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(10);
  const [pageSizeMenuOpen, setPageSizeMenuOpen] = useState(false);
  const [serverPageLeaves, setServerPageLeaves] = useState<LeaveRequest[] | null>(null);
  const [serverTotal, setServerTotal] = useState<number | null>(null);
  const [serverTotalPages, setServerTotalPages] = useState<number | null>(null);

  // Role permissions check (Admin & HR / custom-granted users)
  const isAdminOrHr = canManageLeaveTypes(user);
  const canManageLeaves = canApproveRejectLeave(user);
  const canApplyLeave = canApplyOwnLeave(user);
  const adminHasNoLeave = ['ADMIN', 'SUPER_ADMIN', 'COMPANY_ADMIN', 'ORG_ADMIN'].includes(String(user?.role || '').toUpperCase());

  const loadLeavesFromApi = React.useCallback(async () => {
    setLeavesListLoading(true);
    try {
      const searchVal = debouncedSearch.trim() || undefined;
      const effectiveYear = selectedYear || undefined;
      const res = await api.listLeavesPaginated({
        page: currentPage,
        limit: itemsPerPage,
        status: statusFilter !== 'All' ? statusFilter : undefined,
        year: effectiveYear,
        month: selectedMonth || undefined,
        search: searchVal,
      });
      const rows = Array.isArray(res.leaves) ? res.leaves : [];
      setServerPageLeaves(rows);
      setServerTotal(res.total);
      setServerTotalPages(res.totalPages);
      setFetchedLeaves(rows);
      if (Array.isArray(res.balance?.data)) {
        setLeaveTypesList(res.balance.data);
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('hrms_leave_balance_synced', { detail: res.balance.data }));
        }
      }
    } catch {
      setServerPageLeaves(null);
    } finally {
      setLeavesListLoading(false);
    }
  }, [currentPage, itemsPerPage, statusFilter, debouncedSearch, selectedYear, selectedMonth, portalMode, currentYearNum]);

  useEffect(() => {
    void loadLeavesFromApi();
  }, [loadLeavesFromApi]);

  // Real-time socket sync: refresh immediately on leave or user access events
  useEffect(() => {
    const handleUpdate = () => {
      void loadLeavesFromApi();
      onRefresh();
    };
    window.addEventListener('hrms_leaves_updated', handleUpdate);
    return () => window.removeEventListener('hrms_leaves_updated', handleUpdate);
  }, [loadLeavesFromApi, onRefresh]);

  useCompanyLive(['employees', 'leaves'], () => {
    void loadLeavesFromApi();
    onRefresh();
  });

  useEffect(() => {
    if (!viewingLeave) return;
    const source = fetchedLeaves ?? leaves;
    const updated = source.find((l) => l.id === viewingLeave.id);
    if (updated) setViewingLeave(updated);
  }, [fetchedLeaves, leaves, viewingLeave]);

  useEffect(() => {
    if (viewingLeave) {
      window.dispatchEvent(
        new CustomEvent('hrms_header_subroute', {
          detail: {
            title: 'Leave Details',
            onBack: () => setViewingLeave(null),
          },
        })
      );
    } else {
      window.dispatchEvent(new CustomEvent('hrms_header_subroute', { detail: null }));
    }
  }, [viewingLeave]);

  useEffect(() => {
    const onModuleHome = (e: Event) => {
      const detail = (e as CustomEvent<{ module?: string }>).detail;
      if (!detail?.module || detail.module === 'leave') {
        setViewingLeave(null);
      }
    };
    window.addEventListener('hrms_module_home', onModuleHome);
    return () => window.removeEventListener('hrms_module_home', onModuleHome);
  }, []);

  const [brokenAvatarUrls, setBrokenAvatarUrls] = useState<Record<string, boolean>>({});

  const getLeaveAvatar = (leave: LeaveRequest): string | undefined => {
    const anyLeave = leave as any;
    let raw: string | undefined =
      anyLeave.avatarUrl ||
      anyLeave.employeeAvatar ||
      anyLeave.employee?.avatarUrl ||
      anyLeave.user?.avatarUrl;
    if (!raw && user?.avatarUrl && myId && (leave.employeeId === myId || anyLeave.userId === myId)) {
      raw = user.avatarUrl;
    }
    if (!raw) return undefined;
    const sharp = getSharpAvatarUrl(raw, 96);
    if (!sharp || brokenAvatarUrls[sharp]) return undefined;
    return sharp;
  };

  useEffect(() => {
    setCurrentPage(1);
  }, [search, statusFilter, selectedYear, selectedMonth]);

  // Approval modal state
  const [approvingLeave, setApprovingLeave] = useState<LeaveRequest | null>(null);
  const [approvalRemarks, setApprovalRemarks] = useState('');

  // Rejection modal / prompt state
  const [rejectingLeave, setRejectingLeave] = useState<LeaveRequest | null>(null);
  const [rejectionReason, setRejectionReason] = useState('');
  const [cancellingLeave, setCancellingLeave] = useState<LeaveRequest | null>(null);
  const [cancelReason, setCancelReason] = useState('');

  // Leave Types Modal State (Admin, HR, Employee, Manager)
  const [isLeaveTypesModalOpen, setIsLeaveTypesModalOpen] = useState(false);
  const [leaveTypesList, setLeaveTypesList] = useState<Array<{ id: string; name: string; daysPerYear?: number; daysAllowed?: number; preDays?: number | null; postDays?: number | null; code?: string; color?: string; isPaid?: boolean; usedDays?: number; remainingDays?: number }>>(initialLeaveTypes || []);
  const [leaveTypesLoading, setLeaveTypesLoading] = useState(false);
  const [newLeaveTypeName, setNewLeaveTypeName] = useState('');
  const [newLeaveTypeDays, setNewLeaveTypeDays] = useState<string>('12');
  const [newLeaveTypePreDays, setNewLeaveTypePreDays] = useState<string>('');
  const [newLeaveTypePostDays, setNewLeaveTypePostDays] = useState<string>('');
  const [editingLeaveTypeId, setEditingLeaveTypeId] = useState<string | null>(null);
  const [editingLeaveTypeName, setEditingLeaveTypeName] = useState('');
  const [editingLeaveTypeDays, setEditingLeaveTypeDays] = useState<string>('12');
  const [editingLeaveTypePreDays, setEditingLeaveTypePreDays] = useState<string>('');
  const [editingLeaveTypePostDays, setEditingLeaveTypePostDays] = useState<string>('');
  const [isSubmittingLeaveType, setIsSubmittingLeaveType] = useState(false);
  const [deletingLeaveTypeId, setDeletingLeaveTypeId] = useState<string | null>(null);
  const [deletingLeaveTypeTarget, setDeletingLeaveTypeTarget] = useState<{ id: string; name?: string; rawLt?: any } | null>(null);

  useEffect(() => {
    if (Array.isArray(initialLeaveTypes) && initialLeaveTypes.length > 0) {
      setLeaveTypesList(initialLeaveTypes);
    }
  }, [initialLeaveTypes]);

  const initialLeaveTypesRef = React.useRef(initialLeaveTypes);
  initialLeaveTypesRef.current = initialLeaveTypes;
  const showToastRef = React.useRef(showToast);
  showToastRef.current = showToast;
  const isAdminOrHrRef = React.useRef(isAdminOrHr);
  isAdminOrHrRef.current = isAdminOrHr;

  const loadLeaveTypes = React.useCallback(async () => {
    setLeaveTypesLoading(true);
    try {
      const list = await api.listLeaveTypes();
      if (Array.isArray(list) && list.length > 0) {
        setLeaveTypesList(list);
      } else if (Array.isArray(initialLeaveTypesRef.current) && initialLeaveTypesRef.current.length > 0) {
        setLeaveTypesList(initialLeaveTypesRef.current);
      } else {
        setLeaveTypesList([]);
      }
    } catch (err: any) {
      if (isAdminOrHrRef.current) {
        showToastRef.current({ type: 'error', title: 'Failed to load leave types', message: err.message || 'Error' });
      }
    } finally {
      setLeaveTypesLoading(false);
    }
  }, []);

  // Leave types for Employee balance cards are populated from GET /apply-leave (balance.data);
  // GET /leave-types is only called when Admin/HR explicitly opens Edit Leave -> Configured Types.

  useEffect(() => {
    const handleOpenAddLeaveType = () => {
      setShowConfiguredTypes(false);
      setIsLeaveTypesModalOpen(true);
    };
    window.addEventListener('hrms_open_add_leave_type_modal', handleOpenAddLeaveType);
    return () => window.removeEventListener('hrms_open_add_leave_type_modal', handleOpenAddLeaveType);
  }, []);

  useEffect(() => {
    if (!isLeaveTypesModalOpen) {
      setShowConfiguredTypes(false);
    }
  }, [isLeaveTypesModalOpen]);

  useEffect(() => {
    if (!isLeaveTypesModalOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsLeaveTypesModalOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isLeaveTypesModalOpen]);

  const handleCreateLeaveType = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmittingLeaveType) return;
    if (!isAdminOrHr) {
      showToast({ type: 'error', title: 'Unauthorized', message: 'Only Admin and HR can configure leave types.' });
      return;
    }
    const nameToAdd = newLeaveTypeName.trim();
    if (!nameToAdd) {
      showToast({ type: 'warning', title: 'Name Required', message: 'Please enter a leave type name.' });
      return;
    }
    const parsedDays = Number(newLeaveTypeDays);
    if (newLeaveTypeDays === '' || !Number.isFinite(parsedDays) || parsedDays < 0 || parsedDays > 366) {
      showToast({ type: 'warning', title: 'Invalid Days', message: 'Days per year must be a number between 0 and 366.' });
      return;
    }
    const parsedPreDays = newLeaveTypePreDays.trim() === '' ? null : Number(newLeaveTypePreDays);
    if (parsedPreDays !== null && (!Number.isInteger(parsedPreDays) || parsedPreDays < 0 || parsedPreDays > 366)) {
      showToast({ type: 'warning', title: 'Invalid Pre Days', message: 'Pre days must be a whole number between 0 and 366.' });
      return;
    }
    const parsedPostDays = newLeaveTypePostDays.trim() === '' ? null : Number(newLeaveTypePostDays);
    if (parsedPostDays !== null && (!Number.isInteger(parsedPostDays) || parsedPostDays < 0 || parsedPostDays > 366)) {
      showToast({ type: 'warning', title: 'Invalid Post Days', message: 'Post days must be a whole number between 0 and 366.' });
      return;
    }

    setIsSubmittingLeaveType(true);
    try {
      const payload: { name: string; daysPerYear: number; preDays?: number | null; postDays?: number | null } = {
        name: nameToAdd,
        daysPerYear: parsedDays,
      };
      if (parsedPreDays !== null) payload.preDays = parsedPreDays;
      if (parsedPostDays !== null) payload.postDays = parsedPostDays;

      const created = await api.createLeaveType(payload);
      showToast({
        type: 'success',
        title: 'Leave Type Created',
        message: `"${created?.name || nameToAdd}" (${parsedDays} days/year) created successfully.`,
      });
      setNewLeaveTypeName('');
      setNewLeaveTypeDays('12');
      setNewLeaveTypePreDays('');
      setNewLeaveTypePostDays('');
      await loadLeaveTypes();
      if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('hrms_leave_types_updated'));
    } catch (err: any) {
      showToast({ type: 'error', title: 'Creation Failed', message: err.message || 'Could not create leave type' });
    } finally {
      setIsSubmittingLeaveType(false);
    }
  };

  const handleUpdateLeaveType = async (id: string) => {
    if (isSubmittingLeaveType) return;
    if (!isAdminOrHr) {
      showToast({ type: 'error', title: 'Unauthorized', message: 'Only Admin and HR can update leave types.' });
      return;
    }
    const nameToUpdate = editingLeaveTypeName.trim();
    if (!nameToUpdate) {
      showToast({ type: 'warning', title: 'Name Required', message: 'Please enter a valid leave type name.' });
      return;
    }
    const parsedDays = Number(editingLeaveTypeDays);
    if (editingLeaveTypeDays === '' || !Number.isFinite(parsedDays) || parsedDays < 0 || parsedDays > 366) {
      showToast({ type: 'warning', title: 'Invalid Days', message: 'Days per year must be a number between 0 and 366.' });
      return;
    }
    const parsedPreDays = editingLeaveTypePreDays.trim() === '' ? null : Number(editingLeaveTypePreDays);
    if (parsedPreDays !== null && (!Number.isInteger(parsedPreDays) || parsedPreDays < 0 || parsedPreDays > 366)) {
      showToast({ type: 'warning', title: 'Invalid Pre Days', message: 'Pre days must be a whole number between 0 and 366.' });
      return;
    }
    const parsedPostDays = editingLeaveTypePostDays.trim() === '' ? null : Number(editingLeaveTypePostDays);
    if (parsedPostDays !== null && (!Number.isInteger(parsedPostDays) || parsedPostDays < 0 || parsedPostDays > 366)) {
      showToast({ type: 'warning', title: 'Invalid Post Days', message: 'Post days must be a whole number between 0 and 366.' });
      return;
    }

    setIsSubmittingLeaveType(true);
    try {
      const updated = await api.updateLeaveType(id, {
        name: nameToUpdate,
        daysPerYear: parsedDays,
        preDays: parsedPreDays,
        postDays: parsedPostDays,
      });
      showToast({
        type: 'success',
        title: 'Leave Type Updated',
        message: `"${updated?.name || nameToUpdate}" (${parsedDays} days/year) updated successfully.`,
      });
      setEditingLeaveTypeId(null);
      setEditingLeaveTypeName('');
      setEditingLeaveTypeDays('12');
      setEditingLeaveTypePreDays('');
      setEditingLeaveTypePostDays('');
      await loadLeaveTypes();
      if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('hrms_leave_types_updated'));
    } catch (err: any) {
      showToast({ type: 'error', title: 'Update Failed', message: err.message || 'Could not update leave type' });
    } finally {
      setIsSubmittingLeaveType(false);
    }
  };

  const requestDeleteLeaveType = (id: string, name?: string, rawLt?: any) => {
    if (!isAdminOrHr) {
      showToast({ type: 'error', title: 'Unauthorized', message: 'Only Admin and HR can delete leave types.' });
      return;
    }
    setDeletingLeaveTypeTarget({ id, name, rawLt });
  };

  const confirmDeleteLeaveType = async () => {
    if (!deletingLeaveTypeTarget) return;
    const { id, name, rawLt } = deletingLeaveTypeTarget;
    const nameStr = name ? ` "${name}"` : '';
    setDeletingLeaveTypeId(id);
    try {
      await api.deleteLeaveType(rawLt || id);
      showToast({ type: 'success', title: 'Leave Type Deleted', message: `Leave type${nameStr} removed successfully.` });
      setDeletingLeaveTypeTarget(null);
      await loadLeaveTypes();
      if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('hrms_leave_types_updated'));
    } catch (err: any) {
      showToast({ type: 'error', title: 'Deletion Failed', message: err.message || 'Could not delete leave type' });
    } finally {
      setDeletingLeaveTypeId(null);
    }
  };

  useEffect(() => {
    if (!rejectingLeave && !approvingLeave) return;
    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setRejectingLeave(null);
        setApprovingLeave(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = originalOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [rejectingLeave, approvingLeave]);

  const myId = user.employeeId || user.id || '';
  const myEmail = user.email?.toLowerCase() || '';
  const myCode = ((user as any).employeeCode || '').toLowerCase();
  const myName = `${user.firstName || ''} ${user.lastName || ''}`.trim().toLowerCase();

  // Live backend leave quotas configured by Admin (Settings -> Leave Quotas) & employee balances
  const [quotaData, setQuotaData] = useState<RawLeaveQuotaPayload | null>(null);
  const [quotaLoading, setQuotaLoading] = useState<boolean>(portalMode === 'employee' || canApplyLeave);
  const [quotaError, setQuotaError] = useState<string | null>(null);

  const loadQuotaData = React.useCallback(async () => {
    if (!canApplyLeave && portalMode !== 'employee') return;
    setQuotaLoading(true);
    setQuotaError(null);
    try {
      const payload = await fetchLeaveQuotaData(myId);
      setQuotaData(payload);
    } catch (err: any) {
      setQuotaError(err?.message || 'Unable to load leave quotas from server.');
    } finally {
      setQuotaLoading(false);
    }
  }, [portalMode, canApplyLeave, myId]);

  useEffect(() => {
    if (!canApplyLeave && portalMode !== 'employee') return;
    loadQuotaData();

    const handleSettingsOrLeaveSync = () => {
      loadQuotaData();
    };
    const handleCompanySync = (event: Event) => {
      const scope = String((event as CustomEvent).detail?.scope || '');
      if (scope === 'all' || scope === 'leaves' || scope === 'settings') {
        loadQuotaData();
      }
    };
    window.addEventListener('hrms_settings_updated', handleSettingsOrLeaveSync);
    window.addEventListener('hrms_leaves_updated', handleSettingsOrLeaveSync);
    window.addEventListener('hrms_company_data', handleCompanySync);
    return () => {
      window.removeEventListener('hrms_settings_updated', handleSettingsOrLeaveSync);
      window.removeEventListener('hrms_leaves_updated', handleSettingsOrLeaveSync);
      window.removeEventListener('hrms_company_data', handleCompanySync);
    };
  }, [portalMode, loadQuotaData]);

  const sourceLeaves = fetchedLeaves ?? leaves;
  const myOwnLeaves = sourceLeaves.filter((l) => {
    if (myId && l.employeeId === myId) return true;
    if (myEmail && (l as any).employeeEmail?.toLowerCase() === myEmail) return true;
    if (myCode && (l as any).employeeCode?.toLowerCase() === myCode) return true;
    if (myName && l.employeeName?.toLowerCase() === myName) return true;
    return false;
  });
  const relevantLeaves = !canManageLeaves ? myOwnLeaves : sourceLeaves;

  const pendingLeaves = relevantLeaves.filter((l) => l.status === 'Pending');
  const approvedLeaves = relevantLeaves.filter((l) => l.status === 'Approved');
  const rejectedLeaves = relevantLeaves.filter((l) => l.status === 'Rejected');
  const cancelledLeaves = relevantLeaves.filter((l) => l.status === 'Cancelled');

  // Dynamic leave quota & balance calculation strictly from Admin-configured backend quotas & leave types
  const quotaSummary = resolveLeaveQuotaSummary(
    quotaData?.settings ?? null,
    quotaData?.balances ?? null,
    myOwnLeaves,
    leaveTypesList
  );

  const empLeaveResult = useMemo(() => {
    return calculateEmployeeLeaveBalances(
      leaveTypesList,
      myOwnLeaves,
      quotaData?.settings ?? null,
      quotaData?.balances ?? null
    );
  }, [leaveTypesList, myOwnLeaves, quotaData]);

  const dynamicLeaveCards = empLeaveResult.cards;
  const TOTAL_QUOTA = empLeaveResult.totalQuota;
  const totalTaken = empLeaveResult.totalTaken;
  const totalPending = empLeaveResult.totalPending;
  const totalLeft = empLeaveResult.totalAvailable;

  const getUsagePercent = (taken: number, quota: number) =>
    quota > 0 ? Math.min(100, Math.round((taken / quota) * 100)) : 0;

  // Filter leaves according to current portal & filters
  const lq = search.trim().toLowerCase();
  const displayedLeaves = relevantLeaves.filter((l) => {
    const matchesSearch =
      !lq ||
      (l.employeeName || '').toLowerCase().includes(lq) ||
      (l.reason || '').toLowerCase().includes(lq) ||
      (l.leaveType || '').toLowerCase().includes(lq) ||
      (l.departmentName || '').toLowerCase().includes(lq);

    const matchesStatus =
      statusFilter === 'All' || (l.status || '').toLowerCase() === statusFilter.toLowerCase();

    const matchesYearMonth = (() => {
      if (!selectedYear && !selectedMonth) return true;
      const dates = Array.isArray(l.days) && l.days.length > 0
        ? l.days.map((d) => String(d.date || ''))
        : [String(l.startDate || ''), String(l.endDate || '')].filter(Boolean);
      return dates.some((ds) => {
        const m = ds.match(/^(\d{4})-(\d{2})/);
        if (!m) return false;
        const yOk = !selectedYear || m[1] === selectedYear;
        const moOk = !selectedMonth || Number(m[2]) === Number(selectedMonth);
        return yOk && moOk;
      });
    })();

    return matchesSearch && matchesStatus && matchesYearMonth;
  });

  const isBackendPaginated =
    !search.trim() && serverPageLeaves !== null && serverTotal !== null;
  const totalItemsCount = isBackendPaginated ? (serverTotal ?? displayedLeaves.length) : displayedLeaves.length;
  const totalPages = isBackendPaginated
    ? Math.max(1, serverTotalPages ?? Math.ceil(totalItemsCount / itemsPerPage))
    : Math.max(1, Math.ceil(displayedLeaves.length / itemsPerPage));
  const safeCurrentPage = Math.min(Math.max(1, currentPage), totalPages);
  const startIndex = (safeCurrentPage - 1) * itemsPerPage;
  const paginatedLeaves = isBackendPaginated
    ? serverPageLeaves.slice(0, itemsPerPage)
    : displayedLeaves.slice(startIndex, Math.min(startIndex + itemsPerPage, displayedLeaves.length));
  const endIndex = isBackendPaginated
    ? Math.min(startIndex + paginatedLeaves.length, totalItemsCount)
    : Math.min(startIndex + itemsPerPage, displayedLeaves.length);

  const canDecideLeave = (leave: LeaveRequest) => {
    if (leave.status !== 'Pending') return false;
    if (myId && leave.employeeId === myId) return false;
    if (Array.isArray(leave.approvers) && leave.approvers.length > 0) {
      const mine = myId ? leave.approvers.find((a) => a.approverId === myId) : undefined;
      return Boolean(mine && mine.status === 'Pending');
    }
    return canApproveRejectLeave(user);
  };

  const handleOpenApproveModal = (leave: LeaveRequest) => {
    setApprovingLeave(leave);
    setApprovalRemarks('');
  };

  const handleConfirmApprove = async () => {
    if (!approvingLeave) return;
    const id = approvingLeave.id;
    const empName = approvingLeave.employeeName;
    const leaveType = approvingLeave.leaveType;
    const empId = approvingLeave.employeeId;
    const note = approvalRemarks.trim() || 'Accepted. Take care.';

    setProcessingId(id);
    try {
      const res = await api.acceptLeave(id, note);
      const finalStatus: 'Approved' | 'Rejected' | 'Pending' =
        res?.finalStatus === 'Pending' || res?.leave?.status === 'Pending'
          ? 'Pending'
          : res?.finalStatus === 'Rejected' || res?.leave?.status === 'Rejected'
            ? 'Rejected'
            : 'Approved';
      showToast({
        type: finalStatus === 'Rejected' ? 'warning' : 'success',
        title:
          finalStatus === 'Pending'
            ? 'Approval Recorded'
            : finalStatus === 'Rejected'
              ? 'Leave Rejected by Majority'
              : 'Leave Approved Successfully',
        message:
          res?.message ||
          (finalStatus === 'Pending'
            ? 'Your approval is recorded. Waiting for remaining approver(s).'
            : finalStatus === 'Rejected'
              ? `${empName}'s ${leaveType} was rejected by majority vote.`
              : `${empName}'s ${leaveType} has been approved and leave balance deducted.`),
      });
      emitLeaveStatusUpdated({
        id,
        employeeId: empId,
        employeeName: empName,
        leaveType,
        status: finalStatus,
        reason: note,
      });
      setApprovingLeave(null);
      setApprovalRemarks('');
      onRefresh();
      if (typeof window !== 'undefined') {
        window.dispatchEvent(
          new CustomEvent('hrms_leaves_updated', {
            detail: { id, employeeId: empId, status: finalStatus, response: note, comments: note },
          })
        );
      }
    } catch (err: any) {
      showToast({
        type: 'error',
        title: 'Approval Failed',
        message: err.message || 'Could not approve leave. Please check server connection.',
      });
    } finally {
      setProcessingId(null);
    }
  };

  const todayKey = new Date().toLocaleDateString('en-CA');

  const handleCancelLeave = async () => {
    if (!cancellingLeave) return;
    const reason = cancelReason.trim();
    if (!reason) {
      showToast({ type: 'error', title: 'Reason required', message: 'Write why this leave is being cancelled.' });
      return;
    }
    setProcessingId(cancellingLeave.id);
    try {
      await api.cancelLeave(cancellingLeave.id, reason);
      showToast({
        type: 'success',
        title: 'Leave cancelled',
        message: `${cancellingLeave.leaveType} from ${cancellingLeave.startDate} to ${cancellingLeave.endDate} was cancelled.`,
      });
      setCancellingLeave(null);
      setCancelReason('');
      onRefresh();
    } catch (err: any) {
      showToast({
        type: 'error',
        title: 'Cancel failed',
        message: err.message || 'Could not cancel leave.',
      });
    } finally {
      setProcessingId(null);
    }
  };

  const handleOpenRejectModal = (leave: LeaveRequest) => {
    setRejectingLeave(leave);
    setRejectionReason('');
  };

  const handleConfirmReject = async () => {
    if (!rejectingLeave) return;
    const leaveId = rejectingLeave.id;
    const empName = rejectingLeave.employeeName;
    const empId = rejectingLeave.employeeId;
    const note = rejectionReason.trim() || 'Rejected.';

    setProcessingId(leaveId);
    try {
      const res = await api.rejectLeave(leaveId, note);
      const finalStatus: 'Rejected' | 'Approved' | 'Pending' =
        res?.finalStatus === 'Pending' || res?.leave?.status === 'Pending'
          ? 'Pending'
          : res?.finalStatus === 'Approved' || res?.leave?.status === 'Approved'
            ? 'Approved'
            : 'Rejected';
      showToast({
        type: finalStatus === 'Approved' ? 'success' : 'warning',
        title:
          finalStatus === 'Pending'
            ? 'Rejection Vote Recorded'
            : finalStatus === 'Approved'
              ? 'Leave Approved by Majority'
              : 'Leave Request Rejected',
        message:
          res?.message ||
          `${empName}'s leave application was rejected with note: "${note}"`,
      });
      emitLeaveStatusUpdated({
        id: leaveId,
        employeeId: empId,
        employeeName: empName,
        status: finalStatus,
        reason: note,
      });
      setRejectingLeave(null);
      setRejectionReason('');
      onRefresh();
      if (typeof window !== 'undefined') {
        window.dispatchEvent(
          new CustomEvent('hrms_leaves_updated', {
            detail: { id: leaveId, employeeId: empId, status: finalStatus, response: note, comments: note },
          })
        );
      }
    } catch (err: any) {
      showToast({
        type: 'error',
        title: 'Rejection Failed',
        message: err.message || 'Could not reject leave.',
      });
    } finally {
      setProcessingId(null);
    }
  };

  const exportCSV = () => {
    void api
      .exportLeavesCsv({
        ...(selectedYear ? { year: selectedYear } : {}),
        ...(selectedMonth ? { month: selectedMonth } : {}),
        ...(statusFilter !== 'All' ? { status: statusFilter } : {}),
      })
      .catch((err) => {
        showToast({
          type: 'error',
          title: 'Export Failed',
          message: err instanceof Error ? err.message : 'Unable to download leaves export.',
        });
      });
  };

  const isEmployeePortalView = !canManageLeaves;

  useEffect(() => {
    if (!pageSizeMenuOpen) return;
    const close = () => setPageSizeMenuOpen(false);
    document.addEventListener('click', close);
    return () => document.removeEventListener('click', close);
  }, [pageSizeMenuOpen]);

  return (
    <div
      className={`${
        !viewingLeave
          ? 'h-[calc(100dvh-136px)] lg:h-[calc(100dvh-64px)] overflow-hidden'
          : 'min-h-[calc(100dvh-64px)]'
      } w-full bg-white flex flex-col select-none`}
    >
      {viewingLeave ? (
        (() => {
          const dayDetails = getLeaveDayDetails(viewingLeave);
          const avatarUrl = getLeaveAvatar(viewingLeave);
          const isProcessing = processingId === viewingLeave.id;
          return (
            <div className="p-4 sm:p-6 space-y-4 w-full animate-in fade-in">
              {/* Top Back Bar */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => setViewingLeave(null)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-semibold text-xs shadow-2xs transition cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Back to Leave List</span>
                </button>
              </div>

              {/* Main Leave Summary Card */}
              <div className="bg-white border border-slate-200 rounded-2xl shadow-2xs p-5 space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-100">
                  <div className="flex items-center gap-3">
                    <div className="w-11 h-11 rounded-full bg-slate-100 flex items-center justify-center text-sm font-bold text-slate-700 ring-1 ring-slate-200 shrink-0 overflow-hidden">
                      {avatarUrl ? (
                        <img
                          src={avatarUrl}
                          alt={viewingLeave.employeeName || 'Employee'}
                          onError={() => setBrokenAvatarUrls((prev) => ({ ...prev, [avatarUrl]: true }))}
                          className="w-full h-full object-cover object-top"
                        />
                      ) : (
                        viewingLeave.employeeName?.[0] || 'E'
                      )}
                    </div>
                    <div>
                      <h3 className="text-base font-bold text-slate-900">{viewingLeave.employeeName}</h3>
                      <p className="text-xs text-slate-500">{viewingLeave.departmentName || 'General'}</p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full border text-xs font-bold ${viewingLeave.status === 'Approved'
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        : viewingLeave.status === 'Pending'
                          ? 'bg-amber-50 text-amber-700 border-amber-200'
                          : viewingLeave.status === 'Cancelled'
                            ? 'bg-slate-100 text-slate-600 border-slate-200'
                            : 'bg-rose-50 text-rose-700 border-rose-200'
                        }`}
                    >
                      {viewingLeave.status === 'Approved' && <Check className="w-3.5 h-3.5 stroke-[2.5]" />}
                      {viewingLeave.status === 'Pending' && <Clock className="w-3.5 h-3.5 stroke-[2]" />}
                      {viewingLeave.status === 'Rejected' && <X className="w-3.5 h-3.5 stroke-[2.5]" />}
                      <span>{viewingLeave.status}</span>
                    </span>
                    {myId && viewingLeave.employeeId === myId &&
                      (viewingLeave.status === 'Pending' || viewingLeave.status === 'Approved') &&
                      viewingLeave.endDate >= todayKey && (
                        <button
                          type="button"
                          onClick={() => {
                            setCancellingLeave(viewingLeave);
                            setCancelReason('');
                          }}
                          disabled={isProcessing}
                          className="px-2.5 py-1 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 font-bold text-xs transition cursor-pointer disabled:opacity-50"
                        >
                          {isProcessing ? 'Cancelling...' : 'Cancel Leave'}
                        </button>
                      )}
                    {canDecideLeave(viewingLeave) && (
                      <>
                        <button
                          type="button"
                          onClick={() => handleOpenApproveModal(viewingLeave)}
                          disabled={isProcessing}
                          className="px-2.5 py-1 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center gap-1.5 shadow-xs transition cursor-pointer disabled:opacity-50"
                        >
                          <Check className="w-3.5 h-3.5 stroke-[2.5]" />
                          <span>Approve</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleOpenRejectModal(viewingLeave)}
                          disabled={isProcessing}
                          className="px-2.5 py-1 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 font-bold text-xs flex items-center gap-1.5 transition cursor-pointer disabled:opacity-50"
                        >
                          <X className="w-3.5 h-3.5 stroke-[2.5]" />
                          <span>Reject</span>
                        </button>
                      </>
                    )}
                  </div>
                </div>

                {/* Key Metadata Grid */}
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-4">
                  <div>
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 block">Leave Type</span>
                    <span className="text-sm font-semibold text-slate-800 mt-0.5 block">{viewingLeave.leaveType}</span>
                  </div>
                  <div>
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 block">Start Date</span>
                    <span className="text-sm font-semibold text-slate-800 mt-0.5 block">{formatLeaveDate(viewingLeave.startDate)}</span>
                  </div>
                  <div>
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 block">End Date</span>
                    <span className="text-sm font-semibold text-slate-800 mt-0.5 block">{formatLeaveDate(viewingLeave.endDate)}</span>
                  </div>
                  <div>
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 block">Total Days</span>
                    <span className="text-sm font-semibold text-slate-800 mt-0.5 block">
                      {viewingLeave.daysCount} {viewingLeave.daysCount === 1 ? 'Day' : 'Days'}
                    </span>
                  </div>
                  <div>
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 block">Applied Date</span>
                    <span className="text-sm font-semibold text-slate-800 mt-0.5 block">{formatLeaveDate(viewingLeave.appliedDate)}</span>
                  </div>
                </div>

                {/* Reason Section */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-slate-100">
                  <div className="p-4 rounded-xl bg-slate-50/80 border border-slate-200/80 space-y-1">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 block">
                      Employee Leave Reason
                    </span>
                    <p className="text-xs sm:text-sm text-slate-800 leading-relaxed">
                      {viewingLeave.reason || 'No reason provided.'}
                    </p>
                  </div>

                  <div className="p-4 rounded-xl bg-slate-50/80 border border-slate-200/80 space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 block">
                        Admin / Review Reason
                      </span>
                      {viewingLeave.reviewedByName && (
                        <span className="text-[11px] font-semibold text-slate-700">
                          {viewingLeave.status === 'Rejected' ? 'Rejected' : 'Approved'} by{' '}
                          <span className="text-slate-900">{viewingLeave.reviewedByName}</span>
                          {viewingLeave.reviewedByRole ? (
                            <span className="text-emerald-700">
                              {' '}
                              (
                              {viewingLeave.reviewedByRole === 'TEAM_LEADER' || viewingLeave.reviewedByRole === 'SUPERVISOR'
                                ? 'Team Leader'
                                : viewingLeave.reviewedByRole === 'ADMIN'
                                  ? 'Admin'
                                  : viewingLeave.reviewedByRole}
                              )
                            </span>
                          ) : null}
                        </span>
                      )}
                    </div>
                    {Array.isArray(viewingLeave.approvers) && viewingLeave.approvers.length > 0 ? (
                      <div className="space-y-1.5 pt-1">
                        <span className="text-[11px] font-semibold text-slate-500 block">
                          Assigned Approvers (
                          {viewingLeave.approvers.filter((a) => a.status === 'Approved').length} Approved ·{' '}
                          {viewingLeave.approvers.filter((a) => a.status === 'Rejected').length} Rejected ·{' '}
                          {viewingLeave.approvers.filter((a) => a.status === 'Pending').length} Pending)
                        </span>
                        <div className="space-y-1">
                          {viewingLeave.approvers.map((ap) => {
                            const roleLabel =
                              ap.approverRole === 'TEAM_LEADER' || ap.approverRole === 'SUPERVISOR'
                                ? 'Team Leader'
                                : ap.approverRole === 'ADMIN'
                                  ? 'Admin'
                                  : ap.approverRole || '';
                            const pillClass =
                              ap.status === 'Approved'
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                : ap.status === 'Rejected'
                                  ? 'bg-rose-50 text-rose-700 border-rose-200'
                                  : 'bg-amber-50 text-amber-700 border-amber-200';
                            return (
                              <div
                                key={ap.approverId}
                                className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-white border border-slate-200/80 text-[11px]"
                              >
                                <span className="font-semibold text-slate-800">
                                  {ap.approverName || 'Approver'}
                                  {roleLabel ? <span className="text-slate-500 font-normal"> ({roleLabel})</span> : null}
                                </span>
                                <span className={`px-2 py-0.5 rounded-full border text-[10px] font-bold ${pillClass}`}>
                                  {ap.status}
                                </span>
                                {ap.response && (
                                  <span className="w-full text-[11px] text-slate-600">{ap.response}</span>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    ) : viewingLeave.assignedToName ? (
                      <p className="text-[11px] text-slate-500">
                        Assigned to:{' '}
                        <span className="font-semibold text-slate-700">
                          {viewingLeave.assignedToName}
                          {viewingLeave.assignedToRole
                            ? ` (${viewingLeave.assignedToRole === 'TEAM_LEADER' || viewingLeave.assignedToRole === 'SUPERVISOR'
                              ? 'Team Leader'
                              : viewingLeave.assignedToRole === 'ADMIN'
                                ? 'Admin'
                                : viewingLeave.assignedToRole
                            })`
                            : ''}
                        </span>
                      </p>
                    ) : null}
                    <p
                      className={`text-xs sm:text-sm leading-relaxed ${viewingLeave.response || viewingLeave.comments
                        ? viewingLeave.status === 'Rejected'
                          ? 'text-rose-700 font-medium'
                          : viewingLeave.status === 'Cancelled'
                            ? 'text-slate-700 font-medium'
                            : 'text-emerald-700 font-medium'
                        : 'text-slate-400'
                        }`}
                    >
                      {viewingLeave.response || viewingLeave.comments || 'No review note added yet.'}
                    </p>
                  </div>
                </div>

                {/* Day-Wise Schedule */}
                <div className="pt-2 border-t border-slate-100 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
                      <Calendar className="w-4 h-4 text-[#2d6a4f]" />
                      <span>Day-Wise Leave Breakdown</span>
                    </span>
                    <span className="text-xs font-semibold text-slate-500">
                      {dayDetails.length} {dayDetails.length === 1 ? 'Day' : 'Days'}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 gap-2.5">
                    {dayDetails.map((d, idx) => (
                      <div
                        key={`detail-day-${idx}`}
                        className="px-3 py-2.5 rounded-xl bg-slate-50/70 border border-slate-200/90 flex flex-col gap-0.5"
                      >
                        <span className="text-xs font-bold text-slate-800">{d.date}</span>
                        <span
                          className={`text-[11px] font-semibold flex items-center gap-1 ${d.isHalf ? 'text-amber-700' : 'text-emerald-700'
                            }`}
                        >
                          {d.isHalf && <Sun className="w-3 h-3 text-amber-600 shrink-0" />}
                          <span>{d.label}</span>
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          );
        })()
      ) : (
        <>
          {/* ========================================================================= */}
          {/* PERSONAL LEAVE BALANCES (Shown for Employee, Team Leader, HR, Manager) */}
          {/* ========================================================================= */}
          {canApplyLeave && !adminHasNoLeave && (
            <div className="px-3 sm:px-3 py-1 border-b border-[#E2EAE5] bg-[#F8FBF9] space-y-3 shrink-0">
              {/* Error State */}
              {quotaError && (
                <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span className="font-semibold">{quotaError}</span>
                  </div>
                  <button
                    onClick={loadQuotaData}
                    className="px-3 py-1 rounded-lg bg-rose-100 hover:bg-rose-200 text-rose-800 font-bold text-[11px] transition cursor-pointer shrink-0"
                  >
                    Retry
                  </button>
                </div>
              )}

              {/* Empty / Unconfigured Admin Quota Notice */}
              {!quotaLoading && !quotaError && !quotaSummary.hasConfiguredQuota && dynamicLeaveCards.length === 0 && (
                <div className="p-3.5 rounded-xl bg-emerald-50/70 border border-emerald-200 text-emerald-900 text-xs flex items-center gap-2.5">
                  <AlertCircle className="w-4 h-4 text-emerald-700 shrink-0" />
                  <span>
                    No annual leave quotas have been configured by Admin yet. Once Admin adds leave quotas in{' '}
                    <strong className="font-bold">Settings &rarr; Leave Quotas</strong>, your allotted balance will appear here automatically.
                  </span>
                </div>
              )}

              {/* Dynamic Leave Balance & Consumption Cards */}
              {quotaLoading ? (
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-2 sm:gap-3">
                  {[0, 1, 2, 3].map((idx) => (
                    <div
                      key={idx}
                      className="min-h-[82px] sm:min-h-[90px] h-full p-2.5 sm:p-3 rounded-xl bg-white border border-slate-200/80 shadow-2xs flex flex-col justify-between gap-2 animate-pulse"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <div className="h-7 w-7 bg-slate-200 rounded-lg" />
                          <div className="h-3.5 w-16 bg-slate-200 rounded" />
                        </div>
                        <div className="h-4 w-12 bg-slate-200 rounded-full" />
                      </div>
                      <div className="flex items-center justify-between">
                        <div className="h-4 w-16 bg-slate-200 rounded" />
                        <div className="h-3.5 w-14 bg-slate-200 rounded" />
                      </div>
                      <div className="h-1 w-full bg-slate-200/70 rounded-full" />
                    </div>
                  ))}
                </div>
              ) : dynamicLeaveCards.length > 0 ? (
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-2 sm:gap-3">
                  {dynamicLeaveCards.map((card: any) => {
                    const visual = getLeaveCardStyle(card.name);
                    const CardIcon = visual.Icon;
                    const approvedPct =
                      card.quota > 0
                        ? getUsagePercent(card.taken, card.quota)
                        : card.taken > 0
                          ? card.pending > 0
                            ? 50
                            : 100
                          : 0;
                    const pendingPct =
                      card.pending > 0
                        ? card.quota > 0
                          ? Math.min(Math.max(0, 100 - approvedPct), Math.max(8, getUsagePercent(card.pending, card.quota)))
                          : card.taken > 0
                            ? 50
                            : 100
                        : 0;

                    return (
                      <div
                        key={card.id}
                        role="button"
                        tabIndex={0}
                        onClick={() => onOpenApplyModal(card.name)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            onOpenApplyModal(card.name);
                          }
                        }}
                        title={`Apply for ${card.name} leave`}
                        className="p-2.5 sm:p-3 rounded-xl bg-gradient-to-br from-[#ECFDF5] via-[#F2FBF6] to-white border border-[#CBEAD8] shadow-2xs hover:border-[#166534]/50 transition-colors cursor-pointer flex flex-col justify-between gap-1.5 min-w-0"
                      >
                        <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
                          <span className={`w-6 h-6 sm:w-7 sm:h-7 rounded-lg ${visual.iconBox} flex items-center justify-center shrink-0`}>
                            <CardIcon className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
                          </span>
                          <span className="text-[11px] sm:text-[13px] font-bold text-slate-900 truncate">
                            {card.name}
                          </span>
                        </div>

                        <div className="flex flex-wrap items-baseline justify-between gap-1">
                          <div className="flex items-baseline gap-0.5 sm:gap-1">
                            <span className="text-sm sm:text-base font-extrabold tracking-tight text-slate-900">{card.taken}</span>
                            <span className="text-[10px] sm:text-[11px] font-semibold text-slate-500">/ {card.quota}</span>
                            <span className="text-[9px] sm:text-[10px] font-medium text-slate-500 ml-0.5">Used</span>
                          </div>
                          <div className="flex items-center gap-1 sm:gap-1.5">
                            {card.pending > 0 && (
                              <span className="text-[9px] font-semibold text-amber-600 flex items-center gap-0.5 whitespace-nowrap">
                                <Clock className="w-2.5 h-2.5 shrink-0" />
                                <span>{card.pending} pending</span>
                              </span>
                            )}
                            <span className="text-[10px] sm:text-[11px] font-bold text-[#086B43] whitespace-nowrap">
                              {card.available} Available
                            </span>
                          </div>
                        </div>

                        <div className={`w-full ${visual.track} rounded-full h-1 overflow-hidden flex`}>
                          {approvedPct > 0 && (
                            <div
                              className={`${visual.bar} h-1 transition-all duration-500`}
                              style={{ width: `${approvedPct}%` }}
                            />
                          )}
                          {pendingPct > 0 && (
                            <div
                              className="bg-[#eab308] h-1 transition-all duration-500"
                              style={{ width: `${pendingPct}%` }}
                            />
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="p-6 rounded-2xl bg-white border border-dashed border-slate-200 text-center">
                  <p className="text-xs font-semibold text-slate-600">No leave categories configured by your company yet.</p>
                  <p className="text-[11px] text-slate-400 mt-1">Once Admin configures leave types in the Leave Types modal, the top leave categories and balances will appear here automatically.</p>
                </div>
              )}
            </div>
          )}

          {/* ========================================================================= */}
          {/* FILTER BAR & STATUS TABS */}
          {/* ========================================================================= */}
          {!isEmployeePortalView ? (
            <div className="relative z-30 px-3 sm:px-3 py-1 border-b border-[#E2EAE5] flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 shrink-0">
              {/* Left: Search */}
              <div className="flex items-center gap-2 shrink-0">
                <ExpandableSearchButton
                  value={search}
                  onChange={setSearch}
                  placeholder="Search leave requests..."
                  buttonLabel="Search"
                  buttonClassName="h-8 rounded-[12px] border-[#E2EAE5] text-[#111827]"
                  inputClassName="h-8 rounded-[12px] border-[#E2EAE5]"
                />
              </div>

              {/* Right: Edit Leave, Unified Filter, Export (far right) */}
              <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 lg:justify-end min-w-0">
                {isAdminOrHr && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowConfiguredTypes(true);
                      setIsLeaveTypesModalOpen(true);
                      void loadLeaveTypes();
                    }}
                    className="h-8 inline-flex items-center gap-1.5 px-3.5 rounded-[12px] border border-[#E2EAE5] bg-white hover:bg-[#E5F5EB]/60 text-[#111827] font-semibold text-xs shadow-xs transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <Edit2 className="w-3.5 h-3.5 text-[#166534]" />
                    <span>Edit Leave</span>
                  </button>
                )}

                <LeaveCombinedFilterDropdown
                  statusFilter={statusFilter}
                  onSelectStatus={setStatusFilter}
                  selectedYear={selectedYear}
                  onYearChange={setSelectedYear}
                  selectedMonth={selectedMonth}
                  onMonthChange={setSelectedMonth}
                  years={yearOptions}
                  months={monthOptions}
                />

                <button
                  type="button"
                  onClick={exportCSV}
                  className="h-8 inline-flex items-center justify-center gap-1.5 px-3.5 rounded-[12px] border border-[#E2EAE5] bg-white text-[#111827] hover:bg-[#E5F5EB]/60 font-semibold text-xs shadow-xs cursor-pointer transition-colors shrink-0 whitespace-nowrap"
                  title="Export CSV"
                >
                  <Download className="w-4 h-4 text-[#166534]" />
                  <span>Export</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="relative z-30 px-3 sm:px-3 py-1 border-b border-[#E2EAE5] flex flex-col lg:flex-row lg:flex-nowrap items-stretch lg:items-center justify-between gap-2 shrink-0">
              {/* Left: Search */}
              <div className="flex items-center gap-2 shrink-0">
                <ExpandableSearchButton
                  value={search}
                  onChange={setSearch}
                  placeholder="Search leave requests..."
                  buttonLabel="Search"
                  buttonClassName="h-8 rounded-[12px] border-[#E2EAE5] text-[#111827]"
                  inputClassName="h-8 rounded-[12px] border-[#E2EAE5]"
                />
              </div>

              {/* Right: Unified Filter, Export (far right) */}
              <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 w-full lg:flex-1 lg:justify-end min-w-0">
                <LeaveCombinedFilterDropdown
                  statusFilter={statusFilter}
                  onSelectStatus={setStatusFilter}
                  selectedYear={selectedYear}
                  onYearChange={setSelectedYear}
                  selectedMonth={selectedMonth}
                  onMonthChange={setSelectedMonth}
                  years={yearOptions}
                  months={monthOptions}
                />

                <button
                  onClick={exportCSV}
                  className="h-8 inline-flex items-center justify-center gap-1.5 px-3.5 rounded-[12px] border border-[#E2EAE5] bg-white text-[#111827] hover:bg-[#E5F5EB]/60 font-semibold text-xs shadow-xs cursor-pointer transition-colors shrink-0 whitespace-nowrap"
                  title="Export CSV"
                >
                  <Download className="w-4 h-4 text-[#166534]" />
                  <span>Export</span>
                </button>
              </div>
            </div>
          )}

          {/* ========================================================================= */}
          {/* LEAVES TABLE */}
          {/* ========================================================================= */}
          <div className="flex-1 min-h-0 flex flex-col bg-white overflow-hidden">
            {!isEmployeePortalView ? (
              <div className="shrink-0 px-3 sm:px-3 py-1.5 border-b border-[#E2EAE5] flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-9 h-8 rounded-xl border border-[#CFEAD8] text-[#166534] flex items-center justify-center shrink-0">
                    <CalendarOff className="w-4 h-4" />
                  </div>
                  <h2 className="text-sm sm:text-base font-bold text-[#111827] m-0">
                    All Employee Leave Records ({displayedLeaves.length})
                  </h2>
                </div>
                {canManageLeaves && (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#E5F5EB] text-xs font-semibold text-[#166534]">
                    <ShieldCheck className="w-3.5 h-3.5 text-[#166534]" />
                    <span>Admin controls</span>
                  </span>
                )}
              </div>
            ) : (
              <div className="px-3 sm:px-3 py-1 border-b border-[#E2EAE5] flex items-center justify-between gap-2 shrink-0">
                <span className="text-sm font-bold text-slate-900">
                  {canManageLeaves ? 'All Employee Leave Records' : 'My Leave Applications'} ({displayedLeaves.length})
                </span>
              </div>
            )}

            {/* Mobile Leave Requests Cards (< md) */}
            <div className="md:hidden flex-1 min-h-0 overflow-y-auto divide-y divide-slate-100 [scrollbar-width:thin]">
              {loading && leaves.length === 0 ? (
                <div className="divide-y divide-slate-100">
                  {Array.from({ length: 4 }).map((_, idx) => (
                    <div key={`skel-lv-m-${idx}`} className="p-2.5 space-y-1.5 animate-pulse">
                      <div className="flex items-center justify-between gap-2">
                        <div className="space-y-1">
                          <div className="w-28 h-3.5 bg-slate-200 rounded" />
                          <div className="w-20 h-2.5 bg-slate-100 rounded" />
                        </div>
                        <div className="w-16 h-5 bg-slate-100 rounded-full" />
                      </div>
                    </div>
                  ))}
                </div>
              ) : displayedLeaves.length === 0 ? (
                !isEmployeePortalView ? (
                  <div className="py-12 px-4 text-center space-y-3">
                    <div className="w-14 h-14 rounded-2xl border border-[#CFEAD8] text-[#166534] flex items-center justify-center mx-auto">
                      <CalendarOff className="w-6 h-6" />
                    </div>
                    <div>
                      <h4 className="text-base font-bold text-[#111827]">No Leave Requests Found</h4>
                      <p className="text-xs text-[#64748B] mt-1 max-w-sm mx-auto">
                        There are no leave requests matching your current filters.
                      </p>
                    </div>
                    {(search || statusFilter !== 'All') && (
                      <button
                        type="button"
                        onClick={() => {
                          setSearch('');
                          setStatusFilter('All');
                        }}
                        className="px-2.5 py-1 rounded-[12px] text-xs font-semibold text-[#166534] bg-[#E5F5EB] hover:bg-[#DCFCE7] transition inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>Clear Filters</span>
                      </button>
                    )}
                  </div>
                ) : leaves.length === 0 ? (
                  <div className="py-10 px-4 text-center space-y-3">
                    <img
                      src="/images/empty-leave-calendar.png"
                      alt="No leave requests recorded"
                      className="w-[200px] h-auto mx-auto object-contain select-none pointer-events-none"
                    />
                    <div>
                      <h4 className="text-sm font-bold text-slate-900">No Leave Requests Recorded</h4>
                      <p className="text-xs text-slate-500 mt-1 max-w-sm mx-auto">
                        Apply for personal, sick, or casual leave using the button below.
                      </p>
                    </div>
                    {canApplyLeave && !adminHasNoLeave && (
                      <button
                        type="button"
                        onClick={() => onOpenApplyModal()}
                        className="h-9 px-5 rounded-xl text-xs font-semibold text-white bg-[#086B43] hover:bg-[#065736] transition-colors inline-flex items-center gap-1.5 cursor-pointer shadow-xs"
                      >
                        <Plus className="w-4 h-4 stroke-[2.5]" />
                        <span>Apply Leave</span>
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="py-10 px-4 text-center space-y-3">
                    <div className="w-10 h-10 rounded-xl text-slate-400 border border-slate-200 flex items-center justify-center mx-auto">
                      <Search className="w-5 h-5" />
                    </div>
                    <div>
                      <h4 className="text-xs font-bold text-slate-800">No Matching Leave Requests</h4>
                      <p className="text-[11px] text-slate-400 mt-0.5">
                        No leaves match &quot;{search || statusFilter}&quot;.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setSearch('');
                        setStatusFilter('All');
                      }}
                      className="px-3 py-1 rounded-lg text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 transition inline-flex items-center gap-1.5 cursor-pointer shadow-2xs"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>Clear Filters</span>
                    </button>
                  </div>
                )
              ) : (
                paginatedLeaves.map((leave) => {
                  const isProcessing = processingId === leave.id;
                  const avatarUrl = getLeaveAvatar(leave);
                  return (
                    <div key={leave.id} className="p-2.5 space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <div className="w-8 h-8 rounded-full bg-slate-100 flex items-center justify-center text-[11px] font-bold text-slate-700 ring-1 ring-slate-200 shrink-0 overflow-hidden">
                            {avatarUrl ? (
                              <img
                                src={avatarUrl}
                                alt={leave.employeeName || 'Employee'}
                                onError={() => setBrokenAvatarUrls((prev) => ({ ...prev, [avatarUrl]: true }))}
                                className="w-full h-full object-cover object-top"
                              />
                            ) : (
                              leave.employeeName?.[0] || 'E'
                            )}
                          </div>
                          <div className="min-w-0">
                            <p className="font-bold text-xs text-slate-900 truncate">{leave.employeeName}</p>
                            <p className="text-[10px] text-slate-400">{leave.departmentName || 'General'}</p>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <span
                            className={`inline-flex items-center gap-1 text-[11px] font-extrabold ${leave.status === 'Approved'
                              ? 'text-emerald-700'
                              : leave.status === 'Pending'
                                ? 'text-amber-700'
                                : leave.status === 'Cancelled'
                                  ? 'text-slate-600'
                                  : 'text-rose-700'
                              }`}
                          >
                            {leave.status === 'Approved' && <Check className="w-3 h-3 stroke-[3]" />}
                            {leave.status === 'Pending' && <Clock className="w-3 h-3 stroke-[2.5]" />}
                            {leave.status === 'Rejected' && <X className="w-3 h-3 stroke-[3]" />}
                            <span>{leave.status}</span>
                          </span>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-2 bg-slate-50 p-2.5 rounded-xl border border-slate-100 text-xs">
                        <div>
                          <span className="text-[10px] text-slate-400 font-medium block">Dates</span>
                          <span className="font-semibold text-slate-800 text-[11px]">
                            {formatLeaveDate(leave.startDate)} {leave.endDate !== leave.startDate ? `→ ${formatLeaveDate(leave.endDate)}` : ''}
                          </span>
                        </div>
                        <div>
                          <span className="text-[10px] text-slate-400 font-medium block">Type &amp; Day</span>
                          <span className="font-semibold text-slate-700 text-[11px]">
                            {leave.leaveType} ({leave.daysCount} {leave.daysCount === 1 ? 'Day' : 'Days'})
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => setViewingLeave(leave)}
                          className="group relative w-8 h-8 rounded-lg bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 flex items-center justify-center transition-all cursor-pointer"
                          aria-label="View"
                        >
                          <Eye className="w-3.5 h-3.5 text-[#2d6a4f]" />
                          <span className="pointer-events-none absolute top-full left-1/2 -translate-x-1/2 mt-1.5 z-50 whitespace-nowrap rounded-md bg-slate-900 px-2 py-0.5 text-[10px] font-medium text-white opacity-0 shadow-md transition-opacity duration-150 group-hover:opacity-100">
                            View
                          </span>
                        </button>
                        {(portalMode === 'employee' || (myId && leave.employeeId === myId)) && (leave.status === 'Pending' || leave.status === 'Approved') && leave.endDate >= todayKey && (
                          <button
                            onClick={() => {
                              setCancellingLeave(leave);
                              setCancelReason('');
                            }}
                            disabled={isProcessing}
                            className="flex-1 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 font-bold text-xs transition-all active:scale-95 disabled:opacity-50 cursor-pointer"
                          >
                            {isProcessing ? 'Cancelling...' : 'Cancel'}
                          </button>
                        )}
                        {canDecideLeave(leave) && (
                          <>
                            <button
                              onClick={() => handleOpenApproveModal(leave)}
                              disabled={isProcessing}
                              className="flex-1 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center justify-center gap-1 shadow-xs transition-all active:scale-95 disabled:opacity-50 cursor-pointer"
                            >
                              <Check className="w-3.5 h-3.5 stroke-[2.5]" />
                              <span>Approve</span>
                            </button>
                            <button
                              onClick={() => handleOpenRejectModal(leave)}
                              disabled={isProcessing}
                              className="flex-1 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 font-bold text-xs flex items-center justify-center gap-1 transition-all active:scale-95 disabled:opacity-50 cursor-pointer"
                            >
                              <X className="w-3.5 h-3.5 stroke-[2.5]" />
                              <span>Reject</span>
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Desktop Table View (>= md) */}
            <div
              className={
                !isEmployeePortalView
                  ? 'hidden md:flex md:flex-col flex-1 min-h-0 pt-3'
                  : 'hidden md:flex md:flex-col flex-1 min-h-0 pt-2'
              }
            >
              <div className="flex-1 min-h-0 overflow-auto w-full px-4 pb-2 [scrollbar-width:thin]">
              <table className="w-full text-left text-[14px] min-w-[780px] border-separate border-spacing-0">
                <thead className="sticky top-0 z-20 bg-[#E5F5EB] text-[13px] font-semibold text-[#111827]">
                  <tr className="bg-[#E5F5EB]">
                    <th className="py-1.5 px-2.5 font-semibold rounded-l-xl bg-[#E5F5EB]">Employee</th>
                    <th className="py-1.5 px-2.5 font-semibold bg-[#E5F5EB]">Department</th>
                    <th className="py-1.5 px-2.5 font-semibold bg-[#E5F5EB]">Start Date</th>
                    <th className="py-1.5 px-2.5 font-semibold bg-[#E5F5EB]">End Date</th>
                    <th className="py-1.5 px-2.5 font-semibold bg-[#E5F5EB]">Type</th>
                    <th className="py-1.5 px-2.5 font-semibold bg-[#E5F5EB]">Status</th>
                    <th className="py-1.5 px-2.5 font-semibold text-right rounded-r-xl bg-[#E5F5EB]">
                      {canManageLeaves ? 'Admin Action' : 'Action'}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EEF2F0]">
                  {loading && leaves.length === 0 ? (
                    Array.from({ length: 6 }).map((_, idx) => (
                      <tr key={`skel-lv-d-${idx}`} className="animate-pulse !bg-white hover:!bg-white">
                        <td className="py-1.5 px-2.5"><div className="w-24 h-3.5 bg-slate-200 rounded" /></td>
                        <td className="py-1.5 px-2.5"><div className="w-20 h-3.5 bg-slate-100 rounded" /></td>
                        <td className="py-1.5 px-2.5"><div className="w-24 h-3.5 bg-slate-100 rounded" /></td>
                        <td className="py-1.5 px-2.5"><div className="w-24 h-3.5 bg-slate-100 rounded" /></td>
                        <td className="py-1.5 px-2.5"><div className="w-16 h-5 bg-slate-100 rounded-full" /></td>
                        <td className="py-1.5 px-2.5"><div className="w-20 h-3.5 bg-slate-100 rounded" /></td>
                        <td className="py-1.5 px-2.5 text-right"><div className="w-14 h-6 bg-slate-100 rounded-lg ml-auto" /></td>
                      </tr>
                    ))
                  ) : displayedLeaves.length === 0 ? (
                    <tr className="!bg-white hover:!bg-white">
                      <td
                        colSpan={7}
                        className="py-14 text-center text-slate-500 font-medium !bg-white hover:!bg-white"
                      >
                        {!isEmployeePortalView ? (
                          <div className="max-w-sm mx-auto space-y-3">
                            <div className="w-14 h-14 rounded-2xl border border-[#CFEAD8] text-[#166534] flex items-center justify-center mx-auto">
                              <CalendarOff className="w-6 h-6" />
                            </div>
                            <div>
                              <h4 className="text-base font-bold text-[#111827]">No Leave Requests Found</h4>
                              <p className="text-xs text-[#64748B] mt-1">
                                There are no leave requests matching your current filters.
                              </p>
                            </div>
                            {(search || statusFilter !== 'All') && (
                              <button
                                type="button"
                                onClick={() => {
                                  setSearch('');
                                  setStatusFilter('All');
                                }}
                                className="px-3 py-1 rounded-[12px] text-xs font-semibold text-[#166534] bg-[#E5F5EB] hover:bg-[#DCFCE7] transition inline-flex items-center gap-1.5 cursor-pointer"
                              >
                                <RotateCcw className="w-3.5 h-3.5" />
                                <span>Clear Filters</span>
                              </button>
                            )}
                          </div>
                        ) : leaves.length === 0 ? (
                          <div className="max-w-sm mx-auto space-y-3.5">
                            <img
                              src="/images/empty-leave-calendar.png"
                              alt="No leave requests recorded"
                              className="w-[200px] h-auto mx-auto object-contain select-none pointer-events-none"
                            />
                            <div>
                              <h4 className="text-sm font-bold text-slate-900">No Leave Requests Recorded</h4>
                              <p className="text-xs text-slate-500 mt-1">
                                Apply for personal, sick, or casual leave using the button below.
                              </p>
                            </div>
                            {canApplyLeave && !adminHasNoLeave && (
                              <button
                                type="button"
                                onClick={() => onOpenApplyModal()}
                                className="h-9 px-5 rounded-xl text-xs font-semibold text-white bg-[#086B43] hover:bg-[#065736] transition-colors inline-flex items-center gap-1.5 cursor-pointer shadow-xs"
                              >
                                <Plus className="w-4 h-4 stroke-[2.5]" />
                                <span>Apply Leave</span>
                              </button>
                            )}
                          </div>
                        ) : (
                          <div className="max-w-sm mx-auto space-y-3">
                            <div className="w-12 h-12 rounded-2xl text-slate-400 border border-slate-200 flex items-center justify-center mx-auto">
                              <Search className="w-6 h-6" />
                            </div>
                            <div>
                              <h4 className="text-sm font-bold text-slate-800">No Matching Leave Requests</h4>
                              <p className="text-xs text-slate-400 mt-1">
                                No leave applications match &quot;{search || statusFilter}&quot;.
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() => {
                                setSearch('');
                                setStatusFilter('All');
                              }}
                              className="px-2.5 py-1 rounded-lg text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 transition inline-flex items-center gap-1.5 cursor-pointer shadow-2xs"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                              <span>Clear Filters</span>
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  ) : (
                    paginatedLeaves.map((leave, rowIdx) => {
                      const isProcessing = processingId === leave.id;
                      const avatarUrl = getLeaveAvatar(leave);
                      const tipPos = 'right-full mr-2 top-1/2 -translate-y-1/2 translate-x-1 group-hover:translate-x-0';
                      const arrowPos = 'left-full top-1/2 -translate-y-1/2 border-l-slate-900';
                      return (
                        <tr
                          key={leave.id}
                          className="hover:bg-slate-50/70 transition-colors"
                        >
                          <td className={`py-1.5 px-2.5 font-normal ${!isEmployeePortalView ? 'text-[#111827]' : 'text-slate-800'}`}>
                            <div className="flex items-center gap-3">
                              <div
                                className={`${!isEmployeePortalView
                                    ? 'w-9 h-8 bg-[#E5F5EB] text-[#166534] ring-[#E2EAE5] text-xs font-semibold'
                                    : 'w-7 h-7 bg-slate-100 text-slate-700 ring-slate-200 text-[11px] font-medium'
                                  } rounded-full flex items-center justify-center ring-1 shrink-0 overflow-hidden`}
                              >
                                {avatarUrl ? (
                                  <img
                                src={avatarUrl}
                                alt={leave.employeeName || 'Employee'}
                                onError={() => setBrokenAvatarUrls((prev) => ({ ...prev, [avatarUrl]: true }))}
                                className="w-full h-full object-cover object-top"
                              />
                                ) : (
                                  leave.employeeName?.[0] || 'E'
                                )}
                              </div>
                              <span className={!isEmployeePortalView ? 'font-normal text-[#111827]' : 'font-normal'}>
                                {leave.employeeName}
                              </span>
                            </div>
                          </td>
                          <td className={`py-1.5 px-2.5 font-normal ${!isEmployeePortalView ? 'text-[#64748B]' : 'text-slate-700'}`}>
                            {leave.departmentName || '--'}
                          </td>
                          <td className={`py-1.5 px-2.5 font-normal whitespace-nowrap ${!isEmployeePortalView ? 'text-[#111827]' : 'text-slate-700'}`}>
                            {formatLeaveDate(leave.startDate)}
                          </td>
                          <td className={`py-1.5 px-2.5 font-normal whitespace-nowrap ${!isEmployeePortalView ? 'text-[#111827]' : 'text-slate-700'}`}>
                            {formatLeaveDate(leave.endDate)}
                          </td>
                          <td className={`py-1.5 px-2.5 font-normal ${!isEmployeePortalView ? 'text-[#111827]' : 'text-slate-700'}`}>
                            {leave.leaveType}
                          </td>
                          <td className="py-1.5 px-2.5 font-normal">
                            <span
                              className={`inline-flex items-center gap-1.5 text-xs font-normal whitespace-nowrap ${leave.status === 'Approved'
                                ? 'text-emerald-700'
                                : leave.status === 'Pending'
                                  ? 'text-amber-700'
                                  : leave.status === 'Cancelled'
                                    ? 'text-[#9F1239]'
                                    : 'text-rose-700'
                                }`}
                            >
                              {leave.status === 'Approved' && <Check className="w-3.5 h-3.5 stroke-[2.5]" />}
                              {leave.status === 'Pending' && <Clock className="w-3.5 h-3.5 stroke-[2]" />}
                              {leave.status === 'Rejected' && <X className="w-3.5 h-3.5 stroke-[2.5]" />}
                              {leave.status === 'Cancelled' && (
                                <span className="w-1.5 h-1.5 rounded-full bg-[#9F1239]" />
                              )}
                              <span>{leave.status}</span>
                            </span>
                          </td>
                          {/* Action Column */}
                          <td className="py-1.5 px-2.5 text-right">
                            <div className="flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => setViewingLeave(leave)}
                                aria-label="View"
                                className="group relative p-1.5 rounded-lg bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 inline-flex items-center justify-center transition-all cursor-pointer"
                              >
                                <Eye className="w-3.5 h-3.5 text-[#2d6a4f]" />
                                <span className={`pointer-events-none absolute ${tipPos} px-2 py-1 rounded-lg bg-slate-900 text-white text-[10px] font-semibold whitespace-nowrap shadow-lg opacity-0 scale-95 group-hover:opacity-100 group-hover:scale-100 transition-all duration-150 z-50`}>
                                  View
                                  <span className={`absolute border-4 border-transparent ${arrowPos}`} />
                                </span>
                              </button>
                              {(portalMode === 'employee' || (myId && leave.employeeId === myId)) && (leave.status === 'Pending' || leave.status === 'Approved') && leave.endDate >= todayKey && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setCancellingLeave(leave);
                                    setCancelReason('');
                                  }}
                                  disabled={isProcessing}
                                  aria-label={isProcessing ? 'Cancelling' : 'Cancel'}
                                  className="group relative p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 inline-flex items-center justify-center transition-all active:scale-95 disabled:opacity-50 cursor-pointer"
                                >
                                  {isProcessing ? (
                                    <Loader2 className="w-3.5 h-3.5 animate-spin text-slate-600" />
                                  ) : (
                                    <XCircle className="w-3.5 h-3.5 text-slate-600" />
                                  )}
                                  <span className={`pointer-events-none absolute ${tipPos} px-2 py-1 rounded-lg bg-slate-900 text-white text-[10px] font-semibold whitespace-nowrap shadow-lg opacity-0 scale-95 group-hover:opacity-100 group-hover:scale-100 transition-all duration-150 z-50`}>
                                    {isProcessing ? 'Cancelling...' : 'Cancel'}
                                    <span className={`absolute border-4 border-transparent ${arrowPos}`} />
                                  </span>
                                </button>
                              )}
                              {canDecideLeave(leave) && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => handleOpenApproveModal(leave)}
                                    disabled={isProcessing}
                                    aria-label="Approve"
                                    className="group relative p-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white inline-flex items-center justify-center shadow-xs transition-all active:scale-95 disabled:opacity-50 cursor-pointer"
                                  >
                                    <Check className="w-3.5 h-3.5 stroke-[2.5]" />
                                    <span className={`pointer-events-none absolute ${tipPos} px-2 py-1 rounded-lg bg-slate-900 text-white text-[10px] font-semibold whitespace-nowrap shadow-lg opacity-0 scale-95 group-hover:opacity-100 group-hover:scale-100 transition-all duration-150 z-50`}>
                                      Approve
                                      <span className={`absolute border-4 border-transparent ${arrowPos}`} />
                                    </span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleOpenRejectModal(leave)}
                                    disabled={isProcessing}
                                    aria-label="Reject"
                                    className="group relative p-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 inline-flex items-center justify-center transition-all active:scale-95 disabled:opacity-50 cursor-pointer"
                                  >
                                    <X className="w-3.5 h-3.5 stroke-[2.5]" />
                                    <span className={`pointer-events-none absolute ${tipPos} px-2 py-1 rounded-lg bg-slate-900 text-white text-[10px] font-semibold whitespace-nowrap shadow-lg opacity-0 scale-95 group-hover:opacity-100 group-hover:scale-100 transition-all duration-150 z-50`}>
                                      Reject
                                      <span className={`absolute border-4 border-transparent ${arrowPos}`} />
                                    </span>
                                  </button>
                                </>
                              )}

                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
              </div>
            </div>

            {/* Pagination Bar */}
            {totalItemsCount > 0 && (
              <div className="px-4 py-2.5 border-t border-[#EEF2F0] bg-[#FAFDFB]/70 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600 shrink-0">
                <div className="flex items-center gap-2">
                  <span className="text-[11px] font-medium text-slate-500">Rows per page</span>
                  <div className="relative" onClick={(e) => e.stopPropagation()}>
                    <button
                      type="button"
                      onClick={() => setPageSizeMenuOpen((prev) => !prev)}
                      aria-label="Rows per page"
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl border text-[11px] font-semibold transition-all cursor-pointer ${
                        pageSizeMenuOpen
                          ? 'border-[#166534] bg-[#E8F7ED] text-[#166534] shadow-2xs'
                          : 'border-[#DCE6E0] bg-white text-slate-700 hover:border-[#B6D4C2] hover:bg-[#F4FAF6]'
                      }`}
                    >
                      <span className="tabular-nums">{itemsPerPage} / page</span>
                      <ChevronDown
                        className={`w-3.5 h-3.5 text-[#166534] transition-transform duration-150 ${
                          pageSizeMenuOpen ? 'rotate-180' : ''
                        }`}
                      />
                    </button>
                    {pageSizeMenuOpen && (
                      <div className="absolute left-0 bottom-full mb-1.5 z-50 min-w-[116px] rounded-xl border border-[#DCE6E0] bg-white p-1 shadow-lg animate-in fade-in slide-in-from-bottom-1 zoom-in-95 duration-150 origin-bottom-left">
                        {[10, 20, 50].map((size) => {
                          const active = itemsPerPage === size;
                          return (
                            <button
                              key={size}
                              type="button"
                              onClick={() => {
                                setItemsPerPage(size);
                                setCurrentPage(1);
                                setPageSizeMenuOpen(false);
                              }}
                              className={`w-full px-2.5 py-1.5 rounded-lg text-left text-[11px] font-semibold flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                                active ? 'bg-[#E8F7ED] text-[#166534]' : 'text-slate-700 hover:bg-slate-50'
                              }`}
                            >
                              <span className="tabular-nums">{size} / page</span>
                              {active && <Check className="w-3.5 h-3.5 text-[#166534]" />}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  <span className="px-2.5 py-1 rounded-full bg-white border border-[#E2EAE5] text-[11px] font-medium text-slate-600 tabular-nums">
                    Showing <strong className="font-semibold text-slate-900">{totalItemsCount === 0 ? 0 : startIndex + 1}–{endIndex}</strong> of{' '}
                    <strong className="font-semibold text-slate-900">{totalItemsCount}</strong>
                  </span>
                  <div className="inline-flex items-center gap-1 p-0.5 rounded-xl bg-white border border-[#E2EAE5]">
                    <button
                      type="button"
                      disabled={safeCurrentPage <= 1 || leavesListLoading}
                      onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                      className="w-7 h-7 rounded-lg text-slate-600 hover:bg-[#E8F7ED] hover:text-[#166534] flex items-center justify-center cursor-pointer disabled:opacity-35 disabled:hover:bg-transparent disabled:hover:text-slate-600 disabled:cursor-not-allowed transition-colors"
                      aria-label="Previous page"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" />
                    </button>
                    {Array.from({ length: totalPages }, (_, i) => i + 1).map((pageNum) => {
                      if (
                        totalPages > 7 &&
                        pageNum !== 1 &&
                        pageNum !== totalPages &&
                        Math.abs(pageNum - safeCurrentPage) > 1
                      ) {
                        if (pageNum === 2 || pageNum === totalPages - 1) {
                          return (
                            <span key={pageNum} className="px-1 text-slate-400 select-none text-[11px]">
                              ...
                            </span>
                          );
                        }
                        return null;
                      }
                      const isActive = pageNum === safeCurrentPage;
                      return (
                        <button
                          key={pageNum}
                          type="button"
                          disabled={leavesListLoading}
                          onClick={() => setCurrentPage(pageNum)}
                          className={`min-w-7 h-7 px-1.5 rounded-lg text-[11px] font-semibold tabular-nums flex items-center justify-center cursor-pointer transition-all ${
                            isActive
                              ? 'bg-[#166534] text-white shadow-xs'
                              : 'text-slate-700 hover:bg-[#E8F7ED] hover:text-[#166534]'
                          }`}
                        >
                          {pageNum}
                        </button>
                      );
                    })}
                    <button
                      type="button"
                      disabled={safeCurrentPage >= totalPages || leavesListLoading}
                      onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                      className="w-7 h-7 rounded-lg text-slate-600 hover:bg-[#E8F7ED] hover:text-[#166534] flex items-center justify-center cursor-pointer disabled:opacity-35 disabled:hover:bg-transparent disabled:hover:text-slate-600 disabled:cursor-not-allowed transition-colors"
                      aria-label="Next page"
                    >
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </>
      )}

      {/* Approval Confirmation Modal Dialog */}
      {approvingLeave && typeof document !== 'undefined' && createPortal(
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget) setApprovingLeave(null);
          }}
          className="fixed inset-0 z-[9999] flex items-center justify-center p-3 sm:p-4 bg-slate-900/25 animate-in fade-in duration-200 cursor-pointer"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl sm:rounded-3xl max-w-md w-full shadow-2xl border border-slate-200/80 overflow-hidden cursor-default transition-all max-h-[88dvh] flex flex-col"
          >
            <div className="p-4 sm:p-5 border-b border-slate-100 flex items-center justify-between gap-3 shrink-0 bg-white">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl text-emerald-600 border border-emerald-200 flex items-center justify-center font-bold shrink-0">
                  <Check className="w-5 h-5 stroke-[2.5]" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-base font-bold text-slate-900 truncate">
                    Approve Leave Application
                  </h3>
                  <p className="text-xs text-slate-500 truncate mt-0.5">
                    Confirm manager approval
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setApprovingLeave(null)}
                className="p-2 rounded-xl text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer shrink-0"
                title="Close"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 sm:p-6 flex-1 overflow-y-auto space-y-4 text-xs">
              <p className="text-slate-600 leading-relaxed">
                Are you sure you want to approve the leave application for{' '}
                <strong className="text-slate-900">{approvingLeave.employeeName}</strong>?
              </p>

              {/* Leave Details Summary Box */}
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/80 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-500">Leave Type:</span>
                  <span className="font-bold text-emerald-800 bg-emerald-100/70 px-2 py-0.5 rounded-md">
                    {approvingLeave.leaveType}
                  </span>
                </div>
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-500">Duration:</span>
                  <span className="font-bold text-slate-800">
                    {approvingLeave.startDate} to {approvingLeave.endDate} ({approvingLeave.daysCount} {approvingLeave.daysCount === 1 ? 'day' : 'days'})
                    {approvingLeave.isHalfDay ? (
                      <span className="ml-1 text-amber-700 font-semibold">• Half Day ({approvingLeave.halfDaySession === 'SECOND_HALF' ? '2nd Half' : '1st Half'})</span>
                    ) : (
                      <span className="ml-1 text-emerald-700 font-semibold">• Full Day</span>
                    )}
                  </span>
                </div>
                {Array.isArray(approvingLeave.days) && approvingLeave.days.length > 0 && (
                  <div className="pt-1.5 border-t border-slate-200/60 text-[11px]">
                    <span className="font-semibold text-slate-500 block mb-1">Date-Wise Breakdown:</span>
                    <div className="flex flex-wrap gap-1">
                      {approvingLeave.days.map((d, i) => (
                        <span key={i} className="px-1.5 py-0.5 rounded bg-white border border-slate-200 text-slate-700 font-medium text-[10px]">
                          {d.date}: <strong className="text-slate-900">{d.portion || 'Full Day'}</strong>
                        </span>
                      ))}
                    </div>
                  </div>
                )}
                {approvingLeave.departmentName && (
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-500">Department:</span>
                    <span className="font-medium text-slate-700">{approvingLeave.departmentName}</span>
                  </div>
                )}
                {approvingLeave.reason && (
                  <div className="pt-2 border-t border-slate-200/60 text-xs">
                    <span className="font-semibold text-slate-500 block mb-1">Reason:</span>
                    <p className="text-slate-700 italic bg-white p-2.5 rounded-xl border border-slate-100">
                      &ldquo;{approvingLeave.reason}&rdquo;
                    </p>
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Approval Remarks (Optional):
                </label>
                <input
                  type="text"
                  value={approvalRemarks}
                  onChange={(e) => setApprovalRemarks(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs sm:text-sm text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 bg-white"
                  placeholder="e.g. Approved by HR Administration"
                />
              </div>
            </div>

            <div className="p-4 bg-slate-50/80 border-t border-slate-100 flex items-center justify-end gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => setApprovingLeave(null)}
                className="px-2.5 py-1 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-semibold text-xs sm:text-sm transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmApprove}
                disabled={processingId === approvingLeave.id}
                className="px-2.5 py-1 rounded-xl bg-emerald-600 hover:bg-emerald-700 active:scale-95 text-white font-bold text-xs sm:text-sm shadow-xs transition-all disabled:opacity-50 cursor-pointer flex items-center gap-1.5"
              >
                {processingId === approvingLeave.id ? (
                  <>
                    <span className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                    <span>Approving...</span>
                  </>
                ) : (
                  <>
                    <Check className="w-4 h-4 stroke-[2.5]" />
                    <span>Confirm Approve</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {cancellingLeave && typeof document !== 'undefined' && createPortal(
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget) setCancellingLeave(null);
          }}
          className="fixed inset-0 z-[9999] flex items-center justify-center p-3 sm:p-4 bg-slate-900/25 animate-in fade-in duration-200 cursor-pointer"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl max-w-[380px] w-full shadow-[0_20px_50px_-12px_rgba(15,23,42,0.22)] border border-[#E2EAE5] overflow-hidden cursor-default flex flex-col animate-in zoom-in-95 duration-150"
          >
            <div className="px-4 py-3 border-b border-[#EEF3F0] bg-[#F8FBF9] flex items-center justify-between gap-2.5 shrink-0">
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-[#111827]">Cancel Leave</h3>
                <p className="text-[11px] text-slate-500 truncate mt-0.5">{cancellingLeave.leaveType} &middot; {cancellingLeave.startDate} to {cancellingLeave.endDate}</p>
              </div>
              <button
                type="button"
                onClick={() => setCancellingLeave(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-3.5">
              <label className="block text-[11px] font-bold text-slate-700 mb-1.5">
                Reason <span className="text-rose-500">*</span>
              </label>
              <textarea
                rows={2}
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                required
                className="w-full p-2.5 rounded-xl border border-[#DCE5DF] bg-white text-xs text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/15 focus:border-[#166534] transition-colors resize-none"
                placeholder="Why are you cancelling this leave?"
              />
            </div>
            <div className="px-4 py-2.5 bg-[#F8FBF9] border-t border-[#EEF3F0] flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCancellingLeave(null)}
                className="px-3 py-1.5 rounded-lg border border-[#DCE5DF] bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 transition-colors cursor-pointer"
              >
                Close
              </button>
              <button
                type="button"
                onClick={handleCancelLeave}
                disabled={processingId === cancellingLeave.id || !cancelReason.trim()}
                className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold disabled:opacity-50 transition-colors cursor-pointer"
              >
                {processingId === cancellingLeave.id ? 'Cancelling...' : 'Confirm Cancel'}
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* Rejection Modal Dialog */}
      {rejectingLeave && typeof document !== 'undefined' && createPortal(
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget) setRejectingLeave(null);
          }}
          className="fixed inset-0 z-[9999] flex items-center justify-center p-3 sm:p-4 bg-slate-900/25 animate-in fade-in duration-200 cursor-pointer"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl sm:rounded-3xl max-w-md w-full shadow-2xl border border-slate-200/80 overflow-hidden cursor-default transition-all max-h-[88dvh] flex flex-col"
          >
            <div className="p-4 sm:p-5 border-b border-slate-100 flex items-center justify-between gap-3 shrink-0 bg-white">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl text-rose-600 border border-rose-200 flex items-center justify-center font-bold shrink-0">
                  <X className="w-5 h-5 stroke-[2.5]" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-base font-bold text-slate-900 truncate">
                    Reject Leave Application
                  </h3>
                  <p className="text-xs text-slate-500 truncate mt-0.5">
                    Decline employee request
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setRejectingLeave(null)}
                className="p-2 rounded-xl text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 sm:p-6 flex-1 overflow-y-auto space-y-4 text-xs">
              <p className="text-slate-600 leading-relaxed">
                You are about to reject the leave application for{' '}
                <strong className="text-slate-900">{rejectingLeave.employeeName}</strong> (
                {rejectingLeave.leaveType}, {rejectingLeave.daysCount} {rejectingLeave.daysCount === 1 ? 'day' : 'days'}{rejectingLeave.isHalfDay ? ' • Half Day' : ' • Full Day'}).
              </p>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Rejection Remarks (Shared with employee):
                </label>
                <textarea
                  rows={3}
                  value={rejectionReason}
                  onChange={(e) => setRejectionReason(e.target.value)}
                  className="w-full p-3 rounded-xl border border-slate-200 text-xs sm:text-sm text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500 bg-white"
                  placeholder="Enter detailed reason for rejection..."
                />
              </div>
            </div>

            <div className="p-4 bg-slate-50/80 border-t border-slate-100 flex items-center justify-end gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => setRejectingLeave(null)}
                className="px-2.5 py-1 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-semibold text-xs sm:text-sm transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmReject}
                disabled={processingId === rejectingLeave.id}
                className="px-2.5 py-1 rounded-xl bg-rose-600 hover:bg-rose-700 active:scale-95 text-white text-xs sm:text-sm font-bold shadow-xs transition-all disabled:opacity-50 cursor-pointer"
              >
                {processingId === rejectingLeave.id ? 'Rejecting...' : 'Confirm Rejection'}
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}
      {/* Leave Types Management Modal (Accessible by Admin, HR, Employee, Manager) */}
      {isLeaveTypesModalOpen && typeof document !== 'undefined' && createPortal(
        <div
          onClick={() => setIsLeaveTypesModalOpen(false)}
          className="fixed inset-0 z-[300] flex items-center justify-center p-3 bg-slate-900/35 animate-in fade-in duration-150 cursor-pointer"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl max-w-[420px] w-full shadow-[0_20px_50px_-12px_rgba(15,23,42,0.22)] border border-[#E2EAE5] overflow-hidden cursor-default transition-all my-auto max-h-[85vh] flex flex-col"
          >
            <div className="px-4 py-3 border-b border-[#EBF2EE] bg-gradient-to-r from-[#F4F9F6] to-white flex items-center justify-between gap-2.5 shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-lg bg-emerald-50 text-[#166534] border border-emerald-200/80 flex items-center justify-center shrink-0">
                  <List className="w-4 h-4" />
                </div>
                <h3 className="text-sm font-bold text-[#111827] truncate">Manage Leave Types</h3>
              </div>
              <button
                type="button"
                onClick={() => setIsLeaveTypesModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer shrink-0"
                title="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3.5 flex-1 overflow-y-auto space-y-3">
              {/* Role restriction banner for non-admin/hr */}
              {!isAdminOrHr && (
                <div className="px-2.5 py-2 bg-emerald-50/70 border border-emerald-200 text-emerald-900 rounded-xl text-[11px] flex items-center gap-2">
                  <AlertCircle className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                  <span>Company leave categories and annual allowances. (View only)</span>
                </div>
              )}

              {/* Add New Leave Type Form (Admin & HR only) */}
              {isAdminOrHr && !showConfiguredTypes && (
                <form onSubmit={handleCreateLeaveType} className="space-y-2.5 p-3 bg-[#F8FBF9] border border-[#E2EAE5] rounded-xl">
                  <div className="text-[11px] font-bold text-[#166534] uppercase tracking-wider">Add Leave Type</div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[10px] font-semibold text-slate-500 uppercase tracking-wider mb-1">
                        Leave Type Name
                      </label>
                      <input
                        type="text"
                        value={newLeaveTypeName}
                        onChange={(e) => setNewLeaveTypeName(e.target.value)}
                        placeholder="e.g. Privilege, Sick..."
                        disabled={isSubmittingLeaveType}
                        className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-[#DCE5DF] bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 disabled:bg-slate-50 disabled:text-slate-400"
                        required
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-semibold text-slate-500 uppercase tracking-wider mb-1">
                        Days / Year
                      </label>
                      <input
                        type="number"
                        min="0"
                        step="1"
                        value={newLeaveTypeDays}
                        onChange={(e) => setNewLeaveTypeDays(e.target.value)}
                        placeholder="Days / Year"
                        disabled={isSubmittingLeaveType}
                        className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-[#DCE5DF] bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 disabled:bg-slate-50 disabled:text-slate-400"
                        required
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[10px] font-semibold text-slate-500 uppercase tracking-wider mb-1">
                        Pre Apply (Days)
                      </label>
                      <input
                        type="number"
                        min="0"
                        max="366"
                        step="1"
                        value={newLeaveTypePreDays}
                        onChange={(e) => setNewLeaveTypePreDays(e.target.value)}
                        placeholder="Optional (e.g. 2)"
                        disabled={isSubmittingLeaveType}
                        className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-[#DCE5DF] bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 disabled:bg-slate-50 disabled:text-slate-400"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-semibold text-slate-500 uppercase tracking-wider mb-1">
                        Post Apply (Days)
                      </label>
                      <input
                        type="number"
                        min="0"
                        max="366"
                        step="1"
                        value={newLeaveTypePostDays}
                        onChange={(e) => setNewLeaveTypePostDays(e.target.value)}
                        placeholder="Optional (e.g. 3)"
                        disabled={isSubmittingLeaveType}
                        className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-[#DCE5DF] bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 disabled:bg-slate-50 disabled:text-slate-400"
                      />
                    </div>
                  </div>
                  <div className="flex justify-end pt-0.5">
                    <button
                      type="submit"
                      disabled={isSubmittingLeaveType || !newLeaveTypeName.trim()}
                      className="px-3 py-1.5 rounded-lg bg-[#166534] hover:bg-[#14532D] text-white font-semibold text-xs flex items-center gap-1.5 shadow-xs disabled:opacity-50 cursor-pointer disabled:cursor-not-allowed transition-all active:scale-95"
                    >
                      {isSubmittingLeaveType ? (
                        <>
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          <span>Adding...</span>
                        </>
                      ) : (
                        <>
                          <Plus className="w-3.5 h-3.5" />
                          <span>Add Leave Type</span>
                        </>
                      )}
                    </button>
                  </div>
                </form>
              )}

              {/* Configured Leave Types View (Opens only when Configured Types button is clicked) */}
              {showConfiguredTypes && (
                <div className="space-y-2 animate-in fade-in duration-150">
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="text-[11px] font-bold text-slate-600 uppercase tracking-wider">
                      Configured Types{leaveTypesList.length > 0 ? ` (${leaveTypesList.length})` : ''}
                    </h4>
                    {isAdminOrHr && (
                      <button
                        type="button"
                        onClick={() => setShowConfiguredTypes(false)}
                        className="px-2.5 py-1 rounded-lg border border-[#DCE5DF] bg-white hover:bg-[#F4F9F6] text-[#166534] text-[11px] font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer"
                      >
                        <Plus className="w-3 h-3" />
                        <span>Add Leave Type</span>
                      </button>
                    )}
                  </div>
                  <div>
                    {leaveTypesLoading ? (
                      <div className="py-5 text-center text-slate-400 text-xs flex items-center justify-center gap-2 border border-[#E2EAE5] rounded-xl">
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-600" />
                        <span>Loading leave types...</span>
                      </div>
                    ) : leaveTypesList.length === 0 ? (
                      <div className="py-5 text-center text-slate-400 text-xs border border-dashed border-[#DCE5DF] rounded-xl">
                        No leave types created yet.
                      </div>
                    ) : (
                      <div className="divide-y divide-[#EEF3F0] border border-[#E2EAE5] rounded-xl overflow-hidden bg-white">
                        {leaveTypesList.map((lt) => (
                      <div key={lt.id} className="px-3 py-2 flex items-center justify-between gap-2 hover:bg-[#F8FBF9] transition-colors">
                        {editingLeaveTypeId === lt.id ? (
                          <div className="flex-1 flex flex-col gap-1.5 py-0.5">
                            <div className="flex items-center gap-1.5">
                              <input
                                type="text"
                                value={editingLeaveTypeName}
                                onChange={(e) => setEditingLeaveTypeName(e.target.value)}
                                placeholder="Leave type name"
                                className="flex-1 min-w-0 px-2 py-1 text-xs rounded-md border border-[#DCE5DF] bg-white text-slate-900 focus:outline-none focus:ring-1 focus:ring-emerald-600"
                                autoFocus
                              />
                              <div className="flex items-center gap-1 shrink-0">
                                <input
                                  type="number"
                                  min="0"
                                  max="365"
                                  value={editingLeaveTypeDays}
                                  onChange={(e) => setEditingLeaveTypeDays(e.target.value)}
                                  placeholder="Days"
                                  className="w-16 px-2 py-1 text-xs rounded-md border border-[#DCE5DF] bg-white text-slate-900 focus:outline-none focus:ring-1 focus:ring-emerald-600"
                                />
                                <span className="text-[10px] text-slate-500 font-medium whitespace-nowrap">d/yr</span>
                              </div>
                            </div>
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-2">
                                <div className="flex items-center gap-1">
                                  <span className="text-[10px] text-slate-500 font-medium">Pre:</span>
                                  <input
                                    type="number"
                                    min="0"
                                    max="366"
                                    value={editingLeaveTypePreDays}
                                    onChange={(e) => setEditingLeaveTypePreDays(e.target.value)}
                                    placeholder="-"
                                    className="w-12 px-1.5 py-0.5 text-xs rounded-md border border-[#DCE5DF] bg-white text-slate-900 focus:outline-none focus:ring-1 focus:ring-emerald-600"
                                  />
                                </div>
                                <div className="flex items-center gap-1">
                                  <span className="text-[10px] text-slate-500 font-medium">Post:</span>
                                  <input
                                    type="number"
                                    min="0"
                                    max="366"
                                    value={editingLeaveTypePostDays}
                                    onChange={(e) => setEditingLeaveTypePostDays(e.target.value)}
                                    placeholder="-"
                                    className="w-12 px-1.5 py-0.5 text-xs rounded-md border border-[#DCE5DF] bg-white text-slate-900 focus:outline-none focus:ring-1 focus:ring-emerald-600"
                                  />
                                </div>
                              </div>
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => handleUpdateLeaveType(lt.id)}
                                  disabled={isSubmittingLeaveType || !editingLeaveTypeName.trim()}
                                  className="px-2 py-1 bg-[#166534] text-white text-[11px] font-semibold rounded-md hover:bg-[#14532D] disabled:opacity-50 flex items-center gap-1 cursor-pointer transition-colors"
                                >
                                  {isSubmittingLeaveType ? (
                                    <>
                                      <Loader2 className="w-3 h-3 animate-spin" />
                                      <span>Saving</span>
                                    </>
                                  ) : (
                                    <span>Save</span>
                                  )}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingLeaveTypeId(null);
                                    setEditingLeaveTypeName('');
                                    setEditingLeaveTypeDays('12');
                                    setEditingLeaveTypePreDays('');
                                    setEditingLeaveTypePostDays('');
                                  }}
                                  disabled={isSubmittingLeaveType}
                                  className="px-2 py-1 border border-slate-200 text-slate-600 text-[11px] font-medium rounded-md hover:bg-slate-100 disabled:opacity-50 cursor-pointer transition-colors"
                                >
                                  Cancel
                                </button>
                              </div>
                            </div>
                          </div>
                        ) : (
                          <>
                            <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                              <span className="font-semibold text-xs text-[#111827] truncate">{lt.name}</span>
                              <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-50 text-[#166534] border border-emerald-200/80">
                                {lt.daysPerYear ?? lt.daysAllowed ?? 0} Days/Yr
                              </span>
                              {lt.preDays !== undefined && lt.preDays !== null && (
                                <span className="inline-flex items-center px-1.5 py-0.5 rounded-full text-[10px] font-medium bg-slate-100 text-slate-600">
                                  Pre: {lt.preDays}d
                                </span>
                              )}
                              {lt.postDays !== undefined && lt.postDays !== null && (
                                <span className="inline-flex items-center px-1.5 py-0.5 rounded-full text-[10px] font-medium bg-slate-100 text-slate-600">
                                  Post: {lt.postDays}d
                                </span>
                              )}
                            </div>
                            {isAdminOrHr && (
                              <div className="flex items-center gap-0.5 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingLeaveTypeId(lt.id);
                                    setEditingLeaveTypeName(lt.name);
                                    setEditingLeaveTypeDays(String(lt.daysPerYear ?? lt.daysAllowed ?? 12));
                                    setEditingLeaveTypePreDays(lt.preDays !== undefined && lt.preDays !== null ? String(lt.preDays) : '');
                                    setEditingLeaveTypePostDays(lt.postDays !== undefined && lt.postDays !== null ? String(lt.postDays) : '');
                                  }}
                                  disabled={isSubmittingLeaveType || deletingLeaveTypeId !== null}
                                  className="p-1 rounded-md text-slate-400 hover:text-[#166534] hover:bg-emerald-50 disabled:opacity-40 cursor-pointer transition-colors"
                                  title="Edit leave type"
                                >
                                  <Edit2 className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => requestDeleteLeaveType((lt as any).slug || lt.id, lt.name, lt)}
                                  disabled={isSubmittingLeaveType || deletingLeaveTypeId !== null}
                                  className="p-1 rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-50 disabled:opacity-40 cursor-pointer transition-colors"
                                  title="Delete leave type"
                                >
                                  {deletingLeaveTypeId === lt.id || (Boolean((lt as any).slug) && deletingLeaveTypeId === (lt as any).slug) ? (
                                    <Loader2 className="w-3.5 h-3.5 animate-spin text-rose-600" />
                                  ) : (
                                    <Trash2 className="w-3.5 h-3.5" />
                                  )}
                                </button>
                              </div>
                            )}
                          </>
                        )}
                      </div>
                    ))}
                  </div>
                )}
                  </div>
                </div>
              )}

            </div>
          </div>
        </div>,
        document.body
      )}

      {/* Delete Leave Type Confirmation Modal */}
      {deletingLeaveTypeTarget && typeof document !== 'undefined' && createPortal(
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget && !deletingLeaveTypeId) {
              setDeletingLeaveTypeTarget(null);
            }
          }}
          className="fixed inset-0 z-[400] bg-slate-900/25 flex items-center justify-center p-4 animate-in fade-in"
        >
          <div className="bg-white rounded-2xl w-full max-w-sm shadow-2xl border border-slate-200 overflow-hidden animate-in zoom-in-95 duration-150">
            <div className="p-5 space-y-3">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-rose-50 border border-rose-200 text-rose-600 flex items-center justify-center shrink-0">
                  <Trash2 className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm font-bold text-slate-900">Delete Leave Type</h3>
                  <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                    Are you sure you want to delete leave type
                    {deletingLeaveTypeTarget.name ? (
                      <span className="font-semibold text-slate-800"> &ldquo;{deletingLeaveTypeTarget.name}&rdquo;</span>
                    ) : null}
                    ? This action cannot be undone.
                  </p>
                </div>
              </div>
            </div>
            <div className="px-5 py-3.5 bg-slate-50/80 border-t border-slate-100 flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={Boolean(deletingLeaveTypeId)}
                onClick={() => setDeletingLeaveTypeTarget(null)}
                className="px-3 py-1 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-semibold text-xs transition-colors cursor-pointer disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={Boolean(deletingLeaveTypeId)}
                onClick={() => void confirmDeleteLeaveType()}
                className="px-3 py-1 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-semibold text-xs flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
              >
                {deletingLeaveTypeId ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Deleting...</span>
                  </>
                ) : (
                  <span>Delete</span>
                )}
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
};

type LeaveStatusFilterOption = 'All' | 'Pending' | 'Approved' | 'Rejected' | 'Cancelled';

function LeaveCombinedFilterDropdown({
  statusFilter,
  onSelectStatus,
  selectedYear,
  onYearChange,
  selectedMonth,
  onMonthChange,
  years,
  months,
}: {
  statusFilter: LeaveStatusFilterOption;
  onSelectStatus: (status: LeaveStatusFilterOption) => void;
  selectedYear: string;
  onYearChange: (year: string) => void;
  selectedMonth: string;
  onMonthChange: (month: string) => void;
  years: number[];
  months: Array<{ value: string; label: string }>;
}) {
  const [open, setOpen] = useState(false);
  const [activeSubMenu, setActiveSubMenu] = useState<'status' | 'year' | 'month' | null>(null);
  const containerRef = React.useRef<HTMLDivElement | null>(null);
  const barRef = React.useRef<HTMLDivElement | null>(null);
  const btnRefs = React.useRef<Record<'status' | 'year' | 'month', HTMLButtonElement | null>>({
    status: null,
    year: null,
    month: null,
  });
  const closeTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const [pill, setPill] = useState<{ left: number; width: number }>({ left: 0, width: 0 });

  const openMenu = () => {
    if (closeTimerRef.current) {
      clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
    setOpen(true);
  };

  const scheduleClose = () => {
    if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
    closeTimerRef.current = setTimeout(() => {
      setOpen(false);
      setActiveSubMenu(null);
    }, 160);
  };

  const activePillKey: 'status' | 'year' | 'month' | null =
    activeSubMenu ||
    (statusFilter !== 'All' ? 'status' : selectedYear ? 'year' : selectedMonth ? 'month' : null);

  const updatePill = React.useCallback(() => {
    if (!activePillKey) {
      setPill({ left: 0, width: 0 });
      return;
    }
    const activeEl = btnRefs.current[activePillKey];
    const parentEl = barRef.current;
    if (!activeEl || !parentEl) return;
    const elRect = activeEl.getBoundingClientRect();
    const parentRect = parentEl.getBoundingClientRect();
    setPill({
      left: elRect.left - parentRect.left - parentEl.clientLeft,
      width: elRect.width,
    });
  }, [activePillKey]);

  React.useLayoutEffect(() => {
    updatePill();
  }, [updatePill, open, statusFilter, selectedYear, selectedMonth]);

  useEffect(() => {
    window.addEventListener('resize', updatePill);
    return () => window.removeEventListener('resize', updatePill);
  }, [updatePill]);

  useEffect(() => {
    if (!open) {
      setActiveSubMenu(null);
      return;
    }
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
        setActiveSubMenu(null);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [open]);

  const hasFilter = statusFilter !== 'All' || Boolean(selectedYear || selectedMonth);
  const monthLabel = selectedMonth
    ? (months.find((m) => m.value === selectedMonth)?.label.slice(0, 3) || selectedMonth)
    : 'All';

  return (
    <div
      ref={containerRef}
      onMouseEnter={openMenu}
      onMouseLeave={scheduleClose}
      className="relative flex items-center gap-1.5 shrink-0"
    >
      <div
        className={`flex items-center gap-1.5 transition-all duration-300 ease-out origin-right ${
          open
            ? 'max-w-[540px] opacity-100 translate-x-0 overflow-visible'
            : 'max-w-0 w-0 opacity-0 translate-x-3 overflow-hidden pointer-events-none'
        }`}
      >
        <div
          ref={barRef}
          className="relative inline-flex items-center gap-1 p-1 rounded-2xl bg-[#EAF1ED] border border-[#DDE7E1] whitespace-nowrap"
        >
          <span
            aria-hidden="true"
            className="pointer-events-none absolute top-1 bottom-1 left-0 rounded-xl bg-[#166534] shadow-sm transition-all duration-300 ease-out"
            style={{
              transform: `translateX(${pill.left}px)`,
              width: `${pill.width}px`,
              opacity: pill.width > 0 ? 1 : 0,
            }}
          />

          {/* Status Field Pill */}
          <div className="relative z-10">
            <button
              ref={(el) => {
                btnRefs.current.status = el;
              }}
              type="button"
              onClick={() => setActiveSubMenu((prev) => (prev === 'status' ? null : 'status'))}
              className={`h-6 px-2.5 rounded-xl text-[11.5px] font-semibold inline-flex items-center gap-1 transition-colors duration-200 cursor-pointer whitespace-nowrap ${
                activePillKey === 'status'
                  ? 'text-white'
                  : statusFilter !== 'All'
                    ? 'text-[#166534] bg-white/80'
                    : 'text-[#334155] hover:text-[#166534]'
              }`}
            >
              <span>{statusFilter === 'All' ? 'Status' : statusFilter}</span>
            </button>
            {activeSubMenu === 'status' && (
              <div className="absolute left-0 top-full mt-2 w-36 p-1 rounded-xl bg-white border border-[#E2EAE5] shadow-[0_14px_34px_-12px_rgba(15,23,42,0.18)] z-50 flex flex-col gap-0.5 animate-in fade-in slide-in-from-top-1 duration-150">
                {(['All', 'Pending', 'Approved', 'Rejected', 'Cancelled'] as const).map((tab) => {
                  const active = statusFilter === tab;
                  return (
                    <button
                      key={tab}
                      type="button"
                      onClick={() => {
                        onSelectStatus(tab);
                        setActiveSubMenu(null);
                      }}
                      className={`w-full text-left px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                        active ? 'bg-[#166534] text-white' : 'text-[#111827] hover:bg-[#E5F5EB]/70'
                      }`}
                    >
                      {tab}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Year Field Pill */}
          <div className="relative z-10">
            <button
              ref={(el) => {
                btnRefs.current.year = el;
              }}
              type="button"
              onClick={() => setActiveSubMenu((prev) => (prev === 'year' ? null : 'year'))}
              className={`h-6 px-2.5 rounded-xl text-[11.5px] font-semibold inline-flex items-center gap-1 transition-colors duration-200 cursor-pointer whitespace-nowrap ${
                activePillKey === 'year'
                  ? 'text-white'
                  : selectedYear
                    ? 'text-[#166534] bg-white/80'
                    : 'text-[#334155] hover:text-[#166534]'
              }`}
            >
              <span>{selectedYear || 'Year'}</span>
            </button>
            {activeSubMenu === 'year' && (
              <div className="absolute left-0 top-full mt-2 w-28 p-1 rounded-xl bg-white border border-[#E2EAE5] shadow-[0_14px_34px_-12px_rgba(15,23,42,0.18)] z-50 flex flex-col gap-0.5 max-h-56 overflow-y-auto animate-in fade-in slide-in-from-top-1 duration-150">
                <button
                  type="button"
                  onClick={() => {
                    onYearChange('');
                    setActiveSubMenu(null);
                  }}
                  className={`w-full text-left px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                    selectedYear === '' ? 'bg-[#166534] text-white' : 'text-[#111827] hover:bg-[#E5F5EB]/70'
                  }`}
                >
                  All
                </button>
                {years.map((y) => {
                  const val = String(y);
                  const active = selectedYear === val;
                  return (
                    <button
                      key={val}
                      type="button"
                      onClick={() => {
                        onYearChange(val);
                        setActiveSubMenu(null);
                      }}
                      className={`w-full text-left px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                        active ? 'bg-[#166534] text-white' : 'text-[#111827] hover:bg-[#E5F5EB]/70'
                      }`}
                    >
                      {val}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Month Field Pill */}
          <div className="relative z-10">
            <button
              ref={(el) => {
                btnRefs.current.month = el;
              }}
              type="button"
              onClick={() => setActiveSubMenu((prev) => (prev === 'month' ? null : 'month'))}
              className={`h-6 px-2.5 rounded-xl text-[11.5px] font-semibold inline-flex items-center gap-1 transition-colors duration-200 cursor-pointer whitespace-nowrap ${
                activePillKey === 'month'
                  ? 'text-white'
                  : selectedMonth
                    ? 'text-[#166534] bg-white/80'
                    : 'text-[#334155] hover:text-[#166534]'
              }`}
            >
              <span>{selectedMonth ? monthLabel : 'Month'}</span>
            </button>
            {activeSubMenu === 'month' && (
              <div className="absolute right-0 top-full mt-2 w-36 p-1 rounded-xl bg-white border border-[#E2EAE5] shadow-[0_14px_34px_-12px_rgba(15,23,42,0.18)] z-50 flex flex-col gap-0.5 max-h-60 overflow-y-auto animate-in fade-in slide-in-from-top-1 duration-150">
                <button
                  type="button"
                  onClick={() => {
                    onMonthChange('');
                    setActiveSubMenu(null);
                  }}
                  className={`w-full text-left px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                    selectedMonth === '' ? 'bg-[#166534] text-white' : 'text-[#111827] hover:bg-[#E5F5EB]/70'
                  }`}
                >
                  All
                </button>
                {months.map((m) => {
                  const active = selectedMonth === m.value;
                  return (
                    <button
                      key={m.value}
                      type="button"
                      onClick={() => {
                        onMonthChange(m.value);
                        setActiveSubMenu(null);
                      }}
                      className={`w-full text-left px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                        active ? 'bg-[#166534] text-white' : 'text-[#111827] hover:bg-[#E5F5EB]/70'
                      }`}
                    >
                      {m.label}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {hasFilter && (
            <button
              type="button"
              onClick={() => {
                onSelectStatus('All');
                onYearChange('');
                onMonthChange('');
                setActiveSubMenu(null);
              }}
              title="Reset filters"
              className="relative z-10 h-6 px-2 rounded-xl text-[11px] font-semibold text-[#166534] hover:bg-white transition-colors cursor-pointer whitespace-nowrap"
            >
              Reset
            </button>
          )}
        </div>
      </div>

      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        title="Filter by status, year and month"
        aria-label="Filter by status, year and month"
        className={`h-8 w-8 inline-flex items-center justify-center rounded-[12px] border transition-colors cursor-pointer shrink-0 ${
          hasFilter || open
            ? 'bg-[#166534] text-white border-[#166534] shadow-xs'
            : 'bg-white text-[#111827] border-[#E2EAE5] hover:bg-[#E5F5EB]/60'
        }`}
      >
        <Filter className="w-3.5 h-3.5" />
      </button>
    </div>
  );
}
