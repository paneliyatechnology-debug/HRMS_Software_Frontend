'use client';

import React from 'react';
import {
  UserRound,
  CalendarDays,
  BriefcaseBusiness,
  UsersRound,
  Clock,
  Coins,
  Layers,
  Wallet,
  Landmark,
  CreditCard,
  BadgeIndianRupee,
} from 'lucide-react';
import { numberToWords } from '../../lib/payrollService';

export interface SalarySlipData {
  id?: string;
  payrollMonth?: string;
  periodStart?: string;
  periodEnd?: string;
  status?: string;
  employeeName?: string;
  employeeCode?: string;
  designation?: string;
  departmentName?: string;
  employmentType?: string;
  joiningDate?: string;
  paymentDate?: string;
  paymentMethod?: string;
  avatarUrl?: string;
  workingDays?: number;
  presentDays?: number;
  paidLeaveDays?: number;
  unpaidLeaveDays?: number;
  actualWorkingHours?: number;
  overtimeHours?: number;
  basicSalary?: number;
  hra?: number;
  da?: number;
  conveyanceAllowance?: number;
  medicalAllowance?: number;
  otherAllowances?: number;
  travelAllowance?: number;
  overtimePay?: number;
  bonus?: number;
  otherEarnings?: number;
  grossSalary?: number;
  employeePfRate?: number;
  employeePfAmount?: number;
  esiAmount?: number;
  professionalTax?: number;
  tds?: number;
  leaveDeduction?: number;
  workingHourDeduction?: number;
  advanceSalaryDeduction?: number;
  loanDeduction?: number;
  otherDeductions?: number;
  totalDeductions?: number;
  employerPfAmount?: number;
  netSalary?: number;
  isHeld?: boolean;
  holdReason?: string;
}

export interface SalarySlipBankInfo {
  bankName?: string | null;
  accountNumber?: string | null;
  ifsc?: string | null;
}

export interface SalarySlipCompanyInfo {
  name?: string | null;
  address?: string | null;
  logoUrl?: string | null;
}

interface SalarySlipDocumentProps {
  slip: SalarySlipData;
  company?: SalarySlipCompanyInfo;
  bank?: SalarySlipBankInfo | null;
  id?: string;
}

const num = (v: unknown) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};

const fmtCurrency = (v: unknown) =>
  `₹${num(v).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const fmtShortDate = (iso?: string | null) => {
  if (!iso || !/^\d{4}-\d{2}-\d{2}/.test(iso)) return iso || '—';
  const d = new Date(`${iso.slice(0, 10)}T00:00:00`);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
};

const fmtMonthLabel = (ym?: string) => {
  if (!ym || !/^\d{4}-\d{2}/.test(ym)) return ym || '—';
  const [y, m] = ym.split('-').map(Number);
  const d = new Date(y, (m || 1) - 1, 1);
  return d.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
};

export const SalarySlipDocument: React.FC<SalarySlipDocumentProps> = ({
  slip,
  company,
  bank,
  id = 'printable-payslip',
}) => {
  const companyName = company?.name?.trim() || 'HRMS Organization';
  const companyAddress = company?.address?.trim() || 'Human Resource & Payroll Division';
  const companyInitial = companyName[0]?.toUpperCase() || 'H';

  const payPeriodText =
    slip.periodStart && slip.periodEnd
      ? `${fmtShortDate(slip.periodStart)} – ${fmtShortDate(slip.periodEnd)}`
      : fmtMonthLabel(slip.payrollMonth);

  const earningsRows = [
    { label: 'Basic Salary', amount: num(slip.basicSalary), always: true },
    { label: 'HRA', amount: num(slip.hra), always: true },
    { label: 'Conveyance / Other Allowance', amount: num(slip.conveyanceAllowance) + num(slip.otherAllowances) + num(slip.da) + num(slip.travelAllowance), always: true },
    { label: 'Medical Allowance', amount: num(slip.medicalAllowance), always: num(slip.medicalAllowance) > 0 },
    { label: `Overtime Pay${num(slip.overtimeHours) > 0 ? ` (${num(slip.overtimeHours)}h)` : ''}`, amount: num(slip.overtimePay), always: num(slip.overtimePay) > 0 },
    { label: 'Bonus & Incentives', amount: num(slip.bonus), always: num(slip.bonus) > 0 },
    { label: 'Other Earnings', amount: num(slip.otherEarnings), always: num(slip.otherEarnings) > 0 },
  ].filter((r) => r.always);

  const otherDedTotal = num(slip.advanceSalaryDeduction) + num(slip.loanDeduction) + num(slip.otherDeductions);
  const deductionRows = [
    { label: `PF (Employee Share – ${num(slip.employeePfRate) || 12}%)`, amount: num(slip.employeePfAmount), always: true },
    { label: 'ESI', amount: num(slip.esiAmount), always: num(slip.esiAmount) > 0 },
    { label: 'Professional Tax', amount: num(slip.professionalTax), always: true },
    { label: 'TDS / Income Tax', amount: num(slip.tds), always: num(slip.tds) > 0 },
    { label: 'Leave Deduction', amount: num(slip.leaveDeduction), always: num(slip.leaveDeduction) > 0 },
    { label: 'Working Hour Deduction', amount: num(slip.workingHourDeduction), always: num(slip.workingHourDeduction) > 0 },
    { label: 'Other / Advance Deductions', amount: otherDedTotal, always: otherDedTotal > 0 || num(slip.totalDeductions) === 0 },
  ].filter((r) => r.always);

  const totalLeaveDays = num(slip.paidLeaveDays) + num(slip.unpaidLeaveDays);
  const maskedAccount = bank?.accountNumber ? `XXXX${String(bank.accountNumber).slice(-4)}` : 'Not Added';

  return (
    <div
      id={id}
      className="bg-white rounded-2xl border border-[#E1E8E4] shadow-sm overflow-hidden text-xs text-[#182820] print:shadow-none print:border-slate-300"
    >
      {/* 1. HEADER WITH COMPANY LOGO & DECORATIVE GREEN WAVE */}
      <div className="relative flex flex-col sm:flex-row sm:items-stretch justify-between border-b border-[#E1E8E4] bg-white overflow-hidden">
        <div className="flex items-center gap-3.5 px-5 py-4 sm:py-5 z-10">
          {company?.logoUrl ? (
            <img
              src={company.logoUrl}
              alt={companyName}
              className="w-11 h-11 rounded-xl object-contain border border-[#E1E8E4] bg-white p-1 shrink-0"
            />
          ) : (
            <div className="w-11 h-11 rounded-xl bg-gradient-to-br from-[#087C35] to-[#065D35] text-white font-black text-xl flex items-center justify-center shadow-xs shrink-0">
              {companyInitial}
            </div>
          )}
          <div className="min-w-0">
            <h2 className="text-base sm:text-lg font-extrabold text-[#182820] tracking-tight truncate">
              {companyName}
            </h2>
            <p className="text-[11px] font-medium text-[#68766F] truncate">
              {companyAddress}
            </p>
          </div>
        </div>

        {/* Right Green Wave Banner */}
        <div className="relative bg-gradient-to-r from-[#087C35] to-[#065D35] text-white px-6 py-4 sm:py-5 sm:min-w-[290px] flex flex-col justify-center sm:items-end overflow-hidden">
          <svg
            aria-hidden="true"
            viewBox="0 0 120 100"
            preserveAspectRatio="none"
            className="hidden sm:block absolute left-0 top-0 h-full w-14 -translate-x-1/2 text-white pointer-events-none"
          >
            <path d="M60,0 C20,30 90,70 40,100 L0,100 L0,0 Z" fill="currentColor" opacity="0.18" />
            <path d="M40,0 C10,35 70,65 20,100 L0,100 L0,0 Z" fill="currentColor" opacity="0.95" />
          </svg>
          <div className="relative z-10 sm:text-right">
            <h3 className="text-xl sm:text-2xl font-black tracking-tight leading-none">
              Salary Slip
            </h3>
            <p className="text-[11px] text-emerald-100 font-medium mt-1.5">
              Pay Period: <span className="font-bold text-white">{payPeriodText}</span>
            </p>
          </div>
        </div>
      </div>

      <div className="p-4 sm:p-6 space-y-5">
        {/* 2. EMPLOYEE INFORMATION CARD */}
        <div className="rounded-2xl bg-[#F2F8F5] border border-[#D6ECE0] p-4 flex flex-col lg:flex-row lg:items-center gap-4 break-inside-avoid">
          {/* Avatar + Name */}
          <div className="flex items-center gap-3.5 lg:w-[235px] shrink-0 lg:border-r lg:border-[#D6ECE0] lg:pr-4">
            {slip.avatarUrl ? (
              <img
                src={slip.avatarUrl}
                alt={slip.employeeName || 'Employee'}
                className="w-14 h-14 rounded-full object-cover border-2 border-white shadow-xs shrink-0"
              />
            ) : (
              <div className="w-14 h-14 rounded-full bg-white border border-[#D6ECE0] text-[#065D35] flex items-center justify-center shadow-xs shrink-0">
                <UserRound className="w-7 h-7" />
              </div>
            )}
            <div className="min-w-0">
              <h4 className="text-sm sm:text-base font-extrabold text-[#182820] truncate">
                {slip.employeeName || 'Employee'}
              </h4>
              <p className="text-[11.5px] font-medium text-[#68766F] truncate">
                {slip.designation || 'Staff'}
              </p>
              <p className="text-[11px] font-bold text-[#065D35] font-mono mt-0.5">
                {slip.employeeCode || 'EMP'}
              </p>
            </div>
          </div>

          {/* 3-Column Metadata Grid */}
          <div className="flex-1 grid grid-cols-1 sm:grid-cols-3 gap-x-4 gap-y-2 text-[11.5px]">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 text-[#68766F]">
                  <CalendarDays className="w-3.5 h-3.5 text-[#087C35] shrink-0" />
                  <span>Employee ID</span>
                </span>
                <span className="font-bold text-[#182820] font-mono">{slip.employeeCode || '—'}</span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 text-[#68766F]">
                  <Layers className="w-3.5 h-3.5 text-[#087C35] shrink-0" />
                  <span>Department</span>
                </span>
                <span className="font-bold text-[#182820] truncate">{slip.departmentName || 'General'}</span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 text-[#68766F]">
                  <BriefcaseBusiness className="w-3.5 h-3.5 text-[#087C35] shrink-0" />
                  <span>Type</span>
                </span>
                <span className="font-bold text-[#182820]">{slip.employmentType || 'Full Time'}</span>
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 text-[#68766F]">
                  <CalendarDays className="w-3.5 h-3.5 text-[#087C35] shrink-0" />
                  <span>Joining Date</span>
                </span>
                <span className="font-bold text-[#182820]">{fmtShortDate(slip.joiningDate)}</span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 text-[#68766F]">
                  <CalendarDays className="w-3.5 h-3.5 text-[#087C35] shrink-0" />
                  <span>Pay Date</span>
                </span>
                <span className="font-bold text-[#182820]">{slip.paymentDate ? fmtShortDate(slip.paymentDate) : 'Pending'}</span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 text-[#68766F]">
                  <UsersRound className="w-3.5 h-3.5 text-[#087C35] shrink-0" />
                  <span>Working Days</span>
                </span>
                <span className="font-bold text-[#182820]">{num(slip.workingDays) || 30}</span>
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 text-[#68766F]">
                  <CalendarDays className="w-3.5 h-3.5 text-[#087C35] shrink-0" />
                  <span>Present Days</span>
                </span>
                <span className="font-bold text-[#065D35]">{num(slip.presentDays)}</span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 text-[#68766F]">
                  <CalendarDays className="w-3.5 h-3.5 text-[#087C35] shrink-0" />
                  <span>Leave Days</span>
                </span>
                <span className="font-bold text-[#182820]">
                  {totalLeaveDays} (PL {num(slip.paidLeaveDays)} • UL {num(slip.unpaidLeaveDays)})
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 text-[#68766F]">
                  <Clock className="w-3.5 h-3.5 text-[#087C35] shrink-0" />
                  <span>Work Hours</span>
                </span>
                <span className="font-bold text-[#182820]">
                  {num(slip.actualWorkingHours)} Hrs{num(slip.overtimeHours) > 0 ? ` (+${num(slip.overtimeHours)}h OT)` : ''}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* 3 & 4. EARNINGS & DEDUCTIONS SIDE BY SIDE */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 break-inside-avoid">
          {/* Earnings Card */}
          <div className="rounded-2xl border border-[#D6ECE0] bg-white overflow-hidden flex flex-col">
            <div className="bg-[#E8F5EC] px-4 py-2.5 border-b border-[#D6ECE0] flex items-center gap-2">
              <Coins className="w-4 h-4 text-[#065D35]" />
              <span className="text-sm font-extrabold text-[#065D35]">Earnings</span>
            </div>
            <div className="flex-1 overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-[#F8FBF9] border-b border-[#E1E8E4] text-[11px] font-bold text-[#182820]">
                    <th className="py-2 px-4">Particulars</th>
                    <th className="py-2 px-4 text-right">Amount (₹)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EEF4F0] text-xs">
                  {earningsRows.map((row) => (
                    <tr key={row.label}>
                      <td className="py-2.5 px-4 text-[#182820]">{row.label}</td>
                      <td className="py-2.5 px-4 text-right font-semibold tabular-nums text-[#182820]">
                        {num(row.amount).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="bg-[#E8F5EC] px-4 py-3 border-t border-[#D6ECE0] flex items-center justify-between">
              <span className="text-sm font-extrabold text-[#065D35]">Total Earnings</span>
              <span className="text-base font-black text-[#065D35] tabular-nums">
                {fmtCurrency(slip.grossSalary)}
              </span>
            </div>
          </div>

          {/* Deductions Card */}
          <div className="rounded-2xl border border-rose-200/80 bg-white overflow-hidden flex flex-col">
            <div className="bg-rose-50 px-4 py-2.5 border-b border-rose-100 flex items-center gap-2">
              <Layers className="w-4 h-4 text-rose-700" />
              <span className="text-sm font-extrabold text-rose-800">Deductions</span>
            </div>
            <div className="flex-1 overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-rose-50/40 border-b border-rose-100 text-[11px] font-bold text-[#182820]">
                    <th className="py-2 px-4">Particulars</th>
                    <th className="py-2 px-4 text-right">Amount (₹)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {deductionRows.map((row) => (
                    <tr key={row.label}>
                      <td className="py-2.5 px-4 text-[#182820]">{row.label}</td>
                      <td className="py-2.5 px-4 text-right font-semibold tabular-nums text-[#182820]">
                        {num(row.amount).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="bg-rose-50 px-4 py-3 border-t border-rose-100 flex items-center justify-between">
              <span className="text-sm font-extrabold text-rose-800">Total Deductions</span>
              <span className="text-base font-black text-rose-800 tabular-nums">
                {fmtCurrency(slip.totalDeductions)}
              </span>
            </div>
          </div>
        </div>

        {/* 5. NET PAYABLE BANNER */}
        <div className="rounded-2xl bg-[#F2F8F5] border border-[#D6ECE0] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 break-inside-avoid">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-white border border-[#D6ECE0] text-[#065D35] flex items-center justify-center shrink-0">
              <Wallet className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-sm font-extrabold text-[#182820]">Net Payable</span>
                <span className="text-[11px] font-medium text-[#68766F]">(In Words)</span>
              </div>
              <p className="text-xs italic text-[#475569] mt-0.5">
                {numberToWords(num(slip.netSalary))}
              </p>
              {num(slip.employerPfAmount) > 0 && (
                <p className="text-[10.5px] text-[#68766F] mt-1">
                  Employer PF Contribution (separate): {fmtCurrency(slip.employerPfAmount)}
                </p>
              )}
            </div>
          </div>

          <div className="bg-gradient-to-r from-[#087C35] to-[#065D35] text-white rounded-xl px-5 py-3 flex items-center justify-between sm:justify-end gap-4 shadow-xs shrink-0">
            <span className="text-xs font-semibold text-emerald-100">Net Pay</span>
            <span className="text-lg sm:text-xl font-black tracking-tight tabular-nums flex items-center gap-1">
              <BadgeIndianRupee className="w-4 h-4 text-emerald-200" />
              {num(slip.netSalary).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </span>
          </div>
        </div>

        {slip.isHeld && slip.holdReason && (
          <div className="rounded-xl bg-amber-50 border border-amber-200 px-4 py-2.5 text-xs font-semibold text-amber-800">
            Salary Hold Reason: {slip.holdReason}
          </div>
        )}

        {/* 6. PAYMENT DETAILS & AUTHORIZED SIGNATORY */}
        <div className="pt-4 border-t border-[#E1E8E4] grid grid-cols-2 sm:grid-cols-5 gap-3 items-end text-[11.5px] break-inside-avoid">
          <div className="flex items-start gap-2">
            <Landmark className="w-4 h-4 text-[#087C35] mt-0.5 shrink-0" />
            <div>
              <span className="font-bold text-[#182820] block">Payment Mode</span>
              <span className="text-[#68766F]">{slip.paymentMethod || 'Bank Transfer'}</span>
            </div>
          </div>
          <div className="flex items-start gap-2">
            <CreditCard className="w-4 h-4 text-[#087C35] mt-0.5 shrink-0" />
            <div>
              <span className="font-bold text-[#182820] block">Bank Name</span>
              <span className="text-[#68766F]">{bank?.bankName || 'Not Added'}</span>
            </div>
          </div>
          <div className="flex items-start gap-2">
            <CreditCard className="w-4 h-4 text-[#087C35] mt-0.5 shrink-0" />
            <div>
              <span className="font-bold text-[#182820] block">Account No.</span>
              <span className="text-[#68766F] font-mono">{maskedAccount}</span>
            </div>
          </div>
          <div className="flex items-start gap-2">
            <CreditCard className="w-4 h-4 text-[#087C35] mt-0.5 shrink-0" />
            <div>
              <span className="font-bold text-[#182820] block">IFSC Code</span>
              <span className="text-[#68766F] font-mono">{bank?.ifsc || 'Not Added'}</span>
            </div>
          </div>
          <div className="col-span-2 sm:col-span-1 text-left sm:text-right pt-2 sm:pt-0">
            <div className="inline-block border-t border-slate-400 pt-1 px-2 text-[11px] font-bold text-[#182820]">
              Authorized Signatory
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
