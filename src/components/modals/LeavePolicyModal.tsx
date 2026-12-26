'use client';

import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Loader2, Save, ShieldCheck, Sparkles, X } from 'lucide-react';
import { api } from '../../lib/api';

type PolicyTab =
  | 'general'
  | 'credit'
  | 'eligibility'
  | 'carry_forward'
  | 'encashment'
  | 'approval'
  | 'payroll'
  | 'advanced';

const POLICY_TABS: Array<{ id: PolicyTab; label: string }> = [
  { id: 'general', label: 'General' },
  { id: 'credit', label: 'Leave Credit' },
  { id: 'eligibility', label: 'Eligibility' },
  { id: 'carry_forward', label: 'Carry Forward' },
  { id: 'encashment', label: 'Encashment' },
  { id: 'approval', label: 'Approval Rules' },
  { id: 'payroll', label: 'Payroll' },
  { id: 'advanced', label: 'Advanced Settings' },
];

interface LeavePolicyModalProps {
  isOpen: boolean;
  leaveTypes: Array<{ id: string; name: string; code?: string | null }>;
  editing?: any | null;
  onClose: () => void;
  onSaved: (message: string) => void;
}

export const LeavePolicyModal: React.FC<LeavePolicyModalProps> = ({
  isOpen,
  leaveTypes,
  editing,
  onClose,
  onSaved,
}) => {
  const [tab, setTab] = useState<PolicyTab>('general');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [preview, setPreview] = useState<any>(null);

  const [form, setForm] = useState({
    name: '',
    leaveTypeId: '',
    description: '',
    effectiveStart: '',
    effectiveEnd: '',
    cycleType: 'CALENDAR_YEAR',
    financialYearStartMonth: 4,
    creditFrequency: 'MONTHLY',
    creditAmount: 1.5,
    creditDay: 1,
    daysPerEarnedLeave: 20,
    maxAnnualLeave: 18,
    minDurationDays: 0.5,
    maxConsecutiveDays: '',
    advanceNoticeDays: '',
    allowBackdated: true,
    maxBackdatedDays: '',
    allowNegativeBalance: false,
    allowConvertToUnpaid: true,
    isPaid: true,
    paidPercentage: 100,
    allowHalfDay: true,
    requiresDocument: false,
    isActive: true,
    prorateByJoiningDate: true,
    probationEligible: true,
    noticePeriodEligible: false,
    genderRestriction: 'ALL',
    carryForwardEnabled: false,
    cfMaxDays: '',
    cfMaxAccumulated: '',
    cfValidityMonths: '',
    cfEncashExcess: false,
    encashEnabled: false,
    encashBasis: 'GROSS',
    encashMinBalance: 0,
    encashMaxDays: '',
    encashDivisor: 30,
    encashFixedPerDay: 0,
    encashCustomFormula: '',
    approvalRequired: true,
    requireRejectionReason: true,
    multiLevel: false,
    payrollDivisorMethod: 'FIXED_30',
    customDivisor: '',
    sandwichEnabled: false,
    sandwichWeeklyOffs: true,
    sandwichHolidays: true,
    sandwichBefore: false,
    sandwichAfter: false,
    changeNote: '',
  });

  useEffect(() => {
    if (!isOpen) return;
    const base = editing || {};
    const el = base.eligibility || {};
    const cf = base.carryForward || {};
    const enc = base.encashment || {};
    const app = base.approval || {};
    const pay = base.payroll || {};
    const sw = base.sandwich || {};
    setTab('general');
    setError('');
    setForm({
      name: base.name || '',
      leaveTypeId: base.leaveTypeId || leaveTypes[0]?.id || '',
      description: base.description || '',
      effectiveStart: base.effectiveStart || '',
      effectiveEnd: base.effectiveEnd || '',
      cycleType: base.cycleType || 'CALENDAR_YEAR',
      financialYearStartMonth: Number(base.financialYearStartMonth || 4),
      creditFrequency: base.creditFrequency || 'MONTHLY',
      creditAmount: Number(base.creditAmount ?? 1.5),
      creditDay: Number(base.creditDay || 1),
      daysPerEarnedLeave: Number(base.daysPerEarnedLeave || 20),
      maxAnnualLeave: base.maxAnnualLeave ?? 18,
      minDurationDays: Number(base.minDurationDays || 0.5),
      maxConsecutiveDays: base.maxConsecutiveDays ?? '',
      advanceNoticeDays: base.advanceNoticeDays ?? '',
      allowBackdated: base.allowBackdated !== false,
      maxBackdatedDays: base.maxBackdatedDays ?? '',
      allowNegativeBalance: Boolean(base.allowNegativeBalance),
      allowConvertToUnpaid: base.allowConvertToUnpaid !== false,
      isPaid: base.isPaid !== false,
      paidPercentage: Number(base.paidPercentage ?? 100),
      allowHalfDay: base.allowHalfDay !== false,
      requiresDocument: Boolean(base.requiresDocument),
      isActive: base.isActive !== false,
      prorateByJoiningDate: el.prorateByJoiningDate !== false,
      probationEligible: el.probationEligible !== false,
      noticePeriodEligible: Boolean(el.noticePeriodEligible),
      genderRestriction: el.genderRestriction || 'ALL',
      carryForwardEnabled: Boolean(cf.enabled),
      cfMaxDays: cf.maxDays ?? '',
      cfMaxAccumulated: cf.maxAccumulated ?? '',
      cfValidityMonths: cf.validityMonths ?? '',
      cfEncashExcess: Boolean(cf.encashExcess),
      encashEnabled: Boolean(enc.enabled),
      encashBasis: enc.basis || 'GROSS',
      encashMinBalance: Number(enc.minBalance || 0),
      encashMaxDays: enc.maxDays ?? '',
      encashDivisor: Number(enc.divisor || 30),
      encashFixedPerDay: Number(enc.fixedPerDayAmount || 0),
      encashCustomFormula: enc.customFormula || '',
      approvalRequired: app.required !== false,
      requireRejectionReason: app.requireRejectionReason !== false,
      multiLevel: Boolean(app.multiLevel),
      payrollDivisorMethod: pay.divisorMethod || 'FIXED_30',
      customDivisor: pay.customDivisor ?? '',
      sandwichEnabled: Boolean(sw.enabled),
      sandwichWeeklyOffs: sw.includeWeeklyOffs !== false,
      sandwichHolidays: sw.includeHolidays !== false,
      sandwichBefore: Boolean(sw.applyBeforeWeeklyOff),
      sandwichAfter: Boolean(sw.applyAfterWeeklyOff),
      changeNote: '',
    });
  }, [isOpen, editing, leaveTypes]);

  useEffect(() => {
    if (!isOpen) return;
    let active = true;
    const timer = setTimeout(() => {
      api
        .previewLeavePolicy({
          creditFrequency: form.creditFrequency,
          creditAmount: Number(form.creditAmount || 0),
          maxAnnualLeave: form.maxAnnualLeave === ('' as any) ? null : Number(form.maxAnnualLeave),
          carryForwardEnabled: form.carryForwardEnabled,
          maxCarryForwardDays: form.cfMaxDays === '' ? null : Number(form.cfMaxDays),
          maxAccumulatedBalance: form.cfMaxAccumulated === '' ? null : Number(form.cfMaxAccumulated),
          encashExcess: form.cfEncashExcess,
          payrollDivisorMethod: form.payrollDivisorMethod,
          customDivisor: form.customDivisor === '' ? null : Number(form.customDivisor),
          encashmentBasis: form.encashBasis,
          fixedPerDayAmount: Number(form.encashFixedPerDay || 0),
          customFormula: form.encashCustomFormula || null,
          sampleUsed: 4,
          sampleGross: 30000,
          sampleBasic: 15000,
          sampleEncashDays: 5,
        })
        .then((res) => {
          if (active) setPreview(res);
        })
        .catch(() => {});
    }, 250);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [
    isOpen,
    form.creditFrequency,
    form.creditAmount,
    form.maxAnnualLeave,
    form.carryForwardEnabled,
    form.cfMaxDays,
    form.cfMaxAccumulated,
    form.cfEncashExcess,
    form.payrollDivisorMethod,
    form.customDivisor,
    form.encashBasis,
    form.encashFixedPerDay,
    form.encashCustomFormula,
  ]);

  if (!isOpen || typeof document === 'undefined') return null;

  const setField = <K extends keyof typeof form>(key: K, value: (typeof form)[K]) => {
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim() || !form.leaveTypeId) {
      setError('Policy name and leave type are required.');
      return;
    }
    setSaving(true);
    setError('');
    const payload = {
      name: form.name.trim(),
      leaveTypeId: form.leaveTypeId,
      description: form.description.trim() || null,
      effectiveStart: form.effectiveStart || null,
      effectiveEnd: form.effectiveEnd || null,
      cycleType: form.cycleType,
      financialYearStartMonth: Number(form.financialYearStartMonth || 4),
      creditFrequency: form.creditFrequency,
      creditAmount: Number(form.creditAmount || 0),
      creditDay: Number(form.creditDay || 1),
      daysPerEarnedLeave: Number(form.daysPerEarnedLeave || 20),
      maxAnnualLeave: form.maxAnnualLeave === ('' as any) ? null : Number(form.maxAnnualLeave),
      minDurationDays: Number(form.minDurationDays || 0.5),
      maxConsecutiveDays: form.maxConsecutiveDays === '' ? null : Number(form.maxConsecutiveDays),
      advanceNoticeDays: form.advanceNoticeDays === '' ? null : Number(form.advanceNoticeDays),
      allowBackdated: form.allowBackdated,
      maxBackdatedDays: form.maxBackdatedDays === '' ? null : Number(form.maxBackdatedDays),
      allowNegativeBalance: form.allowNegativeBalance,
      allowConvertToUnpaid: form.allowConvertToUnpaid,
      isPaid: form.isPaid,
      paidPercentage: form.isPaid ? Number(form.paidPercentage ?? 100) : 0,
      allowHalfDay: form.allowHalfDay,
      requiresDocument: form.requiresDocument,
      isActive: form.isActive,
      eligibility: {
        prorateByJoiningDate: form.prorateByJoiningDate,
        probationEligible: form.probationEligible,
        noticePeriodEligible: form.noticePeriodEligible,
        genderRestriction: form.genderRestriction,
      },
      carryForward: {
        enabled: form.carryForwardEnabled,
        maxDays: form.cfMaxDays === '' ? null : Number(form.cfMaxDays),
        maxAccumulated: form.cfMaxAccumulated === '' ? null : Number(form.cfMaxAccumulated),
        validityMonths: form.cfValidityMonths === '' ? null : Number(form.cfValidityMonths),
        encashExcess: form.cfEncashExcess,
      },
      encashment: {
        enabled: form.encashEnabled,
        basis: form.encashBasis,
        minBalance: Number(form.encashMinBalance || 0),
        maxDays: form.encashMaxDays === '' ? null : Number(form.encashMaxDays),
        divisor: Number(form.encashDivisor || 30),
        fixedPerDayAmount: Number(form.encashFixedPerDay || 0),
        customFormula: form.encashCustomFormula || null,
      },
      approval: {
        required: form.approvalRequired,
        requireRejectionReason: form.requireRejectionReason,
        multiLevel: form.multiLevel,
      },
      payroll: {
        divisorMethod: form.payrollDivisorMethod,
        customDivisor: form.customDivisor === '' ? null : Number(form.customDivisor),
      },
      sandwich: {
        enabled: form.sandwichEnabled,
        includeWeeklyOffs: form.sandwichWeeklyOffs,
        includeHolidays: form.sandwichHolidays,
        applyBeforeWeeklyOff: form.sandwichBefore,
        applyAfterWeeklyOff: form.sandwichAfter,
      },
      changeNote: form.changeNote.trim() || undefined,
    };

    try {
      const res = editing?.id
        ? await api.updateLeavePolicy(editing.id, payload)
        : await api.createLeavePolicy(payload);
      onSaved(res?.message || 'Leave policy saved.');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not save policy.');
    } finally {
      setSaving(false);
    }
  };

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-[9999] flex items-center justify-center p-3 sm:p-4 bg-slate-900/35"
      onClick={() => !saving && onClose()}
    >
      <div
        className="w-full max-w-4xl max-h-[90dvh] bg-white rounded-3xl border border-[#DCE5E1] shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-slate-100 bg-[#F5FAF7] flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#D8F3DC] text-[#086B43] flex items-center justify-center">
              <ShieldCheck className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-[#0F2A1D]">
                {editing?.id ? `Edit Leave Policy (v${editing.version})` : 'Create Leave Policy'}
              </h3>
              <p className="text-[11px] text-[#526D5F]">8-section configurable policy with live calculation preview</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl text-slate-400 hover:bg-white hover:text-slate-700 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* 8 Section Tabs */}
        <div className="px-5 pt-3 border-b border-slate-100 flex items-center gap-1.5 overflow-x-auto [scrollbar-width:thin] shrink-0">
          {POLICY_TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`px-3 py-2 text-xs font-semibold rounded-t-xl border-b-2 whitespace-nowrap cursor-pointer transition ${
                tab === t.id
                  ? 'border-[#086B43] text-[#086B43] bg-[#F5FAF7]'
                  : 'border-transparent text-slate-500 hover:text-slate-800'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-5 space-y-4">
          {error && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-medium text-rose-700">
              {error}
            </div>
          )}

          {tab === 'general' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-xs">
              <div>
                <label className="font-semibold text-slate-700 block mb-1">Policy Name *</label>
                <input required value={form.name} onChange={(e) => setField('name', e.target.value)} placeholder="e.g., Standard Casual Leave Policy" className="w-full h-10 px-3 rounded-xl border border-[#DCE5E1]" />
              </div>
              <div>
                <label className="font-semibold text-slate-700 block mb-1">Leave Type *</label>
                <select required value={form.leaveTypeId} onChange={(e) => setField('leaveTypeId', e.target.value)} className="w-full h-10 px-3 rounded-xl border border-[#DCE5E1] bg-white">
                  {leaveTypes.map((lt) => (
                    <option key={lt.id} value={lt.id}>{lt.name}{lt.code ? ` (${lt.code})` : ''}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="font-semibold text-slate-700 block mb-1">Effective Start Date</label>
                <input type="date" value={form.effectiveStart} onChange={(e) => setField('effectiveStart', e.target.value)} className="w-full h-10 px-3 rounded-xl border border-[#DCE5E1]" />
              </div>
              <div>
                <label className="font-semibold text-slate-700 block mb-1">Effective End Date</label>
                <input type="date" value={form.effectiveEnd} onChange={(e) => setField('effectiveEnd', e.target.value)} className="w-full h-10 px-3 rounded-xl border border-[#DCE5E1]" />
              </div>
              <div className="sm:col-span-2">
                <label className="font-semibold text-slate-700 block mb-1">Description</label>
                <input value={form.description} onChange={(e) => setField('description', e.target.value)} placeholder="Short summary of policy rules" className="w-full h-10 px-3 rounded-xl border border-[#DCE5E1]" />
              </div>
              <label className="inline-flex items-center gap-2 font-semibold text-slate-700">
                <input type="checkbox" checked={form.isActive} onChange={(e) => setField('isActive', e.target.checked)} className="accent-[#086B43]" />
                Policy Active
              </label>
            </div>
          )}

          {tab === 'credit' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-xs">
              <div>
                <label className="font-semibold text-slate-700 block mb-1">Credit Frequency</label>
                <select value={form.creditFrequency} onChange={(e) => setField('creditFrequency', e.target.value)} className="w-full h-10 px-3 rounded-xl border border-[#DCE5E1] bg-white">
                  <option value="MONTHLY">Monthly (×12)</option>
                  <option value="QUARTERLY">Quarterly (×4)</option>
                  <option value="HALF_YEARLY">Half Yearly (×2)</option>
                  <option value="YEARLY">Yearly (×1)</option>
                  <option value="ONE_TIME">One-Time Allocation</option>
                  <option value="MANUAL">Manual Only</option>
                  <option value="ATTENDANCE_BASED">Attendance-Based Earned Leave</option>
                  <option value="CUSTOM">Custom Schedule</option>
                </select>
              </div>
              <div>
                <label className="font-semibold text-slate-700 block mb-1">Credit Days per Period (decimals ok)</label>
                <input type="number" step="0.5" min="0" value={form.creditAmount} onChange={(e) => setField('creditAmount', Number(e.target.value))} className="w-full h-10 px-3 rounded-xl border border-[#DCE5E1]" />
              </div>
              <div>
                <label className="font-semibold text-slate-700 block mb-1">Cycle Type</label>
                <select value={form.cycleType} onChange={(e) => setField('cycleType', e.target.value)} className="w-full h-10 px-3 rounded-xl border border-[#DCE5E1] bg-white">
                  <option value="CALENDAR_YEAR">Calendar Year (Jan–Dec)</option>
                  <option value="FINANCIAL_YEAR">Financial Year (Apr–Mar)</option>
                  <option value="CUSTOM">Custom Cycle</option>
                </select>
              </div>
              <div>
                <label className="font-semibold text-slate-700 block mb-1">Max Annual Leave Cap</label>
                <input type="number" step="0.5" min="0" value={form.maxAnnualLeave} onChange={(e) => setField('maxAnnualLeave', e.target.value === '' ? ('' as any) : Number(e.target.value))} className="w-full h-10 px-3 rounded-xl border border-[#DCE5E1]" />
              </div>
              <div>
                <label className="font-semibold text-slate-700 block mb-1">Credit Day of Month (1–28)</label>
                <input type="number" min="1" max="28" value={form.creditDay} onChange={(e) => setField('creditDay', Number(e.target.value))} className="w-full h-10 px-3 rounded-xl border border-[#DCE5E1]" />
              </div>
              {form.creditFrequency === 'ATTENDANCE_BASED' && (
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Present Days per 1 Earned Leave</label>
                  <input type="number" min="1" value={form.daysPerEarnedLeave} onChange={(e) => setField('daysPerEarnedLeave', Number(e.target.value))} className="w-full h-10 px-3 rounded-xl border border-[#DCE5E1]" />
                </div>
              )}
            </div>
          )}

          {tab === 'eligibility' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-xs">
              <label className="p-3 rounded-xl border border-[#DCE5E1] flex items-center gap-2.5 cursor-pointer">
                <input type="checkbox" checked={form.prorateByJoiningDate} onChange={(e) => setField('prorateByJoiningDate', e.target.checked)} className="accent-[#086B43]" />
                <div>
                  <p className="font-bold text-slate-800">Prorate by Joining Date</p>
                  <p className="text-[11px] text-slate-500">New hires get pro-rata leave days for partial cycles.</p>
                </div>
              </label>
              <label className="p-3 rounded-xl border border-[#DCE5E1] flex items-center gap-2.5 cursor-pointer">
                <input type="checkbox" checked={form.probationEligible} onChange={(e) => setField('probationEligible', e.target.checked)} className="accent-[#086B43]" />
                <div>
                  <p className="font-bold text-slate-800">Probation Period Eligible</p>
                  <p className="text-[11px] text-slate-500">Allow employees on probation to apply.</p>
                </div>
              </label>
              <label className="p-3 rounded-xl border border-[#DCE5E1] flex items-center gap-2.5 cursor-pointer">
                <input type="checkbox" checked={form.noticePeriodEligible} onChange={(e) => setField('noticePeriodEligible', e.target.checked)} className="accent-[#086B43]" />
                <div>
                  <p className="font-bold text-slate-800">Notice Period Eligible</p>
                  <p className="text-[11px] text-slate-500">Allow applying during resignation notice period.</p>
                </div>
              </label>
              <div>
                <label className="font-semibold text-slate-700 block mb-1">Gender Restriction</label>
                <select value={form.genderRestriction} onChange={(e) => setField('genderRestriction', e.target.value)} className="w-full h-10 px-3 rounded-xl border border-[#DCE5E1] bg-white">
                  <option value="ALL">All Employees</option>
                  <option value="FEMALE">Female Only (e.g., Maternity)</option>
                  <option value="MALE">Male Only (e.g., Paternity)</option>
                </select>
              </div>
            </div>
          )}

          {tab === 'carry_forward' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-xs">
              <label className="sm:col-span-2 p-3 rounded-xl border border-[#DCE5E1] bg-[#F8FCFA] flex items-center gap-2.5 cursor-pointer">
                <input type="checkbox" checked={form.carryForwardEnabled} onChange={(e) => setField('carryForwardEnabled', e.target.checked)} className="accent-[#086B43]" />
                <span className="font-bold text-slate-800">Enable Carry Forward to Next Cycle</span>
              </label>
              <div>
                <label className="font-semibold text-slate-700 block mb-1">Max Carry-Forward Days (blank = unlimited)</label>
                <input type="number" step="0.5" min="0" value={form.cfMaxDays} onChange={(e) => setField('cfMaxDays', e.target.value)} className="w-full h-10 px-3 rounded-xl border border-[#DCE5E1]" />
              </div>
              <div>
                <label className="font-semibold text-slate-700 block mb-1">Max Accumulated Balance</label>
                <input type="number" step="0.5" min="0" value={form.cfMaxAccumulated} onChange={(e) => setField('cfMaxAccumulated', e.target.value)} className="w-full h-10 px-3 rounded-xl border border-[#DCE5E1]" />
              </div>
              <div>
                <label className="font-semibold text-slate-700 block mb-1">Validity Period (months)</label>
                <input type="number" min="1" max="24" value={form.cfValidityMonths} onChange={(e) => setField('cfValidityMonths', e.target.value)} placeholder="Optional expiry months" className="w-full h-10 px-3 rounded-xl border border-[#DCE5E1]" />
              </div>
              <label className="p-3 rounded-xl border border-[#DCE5E1] flex items-center gap-2 cursor-pointer mt-4">
                <input type="checkbox" checked={form.cfEncashExcess} onChange={(e) => setField('cfEncashExcess', e.target.checked)} className="accent-[#086B43]" />
                <span className="font-semibold text-slate-800">Encash Excess Instead of Expiring</span>
              </label>
            </div>
          )}

          {tab === 'encashment' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-xs">
              <label className="sm:col-span-2 p-3 rounded-xl border border-[#DCE5E1] bg-[#F8FCFA] flex items-center gap-2.5 cursor-pointer">
                <input type="checkbox" checked={form.encashEnabled} onChange={(e) => setField('encashEnabled', e.target.checked)} className="accent-[#086B43]" />
                <span className="font-bold text-slate-800">Allow Leave Encashment</span>
              </label>
              <div>
                <label className="font-semibold text-slate-700 block mb-1">Calculation Basis</label>
                <select value={form.encashBasis} onChange={(e) => setField('encashBasis', e.target.value)} className="w-full h-10 px-3 rounded-xl border border-[#DCE5E1] bg-white">
                  <option value="GROSS">Gross Monthly Salary</option>
                  <option value="BASIC">Basic Salary</option>
                  <option value="FIXED_PER_DAY">Fixed Per-Day Amount</option>
                  <option value="CUSTOM">Custom Formula</option>
                </select>
              </div>
              <div>
                <label className="font-semibold text-slate-700 block mb-1">Salary Divisor (e.g., 30 / 26)</label>
                <input type="number" min="1" value={form.encashDivisor} onChange={(e) => setField('encashDivisor', Number(e.target.value))} className="w-full h-10 px-3 rounded-xl border border-[#DCE5E1]" />
              </div>
              <div>
                <label className="font-semibold text-slate-700 block mb-1">Min Balance Remaining</label>
                <input type="number" step="0.5" min="0" value={form.encashMinBalance} onChange={(e) => setField('encashMinBalance', Number(e.target.value))} className="w-full h-10 px-3 rounded-xl border border-[#DCE5E1]" />
              </div>
              <div>
                <label className="font-semibold text-slate-700 block mb-1">Max Encashable Days</label>
                <input type="number" step="0.5" min="0" value={form.encashMaxDays} onChange={(e) => setField('encashMaxDays', e.target.value)} className="w-full h-10 px-3 rounded-xl border border-[#DCE5E1]" />
              </div>
              {form.encashBasis === 'FIXED_PER_DAY' && (
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Fixed Per-Day Amount (₹)</label>
                  <input type="number" min="0" value={form.encashFixedPerDay} onChange={(e) => setField('encashFixedPerDay', Number(e.target.value))} className="w-full h-10 px-3 rounded-xl border border-[#DCE5E1]" />
                </div>
              )}
              {form.encashBasis === 'CUSTOM' && (
                <div className="sm:col-span-2">
                  <label className="font-semibold text-slate-700 block mb-1">Custom Formula (vars: basic, gross, days, divisor)</label>
                  <input value={form.encashCustomFormula} onChange={(e) => setField('encashCustomFormula', e.target.value)} placeholder="(basic / divisor) * days" className="w-full h-10 px-3 rounded-xl border border-[#DCE5E1] font-mono" />
                </div>
              )}
            </div>
          )}

          {tab === 'approval' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-xs">
              <label className="p-3 rounded-xl border border-[#DCE5E1] flex items-center gap-2.5 cursor-pointer">
                <input type="checkbox" checked={form.approvalRequired} onChange={(e) => setField('approvalRequired', e.target.checked)} className="accent-[#086B43]" />
                <span className="font-bold text-slate-800">Approval Required</span>
              </label>
              <label className="p-3 rounded-xl border border-[#DCE5E1] flex items-center gap-2.5 cursor-pointer">
                <input type="checkbox" checked={form.requireRejectionReason} onChange={(e) => setField('requireRejectionReason', e.target.checked)} className="accent-[#086B43]" />
                <span className="font-bold text-slate-800">Mandatory Reason on Rejection</span>
              </label>
              <label className="p-3 rounded-xl border border-[#DCE5E1] flex items-center gap-2.5 cursor-pointer">
                <input type="checkbox" checked={form.multiLevel} onChange={(e) => setField('multiLevel', e.target.checked)} className="accent-[#086B43]" />
                <span className="font-bold text-slate-800">Multi-Level Approval (uses assigned approvers)</span>
              </label>
              <label className="p-3 rounded-xl border border-[#DCE5E1] flex items-center gap-2.5 cursor-pointer">
                <input type="checkbox" checked={form.requiresDocument} onChange={(e) => setField('requiresDocument', e.target.checked)} className="accent-[#086B43]" />
                <span className="font-bold text-slate-800">Require Supporting Document</span>
              </label>
            </div>
          )}

          {tab === 'payroll' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-xs">
              <label className="p-3 rounded-xl border border-[#DCE5E1] flex items-center gap-2.5 cursor-pointer">
                <input type="checkbox" checked={form.isPaid} onChange={(e) => setField('isPaid', e.target.checked)} className="accent-[#086B43]" />
                <span className="font-bold text-slate-800">Paid Leave</span>
              </label>
              <div>
                <label className="font-semibold text-slate-700 block mb-1">Paid Percentage (%)</label>
                <input type="number" min="0" max="100" disabled={!form.isPaid} value={form.isPaid ? form.paidPercentage : 0} onChange={(e) => setField('paidPercentage', Number(e.target.value))} className="w-full h-10 px-3 rounded-xl border border-[#DCE5E1] disabled:bg-slate-50" />
              </div>
              <div>
                <label className="font-semibold text-slate-700 block mb-1">Payroll Salary Divisor Method</label>
                <select value={form.payrollDivisorMethod} onChange={(e) => setField('payrollDivisorMethod', e.target.value)} className="w-full h-10 px-3 rounded-xl border border-[#DCE5E1] bg-white">
                  <option value="CALENDAR_DAYS">Calendar Days</option>
                  <option value="ACTUAL_WORKING_DAYS">Actual Working Days</option>
                  <option value="FIXED_26">Fixed 26 Days</option>
                  <option value="FIXED_30">Fixed 30 Days</option>
                  <option value="CUSTOM">Custom Divisor</option>
                </select>
              </div>
              {form.payrollDivisorMethod === 'CUSTOM' && (
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Custom Divisor Days</label>
                  <input type="number" min="1" value={form.customDivisor} onChange={(e) => setField('customDivisor', e.target.value)} className="w-full h-10 px-3 rounded-xl border border-[#DCE5E1]" />
                </div>
              )}
              <label className="sm:col-span-2 p-3 rounded-xl border border-[#DCE5E1] flex items-center gap-2.5 cursor-pointer">
                <input type="checkbox" checked={form.allowConvertToUnpaid} onChange={(e) => setField('allowConvertToUnpaid', e.target.checked)} className="accent-[#086B43]" />
                <span className="font-semibold text-slate-800">Auto-convert overflow days to Unpaid (LOP) when balance is insufficient</span>
              </label>
            </div>
          )}

          {tab === 'advanced' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-xs">
              <label className="sm:col-span-2 p-3 rounded-xl border border-[#DCE5E1] bg-[#F8FCFA] flex items-center gap-2.5 cursor-pointer">
                <input type="checkbox" checked={form.sandwichEnabled} onChange={(e) => setField('sandwichEnabled', e.target.checked)} className="accent-[#086B43]" />
                <span className="font-bold text-slate-800">Enable Sandwich Leave Policy</span>
              </label>
              <label className="inline-flex items-center gap-2"><input type="checkbox" checked={form.sandwichWeeklyOffs} onChange={(e) => setField('sandwichWeeklyOffs', e.target.checked)} className="accent-[#086B43]" /> Include weekly offs between leave dates</label>
              <label className="inline-flex items-center gap-2"><input type="checkbox" checked={form.sandwichHolidays} onChange={(e) => setField('sandwichHolidays', e.target.checked)} className="accent-[#086B43]" /> Include public holidays between leave dates</label>
              <label className="inline-flex items-center gap-2"><input type="checkbox" checked={form.sandwichBefore} onChange={(e) => setField('sandwichBefore', e.target.checked)} className="accent-[#086B43]" /> Apply before weekly off</label>
              <label className="inline-flex items-center gap-2"><input type="checkbox" checked={form.sandwichAfter} onChange={(e) => setField('sandwichAfter', e.target.checked)} className="accent-[#086B43]" /> Apply after weekly off</label>
              <label className="inline-flex items-center gap-2"><input type="checkbox" checked={form.allowHalfDay} onChange={(e) => setField('allowHalfDay', e.target.checked)} className="accent-[#086B43]" /> Allow Half-Day leave</label>
              <label className="inline-flex items-center gap-2"><input type="checkbox" checked={form.allowNegativeBalance} onChange={(e) => setField('allowNegativeBalance', e.target.checked)} className="accent-[#086B43]" /> Allow Negative Balance</label>
              <label className="inline-flex items-center gap-2"><input type="checkbox" checked={form.allowBackdated} onChange={(e) => setField('allowBackdated', e.target.checked)} className="accent-[#086B43]" /> Allow Backdated Leave</label>
              <div>
                <label className="font-semibold text-slate-700 block mb-1">Max Consecutive Days</label>
                <input type="number" step="0.5" min="0" value={form.maxConsecutiveDays} onChange={(e) => setField('maxConsecutiveDays', e.target.value)} className="w-full h-10 px-3 rounded-xl border border-[#DCE5E1]" />
              </div>
              <div className="sm:col-span-2">
                <label className="font-semibold text-slate-700 block mb-1">Version Change Note</label>
                <input value={form.changeNote} onChange={(e) => setField('changeNote', e.target.value)} placeholder="e.g., Updated carry-forward cap for 2027" className="w-full h-10 px-3 rounded-xl border border-[#DCE5E1]" />
              </div>
            </div>
          )}

          {/* Live Policy Calculation Preview */}
          {preview && (
            <div className="p-4 rounded-2xl bg-[#E8F5EC] border border-[#CFEAD8] space-y-2">
              <div className="flex items-center gap-1.5 text-xs font-bold text-[#065C32]">
                <Sparkles className="w-3.5 h-3.5" />
                <span>Live Policy Calculation Preview</span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                <div className="bg-white rounded-xl p-2.5 border border-[#CFEAD8]">
                  <span className="text-[10px] text-slate-500 block">Annual Credit</span>
                  <span className="font-bold text-[#0F2A1D]">{preview.annualTotal} days/yr</span>
                </div>
                <div className="bg-white rounded-xl p-2.5 border border-[#CFEAD8]">
                  <span className="text-[10px] text-slate-500 block">CF (after 4 used)</span>
                  <span className="font-bold text-[#0F2A1D]">{preview.carryForward?.carryForwardDays ?? 0} carried / {preview.carryForward?.expiredDays ?? 0} exp</span>
                </div>
                <div className="bg-white rounded-xl p-2.5 border border-[#CFEAD8]">
                  <span className="text-[10px] text-slate-500 block">Payroll Divisor</span>
                  <span className="font-bold text-[#0F2A1D]">{preview.payrollDivisor} days</span>
                </div>
                <div className="bg-white rounded-xl p-2.5 border border-[#CFEAD8]">
                  <span className="text-[10px] text-slate-500 block">Encash (5d @ ₹30k)</span>
                  <span className="font-bold text-[#0F2A1D]">₹{preview.encashment?.totalAmount ?? 0}</span>
                </div>
              </div>
            </div>
          )}

          <div className="pt-2 border-t border-slate-100 flex items-center justify-end gap-2">
            <button type="button" onClick={onClose} className="h-9 px-4 rounded-xl border border-slate-200 bg-white text-slate-700 text-xs font-semibold cursor-pointer">
              Cancel
            </button>
            <button type="submit" disabled={saving} className="h-9 px-5 rounded-xl bg-[#086B43] hover:bg-[#065736] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50">
              {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
              <span>{editing?.id ? 'Save New Version' : 'Create Policy'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body,
  );
};
