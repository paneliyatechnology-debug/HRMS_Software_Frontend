'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  BarChart3,
  CalendarDays,
  Check,
  Coins,
  Download,
  History,
  Layers,
  Loader2,
  Play,
  Plus,
  RefreshCw,
  Repeat,
  Save,
  Settings2,
  ShieldCheck,
  Wallet,
  X,
} from 'lucide-react';
import { api, getLeaveReportExportUrl } from '../../lib/api';
import { useSocket } from '../../context/SocketContext';
import { LeavePolicyModal } from '../modals/LeavePolicyModal';
import { ExpandableSearchButton } from '../common/ExpandableSearchButton';

type SuiteTab =
  | 'overview'
  | 'policies'
  | 'balances'
  | 'transactions'
  | 'carry_forward'
  | 'encashment'
  | 'comp_off'
  | 'calendar'
  | 'reports'
  | 'scheduler'
  | 'payroll_settings'
  | 'audit';

interface LeaveManagementSuiteProps {
  isAdmin: boolean;
  leaveTypes: Array<{ id: string; name: string; code?: string | null }>;
  onRefreshParent: () => void;
}

export const LeaveManagementSuite: React.FC<LeaveManagementSuiteProps> = ({
  isAdmin,
  leaveTypes,
  onRefreshParent,
}) => {
  const { showToast } = useSocket();
  const [tab, setTab] = useState<SuiteTab>('overview');
  const [loading, setLoading] = useState(false);
  const [busyActionKey, setBusyActionKey] = useState<string | null>(null);
  const [year, setYear] = useState(() => new Date().getFullYear());
  const [month, setMonth] = useState(() => new Date().getMonth() + 1);

  const [dashboard, setDashboard] = useState<any>(null);
  const [policies, setPolicies] = useState<any[]>([]);
  const [policyModalOpen, setPolicyModalOpen] = useState(false);
  const [editingPolicy, setEditingPolicy] = useState<any>(null);
  const [policyVersions, setPolicyVersions] = useState<any[] | null>(null);

  const [balances, setBalances] = useState<any[]>([]);
  const [balanceSearch, setBalanceSearch] = useState('');
  const [allocUserIds, setAllocUserIds] = useState('');
  const [allocTypeId, setAllocTypeId] = useState('');
  const [allocDays, setAllocDays] = useState(1);
  const [allocNote, setAllocNote] = useState('');

  const [transactions, setTransactions] = useState<any[]>([]);
  const [txType, setTxType] = useState('');

  const [carryForwards, setCarryForwards] = useState<any[]>([]);
  const [encashments, setEncashments] = useState<any[]>([]);
  const [encForm, setEncForm] = useState({ leaveTypeId: '', days: 1, reason: '' });

  const [compOffs, setCompOffs] = useState<any[]>([]);
  const [coForm, setCoForm] = useState({ workedDate: '', days: 1, reason: '' });

  const [calendarData, setCalendarData] = useState<{ leaves: any[]; holidays: any[] }>({ leaves: [], holidays: [] });
  const [reports, setReports] = useState<any[]>([]);
  const [schedulerHistory, setSchedulerHistory] = useState<any[]>([]);
  const [auditLogs, setAuditLogs] = useState<any[]>([]);
  const [payrollSettings, setPayrollSettings] = useState<any>({
    timeZone: 'Asia/Kolkata',
    financialYearStartMonth: 4,
    salaryCalculationMethod: 'CALENDAR_DAYS',
    customDivisor: '',
    syncApprovedToAttendance: true,
    autoRecoverMissedCredits: true,
    encashmentDivisor: 30,
  });

  const allTabs: Array<{ id: SuiteTab; label: string; icon: React.ComponentType<{ className?: string }>; adminOnly?: boolean }> = [
    { id: 'overview', label: 'Dashboard', icon: Layers },
    { id: 'policies', label: 'Policies', icon: ShieldCheck, adminOnly: true },
    { id: 'balances', label: isAdmin ? 'Balances & Allocation' : 'My Balances', icon: Wallet },
    { id: 'transactions', label: 'Ledger', icon: History },
    { id: 'carry_forward', label: 'Carry Forward', icon: Repeat, adminOnly: true },
    { id: 'encashment', label: 'Encashment', icon: Coins },
    { id: 'comp_off', label: 'Comp-Off', icon: CalendarDays },
    { id: 'reports', label: 'Reports', icon: BarChart3, adminOnly: true },
    { id: 'scheduler', label: 'Scheduler', icon: Play, adminOnly: true },
    { id: 'payroll_settings', label: 'Payroll Settings', icon: Settings2, adminOnly: true },
    { id: 'audit', label: 'Audit Logs', icon: Activity, adminOnly: true },
  ];
  const tabs = allTabs.filter((t) => !t.adminOnly || isAdmin);

  const loadActiveTab = useCallback(async () => {
    setLoading(true);
    try {
      switch (tab) {
        case 'overview':
          setDashboard(await api.getLeaveManagementDashboard(year));
          break;
        case 'policies':
          setPolicies(await api.listLeavePolicies());
          break;
        case 'balances':
          setBalances(isAdmin ? await api.getLeaveBalances({ year, search: balanceSearch || undefined }) : await api.getMyLeaveBalances(year));
          break;
        case 'transactions': {
          const res = await api.getLeaveTransactions({ year, txType: txType || undefined, limit: 50 });
          setTransactions(Array.isArray(res?.data) ? res.data : []);
          break;
        }
        case 'carry_forward':
          setCarryForwards(await api.listCarryForwardRecords(year));
          break;
        case 'encashment':
          setEncashments(await api.listLeaveEncashments());
          break;
        case 'comp_off':
          setCompOffs(await api.listLeaveCompOffs());
          break;
        case 'calendar':
          setCalendarData(await api.getLeaveCalendar(year, month));
          break;
        case 'reports':
          setReports(await api.getLeaveReport(year, month));
          break;
        case 'scheduler':
          setSchedulerHistory(await api.getLeaveSchedulerHistory());
          break;
        case 'payroll_settings':
          setPayrollSettings(await api.getLeavePayrollSettings());
          break;
        case 'audit':
          setAuditLogs(await api.getLeaveAuditLogs());
          break;
      }
    } catch (err: unknown) {
      showToast({
        type: 'error',
        title: 'Load Failed',
        message: err instanceof Error ? err.message : 'Could not load leave data.',
      });
    } finally {
      setLoading(false);
    }
  }, [tab, year, month, isAdmin, balanceSearch, txType, showToast]);

  useEffect(() => {
    void loadActiveTab();
  }, [loadActiveTab]);

  return (
    <div className="bg-white rounded-3xl border border-[#DCE5E1] shadow-xs overflow-hidden">
      {/* Header + Tabs */}
      <div className="px-4 sm:px-6 pt-4 border-b border-[#E2EAE5] bg-[#F5FAF7]">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3">
          <div>
            <h3 className="text-sm font-black text-[#0F2A1D]">Leave Management &amp; Policy Engine</h3>
            <p className="text-[11px] text-[#526D5F]">Dynamic balances, policies, carry forward, encashment, ledger &amp; payroll sync</p>
          </div>
          <div className="flex items-center gap-2">
            <select
              value={year}
              onChange={(e) => setYear(Number(e.target.value))}
              className="h-8 px-2.5 rounded-lg border border-[#DCE5E1] bg-white text-xs font-semibold text-slate-800"
            >
              {[year - 1, year, year + 1].map((y) => (
                <option key={y} value={y}>{y}</option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => void loadActiveTab()}
              className="h-8 px-2.5 rounded-lg border border-[#DCE5E1] bg-white hover:bg-[#E8F5EC] text-[#065C32] text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
          </div>
        </div>

        <div className="flex items-center gap-1 overflow-x-auto [scrollbar-width:thin]">
          {tabs.map((t) => {
            const Icon = t.icon;
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`px-2.5 py-1 text-xs font-semibold rounded-t-xl border-b-2 whitespace-nowrap inline-flex items-center gap-1.5 cursor-pointer transition ${
                  active
                    ? 'border-[#086B43] text-[#065C32] bg-white'
                    : 'border-transparent text-slate-500 hover:text-slate-900'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Body */}
      <div className="p-4 sm:p-6">
        {loading && (
          <div className="py-10 flex items-center justify-center gap-2 text-xs text-slate-500">
            <Loader2 className="w-4 h-4 animate-spin text-[#086B43]" />
            <span>Loading...</span>
          </div>
        )}

        {!loading && tab === 'overview' && dashboard && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {[
                { label: 'Total Allocated', val: dashboard.personal?.totalAllocated ?? 0 },
                { label: 'Available Leave', val: dashboard.personal?.availableLeave ?? 0 },
                { label: 'Used Leave', val: dashboard.personal?.usedLeave ?? 0 },
                { label: 'Reserved (Pending)', val: dashboard.personal?.reservedLeave ?? 0 },
                { label: 'Carry Forward', val: dashboard.personal?.carryForwardBalance ?? 0 },
                { label: 'Expired Leave', val: dashboard.personal?.expiredLeave ?? 0 },
                { label: 'Encashed Leave', val: dashboard.personal?.encashedLeave ?? 0 },
                { label: 'Pending / Approved', val: `${dashboard.personal?.pendingRequests ?? 0} / ${dashboard.personal?.approvedRequests ?? 0}` },
              ].map((c) => (
                <div key={c.label} className="p-3.5 rounded-2xl border border-[#E2EAE5] bg-[#F8FCFA]">
                  <p className="text-[11px] font-semibold text-[#526D5F]">{c.label}</p>
                  <p className="text-lg font-black text-[#0F2A1D] mt-0.5">{c.val}</p>
                </div>
              ))}
            </div>
            {isAdmin && dashboard.admin && (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 border-t border-slate-100">
                {[
                  { label: 'Pending Requests', val: dashboard.admin.pendingRequests },
                  { label: 'Pending Encashments', val: dashboard.admin.pendingEncashments },
                  { label: 'Pending Comp-Offs', val: dashboard.admin.pendingCompOffs },
                  { label: 'Active Policies', val: dashboard.admin.activePolicies },
                ].map((c) => (
                  <div key={c.label} className="p-3.5 rounded-2xl border border-[#CFEAD8] bg-[#E8F5EC]">
                    <p className="text-[11px] font-semibold text-[#065C32]">{c.label}</p>
                    <p className="text-lg font-black text-[#0F2A1D] mt-0.5">{c.val}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {!loading && tab === 'policies' && isAdmin && (
          <div className="space-y-4">
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => {
                  setEditingPolicy(null);
                  setPolicyModalOpen(true);
                }}
                className="h-9 px-4 rounded-xl bg-[#086B43] hover:bg-[#065736] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Create Leave Policy</span>
              </button>
            </div>
            {policies.length === 0 ? (
              <p className="text-xs text-slate-500 py-8 text-center">No leave policies configured yet.</p>
            ) : (
              <div className="overflow-x-auto rounded-2xl border border-[#E2EAE5]">
                <table className="w-full text-left text-xs min-w-[700px]">
                  <thead className="bg-[#E5F5EB] text-[#0F2A1D] font-bold">
                    <tr>
                      <th className="py-1.5 px-2.5">Policy</th>
                      <th className="py-1.5 px-2.5">Leave Type</th>
                      <th className="py-1.5 px-2.5">Credit</th>
                      <th className="py-1.5 px-2.5">Carry Forward</th>
                      <th className="py-1.5 px-2.5">Version</th>
                      <th className="py-1.5 px-2.5">Status</th>
                      <th className="py-1.5 px-2.5 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {policies.map((p) => (
                      <tr key={p.id} className="hover:bg-slate-50">
                        <td className="py-1.5 px-2.5 font-bold text-slate-900">{p.name}</td>
                        <td className="py-1.5 px-2.5">{p.leaveTypeName || '-'}</td>
                        <td className="py-1.5 px-2.5">{p.creditAmount}d / {String(p.creditFrequency).toLowerCase()}</td>
                        <td className="py-1.5 px-2.5">{p.carryForward?.enabled ? `Yes (cap: ${p.carryForward?.maxDays ?? '∞'})` : 'No'}</td>
                        <td className="py-1.5 px-2.5">v{p.version}</td>
                        <td className="py-1.5 px-2.5">
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${p.isActive ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-500'}`}>
                            {p.isActive ? 'Active' : 'Inactive'}
                          </span>
                        </td>
                        <td className="py-1.5 px-2.5 text-right space-x-1.5 whitespace-nowrap">
                          <button type="button" onClick={() => { setEditingPolicy(p); setPolicyModalOpen(true); }} className="px-2.5 py-1 rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-700 font-semibold cursor-pointer">Edit</button>
                          <button type="button" onClick={async () => setPolicyVersions(await api.getLeavePolicyVersions(p.id))} className="px-2.5 py-1 rounded-lg border border-slate-200 bg-white text-slate-700 font-semibold cursor-pointer">History</button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {policyVersions && (
              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-800">Policy Version History ({policyVersions.length})</span>
                  <button type="button" onClick={() => setPolicyVersions(null)} className="text-slate-400 hover:text-slate-700 cursor-pointer"><X className="w-4 h-4" /></button>
                </div>
                {policyVersions.map((v) => (
                  <div key={v.id} className="text-[11px] bg-white p-2.5 rounded-xl border border-slate-200 flex items-center justify-between">
                    <span><strong>v{v.version}</strong> — {v.changeNote || 'Updated'}</span>
                    <span className="text-slate-400">{new Date(v.createdAt).toLocaleString()}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {!loading && tab === 'balances' && (
          <div className="space-y-4">
            {isAdmin && (
              <div className="p-4 rounded-2xl bg-[#F5FAF7] border border-[#DCE5E1] grid grid-cols-1 sm:grid-cols-5 gap-2.5 items-end text-xs">
                <div className="sm:col-span-2">
                  <label className="font-semibold text-slate-700 block mb-1">Employee ID(s) comma-separated</label>
                  <input value={allocUserIds} onChange={(e) => setAllocUserIds(e.target.value)} placeholder="user-id-1, user-id-2" className="w-full h-8 px-2.5 rounded-xl border border-[#DCE5E1] bg-white" />
                </div>
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Leave Type</label>
                  <select value={allocTypeId} onChange={(e) => setAllocTypeId(e.target.value)} className="w-full h-9 px-2.5 rounded-xl border border-[#DCE5E1] bg-white">
                    <option value="">Select type</option>
                    {leaveTypes.map((lt) => <option key={lt.id} value={lt.id}>{lt.name}</option>)}
                  </select>
                </div>
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Days</label>
                  <input type="number" step="0.5" value={allocDays} onChange={(e) => setAllocDays(Number(e.target.value))} className="w-full h-8 px-2.5 rounded-xl border border-[#DCE5E1] bg-white" />
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    const userIds = allocUserIds.split(',').map((s) => s.trim()).filter(Boolean);
                    if (!userIds.length || !allocTypeId) {
                      showToast({ type: 'error', title: 'Missing Fields', message: 'Enter employee ID(s) and select leave type.' });
                      return;
                    }
                    try {
                      const res = await api.allocateLeavesBulk({ userIds, leaveTypeId: allocTypeId, days: allocDays, year, note: allocNote || undefined });
                      showToast({ type: 'success', title: 'Allocated', message: res.message || 'Leaves allocated.' });
                      setAllocUserIds('');
                      setAllocNote('');
                      void loadActiveTab();
                    } catch (err: unknown) {
                      showToast({ type: 'error', title: 'Failed', message: err instanceof Error ? err.message : 'Allocation failed.' });
                    }
                  }}
                  className="h-9 px-4 rounded-xl bg-[#086B43] hover:bg-[#065736] text-white font-bold cursor-pointer"
                >
                  Allocate
                </button>
              </div>
            )}
            {isAdmin && (
              <ExpandableSearchButton
                value={balanceSearch}
                onChange={setBalanceSearch}
                placeholder="Search employee or leave type..."
                buttonLabel="Search"
                buttonClassName="h-9 border-[#DCE5E1]"
                inputClassName="h-9 border-[#DCE5E1]"
              />
            )}
            <div className="overflow-x-auto rounded-2xl border border-[#E2EAE5]">
              <table className="w-full text-left text-xs min-w-[700px]">
                <thead className="bg-[#E5F5EB] text-[#0F2A1D] font-bold">
                  <tr>
                    <th className="py-1.5 px-2.5">Employee</th>
                    <th className="py-1.5 px-2.5">Leave Type</th>
                    <th className="py-1.5 px-2.5">Credited</th>
                    <th className="py-1.5 px-2.5">Carry Fwd</th>
                    <th className="py-1.5 px-2.5">Used</th>
                    <th className="py-1.5 px-2.5">Reserved</th>
                    <th className="py-1.5 px-2.5">Encashed</th>
                    <th className="py-1.5 px-2.5 text-right">Available</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {balances.length === 0 ? (
                    <tr><td colSpan={8} className="py-6 text-center text-slate-500">No balance records yet for {year}.</td></tr>
                  ) : balances.map((b) => (
                    <tr key={b.id}>
                      <td className="py-1.5 px-2.5 font-semibold">{b.userName}</td>
                      <td className="py-1.5 px-2.5">{b.leaveTypeName}</td>
                      <td className="py-1.5 px-2.5">{b.creditedDays}</td>
                      <td className="py-1.5 px-2.5">{b.carryForwardDays}</td>
                      <td className="py-1.5 px-2.5">{b.usedDays}</td>
                      <td className="py-1.5 px-2.5">{b.reservedDays}</td>
                      <td className="py-1.5 px-2.5">{b.encashedDays}</td>
                      <td className="py-1.5 px-2.5 text-right font-black text-[#086B43]">{b.closingBalance}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {!loading && tab === 'transactions' && (
          <div className="space-y-3">
            <select value={txType} onChange={(e) => setTxType(e.target.value)} className="h-8 px-2.5 rounded-xl border border-[#DCE5E1] text-xs bg-white">
              <option value="">All Transaction Types</option>
              {['CREDIT', 'DEBIT', 'RESERVE', 'RELEASE', 'CARRY_FORWARD', 'EXPIRE', 'ENCASHMENT', 'ADJUSTMENT', 'REVERSAL'].map((t) => (
                <option key={t} value={t}>{t}</option>
              ))}
            </select>
            <div className="overflow-x-auto rounded-2xl border border-[#E2EAE5]">
              <table className="w-full text-left text-xs min-w-[700px]">
                <thead className="bg-[#E5F5EB] text-[#0F2A1D] font-bold">
                  <tr>
                    <th className="py-1.5 px-2.5">Date</th>
                    <th className="py-1.5 px-2.5">Employee</th>
                    <th className="py-1.5 px-2.5">Leave Type</th>
                    <th className="py-1.5 px-2.5">Type</th>
                    <th className="py-1.5 px-2.5">Days</th>
                    <th className="py-1.5 px-2.5">Open → Close</th>
                    <th className="py-1.5 px-2.5">Note</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {transactions.length === 0 ? (
                    <tr><td colSpan={7} className="py-6 text-center text-slate-500">No ledger transactions found.</td></tr>
                  ) : transactions.map((t) => (
                    <tr key={t.id}>
                      <td className="py-1.5 px-2.5 whitespace-nowrap">{new Date(t.createdAt).toLocaleDateString()}</td>
                      <td className="py-1.5 px-2.5 font-semibold">{t.userName || '-'}</td>
                      <td className="py-1.5 px-2.5">{t.leaveTypeName}</td>
                      <td className="py-1.5 px-2.5"><span className="px-2 py-0.5 rounded-full bg-slate-100 text-[10px] font-bold">{t.txType}</span></td>
                      <td className={`py-1.5 px-2.5 font-bold ${t.days >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>{t.days >= 0 ? `+${t.days}` : t.days}</td>
                      <td className="py-1.5 px-2.5 font-mono">{t.openingBalance} → {t.closingBalance}</td>
                      <td className="py-1.5 px-2.5 text-slate-500">{t.note || '-'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {!loading && tab === 'carry_forward' && isAdmin && (
          <div className="space-y-3">
            <button
              type="button"
              disabled={busyActionKey === 'carry_forward'}
              onClick={async () => {
                if (busyActionKey) return;
                setBusyActionKey('carry_forward');
                try {
                  const res = await api.processCarryForwardRun(year - 1);
                  showToast({ type: 'success', title: 'Carry Forward Processed', message: res.message || 'Processed.' });
                  void loadActiveTab();
                } catch (err: unknown) {
                  showToast({ type: 'error', title: 'Failed', message: err instanceof Error ? err.message : 'Error.' });
                } finally {
                  setBusyActionKey(null);
                }
              }}
              className="h-9 px-4 rounded-xl bg-[#086B43] hover:bg-[#065736] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Repeat className="w-3.5 h-3.5" />
              <span>Process {year - 1} → {year} Carry Forward</span>
            </button>
            <div className="overflow-x-auto rounded-2xl border border-[#E2EAE5]">
              <table className="w-full text-left text-xs min-w-[650px]">
                <thead className="bg-[#E5F5EB] text-[#0F2A1D] font-bold">
                  <tr>
                    <th className="py-1.5 px-2.5">Employee</th>
                    <th className="py-1.5 px-2.5">Leave Type</th>
                    <th className="py-1.5 px-2.5">Cycle</th>
                    <th className="py-1.5 px-2.5">Unused</th>
                    <th className="py-1.5 px-2.5">Carried</th>
                    <th className="py-1.5 px-2.5">Expired</th>
                    <th className="py-1.5 px-2.5">Encashable</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {carryForwards.length === 0 ? (
                    <tr><td colSpan={7} className="py-6 text-center text-slate-500">No carry-forward records processed yet.</td></tr>
                  ) : carryForwards.map((cf) => (
                    <tr key={cf.id}>
                      <td className="py-1.5 px-2.5 font-semibold">{cf.userName}</td>
                      <td className="py-1.5 px-2.5">{cf.leaveTypeName}</td>
                      <td className="py-1.5 px-2.5">{cf.fromCycleKey} → {cf.toCycleKey}</td>
                      <td className="py-1.5 px-2.5">{cf.unusedDays}</td>
                      <td className="py-1.5 px-2.5 text-emerald-700 font-bold">{cf.carriedDays}</td>
                      <td className="py-1.5 px-2.5 text-rose-700">{cf.expiredDays}</td>
                      <td className="py-1.5 px-2.5">{cf.encashableDays}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {!loading && tab === 'encashment' && (
          <div className="space-y-4">
            <div className="p-4 rounded-2xl bg-[#F5FAF7] border border-[#DCE5E1] grid grid-cols-1 sm:grid-cols-4 gap-2.5 items-end text-xs">
              <div>
                <label className="font-semibold text-slate-700 block mb-1">Leave Type</label>
                <select value={encForm.leaveTypeId} onChange={(e) => setEncForm({ ...encForm, leaveTypeId: e.target.value })} className="w-full h-9 px-2.5 rounded-xl border border-[#DCE5E1] bg-white">
                  <option value="">Select type</option>
                  {leaveTypes.map((lt) => <option key={lt.id} value={lt.id}>{lt.name}</option>)}
                </select>
              </div>
              <div>
                <label className="font-semibold text-slate-700 block mb-1">Days</label>
                <input type="number" step="0.5" min="0.5" value={encForm.days} onChange={(e) => setEncForm({ ...encForm, days: Number(e.target.value) })} className="w-full h-8 px-2.5 rounded-xl border border-[#DCE5E1] bg-white" />
              </div>
              <div>
                <label className="font-semibold text-slate-700 block mb-1">Reason</label>
                <input value={encForm.reason} onChange={(e) => setEncForm({ ...encForm, reason: e.target.value })} placeholder="Optional" className="w-full h-8 px-2.5 rounded-xl border border-[#DCE5E1] bg-white" />
              </div>
              <button
                type="button"
                onClick={async () => {
                  try {
                    await api.requestLeaveEncashment(encForm);
                    showToast({ type: 'success', title: 'Encashment Requested', message: 'Submitted for approval.' });
                    setEncForm({ leaveTypeId: '', days: 1, reason: '' });
                    void loadActiveTab();
                  } catch (err: unknown) {
                    showToast({ type: 'error', title: 'Failed', message: err instanceof Error ? err.message : 'Request failed.' });
                  }
                }}
                className="h-9 px-4 rounded-xl bg-[#086B43] hover:bg-[#065736] text-white font-bold cursor-pointer"
              >
                Request Encashment
              </button>
            </div>
            <div className="overflow-x-auto rounded-2xl border border-[#E2EAE5]">
              <table className="w-full text-left text-xs min-w-[680px]">
                <thead className="bg-[#E5F5EB] text-[#0F2A1D] font-bold">
                  <tr>
                    <th className="py-1.5 px-2.5">Employee</th>
                    <th className="py-1.5 px-2.5">Leave Type</th>
                    <th className="py-1.5 px-2.5">Days</th>
                    <th className="py-1.5 px-2.5">Per Day</th>
                    <th className="py-1.5 px-2.5">Total</th>
                    <th className="py-1.5 px-2.5">Status</th>
                    {isAdmin && <th className="py-1.5 px-2.5 text-right">Action</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {encashments.length === 0 ? (
                    <tr><td colSpan={7} className="py-6 text-center text-slate-500">No encashment requests yet.</td></tr>
                  ) : encashments.map((enc) => (
                    <tr key={enc.id}>
                      <td className="py-1.5 px-2.5 font-semibold">{enc.userName}</td>
                      <td className="py-1.5 px-2.5">{enc.leaveTypeName}</td>
                      <td className="py-1.5 px-2.5">{enc.days}</td>
                      <td className="py-1.5 px-2.5">₹{enc.perDayAmount}</td>
                      <td className="py-1.5 px-2.5 font-bold">₹{enc.totalAmount}</td>
                      <td className="py-1.5 px-2.5">{enc.status}</td>
                      {isAdmin && (
                        <td className="py-1.5 px-2.5 text-right space-x-1.5">
                          {enc.status === 'Pending' && (
                            <>
                              <button
                                type="button"
                                disabled={busyActionKey === `enc:${enc.id}`}
                                onClick={async () => {
                                  if (busyActionKey) return;
                                  setBusyActionKey(`enc:${enc.id}`);
                                  try {
                                    await api.decideLeaveEncashment(enc.id, 'approve');
                                    void loadActiveTab();
                                  } finally {
                                    setBusyActionKey(null);
                                  }
                                }}
                                className="px-2 py-1 rounded-lg bg-emerald-600 text-white font-semibold cursor-pointer disabled:opacity-50"
                              ><Check className="w-3.5 h-3.5 inline" /></button>
                              <button
                                type="button"
                                disabled={busyActionKey === `enc:${enc.id}`}
                                onClick={async () => {
                                  if (busyActionKey) return;
                                  setBusyActionKey(`enc:${enc.id}`);
                                  try {
                                    await api.decideLeaveEncashment(enc.id, 'reject');
                                    void loadActiveTab();
                                  } finally {
                                    setBusyActionKey(null);
                                  }
                                }}
                                className="px-2 py-1 rounded-lg bg-rose-50 text-rose-700 border border-rose-200 font-semibold cursor-pointer disabled:opacity-50"
                              ><X className="w-3.5 h-3.5 inline" /></button>
                            </>
                          )}
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {!loading && tab === 'comp_off' && (
          <div className="space-y-4">
            <div className="p-4 rounded-2xl bg-[#F5FAF7] border border-[#DCE5E1] grid grid-cols-1 sm:grid-cols-4 gap-2.5 items-end text-xs">
              <div>
                <label className="font-semibold text-slate-700 block mb-1">Worked Date</label>
                <input type="date" value={coForm.workedDate} onChange={(e) => setCoForm({ ...coForm, workedDate: e.target.value })} className="w-full h-8 px-2.5 rounded-xl border border-[#DCE5E1] bg-white" />
              </div>
              <div>
                <label className="font-semibold text-slate-700 block mb-1">Days</label>
                <select value={coForm.days} onChange={(e) => setCoForm({ ...coForm, days: Number(e.target.value) })} className="w-full h-9 px-2.5 rounded-xl border border-[#DCE5E1] bg-white">
                  <option value={1}>Full Day (1)</option>
                  <option value={0.5}>Half Day (0.5)</option>
                </select>
              </div>
              <div>
                <label className="font-semibold text-slate-700 block mb-1">Reason</label>
                <input value={coForm.reason} onChange={(e) => setCoForm({ ...coForm, reason: e.target.value })} placeholder="Holiday/weekend shift" className="w-full h-8 px-2.5 rounded-xl border border-[#DCE5E1] bg-white" />
              </div>
              <button
                type="button"
                onClick={async () => {
                  try {
                    await api.requestLeaveCompOff(coForm);
                    showToast({ type: 'success', title: 'Comp-Off Requested', message: 'Submitted for approval.' });
                    setCoForm({ workedDate: '', days: 1, reason: '' });
                    void loadActiveTab();
                  } catch (err: unknown) {
                    showToast({ type: 'error', title: 'Failed', message: err instanceof Error ? err.message : 'Request failed.' });
                  }
                }}
                className="h-9 px-4 rounded-xl bg-[#086B43] hover:bg-[#065736] text-white font-bold cursor-pointer"
              >
                Request Comp-Off
              </button>
            </div>
            <div className="overflow-x-auto rounded-2xl border border-[#E2EAE5]">
              <table className="w-full text-left text-xs min-w-[600px]">
                <thead className="bg-[#E5F5EB] text-[#0F2A1D] font-bold">
                  <tr>
                    <th className="py-1.5 px-2.5">Employee</th>
                    <th className="py-1.5 px-2.5">Worked Date</th>
                    <th className="py-1.5 px-2.5">Days</th>
                    <th className="py-1.5 px-2.5">Expires</th>
                    <th className="py-1.5 px-2.5">Status</th>
                    {isAdmin && <th className="py-1.5 px-2.5 text-right">Action</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {compOffs.length === 0 ? (
                    <tr><td colSpan={6} className="py-6 text-center text-slate-500">No Comp-Off requests yet.</td></tr>
                  ) : compOffs.map((co) => (
                    <tr key={co.id}>
                      <td className="py-1.5 px-2.5 font-semibold">{co.userName}</td>
                      <td className="py-1.5 px-2.5">{co.workedDate}</td>
                      <td className="py-1.5 px-2.5">{co.days}</td>
                      <td className="py-1.5 px-2.5">{co.expiresOn || '-'}</td>
                      <td className="py-1.5 px-2.5">{co.status}</td>
                      {isAdmin && (
                        <td className="py-1.5 px-2.5 text-right space-x-1.5">
                          {co.status === 'Pending' && (
                            <>
                              <button
                                type="button"
                                disabled={busyActionKey === `co:${co.id}`}
                                onClick={async () => {
                                  if (busyActionKey) return;
                                  setBusyActionKey(`co:${co.id}`);
                                  try {
                                    await api.decideLeaveCompOff(co.id, 'approve');
                                    void loadActiveTab();
                                  } finally {
                                    setBusyActionKey(null);
                                  }
                                }}
                                className="px-2 py-1 rounded-lg bg-emerald-600 text-white font-semibold cursor-pointer disabled:opacity-50"
                              ><Check className="w-3.5 h-3.5 inline" /></button>
                              <button
                                type="button"
                                disabled={busyActionKey === `co:${co.id}`}
                                onClick={async () => {
                                  if (busyActionKey) return;
                                  setBusyActionKey(`co:${co.id}`);
                                  try {
                                    await api.decideLeaveCompOff(co.id, 'reject');
                                    void loadActiveTab();
                                  } finally {
                                    setBusyActionKey(null);
                                  }
                                }}
                                className="px-2 py-1 rounded-lg bg-rose-50 text-rose-700 border border-rose-200 font-semibold cursor-pointer disabled:opacity-50"
                              ><X className="w-3.5 h-3.5 inline" /></button>
                            </>
                          )}
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {!loading && tab === 'calendar' && (
          <div className="space-y-3">
            <select value={month} onChange={(e) => setMonth(Number(e.target.value))} className="h-8 px-2.5 rounded-xl border border-[#DCE5E1] text-xs bg-white">
              {Array.from({ length: 12 }, (_, i) => (
                <option key={i + 1} value={i + 1}>{new Date(2026, i, 1).toLocaleString('en-US', { month: 'long' })}</option>
              ))}
            </select>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="p-4 rounded-2xl border border-[#E2EAE5] space-y-2">
                <h4 className="text-xs font-bold text-[#0F2A1D]">Leaves ({calendarData.leaves.length})</h4>
                {calendarData.leaves.length === 0 ? <p className="text-xs text-slate-400">No leaves this month.</p> : calendarData.leaves.map((l, i) => (
                  <div key={`${l.id}-${i}`} className="text-xs p-2 rounded-xl bg-[#F8FCFA] border border-[#E2EAE5] flex justify-between">
                    <span><strong>{l.userName}</strong> · {l.leaveType} ({l.dayPortion})</span>
                    <span className="text-slate-500">{l.date}</span>
                  </div>
                ))}
              </div>
              <div className="p-4 rounded-2xl border border-[#E2EAE5] space-y-2">
                <h4 className="text-xs font-bold text-[#0F2A1D]">Holidays ({calendarData.holidays.length})</h4>
                {calendarData.holidays.length === 0 ? <p className="text-xs text-slate-400">No holidays this month.</p> : calendarData.holidays.map((h) => (
                  <div key={h.id} className="text-xs p-2 rounded-xl bg-amber-50 border border-amber-200 flex justify-between">
                    <span className="font-semibold text-amber-900">{h.name}</span>
                    <span className="text-amber-700">{h.date}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {!loading && tab === 'reports' && isAdmin && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <select value={month} onChange={(e) => setMonth(Number(e.target.value))} className="h-8 px-2.5 rounded-xl border border-[#DCE5E1] text-xs bg-white">
                {Array.from({ length: 12 }, (_, i) => (
                  <option key={i + 1} value={i + 1}>{new Date(2026, i, 1).toLocaleString('en-US', { month: 'long' })}</option>
                ))}
              </select>
              <a
                href={getLeaveReportExportUrl(year, month)}
                target="_blank"
                rel="noreferrer"
                className="h-9 px-4 rounded-xl bg-[#086B43] hover:bg-[#065736] text-white text-xs font-bold inline-flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export CSV / Excel</span>
              </a>
            </div>
            <div className="overflow-x-auto rounded-2xl border border-[#E2EAE5]">
              <table className="w-full text-left text-xs min-w-[700px]">
                <thead className="bg-[#E5F5EB] text-[#0F2A1D] font-bold">
                  <tr>
                    <th className="py-1.5 px-2.5">Employee</th>
                    <th className="py-1.5 px-2.5">Type</th>
                    <th className="py-1.5 px-2.5">Dates</th>
                    <th className="py-1.5 px-2.5">Total</th>
                    <th className="py-1.5 px-2.5">Paid</th>
                    <th className="py-1.5 px-2.5">Unpaid</th>
                    <th className="py-1.5 px-2.5">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {reports.length === 0 ? (
                    <tr><td colSpan={7} className="py-6 text-center text-slate-500">No leave records for this period.</td></tr>
                  ) : reports.map((r) => (
                    <tr key={r.id}>
                      <td className="py-1.5 px-2.5 font-semibold">{r.employeeName}</td>
                      <td className="py-1.5 px-2.5">{r.leaveType}</td>
                      <td className="py-1.5 px-2.5">{r.startDate} → {r.endDate}</td>
                      <td className="py-1.5 px-2.5">{r.totalDays}</td>
                      <td className="py-1.5 px-2.5 text-emerald-700">{r.paidDays}</td>
                      <td className="py-1.5 px-2.5 text-rose-700">{r.unpaidDays}</td>
                      <td className="py-1.5 px-2.5">{r.status}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {!loading && tab === 'scheduler' && isAdmin && (
          <div className="space-y-3">
            <button
              type="button"
              disabled={busyActionKey === 'scheduler'}
              onClick={async () => {
                if (busyActionKey) return;
                setBusyActionKey('scheduler');
                try {
                  const res = await api.runLeaveSchedulerNow();
                  showToast({ type: 'success', title: 'Scheduler Executed', message: `Credited ${res.totalCredited ?? 0} leave record(s).` });
                  void loadActiveTab();
                } catch (err: unknown) {
                  showToast({ type: 'error', title: 'Failed', message: err instanceof Error ? err.message : 'Error.' });
                } finally {
                  setBusyActionKey(null);
                }
              }}
              className="h-9 px-4 rounded-xl bg-[#086B43] hover:bg-[#065736] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Play className="w-3.5 h-3.5" />
              <span>Run Scheduler &amp; Recover Missed Credits</span>
            </button>
            <div className="overflow-x-auto rounded-2xl border border-[#E2EAE5]">
              <table className="w-full text-left text-xs min-w-[650px]">
                <thead className="bg-[#E5F5EB] text-[#0F2A1D] font-bold">
                  <tr>
                    <th className="py-1.5 px-2.5">Job Type</th>
                    <th className="py-1.5 px-2.5">Period</th>
                    <th className="py-1.5 px-2.5">Status</th>
                    <th className="py-1.5 px-2.5">Processed</th>
                    <th className="py-1.5 px-2.5">Executed At</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {schedulerHistory.length === 0 ? (
                    <tr><td colSpan={5} className="py-6 text-center text-slate-500">No scheduler executions recorded yet.</td></tr>
                  ) : schedulerHistory.map((h) => (
                    <tr key={h.id}>
                      <td className="py-1.5 px-2.5 font-mono">{h.jobType}</td>
                      <td className="py-1.5 px-2.5">{h.periodKey}</td>
                      <td className="py-1.5 px-2.5 font-bold">{h.status}</td>
                      <td className="py-1.5 px-2.5">{h.processedCount}</td>
                      <td className="py-1.5 px-2.5">{new Date(h.startedAt).toLocaleString()}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {!loading && tab === 'payroll_settings' && isAdmin && (
          <div className="max-w-2xl grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-xs">
            <div>
              <label className="font-semibold text-slate-700 block mb-1">Company Timezone</label>
              <input value={payrollSettings.timeZone || 'Asia/Kolkata'} onChange={(e) => setPayrollSettings({ ...payrollSettings, timeZone: e.target.value })} className="w-full h-10 px-3 rounded-xl border border-[#DCE5E1]" />
            </div>
            <div>
              <label className="font-semibold text-slate-700 block mb-1">Financial Year Start Month</label>
              <input type="number" min="1" max="12" value={payrollSettings.financialYearStartMonth || 4} onChange={(e) => setPayrollSettings({ ...payrollSettings, financialYearStartMonth: Number(e.target.value) })} className="w-full h-10 px-3 rounded-xl border border-[#DCE5E1]" />
            </div>
            <div>
              <label className="font-semibold text-slate-700 block mb-1">Salary Calculation Method</label>
              <select value={payrollSettings.salaryCalculationMethod || 'CALENDAR_DAYS'} onChange={(e) => setPayrollSettings({ ...payrollSettings, salaryCalculationMethod: e.target.value })} className="w-full h-10 px-3 rounded-xl border border-[#DCE5E1] bg-white">
                <option value="CALENDAR_DAYS">Calendar Days</option>
                <option value="ACTUAL_WORKING_DAYS">Actual Working Days</option>
                <option value="FIXED_26">Fixed 26 Days</option>
                <option value="FIXED_30">Fixed 30 Days</option>
                <option value="CUSTOM">Custom Divisor</option>
              </select>
            </div>
            <div>
              <label className="font-semibold text-slate-700 block mb-1">Encashment Divisor</label>
              <input type="number" min="1" value={payrollSettings.encashmentDivisor || 30} onChange={(e) => setPayrollSettings({ ...payrollSettings, encashmentDivisor: Number(e.target.value) })} className="w-full h-10 px-3 rounded-xl border border-[#DCE5E1]" />
            </div>
            <label className="inline-flex items-center gap-2"><input type="checkbox" checked={Boolean(payrollSettings.syncApprovedToAttendance)} onChange={(e) => setPayrollSettings({ ...payrollSettings, syncApprovedToAttendance: e.target.checked })} className="accent-[#086B43]" /> Sync approved leaves to Attendance</label>
            <label className="inline-flex items-center gap-2"><input type="checkbox" checked={Boolean(payrollSettings.autoRecoverMissedCredits)} onChange={(e) => setPayrollSettings({ ...payrollSettings, autoRecoverMissedCredits: e.target.checked })} className="accent-[#086B43]" /> Recover missed credits after downtime</label>
            <div className="sm:col-span-2 flex justify-end pt-2">
              <button
                type="button"
                onClick={async () => {
                  try {
                    const saved = await api.saveLeavePayrollSettings(payrollSettings);
                    setPayrollSettings(saved);
                    showToast({ type: 'success', title: 'Settings Saved', message: 'Payroll leave settings updated.' });
                  } catch (err: unknown) {
                    showToast({ type: 'error', title: 'Save Failed', message: err instanceof Error ? err.message : 'Error.' });
                  }
                }}
                className="h-10 px-5 rounded-xl bg-[#086B43] hover:bg-[#065736] text-white font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                <span>Save Settings</span>
              </button>
            </div>
          </div>
        )}

        {!loading && tab === 'audit' && isAdmin && (
          <div className="overflow-x-auto rounded-2xl border border-[#E2EAE5]">
            <table className="w-full text-left text-xs min-w-[650px]">
              <thead className="bg-[#E5F5EB] text-[#0F2A1D] font-bold">
                <tr>
                  <th className="py-1.5 px-2.5">Time</th>
                  <th className="py-1.5 px-2.5">Actor</th>
                  <th className="py-1.5 px-2.5">Entity</th>
                  <th className="py-1.5 px-2.5">Action</th>
                  <th className="py-1.5 px-2.5">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {auditLogs.length === 0 ? (
                  <tr><td colSpan={5} className="py-6 text-center text-slate-500">No audit entries yet.</td></tr>
                ) : auditLogs.map((a) => (
                  <tr key={a.id}>
                    <td className="py-1.5 px-2.5 whitespace-nowrap">{new Date(a.createdAt).toLocaleString()}</td>
                    <td className="py-1.5 px-2.5 font-semibold">{a.actorName}</td>
                    <td className="py-1.5 px-2.5">{a.entityType}</td>
                    <td className="py-1.5 px-2.5 font-bold">{a.action}</td>
                    <td className="py-1.5 px-2.5 font-mono text-[10px] text-slate-500">{JSON.stringify(a.details || {})}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <LeavePolicyModal
        isOpen={policyModalOpen}
        leaveTypes={leaveTypes}
        editing={editingPolicy}
        onClose={() => setPolicyModalOpen(false)}
        onSaved={(message) => {
          setPolicyModalOpen(false);
          showToast({ type: 'success', title: 'Policy Saved', message });
          void loadActiveTab();
          onRefreshParent();
        }}
      />
    </div>
  );
};
