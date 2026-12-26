'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertCircle,
  Calendar,
  CalendarClock,
  Check,
  ChevronDown,
  ChevronUp,
  Coins,
  Database,
  FileText,
  GitBranch,
  Layers,
  Loader2,
  Settings,
  ShieldCheck,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { api } from '../../lib/api';

type ModalTab = 'general' | 'policy' | 'eligibility' | 'encashment' | 'approval' | 'advanced';
type LeaveNature = 'paid' | 'unpaid' | 'partial';

const TABS: Array<{ id: ModalTab; label: string; Icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'general', label: 'General', Icon: Layers },
  { id: 'policy', label: 'Policy', Icon: Calendar },
  { id: 'eligibility', label: 'Eligibility', Icon: Users },
  { id: 'encashment', label: 'Encashment', Icon: Database },
  { id: 'approval', label: 'Approval', Icon: GitBranch },
  { id: 'advanced', label: 'Advanced', Icon: Settings },
];

const COLOR_SWATCHES = [
  { name: 'Emerald', value: '#22C55E' },
  { name: 'Forest Green', value: '#065C32' },
  { name: 'Ocean Blue', value: '#2563EB' },
  { name: 'Violet', value: '#7C3AED' },
  { name: 'Amber', value: '#D97706' },
  { name: 'Rose', value: '#E11D48' },
  { name: 'Teal', value: '#0D9488' },
  { name: 'Slate', value: '#475569' },
];

const EMPLOYMENT_TYPES = ['Full-time', 'Part-time', 'Contract', 'Intern', 'Probation'];

export interface LeaveTypeItem {
  id: string;
  name: string;
  code?: string | null;
  description?: string | null;
  color?: string | null;
  isPaid?: boolean;
  paidPercentage?: number;
  maxEntitlement?: number | null;
  allowHalfDay?: boolean;
  requiresDocument?: boolean;
  requiresApproval?: boolean;
  eligibility?: Record<string, unknown> | null;
  isActive?: boolean;
  daysPerYear?: number | null;
  daysAllowed?: number | null;
  preDays?: number | null;
  postDays?: number | null;
}

interface RefOption {
  id: string;
  label: string;
}

interface PolicyRecord {
  id: string;
  version?: number;
  effectiveStart?: string | null;
  effectiveEnd?: string | null;
  cycleType?: string;
  creditFrequency?: string;
  creditAmount?: number;
  creditDay?: number;
  maxAnnualLeave?: number | null;
  minDurationDays?: number;
  maxConsecutiveDays?: number | null;
  advanceNoticeDays?: number | null;
  allowBackdated?: boolean;
  allowNegativeBalance?: boolean;
  allowConvertToUnpaid?: boolean;
  isPaid?: boolean;
  paidPercentage?: number;
  allowHalfDay?: boolean;
  requiresDocument?: boolean;
  eligibility?: Record<string, unknown>;
  carryForward?: Record<string, unknown>;
  encashment?: Record<string, unknown>;
  approval?: Record<string, unknown>;
  payroll?: Record<string, unknown>;
  sandwich?: Record<string, unknown>;
  advanced?: Record<string, unknown>;
}

interface LeaveTypePolicyModalProps {
  isOpen: boolean;
  editingType: LeaveTypeItem | null;
  existingTypes: LeaveTypeItem[];
  onClose: () => void;
  onSaved: (message: string) => void;
}

interface ToggleSwitchProps {
  label: string;
  checked: boolean;
  onChange: (next: boolean) => void;
  hint?: string;
}

const ToggleSwitch: React.FC<ToggleSwitchProps> = ({ label, checked, onChange, hint }) => (
  <div className="flex flex-col gap-1.5">
    <span className="text-[13px] font-bold text-slate-900">{label}</span>
    <div className="flex items-center gap-2.5">
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        onClick={() => onChange(!checked)}
        className={`relative w-12 h-7 rounded-full transition-colors duration-200 cursor-pointer shrink-0 ${
          checked ? 'bg-[#065C32]' : 'bg-[#CBD5E1]'
        }`}
      >
        <span
          className={`absolute top-1 left-1 w-5 h-5 rounded-full bg-white shadow-sm transition-transform duration-200 ${
            checked ? 'translate-x-5' : 'translate-x-0'
          }`}
        />
      </button>
      {hint && <span className="text-xs text-slate-500">{hint}</span>}
    </div>
  </div>
);

interface InlineToggleRowProps {
  label: string;
  desc?: string;
  checked: boolean;
  onChange: (next: boolean) => void;
}

const InlineToggleRow: React.FC<InlineToggleRowProps> = ({ label, desc, checked, onChange }) => (
  <div className="flex items-center justify-between gap-3 py-2.5 px-3 rounded-xl border border-[#E6EFE9] bg-[#FAFDFB]">
    <div className="min-w-0">
      <p className="text-xs font-bold text-slate-900">{label}</p>
      {desc && <p className="text-[11px] text-slate-500 mt-0.5">{desc}</p>}
    </div>
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={`relative w-11 h-6 rounded-full transition-colors duration-200 cursor-pointer shrink-0 ${
        checked ? 'bg-[#065C32]' : 'bg-[#CBD5E1]'
      }`}
    >
      <span
        className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow-sm transition-transform duration-200 ${
          checked ? 'translate-x-5' : 'translate-x-0'
        }`}
      />
    </button>
  </div>
);

const CREDIT_FREQ_LABELS: Record<string, string> = {
  MONTHLY: 'Monthly',
  QUARTERLY: 'Quarterly',
  HALF_YEARLY: 'Half Yearly',
  YEARLY: 'Yearly',
  MANUAL: 'Manual Allocation',
  ONE_TIME: 'One Time Allocation',
};

const ELIGIBILITY_LABELS: Record<string, string> = {
  ALL: 'All Employees',
  SELECTED_EMPLOYEES: 'Selected Employees',
  DEPARTMENT: 'Department Wise',
  DESIGNATION: 'Designation Wise',
  BRANCH: 'Branch Wise',
  EMPLOYMENT_TYPE: 'Employment Type Wise',
};

export const LeaveTypePolicyModal: React.FC<LeaveTypePolicyModalProps> = ({
  isOpen,
  editingType,
  existingTypes,
  onClose,
  onSaved,
}) => {
  const isEditing = Boolean(editingType?.id);
  const [activeTab, setActiveTab] = useState<ModalTab>('general');
  const [colorMenuOpen, setColorMenuOpen] = useState(false);
  const [mobileSummaryOpen, setMobileSummaryOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [loadingPolicy, setLoadingPolicy] = useState(false);
  const [linkedPolicyId, setLinkedPolicyId] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState('');
  const [tabErrors, setTabErrors] = useState<Partial<Record<ModalTab, string>>>({});

  // Reference options loaded from existing APIs
  const [employeeOpts, setEmployeeOpts] = useState<RefOption[]>([]);
  const [departmentOpts, setDepartmentOpts] = useState<RefOption[]>([]);
  const [designationOpts, setDesignationOpts] = useState<RefOption[]>([]);

  // Tab 1: General
  const [name, setName] = useState(editingType?.name || '');
  const [code, setCode] = useState(editingType?.code || '');
  const [description, setDescription] = useState(editingType?.description || '');
  const [color, setColor] = useState(editingType?.color || '#22C55E');
  const [leaveNature, setLeaveNature] = useState<LeaveNature>(() => {
    if (editingType?.isPaid === false) return 'unpaid';
    const pct = Number(editingType?.paidPercentage ?? 100);
    if (pct > 0 && pct < 100) return 'partial';
    return 'paid';
  });
  const [paidPercentage, setPaidPercentage] = useState(
    editingType?.isPaid === false ? 0 : Number(editingType?.paidPercentage ?? 100),
  );
  const [allowHalfDay, setAllowHalfDay] = useState(editingType?.allowHalfDay !== false);
  const [requiresDocument, setRequiresDocument] = useState(Boolean(editingType?.requiresDocument));
  const [isActive, setIsActive] = useState(editingType?.isActive !== false);

  // Tab 2: Policy & Carry Forward
  const [creditFrequency, setCreditFrequency] = useState('MONTHLY');
  const [creditDays, setCreditDays] = useState(() => {
    const yr = Number(editingType?.daysPerYear ?? editingType?.daysAllowed ?? 0);
    return yr > 0 ? String(Math.round((yr / 12) * 100) / 100) : '1.5';
  });
  const [creditDay, setCreditDay] = useState('1');
  const [annualLimit, setAnnualLimit] = useState(
    editingType?.daysPerYear != null ? String(editingType.daysPerYear) : '18',
  );
  const [policyStartDate, setPolicyStartDate] = useState('');
  const [policyEndDate, setPolicyEndDate] = useState('');
  const [cycleType, setCycleType] = useState('CALENDAR_YEAR');
  const [maxConsecutiveDays, setMaxConsecutiveDays] = useState('');
  const [minDurationDays, setMinDurationDays] = useState('0.5');

  const [carryForwardEnabled, setCarryForwardEnabled] = useState(false);
  const [carryForwardFrequency, setCarryForwardFrequency] = useState('YEARLY');
  const [unlimitedCarryForward, setUnlimitedCarryForward] = useState(false);
  const [maxCarryForwardDays, setMaxCarryForwardDays] = useState('12');
  const [maxAccumulatedBalance, setMaxAccumulatedBalance] = useState('');
  const [carryForwardExpiry, setCarryForwardExpiry] = useState(false);
  const [expiryDurationMonths, setExpiryDurationMonths] = useState('3');
  const [autoLeaveReset, setAutoLeaveReset] = useState(false);

  // Tab 3: Eligibility
  const [eligibilityScope, setEligibilityScope] = useState('ALL');
  const [selectedEmployeeIds, setSelectedEmployeeIds] = useState<string[]>([]);
  const [selectedDepartmentIds, setSelectedDepartmentIds] = useState<string[]>([]);
  const [selectedDesignationIds, setSelectedDesignationIds] = useState<string[]>([]);
  const [branchText, setBranchText] = useState('');
  const [selectedEmploymentTypes, setSelectedEmploymentTypes] = useState<string[]>([]);
  const [allowDuringProbation, setAllowDuringProbation] = useState(true);
  const [allowDuringNoticePeriod, setAllowDuringNoticePeriod] = useState(false);
  const [prorateByJoiningDate, setProrateByJoiningDate] = useState(true);
  const [autoNewEmployeeAllocation, setAutoNewEmployeeAllocation] = useState(true);

  // Tab 4: Encashment
  const [encashEnabled, setEncashEnabled] = useState(false);
  const [encashFrequency, setEncashFrequency] = useState('YEARLY');
  const [encashMinBalance, setEncashMinBalance] = useState('5');
  const [encashMaxDays, setEncashMaxDays] = useState('10');
  const [encashMinRemaining, setEncashMinRemaining] = useState('2');
  const [encashBasis, setEncashBasis] = useState('GROSS');
  const [encashDivisorMethod, setEncashDivisorMethod] = useState('FIXED_30');
  const [encashCustomDivisor, setEncashCustomDivisor] = useState('30');
  const [encashFixedPerDay, setEncashFixedPerDay] = useState('1000');
  const [encashApprovalRequired, setEncashApprovalRequired] = useState(true);
  const [encashCarryForwardRemaining, setEncashCarryForwardRemaining] = useState(true);

  // Tab 5: Approval
  const [preDays, setPreDays] = useState(editingType?.preDays != null ? String(editingType.preDays) : '');
  const [postDays, setPostDays] = useState(editingType?.postDays != null ? String(editingType.postDays) : '');
  const [managerApproval, setManagerApproval] = useState(true);
  const [hrApproval, setHrApproval] = useState(true);
  const [adminApproval, setAdminApproval] = useState(true);
  const [multiLevelApproval, setMultiLevelApproval] = useState(false);
  const [minDaysForDocument, setMinDaysForDocument] = useState('2');
  const [allowBackdated, setAllowBackdated] = useState(true);
  const [allowFuture, setAllowFuture] = useState(true);
  const [mandatoryRejectionReason, setMandatoryRejectionReason] = useState(true);

  // Tab 6: Advanced
  const [allowNegativeBalance, setAllowNegativeBalance] = useState(false);
  const [allowSandwichLeave, setAllowSandwichLeave] = useState(false);
  const [includeWeeklyOffs, setIncludeWeeklyOffs] = useState(true);
  const [includePublicHolidays, setIncludePublicHolidays] = useState(true);
  const [convertExcessToUnpaid, setConvertExcessToUnpaid] = useState(true);
  const [maxMonthlyUsage, setMaxMonthlyUsage] = useState('');
  const [maxYearlyUsage, setMaxYearlyUsage] = useState('');
  const [autoAttendanceIntegration, setAutoAttendanceIntegration] = useState(true);
  const [autoPayrollIntegration, setAutoPayrollIntegration] = useState(true);

  // Load reference dropdown lists & saved policy when editing
  useEffect(() => {
    if (!isOpen) return;
    let active = true;
    Promise.allSettled([api.getEmployees(), api.getDepartments(), api.getDesignations()]).then(
      ([empRes, deptRes, desigRes]) => {
        if (!active) return;
        if (empRes.status === 'fulfilled' && Array.isArray(empRes.value)) {
          setEmployeeOpts(
            empRes.value.map((e: { id: string; firstName?: string; lastName?: string; email?: string }) => ({
              id: String(e.id),
              label: `${e.firstName || ''} ${e.lastName || ''}`.trim() || e.email || e.id,
            })),
          );
        }
        if (deptRes.status === 'fulfilled' && Array.isArray(deptRes.value)) {
          setDepartmentOpts(
            deptRes.value.map((d: { id: string; name?: string }) => ({
              id: String(d.id),
              label: String(d.name || d.id),
            })),
          );
        }
        if (desigRes.status === 'fulfilled' && Array.isArray(desigRes.value)) {
          setDesignationOpts(
            desigRes.value.map((d: { id: string; title?: string; name?: string }) => ({
              id: String(d.id),
              label: String(d.title || d.name || d.id),
            })),
          );
        }
      },
    );

    if (editingType?.id) {
      api
        .listLeavePolicies(editingType.id)
        .then((list: PolicyRecord[]) => {
          if (!active || !Array.isArray(list) || list.length === 0) return;
          const p = list[0];
          setLinkedPolicyId(p.id);
          if (p.creditFrequency) setCreditFrequency(p.creditFrequency);
          if (p.creditAmount != null) setCreditDays(String(p.creditAmount));
          if (p.creditDay != null) setCreditDay(String(p.creditDay));
          if (p.maxAnnualLeave != null) setAnnualLimit(String(p.maxAnnualLeave));
          if (p.effectiveStart) setPolicyStartDate(p.effectiveStart);
          if (p.effectiveEnd) setPolicyEndDate(p.effectiveEnd);
          if (p.cycleType) setCycleType(p.cycleType);
          if (p.maxConsecutiveDays != null) setMaxConsecutiveDays(String(p.maxConsecutiveDays));
          if (p.minDurationDays != null) setMinDurationDays(String(p.minDurationDays));
          if (p.allowBackdated != null) setAllowBackdated(Boolean(p.allowBackdated));
          if (p.allowNegativeBalance != null) setAllowNegativeBalance(Boolean(p.allowNegativeBalance));
          if (p.allowConvertToUnpaid != null) setConvertExcessToUnpaid(Boolean(p.allowConvertToUnpaid));
          if (p.allowHalfDay != null) setAllowHalfDay(Boolean(p.allowHalfDay));
          if (p.requiresDocument != null) setRequiresDocument(Boolean(p.requiresDocument));

          const cf = p.carryForward || {};
          setCarryForwardEnabled(Boolean(cf.enabled));
          if (typeof cf.frequency === 'string') setCarryForwardFrequency(cf.frequency);
          setUnlimitedCarryForward(Boolean(cf.unlimited));
          if (cf.maxDays != null && cf.maxDays !== '') setMaxCarryForwardDays(String(cf.maxDays));
          if (cf.maxAccumulated != null && cf.maxAccumulated !== '') setMaxAccumulatedBalance(String(cf.maxAccumulated));
          setCarryForwardExpiry(Boolean(cf.expiryEnabled || cf.validityMonths));
          if (cf.validityMonths != null && cf.validityMonths !== '') setExpiryDurationMonths(String(cf.validityMonths));
          setAutoLeaveReset(Boolean(cf.autoReset));

          const el = p.eligibility || {};
          if (typeof el.scope === 'string') setEligibilityScope(el.scope);
          if (Array.isArray(el.employeeIds)) setSelectedEmployeeIds(el.employeeIds.map(String));
          if (Array.isArray(el.departmentIds)) setSelectedDepartmentIds(el.departmentIds.map(String));
          if (Array.isArray(el.designationIds)) setSelectedDesignationIds(el.designationIds.map(String));
          if (typeof el.branches === 'string') setBranchText(el.branches);
          if (Array.isArray(el.employmentTypes)) setSelectedEmploymentTypes(el.employmentTypes.map(String));
          if (el.probationEligible != null) setAllowDuringProbation(Boolean(el.probationEligible));
          if (el.noticePeriodEligible != null) setAllowDuringNoticePeriod(Boolean(el.noticePeriodEligible));
          if (el.prorateByJoiningDate != null) setProrateByJoiningDate(Boolean(el.prorateByJoiningDate));
          if (el.autoNewEmployeeAllocation != null) setAutoNewEmployeeAllocation(Boolean(el.autoNewEmployeeAllocation));

          const enc = p.encashment || {};
          setEncashEnabled(Boolean(enc.enabled));
          if (typeof enc.frequency === 'string') setEncashFrequency(enc.frequency);
          if (enc.minBalance != null) setEncashMinBalance(String(enc.minBalance));
          if (enc.maxDays != null) setEncashMaxDays(String(enc.maxDays));
          if (enc.minRemaining != null) setEncashMinRemaining(String(enc.minRemaining));
          if (typeof enc.basis === 'string') setEncashBasis(enc.basis);
          if (typeof enc.divisorMethod === 'string') setEncashDivisorMethod(enc.divisorMethod);
          if (enc.divisor != null) setEncashCustomDivisor(String(enc.divisor));
          if (enc.fixedPerDayAmount != null) setEncashFixedPerDay(String(enc.fixedPerDayAmount));
          if (enc.approvalRequired != null) setEncashApprovalRequired(Boolean(enc.approvalRequired));
          if (enc.carryForwardRemaining != null) setEncashCarryForwardRemaining(Boolean(enc.carryForwardRemaining));

          const app = p.approval || {};
          if (app.managerApproval != null) setManagerApproval(Boolean(app.managerApproval));
          if (app.hrApproval != null) setHrApproval(Boolean(app.hrApproval));
          if (app.adminApproval != null) setAdminApproval(Boolean(app.adminApproval));
          if (app.multiLevel != null) setMultiLevelApproval(Boolean(app.multiLevel));
          if (app.minDaysForDocument != null) setMinDaysForDocument(String(app.minDaysForDocument));
          if (app.allowFuture != null) setAllowFuture(Boolean(app.allowFuture));
          if (app.requireRejectionReason != null) setMandatoryRejectionReason(Boolean(app.requireRejectionReason));

          const sw = p.sandwich || {};
          setAllowSandwichLeave(Boolean(sw.enabled));
          if (sw.includeWeeklyOffs != null) setIncludeWeeklyOffs(Boolean(sw.includeWeeklyOffs));
          if (sw.includeHolidays != null) setIncludePublicHolidays(Boolean(sw.includeHolidays));

          const adv = p.advanced || {};
          if (adv.maxMonthlyUsage != null) setMaxMonthlyUsage(String(adv.maxMonthlyUsage));
          if (adv.maxYearlyUsage != null) setMaxYearlyUsage(String(adv.maxYearlyUsage));
          if (adv.autoAttendanceIntegration != null) setAutoAttendanceIntegration(Boolean(adv.autoAttendanceIntegration));
          if (adv.autoPayrollIntegration != null) setAutoPayrollIntegration(Boolean(adv.autoPayrollIntegration));
        })
        .catch(() => {})
        .finally(() => {
          if (active) setLoadingPolicy(false);
        });
    }

    return () => {
      active = false;
    };
  }, [isOpen, editingType?.id]);

  // Live entitlement calculation
  const computedAnnualEntitlement = useMemo(() => {
    const cd = Number(creditDays || 0);
    if (!Number.isFinite(cd) || cd < 0) return 0;
    const mult =
      creditFrequency === 'MONTHLY'
        ? 12
        : creditFrequency === 'QUARTERLY'
          ? 4
          : creditFrequency === 'HALF_YEARLY'
            ? 2
            : creditFrequency === 'YEARLY'
              ? 1
              : 0;
    if (mult === 0) return Number(annualLimit || 0);
    return Math.round(cd * mult * 100) / 100;
  }, [creditDays, creditFrequency, annualLimit]);

  const encashDivisorNumeric = useMemo(() => {
    if (encashDivisorMethod === 'FIXED_26') return 26;
    if (encashDivisorMethod === 'FIXED_30') return 30;
    if (encashDivisorMethod === 'CUSTOM') return Math.max(1, Number(encashCustomDivisor || 30));
    if (encashDivisorMethod === 'ACTUAL_WORKING_DAYS') return 22;
    return 30;
  }, [encashDivisorMethod, encashCustomDivisor]);

  const sampleEncashPreview = useMemo(() => {
    const days = 5;
    if (encashBasis === 'FIXED_PER_DAY') {
      const perDay = Math.max(0, Number(encashFixedPerDay || 0));
      return { perDay, total: Math.round(perDay * days) };
    }
    const base = encashBasis === 'BASIC' ? 15000 : 30000;
    const perDay = Math.round((base / encashDivisorNumeric) * 100) / 100;
    return { perDay, total: Math.round(perDay * days) };
  }, [encashBasis, encashDivisorNumeric, encashFixedPerDay]);

  if (!isOpen || typeof document === 'undefined') return null;

  const toggleMulti = (list: string[], id: string, setter: (next: string[]) => void) => {
    setter(list.includes(id) ? list.filter((item) => item !== id) : [...list, id]);
  };

  const validateAll = () => {
    const errs: Partial<Record<ModalTab, string>> = {};
    const cleanName = name.trim();
    const cleanCode = code.trim().toUpperCase();

    if (cleanName.length < 2) errs.general = 'Leave type name is required (min 2 chars).';
    if (!cleanCode) errs.general = 'Short code is required (e.g., CL, SL).';
    if (
      cleanName &&
      existingTypes.some((t) => t.id !== editingType?.id && t.name.trim().toLowerCase() === cleanName.toLowerCase())
    ) {
      errs.general = `"${cleanName}" already exists in this company.`;
    }
    if (
      cleanCode &&
      existingTypes.some((t) => t.id !== editingType?.id && String(t.code || '').trim().toUpperCase() === cleanCode)
    ) {
      errs.general = `Short code "${cleanCode}" is already used.`;
    }
    if (leaveNature === 'partial' && (paidPercentage <= 0 || paidPercentage >= 100)) {
      errs.general = 'Partially paid percentage must be between 1 and 99.';
    }
    if (Number(creditDays) < 0 || Number.isNaN(Number(creditDays))) {
      errs.policy = 'Credit days must be a valid non-negative number.';
    }
    if (policyStartDate && policyEndDate && policyEndDate < policyStartDate) {
      errs.policy = 'Policy End Date must be after Start Date.';
    }
    if (encashEnabled && encashDivisorMethod === 'CUSTOM' && Number(encashCustomDivisor) <= 0) {
      errs.encashment = 'Custom divisor must be greater than 0.';
    }

    setTabErrors(errs);
    const firstTab = Object.keys(errs)[0] as ModalTab | undefined;
    if (firstTab) {
      setActiveTab(firstTab);
      setSubmitError(errs[firstTab] || 'Please check highlighted fields.');
      return false;
    }
    return true;
  };

  const handleSave = async () => {
    if (saving || !validateAll()) return;
    setSaving(true);
    setSubmitError('');

    const isPaid = leaveNature !== 'unpaid';
    const effectivePct = leaveNature === 'unpaid' ? 0 : leaveNature === 'paid' ? 100 : Number(paidPercentage);
    const annualEnt = annualLimit !== '' ? Number(annualLimit) : computedAnnualEntitlement;

    const eligibilityPayload = {
      scope: eligibilityScope,
      employeeIds: selectedEmployeeIds,
      departmentIds: selectedDepartmentIds,
      designationIds: selectedDesignationIds,
      branches: branchText.trim(),
      employmentTypes: selectedEmploymentTypes,
      probationEligible: allowDuringProbation,
      noticePeriodEligible: allowDuringNoticePeriod,
      prorateByJoiningDate,
      autoNewEmployeeAllocation,
    };

    try {
      const typePayload = {
        name: name.trim(),
        code: code.trim().toUpperCase(),
        description: description.trim() || null,
        color,
        isPaid,
        paidPercentage: effectivePct,
        daysPerYear: annualEnt,
        maxEntitlement: annualEnt,
        allowHalfDay,
        requiresDocument,
        requiresApproval: managerApproval || hrApproval || adminApproval,
        eligibility: eligibilityPayload,
        isActive,
        preDays: preDays === '' ? null : Number(preDays),
        postDays: postDays === '' ? null : Number(postDays),
      };

      const savedType = isEditing && editingType?.id
        ? await api.updateLeaveType(editingType.id, typePayload)
        : await api.createLeaveType(typePayload);

      const leaveTypeId = savedType?.id || editingType?.id;
      if (!leaveTypeId) throw new Error('Leave type ID was not returned from server.');

      const policyPayload = {
        name: `${name.trim()} Policy`,
        leaveTypeId,
        description: description.trim() || null,
        effectiveStart: policyStartDate || null,
        effectiveEnd: policyEndDate || null,
        cycleType,
        creditFrequency,
        creditAmount: Number(creditDays || 0),
        creditDay: Math.min(28, Math.max(1, Number(creditDay || 1))),
        maxAnnualLeave: annualEnt,
        minDurationDays: Math.max(0.5, Number(minDurationDays || 0.5)),
        maxConsecutiveDays: maxConsecutiveDays === '' ? null : Number(maxConsecutiveDays),
        advanceNoticeDays: preDays === '' ? null : Number(preDays),
        allowBackdated,
        maxBackdatedDays: postDays === '' ? null : Number(postDays),
        allowNegativeBalance,
        allowConvertToUnpaid: convertExcessToUnpaid,
        isPaid,
        paidPercentage: effectivePct,
        allowHalfDay,
        requiresDocument,
        isActive,
        eligibility: eligibilityPayload,
        carryForward: {
          enabled: carryForwardEnabled,
          frequency: carryForwardFrequency,
          unlimited: unlimitedCarryForward,
          maxDays: unlimitedCarryForward || maxCarryForwardDays === '' ? null : Number(maxCarryForwardDays),
          maxAccumulated: maxAccumulatedBalance === '' ? null : Number(maxAccumulatedBalance),
          expiryEnabled: carryForwardExpiry,
          validityMonths: carryForwardExpiry && expiryDurationMonths !== '' ? Number(expiryDurationMonths) : null,
          autoReset: autoLeaveReset,
        },
        encashment: {
          enabled: encashEnabled,
          frequency: encashFrequency,
          minBalance: Number(encashMinBalance || 0),
          maxDays: encashMaxDays === '' ? null : Number(encashMaxDays),
          minRemaining: Number(encashMinRemaining || 0),
          basis: encashBasis,
          divisorMethod: encashDivisorMethod,
          divisor: encashDivisorNumeric,
          fixedPerDayAmount: Number(encashFixedPerDay || 0),
          approvalRequired: encashApprovalRequired,
          carryForwardRemaining: encashCarryForwardRemaining,
        },
        approval: {
          required: managerApproval || hrApproval || adminApproval,
          managerApproval,
          hrApproval,
          adminApproval,
          multiLevel: multiLevelApproval,
          minDaysForDocument: Number(minDaysForDocument || 0),
          allowFuture,
          requireRejectionReason: mandatoryRejectionReason,
        },
        payroll: {
          divisorMethod: encashDivisorMethod,
          customDivisor: encashDivisorMethod === 'CUSTOM' ? Number(encashCustomDivisor || 30) : null,
        },
        sandwich: {
          enabled: allowSandwichLeave,
          includeWeeklyOffs,
          includeHolidays: includePublicHolidays,
        },
        advanced: {
          maxMonthlyUsage: maxMonthlyUsage === '' ? null : Number(maxMonthlyUsage),
          maxYearlyUsage: maxYearlyUsage === '' ? null : Number(maxYearlyUsage),
          autoAttendanceIntegration,
          autoPayrollIntegration,
        },
      };

      if (linkedPolicyId) {
        await api.updateLeavePolicy(linkedPolicyId, policyPayload);
      } else {
        await api.createLeavePolicy(policyPayload);
      }

      onSaved(isEditing ? 'Leave type & policy updated.' : 'Leave type & policy created.');
    } catch (err: unknown) {
      setSubmitError(err instanceof Error ? err.message : 'Failed to save leave type.');
    } finally {
      setSaving(false);
    }
  };

  const payrollImpactLabel =
    leaveNature === 'unpaid'
      ? 'Unpaid (LOP Deduction)'
      : leaveNature === 'partial'
        ? `Partial (${paidPercentage}% Paid)`
        : 'Paid (No Deduction)';

  const approvalSummaryLabel = [
    managerApproval ? 'Manager' : '',
    hrApproval ? 'HR' : '',
    adminApproval ? 'Admin' : '',
  ]
    .filter(Boolean)
    .join(', ') || 'Auto-Approved';

  const summaryRows = [
    { Icon: Calendar, label: 'Credit Frequency', value: CREDIT_FREQ_LABELS[creditFrequency] || creditFrequency },
    { Icon: CalendarClock, label: 'Credit Days', value: `${creditDays || 0} Days` },
    { Icon: Calendar, label: 'Annual Entitlement', value: `${computedAnnualEntitlement} Days` },
    {
      Icon: Layers,
      label: 'Carry Forward',
      value: carryForwardEnabled
        ? unlimitedCarryForward
          ? 'Enabled (Unlimited)'
          : `Enabled (Max ${maxCarryForwardDays || 0} Days)`
        : 'Disabled',
    },
    {
      Icon: CalendarClock,
      label: 'Leave Expiry',
      value: carryForwardEnabled && carryForwardExpiry ? `${expiryDurationMonths} Months` : 'No Expiry',
    },
    { Icon: Coins, label: 'Encashment', value: encashEnabled ? `Enabled (${encashFrequency})` : 'Disabled' },
    {
      Icon: ShieldCheck,
      label: 'Leave Nature',
      value: leaveNature === 'paid' ? 'Paid Leave' : leaveNature === 'unpaid' ? 'Unpaid Leave' : 'Partially Paid',
    },
    { Icon: Wallet, label: 'Payroll Impact', value: payrollImpactLabel },
    { Icon: Users, label: 'Eligibility', value: ELIGIBILITY_LABELS[eligibilityScope] || 'All Employees' },
    { Icon: GitBranch, label: 'Approval', value: approvalSummaryLabel },
  ];

  const selectedSwatch = COLOR_SWATCHES.find((s) => s.value.toLowerCase() === color.toLowerCase());

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-[360] flex items-center justify-center p-2.5 sm:p-4 bg-slate-900/40 animate-in fade-in duration-150"
      onClick={() => !saving && onClose()}
    >
      <div
        className="bg-white w-[95vw] max-w-[1100px] max-h-[90vh] rounded-[20px] shadow-2xl border border-[#DCE5E1] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* FIXED HEADER */}
        <div className="px-5 sm:px-7 py-4 border-b border-[#EEF2F0] flex items-center justify-between gap-3 shrink-0 bg-white">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#ECF8F0] text-[#065C32] flex items-center justify-center shrink-0">
              <Layers className="w-5 h-5" />
            </div>
            <h2 className="text-lg sm:text-xl font-extrabold text-[#0F172A] truncate">
              {isEditing ? 'Edit Leave Type' : 'Add Leave Type'}
            </h2>
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            aria-label="Close"
            className="w-9 h-9 rounded-xl text-slate-500 hover:text-slate-900 hover:bg-slate-100 flex items-center justify-center transition cursor-pointer shrink-0 disabled:opacity-50"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* 6 FUNCTIONAL TABS */}
        <div className="px-5 sm:px-7 pt-4 pb-2 shrink-0 bg-white">
          <div className="flex items-center gap-2 overflow-x-auto pb-1 [scrollbar-width:thin]">
            {TABS.map(({ id, label, Icon }) => {
              const active = activeTab === id;
              const hasErr = Boolean(tabErrors[id]);
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setActiveTab(id)}
                  className={`relative px-4 py-2.5 rounded-xl text-xs sm:text-[13px] font-bold inline-flex items-center gap-2 whitespace-nowrap shrink-0 transition cursor-pointer flex-1 justify-center min-w-[116px] ${
                    active
                      ? 'bg-[#065C32] text-white shadow-sm'
                      : 'bg-[#F7FAF8] text-slate-700 border border-[#E6EFE9] hover:bg-[#ECF8F0] hover:text-[#065C32]'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{label}</span>
                  {hasErr && (
                    <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-rose-500" />
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* SCROLLABLE 2-COLUMN BODY */}
        <div className="flex-1 overflow-y-auto px-5 sm:px-7 py-4">
          {loadingPolicy && (
            <div className="mb-3 px-3 py-2 rounded-xl bg-[#ECF8F0] text-[#065C32] text-xs font-medium inline-flex items-center gap-2">
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              <span>Loading saved policy settings...</span>
            </div>
          )}

          {submitError && (
            <div className="mb-4 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{submitError}</span>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-[1.85fr_1fr] gap-6 items-start">
            {/* LEFT 65%: CONFIGURATION FORM */}
            <div className="min-w-0 space-y-5">
              {/* TAB 1: GENERAL */}
              {activeTab === 'general' && (
                <div className="space-y-5">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-[13px] font-bold text-slate-900 mb-1.5">
                        Leave Type Name <span className="text-rose-500">*</span>
                      </label>
                      <input
                        type="text"
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder="Casual Leave"
                        className="w-full h-11 px-3.5 rounded-xl border border-[#D8E2DC] bg-white text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#065C32]"
                      />
                    </div>
                    <div>
                      <label className="block text-[13px] font-bold text-slate-900 mb-1.5">
                        Short Code <span className="text-rose-500">*</span>
                      </label>
                      <input
                        type="text"
                        value={code}
                        onChange={(e) => setCode(e.target.value.toUpperCase())}
                        placeholder="CL"
                        maxLength={12}
                        className="w-full h-11 px-3.5 rounded-xl border border-[#D8E2DC] bg-white text-sm text-slate-900 uppercase placeholder:text-slate-400 focus:outline-none focus:border-[#065C32]"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-[13px] font-bold text-slate-900 mb-1.5">
                        Description
                      </label>
                      <textarea
                        rows={3}
                        value={description}
                        onChange={(e) => setDescription(e.target.value)}
                        placeholder="For personal or emergency work."
                        className="w-full px-3.5 py-2.5 rounded-xl border border-[#D8E2DC] bg-white text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#065C32] resize-none"
                      />
                    </div>
                    <div className="relative">
                      <label className="block text-[13px] font-bold text-slate-900 mb-1.5">
                        Leave Color
                      </label>
                      <button
                        type="button"
                        onClick={() => setColorMenuOpen((prev) => !prev)}
                        className="w-full h-11 px-3.5 rounded-xl border border-[#D8E2DC] bg-white flex items-center justify-between cursor-pointer hover:border-[#065C32]"
                      >
                        <span className="inline-flex items-center gap-2.5">
                          <span className="w-7 h-6 rounded-md border border-black/10" style={{ backgroundColor: color }} />
                          <span className="text-xs font-medium text-slate-700">{selectedSwatch?.name || color}</span>
                        </span>
                        <ChevronDown className="w-4 h-4 text-slate-500" />
                      </button>
                      {colorMenuOpen && (
                        <div className="absolute z-20 left-0 right-0 mt-1.5 p-2.5 bg-white rounded-xl border border-[#DCE5E1] shadow-lg grid grid-cols-4 gap-2">
                          {COLOR_SWATCHES.map((sw) => (
                            <button
                              key={sw.value}
                              type="button"
                              title={sw.name}
                              onClick={() => {
                                setColor(sw.value);
                                setColorMenuOpen(false);
                              }}
                              className={`h-8 rounded-lg border-2 cursor-pointer transition ${
                                color.toLowerCase() === sw.value.toLowerCase() ? 'border-slate-900 scale-105' : 'border-transparent'
                              }`}
                              style={{ backgroundColor: sw.value }}
                            />
                          ))}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Leave Nature */}
                  <div className="space-y-2.5">
                    <label className="block text-[13px] font-bold text-slate-900">
                      Leave Nature <span className="text-rose-500">*</span>
                    </label>
                    <div className="flex flex-wrap items-center gap-6">
                      {[
                        { id: 'paid' as const, label: 'Paid Leave' },
                        { id: 'unpaid' as const, label: 'Unpaid Leave' },
                        { id: 'partial' as const, label: 'Partially Paid Leave' },
                      ].map((opt) => {
                        const selected = leaveNature === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => {
                              setLeaveNature(opt.id);
                              if (opt.id === 'paid') setPaidPercentage(100);
                              else if (opt.id === 'unpaid') setPaidPercentage(0);
                              else if (paidPercentage === 0 || paidPercentage === 100) setPaidPercentage(50);
                            }}
                            className="inline-flex items-center gap-2.5 cursor-pointer"
                          >
                            <span
                              className={`w-6 h-6 rounded-full border-2 flex items-center justify-center transition ${
                                selected ? 'border-[#065C32] bg-[#065C32]' : 'border-slate-300 bg-white'
                              }`}
                            >
                              {selected && <span className="w-2 h-2 rounded-full bg-white" />}
                            </span>
                            <span className="text-sm font-medium text-slate-800">{opt.label}</span>
                          </button>
                        );
                      })}
                    </div>
                    {leaveNature === 'partial' && (
                      <div className="max-w-xs pt-1">
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Salary Payment Percentage (%)
                        </label>
                        <input
                          type="number"
                          min="1"
                          max="99"
                          step="1"
                          value={paidPercentage}
                          onChange={(e) => setPaidPercentage(Number(e.target.value))}
                          className="w-full h-10 px-3 rounded-xl border border-[#D8E2DC] text-sm"
                        />
                      </div>
                    )}
                  </div>

                  {/* 3 Toggles matching reference image */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-5 pt-2">
                    <ToggleSwitch label="Allow Half Day" checked={allowHalfDay} onChange={setAllowHalfDay} />
                    <ToggleSwitch label="Require Document" checked={requiresDocument} onChange={setRequiresDocument} />
                    <ToggleSwitch label="Active" checked={isActive} onChange={setIsActive} />
                  </div>
                </div>
              )}

              {/* TAB 2: POLICY */}
              {activeTab === 'policy' && (
                <div className="space-y-4 text-xs">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div>
                      <label className="block font-bold text-slate-800 mb-1">Leave Credit Frequency</label>
                      <select
                        value={creditFrequency}
                        onChange={(e) => {
                          const nextFreq = e.target.value;
                          setCreditFrequency(nextFreq);
                          const cd = Number(creditDays || 0);
                          if (nextFreq === 'MONTHLY') setAnnualLimit(String(Math.round(cd * 12 * 100) / 100));
                          else if (nextFreq === 'QUARTERLY') setAnnualLimit(String(Math.round(cd * 4 * 100) / 100));
                          else if (nextFreq === 'HALF_YEARLY') setAnnualLimit(String(Math.round(cd * 2 * 100) / 100));
                          else if (nextFreq === 'YEARLY') setAnnualLimit(String(cd));
                        }}
                        className="w-full h-10 px-3 rounded-xl border border-[#D8E2DC] bg-white"
                      >
                        <option value="MONTHLY">Monthly</option>
                        <option value="QUARTERLY">Quarterly</option>
                        <option value="HALF_YEARLY">Half Yearly</option>
                        <option value="YEARLY">Yearly</option>
                        <option value="MANUAL">Manual Allocation</option>
                        <option value="ONE_TIME">One Time Allocation</option>
                      </select>
                    </div>
                    <div>
                      <label className="block font-bold text-slate-800 mb-1">Credit Days (decimals ok: 0.5, 1.5, 2.5)</label>
                      <input
                        type="number"
                        step="0.5"
                        min="0"
                        value={creditDays}
                        onChange={(e) => {
                          const val = e.target.value;
                          setCreditDays(val);
                          const n = Number(val || 0);
                          if (creditFrequency === 'MONTHLY') setAnnualLimit(String(Math.round(n * 12 * 100) / 100));
                          else if (creditFrequency === 'QUARTERLY') setAnnualLimit(String(Math.round(n * 4 * 100) / 100));
                          else if (creditFrequency === 'HALF_YEARLY') setAnnualLimit(String(Math.round(n * 2 * 100) / 100));
                          else if (creditFrequency === 'YEARLY') setAnnualLimit(String(n));
                        }}
                        className="w-full h-10 px-3 rounded-xl border border-[#D8E2DC]"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-800 mb-1">Credit Date (Day of Month 1–28)</label>
                      <input type="number" min="1" max="28" value={creditDay} onChange={(e) => setCreditDay(e.target.value)} className="w-full h-10 px-3 rounded-xl border border-[#D8E2DC]" />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-800 mb-1">Annual Leave Limit</label>
                      <input type="number" step="0.5" min="0" value={annualLimit} onChange={(e) => setAnnualLimit(e.target.value)} className="w-full h-10 px-3 rounded-xl border border-[#D8E2DC]" />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-800 mb-1">Policy Start Date</label>
                      <input type="date" value={policyStartDate} onChange={(e) => setPolicyStartDate(e.target.value)} className="w-full h-10 px-3 rounded-xl border border-[#D8E2DC]" />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-800 mb-1">Policy End Date</label>
                      <input type="date" value={policyEndDate} onChange={(e) => setPolicyEndDate(e.target.value)} className="w-full h-10 px-3 rounded-xl border border-[#D8E2DC]" />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-800 mb-1">Leave Cycle</label>
                      <select value={cycleType} onChange={(e) => setCycleType(e.target.value)} className="w-full h-10 px-3 rounded-xl border border-[#D8E2DC] bg-white">
                        <option value="CALENDAR_YEAR">Calendar Year (Jan–Dec)</option>
                        <option value="FINANCIAL_YEAR">Financial Year (Apr–Mar)</option>
                      </select>
                    </div>
                    <div className="grid grid-cols-2 gap-2.5">
                      <div>
                        <label className="block font-bold text-slate-800 mb-1">Min Duration</label>
                        <input type="number" step="0.5" min="0.5" value={minDurationDays} onChange={(e) => setMinDurationDays(e.target.value)} className="w-full h-10 px-3 rounded-xl border border-[#D8E2DC]" />
                      </div>
                      <div>
                        <label className="block font-bold text-slate-800 mb-1">Max Consecutive</label>
                        <input type="number" step="0.5" min="0" value={maxConsecutiveDays} onChange={(e) => setMaxConsecutiveDays(e.target.value)} placeholder="∞" className="w-full h-10 px-3 rounded-xl border border-[#D8E2DC]" />
                      </div>
                    </div>
                  </div>

                  {/* Carry Forward Section */}
                  <div className="pt-3 border-t border-slate-100 space-y-3">
                    <InlineToggleRow
                      label="Enable Carry Forward"
                      desc="Carry unused leave balance automatically into the next cycle."
                      checked={carryForwardEnabled}
                      onChange={setCarryForwardEnabled}
                    />
                    {carryForwardEnabled && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3.5 rounded-2xl bg-[#F8FCFA] border border-[#DCE5E1]">
                        <div>
                          <label className="block font-bold text-slate-800 mb-1">Carry Forward Frequency</label>
                          <select value={carryForwardFrequency} onChange={(e) => setCarryForwardFrequency(e.target.value)} className="w-full h-10 px-3 rounded-xl border border-[#D8E2DC] bg-white">
                            <option value="MONTHLY">Monthly Carry Forward</option>
                            <option value="QUARTERLY">Quarterly Carry Forward</option>
                            <option value="HALF_YEARLY">Half Yearly Carry Forward</option>
                            <option value="YEARLY">Yearly Carry Forward</option>
                          </select>
                        </div>
                        <div>
                          <label className="block font-bold text-slate-800 mb-1">Maximum Carry Forward Days</label>
                          <input type="number" step="0.5" min="0" disabled={unlimitedCarryForward} value={unlimitedCarryForward ? '' : maxCarryForwardDays} onChange={(e) => setMaxCarryForwardDays(e.target.value)} placeholder={unlimitedCarryForward ? 'Unlimited' : '12'} className="w-full h-10 px-3 rounded-xl border border-[#D8E2DC] disabled:bg-slate-100" />
                        </div>
                        <div>
                          <label className="block font-bold text-slate-800 mb-1">Maximum Accumulated Balance</label>
                          <input type="number" step="0.5" min="0" value={maxAccumulatedBalance} onChange={(e) => setMaxAccumulatedBalance(e.target.value)} placeholder="Optional cap" className="w-full h-10 px-3 rounded-xl border border-[#D8E2DC]" />
                        </div>
                        <div>
                          <label className="block font-bold text-slate-800 mb-1">Expiry Duration (Months)</label>
                          <input type="number" min="1" max="24" disabled={!carryForwardExpiry} value={carryForwardExpiry ? expiryDurationMonths : ''} onChange={(e) => setExpiryDurationMonths(e.target.value)} placeholder="e.g., 3" className="w-full h-10 px-3 rounded-xl border border-[#D8E2DC] disabled:bg-slate-100" />
                        </div>
                        <InlineToggleRow label="Unlimited Carry Forward" checked={unlimitedCarryForward} onChange={setUnlimitedCarryForward} />
                        <InlineToggleRow label="Carry Forward Expiry" checked={carryForwardExpiry} onChange={setCarryForwardExpiry} />
                        <div className="sm:col-span-2">
                          <InlineToggleRow label="Automatic Leave Reset" desc="Reset expired balance with an audit transaction." checked={autoLeaveReset} onChange={setAutoLeaveReset} />
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* TAB 3: ELIGIBILITY */}
              {activeTab === 'eligibility' && (
                <div className="space-y-4 text-xs">
                  <div>
                    <label className="block font-bold text-slate-800 mb-1.5">Eligibility Scope</label>
                    <select value={eligibilityScope} onChange={(e) => setEligibilityScope(e.target.value)} className="w-full h-10 px-3 rounded-xl border border-[#D8E2DC] bg-white">
                      <option value="ALL">All Employees</option>
                      <option value="SELECTED_EMPLOYEES">Selected Employees</option>
                      <option value="DEPARTMENT">Department Wise</option>
                      <option value="DESIGNATION">Designation Wise</option>
                      <option value="BRANCH">Branch Wise</option>
                      <option value="EMPLOYMENT_TYPE">Employment Type Wise</option>
                    </select>
                  </div>

                  {eligibilityScope === 'SELECTED_EMPLOYEES' && (
                    <div className="p-3 rounded-xl border border-[#DCE5E1] max-h-40 overflow-y-auto space-y-1.5">
                      {employeeOpts.length === 0 ? <p className="text-slate-400">No employees loaded.</p> : employeeOpts.map((opt) => (
                        <label key={opt.id} className="flex items-center gap-2 cursor-pointer">
                          <input type="checkbox" checked={selectedEmployeeIds.includes(opt.id)} onChange={() => toggleMulti(selectedEmployeeIds, opt.id, setSelectedEmployeeIds)} className="accent-[#065C32]" />
                          <span>{opt.label}</span>
                        </label>
                      ))}
                    </div>
                  )}
                  {eligibilityScope === 'DEPARTMENT' && (
                    <div className="p-3 rounded-xl border border-[#DCE5E1] max-h-40 overflow-y-auto space-y-1.5">
                      {departmentOpts.length === 0 ? <p className="text-slate-400">No departments found.</p> : departmentOpts.map((opt) => (
                        <label key={opt.id} className="flex items-center gap-2 cursor-pointer">
                          <input type="checkbox" checked={selectedDepartmentIds.includes(opt.id)} onChange={() => toggleMulti(selectedDepartmentIds, opt.id, setSelectedDepartmentIds)} className="accent-[#065C32]" />
                          <span>{opt.label}</span>
                        </label>
                      ))}
                    </div>
                  )}
                  {eligibilityScope === 'DESIGNATION' && (
                    <div className="p-3 rounded-xl border border-[#DCE5E1] max-h-40 overflow-y-auto space-y-1.5">
                      {designationOpts.length === 0 ? <p className="text-slate-400">No designations found.</p> : designationOpts.map((opt) => (
                        <label key={opt.id} className="flex items-center gap-2 cursor-pointer">
                          <input type="checkbox" checked={selectedDesignationIds.includes(opt.id)} onChange={() => toggleMulti(selectedDesignationIds, opt.id, setSelectedDesignationIds)} className="accent-[#065C32]" />
                          <span>{opt.label}</span>
                        </label>
                      ))}
                    </div>
                  )}
                  {eligibilityScope === 'BRANCH' && (
                    <input value={branchText} onChange={(e) => setBranchText(e.target.value)} placeholder="Comma-separated branch names (e.g., Surat HQ, Ahmedabad)" className="w-full h-10 px-3 rounded-xl border border-[#D8E2DC]" />
                  )}
                  {eligibilityScope === 'EMPLOYMENT_TYPE' && (
                    <div className="flex flex-wrap gap-2">
                      {EMPLOYMENT_TYPES.map((et) => {
                        const on = selectedEmploymentTypes.includes(et);
                        return (
                          <button
                            key={et}
                            type="button"
                            onClick={() => toggleMulti(selectedEmploymentTypes, et, setSelectedEmploymentTypes)}
                            className={`px-3 py-1.5 rounded-xl border font-semibold cursor-pointer ${on ? 'bg-[#065C32] text-white border-[#065C32]' : 'bg-white text-slate-700 border-[#D8E2DC]'}`}
                          >
                            {et}
                          </button>
                        );
                      })}
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2">
                    <InlineToggleRow label="Allow During Probation" checked={allowDuringProbation} onChange={setAllowDuringProbation} />
                    <InlineToggleRow label="Allow During Notice Period" checked={allowDuringNoticePeriod} onChange={setAllowDuringNoticePeriod} />
                    <InlineToggleRow label="Joining Date Prorated Leave" checked={prorateByJoiningDate} onChange={setProrateByJoiningDate} />
                    <InlineToggleRow label="Auto New Employee Allocation" checked={autoNewEmployeeAllocation} onChange={setAutoNewEmployeeAllocation} />
                  </div>
                </div>
              )}

              {/* TAB 4: ENCASHMENT */}
              {activeTab === 'encashment' && (
                <div className="space-y-4 text-xs">
                  <InlineToggleRow
                    label="Enable Leave Encashment"
                    desc="Convert unused leave balance into payroll earnings."
                    checked={encashEnabled}
                    onChange={setEncashEnabled}
                  />
                  {encashEnabled && (
                    <div className="space-y-3.5 p-3.5 rounded-2xl bg-[#F8FCFA] border border-[#DCE5E1]">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block font-bold text-slate-800 mb-1">Encashment Frequency</label>
                          <select value={encashFrequency} onChange={(e) => setEncashFrequency(e.target.value)} className="w-full h-10 px-3 rounded-xl border border-[#D8E2DC] bg-white">
                            <option value="MONTHLY">Monthly</option>
                            <option value="QUARTERLY">Quarterly</option>
                            <option value="HALF_YEARLY">Half Yearly</option>
                            <option value="YEARLY">Yearly</option>
                            <option value="MANUAL">Manual</option>
                            <option value="FNF">Full and Final Settlement</option>
                          </select>
                        </div>
                        <div>
                          <label className="block font-bold text-slate-800 mb-1">Calculation Method</label>
                          <select value={encashBasis} onChange={(e) => setEncashBasis(e.target.value)} className="w-full h-10 px-3 rounded-xl border border-[#D8E2DC] bg-white">
                            <option value="BASIC">Basic Salary</option>
                            <option value="GROSS">Gross Salary</option>
                            <option value="FIXED_PER_DAY">Fixed Per-Day Amount</option>
                          </select>
                        </div>
                        <div>
                          <label className="block font-bold text-slate-800 mb-1">Min Required Balance</label>
                          <input type="number" step="0.5" min="0" value={encashMinBalance} onChange={(e) => setEncashMinBalance(e.target.value)} className="w-full h-10 px-3 rounded-xl border border-[#D8E2DC]" />
                        </div>
                        <div>
                          <label className="block font-bold text-slate-800 mb-1">Max Encashable Days</label>
                          <input type="number" step="0.5" min="0" value={encashMaxDays} onChange={(e) => setEncashMaxDays(e.target.value)} className="w-full h-10 px-3 rounded-xl border border-[#D8E2DC]" />
                        </div>
                        <div>
                          <label className="block font-bold text-slate-800 mb-1">Min Remaining Balance</label>
                          <input type="number" step="0.5" min="0" value={encashMinRemaining} onChange={(e) => setEncashMinRemaining(e.target.value)} className="w-full h-10 px-3 rounded-xl border border-[#D8E2DC]" />
                        </div>
                        <div>
                          <label className="block font-bold text-slate-800 mb-1">Payroll Divisor</label>
                          <select value={encashDivisorMethod} onChange={(e) => setEncashDivisorMethod(e.target.value)} className="w-full h-10 px-3 rounded-xl border border-[#D8E2DC] bg-white">
                            <option value="CALENDAR_DAYS">Calendar Days</option>
                            <option value="ACTUAL_WORKING_DAYS">Working Days</option>
                            <option value="FIXED_26">Fixed 26 Days</option>
                            <option value="FIXED_30">Fixed 30 Days</option>
                            <option value="CUSTOM">Custom Divisor</option>
                          </select>
                        </div>
                        {encashDivisorMethod === 'CUSTOM' && (
                          <div>
                            <label className="block font-bold text-slate-800 mb-1">Custom Divisor</label>
                            <input type="number" min="1" value={encashCustomDivisor} onChange={(e) => setEncashCustomDivisor(e.target.value)} className="w-full h-10 px-3 rounded-xl border border-[#D8E2DC]" />
                          </div>
                        )}
                        {encashBasis === 'FIXED_PER_DAY' && (
                          <div>
                            <label className="block font-bold text-slate-800 mb-1">Fixed Per-Day Amount (₹)</label>
                            <input type="number" min="0" value={encashFixedPerDay} onChange={(e) => setEncashFixedPerDay(e.target.value)} className="w-full h-10 px-3 rounded-xl border border-[#D8E2DC]" />
                          </div>
                        )}
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <InlineToggleRow label="Approval Required" checked={encashApprovalRequired} onChange={setEncashApprovalRequired} />
                        <InlineToggleRow label="Carry Forward Remaining Leave" checked={encashCarryForwardRemaining} onChange={setEncashCarryForwardRemaining} />
                      </div>
                      <div className="p-3 rounded-xl bg-white border border-[#CFEAD8] text-[11px] text-[#065C32]">
                        <strong>Sample (5 Days):</strong> Per Day = <strong>₹{sampleEncashPreview.perDay}</strong> → Total Encashment = <strong>₹{sampleEncashPreview.total}</strong>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* TAB 5: APPROVAL */}
              {activeTab === 'approval' && (
                <div className="space-y-4 text-xs">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block font-bold text-slate-800 mb-1">Pre Apply Days</label>
                      <input type="number" min="0" max="366" value={preDays} onChange={(e) => setPreDays(e.target.value)} placeholder="e.g., 2" className="w-full h-10 px-3 rounded-xl border border-[#D8E2DC]" />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-800 mb-1">Post Apply Days</label>
                      <input type="number" min="0" max="366" value={postDays} onChange={(e) => setPostDays(e.target.value)} placeholder="e.g., 3" className="w-full h-10 px-3 rounded-xl border border-[#D8E2DC]" />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-800 mb-1">Min Days For Document</label>
                      <input type="number" min="0" step="0.5" value={minDaysForDocument} onChange={(e) => setMinDaysForDocument(e.target.value)} className="w-full h-10 px-3 rounded-xl border border-[#D8E2DC]" />
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <InlineToggleRow label="Manager Approval" checked={managerApproval} onChange={setManagerApproval} />
                    <InlineToggleRow label="HR Approval" checked={hrApproval} onChange={setHrApproval} />
                    <InlineToggleRow label="Admin Approval" checked={adminApproval} onChange={setAdminApproval} />
                    <InlineToggleRow label="Multi-Level Approval" checked={multiLevelApproval} onChange={setMultiLevelApproval} />
                    <InlineToggleRow label="Document Required" checked={requiresDocument} onChange={setRequiresDocument} />
                    <InlineToggleRow label="Allow Backdated Leave" checked={allowBackdated} onChange={setAllowBackdated} />
                    <InlineToggleRow label="Allow Future Leave" checked={allowFuture} onChange={setAllowFuture} />
                    <InlineToggleRow label="Mandatory Rejection Reason" checked={mandatoryRejectionReason} onChange={setMandatoryRejectionReason} />
                  </div>
                </div>
              )}

              {/* TAB 6: ADVANCED */}
              {activeTab === 'advanced' && (
                <div className="space-y-4 text-xs">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <InlineToggleRow label="Allow Negative Leave Balance" checked={allowNegativeBalance} onChange={setAllowNegativeBalance} />
                    <InlineToggleRow label="Allow Sandwich Leave" checked={allowSandwichLeave} onChange={setAllowSandwichLeave} />
                    <InlineToggleRow label="Include Weekly Offs" checked={includeWeeklyOffs} onChange={setIncludeWeeklyOffs} />
                    <InlineToggleRow label="Include Public Holidays" checked={includePublicHolidays} onChange={setIncludePublicHolidays} />
                    <InlineToggleRow label="Convert Excess Leave To Unpaid" checked={convertExcessToUnpaid} onChange={setConvertExcessToUnpaid} />
                    <InlineToggleRow label="Allow Half Day" checked={allowHalfDay} onChange={setAllowHalfDay} />
                    <InlineToggleRow label="Automatic Attendance Integration" checked={autoAttendanceIntegration} onChange={setAutoAttendanceIntegration} />
                    <InlineToggleRow label="Automatic Payroll Integration" checked={autoPayrollIntegration} onChange={setAutoPayrollIntegration} />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                    <div>
                      <label className="block font-bold text-slate-800 mb-1">Maximum Monthly Leave Usage</label>
                      <input type="number" step="0.5" min="0" value={maxMonthlyUsage} onChange={(e) => setMaxMonthlyUsage(e.target.value)} placeholder="Optional limit" className="w-full h-10 px-3 rounded-xl border border-[#D8E2DC]" />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-800 mb-1">Maximum Yearly Leave Usage</label>
                      <input type="number" step="0.5" min="0" value={maxYearlyUsage} onChange={(e) => setMaxYearlyUsage(e.target.value)} placeholder="Optional limit" className="w-full h-10 px-3 rounded-xl border border-[#D8E2DC]" />
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* RIGHT 35%: LIVE POLICY SUMMARY */}
            <div className="w-full rounded-2xl bg-[#ECF8F0] border border-[#CFEAD8] p-4 sm:p-5 space-y-3">
              <button
                type="button"
                onClick={() => setMobileSummaryOpen((p) => !p)}
                className="w-full flex items-center justify-between gap-2 lg:pointer-events-none"
              >
                <span className="inline-flex items-center gap-2 text-[15px] font-extrabold text-[#0F2A1D]">
                  <FileText className="w-5 h-5 text-[#065C32]" />
                  <span>Policy Summary</span>
                </span>
                <span className="lg:hidden text-[#065C32]">
                  {mobileSummaryOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                </span>
              </button>

              <div className={`${mobileSummaryOpen ? 'block' : 'hidden'} lg:block divide-y divide-[#D7EFE0]`}>
                {summaryRows.map(({ Icon, label, value }) => (
                  <div key={label} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                    <span className="inline-flex items-center gap-2 text-slate-700 font-medium min-w-0">
                      <Icon className="w-4 h-4 text-[#065C32] shrink-0" />
                      <span className="truncate">{label}</span>
                    </span>
                    <span className="font-bold text-[#0F2A1D] text-right shrink-0">{value}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* FIXED FOOTER */}
        <div className="px-5 sm:px-7 py-4 border-t border-[#EEF2F0] bg-white flex items-center justify-end gap-3 shrink-0">
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            className="h-11 px-7 rounded-xl bg-[#ECF8F0] hover:bg-[#DCF2E4] text-[#0F2A1D] text-sm font-bold transition cursor-pointer disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSave()}
            className="h-11 px-7 rounded-xl bg-[#065C32] hover:bg-[#0A4D33] text-white text-sm font-bold inline-flex items-center gap-2 shadow-sm transition cursor-pointer disabled:opacity-60"
          >
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4 stroke-[3]" />}
            <span>{saving ? 'Saving...' : 'Save Leave Type'}</span>
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
};
