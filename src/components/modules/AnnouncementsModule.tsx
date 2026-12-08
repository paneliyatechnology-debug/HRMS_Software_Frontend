'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { BouncingDotsLoader } from '../common/BouncingDotsLoader';
import { useCompanyLive } from '../../lib/useCompanyLive';
import {
  Megaphone,
  Bell,
  Plus,
  Trash2,
  Search,
  Filter,
  RefreshCw,
  Clock,
  AlertCircle,
  CheckCircle2,
  Users,
  Building2,
  Sparkles,
  X,
  Send,
  Loader2,
  Calendar,
  CalendarDays,
  User,
  ChevronDown,
  ShieldAlert,
} from 'lucide-react';
import { Employee } from '../../types/hrms';
import { useAuth } from '../../context/AuthContext';
import { api } from '../../lib/api';
import { canManageNotices } from '../../lib/rolePermissions';
import { ThemedSelect } from '../common/ThemedControls';

interface AnnouncementsModuleProps {
  employees?: Employee[];
  portalMode?: 'employee' | 'admin';
}

interface NoticeBoardItem {
  id: string;
  title: string;
  content: string;
  priority?: 'URGENT' | 'HIGH' | 'NORMAL' | 'LOW' | string;
  targetAudience?: string;
  departmentName?: string;
  targetEmployeeId?: string;
  createdAt?: string;
  authorName?: string;
  authorRole?: string;
}

interface UserNoticeAlert {
  id: string;
  kind?: string;
  title: string;
  message: string;
  module?: string;
  createdAt?: string;
}

export const AnnouncementsModule: React.FC<AnnouncementsModuleProps> = ({
  employees = [],
  portalMode = 'admin',
}) => {
  const { user } = useAuth();
  const userRole = (user?.role || 'EMPLOYEE').toUpperCase();
  const canPublish = canManageNotices(user);

  const [activeTab, setActiveTab] = useState<'board' | 'alerts'>('board');
  const [boardNotices, setBoardNotices] = useState<NoticeBoardItem[]>([]);
  const [userAlerts, setUserAlerts] = useState<UserNoticeAlert[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Search & Filter state
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedPriority, setSelectedPriority] = useState<string>('ALL');

  // Create Notice Modal state
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [successToast, setSuccessToast] = useState<string | null>(null);

  // Notice form
  const [noticeTitle, setNoticeTitle] = useState('');
  const [noticeContent, setNoticeContent] = useState('');
  const [noticePriority, setNoticePriority] = useState<'NORMAL' | 'HIGH' | 'URGENT' | 'LOW'>('NORMAL');
  const [targetAudience, setTargetAudience] = useState<'ALL' | 'DEPARTMENT' | 'SPECIFIC'>('ALL');
  const [targetDepartment, setTargetDepartment] = useState('');
  const [targetEmployeeId, setTargetEmployeeId] = useState('');

  // Fetch real notices from backend
  const loadNotices = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const [boardRes, alertsRes] = await Promise.allSettled([
        api.getAnnouncements(),
        api.listNotices(),
      ]);

      if (boardRes.status === 'fulfilled') {
        const rawBoard = Array.isArray(boardRes.value) ? boardRes.value : [];
        const formattedBoard: NoticeBoardItem[] = rawBoard.map((item: any) => ({
          id: String(item.id || item._id || Math.random()),
          title: item.title || 'Untitled Notice',
          content: item.content || item.message || item.description || '',
          priority: (item.priority || 'NORMAL').toUpperCase(),
          targetAudience: item.targetAudience || 'ALL',
          departmentName: item.departmentName || item.department || '',
          targetEmployeeId: item.targetEmployeeId || '',
          createdAt: item.createdAt || item.date || new Date().toISOString(),
          authorName: item.authorName || item.createdBy || (userRole === 'ADMIN' ? 'Company Administration' : 'Management'),
          authorRole: item.authorRole || 'Official Bulletin',
        }));
        setBoardNotices(formattedBoard);
      } else {
        setBoardNotices([]);
      }

      if (alertsRes.status === 'fulfilled') {
        const rawAlerts = Array.isArray(alertsRes.value) ? alertsRes.value : [];
        setUserAlerts(rawAlerts);
      } else {
        setUserAlerts([]);
      }
    } catch (err: any) {
      setError(err?.message || 'Could not load notices from server.');
    } finally {
      setIsLoading(false);
    }
  }, [userRole]);

  useEffect(() => {
    loadNotices();
  }, [loadNotices]);
  useCompanyLive(['announcements', 'employees'], loadNotices);

  // Handle Create Notice Submit
  const handleCreateNotice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!noticeTitle.trim()) {
      setSubmitError('Notice title is required.');
      return;
    }
    if (!noticeContent.trim()) {
      setSubmitError('Notice content is required.');
      return;
    }

    setIsSubmitting(true);
    setSubmitError(null);
    try {
      await api.createAnnouncement({
        title: noticeTitle.trim(),
        content: noticeContent.trim(),
        priority: noticePriority,
        targetAudience,
        departmentName: targetAudience === 'DEPARTMENT' ? targetDepartment : undefined,
        targetEmployeeId: targetAudience === 'SPECIFIC' ? targetEmployeeId : undefined,
      });

      setSuccessToast('Notice published successfully to the company board!');
      setTimeout(() => setSuccessToast(null), 4000);
      setIsCreateModalOpen(false);
      setNoticeTitle('');
      setNoticeContent('');
      setNoticePriority('NORMAL');
      setTargetAudience('ALL');
      setTargetDepartment('');
      setTargetEmployeeId('');
      await loadNotices();
    } catch (err: any) {
      setSubmitError(err?.message || 'Failed to publish notice. Please check your inputs.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const [confirmAction, setConfirmAction] = useState<
    | { type: 'delete-notice'; id: string; title?: string }
    | { type: 'clear-alerts' }
    | null
  >(null);
  const [confirmBusy, setConfirmBusy] = useState(false);

  // Handle Delete Board Notice (opens UI confirmation modal)
  const handleDeleteNotice = (id: string, e: React.MouseEvent, title?: string) => {
    e.stopPropagation();
    setConfirmAction({ type: 'delete-notice', id, title });
  };

  // Handle Dismiss Personal Notice
  const handleDismissNotice = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      await api.dismissNotice(id);
      setUserAlerts((prev) => prev.filter((a) => a.id !== id));
    } catch (err: any) {
      setError(err?.message || 'Could not dismiss notice.');
    }
  };

  // Handle Clear All Alerts (opens UI confirmation modal)
  const handleClearAllAlerts = () => {
    setConfirmAction({ type: 'clear-alerts' });
  };

  const executeConfirmAction = async () => {
    if (!confirmAction) return;
    setConfirmBusy(true);
    try {
      if (confirmAction.type === 'delete-notice') {
        const targetId = confirmAction.id;
        await api.deleteAnnouncement(targetId);
        setBoardNotices((prev) => prev.filter((n) => n.id !== targetId));
        setSuccessToast('Notice removed from the board.');
        setTimeout(() => setSuccessToast(null), 3000);
      } else {
        await api.clearNotices();
        setUserAlerts([]);
        setSuccessToast('All personal notices cleared.');
        setTimeout(() => setSuccessToast(null), 3000);
      }
      setConfirmAction(null);
    } catch (err: any) {
      setError(err?.message || 'Action failed. Please try again.');
      setConfirmAction(null);
    } finally {
      setConfirmBusy(false);
    }
  };

  // Filtered Board Notices
  const filteredBoardNotices = boardNotices.filter((notice) => {
    const q = searchQuery.toLowerCase().trim();
    const matchesSearch = !q || notice.title.toLowerCase().includes(q) || notice.content.toLowerCase().includes(q);
    const matchesPriority = selectedPriority === 'ALL' || notice.priority === selectedPriority;
    return matchesSearch && matchesPriority;
  });

  const getPriorityBadge = (priority?: string) => {
    const p = (priority || 'NORMAL').toUpperCase();
    if (p === 'URGENT') {
      return (
        <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-rose-50 text-rose-700 border border-rose-200/80 inline-flex items-center gap-1">
          Urgent
        </span>
      );
    }
    if (p === 'HIGH') {
      return (
        <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[#DCFCE7] text-[#166534]">
          High Priority
        </span>
      );
    }
    if (p === 'LOW') {
      return (
        <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-slate-100 text-[#64748B]">
          Low Priority
        </span>
      );
    }
    return (
      <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-amber-50 text-amber-700">
        Medium Priority
      </span>
    );
  };

  const formatDate = (isoStr?: string) => {
    if (!isoStr) return 'Recently';
    try {
      const d = new Date(isoStr);
      if (isNaN(d.getTime())) return isoStr;
      return d.toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return isoStr;
    }
  };

  return (
    <div className="relative overflow-hidden flex flex-col flex-1 min-h-0 gap-5 w-full rounded-[20px] bg-[#F0F9F4] p-6 select-none">
      {/* Subtle decorative top-right wave */}
      <img
        src="/images/notices/notice-wave.svg"
        alt=""
        aria-hidden="true"
        className="hidden sm:block absolute top-0 right-0 w-[420px] max-w-none h-auto pointer-events-none select-none opacity-85"
      />

      {/* Toast Notification */}
      {successToast && (
        <div className="fixed top-5 right-5 z-50 p-4 rounded-2xl bg-[#14532D] text-white shadow-xl flex items-center gap-3 border border-emerald-700 animate-in fade-in slide-in-from-top-4">
          <CheckCircle2 className="w-5 h-5 text-emerald-300 shrink-0" />
          <span className="text-xs font-semibold">{successToast}</span>
        </div>
      )}

      {/* 1. Compact Page Header */}
      <div className="relative z-10 flex items-center gap-3.5 shrink-0">
        <div className="w-11 h-11 rounded-xl bg-[#DCFCE7] border border-[#CBEAD8] text-[#166534] flex items-center justify-center shrink-0">
          <Megaphone className="w-5 h-5" />
        </div>
        <div className="min-w-0">
          <h1 className="text-xl font-bold text-[#111827] tracking-tight truncate">
            Notice Board &amp; Circulars
          </h1>
          <p className="text-xs text-[#64748B] mt-0.5 truncate">
            Manage company notices, circulars, and important announcements.
          </p>
        </div>
      </div>

      {/* 2. Notice Control Card */}
      <div className="relative z-10 bg-white rounded-[18px] border border-[#E2E8E5] p-4 sm:p-5 shadow-2xs shrink-0">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#EEF2F0]">
          <span className="px-3 py-1.5 rounded-full text-xs font-bold bg-[#DCFCE7] text-[#166534]">
            {boardNotices.length} Live {boardNotices.length === 1 ? 'Notice' : 'Notices'}
          </span>

          <div className="flex items-center gap-2.5 ml-auto">
            <button
              type="button"
              onClick={loadNotices}
              disabled={isLoading}
              className="w-[42px] h-[42px] rounded-[12px] border border-[#E2E8E5] bg-white hover:bg-slate-50 text-[#64748B] transition-colors flex items-center justify-center cursor-pointer"
              title="Refresh Notices"
            >
              <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
            </button>

            {canPublish && (
              <button
                type="button"
                onClick={() => setIsCreateModalOpen(true)}
                className="h-[42px] px-4 rounded-[12px] bg-[#166534] hover:bg-[#14532D] text-white font-semibold text-xs shadow-2xs transition-colors inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Publish Notice</span>
              </button>
            )}
          </div>
        </div>

        {/* Second Row: Tabs + Search & Priority Filter */}
        <div className="mt-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setActiveTab('board')}
              className={`h-[42px] px-4 rounded-[12px] text-xs font-semibold transition-colors cursor-pointer inline-flex items-center gap-2 ${
                activeTab === 'board'
                  ? 'bg-[#DCFCE7] text-[#166534] border border-[#BCEAD0]'
                  : 'bg-[#F3F4F6] text-[#4B5563] border border-transparent hover:bg-slate-200/70'
              }`}
            >
              <Megaphone className="w-4 h-4" />
              <span>Company Board ({boardNotices.length})</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('alerts')}
              className={`h-[42px] px-4 rounded-[12px] text-xs font-semibold transition-colors cursor-pointer inline-flex items-center gap-2 ${
                activeTab === 'alerts'
                  ? 'bg-[#DCFCE7] text-[#166534] border border-[#BCEAD0]'
                  : 'bg-[#F3F4F6] text-[#4B5563] border border-transparent hover:bg-slate-200/70'
              }`}
            >
              <Bell className="w-4 h-4" />
              <span>Personal Alerts ({userAlerts.length})</span>
            </button>
          </div>

          {activeTab === 'board' && (
            <div className="flex flex-wrap sm:flex-nowrap items-center gap-2.5 w-full lg:w-auto">
              <div className="relative flex-1 sm:w-64 min-w-[160px]">
                <Search className="w-4 h-4 text-[#64748B] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="Search notices..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full h-[42px] pl-10 pr-3 text-xs rounded-[12px] border border-[#E2E8E5] bg-[#F6F8F7] text-[#111827] placeholder-[#64748B] focus:bg-white focus:outline-hidden focus:border-[#166534]"
                />
              </div>

              <div className="relative shrink-0">
                <ThemedSelect
                  value={selectedPriority}
                  onChange={(e) => setSelectedPriority(e.target.value)}
                  className="h-[42px] w-[150px] pl-3.5 pr-8 text-xs rounded-[12px] border border-[#E2E8E5] bg-[#F6F8F7] font-medium text-[#111827] cursor-pointer"
                >
                  <option value="ALL">All Priorities</option>
                  <option value="URGENT">Urgent Only</option>
                  <option value="HIGH">High Priority</option>
                  <option value="NORMAL">Medium Priority</option>
                  <option value="LOW">Low Priority</option>
                </ThemedSelect>
              </div>
            </div>
          )}

          {activeTab === 'alerts' && userAlerts.length > 0 && (
            <button
              type="button"
              onClick={handleClearAllAlerts}
              className="text-xs font-semibold text-rose-600 hover:text-rose-700 hover:underline flex items-center gap-1 cursor-pointer self-start lg:self-center"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Clear All Alerts</span>
            </button>
          )}
        </div>
      </div>

      {/* Main Content Area (Scrollable List) */}
      <div className="relative z-10 flex-1 min-h-0 overflow-y-auto pr-0.5 pb-2 [scrollbar-width:thin]">
      {isLoading ? (
        <div className="p-12 text-center bg-white rounded-[16px] border border-[#E2E8E5] shadow-2xs space-y-3">
          <BouncingDotsLoader size="md" colorClass="bg-[#166534]" className="mx-auto mb-2" />
          <p className="text-xs font-bold text-[#111827]">Loading company notices...</p>
          <p className="text-[11px] text-[#64748B]">Fetching latest bulletins from organization server</p>
        </div>
      ) : error ? (
        <div className="p-8 text-center bg-white rounded-[16px] border border-rose-200 text-rose-800 space-y-3">
          <AlertCircle className="w-7 h-7 text-rose-600 mx-auto" />
          <p className="text-xs font-bold">{error}</p>
          <button
            type="button"
            onClick={loadNotices}
            className="px-4 py-2 rounded-[12px] bg-rose-100 text-rose-800 text-xs font-bold hover:bg-rose-200 transition cursor-pointer"
          >
            Retry Loading
          </button>
        </div>
      ) : activeTab === 'board' ? (
        filteredBoardNotices.length === 0 ? (
          <div className="bg-white rounded-[16px] border border-[#E2E8E5] p-12 text-center space-y-3 shadow-2xs">
            <div className="w-12 h-12 rounded-2xl bg-[#DCFCE7] text-[#166534] flex items-center justify-center mx-auto">
              <Megaphone className="w-6 h-6" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-[#111827]">No Bulletins on the Board</h3>
              <p className="text-xs text-[#64748B] mt-1 max-w-sm mx-auto">
                {searchQuery || selectedPriority !== 'ALL'
                  ? 'No notices match your current filters. Try resetting the search query.'
                  : 'There are currently no active announcements published for your organization.'}
              </p>
            </div>
            {canPublish && !searchQuery && selectedPriority === 'ALL' && (
              <button
                type="button"
                onClick={() => setIsCreateModalOpen(true)}
                className="mt-2 h-[42px] px-4 rounded-[12px] bg-[#166534] hover:bg-[#14532D] text-white text-xs font-semibold transition inline-flex items-center gap-1.5 cursor-pointer shadow-2xs"
              >
                <Plus className="w-4 h-4" />
                <span>Post First Notice</span>
              </button>
            )}
          </div>
        ) : (
          <div className="space-y-3">
            {filteredBoardNotices.map((notice) => {
              const categoryLabel =
                notice.departmentName ||
                (notice.targetAudience && notice.targetAudience !== 'ALL' ? notice.targetAudience : 'Management');

              return (
                <div
                  key={notice.id}
                  className="bg-white rounded-[16px] border border-[#E2E8E5] px-5 py-4 shadow-2xs hover:border-[#CBEAD8] transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4"
                >
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-sm font-bold text-[#111827] leading-snug break-words">
                        {notice.title}
                      </h3>
                      {getPriorityBadge(notice.priority)}
                      <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[#DCFCE7] text-[#166534]">
                        {categoryLabel}
                      </span>
                    </div>
                    {notice.content && (
                      <p className="text-xs text-[#64748B] whitespace-pre-wrap break-words leading-relaxed">
                        {notice.content}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center justify-between sm:justify-end gap-3 sm:gap-4 shrink-0 text-xs text-[#64748B] font-medium pt-1 sm:pt-0">
                    <div className="flex flex-wrap items-center gap-3 sm:gap-4">
                      <span className="inline-flex items-center gap-1.5">
                        <User className="w-4 h-4 text-[#64748B] shrink-0" />
                        <span className="truncate max-w-[160px]">{notice.authorName || 'Administration'}</span>
                      </span>
                      <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                        <CalendarDays className="w-4 h-4 text-[#64748B] shrink-0" />
                        <span>{formatDate(notice.createdAt)}</span>
                      </span>
                    </div>

                    {canPublish && (
                      <button
                        type="button"
                        onClick={(e) => handleDeleteNotice(notice.id, e, notice.title)}
                        className="p-2 rounded-[10px] text-[#64748B] hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer shrink-0"
                        title="Delete Notice"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )
      ) : (
        /* Alerts & Personal System Notifications Tab */
        userAlerts.length === 0 ? (
          <div className="bg-white rounded-2xl border border-slate-200/80 p-12 text-center space-y-3 shadow-xs">
            <div className="w-12 h-12 rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center mx-auto">
              <Bell className="w-6 h-6" />
            </div>
            <h3 className="text-sm font-bold text-slate-900">All Caught Up!</h3>
            <p className="text-xs text-slate-400 max-w-sm mx-auto">
              You do not have any pending personal notifications or administrative notices right now.
            </p>
          </div>
        ) : (
          <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs divide-y divide-slate-100 overflow-hidden">
            {userAlerts.map((alert) => (
              <div
                key={alert.id}
                className="p-4 sm:p-5 flex items-start justify-between gap-4 hover:bg-slate-50/70 transition-colors"
              >
                <div className="flex items-start gap-3.5 min-w-0">
                  <div className="w-9 h-9 rounded-xl bg-amber-50 text-amber-700 border border-amber-200 flex items-center justify-center shrink-0 mt-0.5">
                    <Bell className="w-4 h-4" />
                  </div>
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <h4 className="text-xs font-bold text-slate-900 truncate">{alert.title}</h4>
                      {alert.module && (
                        <span className="px-1.5 py-0.2 rounded text-[9px] font-bold bg-slate-100 text-slate-600 uppercase">
                          {alert.module}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-600 leading-relaxed whitespace-pre-wrap">
                      {alert.message}
                    </p>
                    {alert.createdAt && (
                      <p className="text-[10px] text-slate-400 mt-1">
                        {formatDate(alert.createdAt)}
                      </p>
                    )}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={(e) => handleDismissNotice(alert.id, e)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition cursor-pointer shrink-0"
                  title="Dismiss notification"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        )
      )}
      </div>

      {/* Publish Notice Modal */}
      {isCreateModalOpen && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-3 sm:p-4 bg-slate-900/15 backdrop-blur-xs animate-in fade-in duration-200">
          <div
            className="bg-white rounded-2xl sm:rounded-3xl border border-slate-200/80 shadow-2xl w-full max-w-lg max-h-[90vh] flex flex-col overflow-hidden my-auto animate-in zoom-in-95 duration-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-emerald-100 text-emerald-800 flex items-center justify-center font-bold">
                  <Megaphone className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900">Publish New Notice</h3>
                  <p className="text-[11px] text-slate-400">Post an announcement to the workforce board</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsCreateModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateNotice} className="p-6 space-y-4 overflow-y-auto">
              {submitError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                  <span>{submitError}</span>
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Notice Headline *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Quarterly All-Hands Meeting or Office Maintenance Notice"
                  value={noticeTitle}
                  onChange={(e) => setNoticeTitle(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 bg-white focus:outline-hidden focus:border-emerald-600 focus:ring-1 focus:ring-emerald-600"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Notice Message / Details *</label>
                <textarea
                  rows={4}
                  required
                  placeholder="Enter the full announcement text, instructions, and meeting or deadline details..."
                  value={noticeContent}
                  onChange={(e) => setNoticeContent(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 bg-white focus:outline-hidden focus:border-emerald-600 focus:ring-1 focus:ring-emerald-600"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Priority Level</label>
                  <ThemedSelect
                    value={noticePriority}
                    onChange={(e) => setNoticePriority(e.target.value as any)}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 bg-white font-medium text-slate-700 cursor-pointer"
                  >
                    <option value="NORMAL">Standard Bulletin</option>
                    <option value="HIGH">High Priority</option>
                    <option value="URGENT">Urgent Action Required</option>
                    <option value="LOW">Low / Information</option>
                  </ThemedSelect>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Audience</label>
                  <ThemedSelect
                    value={targetAudience}
                    onChange={(e) => setTargetAudience(e.target.value as any)}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 bg-white font-medium text-slate-700 cursor-pointer"
                  >
                    <option value="ALL">All Company Staff</option>
                    <option value="DEPARTMENT">Specific Department</option>
                    <option value="SPECIFIC">Single Employee</option>
                  </ThemedSelect>
                </div>
              </div>

              {targetAudience === 'DEPARTMENT' && (
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Target Department</label>
                  <input
                    type="text"
                    placeholder="e.g. Engineering, Sales, Human Resources"
                    value={targetDepartment}
                    onChange={(e) => setTargetDepartment(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 bg-white focus:outline-hidden focus:border-emerald-600"
                  />
                </div>
              )}

              {targetAudience === 'SPECIFIC' && (
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Target Employee</label>
                  <ThemedSelect
                    value={targetEmployeeId}
                    onChange={(e) => setTargetEmployeeId(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 bg-white font-medium text-slate-700 cursor-pointer"
                  >
                    <option value="">Select Employee...</option>
                    {employees.map((emp) => (
                      <option key={emp.id} value={emp.id}>
                        {emp.firstName} {emp.lastName} ({emp.employeeCode || emp.id})
                      </option>
                    ))}
                  </ThemedSelect>
                </div>
              )}

              <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setIsCreateModalOpen(false)}
                  disabled={isSubmitting}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 transition cursor-pointer"
                >
                  Cancel
                </button>

                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-5 py-2 rounded-xl bg-[#1b4332] hover:bg-[#2d6a4f] text-white text-xs font-bold transition flex items-center gap-1.5 cursor-pointer shadow-xs active:scale-95 disabled:opacity-50"
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Publishing...</span>
                    </>
                  ) : (
                    <>
                      <Send className="w-3.5 h-3.5" />
                      <span>Post Notice</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* Confirm Delete / Clear UI Modal */}
      {confirmAction && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-[100] flex items-center justify-center p-3 sm:p-4 bg-slate-900/15 backdrop-blur-xs animate-in fade-in duration-200"
          onClick={() => !confirmBusy && setConfirmAction(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl sm:rounded-3xl border border-slate-200/80 shadow-2xl w-full max-w-sm p-6 space-y-4 animate-in zoom-in-95 duration-200"
          >
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-rose-50 text-rose-600 border border-rose-200 flex items-center justify-center shrink-0">
                <Trash2 className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-slate-900">
                  {confirmAction.type === 'delete-notice' ? 'Delete Notice' : 'Clear All Alerts'}
                </h3>
                <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                  {confirmAction.type === 'delete-notice'
                    ? `Are you sure you want to delete${confirmAction.title ? ` "${confirmAction.title}"` : ' this notice'} from the board?`
                    : 'Are you sure you want to clear all your personal notices?'}
                </p>
              </div>
            </div>

            <div className="pt-2 border-t border-slate-100 flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={confirmBusy}
                onClick={() => setConfirmAction(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 transition cursor-pointer disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={confirmBusy}
                onClick={executeConfirmAction}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold transition flex items-center gap-1.5 cursor-pointer shadow-xs disabled:opacity-50"
              >
                {confirmBusy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>{confirmAction.type === 'delete-notice' ? 'Delete' : 'Clear All'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
