'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { BouncingDotsLoader } from '../common/BouncingDotsLoader';
import { getSharpAvatarUrl } from '../../lib/imageUtils';
import { useCompanyLive } from '../../lib/useCompanyLive';
import {
  LogOut,
  Clock,
  ShieldCheck,
  CheckCircle2,
  FileText,
  AlertCircle,
  Plus,
  RefreshCw,
  Search,
  Filter,
  Users,
  CheckSquare,
  X,
  Send,
  Loader2,
  Calendar,
  Laptop,
  CreditCard,
  Briefcase,
  UserCheck,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { api } from '../../lib/api';
import { ThemedSelect } from '../common/ThemedControls';

interface ResignationsModuleProps {
  portalMode?: 'employee' | 'admin';
}

interface ResignationItem {
  id: string;
  employeeId: string;
  employeeName?: string;
  avatarUrl?: string;
  employeeCode?: string;
  departmentName?: string;
  designationTitle?: string;
  reason: string;
  status: 'Pending' | 'Notice Period' | 'Clearance' | 'Approved' | 'Relieved' | string;
  noticePeriodDays?: number;
  noticeAssigned?: boolean;
  submittedAt?: string;
  lastWorkingDay?: string;
  clearance?: {
    itAssets?: boolean;
    finance?: boolean;
    hrExit?: boolean;
    handover?: boolean;
    [key: string]: boolean | undefined;
  };
  approvedAt?: string;
  approvedBy?: string;
}

export const ResignationsModule: React.FC<ResignationsModuleProps> = ({
  portalMode = 'admin',
}) => {
  const { user } = useAuth();
  const userRole = (user?.role || 'EMPLOYEE').toUpperCase();
  const isAdminOrHr = userRole === 'ADMIN' || userRole === 'SUPER_ADMIN' || userRole === 'HR' || userRole === 'HR_ADMIN';

  const [resignations, setResignations] = useState<ResignationItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Search & Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');

  // Modals
  const [isFileModalOpen, setIsFileModalOpen] = useState(false);
  const [isClearanceModalOpen, setIsClearanceModalOpen] = useState(false);
  const [isNoticeModalOpen, setIsNoticeModalOpen] = useState(false);
  const [selectedRecord, setSelectedRecord] = useState<ResignationItem | null>(null);
  const [approveConfirmRecord, setApproveConfirmRecord] = useState<ResignationItem | null>(null);

  // Form states
  const [fileReason, setFileReason] = useState('');
  const [assignNoticeDays, setAssignNoticeDays] = useState(30);
  const [clearanceState, setClearanceState] = useState<{
    itAssets: boolean;
    finance: boolean;
    hrExit: boolean;
    handover: boolean;
  }>({
    itAssets: false,
    finance: false,
    hrExit: false,
    handover: false,
  });

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [successToast, setSuccessToast] = useState<string | null>(null);

  // Fetch resignations
  const loadResignations = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const data = await api.getResignations();
      const rows = Array.isArray(data) ? data : [];
      const formatted: ResignationItem[] = rows.map((r: any) => ({
        id: String(r.id || r._id || Math.random()),
        employeeId: String(r.employeeId || r.userId || ''),
        employeeName: r.employeeName || (r.user ? `${r.user.firstName || ''} ${r.user.lastName || ''}`.trim() : 'Staff Member'),
        avatarUrl: r.avatarUrl || r.user?.avatarUrl || '',
        employeeCode: r.employeeCode || r.user?.employeeCode || 'EMP',
        departmentName: r.departmentName || r.department || r.user?.departmentName || 'General',
        designationTitle: r.designationTitle || r.designation || r.user?.designationTitle || 'Employee',
        reason: r.reason || 'No reason provided',
        status: r.status === 'Completed' || r.approvedAt ? 'Completed' : r.noticeAssigned ? 'Notice Period' : (r.status || 'Submitted'),
        noticePeriodDays: Number(r.noticePeriodDays || 0),
        noticeAssigned: Boolean(r.noticeAssigned),
        submittedAt: r.submittedAt || r.createdAt || new Date().toISOString(),
        lastWorkingDay: r.lastWorkingDay || r.effectiveDate || '',
        clearance: typeof r.clearance === 'object' && r.clearance ? r.clearance : {},
        approvedAt: r.approvedAt,
        approvedBy: r.approvedBy,
      }));
      setResignations(formatted);
    } catch (err: any) {
      setError(err?.message || 'Could not load resignations from server.');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadResignations();
  }, [loadResignations]);
  useCompanyLive(['resignations', 'employees'], loadResignations);

  const buildDefaultResignationMail = useCallback(() => {
    const fullName = [user?.firstName, user?.lastName].filter(Boolean).join(' ').trim() || 'Employee';
    const company = user?.companyName || 'the organization';
    const roleOrCode = [(user as any)?.designationTitle, (user as any)?.employeeCode].filter(Boolean).join(' • ');
    return [
      'Subject: Formal Resignation Letter',
      '',
      'Dear HR / Manager,',
      '',
      `I am writing to formally notify you of my resignation from my position at ${company}.`,
      '',
      'I am grateful for the opportunities, support, and experience I have gained during my time with the team. Please let me know the next steps for the notice period and handover process so I can ensure a smooth transition.',
      '',
      'Sincerely,',
      fullName,
      ...(roleOrCode ? [roleOrCode] : []),
    ].join('\n');
  }, [user]);

  const openFileModal = () => {
    setActionError(null);
    setFileReason(buildDefaultResignationMail());
    setIsFileModalOpen(true);
  };

  // File Resignation Submit
  const handleFileResignation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fileReason.trim()) {
      setActionError('Please state the reason for separation.');
      return;
    }

    setIsSubmitting(true);
    setActionError(null);
    try {
      await api.submitResignation({
        employeeId: user?.id,
        reason: fileReason.trim(),
      });

      setSuccessToast('Your resignation has been formally submitted to Human Resources.');
      setTimeout(() => setSuccessToast(null), 4000);
      setIsFileModalOpen(false);
      setFileReason('');
      await loadResignations();
    } catch (err: any) {
      setActionError(err?.message || 'Could not file resignation.');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Assign Notice Period Submit
  const handleAssignNotice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedRecord) return;

    setIsSubmitting(true);
    setActionError(null);
    try {
      await api.assignResignationNotice(selectedRecord.id, assignNoticeDays);
      setSuccessToast(`Notice period of ${assignNoticeDays} days assigned successfully.`);
      setTimeout(() => setSuccessToast(null), 3000);
      setIsNoticeModalOpen(false);
      setSelectedRecord(null);
      await loadResignations();
    } catch (err: any) {
      setActionError(err?.message || 'Could not assign notice period.');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Update Clearance Submit
  const handleUpdateClearance = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedRecord) return;

    setIsSubmitting(true);
    setActionError(null);
    try {
      await api.updateResignationClearance(selectedRecord.id, {
        clearance: clearanceState,
        actorName: `${user?.firstName || ''} ${user?.lastName || ''}`.trim() || 'HR Admin',
      });

      setSuccessToast('Departmental clearance checklist updated.');
      setTimeout(() => setSuccessToast(null), 3000);
      setIsClearanceModalOpen(false);
      setSelectedRecord(null);
      await loadResignations();
    } catch (err: any) {
      setActionError(err?.message || 'Could not update clearance checklist.');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Open Approve Confirmation Popup
  const handleApproveResignation = (record: ResignationItem) => {
    setActionError(null);
    setApproveConfirmRecord(record);
  };

  // Confirm & Execute Resignation Approval
  const confirmApproveResignation = async () => {
    const record = approveConfirmRecord;
    if (!record) return;

    const actor = `${user?.firstName || ''} ${user?.lastName || ''}`.trim() || 'HR Admin';
    setIsSubmitting(true);
    setActionError(null);

    try {
      const res = await api.approveResignation(record.id, actor);
      const isAlready = res?.alreadyApproved;

      setResignations((prev) =>
        prev.map((item) =>
          item.id === record.id
            ? {
                ...item,
                status: 'Approved',
                approvedAt: item.approvedAt || new Date().toISOString(),
                approvedBy: item.approvedBy || actor,
              }
            : item
        )
      );

      setApproveConfirmRecord(null);
      setSuccessToast(
        isAlready
          ? `${record.employeeName}'s resignation is already approved.`
          : `Resignation approved and employee separation confirmed.`
      );
      setTimeout(() => setSuccessToast(null), 3500);
      await loadResignations();
    } catch (err: any) {
      const errMsg = err?.message || '';
      if (errMsg.toLowerCase().includes('already approved') || errMsg.toLowerCase().includes('already')) {
        setApproveConfirmRecord(null);
        setSuccessToast(`${record.employeeName}'s resignation is already approved.`);
        setTimeout(() => setSuccessToast(null), 3500);
        await loadResignations();
        return;
      }
      setActionError(errMsg || 'Could not approve resignation.');
      await loadResignations();
    } finally {
      setIsSubmitting(false);
    }
  };

  // Open Clearance Modal
  const openClearanceModal = (rec: ResignationItem) => {
    setSelectedRecord(rec);
    setClearanceState({
      itAssets: Boolean(rec.clearance?.itAssets),
      finance: Boolean(rec.clearance?.finance),
      hrExit: Boolean(rec.clearance?.hrExit),
      handover: Boolean(rec.clearance?.handover),
    });
    setIsClearanceModalOpen(true);
  };

  // Open Notice Modal
  const openNoticeModal = (rec: ResignationItem) => {
    setSelectedRecord(rec);
    setAssignNoticeDays(rec.noticePeriodDays || 30);
    setIsNoticeModalOpen(true);
  };

  // My own resignation record if employee
  const myResignation = resignations.find(
    (r) =>
      r.employeeId === user?.id ||
      r.employeeId === (user as any)?.userId ||
      (user?.employeeCode && r.employeeCode === user.employeeCode)
  );

  // Filtered Resignations for Admin Table
  const filteredResignations = resignations.filter((rec) => {
    const q = searchQuery.toLowerCase().trim();
    const matchesSearch =
      !q ||
      rec.employeeName?.toLowerCase().includes(q) ||
      rec.employeeCode?.toLowerCase().includes(q) ||
      rec.reason.toLowerCase().includes(q);
    const recStatus = (rec.status || '').toUpperCase();
    const matchesStatus =
      statusFilter === 'ALL' ||
      (statusFilter === 'APPROVED' && (recStatus.includes('APPROV') || recStatus.includes('RELIEV') || recStatus.includes('COMPLET'))) ||
      (statusFilter === 'NOTICE PERIOD' && recStatus.includes('NOTICE')) ||
      (statusFilter === 'CLEARANCE' && recStatus.includes('CLEARANCE')) ||
      (statusFilter === 'PENDING' && (recStatus.includes('PENDING') || recStatus.includes('SUBMIT')));
    return matchesSearch && matchesStatus;
  });

  const getStatusBadge = (status: string) => {
    const s = (status || '').toUpperCase();
    if (s.includes('APPROV') || s.includes('RELIEV') || s.includes('COMPLET')) {
      return (
        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 flex items-center gap-1 w-fit">
          <CheckCircle2 className="w-3 h-3 text-emerald-600" />
          Approved / Relieved
        </span>
      );
    }
    if (s.includes('CLEARANCE')) {
      return (
        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-50 text-blue-700 border border-blue-200 flex items-center gap-1 w-fit">
          <ShieldCheck className="w-3 h-3 text-blue-600" />
          Clearance In Progress
        </span>
      );
    }
    if (s.includes('NOTICE') || s.includes('ON_NOTICE')) {
      return (
        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-amber-700 border border-amber-200 flex items-center gap-1 w-fit">
          <Clock className="w-3 h-3 text-amber-600" />
          Serving Notice
        </span>
      );
    }
    if (s.includes('REJECT')) {
      return (
        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-50 text-rose-700 border border-rose-200 flex items-center gap-1 w-fit">
          <AlertCircle className="w-3 h-3 text-rose-600" />
          Rejected
        </span>
      );
    }
    return (
      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-700 border border-slate-200 w-fit">
        Pending Review
      </span>
    );
  };

  const formatDate = (isoStr?: string) => {
    if (!isoStr) return '—';
    try {
      const d = new Date(isoStr);
      if (isNaN(d.getTime())) return isoStr;
      return d.toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
      });
    } catch {
      return isoStr;
    }
  };

  return (
    <div className="space-y-6 w-full max-w-6xl mx-auto select-none">
      {/* Toast Notification */}
      {successToast && (
        <div className="fixed top-5 right-5 z-50 p-4 rounded-2xl bg-emerald-900 text-white shadow-xl flex items-center gap-3 border border-emerald-700 animate-in fade-in slide-in-from-top-4">
          <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
          <span className="text-xs font-semibold">{successToast}</span>
        </div>
      )}

      {/* Top Header Card */}
      <div className="relative overflow-hidden bg-white rounded-[20px] border border-[#E2EAE5] p-5 sm:p-6 shadow-xs">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/images/admin-leave/admin-leave-wave.svg"
          alt=""
          aria-hidden="true"
          className="pointer-events-none select-none hidden sm:block absolute top-0 right-0 h-full w-auto max-w-[46%] opacity-90"
        />
        <div className={`relative z-10 flex flex-wrap items-center justify-between gap-4 ${isAdminOrHr ? 'pb-4 border-b border-[#EEF4F0]' : ''}`}>
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-11 h-11 rounded-2xl border border-[#CFEAD8] text-[#166534] flex items-center justify-center shrink-0">
              <LogOut className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base sm:text-lg font-bold text-[#111827] tracking-tight truncate">
                  {isAdminOrHr ? 'Resignation & Exit Management' : 'Resignation & Separation'}
                </h2>
                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[#E5F5EB] text-[#166534] border border-[#CFEAD8] shrink-0">
                  {resignations.length} {resignations.length === 1 ? 'Record' : 'Records'}
                </span>
              </div>
              
            </div>
          </div>

          <div className="flex items-center gap-2.5 ml-auto shrink-0">
            <button
              type="button"
              onClick={loadResignations}
              disabled={isLoading}
              className="h-[40px] w-[40px] rounded-[12px] border border-[#E2EAE5] bg-white hover:bg-[#E5F5EB]/60 text-[#475569] flex items-center justify-center transition-colors cursor-pointer"
              title="Refresh Resignations"
            >
              <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin text-[#166534]' : ''}`} />
            </button>

            <button
              type="button"
              onClick={openFileModal}
              className="h-[40px] px-4 rounded-[12px] bg-[#166534] hover:bg-[#14532D] text-white font-semibold text-xs shadow-xs transition-all inline-flex items-center gap-1.5 cursor-pointer active:scale-95"
            >
              <Plus className="w-4 h-4" />
              <span>File Resignation</span>
            </button>
          </div>
        </div>

        {/* Quick KPI Stat Bar for Admin/HR */}
        {isAdminOrHr && (
          <div className="relative z-10 mt-4 grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="p-3.5 rounded-2xl bg-white border border-[#E2EAE5] flex items-center justify-between gap-2">
              <div>
                <span className="text-[10px] uppercase font-bold text-[#64748B] tracking-wider">Total Separations</span>
                <p className="text-xl font-bold text-[#111827] mt-0.5">{resignations.length}</p>
              </div>
              <div className="w-9 h-9 rounded-xl border border-slate-200 text-slate-600 flex items-center justify-center shrink-0">
                <FileText className="w-4 h-4" />
              </div>
            </div>

            <div className="p-3.5 rounded-2xl bg-white border border-[#E2EAE5] flex items-center justify-between gap-2">
              <div>
                <span className="text-[10px] uppercase font-bold text-amber-700 tracking-wider">Serving Notice</span>
                <p className="text-xl font-bold text-[#111827] mt-0.5">
                  {resignations.filter((r) => (r.status || '').toUpperCase().includes('NOTICE')).length}
                </p>
              </div>
              <div className="w-9 h-9 rounded-xl border border-amber-200 text-amber-600 flex items-center justify-center shrink-0">
                <Clock className="w-4 h-4" />
              </div>
            </div>

            <div className="p-3.5 rounded-2xl bg-white border border-[#E2EAE5] flex items-center justify-between gap-2">
              <div>
                <span className="text-[10px] uppercase font-bold text-blue-700 tracking-wider">Under Clearance</span>
                <p className="text-xl font-bold text-[#111827] mt-0.5">
                  {resignations.filter((r) => (r.status || '').toUpperCase().includes('CLEARANCE')).length}
                </p>
              </div>
              <div className="w-9 h-9 rounded-xl border border-blue-200 text-blue-600 flex items-center justify-center shrink-0">
                <ShieldCheck className="w-4 h-4" />
              </div>
            </div>

            <div className="p-3.5 rounded-2xl bg-white border border-[#E2EAE5] flex items-center justify-between gap-2">
              <div>
                <span className="text-[10px] uppercase font-bold text-[#166534] tracking-wider">Approved / Relieved</span>
                <p className="text-xl font-bold text-[#111827] mt-0.5">
                  {resignations.filter((r) => {
                    const s = (r.status || '').toUpperCase();
                    return s.includes('APPROV') || s.includes('RELIEV') || s.includes('COMPLET') || Boolean(r.approvedAt);
                  }).length}
                </p>
              </div>
              <div className="w-9 h-9 rounded-xl border border-[#CFEAD8] text-[#166534] flex items-center justify-center shrink-0">
                <CheckCircle2 className="w-4 h-4" />
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Main View Area */}
      {isLoading ? (
        <div className="p-12 text-center bg-white rounded-[20px] border border-[#E2EAE5] shadow-xs space-y-3">
          <BouncingDotsLoader size="md" colorClass="bg-[#166534]" className="mx-auto mb-2" />
          <p className="text-xs font-bold text-[#111827]">Loading separation records...</p>
          <p className="text-[11px] text-[#64748B]">Querying organization resignation and clearance status</p>
        </div>
      ) : error ? (
        <div className="p-8 text-center bg-white rounded-2xl border border-rose-200 text-rose-800 space-y-3">
          <AlertCircle className="w-7 h-7 text-rose-600 mx-auto" />
          <p className="text-xs font-bold">{error}</p>
                  <button
            type="button"
            onClick={loadResignations}
            className="px-4 py-2 rounded-xl bg-rose-100 text-rose-800 text-xs font-bold hover:bg-rose-200 transition cursor-pointer"
                  >
            Retry Loading
                  </button>
                </div>
      ) : isAdminOrHr ? (
        /* ADMIN & HR VIEW: Full Workforce Table */
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
          {/* Table Header Filter Bar */}
          <div className="p-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="relative flex-1 sm:w-72">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Search by employee name or code..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-8 pr-3 py-1.5 text-xs rounded-xl border border-slate-200 bg-slate-50/50 focus:bg-white focus:outline-hidden focus:border-rose-600"
              />
              </div>

            <div className="flex items-center gap-2">
                  <ThemedSelect
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="px-3 py-1.5 text-xs rounded-xl border border-slate-200 bg-white font-medium text-slate-700 cursor-pointer"
              >
                <option value="ALL">All Statuses</option>
                <option value="PENDING">Pending Review</option>
                <option value="NOTICE PERIOD">Serving Notice</option>
                <option value="CLEARANCE">Clearance In Progress</option>
                <option value="APPROVED">Approved / Relieved</option>
                  </ThemedSelect>
                  </div>
                </div>

          {filteredResignations.length === 0 ? (
            <div className="p-12 text-center space-y-3">
              <div className="w-12 h-12 rounded-2xl text-slate-400 border border-slate-200 flex items-center justify-center mx-auto">
                <LogOut className="w-6 h-6" />
              </div>
              <h3 className="text-sm font-bold text-slate-900">No Resignation Records Found</h3>
              <p className="text-xs text-slate-400 max-w-sm mx-auto">
                {searchQuery || statusFilter !== 'ALL'
                  ? 'No separation requests match your selected filters.'
                  : 'There are currently no resignation or clearance requests on file.'}
                  </p>
                </div>
          ) : (
            <>
              {/* Mobile Card View (< md) */}
              <div className="md:hidden divide-y divide-slate-100">
                {filteredResignations.map((rec) => {
                  const cl = rec.clearance || {};
                  const totalChecks = 4;
                  const doneChecks = [cl.itAssets, cl.finance, cl.hrExit, cl.handover].filter(Boolean).length;
                  const recStatusUpper = (rec.status || '').toUpperCase();
                  const isApproved =
                    recStatusUpper.includes('APPROV') ||
                    recStatusUpper.includes('RELIEV') ||
                    recStatusUpper.includes('COMPLET') ||
                    Boolean(rec.approvedAt) ||
                    Boolean(rec.approvedBy);
                  return (
                    <div key={`mob-${rec.id}`} className="p-4 space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          {rec.avatarUrl ? (
                            <img
                              src={getSharpAvatarUrl(rec.avatarUrl, 80)}
                              alt={rec.employeeName || 'Employee'}
                              className="w-8 h-8 rounded-full object-cover border border-slate-200 shrink-0"
                            />
                          ) : (
                            <div className="w-8 h-8 rounded-full bg-slate-100 text-slate-700 font-bold text-xs flex items-center justify-center shrink-0 border border-slate-200">
                              {rec.employeeName?.[0] || 'E'}
                            </div>
                          )}
                          <div className="min-w-0">
                            <p className="font-bold text-slate-900 text-sm truncate">{rec.employeeName}</p>
                            <p className="text-[11px] text-slate-400 font-mono truncate">
                              {rec.employeeCode} • {rec.departmentName}
                            </p>
                          </div>
                        </div>
                        {getStatusBadge(rec.status)}
                      </div>
                      <p className="text-xs text-slate-600 line-clamp-2">{rec.reason}</p>
                      <div className="grid grid-cols-2 gap-2 p-2.5 rounded-xl bg-slate-50 border border-slate-100 text-xs">
                        <div>
                          <span className="text-[10px] text-slate-400 block">Notice Period</span>
                          <span className="font-semibold text-slate-800">{rec.noticeAssigned ? `${rec.noticePeriodDays} Days` : 'Not assigned'}</span>
                        </div>
                        <div>
                          <span className="text-[10px] text-slate-400 block">Clearance</span>
                          <span className="font-semibold text-slate-800">{doneChecks} / {totalChecks} Cleared</span>
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => openNoticeModal(rec)}
                          className="min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-semibold border border-slate-200 text-slate-700 hover:bg-slate-50 cursor-pointer active:scale-95"
                        >
                          Notice
                        </button>
                        <button
                          type="button"
                          onClick={() => openClearanceModal(rec)}
                          className="min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-semibold bg-blue-50 border border-blue-200 text-blue-700 hover:bg-blue-100 cursor-pointer active:scale-95"
                        >
                          Clearance
                        </button>
                        {!isApproved && (
                          <button
                            type="button"
                            onClick={() => handleApproveResignation(rec)}
                            className="min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer active:scale-95 ml-auto"
                          >
                            Approve
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="hidden md:block overflow-x-auto [scrollbar-width:thin]">
              <table className="w-full text-left text-xs min-w-[760px]">
                <thead className="bg-slate-50 border-b border-slate-100 text-[11px] text-slate-500 uppercase tracking-wider">
                  <tr>
                    <th className="py-2.5 px-4 font-medium">EMPLOYEE</th>
                    <th className="py-2.5 px-4 font-medium">REASON FOR RESIGNATION</th>
                    <th className="py-2.5 px-4 font-medium">NOTICE PERIOD</th>
                    <th className="py-2.5 px-4 font-medium">CLEARANCE PROGRESS</th>
                    <th className="py-2.5 px-4 font-medium">STATUS</th>
                    <th className="py-2.5 px-4 font-medium text-right">ACTIONS</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredResignations.map((rec) => {
                    const cl = rec.clearance || {};
                    const totalChecks = 4;
                    const doneChecks = [cl.itAssets, cl.finance, cl.hrExit, cl.handover].filter(Boolean).length;
                    const recStatusUpper = (rec.status || '').toUpperCase();
                    const isApproved =
                      recStatusUpper.includes('APPROV') ||
                      recStatusUpper.includes('RELIEV') ||
                      recStatusUpper.includes('COMPLET') ||
                      Boolean(rec.approvedAt) ||
                      Boolean(rec.approvedBy);

                return (
                      <tr key={rec.id} className="hover:bg-slate-50/70 transition-colors">
                        <td className="py-3 px-4 font-medium text-slate-900 flex items-center gap-2.5">
                          {rec.avatarUrl ? (
                            <img
                              src={getSharpAvatarUrl(rec.avatarUrl, 80)}
                              alt={rec.employeeName || 'Employee'}
                              className="w-7 h-7 rounded-full object-cover border border-slate-200 shrink-0"
                            />
                          ) : (
                            <div className="w-7 h-7 rounded-full bg-slate-100 text-slate-700 font-bold text-xs flex items-center justify-center shrink-0 border border-slate-200">
                              {rec.employeeName?.[0] || 'E'}
                            </div>
                          )}
                          <div>
                            <p className="font-bold text-slate-900">{rec.employeeName}</p>
                            <p className="text-[10px] text-slate-400 font-mono">
                              {rec.employeeCode} • {rec.departmentName}
                        </p>
            </div>
                        </td>

                        <td className="py-3 px-4 text-slate-600 max-w-xs truncate" title={rec.reason}>
                          {rec.reason}
                        </td>

                        <td className="py-3 px-4 font-mono text-slate-700">
                          <div className="space-y-0.5">
                            <span className="font-semibold">{rec.noticeAssigned ? `${rec.noticePeriodDays} Days` : 'Not assigned'}</span>
                            {rec.submittedAt && (
                              <p className="text-[10px] text-slate-400">Filed {formatDate(rec.submittedAt)}</p>
                            )}
            </div>
                        </td>

                        <td className="py-3 px-4">
                          <div className="space-y-1">
                            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-700">
                              <span>{doneChecks} / {totalChecks} Cleared</span>
            </div>
                            <div className="w-24 h-1.5 bg-slate-100 rounded-full overflow-hidden">
                              <div
                                className={`h-full rounded-full ${
                                  doneChecks === totalChecks ? 'bg-emerald-500' : 'bg-blue-500'
                                }`}
                                style={{ width: `${(doneChecks / totalChecks) * 100}%` }}
                              />
          </div>
                          </div>
                        </td>

                        <td className="py-3 px-4">{getStatusBadge(rec.status)}</td>

                        <td className="py-3 px-4 text-right">
                          <div className="flex items-center justify-end gap-1.5">
              <button
                            type="button"
                              onClick={() => openNoticeModal(rec)}
                              className="px-2.5 py-1 rounded-lg text-[11px] font-semibold border border-slate-200 text-slate-700 hover:bg-slate-50 transition cursor-pointer"
                              title="Assign Notice Days"
                            >
                              Notice
              </button>

              <button
                              type="button"
                              onClick={() => openClearanceModal(rec)}
                              className="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-blue-50 border border-blue-200 text-blue-700 hover:bg-blue-100 transition cursor-pointer"
                              title="Departmental Clearance Checklist"
                            >
                              Clearance
              </button>

                            {isApproved ? (
                              <span
                                className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 flex items-center gap-1 shadow-2xs"
                                title="Resignation Approved"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                                Approved
                              </span>
                            ) : (
              <button
                                type="button"
                                onClick={() => handleApproveResignation(rec)}
                                className="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-emerald-600 hover:bg-emerald-700 text-white transition cursor-pointer shadow-2xs active:scale-95"
                                title="Approve Relieving"
                              >
                                Approve
              </button>
                            )}
            </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              </div>
            </>
          )}
        </div>
      ) : (
        /* EMPLOYEE / MANAGER PERSONAL VIEW */
        <div className="space-y-5">
          {myResignation ? (
            <div className="bg-white rounded-2xl border border-slate-200/80 p-6 sm:p-8 shadow-xs space-y-6">
              <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 pb-5 border-b border-slate-100">
                <div>
                  <span className="text-[10px] uppercase font-bold text-slate-400">Your Resignation Case</span>
                  <h3 className="text-base font-bold text-slate-900 mt-0.5">Separation Status &amp; Relieving</h3>
                </div>
                {getStatusBadge(myResignation.status)}
          </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
                  <span className="text-[10px] font-bold text-slate-400 uppercase">Notice Period</span>
                  <p className="text-sm font-bold text-slate-800">
                    {myResignation.noticeAssigned ? `${myResignation.noticePeriodDays} Days` : 'HR or Admin will assign it'}
                  </p>
                  <p className="text-[11px] text-slate-500">Submitted on {formatDate(myResignation.submittedAt)}</p>
              </div>

                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
                  <span className="text-[10px] font-bold text-slate-400 uppercase">Reason on Record</span>
                  <p className="text-xs font-semibold text-slate-700 line-clamp-2">{myResignation.reason}</p>
                </div>

                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
                  <span className="text-[10px] font-bold text-slate-400 uppercase">Approval / Relieving</span>
                  <p className="text-xs font-semibold text-slate-800">
                    {myResignation.approvedAt ? `Relieved on ${formatDate(myResignation.approvedAt)}` : 'In review by HR'}
              </p>
            </div>
              </div>

              {/* Clearance Checklist Status */}
                    <div>
                <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider mb-3">
                  Departmental Clearance Progress
                        </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="p-3.5 rounded-xl border border-slate-200 bg-white flex items-center justify-between">
                    <div className="flex items-center gap-2.5">
                      <Laptop className="w-4 h-4 text-slate-500" />
                      <span className="text-xs font-semibold text-slate-800">IT Hardware &amp; Assets Handover</span>
                    </div>
                    {myResignation.clearance?.itAssets ? (
                      <span className="text-xs font-bold text-emerald-600 flex items-center gap-1">
                        <CheckCircle2 className="w-3.5 h-3.5" /> Cleared
                        </span>
                    ) : (
                      <span className="text-xs font-bold text-amber-600">Pending Return</span>
                    )}
                        </div>

                  <div className="p-3.5 rounded-xl border border-slate-200 bg-white flex items-center justify-between">
                    <div className="flex items-center gap-2.5">
                      <CreditCard className="w-4 h-4 text-slate-500" />
                      <span className="text-xs font-semibold text-slate-800">Finance &amp; Dues Settlement</span>
                    </div>
                    {myResignation.clearance?.finance ? (
                      <span className="text-xs font-bold text-emerald-600 flex items-center gap-1">
                        <CheckCircle2 className="w-3.5 h-3.5" /> Cleared
                      </span>
                    ) : (
                      <span className="text-xs font-bold text-amber-600">Pending Review</span>
                    )}
                      </div>

                  <div className="p-3.5 rounded-xl border border-slate-200 bg-white flex items-center justify-between">
                    <div className="flex items-center gap-2.5">
                      <UserCheck className="w-4 h-4 text-slate-500" />
                      <span className="text-xs font-semibold text-slate-800">HR Exit Interview</span>
                    </div>
                    {myResignation.clearance?.hrExit ? (
                      <span className="text-xs font-bold text-emerald-600 flex items-center gap-1">
                        <CheckCircle2 className="w-3.5 h-3.5" /> Completed
                          </span>
                    ) : (
                      <span className="text-xs font-bold text-amber-600">Scheduled</span>
                    )}
                        </div>

                  <div className="p-3.5 rounded-xl border border-slate-200 bg-white flex items-center justify-between">
                    <div className="flex items-center gap-2.5">
                      <Briefcase className="w-4 h-4 text-slate-500" />
                      <span className="text-xs font-semibold text-slate-800">Project Knowledge Transfer</span>
                    </div>
                    {myResignation.clearance?.handover ? (
                      <span className="text-xs font-bold text-emerald-600 flex items-center gap-1">
                        <CheckCircle2 className="w-3.5 h-3.5" /> Signed Off
                      </span>
                    ) : (
                      <span className="text-xs font-bold text-amber-600">In Progress</span>
                    )}
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="relative overflow-hidden bg-gradient-to-b from-[#F4FAF7] to-[#E9F5EE] rounded-[20px] border border-[#DCEEE3] p-8 sm:p-12 text-center shadow-xs">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/images/recruitment/recruitment-bottom-wave-left.png"
                alt=""
                aria-hidden="true"
                className="pointer-events-none select-none absolute bottom-0 left-0 w-44 sm:w-56 opacity-90"
              />
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/images/recruitment/recruitment-bottom-wave-right.png"
                alt=""
                aria-hidden="true"
                className="pointer-events-none select-none absolute bottom-0 right-0 w-44 sm:w-56 opacity-90"
              />
              <div className="relative z-10 space-y-6">
                <div className="w-14 h-14 rounded-2xl bg-white/85 border border-[#CFEAD8] text-[#166534] flex items-center justify-center mx-auto shadow-2xs">
                  <LogOut className="w-6 h-6" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-[#111827]">No Resignation on File</h3>
                  <p className="text-xs text-[#64748B] mt-1.5 max-w-md mx-auto leading-relaxed">
                    You are currently active in your role. If you plan to tender a formal resignation, you can submit your notice and separation request directly through this portal.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={openFileModal}
                  className="h-[42px] px-5 rounded-[12px] bg-[#166534] hover:bg-[#14532D] text-white font-semibold text-xs shadow-xs transition-all inline-flex items-center gap-2 cursor-pointer active:scale-95"
                >
                  <Plus className="w-4 h-4" />
                  <span>Submit Separation Request</span>
                </button>

                <div className="pt-6 border-t border-[#DCEEE3] grid grid-cols-1 sm:grid-cols-3 gap-3 text-left max-w-2xl mx-auto">
                  <div className="p-3.5 rounded-xl bg-white/90 border border-[#E2EAE5] flex items-start gap-2.5 shadow-2xs">
                    <div className="w-7 h-7 rounded-lg border border-[#CFEAD8] text-[#166534] flex items-center justify-center shrink-0 text-xs font-bold">
                      1
                    </div>
                    <div>
                      <p className="text-xs font-semibold text-[#111827]">Submit Request</p>
                      <p className="text-[11px] text-[#64748B] mt-0.5">Share your reason and preferred last working day.</p>
                    </div>
                  </div>
                  <div className="p-3.5 rounded-xl bg-white/90 border border-[#E2EAE5] flex items-start gap-2.5 shadow-2xs">
                    <div className="w-7 h-7 rounded-lg border border-[#CFEAD8] text-[#166534] flex items-center justify-center shrink-0 text-xs font-bold">
                      2
                    </div>
                    <div>
                      <p className="text-xs font-semibold text-[#111827]">Notice &amp; Clearance</p>
                      <p className="text-[11px] text-[#64748B] mt-0.5">HR assigns notice period and exit checklist.</p>
                    </div>
                  </div>
                  <div className="p-3.5 rounded-xl bg-white/90 border border-[#E2EAE5] flex items-start gap-2.5 shadow-2xs">
                    <div className="w-7 h-7 rounded-lg border border-[#CFEAD8] text-[#166534] flex items-center justify-center shrink-0 text-xs font-bold">
                      3
                    </div>
                    <div>
                      <p className="text-xs font-semibold text-[#111827]">Final Relieving</p>
                      <p className="text-[11px] text-[#64748B] mt-0.5">Track approval and relieving confirmation here.</p>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}
                      </div>
      )}

      {/* MODAL 1: File Resignation Modal */}
      {isFileModalOpen && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-3 sm:p-4 bg-slate-900/15 backdrop-blur-xs animate-in fade-in duration-200">
          <div
            className="bg-white rounded-2xl sm:rounded-3xl border border-slate-200/80 shadow-2xl w-full max-w-lg max-h-[90vh] flex flex-col overflow-hidden my-auto animate-in zoom-in-95 duration-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl text-rose-800 border border-rose-200 flex items-center justify-center font-bold">
                  <LogOut className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900">File Formal Resignation</h3>
                  <p className="text-[11px] text-slate-400">Submit your separation notice to Human Resources</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsFileModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
                    </div>

            <form onSubmit={handleFileResignation} className="p-6 space-y-4 overflow-y-auto">
              {actionError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                  <span>{actionError}</span>
                    </div>
              )}

              <p className="text-xs text-slate-600 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5">
                Notice period is not chosen here. HR or Admin will assign it after this request is filed.
              </p>

                      <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs font-bold text-slate-700">Resignation Mail / Reason *</label>
                  <button
                    type="button"
                    onClick={() => setFileReason(buildDefaultResignationMail())}
                    className="text-[11px] font-semibold text-rose-700 hover:text-rose-800 cursor-pointer"
                  >
                    Reset Template
                  </button>
                </div>
                <textarea
                  rows={9}
                  required
                  placeholder="State your formal reason for leaving, career transition, or personal reasons..."
                  value={fileReason}
                  onChange={(e) => setFileReason(e.target.value)}
                  className="w-full px-3 py-2 text-xs leading-relaxed rounded-xl border border-slate-200 bg-white focus:outline-hidden focus:border-rose-600 focus:ring-1 focus:ring-rose-600"
                />
                      </div>

              <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-2.5">
                            <button
                              type="button"
                  onClick={() => setIsFileModalOpen(false)}
                  disabled={isSubmitting}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 transition cursor-pointer"
                >
                  Cancel
                </button>

                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-5 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-bold border border-rose-300 transition-all flex items-center gap-1.5 cursor-pointer shadow-2xs active:scale-95 disabled:opacity-50"
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Submitting...</span>
                    </>
                  ) : (
                    <>
                      <Send className="w-3.5 h-3.5" />
                      <span>Submit Resignation</span>
                    </>
                              )}
                            </button>
                      </div>
            </form>
                    </div>
        </div>
      )}

      {/* MODAL 2: Assign Notice Period (Admin & HR) */}
      {isNoticeModalOpen && selectedRecord && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-3 sm:p-4 bg-slate-900/15 backdrop-blur-xs animate-in fade-in duration-200">
          <div
            className="bg-white rounded-2xl sm:rounded-3xl border border-slate-200/80 shadow-2xl w-full max-w-md max-h-[90vh] flex flex-col overflow-hidden my-auto animate-in zoom-in-95 duration-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl text-amber-800 border border-amber-200 flex items-center justify-center font-bold">
                  <Clock className="w-4 h-4" />
              </div>
                        <div>
                  <h3 className="text-sm font-bold text-slate-900">Assign Notice Period</h3>
                  <p className="text-[11px] text-slate-400">For {selectedRecord.employeeName}</p>
                </div>
                        </div>
                        <button
                type="button"
                onClick={() => setIsNoticeModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition cursor-pointer"
                        >
                <X className="w-4 h-4" />
                        </button>
                      </div>

            <form onSubmit={handleAssignNotice} className="p-6 space-y-4 overflow-y-auto">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Notice Days</label>
                <input
                  type="number"
                  min={0}
                  max={180}
                  value={assignNoticeDays}
                  onChange={(e) => setAssignNoticeDays(Number(e.target.value))}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 bg-white font-medium text-slate-800"
                />
                  </div>

              <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setIsNoticeModalOpen(false)}
                  disabled={isSubmitting}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 transition cursor-pointer"
                >
                  Cancel
                </button>

                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-5 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold transition flex items-center gap-1.5 cursor-pointer shadow-xs"
                >
                  {isSubmitting ? 'Saving...' : 'Update Notice'}
                </button>
            </div>
            </form>
            </div>
        </div>
      )}

      {/* MODAL 3: Departmental Clearance Checklist (Admin & HR) */}
      {isClearanceModalOpen && selectedRecord && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-3 sm:p-4 bg-slate-900/15 backdrop-blur-xs animate-in fade-in duration-200">
          <div
            className="bg-white rounded-2xl sm:rounded-3xl border border-slate-200/80 shadow-2xl w-full max-w-md max-h-[90vh] flex flex-col overflow-hidden my-auto animate-in zoom-in-95 duration-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl text-blue-800 border border-blue-200 flex items-center justify-center font-bold">
                  <ShieldCheck className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900">Clearance Checklist</h3>
                  <p className="text-[11px] text-slate-400">Departmental sign-offs for {selectedRecord.employeeName}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsClearanceModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleUpdateClearance} className="p-6 space-y-4 overflow-y-auto">
              <div className="space-y-3">
                <label className="flex items-center gap-3 p-3 rounded-xl border border-slate-200 bg-slate-50/50 hover:bg-slate-50 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={clearanceState.itAssets}
                    onChange={(e) => setClearanceState((p) => ({ ...p, itAssets: e.target.checked }))}
                    className="w-4 h-4 rounded text-blue-600 border-slate-300 focus:ring-blue-500"
                  />
              <div>
                    <span className="text-xs font-bold text-slate-800 block">IT Hardware &amp; Assets Returned</span>
                    <span className="text-[10px] text-slate-400">Laptop, security keys, monitors and accessories</span>
              </div>
                </label>

                <label className="flex items-center gap-3 p-3 rounded-xl border border-slate-200 bg-slate-50/50 hover:bg-slate-50 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={clearanceState.finance}
                    onChange={(e) => setClearanceState((p) => ({ ...p, finance: e.target.checked }))}
                    className="w-4 h-4 rounded text-blue-600 border-slate-300 focus:ring-blue-500"
                  />
              <div>
                    <span className="text-xs font-bold text-slate-800 block">Finance Dues &amp; Claims Cleared</span>
                    <span className="text-[10px] text-slate-400">Salary advances, expense reimbursements verified</span>
              </div>
                </label>

                <label className="flex items-center gap-3 p-3 rounded-xl border border-slate-200 bg-slate-50/50 hover:bg-slate-50 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={clearanceState.hrExit}
                    onChange={(e) => setClearanceState((p) => ({ ...p, hrExit: e.target.checked }))}
                    className="w-4 h-4 rounded text-blue-600 border-slate-300 focus:ring-blue-500"
                  />
              <div>
                    <span className="text-xs font-bold text-slate-800 block">HR Exit Interview Completed</span>
                    <span className="text-[10px] text-slate-400">Formal feedback received and documentation archived</span>
                  </div>
                </label>

                <label className="flex items-center gap-3 p-3 rounded-xl border border-slate-200 bg-slate-50/50 hover:bg-slate-50 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={clearanceState.handover}
                    onChange={(e) => setClearanceState((p) => ({ ...p, handover: e.target.checked }))}
                    className="w-4 h-4 rounded text-blue-600 border-slate-300 focus:ring-blue-500"
                  />
                  <div>
                    <span className="text-xs font-bold text-slate-800 block">Knowledge Transfer &amp; Handover</span>
                    <span className="text-[10px] text-slate-400">Project repos, client credentials and documents handed over</span>
                  </div>
                </label>
              </div>

              <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setIsClearanceModalOpen(false)}
                  disabled={isSubmitting}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 transition cursor-pointer"
                >
                  Cancel
                </button>

                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold transition flex items-center gap-1.5 cursor-pointer shadow-xs"
                >
                  {isSubmitting ? 'Saving...' : 'Save Clearance'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Approve Resignation Confirmation Popup */}
      {approveConfirmRecord && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center p-3 sm:p-4 bg-slate-900/15 backdrop-blur-xs animate-in fade-in duration-200"
          onClick={() => !isSubmitting && setApproveConfirmRecord(null)}
        >
          <div
            className="bg-white rounded-2xl sm:rounded-3xl border border-slate-200/80 shadow-2xl w-full max-w-md max-h-[90vh] flex flex-col overflow-hidden my-auto animate-in zoom-in-95 duration-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl text-emerald-700 border border-emerald-200 flex items-center justify-center font-bold">
                  <CheckCircle2 className="w-4 h-4" />
              </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900">Approve Resignation</h3>
                  <p className="text-[11px] text-slate-400">Confirm employee separation &amp; relieving</p>
                </div>
              </div>
                <button
                type="button"
                disabled={isSubmitting}
                onClick={() => setApproveConfirmRecord(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition cursor-pointer disabled:opacity-50"
              >
                <X className="w-4 h-4" />
                </button>
            </div>

            <div className="p-6 space-y-4 overflow-y-auto">
              <p className="text-xs text-slate-600 leading-relaxed">
                Are you sure you want to approve separation and relieving for{' '}
                <strong className="text-slate-900">{approveConfirmRecord.employeeName}</strong>?
              </p>

              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/80 space-y-1.5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-slate-500">Employee</span>
                  <span className="font-semibold text-slate-800">{approveConfirmRecord.employeeName}</span>
                </div>
                {approveConfirmRecord.employeeCode && (
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500">Employee ID</span>
                    <span className="font-mono text-slate-700">{approveConfirmRecord.employeeCode}</span>
                  </div>
                )}
                {approveConfirmRecord.lastWorkingDay && (
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500">Last Working Date</span>
                    <span className="font-medium text-slate-800">{approveConfirmRecord.lastWorkingDay}</span>
                  </div>
                )}
              </div>

              {actionError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{actionError}</span>
              </div>
              )}

              <div className="pt-2 border-t border-slate-100 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setApproveConfirmRecord(null)}
                  disabled={isSubmitting}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 transition cursor-pointer disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={confirmApproveResignation}
                  disabled={isSubmitting}
                  className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition flex items-center gap-1.5 cursor-pointer shadow-xs disabled:opacity-60"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>{isSubmitting ? 'Approving...' : 'Confirm & Approve'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
