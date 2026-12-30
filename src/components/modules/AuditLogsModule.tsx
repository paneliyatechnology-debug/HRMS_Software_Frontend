'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ShieldCheck,
  Search,
  RefreshCw,
  X,
  Download,
  Eye,
  AlertTriangle,
  Trash2,
  Activity,
  Calendar,
  Monitor,
  Smartphone,
  Globe,
  RotateCcw,
  ChevronLeft,
  ChevronRight,
  Clock,
} from 'lucide-react';
import { api, type AuditLogListParams } from '../../lib/api';
import { getSharpAvatarUrl } from '../../lib/imageUtils';
import { ThemedSelect, ThemedDateInput } from '../common/ThemedControls';

interface AuditListItem {
  id: string;
  actorUserId: string | null;
  actorName: string;
  actorRole: string;
  actorAvatar?: string | null;
  module: string;
  action: string;
  description: string;
  ipAddress: string | null;
  deviceType: string | null;
  browser: string | null;
  operatingSystem: string | null;
  status: 'SUCCESS' | 'FAILURE' | 'BLOCKED';
  severity: 'INFO' | 'WARNING' | 'HIGH' | 'CRITICAL';
  createdAt: string;
}

interface AuditDetailItem extends AuditListItem {
  entityType: string | null;
  entityId: string | null;
  oldData: Record<string, unknown> | null;
  newData: Record<string, unknown> | null;
  changedFields: string[];
  userAgent: string | null;
  requestMethod: string | null;
  requestPath: string | null;
  requestId: string | null;
  responseStatus: number | null;
  durationMs: number | null;
}

interface AuditStats {
  totalActivities: number;
  todayActivities: number;
  deletedRecords: number;
  securityAlerts: number;
}

const ACTION_BADGE_MAP: Record<string, string> = {
  CREATE: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  APPROVE: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  RESTORE: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  UPDATE: 'bg-sky-50 text-sky-700 border-sky-200',
  ROLE_CHANGED: 'bg-sky-50 text-sky-700 border-sky-200',
  PERMISSION_GRANTED: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  PERMISSION_REVOKED: 'bg-amber-50 text-amber-700 border-amber-200',
  DELETE: 'bg-rose-50 text-rose-700 border-rose-200',
  SOFT_DELETE: 'bg-rose-50 text-rose-700 border-rose-200',
  REJECT: 'bg-rose-50 text-rose-700 border-rose-200',
  FAILED_LOGIN: 'bg-orange-50 text-orange-700 border-orange-200',
  ACCESS_DENIED: 'bg-orange-50 text-orange-700 border-orange-200',
  SECURITY_ALERT: 'bg-rose-100 text-rose-800 border-rose-300',
};

const SEVERITY_BADGE_MAP: Record<string, string> = {
  INFO: 'bg-slate-100 text-slate-700',
  WARNING: 'bg-amber-50 text-amber-700',
  HIGH: 'bg-orange-100 text-orange-800',
  CRITICAL: 'bg-rose-100 text-rose-800',
};

const MODULE_OPTIONS = [
  'ALL',
  'Authentication',
  'Employee Management',
  'Attendance',
  'Face Clock',
  'Leave Management',
  'Payroll',
  'Recruitment',
  'Departments',
  'Teams',
  'Tasks',
  'Meetings',
  'Announcements',
  'Documents',
  'Work From Home',
  'Shift Management',
  'Holidays',
  'Roles & Permissions',
  'Company Management',
  'Settings',
  'Audit Logs',
];

const ACTION_OPTIONS = [
  'ALL',
  'CREATE',
  'UPDATE',
  'DELETE',
  'SOFT_DELETE',
  'APPROVE',
  'REJECT',
  'LOGIN',
  'LOGOUT',
  'FAILED_LOGIN',
  'PASSWORD_CHANGE',
  'PASSWORD_RESET',
  'PERMISSION_GRANTED',
  'PERMISSION_REVOKED',
  'ROLE_CHANGED',
  'EXPORT',
  'ACCESS_DENIED',
  'SECURITY_ALERT',
];

export const AuditLogsModule: React.FC = () => {
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [ipFilter, setIpFilter] = useState('');
  const [debouncedIp, setDebouncedIp] = useState('');
  const [roleFilter, setRoleFilter] = useState('ALL');
  const [moduleFilter, setModuleFilter] = useState('ALL');
  const [actionFilter, setActionFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [severityFilter, setSeverityFilter] = useState('ALL');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(20);

  const [stats, setStats] = useState<AuditStats>({
    totalActivities: 0,
    todayActivities: 0,
    deletedRecords: 0,
    securityAlerts: 0,
  });
  const [logs, setLogs] = useState<AuditListItem[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<AuditDetailItem | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const detailAbortRef = useRef<AbortController | null>(null);

  // 350ms debounce for search & IP
  useEffect(() => {
    const t = window.setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setDebouncedIp(ipFilter.trim());
      setPage(1);
    }, 350);
    return () => window.clearTimeout(t);
  }, [searchInput, ipFilter]);

  const buildParams = useCallback((): AuditLogListParams => ({
    page,
    limit,
    ...(debouncedSearch ? { search: debouncedSearch } : {}),
    ...(debouncedIp ? { ipAddress: debouncedIp } : {}),
    ...(roleFilter !== 'ALL' ? { role: roleFilter } : {}),
    ...(moduleFilter !== 'ALL' ? { module: moduleFilter } : {}),
    ...(actionFilter !== 'ALL' ? { action: actionFilter } : {}),
    ...(statusFilter !== 'ALL' ? { status: statusFilter } : {}),
    ...(severityFilter !== 'ALL' ? { severity: severityFilter } : {}),
    ...(startDate ? { startDate } : {}),
    ...(endDate ? { endDate } : {}),
    sortOrder: 'desc',
  }), [page, limit, debouncedSearch, debouncedIp, roleFilter, moduleFilter, actionFilter, statusFilter, severityFilter, startDate, endDate]);

  const fetchLogs = useCallback(async () => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setLoading(true);
    setError(null);
    try {
      const res = await api.getAuditLogs(buildParams(), controller.signal);
      if (controller.signal.aborted) return;
      setStats(res?.stats || { totalActivities: 0, todayActivities: 0, deletedRecords: 0, securityAlerts: 0 });
      setLogs(Array.isArray(res?.data) ? res.data : []);
      setTotal(Number(res?.pagination?.total || 0));
      setTotalPages(Math.max(1, Number(res?.pagination?.totalPages || 1)));
    } catch (err: any) {
      if (err?.name === 'CanceledError' || err?.name === 'AbortError' || controller.signal.aborted) return;
      setError(err?.response?.data?.message || err?.message || 'Unable to load activity logs.');
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }, [buildParams]);

  useEffect(() => {
    void fetchLogs();
    return () => {
      abortRef.current?.abort();
    };
  }, [fetchLogs]);

  // Real-time Socket updates without re-fetching full list API
  useEffect(() => {
    const onAuditCreated = (e: Event) => {
      const item = (e as CustomEvent).detail as AuditListItem | undefined;
      if (!item?.id) return;
      setStats((prev) => ({
        totalActivities: prev.totalActivities + 1,
        todayActivities: prev.todayActivities + 1,
        deletedRecords: prev.deletedRecords + (item.action === 'DELETE' || item.action === 'SOFT_DELETE' ? 1 : 0),
        securityAlerts:
          prev.securityAlerts +
          (item.severity === 'HIGH' || item.severity === 'CRITICAL' || item.action === 'ACCESS_DENIED' || item.action === 'FAILED_LOGIN' ? 1 : 0),
      }));
      if (page === 1 && !debouncedSearch && !debouncedIp && moduleFilter === 'ALL' && actionFilter === 'ALL' && roleFilter === 'ALL') {
        setLogs((prev) => (prev.some((x) => x.id === item.id) ? prev : [item, ...prev].slice(0, limit)));
        setTotal((t) => t + 1);
      }
    };
    window.addEventListener('hrms_audit_created', onAuditCreated);
    return () => window.removeEventListener('hrms_audit_created', onAuditCreated);
  }, [page, limit, debouncedSearch, debouncedIp, moduleFilter, actionFilter, roleFilter]);

  const openDetails = async (id: string) => {
    setSelectedId(id);
    setDetail(null);
    setDetailError(null);
    setDetailLoading(true);
    detailAbortRef.current?.abort();
    const controller = new AbortController();
    detailAbortRef.current = controller;
    try {
      const res = await api.getAuditLogDetails(id, controller.signal);
      if (!controller.signal.aborted) setDetail(res);
    } catch (err: any) {
      if (err?.name === 'CanceledError' || err?.name === 'AbortError' || controller.signal.aborted) return;
      setDetailError(err?.response?.data?.message || err?.message || 'Could not load log details.');
    } finally {
      if (!controller.signal.aborted) setDetailLoading(false);
    }
  };

  const closeDetails = () => {
    detailAbortRef.current?.abort();
    setSelectedId(null);
    setDetail(null);
  };

  const handleExport = async (format: 'xlsx' | 'csv') => {
    if (exporting) return;
    setExporting(true);
    try {
      const blob = await api.exportAuditLogs(buildParams(), format);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `audit-logs-${new Date().toISOString().slice(0, 10)}.${format}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err: any) {
      setError(err?.response?.data?.message || err?.message || 'Export failed.');
    } finally {
      setExporting(false);
    }
  };

  const resetFilters = () => {
    setSearchInput('');
    setIpFilter('');
    setDebouncedSearch('');
    setDebouncedIp('');
    setRoleFilter('ALL');
    setModuleFilter('ALL');
    setActionFilter('ALL');
    setStatusFilter('ALL');
    setSeverityFilter('ALL');
    setStartDate('');
    setEndDate('');
    setPage(1);
  };

  const statCards = [
    { label: 'Total Activities', value: stats.totalActivities, icon: Activity, accent: 'bg-[#d8f3dc] text-[#1b4332]' },
    { label: "Today's Activities", value: stats.todayActivities, icon: Clock, accent: 'bg-emerald-50 text-emerald-700' },
    { label: 'Deleted Records', value: stats.deletedRecords, icon: Trash2, accent: 'bg-rose-50 text-rose-700' },
    { label: 'Security Alerts', value: stats.securityAlerts, icon: AlertTriangle, accent: 'bg-amber-50 text-amber-700' },
  ];

  const diffKeys = detail
    ? Array.from(
        new Set([
          ...(detail.changedFields || []),
          ...Object.keys(detail.oldData || {}),
          ...Object.keys(detail.newData || {}),
        ]),
      )
    : [];

  return (
    <div className="min-h-[calc(100dvh-64px)] w-full p-4 sm:p-6 space-y-5 animate-in fade-in">
      {/* Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[#17221D] flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-[#2d6a4f]" />
            Activity &amp; Security Audit Logs
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Append-only company audit trail with IP, device, and field-level change tracking.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void fetchLogs()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 transition cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          <button
            type="button"
            onClick={() => void handleExport('csv')}
            disabled={exporting}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-xs font-semibold text-[#1b4332] transition cursor-pointer disabled:opacity-50"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={() => void handleExport('xlsx')}
            disabled={exporting}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#2d6a4f] hover:bg-[#1b4332] text-xs font-semibold text-white transition cursor-pointer disabled:opacity-50"
          >
            <Download className="w-3.5 h-3.5" />
            Export Excel
          </button>
        </div>
      </div>

      {/* 4 Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        {statCards.map((card) => {
          const Icon = card.icon;
          return (
            <div
              key={card.label}
              className="rounded-2xl bg-white border border-slate-200/80 p-4 shadow-2xs flex items-center justify-between gap-3"
            >
              <div>
                <p className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">{card.label}</p>
                <p className="text-2xl font-bold text-[#17221D] mt-1">{card.value.toLocaleString()}</p>
              </div>
              <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${card.accent}`}>
                <Icon className="w-5 h-5" />
              </div>
            </div>
          );
        })}
      </div>

      {/* Filters Card */}
      <div className="rounded-2xl bg-white border border-slate-200/80 p-4 shadow-2xs space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              placeholder="Search employee, module, description..."
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              className="w-full pl-9 pr-8 py-2 text-xs rounded-xl border border-slate-200 bg-slate-50 text-slate-900 focus:bg-white focus:border-[#2d6a4f] focus:outline-none"
            />
            {searchInput && (
              <button
                type="button"
                onClick={() => setSearchInput('')}
                className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="relative">
            <Globe className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              placeholder="Filter by IP address..."
              value={ipFilter}
              onChange={(e) => setIpFilter(e.target.value)}
              className="w-full pl-9 pr-8 py-2 text-xs rounded-xl border border-slate-200 bg-slate-50 text-slate-900 focus:bg-white focus:border-[#2d6a4f] focus:outline-none"
            />
          </div>

          <ThemedSelect
            value={moduleFilter}
            onChange={(val) => {
              setModuleFilter(val);
              setPage(1);
            }}
            options={MODULE_OPTIONS.map((m) => ({ value: m, label: m === 'ALL' ? 'All Modules' : m }))}
          />

          <ThemedSelect
            value={actionFilter}
            onChange={(val) => {
              setActionFilter(val);
              setPage(1);
            }}
            options={ACTION_OPTIONS.map((a) => ({ value: a, label: a === 'ALL' ? 'All Actions' : a }))}
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-center">
          <ThemedSelect
            value={roleFilter}
            onChange={(val) => {
              setRoleFilter(val);
              setPage(1);
            }}
            options={['ALL', 'ADMIN', 'HR', 'MANAGER', 'TEAM_LEADER', 'SUPERVISOR', 'EMPLOYEE'].map((r) => ({
              value: r,
              label: r === 'ALL' ? 'All Roles' : r,
            }))}
          />
          <ThemedSelect
            value={statusFilter}
            onChange={(val) => {
              setStatusFilter(val);
              setPage(1);
            }}
            options={['ALL', 'SUCCESS', 'FAILURE', 'BLOCKED'].map((s) => ({
              value: s,
              label: s === 'ALL' ? 'All Statuses' : s,
            }))}
          />
          <ThemedSelect
            value={severityFilter}
            onChange={(val) => {
              setSeverityFilter(val);
              setPage(1);
            }}
            options={['ALL', 'INFO', 'WARNING', 'HIGH', 'CRITICAL'].map((s) => ({
              value: s,
              label: s === 'ALL' ? 'All Severities' : s,
            }))}
          />
          <ThemedDateInput
            value={startDate}
            onChange={(val) => {
              setStartDate(val);
              setPage(1);
            }}
            placeholder="Start Date"
          />
          <ThemedDateInput
            value={endDate}
            onChange={(val) => {
              setEndDate(val);
              setPage(1);
            }}
            placeholder="End Date"
          />
          <button
            type="button"
            onClick={resetFilters}
            className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-700 transition cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset Filters
          </button>
        </div>
      </div>

      {/* Error State */}
      {error && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-700 flex items-center justify-between">
          <span>{error}</span>
          <button
            type="button"
            onClick={() => void fetchLogs()}
            className="px-3 py-1 rounded-lg bg-rose-600 text-white font-semibold cursor-pointer"
          >
            Retry
          </button>
        </div>
      )}

      {/* Table Card */}
      <div className="rounded-2xl bg-white border border-slate-200/80 shadow-2xs overflow-hidden">
        {/* Mobile Card View */}
        <div className="md:hidden divide-y divide-slate-100">
          {loading ? (
            Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="p-4 space-y-2 animate-pulse">
                <div className="h-4 w-36 bg-slate-200 rounded" />
                <div className="h-3 w-48 bg-slate-100 rounded" />
              </div>
            ))
          ) : logs.length === 0 ? (
            <div className="p-10 text-center text-xs text-slate-500">No activity logs found for these filters.</div>
          ) : (
            logs.map((log) => (
              <div key={`mob-${log.id}`} className="p-4 space-y-2 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-slate-900 truncate">{log.actorName}</span>
                  <span className="px-2 py-0.5 rounded-full bg-slate-100 text-[10px] font-bold">{log.actorRole}</span>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className={`px-2 py-0.5 rounded-full border text-[10px] font-bold ${ACTION_BADGE_MAP[log.action] || 'bg-slate-100 text-slate-700 border-slate-200'}`}>
                    {log.action}
                  </span>
                  <span className="text-[11px] font-semibold text-[#2d6a4f]">{log.module}</span>
                </div>
                <p className="text-slate-600 line-clamp-2">{log.description}</p>
                <div className="flex items-center justify-between text-[11px] text-slate-400 pt-1">
                  <span className="font-mono">{log.ipAddress || '-'}</span>
                  <button
                    type="button"
                    onClick={() => void openDetails(log.id)}
                    className="inline-flex items-center gap-1 text-[#2d6a4f] font-semibold cursor-pointer"
                  >
                    <Eye className="w-3.5 h-3.5" /> View Details
                  </button>
                </div>
              </div>
            ))
          )}
        </div>

        {/* Desktop Table */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full min-w-[960px] text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-100 bg-slate-50/70 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                <th className="py-3 px-4">Employee</th>
                <th className="py-3 px-4">Role</th>
                <th className="py-3 px-4">Module</th>
                <th className="py-3 px-4">Action</th>
                <th className="py-3 px-4">Description</th>
                <th className="py-3 px-4">IP / Device</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4">Date &amp; Time</th>
                <th className="py-3 px-4 text-right">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {loading ? (
                Array.from({ length: 6 }).map((_, i) => (
                  <tr key={i} className="animate-pulse">
                    <td className="py-3 px-4"><div className="h-4 w-28 bg-slate-200 rounded" /></td>
                    <td className="py-3 px-4"><div className="h-4 w-16 bg-slate-100 rounded" /></td>
                    <td className="py-3 px-4"><div className="h-4 w-24 bg-slate-100 rounded" /></td>
                    <td className="py-3 px-4"><div className="h-5 w-16 bg-slate-100 rounded-full" /></td>
                    <td className="py-3 px-4"><div className="h-4 w-44 bg-slate-100 rounded" /></td>
                    <td className="py-3 px-4"><div className="h-4 w-24 bg-slate-100 rounded" /></td>
                    <td className="py-3 px-4"><div className="h-5 w-16 bg-slate-100 rounded-full" /></td>
                    <td className="py-3 px-4"><div className="h-4 w-28 bg-slate-100 rounded" /></td>
                    <td className="py-3 px-4"><div className="h-6 w-16 bg-slate-100 rounded ml-auto" /></td>
                  </tr>
                ))
              ) : logs.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-12 text-center text-slate-500">
                    No activity logs found matching the current filters.
                  </td>
                </tr>
              ) : (
                logs.map((log) => (
                  <tr key={log.id} className="hover:bg-emerald-50/30 transition-colors">
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-2.5">
                        {log.actorAvatar ? (
                          <img
                            src={getSharpAvatarUrl(log.actorAvatar, 64)}
                            alt={log.actorName}
                            className="w-7 h-7 rounded-full object-cover border border-slate-200 shrink-0"
                          />
                        ) : (
                          <div className="w-7 h-7 rounded-full bg-[#d8f3dc] text-[#1b4332] flex items-center justify-center text-[11px] font-bold shrink-0">
                            {(log.actorName || 'S').slice(0, 1).toUpperCase()}
                          </div>
                        )}
                        <span className="font-semibold text-slate-900 truncate max-w-[140px]">{log.actorName}</span>
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 text-[10px] font-bold">
                        {log.actorRole}
                      </span>
                    </td>
                    <td className="py-3 px-4 font-medium text-[#1b4332]">{log.module}</td>
                    <td className="py-3 px-4">
                      <span className={`inline-flex px-2 py-0.5 rounded-full border text-[10px] font-bold ${ACTION_BADGE_MAP[log.action] || 'bg-slate-100 text-slate-700 border-slate-200'}`}>
                        {log.action}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-slate-600 max-w-[260px] truncate" title={log.description}>
                      {log.description}
                    </td>
                    <td className="py-3 px-4 font-mono text-[11px] text-slate-600">
                      <div>{log.ipAddress || '-'}</div>
                      <div className="text-[10px] text-slate-400 flex items-center gap-1 mt-0.5">
                        {log.deviceType === 'Mobile' ? <Smartphone className="w-3 h-3" /> : <Monitor className="w-3 h-3" />}
                        <span>{[log.deviceType, log.browser].filter(Boolean).join(' · ') || 'Unknown'}</span>
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      <div className="flex flex-col gap-1 items-start">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            log.status === 'SUCCESS'
                              ? 'bg-emerald-50 text-emerald-700'
                              : log.status === 'BLOCKED'
                                ? 'bg-orange-50 text-orange-700'
                                : 'bg-rose-50 text-rose-700'
                          }`}
                        >
                          {log.status}
                        </span>
                        {log.severity !== 'INFO' && (
                          <span className={`px-1.5 py-0.5 rounded text-[9px] font-bold ${SEVERITY_BADGE_MAP[log.severity] || ''}`}>
                            {log.severity}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-[11px] text-slate-500 whitespace-nowrap">
                      {new Date(log.createdAt).toLocaleString()}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => void openDetails(log.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-emerald-200 bg-emerald-50/70 hover:bg-emerald-100 text-[#1b4332] text-[11px] font-semibold transition cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        View
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Footer */}
        <div className="border-t border-slate-100 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600">
          <div className="flex items-center gap-2">
            <span>Total: <strong>{total.toLocaleString()}</strong> records</span>
            <span className="text-slate-300">|</span>
            <span>Per page:</span>
            <select
              value={limit}
              onChange={(e) => {
                setLimit(Number(e.target.value));
                setPage(1);
              }}
              className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs font-semibold text-slate-700"
            >
              {[10, 20, 50, 100].map((n) => (
                <option key={n} value={n}>{n}</option>
              ))}
            </select>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
            >
              <ChevronLeft className="w-3.5 h-3.5" /> Previous
            </button>
            <span className="px-3 py-1 font-semibold text-slate-700">
              Page {page} of {totalPages}
            </span>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
            >
              Next <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Activity Details Drawer */}
      {selectedId && (
        <div
          className="fixed inset-0 z-[110] bg-slate-900/30 flex justify-end animate-in fade-in"
          onClick={closeDetails}
        >
          <div
            className="w-full max-w-2xl bg-white h-full shadow-2xl border-l border-slate-200 overflow-y-auto p-6 space-y-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-4">
              <div>
                <h2 className="text-lg font-bold text-[#17221D]">Activity Details</h2>
                <p className="text-xs text-slate-500 font-mono">{selectedId}</p>
              </div>
              <button
                type="button"
                onClick={closeDetails}
                className="p-2 rounded-xl hover:bg-slate-100 text-slate-500 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {detailLoading ? (
              <div className="space-y-3 animate-pulse">
                <div className="h-20 bg-slate-100 rounded-2xl" />
                <div className="h-40 bg-slate-100 rounded-2xl" />
              </div>
            ) : detailError ? (
              <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-700">{detailError}</div>
            ) : detail ? (
              <div className="space-y-5 text-xs">
                <div className="grid grid-cols-2 gap-3 rounded-2xl bg-slate-50 border border-slate-200/70 p-4">
                  <div><span className="text-slate-400">Performed By:</span> <strong className="text-slate-900">{detail.actorName}</strong></div>
                  <div><span className="text-slate-400">Role:</span> <strong className="text-slate-900">{detail.actorRole}</strong></div>
                  <div><span className="text-slate-400">Module:</span> <strong className="text-[#1b4332]">{detail.module}</strong></div>
                  <div><span className="text-slate-400">Action:</span> <strong>{detail.action}</strong></div>
                  <div><span className="text-slate-400">Record ID:</span> <span className="font-mono">{detail.entityId || '-'}</span></div>
                  <div><span className="text-slate-400">Status / Severity:</span> <strong>{detail.status} / {detail.severity}</strong></div>
                  <div><span className="text-slate-400">IP Address:</span> <span className="font-mono">{detail.ipAddress || '-'}</span></div>
                  <div><span className="text-slate-400">Device:</span> <span>{[detail.deviceType, detail.browser, detail.operatingSystem].filter(Boolean).join(' · ') || '-'}</span></div>
                  <div><span className="text-slate-400">Endpoint:</span> <span className="font-mono">{detail.requestMethod} {detail.requestPath}</span></div>
                  <div><span className="text-slate-400">HTTP / Time:</span> <span>{detail.responseStatus ?? '-'} · {detail.durationMs ?? '-'}ms</span></div>
                  <div className="col-span-2"><span className="text-slate-400">Date &amp; Time:</span> <span>{new Date(detail.createdAt).toLocaleString()}</span></div>
                  <div className="col-span-2"><span className="text-slate-400">Description:</span> <p className="mt-1 text-slate-800">{detail.description}</p></div>
                </div>

                {/* Side-by-side OLD DATA vs NEW DATA */}
                <div>
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">
                    Data Changes (Old vs New)
                  </h3>
                  {diffKeys.length === 0 ? (
                    <div className="rounded-xl border border-slate-200 p-4 text-slate-500">
                      No field-level diff payload recorded for this event.
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="rounded-xl border border-rose-200 bg-rose-50/40 p-3 space-y-2">
                        <div className="text-[11px] font-bold text-rose-700 uppercase">Old Data</div>
                        {diffKeys.map((k) => {
                          const hasOld = detail.oldData && k in detail.oldData;
                          const removed = hasOld && (!detail.newData || !(k in detail.newData));
                          return (
                            <div key={`old-${k}`} className={`p-1.5 rounded ${removed ? 'bg-rose-100 text-rose-900' : 'bg-white/80'}`}>
                              <span className="font-mono font-semibold text-slate-600">{k}:</span>{' '}
                              <span className="font-mono break-all">{hasOld ? JSON.stringify(detail.oldData![k]) : '—'}</span>
                            </div>
                          );
                        })}
                      </div>
                      <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-3 space-y-2">
                        <div className="text-[11px] font-bold text-emerald-700 uppercase">New Data</div>
                        {diffKeys.map((k) => {
                          const hasNew = detail.newData && k in detail.newData;
                          const addedOrChanged = hasNew && detail.changedFields?.includes(k);
                          return (
                            <div key={`new-${k}`} className={`p-1.5 rounded ${addedOrChanged ? 'bg-emerald-100 text-emerald-900' : 'bg-white/80'}`}>
                              <span className="font-mono font-semibold text-slate-600">{k}:</span>{' '}
                              <span className="font-mono break-all">{hasNew ? JSON.stringify(detail.newData![k]) : '—'}</span>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            ) : null}
          </div>
        </div>
      )}
    </div>
  );
};
