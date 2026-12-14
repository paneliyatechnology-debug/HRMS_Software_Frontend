'use client';

import React, { useEffect, useState } from 'react';
import { api } from '../../lib/api';
import { useAuth } from '../../context/AuthContext';
import { useSocket } from '../../context/SocketContext';
import {
  BankValidationErrors,
  sanitizeAccountNumber,
  sanitizeIfscCode,
  validateBankDetails,
} from '../../lib/bankValidation';

const ROLES = ['HR', 'MANAGER', 'EMPLOYEE'];

export const BankDetailForm: React.FC = () => {
  const { user } = useAuth();
  const { showToast } = useSocket();
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({ bankName: '', accountHolderName: '', accountNumber: '', ifsc: '' });
  const [errors, setErrors] = useState<BankValidationErrors>({});

  useEffect(() => {
    if (!user?.id || !ROLES.includes(user.role)) return;
    let stop = false;
    api.getBankDetails()
      .then((data) => {
        if (stop) return;
        setOpen(!data?.bank);
      })
      .catch(() => undefined);
    return () => {
      stop = true;
    };
  }, [user?.id, user?.role]);

  if (!open) return null;

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    const validationErrors = validateBankDetails(form);
    if (validationErrors) {
      setErrors(validationErrors);
      showToast({
        title: 'Invalid Bank Details',
        message: validationErrors.accountNumber || validationErrors.ifsc || 'Please check the bank details.',
        type: 'error',
      });
      return;
    }
    setErrors({});
    setSaving(true);
    try {
      await api.saveBankDetails(form);
      setOpen(false);
      showToast({ title: 'Bank saved', message: 'This bank is saved once. It cannot be added again.', type: 'success' });
    } catch (err: any) {
      showToast({ title: 'Could not save', message: err.message || 'Check the bank details.', type: 'error' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[80] bg-slate-900/15 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 animate-in fade-in duration-200">
      <form onSubmit={save} className="w-full max-w-md bg-white rounded-2xl sm:rounded-3xl border border-slate-200/80 p-5 sm:p-6 space-y-3 shadow-2xl max-h-[90vh] overflow-y-auto my-auto animate-in zoom-in-95 duration-200">
        <h2 className="text-base font-bold text-slate-900">Add bank details</h2>
        <p className="text-xs text-slate-500">One bank only. After you save, this form will not open again.</p>
        <input required value={form.bankName} onChange={(event) => setForm({ ...form, bankName: event.target.value })} placeholder="Bank name" className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
        <input required value={form.accountHolderName} onChange={(event) => setForm({ ...form, accountHolderName: event.target.value })} placeholder="Account holder name" className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
        <div>
          <input
            required
            inputMode="numeric"
            minLength={9}
            maxLength={18}
            value={form.accountNumber}
            onChange={(event) => {
              setForm({ ...form, accountNumber: sanitizeAccountNumber(event.target.value) });
              if (errors.accountNumber) setErrors((prev) => ({ ...prev, accountNumber: undefined }));
            }}
            placeholder="Account number (9-18 digits)"
            className={`w-full rounded-xl border px-3 py-2 text-sm font-mono ${errors.accountNumber ? 'border-rose-400 bg-rose-50/40' : 'border-slate-200'}`}
          />
          {errors.accountNumber && <p className="text-[11px] text-rose-600 font-medium mt-1">{errors.accountNumber}</p>}
        </div>
        <div>
          <input
            required
            minLength={11}
            maxLength={11}
            value={form.ifsc}
            onChange={(event) => {
              setForm({ ...form, ifsc: sanitizeIfscCode(event.target.value) });
              if (errors.ifsc) setErrors((prev) => ({ ...prev, ifsc: undefined }));
            }}
            placeholder="IFSC (e.g. HDFC0001234)"
            className={`w-full rounded-xl border px-3 py-2 text-sm font-mono uppercase ${errors.ifsc ? 'border-rose-400 bg-rose-50/40' : 'border-slate-200'}`}
          />
          {errors.ifsc && <p className="text-[11px] text-rose-600 font-medium mt-1">{errors.ifsc}</p>}
        </div>
        <button type="submit" disabled={saving} className="w-full rounded-xl bg-slate-900 text-white py-2 text-sm font-bold disabled:opacity-60">
          {saving ? 'Saving...' : 'Save bank'}
        </button>
        <button type="button" onClick={() => setOpen(false)} className="w-full text-xs font-semibold text-slate-500">
          Later
        </button>
      </form>
    </div>
  );
};
