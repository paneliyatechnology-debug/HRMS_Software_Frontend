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
      className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden text-xs text-slate-800 print:shadow-none print:border-slate-300"
    >
      {/* 1. CLEAN CORPORATE LETTERHEAD */}
      <div className="px-6 py-5 border-b-2 border-[#1b4332] flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white">
        <div className="flex items-center gap-3.5 min-w-0">
          {company?.logoUrl ? (
            <img
              src={company.logoUrl}
              alt={companyName}
              className="w-12 h-12 rounded-xl object-cover border border-slate-200 bg-white shrink-0"
            />
          ) : (
            <div className="w-12 h-12 rounded-xl bg-[#1b4332] text-white font-bold text-xl flex items-center justify-center shrink-0">
              {companyInitial}
            </div>
          )}
          <div className="min-w-0">
            <h2 className="text-base sm:text-lg font-bold text-slate-900 tracking-tight truncate">
              {companyName}
            </h2>
            <p className="text-[11px] text-slate-500 truncate mt-0.5">
              {companyAddress}
            </p>
          </div>
        </div>

        <div className="sm:text-right shrink-0">
          <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-[#1b4332]">
            Payslip • Confidential
          </p>
          <h3 className="text-lg sm:text-xl font-extrabold text-slate-900 tracking-tight mt-0.5">
            {payPeriodText}
          </h3>
        </div>
      </div>

      <div className="p-5 sm:p-6 space-y-5">
        {/* 2. EMPLOYEE SUMMARY GRID */}
        <div className="rounded-xl border border-slate-200 bg-slate-50/50 p-4 break-inside-avoid">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-x-5 gap-y-3">
            {[
              { label: 'Employee Name', value: slip.employeeName || 'Employee' },
              { label: 'Employee ID', value: slip.employeeCode || '—', mono: true },
              { label: 'Department', value: slip.departmentName || 'General' },
              { label: 'Designation', value: slip.designation || 'Staff' },
              { label: 'Joining Date', value: fmtShortDate(slip.joiningDate) },
              { label: 'Pay Date', value: slip.paymentDate ? fmtShortDate(slip.paymentDate) : 'Pending' },
              { label: 'Working / Present', value: `${num(slip.presentDays)} / ${num(slip.workingDays) || 30} Days` },
              { label: 'Leave / Work Hrs', value: `${totalLeaveDays}d Leave • ${num(slip.actualWorkingHours)}h` },
            ].map((item) => (
              <div key={item.label} className="min-w-0">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 block">
                  {item.label}
                </span>
                <span className={`text-xs font-semibold text-slate-900 truncate block mt-0.5 ${item.mono ? 'font-mono' : ''}`}>
                  {item.value}
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* 3. EARNINGS & DEDUCTIONS TABLES */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 break-inside-avoid">
          {/* Earnings */}
          <div className="rounded-xl border border-slate-200 bg-white overflow-hidden flex flex-col">
            <div className="bg-slate-50 px-4 py-2.5 border-b border-slate-200 flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-700">Earnings</span>
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Amount (₹)</span>
            </div>
            <div className="flex-1 divide-y divide-slate-100">
              {earningsRows.map((row) => (
                <div key={row.label} className="px-4 py-2.5 flex items-center justify-between gap-2 text-xs">
                  <span className="text-slate-600">{row.label}</span>
                  <span className="font-semibold tabular-nums text-slate-900">
                    {num(row.amount).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </span>
                </div>
              ))}
            </div>
            <div className="bg-slate-50 px-4 py-3 border-t border-slate-200 flex items-center justify-between">
              <span className="text-xs font-bold text-slate-800">Gross Earnings</span>
              <span className="text-sm font-extrabold text-[#1b4332] tabular-nums">
                {fmtCurrency(slip.grossSalary)}
              </span>
            </div>
          </div>

          {/* Deductions */}
          <div className="rounded-xl border border-slate-200 bg-white overflow-hidden flex flex-col">
            <div className="bg-slate-50 px-4 py-2.5 border-b border-slate-200 flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-700">Deductions</span>
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Amount (₹)</span>
            </div>
            <div className="flex-1 divide-y divide-slate-100">
              {deductionRows.map((row) => (
                <div key={row.label} className="px-4 py-2.5 flex items-center justify-between gap-2 text-xs">
                  <span className="text-slate-600">{row.label}</span>
                  <span className="font-semibold tabular-nums text-slate-900">
                    {num(row.amount).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </span>
                </div>
              ))}
            </div>
            <div className="bg-slate-50 px-4 py-3 border-t border-slate-200 flex items-center justify-between">
              <span className="text-xs font-bold text-slate-800">Total Deductions</span>
              <span className="text-sm font-extrabold text-rose-700 tabular-nums">
                {fmtCurrency(slip.totalDeductions)}
              </span>
            </div>
          </div>
        </div>

        {/* 4. NET PAYABLE SUMMARY */}
        <div className="rounded-xl border border-[#95d5b2] bg-[#f2f8f5] px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 break-inside-avoid">
          <div>
            <span className="text-[10px] font-bold uppercase tracking-wider text-[#1b4332] block">
              Net Payable (In Words)
            </span>
            <p className="text-xs font-medium text-slate-700 mt-0.5">
              {numberToWords(num(slip.netSalary))}
            </p>
            {num(slip.employerPfAmount) > 0 && (
              <p className="text-[10.5px] text-slate-500 mt-1">
                Employer PF Contribution: {fmtCurrency(slip.employerPfAmount)}
              </p>
            )}
          </div>

          <div className="sm:text-right shrink-0">
            <span className="text-[10px] font-bold uppercase tracking-wider text-[#1b4332] block">
              Net Take-Home Pay
            </span>
            <span className="text-xl sm:text-2xl font-extrabold text-[#1b4332] tracking-tight tabular-nums">
              {fmtCurrency(slip.netSalary)}
            </span>
          </div>
        </div>

        {slip.isHeld && slip.holdReason && (
          <div className="rounded-xl bg-amber-50 border border-amber-200 px-4 py-2.5 text-xs font-semibold text-amber-800">
            Salary Hold Reason: {slip.holdReason}
          </div>
        )}

        {/* 5. PAYMENT DETAILS & SIGNATORY */}
        <div className="pt-4 border-t border-slate-200 grid grid-cols-2 sm:grid-cols-5 gap-3 items-end text-[11px] break-inside-avoid">
          <div>
            <span className="text-slate-400 font-semibold uppercase text-[10px] block">Payment Mode</span>
            <span className="font-semibold text-slate-800">{slip.paymentMethod || 'Bank Transfer'}</span>
          </div>
          <div>
            <span className="text-slate-400 font-semibold uppercase text-[10px] block">Bank Name</span>
            <span className="font-semibold text-slate-800">{bank?.bankName || 'Not Added'}</span>
          </div>
          <div>
            <span className="text-slate-400 font-semibold uppercase text-[10px] block">Account No.</span>
            <span className="font-semibold text-slate-800 font-mono">{maskedAccount}</span>
          </div>
          <div>
            <span className="text-slate-400 font-semibold uppercase text-[10px] block">IFSC Code</span>
            <span className="font-semibold text-slate-800 font-mono">{bank?.ifsc || 'Not Added'}</span>
          </div>
          <div className="col-span-2 sm:col-span-1 text-left sm:text-right pt-3 sm:pt-0">
            <div className="inline-block border-t border-slate-400 pt-1 px-2 text-[11px] font-semibold text-slate-700">
              Authorized Signatory
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
