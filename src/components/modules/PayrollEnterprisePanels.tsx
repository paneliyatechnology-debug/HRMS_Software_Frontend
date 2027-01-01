'use client';

import React, { useState, useEffect, useCallback } from 'react';
import {
  Settings,
  Layers,
  AlertTriangle,
  Banknote,
  Receipt,
  Scale,
  TrendingUp,
  Calculator,
  CheckCircle2,
  XCircle,
  Plus,
  Trash2,
  Loader2,
  RefreshCw,
} from 'lucide-react';
import { api } from '../../lib/api';

type EnterpriseTab =
  | 'none'
  | 'settings'
  | 'components'
  | 'exceptions'
  | 'loans'
  | 'settlements'
  | 'simulator';

interface AdminEnterpriseProps {
  year: number;
  month: number;
  staffOptions: Array<{ id: string; name: string }>;
  showToast: (t: { title: string; message: string; type: 'success' | 'error' | 'warning' | 'info' }) => void;
  onRefresh: () => void;
}

const inr = (v: unknown) => `₹${(Number(v) || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;

export function PayrollEnterpriseAdminBar({
  year,
  month,
  staffOptions,
  showToast,
  onRefresh,
}: AdminEnterpriseProps) {
  const [tab, setTab] = useState<EnterpriseTab>('none');
  const [loading, setLoading] = useState(false);

  // Settings
  const [policy, setPolicy] = useState<Record<string, any> | null>(null);
  // Components & Templates
  const [components, setComponents] = useState<any[]>([]);
  const [templates, setTemplates] = useState<any[]>([]);
  const [compForm, setCompForm] = useState({
    code: '',
    name: '',
    kind: 'EARNING',
    calcType: 'FIXED',
    value: '0',
    taxable: true,
  });
  const [tplForm, setTplForm] = useState({
    name: '',
    departmentName: '',
    salaryType: 'MONTHLY',
    calculationMethod: 'WORKING_DAYS',
    monthlySalary: '30000',
    basicPercent: '50',
    hraPercent: '20',
  });

  // Exceptions & Compare
  const [exceptions, setExceptions] = useState<any[]>([]);
  const [comparison, setComparison] = useState<any | null>(null);

  // Loans & Reimbursements
  const [loans, setLoans] = useState<any[]>([]);
  const [reimbursements, setReimbursements] = useState<any[]>([]);

  // Settlements, Disputes & Increments
  const [settlements, setSettlements] = useState<any[]>([]);
  const [disputes, setDisputes] = useState<any[]>([]);
  const [increments, setIncrements] = useState<any[]>([]);
  const [settlementForm, setSettlementForm] = useState({
    userId: '',
    resignationDate: '',
    lastWorkingDate: '',
    pendingEarnedSalary: '0',
    leaveEncashmentAmount: '0',
    gratuityAmount: '0',
    noticePayAdjustment: '0',
  });

  // Simulator
  const [simForm, setSimForm] = useState({
    monthlySalary: '40000',
    presentDays: '26',
    overtimeHours: '4',
    unpaidLeaveDays: '0',
    salaryCalculationMethod: 'WORKING_DAYS',
  });
  const [simResult, setSimResult] = useState<any | null>(null);

  const loadTabData = useCallback(
    async (target: EnterpriseTab) => {
      if (target === 'none') return;
      setLoading(true);
      try {
        if (target === 'settings') {
          const data = await api.getPayrollSettings();
          setPolicy(data || {});
        } else if (target === 'components') {
          const [c, t] = await Promise.all([api.listPayrollComponents(), api.listPayrollTemplates()]);
          setComponents(Array.isArray(c) ? c : []);
          setTemplates(Array.isArray(t) ? t : []);
        } else if (target === 'exceptions') {
          const [ex, cmp] = await Promise.all([
            api.getPayrollExceptions(year, month),
            api.comparePayrollMonth(year, month),
          ]);
          setExceptions(Array.isArray(ex) ? ex : []);
          setComparison(cmp || null);
        } else if (target === 'loans') {
          const [l, r] = await Promise.all([api.listPayrollLoans(), api.listPayrollReimbursements()]);
          setLoans(Array.isArray(l) ? l : []);
          setReimbursements(Array.isArray(r) ? r : []);
        } else if (target === 'settlements') {
          const [s, d, inc] = await Promise.all([
            api.listPayrollSettlements(),
            api.listPayrollDisputes(),
            api.listPayrollIncrementRequests(),
          ]);
          setSettlements(Array.isArray(s) ? s : []);
          setDisputes(Array.isArray(d) ? d : []);
          setIncrements(Array.isArray(inc) ? inc : []);
        }
      } catch (err: any) {
        showToast({ title: 'Load Failed', message: err.message || 'Unable to load data.', type: 'error' });
      } finally {
        setLoading(false);
      }
    },
    [year, month, showToast],
  );

  useEffect(() => {
    if (tab !== 'none') {
      void loadTabData(tab);
    }
  }, [tab, loadTabData]);

  const toggleTab = (next: EnterpriseTab) => {
    setTab((prev) => (prev === next ? 'none' : next));
  };

  const tabs: Array<{ id: EnterpriseTab; label: string; icon: React.ReactNode }> = [
    { id: 'components', label: 'Components & Templates', icon: <Layers className="w-3.5 h-3.5" /> },
    { id: 'exceptions', label: 'Exceptions & Compare', icon: <AlertTriangle className="w-3.5 h-3.5" /> },
    { id: 'loans', label: 'Loans & Reimbursements', icon: <Banknote className="w-3.5 h-3.5" /> },
    { id: 'settlements', label: 'F&F, Disputes & Increments', icon: <Scale className="w-3.5 h-3.5" /> },
    { id: 'simulator', label: 'Salary Simulator', icon: <Calculator className="w-3.5 h-3.5" /> },
    { id: 'settings', label: 'Payroll Policy', icon: <Settings className="w-3.5 h-3.5" /> },
  ];

  return (
    <div className="space-y-3">
      <div className="bg-white border border-slate-200 rounded-2xl p-2.5 flex flex-wrap items-center gap-2">
        <span className="text-[11px] font-bold uppercase tracking-wide text-emerald-800 px-2">
          Enterprise Tools
        </span>
        {tabs.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => toggleTab(item.id)}
            className={`px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer ${
              tab === item.id
                ? 'bg-[#086B43] text-white shadow-2xs'
                : 'bg-emerald-50/70 text-emerald-900 hover:bg-emerald-100 border border-emerald-200/70'
            }`}
          >
            {item.icon}
            <span>{item.label}</span>
          </button>
        ))}
        {tab !== 'none' && (
          <button
            type="button"
            onClick={() => loadTabData(tab)}
            className="ml-auto px-2.5 py-1.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 flex items-center gap-1 cursor-pointer"
          >
            {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
            <span>Refresh</span>
          </button>
        )}
      </div>

      {tab === 'settings' && policy && (
        <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900">Company Payroll Policy & Automation</h3>
            <button
              type="button"
              onClick={async () => {
                try {
                  await api.savePayrollSettings(policy);
                  showToast({ title: 'Saved', message: 'Payroll policy updated.', type: 'success' });
                } catch (err: any) {
                  showToast({ title: 'Error', message: err.message, type: 'error' });
                }
              }}
              className="px-3.5 py-1.5 rounded-xl bg-[#086B43] hover:bg-emerald-800 text-white text-xs font-semibold cursor-pointer"
            >
              Save Policy
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
            <label className="space-y-1">
              <span className="text-slate-500 font-semibold">Calculation Method</span>
              <select
                value={policy.calculationMethod || 'WORKING_DAYS'}
                onChange={(e) => setPolicy({ ...policy, calculationMethod: e.target.value })}
                className="w-full px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white"
              >
                <option value="WORKING_DAYS">Working Days</option>
                <option value="CALENDAR_DAYS">Calendar Days</option>
                <option value="FIXED_26_DAYS">Fixed 26 Days</option>
                <option value="FIXED_30_DAYS">Fixed 30 Days</option>
                <option value="CUSTOM_FIXED_DAYS">Custom Divisor</option>
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-slate-500 font-semibold">Overtime Multiplier</span>
              <input
                type="number"
                step="0.1"
                value={policy.overtimeMultiplier ?? 1.5}
                onChange={(e) => setPolicy({ ...policy, overtimeMultiplier: Number(e.target.value) })}
                className="w-full px-2.5 py-1.5 rounded-xl border border-slate-200"
              />
            </label>
            <label className="space-y-1">
              <span className="text-slate-500 font-semibold">Late Grace (min)</span>
              <input
                type="number"
                value={policy.lateGraceMinutes ?? 15}
                onChange={(e) => setPolicy({ ...policy, lateGraceMinutes: Number(e.target.value) })}
                className="w-full px-2.5 py-1.5 rounded-xl border border-slate-200"
              />
            </label>
            <label className="space-y-1">
              <span className="text-slate-500 font-semibold">Auto-Generate Day (1-28)</span>
              <input
                type="number"
                min={1}
                max={28}
                value={policy.autoGenerateDay ?? 1}
                onChange={(e) => setPolicy({ ...policy, autoGenerateDay: Number(e.target.value) })}
                className="w-full px-2.5 py-1.5 rounded-xl border border-slate-200"
              />
            </label>
            <label className="flex items-center gap-2 pt-2">
              <input
                type="checkbox"
                checked={Boolean(policy.overtimeEnabled)}
                onChange={(e) => setPolicy({ ...policy, overtimeEnabled: e.target.checked })}
              />
              <span className="font-semibold text-slate-700">Enable Overtime</span>
            </label>
            <label className="flex items-center gap-2 pt-2">
              <input
                type="checkbox"
                checked={Boolean(policy.pfEnabled)}
                onChange={(e) => setPolicy({ ...policy, pfEnabled: e.target.checked })}
              />
              <span className="font-semibold text-slate-700">Enable PF</span>
            </label>
            <label className="flex items-center gap-2 pt-2">
              <input
                type="checkbox"
                checked={Boolean(policy.esicEnabled)}
                onChange={(e) => setPolicy({ ...policy, esicEnabled: e.target.checked })}
              />
              <span className="font-semibold text-slate-700">Enable ESIC</span>
            </label>
            <label className="flex items-center gap-2 pt-2">
              <input
                type="checkbox"
                checked={Boolean(policy.autoGenerateEnabled)}
                onChange={(e) => setPolicy({ ...policy, autoGenerateEnabled: e.target.checked })}
              />
              <span className="font-semibold text-slate-700">Auto-Generate Monthly</span>
            </label>
          </div>
        </div>
      )}

      {tab === 'components' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3 text-xs">
            <h3 className="text-sm font-bold text-slate-900">Custom Salary Components</h3>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              <input
                placeholder="Code (e.g. MED)"
                value={compForm.code}
                onChange={(e) => setCompForm({ ...compForm, code: e.target.value })}
                className="px-2.5 py-1.5 rounded-xl border border-slate-200"
              />
              <input
                placeholder="Name"
                value={compForm.name}
                onChange={(e) => setCompForm({ ...compForm, name: e.target.value })}
                className="px-2.5 py-1.5 rounded-xl border border-slate-200"
              />
              <select
                value={compForm.kind}
                onChange={(e) => setCompForm({ ...compForm, kind: e.target.value })}
                className="px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white"
              >
                <option value="EARNING">Earning</option>
                <option value="DEDUCTION">Deduction</option>
                <option value="EMPLOYER_CONTRIBUTION">Employer Contrib</option>
              </select>
              <select
                value={compForm.calcType}
                onChange={(e) => setCompForm({ ...compForm, calcType: e.target.value })}
                className="px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white"
              >
                <option value="FIXED">Fixed</option>
                <option value="PERCENT_BASIC">% of Basic</option>
                <option value="PERCENT_GROSS">% of Gross</option>
              </select>
              <input
                type="number"
                placeholder="Value"
                value={compForm.value}
                onChange={(e) => setCompForm({ ...compForm, value: e.target.value })}
                className="px-2.5 py-1.5 rounded-xl border border-slate-200"
              />
              <button
                type="button"
                onClick={async () => {
                  try {
                    await api.savePayrollComponent({
                      ...compForm,
                      value: Number(compForm.value || 0),
                    });
                    setCompForm({ code: '', name: '', kind: 'EARNING', calcType: 'FIXED', value: '0', taxable: true });
                    await loadTabData('components');
                    showToast({ title: 'Saved', message: 'Component added.', type: 'success' });
                  } catch (err: any) {
                    showToast({ title: 'Error', message: err.message, type: 'error' });
                  }
                }}
                className="px-3 py-1.5 rounded-xl bg-[#086B43] text-white font-semibold flex items-center justify-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" /> Add
              </button>
            </div>
            <div className="divide-y divide-slate-100 max-h-56 overflow-auto">
              {components.map((c) => (
                <div key={c.id} className="py-2 flex items-center justify-between gap-2">
                  <div>
                    <span className="font-bold text-slate-800">{c.code}</span> — {c.name}{' '}
                    <span className="text-slate-400">({c.kind} · {c.calcType}: {c.value})</span>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      await api.deletePayrollComponent(c.id);
                      await loadTabData('components');
                    }}
                    className="p-1 rounded-lg text-rose-600 hover:bg-rose-50 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
              {components.length === 0 && <p className="text-slate-400 py-3">No custom components configured.</p>}
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3 text-xs">
            <h3 className="text-sm font-bold text-slate-900">Department Salary Templates</h3>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              <input
                placeholder="Template Name"
                value={tplForm.name}
                onChange={(e) => setTplForm({ ...tplForm, name: e.target.value })}
                className="px-2.5 py-1.5 rounded-xl border border-slate-200"
              />
              <input
                placeholder="Department (optional)"
                value={tplForm.departmentName}
                onChange={(e) => setTplForm({ ...tplForm, departmentName: e.target.value })}
                className="px-2.5 py-1.5 rounded-xl border border-slate-200"
              />
              <select
                value={tplForm.salaryType}
                onChange={(e) => setTplForm({ ...tplForm, salaryType: e.target.value })}
                className="px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white"
              >
                <option value="MONTHLY">Monthly</option>
                <option value="DAILY">Daily</option>
                <option value="HOURLY">Hourly</option>
              </select>
              <input
                type="number"
                placeholder="Base Amount"
                value={tplForm.monthlySalary}
                onChange={(e) => setTplForm({ ...tplForm, monthlySalary: e.target.value })}
                className="px-2.5 py-1.5 rounded-xl border border-slate-200"
              />
              <button
                type="button"
                onClick={async () => {
                  try {
                    const sal = Number(tplForm.monthlySalary || 0);
                    await api.savePayrollTemplate({
                      name: tplForm.name,
                      departmentName: tplForm.departmentName || null,
                      salaryType: tplForm.salaryType,
                      calculationMethod: tplForm.calculationMethod,
                      structure: {
                        monthlySalary: sal,
                        basicSalary: Math.round(sal * 0.5),
                        hra: Math.round(sal * 0.2),
                        otherAllowances: Math.round(sal * 0.3),
                      },
                    });
                    setTplForm({ ...tplForm, name: '', departmentName: '' });
                    await loadTabData('components');
                    showToast({ title: 'Saved', message: 'Template saved.', type: 'success' });
                  } catch (err: any) {
                    showToast({ title: 'Error', message: err.message, type: 'error' });
                  }
                }}
                className="px-3 py-1.5 rounded-xl bg-[#086B43] text-white font-semibold flex items-center justify-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" /> Save Template
              </button>
            </div>
            <div className="divide-y divide-slate-100 max-h-56 overflow-auto">
              {templates.map((t) => (
                <div key={t.id} className="py-2 flex items-center justify-between">
                  <div>
                    <span className="font-bold text-slate-800">{t.name}</span>{' '}
                    <span className="text-slate-400">
                      ({t.departmentName || 'All Depts'} · {t.salaryType})
                    </span>
                  </div>
                  <span className="font-semibold text-emerald-700">{inr(t.structure?.monthlySalary)}</span>
                </div>
              ))}
              {templates.length === 0 && <p className="text-slate-400 py-3">No salary templates yet.</p>}
            </div>
          </div>
        </div>
      )}

      {tab === 'exceptions' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 text-xs">
          <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2">
            <h3 className="text-sm font-bold text-slate-900">Payroll Exceptions ({year}-{String(month).padStart(2, '0')})</h3>
            {exceptions.length === 0 ? (
              <p className="text-emerald-700 font-medium py-3">No payroll exceptions detected for this period.</p>
            ) : (
              <div className="divide-y divide-slate-100 max-h-60 overflow-auto">
                {exceptions.map((ex, idx) => (
                  <div key={idx} className="py-2 flex items-center justify-between gap-2">
                    <div>
                      <p className="font-bold text-slate-800">{ex.employeeName || ex.userId}</p>
                      <p className="text-slate-500">{ex.message}</p>
                    </div>
                    <span className="px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 font-semibold">
                      {ex.severity || ex.code}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
          <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2">
            <h3 className="text-sm font-bold text-slate-900">Month-over-Month Comparison</h3>
            {comparison ? (
              <div className="grid grid-cols-2 gap-2.5 pt-1">
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
                  <span className="text-slate-500 block">Gross Diff</span>
                  <span className="text-sm font-bold text-slate-900">{inr(comparison.grossDifference)}</span>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
                  <span className="text-slate-500 block">Net Diff</span>
                  <span className="text-sm font-bold text-emerald-700">
                    {inr(comparison.netDifference)} ({comparison.netPercentageChange ?? 0}%)
                  </span>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
                  <span className="text-slate-500 block">Overtime Diff</span>
                  <span className="text-sm font-bold text-slate-900">{inr(comparison.overtimeDifference)}</span>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
                  <span className="text-slate-500 block">Deductions Diff</span>
                  <span className="text-sm font-bold text-rose-700">{inr(comparison.deductionDifference)}</span>
                </div>
              </div>
            ) : (
              <p className="text-slate-400 py-3">No comparison data available.</p>
            )}
          </div>
        </div>
      )}

      {tab === 'loans' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 text-xs">
          <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2">
            <h3 className="text-sm font-bold text-slate-900">Employee Loans & EMI</h3>
            <div className="divide-y divide-slate-100 max-h-60 overflow-auto">
              {loans.map((loan) => (
                <div key={loan.id} className="py-2 flex items-center justify-between gap-2">
                  <div>
                    <p className="font-bold text-slate-800">{loan.employeeName || loan.userId}</p>
                    <p className="text-slate-500">
                      Principal: {inr(loan.principalAmount)} · EMI: {inr(loan.monthlyEmi)} · Bal: {inr(loan.remainingBalance)} ({loan.status})
                    </p>
                  </div>
                  {loan.status === 'PENDING' && (
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={async () => {
                          await api.decidePayrollLoan(loan.id, 'APPROVE');
                          await loadTabData('loans');
                        }}
                        className="p-1.5 rounded-lg bg-emerald-50 text-emerald-700 hover:bg-emerald-100 cursor-pointer"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await api.decidePayrollLoan(loan.id, 'REJECT');
                          await loadTabData('loans');
                        }}
                        className="p-1.5 rounded-lg bg-rose-50 text-rose-700 hover:bg-rose-100 cursor-pointer"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              ))}
              {loans.length === 0 && <p className="text-slate-400 py-3">No loan requests.</p>}
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2">
            <h3 className="text-sm font-bold text-slate-900">Expense Reimbursements</h3>
            <div className="divide-y divide-slate-100 max-h-60 overflow-auto">
              {reimbursements.map((rb) => (
                <div key={rb.id} className="py-2 flex items-center justify-between gap-2">
                  <div>
                    <p className="font-bold text-slate-800">{rb.title} ({inr(rb.amount)})</p>
                    <p className="text-slate-500">{rb.employeeName || rb.userId} · {rb.category} · {rb.status}</p>
                  </div>
                  {rb.status === 'PENDING' && (
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={async () => {
                          await api.decidePayrollReimbursement(rb.id, 'APPROVED');
                          await loadTabData('loans');
                        }}
                        className="p-1.5 rounded-lg bg-emerald-50 text-emerald-700 hover:bg-emerald-100 cursor-pointer"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await api.decidePayrollReimbursement(rb.id, 'REJECTED');
                          await loadTabData('loans');
                        }}
                        className="p-1.5 rounded-lg bg-rose-50 text-rose-700 hover:bg-rose-100 cursor-pointer"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              ))}
              {reimbursements.length === 0 && <p className="text-slate-400 py-3">No reimbursement claims.</p>}
            </div>
          </div>
        </div>
      )}

      {tab === 'settlements' && (
        <div className="space-y-4 text-xs">
          <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
            <h3 className="text-sm font-bold text-slate-900">Full & Final (F&F) Settlement</h3>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <select
                value={settlementForm.userId}
                onChange={(e) => setSettlementForm({ ...settlementForm, userId: e.target.value })}
                className="px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white"
              >
                <option value="">Select Employee</option>
                {staffOptions.map((s) => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </select>
              <input
                type="date"
                value={settlementForm.lastWorkingDate}
                onChange={(e) => setSettlementForm({ ...settlementForm, lastWorkingDate: e.target.value, resignationDate: e.target.value })}
                className="px-2.5 py-1.5 rounded-xl border border-slate-200"
              />
              <input
                type="number"
                placeholder="Pending Salary"
                value={settlementForm.pendingEarnedSalary}
                onChange={(e) => setSettlementForm({ ...settlementForm, pendingEarnedSalary: e.target.value })}
                className="px-2.5 py-1.5 rounded-xl border border-slate-200"
              />
              <button
                type="button"
                onClick={async () => {
                  if (!settlementForm.userId) return;
                  try {
                    await api.createPayrollSettlement({
                      userId: settlementForm.userId,
                      resignationDate: settlementForm.resignationDate || undefined,
                      lastWorkingDate: settlementForm.lastWorkingDate || undefined,
                      pendingEarnedSalary: Number(settlementForm.pendingEarnedSalary || 0),
                      leaveEncashmentAmount: Number(settlementForm.leaveEncashmentAmount || 0),
                      gratuityAmount: Number(settlementForm.gratuityAmount || 0),
                      noticePayAdjustment: Number(settlementForm.noticePayAdjustment || 0),
                    });
                    await loadTabData('settlements');
                    showToast({ title: 'Created', message: 'F&F settlement calculated.', type: 'success' });
                  } catch (err: any) {
                    showToast({ title: 'Error', message: err.message, type: 'error' });
                  }
                }}
                className="px-3 py-1.5 rounded-xl bg-[#086B43] text-white font-semibold cursor-pointer"
              >
                Calculate F&F
              </button>
            </div>
            <div className="divide-y divide-slate-100 max-h-40 overflow-auto">
              {settlements.map((st) => (
                <div key={st.id} className="py-2 flex items-center justify-between">
                  <div>
                    <span className="font-bold text-slate-800">{st.employeeName || st.userId}</span>{' '}
                    <span className="text-slate-500">· Net Payable: {inr(st.finalPayableAmount)} · {st.status}</span>
                  </div>
                  {st.status === 'DRAFT' && (
                    <button
                      type="button"
                      onClick={async () => {
                        await api.decidePayrollSettlement(st.id, 'APPROVED');
                        await loadTabData('settlements');
                      }}
                      className="px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 font-semibold cursor-pointer"
                    >
                      Approve
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2">
              <h3 className="text-sm font-bold text-slate-900">Payroll Disputes</h3>
              <div className="divide-y divide-slate-100 max-h-48 overflow-auto">
                {disputes.map((dp) => (
                  <div key={dp.id} className="py-2 flex items-center justify-between gap-2">
                    <div>
                      <p className="font-bold text-slate-800">{dp.employeeName || dp.userId} ({dp.status})</p>
                      <p className="text-slate-500">{dp.reason}</p>
                    </div>
                    {dp.status === 'OPEN' && (
                      <button
                        type="button"
                        onClick={async () => {
                          await api.resolvePayrollDispute(dp.id, 'RESOLVED', 'Resolved by Payroll Admin');
                          await loadTabData('settlements');
                        }}
                        className="px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 font-semibold cursor-pointer"
                      >
                        Resolve
                      </button>
                    )}
                  </div>
                ))}
                {disputes.length === 0 && <p className="text-slate-400 py-2">No payroll disputes.</p>}
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2">
              <h3 className="text-sm font-bold text-slate-900">Increment Requests</h3>
              <div className="divide-y divide-slate-100 max-h-48 overflow-auto">
                {increments.map((inc) => (
                  <div key={inc.id} className="py-2 flex items-center justify-between gap-2">
                    <div>
                      <p className="font-bold text-slate-800">{inc.employeeName || inc.userId} ({inc.status})</p>
                      <p className="text-slate-500">
                        {inr(inc.currentSalary)} → {inr(inc.requestedSalary)}
                      </p>
                    </div>
                    {inc.status === 'PENDING' && (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={async () => {
                            await api.decidePayrollIncrementRequest(inc.id, 'APPROVED');
                            await loadTabData('settlements');
                            onRefresh();
                          }}
                          className="p-1.5 rounded-lg bg-emerald-50 text-emerald-700 cursor-pointer"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            await api.decidePayrollIncrementRequest(inc.id, 'REJECTED');
                            await loadTabData('settlements');
                          }}
                          className="p-1.5 rounded-lg bg-rose-50 text-rose-700 cursor-pointer"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                ))}
                {increments.length === 0 && <p className="text-slate-400 py-2">No increment requests.</p>}
              </div>
            </div>
          </div>
        </div>
      )}

      {tab === 'simulator' && (
        <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3 text-xs">
          <h3 className="text-sm font-bold text-slate-900">What-If Salary Simulator</h3>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
            <input
              type="number"
              placeholder="Monthly Salary"
              value={simForm.monthlySalary}
              onChange={(e) => setSimForm({ ...simForm, monthlySalary: e.target.value })}
              className="px-2.5 py-1.5 rounded-xl border border-slate-200"
            />
            <input
              type="number"
              placeholder="Present Days"
              value={simForm.presentDays}
              onChange={(e) => setSimForm({ ...simForm, presentDays: e.target.value })}
              className="px-2.5 py-1.5 rounded-xl border border-slate-200"
            />
            <input
              type="number"
              placeholder="Overtime Hours"
              value={simForm.overtimeHours}
              onChange={(e) => setSimForm({ ...simForm, overtimeHours: e.target.value })}
              className="px-2.5 py-1.5 rounded-xl border border-slate-200"
            />
            <select
              value={simForm.salaryCalculationMethod}
              onChange={(e) => setSimForm({ ...simForm, salaryCalculationMethod: e.target.value })}
              className="px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white"
            >
              <option value="WORKING_DAYS">Working Days</option>
              <option value="CALENDAR_DAYS">Calendar Days</option>
              <option value="FIXED_26_DAYS">Fixed 26 Days</option>
            </select>
            <button
              type="button"
              onClick={async () => {
                try {
                  const res = await api.simulatePayroll({
                    monthlySalary: Number(simForm.monthlySalary || 0),
                    presentDays: Number(simForm.presentDays || 0),
                    overtimeHours: Number(simForm.overtimeHours || 0),
                    unpaidLeaveDays: Number(simForm.unpaidLeaveDays || 0),
                    salaryCalculationMethod: simForm.salaryCalculationMethod,
                    calculationBasis: 'DAYS',
                  });
                  setSimResult(res?.breakdown || res);
                } catch (err: any) {
                  showToast({ title: 'Simulation Error', message: err.message, type: 'error' });
                }
              }}
              className="px-3 py-1.5 rounded-xl bg-[#086B43] text-white font-semibold cursor-pointer"
            >
              Simulate
            </button>
          </div>
          {simResult && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-2">
              <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-100">
                <span className="text-slate-500 block">Gross Pay</span>
                <span className="font-bold text-slate-900">{inr(simResult.grossSalary)}</span>
              </div>
              <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-100">
                <span className="text-slate-500 block">Deductions</span>
                <span className="font-bold text-rose-700">{inr(simResult.totalDeductions)}</span>
              </div>
              <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-100">
                <span className="text-slate-500 block">Net Take-Home</span>
                <span className="font-bold text-emerald-700">{inr(simResult.netSalary)}</span>
              </div>
              <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-100">
                <span className="text-slate-500 block">Monthly CTC</span>
                <span className="font-bold text-slate-900">{inr(simResult.ctcMonthly ?? simResult.grossSalary)}</span>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export function EmployeeEnterpriseRequestsPanel({
  payslips,
  showToast,
}: {
  payslips: Array<{ id: string; payrollMonth: string }>;
  showToast?: (t: { title: string; message: string; type: 'success' | 'error' | 'warning' | 'info' }) => void;
}) {
  const [section, setSection] = useState<'none' | 'reimbursement' | 'loan' | 'dispute' | 'increment'>('none');
  const [reimbursements, setReimbursements] = useState<any[]>([]);
  const [loans, setLoans] = useState<any[]>([]);
  const [disputes, setDisputes] = useState<any[]>([]);
  const [increments, setIncrements] = useState<any[]>([]);

  const [rbForm, setRbForm] = useState({ title: '', category: 'Travel', amount: '' });
  const [loanForm, setLoanForm] = useState({ principalAmount: '', tenureMonths: '6', reason: '' });
  const [disputeForm, setDisputeForm] = useState({ payrollRecordId: '', reason: '' });
  const [incForm, setIncForm] = useState({ requestedSalary: '', reason: '' });

  const loadSection = useCallback(async (s: typeof section) => {
    if (s === 'none') return;
    try {
      if (s === 'reimbursement') setReimbursements(await api.listPayrollReimbursements());
      if (s === 'loan') setLoans(await api.listPayrollLoans());
      if (s === 'dispute') setDisputes(await api.listPayrollDisputes());
      if (s === 'increment') setIncrements(await api.listPayrollIncrementRequests());
    } catch {
      // handled silently in self-service panel
    }
  }, []);

  useEffect(() => {
    void loadSection(section);
  }, [section, loadSection]);

  return (
    <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs font-bold text-slate-800 mr-1">Payroll Self-Service:</span>
        {[
          { id: 'reimbursement' as const, label: 'Reimbursements', icon: <Receipt className="w-3.5 h-3.5" /> },
          { id: 'loan' as const, label: 'Loans', icon: <Banknote className="w-3.5 h-3.5" /> },
          { id: 'dispute' as const, label: 'Salary Disputes', icon: <AlertTriangle className="w-3.5 h-3.5" /> },
          { id: 'increment' as const, label: 'Increment Request', icon: <TrendingUp className="w-3.5 h-3.5" /> },
        ].map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setSection((prev) => (prev === item.id ? 'none' : item.id))}
            className={`px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer ${
              section === item.id
                ? 'bg-[#086B43] text-white'
                : 'bg-emerald-50 text-emerald-900 border border-emerald-200 hover:bg-emerald-100'
            }`}
          >
            {item.icon}
            <span>{item.label}</span>
          </button>
        ))}
      </div>

      {section === 'reimbursement' && (
        <div className="space-y-3 text-xs pt-2 border-t border-slate-100">
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
            <input
              placeholder="Expense Title"
              value={rbForm.title}
              onChange={(e) => setRbForm({ ...rbForm, title: e.target.value })}
              className="px-2.5 py-1.5 rounded-xl border border-slate-200"
            />
            <input
              placeholder="Category (Travel/Food)"
              value={rbForm.category}
              onChange={(e) => setRbForm({ ...rbForm, category: e.target.value })}
              className="px-2.5 py-1.5 rounded-xl border border-slate-200"
            />
            <input
              type="number"
              placeholder="Amount"
              value={rbForm.amount}
              onChange={(e) => setRbForm({ ...rbForm, amount: e.target.value })}
              className="px-2.5 py-1.5 rounded-xl border border-slate-200"
            />
            <button
              type="button"
              onClick={async () => {
                if (!rbForm.title || !rbForm.amount) return;
                await api.submitPayrollReimbursement({ ...rbForm, amount: Number(rbForm.amount) });
                setRbForm({ title: '', category: 'Travel', amount: '' });
                await loadSection('reimbursement');
                showToast?.({ title: 'Submitted', message: 'Reimbursement claim submitted.', type: 'success' });
              }}
              className="px-3 py-1.5 rounded-xl bg-[#086B43] text-white font-semibold cursor-pointer"
            >
              Submit Claim
            </button>
          </div>
          <div className="divide-y divide-slate-100">
            {reimbursements.map((r) => (
              <div key={r.id} className="py-1.5 flex justify-between">
                <span>{r.title} ({r.category})</span>
                <span className="font-semibold">{inr(r.amount)} · {r.status}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {section === 'loan' && (
        <div className="space-y-3 text-xs pt-2 border-t border-slate-100">
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
            <input
              type="number"
              placeholder="Loan Amount"
              value={loanForm.principalAmount}
              onChange={(e) => setLoanForm({ ...loanForm, principalAmount: e.target.value })}
              className="px-2.5 py-1.5 rounded-xl border border-slate-200"
            />
            <input
              type="number"
              placeholder="Tenure (Months)"
              value={loanForm.tenureMonths}
              onChange={(e) => setLoanForm({ ...loanForm, tenureMonths: e.target.value })}
              className="px-2.5 py-1.5 rounded-xl border border-slate-200"
            />
            <input
              placeholder="Reason"
              value={loanForm.reason}
              onChange={(e) => setLoanForm({ ...loanForm, reason: e.target.value })}
              className="px-2.5 py-1.5 rounded-xl border border-slate-200"
            />
            <button
              type="button"
              onClick={async () => {
                if (!loanForm.principalAmount) return;
                await api.requestPayrollLoan({
                  principalAmount: Number(loanForm.principalAmount),
                  tenureMonths: Number(loanForm.tenureMonths || 6),
                  reason: loanForm.reason,
                });
                setLoanForm({ principalAmount: '', tenureMonths: '6', reason: '' });
                await loadSection('loan');
                showToast?.({ title: 'Submitted', message: 'Loan request submitted.', type: 'success' });
              }}
              className="px-3 py-1.5 rounded-xl bg-[#086B43] text-white font-semibold cursor-pointer"
            >
              Request Loan
            </button>
          </div>
          <div className="divide-y divide-slate-100">
            {loans.map((l) => (
              <div key={l.id} className="py-1.5 flex justify-between">
                <span>Principal {inr(l.principalAmount)} · EMI {inr(l.monthlyEmi)}</span>
                <span className="font-semibold">Bal {inr(l.remainingBalance)} · {l.status}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {section === 'dispute' && (
        <div className="space-y-3 text-xs pt-2 border-t border-slate-100">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <select
              value={disputeForm.payrollRecordId}
              onChange={(e) => setDisputeForm({ ...disputeForm, payrollRecordId: e.target.value })}
              className="px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white"
            >
              <option value="">Select Payslip Month</option>
              {payslips.map((p) => (
                <option key={p.id} value={p.id}>{p.payrollMonth}</option>
              ))}
            </select>
            <input
              placeholder="Describe discrepancy"
              value={disputeForm.reason}
              onChange={(e) => setDisputeForm({ ...disputeForm, reason: e.target.value })}
              className="px-2.5 py-1.5 rounded-xl border border-slate-200"
            />
            <button
              type="button"
              onClick={async () => {
                if (!disputeForm.payrollRecordId || !disputeForm.reason) return;
                await api.createPayrollDispute(disputeForm);
                setDisputeForm({ payrollRecordId: '', reason: '' });
                await loadSection('dispute');
                showToast?.({ title: 'Submitted', message: 'Payroll dispute raised.', type: 'success' });
              }}
              className="px-3 py-1.5 rounded-xl bg-[#086B43] text-white font-semibold cursor-pointer"
            >
              Raise Dispute
            </button>
          </div>
          <div className="divide-y divide-slate-100">
            {disputes.map((d) => (
              <div key={d.id} className="py-1.5 flex justify-between">
                <span>{d.reason}</span>
                <span className="font-semibold">{d.status}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {section === 'increment' && (
        <div className="space-y-3 text-xs pt-2 border-t border-slate-100">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <input
              type="number"
              placeholder="Requested Monthly Salary"
              value={incForm.requestedSalary}
              onChange={(e) => setIncForm({ ...incForm, requestedSalary: e.target.value })}
              className="px-2.5 py-1.5 rounded-xl border border-slate-200"
            />
            <input
              placeholder="Justification"
              value={incForm.reason}
              onChange={(e) => setIncForm({ ...incForm, reason: e.target.value })}
              className="px-2.5 py-1.5 rounded-xl border border-slate-200"
            />
            <button
              type="button"
              onClick={async () => {
                if (!incForm.requestedSalary) return;
                await api.createPayrollIncrementRequest({
                  requestedSalary: Number(incForm.requestedSalary),
                  reason: incForm.reason,
                });
                setIncForm({ requestedSalary: '', reason: '' });
                await loadSection('increment');
                showToast?.({ title: 'Submitted', message: 'Increment request sent.', type: 'success' });
              }}
              className="px-3 py-1.5 rounded-xl bg-[#086B43] text-white font-semibold cursor-pointer"
            >
              Submit Request
            </button>
          </div>
          <div className="divide-y divide-slate-100">
            {increments.map((inc) => (
              <div key={inc.id} className="py-1.5 flex justify-between">
                <span>Requested: {inr(inc.requestedSalary)}</span>
                <span className="font-semibold">{inc.status}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
