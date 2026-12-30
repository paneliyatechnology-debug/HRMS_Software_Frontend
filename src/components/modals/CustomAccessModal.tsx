'use client';

import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, KeyRound, RotateCcw, Search, ShieldCheck, X } from 'lucide-react';
import { Employee } from '../../types/hrms';
import {
  CUSTOMIZABLE_MODULES,
  CUSTOMIZABLE_PERMISSIONS,
  normalizeRoleKey,
  ROLE_MODULE_PERMISSIONS,
  ROLE_PERMISSION_DEFAULTS,
} from '../../lib/rolePermissions';
import { api } from '../../lib/api';
import { ConfirmDialog } from '../common/ConfirmDialog';

interface CustomAccessModalProps {
  employee: Employee | null;
  isOpen: boolean;
  onClose: () => void;
  onSaved: (updated: { id: string; customModules: string[] | null; customPermissions: string[] | null }) => void;
  onToast: (toast: { title: string; message: string; type: 'success' | 'error' }) => void;
  onOpenGlobal?: () => void;
}

export const CustomAccessModal: React.FC<CustomAccessModalProps> = ({
  employee,
  isOpen,
  onClose,
  onSaved,
  onToast,
  onOpenGlobal,
}) => {
  const [selectedModules, setSelectedModules] = useState<string[]>([]);
  const [selectedPermissions, setSelectedPermissions] = useState<string[]>([]);
  const [activeTab, setActiveTab] = useState<'quick' | 'modules' | 'permissions'>('quick');
  const [searchQuery, setSearchQuery] = useState('');
  const [saving, setSaving] = useState(false);
  const [confirmMode, setConfirmMode] = useState<'save' | 'reset' | null>(null);

  useEffect(() => {
    if (!employee || !isOpen) return;
    setActiveTab('quick');
    setSearchQuery('');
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

    if (employee.customModules === undefined && employee.customPermissions === undefined) {
      let active = true;
      api
        .getUser(employee.id)
        .then((full) => {
          if (!active || !full) return;
          if (Array.isArray(full.customModules)) setSelectedModules([...full.customModules]);
          if (Array.isArray(full.customPermissions)) setSelectedPermissions([...full.customPermissions]);
        })
        .catch(() => {});
      return () => {
        active = false;
      };
    }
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

  const modalContent = (
    <div
      className="fixed inset-0 z-[350] flex items-center justify-center bg-slate-900/20 p-3 sm:p-4 animate-in fade-in duration-150"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl max-h-[86dvh] flex flex-col rounded-2xl bg-white border border-[#E2EAE5] shadow-2xl overflow-hidden animate-in zoom-in-95 duration-150"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-[#E2EAE5] flex items-center justify-between gap-3 bg-white shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#eef8f1] text-[#166534] border border-[#cdebd9] flex items-center justify-center shrink-0">
              <KeyRound className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-sm sm:text-base font-bold text-[#111827] truncate">
                  Custom Access - {employee.firstName} {employee.lastName}
                </h3>
                <span
                  className={`text-[10px] font-bold px-2 py-0.5 rounded-full border shrink-0 ${
                    isCustom
                      ? 'bg-amber-50 text-amber-700 border-amber-200'
                      : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                  }`}
                >
                  {isCustom ? 'Custom Override' : 'Role Default'}
                </span>
              </div>
              <p className="text-[11px] text-[#64748B] truncate mt-0.5">
                {employee.designationTitle || employee.role || 'Employee'} • Manage modules &amp; permissions
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition cursor-pointer shrink-0"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Clean Tab Bar */}
        <div className="px-5 pt-2.5 border-b border-[#E2EAE5] bg-[#F8FBF9] flex items-center gap-1.5 overflow-x-auto [scrollbar-width:none] shrink-0">
          {[
            { id: 'quick' as const, label: 'Quick Features' },
            { id: 'modules' as const, label: `Modules (${selectedModules.length})` },
            { id: 'permissions' as const, label: `Permissions (${selectedPermissions.length})` },
          ].map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`px-3 py-2 text-xs font-semibold border-b-2 transition cursor-pointer whitespace-nowrap ${
                  active
                    ? 'border-[#166534] text-[#166534]'
                    : 'border-transparent text-[#64748B] hover:text-[#111827]'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 [scrollbar-width:thin]">
          {activeTab === 'quick' && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50/70 px-3.5 py-2.5 text-xs text-amber-900">
                <span>
                  Changes here apply <strong>only to {employee.firstName} {employee.lastName}</strong>.
                </span>
                {onOpenGlobal && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenGlobal();
                    }}
                    className="font-bold text-[#0A4D33] underline underline-offset-2 hover:text-[#065C32] cursor-pointer shrink-0"
                  >
                    Change for All Employees →
                  </button>
                )}
              </div>
              <div className="grid grid-cols-1 gap-2.5">
                {[
                  {
                    key: 'custom_face_selfie',
                    label: 'Selfie Face Punch',
                    desc: 'Require live selfie camera verification when clocking in or out.',
                    whereUsed: 'Clock-In / Punch Screen (Camera Selfie)',
                    moduleId: 'attendance',
                    perms: ['face.recognition'],
                    removeModuleOnDisable: false,
                  },
                  {
                    key: 'custom_face_clock',
                    label: 'Face Clock Kiosk',
                    desc: 'Allow access to the biometric Face Scan kiosk terminal.',
                    whereUsed: 'Sidebar → Face Clock',
                    moduleId: 'face-clock',
                    perms: ['face.clock'],
                    removeModuleOnDisable: true,
                  },
                  {
                    key: 'hr_attendance',
                    label: 'All Employees Attendance',
                    desc: 'View and manage attendance records for all company staff.',
                    whereUsed: 'Attendance → Team / All Staff Tab',
                    moduleId: 'attendance',
                    perms: ['attendance.manage'],
                    removeModuleOnDisable: false,
                  },
                  {
                    key: 'hr_leave_approve',
                    label: 'Leave Approve',
                    desc: 'Approve or reject leave requests and manage leave types.',
                    whereUsed: 'Leave Requests → Approvals & Leave Types',
                    moduleId: 'leaves',
                    perms: ['leave.manage', 'leave.type.manage'],
                    removeModuleOnDisable: false,
                  },
                  {
                    key: 'hr_payroll',
                    label: 'Payroll Management',
                    desc: 'Generate and manage employee salaries and payslips.',
                    whereUsed: 'Sidebar → Payroll & Slips',
                    moduleId: 'payroll',
                    perms: ['payroll.manage'],
                    removeModuleOnDisable: true,
                  },
                  {
                    key: 'hr_recruitment',
                    label: 'Recruitment & Hiring',
                    desc: 'Manage job openings, candidates, and offer letters.',
                    whereUsed: 'Sidebar → Recruitment',
                    moduleId: 'recruitment',
                    perms: ['recruitment.manage'],
                    removeModuleOnDisable: true,
                  },
                  {
                    key: 'custom_employees',
                    label: 'Employees Directory',
                    desc: 'Add, edit, or manage employee records.',
                    whereUsed: 'Sidebar → Employees',
                    moduleId: 'employees',
                    perms: ['users.manage'],
                    removeModuleOnDisable: true,
                  },
                ].map((feat) => {
                  const active = feat.perms.every((p) => selectedPermissions.includes(p));
                  return (
                    <div
                      key={feat.key}
                      className={`flex items-center justify-between gap-3 p-3.5 rounded-xl border transition ${
                        active
                          ? 'bg-[#eef8f1] border-[#86efac] text-[#111827]'
                          : 'bg-white border-[#E2EAE5] text-[#334155]'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xs font-bold leading-tight text-[#0F172A]">{feat.label}</span>
                          <span
                            className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full border ${
                              active
                                ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
                                : 'bg-slate-100 text-slate-600 border-slate-200'
                            }`}
                          >
                            {active ? 'ON' : 'OFF'}
                          </span>
                        </div>
                        <p className="text-[11px] text-[#52606D] mt-0.5 leading-snug">{feat.desc}</p>
                        <p className="text-[10px] font-semibold text-[#0A4D33]/85 mt-1">
                          Where used: {feat.whereUsed}
                        </p>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={active}
                        aria-label={`Toggle ${feat.label}`}
                        onClick={() => {
                          if (active) {
                            const toRemove = new Set(feat.perms);
                            setSelectedPermissions((prev) => prev.filter((p) => !toRemove.has(p)));
                            if (feat.removeModuleOnDisable) {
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
                        style={{
                          backgroundColor: active ? '#166534' : '#e2e8f0',
                          borderColor: active ? '#166534' : '#cbd5e1',
                        }}
                        className="relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors cursor-pointer"
                      >
                        <span
                          style={{
                            transform: active ? 'translateX(22px)' : 'translateX(3px)',
                          }}
                          className="inline-block h-4 w-4 rounded-full bg-white shadow-sm transition-transform"
                        />
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {activeTab === 'modules' && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs text-[#64748B]">
                  Choose which sidebar modules are visible to this user.
                </p>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() =>
                      setSelectedModules(CUSTOMIZABLE_MODULES.map((m) => m.id))
                    }
                    className="text-xs font-semibold text-[#166534] hover:underline cursor-pointer"
                  >
                    Select All
                  </button>
                  <span className="text-slate-300">|</span>
                  <button
                    type="button"
                    onClick={() => setSelectedModules(['dashboard', 'profile'])}
                    className="text-xs font-semibold text-[#64748B] hover:text-[#111827] hover:underline cursor-pointer"
                  >
                    Minimal
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {CUSTOMIZABLE_MODULES.map((mod) => {
                  const checked = selectedModules.includes(mod.id);
                  return (
                    <button
                      key={mod.id}
                      type="button"
                      onClick={() => toggleModule(mod.id)}
                      className={`flex items-start gap-2.5 p-3 rounded-xl border text-left transition cursor-pointer ${
                        checked
                          ? 'bg-[#eef8f1] border-[#86efac] text-[#111827]'
                          : 'bg-white border-[#E2EAE5] text-[#334155] hover:bg-[#F8FBF9]'
                      }`}
                    >
                      <span
                        className={`mt-0.5 w-4 h-4 rounded flex items-center justify-center shrink-0 border transition ${
                          checked
                            ? 'bg-[#166534] border-[#166534] text-white'
                            : 'bg-white border-slate-300'
                        }`}
                      >
                        {checked && <Check className="w-3 h-3" strokeWidth={3} />}
                      </span>
                      <div className="min-w-0">
                        <div className="text-xs font-semibold leading-tight">{mod.label}</div>
                        <div className="text-[11px] text-[#64748B] leading-snug mt-0.5">{mod.description}</div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {activeTab === 'permissions' && (
            <div className="space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <div className="relative flex-1">
                  <Search className="w-3.5 h-3.5 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search permissions..."
                    className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-[#E2EAE5] bg-[#F8FBF9] focus:bg-white text-xs text-[#111827] placeholder:text-[#64748B] focus:outline-none focus:border-[#166534]"
                  />
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setSelectedPermissions(CUSTOMIZABLE_PERMISSIONS.map((p) => p.key))}
                    className="text-xs font-semibold text-[#166534] hover:underline cursor-pointer"
                  >
                    Grant All
                  </button>
                  <span className="text-slate-300">|</span>
                  <button
                    type="button"
                    onClick={() => setSelectedPermissions(['profile.view'])}
                    className="text-xs font-semibold text-[#64748B] hover:text-[#111827] hover:underline cursor-pointer"
                  >
                    Clear
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {CUSTOMIZABLE_PERMISSIONS.filter((perm) => {
                  const q = searchQuery.trim().toLowerCase();
                  if (!q) return true;
                  return (
                    perm.label.toLowerCase().includes(q) ||
                    perm.category.toLowerCase().includes(q) ||
                    perm.key.toLowerCase().includes(q)
                  );
                }).map((perm) => {
                  const checked = selectedPermissions.includes(perm.key);
                  return (
                    <button
                      key={perm.key}
                      type="button"
                      onClick={() => togglePermission(perm.key)}
                      className={`flex items-center justify-between gap-2 p-2.5 rounded-xl border text-left transition cursor-pointer ${
                        checked
                          ? 'bg-[#eef8f1] border-[#86efac] text-[#111827]'
                          : 'bg-white border-[#E2EAE5] text-[#334155] hover:bg-[#F8FBF9]'
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className={`w-4 h-4 rounded flex items-center justify-center shrink-0 border transition ${
                            checked
                              ? 'bg-[#166534] border-[#166534] text-white'
                              : 'bg-white border-slate-300'
                          }`}
                        >
                          {checked && <Check className="w-3 h-3" strokeWidth={3} />}
                        </span>
                        <span className="text-xs font-semibold truncate">{perm.label}</span>
                      </div>
                      <span className="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 shrink-0">
                        {perm.category}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-[#E2EAE5] bg-[#F8FBF9] flex flex-wrap items-center justify-between gap-2.5 shrink-0">
          <button
            type="button"
            disabled={saving}
            onClick={() => setConfirmMode('reset')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#dce6e0] bg-white text-xs font-semibold text-[#334155] hover:bg-slate-50 transition cursor-pointer disabled:opacity-50"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset Defaults</span>
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={saving}
              onClick={onClose}
              className="px-3.5 py-1.5 rounded-lg border border-[#dce6e0] bg-white text-xs font-semibold text-[#334155] hover:bg-slate-50 transition cursor-pointer disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => setConfirmMode('save')}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-[#166534] hover:bg-[#14532D] text-white text-xs font-semibold transition cursor-pointer disabled:opacity-50"
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>{saving ? 'Saving...' : 'Save Access'}</span>
            </button>
          </div>
        </div>
      </div>

      <ConfirmDialog
        isOpen={Boolean(confirmMode)}
        title={confirmMode === 'reset' ? 'Reset Access Permissions' : 'Confirm Access Permissions'}
        message={
          confirmMode === 'reset'
            ? `Reset ${employee.firstName} ${employee.lastName}'s access back to ${employee.role || 'EMPLOYEE'} role defaults?`
            : `Save updated module and permission access for ${employee.firstName} ${employee.lastName}?`
        }
        confirmLabel={confirmMode === 'reset' ? 'Reset Defaults' : 'Save Permissions'}
        variant={confirmMode === 'reset' ? 'danger' : 'primary'}
        busy={saving}
        onCancel={() => setConfirmMode(null)}
        onConfirm={async () => {
          const mode = confirmMode;
          setConfirmMode(null);
          if (mode === 'reset') {
            await handleResetToDefaults();
          } else if (mode === 'save') {
            await handleSave();
          }
        }}
      />
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modalContent, document.body) : modalContent;
};
