'use client';

import React, { useEffect, useState } from 'react';
import { Check, KeyRound, RotateCcw, ShieldCheck, X } from 'lucide-react';
import { Employee } from '../../types/hrms';
import {
  CUSTOMIZABLE_MODULES,
  CUSTOMIZABLE_PERMISSIONS,
  normalizeRoleKey,
  ROLE_MODULE_PERMISSIONS,
  ROLE_PERMISSION_DEFAULTS,
} from '../../lib/rolePermissions';
import { api } from '../../lib/api';

interface CustomAccessModalProps {
  employee: Employee | null;
  isOpen: boolean;
  onClose: () => void;
  onSaved: (updated: { id: string; customModules: string[] | null; customPermissions: string[] | null }) => void;
  onToast: (toast: { title: string; message: string; type: 'success' | 'error' }) => void;
}

export const CustomAccessModal: React.FC<CustomAccessModalProps> = ({
  employee,
  isOpen,
  onClose,
  onSaved,
  onToast,
}) => {
  const [selectedModules, setSelectedModules] = useState<string[]>([]);
  const [selectedPermissions, setSelectedPermissions] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!employee || !isOpen) return;
    const empRoles = Array.isArray(employee.roles) && employee.roles.length
      ? employee.roles.map((r) => normalizeRoleKey(r))
      : [normalizeRoleKey(employee.role || 'EMPLOYEE')];
    const defaultMods = Array.from(
      new Set(empRoles.flatMap((r) => ROLE_MODULE_PERMISSIONS[r] || ROLE_MODULE_PERMISSIONS.EMPLOYEE)),
    );
    const defaultPerms = Array.from(
      new Set(empRoles.flatMap((r) => ROLE_PERMISSION_DEFAULTS[r] || ROLE_PERMISSION_DEFAULTS.EMPLOYEE)),
    );

    setSelectedModules(
      Array.isArray(employee.customModules) ? [...employee.customModules] : defaultMods,
    );
    setSelectedPermissions(
      Array.isArray(employee.customPermissions) ? [...employee.customPermissions] : defaultPerms,
    );
  }, [employee, isOpen]);

  if (!isOpen || !employee) return null;

  const isCustom = Array.isArray(employee.customModules) || Array.isArray(employee.customPermissions);

  const MODULE_MANAGE_PERMS: Record<string, string[]> = {
    leaves: ['leave.manage', 'leave.type.manage', 'leave.apply.other'],
    attendance: ['attendance.manage'],
    payroll: ['payroll.manage'],
    tasks: ['task.manage'],
    employees: ['users.manage'],
    recruitment: ['recruitment.manage'],
    organization: ['department.manage', 'team.manage'],
  };

  const toggleModule = (modId: string) => {
    const isRemoving = selectedModules.includes(modId);
    setSelectedModules((prev) =>
      isRemoving ? prev.filter((m) => m !== modId) : [...prev, modId],
    );
    if (isRemoving && MODULE_MANAGE_PERMS[modId]) {
      const toRemove = new Set(MODULE_MANAGE_PERMS[modId]);
      setSelectedPermissions((prev) => prev.filter((p) => !toRemove.has(p)));
      if (modId === 'payroll') {
        setSelectedModules((prev) => (prev.includes('payslips') ? prev : [...prev, 'payslips']));
        setSelectedPermissions((prev) => (prev.includes('payroll.own') ? prev : [...prev, 'payroll.own']));
      }
    } else if (!isRemoving && ['payroll', 'employees', 'recruitment', 'organization'].includes(modId)) {
      const toAdd = MODULE_MANAGE_PERMS[modId] || [];
      setSelectedPermissions((prev) => Array.from(new Set([...prev, ...toAdd])));
    } else if (!isRemoving && MODULE_MANAGE_PERMS[modId]) {
      const roleKey = normalizeRoleKey(employee.role || 'EMPLOYEE');
      const roleDefaults = new Set(ROLE_PERMISSION_DEFAULTS[roleKey] || []);
      const toRestore = MODULE_MANAGE_PERMS[modId].filter((p) => roleDefaults.has(p));
      if (toRestore.length > 0) {
        setSelectedPermissions((prev) => Array.from(new Set([...prev, ...toRestore])));
      }
    }
  };

  const togglePermission = (permKey: string) => {
    const isAdding = !selectedPermissions.includes(permKey);
    setSelectedPermissions((prev) =>
      isAdding ? [...prev, permKey] : prev.filter((p) => p !== permKey),
    );
    if (isAdding) {
      const parentModule = Object.entries(MODULE_MANAGE_PERMS).find(([, keys]) =>
        keys.includes(permKey),
      )?.[0];
      if (parentModule) {
        setSelectedModules((prev) => (prev.includes(parentModule) ? prev : [...prev, parentModule]));
      }
    }
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await api.updateEmployeeAccess(employee.id, {
        customModules: selectedModules,
        customPermissions: selectedPermissions,
      });
      onSaved({
        id: employee.id,
        customModules: selectedModules,
        customPermissions: selectedPermissions,
      });
      onToast({
        title: 'Custom Access Updated',
        message: `${employee.firstName} ${employee.lastName} access permissions saved.`,
        type: 'success',
      });
      onClose();
    } catch (err: any) {
      onToast({
        title: 'Update Failed',
        message: err?.message || 'Could not update custom access.',
        type: 'error',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleResetToDefaults = async () => {
    setSaving(true);
    try {
      await api.updateEmployeeAccess(employee.id, {
        customModules: null,
        customPermissions: null,
      });
      onSaved({
        id: employee.id,
        customModules: null,
        customPermissions: null,
      });
      onToast({
        title: 'Reset to Role Defaults',
        message: `${employee.firstName} ${employee.lastName} now uses ${employee.role || 'EMPLOYEE'} default access.`,
        type: 'success',
      });
      onClose();
    } catch (err: any) {
      onToast({
        title: 'Reset Failed',
        message: err?.message || 'Could not reset access.',
        type: 'error',
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[200] flex items-center justify-center bg-slate-900/50 backdrop-blur-[2px] p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-3xl max-h-[90vh] flex flex-col rounded-2xl bg-white border border-slate-200 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between gap-3 bg-slate-50/70">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl text-[#2d6a4f] border border-emerald-200 flex items-center justify-center shrink-0">
              <KeyRound className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-base font-bold text-slate-900 truncate">
                  Custom Access — {employee.firstName} {employee.lastName}
                </h3>
                <span
                  className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                    isCustom
                      ? 'bg-amber-50 text-amber-700 border-amber-200'
                      : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                  }`}
                >
                  {isCustom ? 'Custom Access Active' : `Role Default (${employee.role || 'EMPLOYEE'})`}
                </span>
              </div>
              <p className="text-xs text-slate-500 truncate">
                {employee.email} · Control visible sidebar modules & backend action permissions
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {/* Quick Custom Features (All Employees Attendance, Leave Approve, Payroll, Recruitment) */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-2.5">
            <div>
              <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
                HR / Management Custom Features
              </h4>
              <p className="text-[11px] text-slate-500">
                Quickly grant or revoke company-wide HR features for this user.
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
              {[
                {
                  key: 'hr_attendance',
                  label: 'All Employees Attendance',
                  moduleId: 'attendance',
                  perms: ['attendance.manage'],
                },
                {
                  key: 'hr_leave_approve',
                  label: 'Leave Approve',
                  moduleId: 'leaves',
                  perms: ['leave.manage', 'leave.type.manage'],
                },
                {
                  key: 'hr_payroll',
                  label: 'Payroll',
                  moduleId: 'payroll',
                  perms: ['payroll.manage'],
                },
                {
                  key: 'hr_recruitment',
                  label: 'Recruitment',
                  moduleId: 'recruitment',
                  perms: ['recruitment.manage'],
                },
                {
                  key: 'custom_employees',
                  label: 'Employees Directory',
                  moduleId: 'employees',
                  perms: ['users.manage'],
                },
                {
                  key: 'custom_face_clock',
                  label: 'Face Clock Kiosk',
                  moduleId: 'face-clock',
                  perms: ['face.clock'],
                },
                {
                  key: 'custom_face_selfie',
                  label: 'Selfie Face Punch',
                  moduleId: 'attendance',
                  perms: ['face.recognition'],
                },
              ].map((feat) => {
                const active =
                  selectedModules.includes(feat.moduleId) &&
                  feat.perms.every((p) => selectedPermissions.includes(p));
                return (
                  <button
                    key={feat.key}
                    type="button"
                    onClick={() => {
                      if (active) {
                        const toRemove = new Set(feat.perms);
                        setSelectedPermissions((prev) => prev.filter((p) => !toRemove.has(p)));
                        if (feat.moduleId === 'payroll' || feat.moduleId === 'recruitment') {
                          setSelectedModules((prev) => prev.filter((m) => m !== feat.moduleId));
                        }
                      } else {
                        setSelectedModules((prev) =>
                          prev.includes(feat.moduleId) ? prev : [...prev, feat.moduleId],
                        );
                        setSelectedPermissions((prev) =>
                          Array.from(new Set([...prev, ...feat.perms])),
                        );
                      }
                    }}
                    className={`flex items-center gap-2 px-3 py-2 rounded-xl border text-left text-xs font-semibold transition cursor-pointer ${
                      active
                        ? 'bg-emerald-50 border-emerald-400 text-emerald-900'
                        : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <span
                      className={`w-4 h-4 rounded flex items-center justify-center shrink-0 border ${
                        active ? 'bg-[#2d6a4f] border-[#2d6a4f] text-white' : 'bg-white border-slate-300'
                      }`}
                    >
                      {active && <Check className="w-3 h-3" strokeWidth={3} />}
                    </span>
                    <span className="truncate">{feat.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Modules Section */}
          <div>
            <div className="flex items-center justify-between mb-3">
              <div>
                <h4 className="text-sm font-bold text-slate-900">1. Module / Page Access</h4>
                <p className="text-xs text-slate-500">
                  Selected modules appear in this employee&apos;s sidebar and navigation. Personal self-service pages stay available when their <span className="font-semibold text-slate-700">Own / Apply</span> permission is active.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setSelectedModules(
                      CUSTOMIZABLE_MODULES.filter((m) => m.id !== 'face-clock').map((m) => m.id),
                    )
                  }
                  className="text-xs font-semibold text-[#2d6a4f] hover:underline cursor-pointer"
                >
                  Select All
                </button>
                <span className="text-slate-300">|</span>
                <button
                  type="button"
                  onClick={() => setSelectedModules(['dashboard', 'profile'])}
                  className="text-xs font-semibold text-slate-500 hover:text-slate-700 hover:underline cursor-pointer"
                >
                  Minimal
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {CUSTOMIZABLE_MODULES.map((mod) => {
                const checked = selectedModules.includes(mod.id);
                return (
                  <button
                    key={mod.id}
                    type="button"
                    onClick={() => toggleModule(mod.id)}
                    className={`flex items-start gap-2.5 p-3 rounded-xl border text-left transition cursor-pointer ${
                      checked
                        ? 'bg-emerald-50/70 border-emerald-300 text-slate-900'
                        : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    <span
                      className={`mt-0.5 w-4 h-4 rounded flex items-center justify-center shrink-0 border transition ${
                        checked
                          ? 'bg-[#2d6a4f] border-[#2d6a4f] text-white'
                          : 'bg-white border-slate-300'
                      }`}
                    >
                      {checked && <Check className="w-3 h-3" strokeWidth={3} />}
                    </span>
                    <div className="min-w-0">
                      <div className="text-xs font-bold leading-tight">{mod.label}</div>
                      <div className="text-[11px] text-slate-500 leading-snug mt-0.5">{mod.description}</div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Action Permissions Section */}
          <div>
            <div className="flex items-center justify-between mb-3">
              <div>
                <h4 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-[#2d6a4f]" />
                  <span>2. Action &amp; API Permissions</span>
                </h4>
                <p className="text-xs text-slate-500">
                  Controls what actions this employee can actually perform (enforced on backend APIs too).
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setSelectedPermissions(CUSTOMIZABLE_PERMISSIONS.map((p) => p.key))}
                  className="text-xs font-semibold text-[#2d6a4f] hover:underline cursor-pointer"
                >
                  Grant All
                </button>
                <span className="text-slate-300">|</span>
                <button
                  type="button"
                  onClick={() => setSelectedPermissions(['profile.view'])}
                  className="text-xs font-semibold text-slate-500 hover:text-slate-700 hover:underline cursor-pointer"
                >
                  Clear
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {CUSTOMIZABLE_PERMISSIONS.map((perm) => {
                const checked = selectedPermissions.includes(perm.key);
                return (
                  <button
                    key={perm.key}
                    type="button"
                    onClick={() => togglePermission(perm.key)}
                    className={`flex items-center justify-between gap-2 p-2.5 rounded-xl border text-left transition cursor-pointer ${
                      checked
                        ? 'bg-emerald-50/70 border-emerald-300 text-slate-900'
                        : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className={`w-4 h-4 rounded flex items-center justify-center shrink-0 border transition ${
                          checked
                            ? 'bg-[#2d6a4f] border-[#2d6a4f] text-white'
                            : 'bg-white border-slate-300'
                        }`}
                      >
                        {checked && <Check className="w-3 h-3" strokeWidth={3} />}
                      </span>
                      <div className="min-w-0">
                        <div className="text-xs font-semibold truncate">{perm.label}</div>
                        <div className="text-[10px] text-slate-400 font-mono">{perm.key}</div>
                      </div>
                    </div>
                    <span className="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 shrink-0">
                      {perm.category}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-slate-100 bg-slate-50/70 flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            disabled={saving}
            onClick={handleResetToDefaults}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-100 transition cursor-pointer disabled:opacity-50"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset to Role Defaults</span>
          </button>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              disabled={saving}
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-100 transition cursor-pointer disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={handleSave}
              className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-[#2d6a4f] hover:bg-[#1b4332] text-white text-xs font-semibold shadow-sm transition cursor-pointer disabled:opacity-50"
            >
              <Check className="w-3.5 h-3.5" />
              <span>{saving ? 'Saving...' : 'Save Custom Access'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
