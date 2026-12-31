'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bell,
  BellRing,
  CalendarDays,
  CalendarCheck,
  CheckCheck,
  ClipboardList,
  MessageCircle,
  CircleDollarSign,
  FileText,
  Trash2,
  UserCheck,
  X,
  Building2,
  LifeBuoy,
} from 'lucide-react';
import { AppNotice, useSocket } from '../../context/SocketContext';
import { ThemedDatePicker } from '../modals/LeaveModal';

interface NotificationsModuleProps {
  onNavigateModule?: (module: string) => void;
}

type FilterTab = 'All' | 'Unread' | 'Leave' | 'Tasks' | 'Chat' | 'Other';

function toLocalDateKey(isoOrDate?: string): string {
  const dt = isoOrDate ? new Date(isoOrDate) : new Date();
  if (Number.isNaN(dt.getTime())) return '';
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getDateHeading(dateKey: string): string {
  if (!dateKey) return 'Earlier';
  const now = new Date();
  const todayKey = toLocalDateKey(now.toISOString());
  if (dateKey === todayKey) return 'Today';
  const yest = new Date(now);
  yest.setDate(yest.getDate() - 1);
  if (dateKey === toLocalDateKey(yest.toISOString())) return 'Yesterday';
  const [y, m, d] = dateKey.split('-').map(Number);
  if (!y || !m || !d) return dateKey;
  return new Date(y, m - 1, d).toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function formatRelativeTime(isoOrDate?: string): string {
  if (!isoOrDate) return 'Just now';
  const ts = Date.parse(isoOrDate);
  if (Number.isNaN(ts)) return isoOrDate;
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} min ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr} hour${diffHr > 1 ? 's' : ''} ago`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay === 1) return 'Yesterday';
  if (diffDay < 30) return `${diffDay} days ago`;
  return new Date(ts).toLocaleDateString();
}

function resolveNoticeCategory(notice: AppNotice): 'Leave' | 'Tasks' | 'Chat' | 'Other' {
  const mod = (notice.module || '').toLowerCase();
  if (notice.kind === 'leave' || mod.includes('leave')) return 'Leave';
  if (notice.kind === 'task' || mod.includes('task')) return 'Tasks';
  if (notice.kind === 'message' || mod.includes('chat')) return 'Chat';
  return 'Other';
}

function getNoticeIcon(notice: AppNotice) {
  const mod = (notice.module || '').toLowerCase();
  if (notice.kind === 'leave' || mod.includes('leave')) {
    return <CalendarCheck className="w-5 h-5 text-[#166534]" />;
  }
  if (notice.kind === 'message' || mod.includes('chat')) {
    return <MessageCircle className="w-5 h-5 text-[#166534]" />;
  }
  if (notice.kind === 'task' || mod.includes('task')) {
    return <ClipboardList className="w-5 h-5 text-[#166534]" />;
  }
  if (notice.kind === 'company' || mod.includes('compan')) {
    return <Building2 className="w-5 h-5 text-[#166534]" />;
  }
  if (notice.kind === 'order' || mod.includes('order') || mod.includes('payroll') || mod.includes('payslip')) {
    return <CircleDollarSign className="w-5 h-5 text-[#166534]" />;
  }
  if (notice.kind === 'support' || mod.includes('support')) {
    return <LifeBuoy className="w-5 h-5 text-[#166534]" />;
  }
  if (mod.includes('recruit')) {
    return <UserCheck className="w-5 h-5 text-[#166534]" />;
  }
  if (mod.includes('announce') || mod.includes('document')) {
    return <FileText className="w-5 h-5 text-[#166534]" />;
  }
  return <BellRing className="w-5 h-5 text-[#166534]" />;
}

export const NotificationsModule: React.FC<NotificationsModuleProps> = ({
  onNavigateModule,
}) => {
  const {
    notices,
    noticesLoading,
    noticesError,
    readNoticeIds,
    unreadNoticesCount,
    hasMoreNotices,
    markNoticeRead,
    markAllNoticesRead,
    deleteNotice,
    clearAllNotices,
    refreshNotices,
    loadMoreNotices,
    fcmPermission,
    fcmConfigured,
    fcmEnabled,
    fcmBusy,
    fcmError,
    enablePushNotifications,
    disablePushNotifications,
  } = useSocket();
  const [activeTab, setActiveTab] = useState<FilterTab>('All');
  const [selectedDate, setSelectedDate] = useState<string>('');
  const dateInputRef = useRef<HTMLInputElement>(null);

  const todayDateKey = useMemo(() => toLocalDateKey(), []);
  const yesterdayDateKey = useMemo(() => {
    const dt = new Date();
    dt.setDate(dt.getDate() - 1);
    return toLocalDateKey(dt.toISOString());
  }, []);

  useEffect(() => {
    void refreshNotices();
  }, []);

  useEffect(() => {
    if (unreadNoticesCount > 0) {
      markAllNoticesRead();
    }
  }, [unreadNoticesCount, markAllNoticesRead]);

  const tabs: Array<{ id: FilterTab; label: string }> = [
    { id: 'All', label: 'All' },
    { id: 'Unread', label: 'Unread' },
    { id: 'Leave', label: 'Leave' },
    { id: 'Tasks', label: 'Tasks' },
    { id: 'Chat', label: 'Chat' },
  ];

  const filteredNotices = useMemo(() => {
    return notices.filter((notice) => {
      if (selectedDate) {
        const key = toLocalDateKey(notice.createdAt);
        if (key !== selectedDate) return false;
      }
      const isRead = readNoticeIds.includes(notice.id);
      if (activeTab === 'Unread') return !isRead;
      if (activeTab === 'All') return true;
      return resolveNoticeCategory(notice) === activeTab;
    });
  }, [notices, readNoticeIds, activeTab, selectedDate]);

  const groupedNotices = useMemo(() => {
    const groups: Array<{ dateKey: string; heading: string; items: AppNotice[] }> = [];
    const map = new Map<string, { dateKey: string; heading: string; items: AppNotice[] }>();
    for (const notice of filteredNotices) {
      const dateKey = toLocalDateKey(notice.createdAt);
      let group = map.get(dateKey);
      if (!group) {
        group = { dateKey, heading: getDateHeading(dateKey), items: [] };
        map.set(dateKey, group);
        groups.push(group);
      }
      group.items.push(notice);
    }
    return groups;
  }, [filteredNotices]);

  const handleViewNotice = (notice: AppNotice) => {
    markNoticeRead(notice.id);
    if (notice.module) {
      onNavigateModule?.(notice.module);
    }
  };

  return (
    <div className="relative min-h-full w-full bg-white flex flex-col animate-in fade-in select-none">
      {/* Push Notification Settings Bar (hidden once enabled) */}
      {!(fcmEnabled && fcmPermission === 'granted') && (
        <div className="relative z-10 bg-[#F4FAF6] border-b border-[#E2EAE5] px-3 sm:px-3 py-1 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-8 rounded-xl border border-[#CBEAD8] text-[#166534] flex items-center justify-center shrink-0">
              <BellRing className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-bold text-[#111827]">
                Browser Push Notifications ({fcmPermission === 'denied' ? 'Blocked in Browser' : fcmPermission === 'unsupported' ? 'Unsupported' : 'Disabled'})
              </p>
              <p className="text-[11px] text-[#64748B] mt-0.5">
                {fcmError
                  ? fcmError
                  : !fcmConfigured
                    ? 'Firebase Web credentials are not configured in .env.local yet.'
                    : fcmPermission === 'denied'
                      ? 'Notifications are blocked in your browser site settings.'
                      : 'Click Enable Notifications to receive push alerts on this device.'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={fcmBusy || fcmPermission === 'unsupported' || fcmPermission === 'denied' || !fcmConfigured}
              onClick={() => void enablePushNotifications()}
              className="h-[38px] px-4 rounded-[12px] bg-[#166534] hover:bg-[#14532D] text-white font-semibold text-xs cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {fcmBusy ? 'Enabling...' : 'Enable Notifications'}
            </button>
          </div>
        </div>
      )}

      {/* 3 & 4. Notification Filter Toolbar */}
      <div className="relative z-30 flex flex-wrap items-center justify-between gap-3 px-3 sm:px-3 py-1 border-b border-[#E2EAE5] bg-[#F8FBF9]">
        {/* Left: Category Tabs */}
        <div className="h-8 inline-flex items-center gap-1 px-1 rounded-[14px] bg-[#EAF1ED] border border-[#DDE7E1] overflow-x-auto max-w-full">
          {tabs.map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`h-[34px] px-3.5 rounded-[12px] text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer flex items-center gap-1.5 ${
                  isActive
                    ? 'bg-[#166534] text-white shadow-2xs'
                    : 'bg-transparent text-[#475569] hover:text-[#111827] hover:bg-white/60'
                }`}
              >
                <span>{tab.label}</span>
                {tab.id === 'Unread' && unreadNoticesCount > 0 && (
                  <span
                    className={`text-[10px] font-bold px-1.5 py-0.2 rounded-full leading-tight ${
                      isActive ? 'bg-white/20 text-white' : 'bg-[#E5F5EB] text-[#166534]'
                    }`}
                  >
                    {unreadNoticesCount}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Right: Date Filters + Clear */}
        <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 w-full sm:w-auto">
          <div className="flex items-center gap-2 flex-1 sm:flex-initial min-w-0">
            <div className="h-8 inline-flex items-center gap-0.5 sm:gap-1 px-1 sm:px-1.5 rounded-[14px] border border-[#E2EAE5] bg-white shadow-2xs min-w-0">
              <button
                type="button"
                onClick={() => setSelectedDate(selectedDate === todayDateKey ? '' : todayDateKey)}
                className={`h-[32px] px-2.5 sm:px-3 rounded-[10px] text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  selectedDate === todayDateKey
                    ? 'bg-[#166534] text-white'
                    : 'text-[#64748B] hover:bg-[#F6F8F7] hover:text-[#111827]'
                }`}
              >
                Today
              </button>
              <button
                type="button"
                onClick={() => setSelectedDate(selectedDate === yesterdayDateKey ? '' : yesterdayDateKey)}
                className={`h-[32px] px-2.5 sm:px-3 rounded-[10px] text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  selectedDate === yesterdayDateKey
                    ? 'bg-[#166534] text-white'
                    : 'text-[#64748B] hover:bg-[#F6F8F7] hover:text-[#111827]'
                }`}
              >
                Yesterday
              </button>
              <ThemedDatePicker
                id="notifications-date-picker"
                value={selectedDate && selectedDate !== todayDateKey && selectedDate !== yesterdayDateKey ? selectedDate : ''}
                maxDate={todayDateKey}
                onChange={setSelectedDate}
                placeholder="Pick Date"
                align="right"
                compact
              />
              {selectedDate && (
                <button
                  type="button"
                  onClick={() => setSelectedDate('')}
                  title="Clear date filter"
                  className="p-1 rounded-lg text-[#64748B] hover:text-[#111827] hover:bg-[#F6F8F7] cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          {unreadNoticesCount > 0 && (
            <button
              type="button"
              onClick={markAllNoticesRead}
              className="h-8 inline-flex items-center gap-1.5 px-4 rounded-[12px] border border-[#E2EAE5] bg-white hover:bg-[#F6F8F7] text-[#111827] font-semibold text-xs shadow-2xs transition-colors cursor-pointer"
            >
              <CheckCheck className="w-4 h-4 text-[#166534]" />
              <span>Mark all read</span>
            </button>
          )}
          {notices.length > 0 && (
            <button
              type="button"
              onClick={clearAllNotices}
              className="h-8 inline-flex items-center gap-1.5 px-3 rounded-[12px] border border-[#E2EAE5] bg-white hover:bg-rose-50 text-slate-600 hover:text-rose-700 font-semibold text-xs shadow-2xs transition-colors cursor-pointer"
              title="Clear all notifications"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Clear</span>
            </button>
          )}
        </div>
      </div>

      {/* 5. Notification Content Area (Flat Edge-to-Edge) */}
      <div className="relative z-10 flex-1 bg-white">
        {noticesLoading && notices.length === 0 ? (
          <div className="min-h-[360px] flex items-center justify-center text-xs text-[#64748B]">
            Loading notifications...
          </div>
        ) : noticesError ? (
          <div className="min-h-[360px] flex items-center justify-center text-xs text-rose-600">
            {noticesError}
          </div>
        ) : filteredNotices.length === 0 ? (
          /* 6. Empty State Design */
          <div className="min-h-[360px] flex flex-col items-center justify-center text-center px-4">
            <img
              src="/images/notifications/notifications-empty-state.png"
              alt="No new notifications"
              className="w-[270px] max-w-full h-auto object-contain mx-auto select-none pointer-events-none"
            />
            <h2 className="text-[20px] sm:text-[22px] font-bold text-[#111827] mt-4">
              {selectedDate
                ? `No notifications for ${getDateHeading(selectedDate)}`
                : activeTab === 'All'
                  ? 'No new notifications'
                  : `No ${activeTab.toLowerCase()} notifications`}
            </h2>
            <p className="text-[14px] text-[#64748B] mt-1.5 max-w-md">
              {selectedDate
                ? 'Try selecting another date or clearing the date filter.'
                : activeTab === 'All'
                  ? "You're all caught up with your workspace updates."
                  : 'Try switching to the All tab to view all notifications.'}
            </p>
            {(activeTab !== 'All' || selectedDate) && notices.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setActiveTab('All');
                  setSelectedDate('');
                }}
                className="mt-4 h-[40px] px-4 rounded-[12px] bg-[#E5F5EB] text-[#166534] text-xs font-semibold hover:bg-[#d5eedf] transition-colors cursor-pointer"
              >
                View All Notifications
              </button>
            )}
          </div>
        ) : (
          /* 7. Notification List Design */
          <div className="divide-y divide-[#EEF2F0]">
            {groupedNotices.map((group) => (
              <div key={group.dateKey || 'earlier'}>
                <div className="px-4 sm:px-6 py-2.5 bg-[#F7FAF8] border-b border-[#EEF2F0] flex items-center justify-between">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-[#64748B]">
                    {group.heading}
                  </span>
                  <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-white border border-[#E2EAE5] text-[#64748B]">
                    {group.items.length}
                  </span>
                </div>
                <div className="divide-y divide-[#EEF2F0]">
                  {group.items.map((notice) => {
                    const isUnread = !readNoticeIds.includes(notice.id);
                    return (
                      <div
                        key={notice.id}
                        onClick={() => handleViewNotice(notice)}
                        className={`flex items-center justify-between gap-3 px-3 sm:px-3 py-1 transition-colors cursor-pointer ${
                          isUnread
                            ? 'bg-[#F3FAF6] hover:bg-[#EBF7F0]'
                            : 'bg-white hover:bg-[#F8FAF9]'
                        }`}
                      >
                        <div className="flex items-start sm:items-center gap-3.5 min-w-0">
                          <div className="w-10 h-10 rounded-xl border border-[#CBEAD8] flex items-center justify-center shrink-0">
                            {getNoticeIcon(notice)}
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <p className="text-sm font-semibold text-[#111827] truncate">
                                {notice.title}
                              </p>
                              {isUnread && (
                                <span
                                  className="w-2 h-2 rounded-full bg-[#166534] shrink-0"
                                  aria-label="Unread"
                                />
                              )}
                            </div>
                            {notice.message && (
                              <p className="text-xs text-[#64748B] line-clamp-1 mt-0.5">{notice.message}</p>
                            )}
                            <span className="text-[11px] text-[#64748B] font-medium block mt-0.5">
                              {notice.displayDate && notice.displayTime
                                ? `${notice.displayDate} · ${notice.displayTime}`
                                : formatRelativeTime(notice.createdAt)}
                            </span>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleViewNotice(notice);
                            }}
                            className="h-[34px] px-3.5 rounded-[10px] text-xs font-semibold text-[#166534] bg-[#E5F5EB]/70 hover:bg-[#E5F5EB] transition-colors shrink-0 cursor-pointer"
                          >
                            View
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              deleteNotice(notice.id);
                            }}
                            title="Delete notification"
                            className="h-[34px] w-[34px] rounded-[10px] flex items-center justify-center text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
            {hasMoreNotices && (
              <div className="py-3 flex justify-center border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => void loadMoreNotices()}
                  disabled={noticesLoading}
                  className="px-4 py-1.5 rounded-lg border border-[#E2EAE5] text-xs font-semibold text-[#166534] hover:bg-[#F3FAF6] transition-colors cursor-pointer disabled:opacity-50"
                >
                  {noticesLoading ? 'Loading...' : 'Load older notifications'}
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
