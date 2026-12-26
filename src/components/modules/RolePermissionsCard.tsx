'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckSquare,
  Loader2,
  RefreshCw,
  RotateCcw,
  Save,
  ShieldCheck,
  Square,
  Users,
} from 'lucide-react';
import {
  api,
  type RolePermissionAction,
  type RolePermissionCatalogItem,
  type RolePermissionConfig,
  type RolePermissionMatrix,
} from '../../lib/api';
import { useSocket } from '../../context/SocketContext';
import { ConfirmDialog } from '../common/ConfirmDialog';

type RoleKey = 'HR' | 'EMPLOYEE' | 'TEAM_LEADER' | 'MANAGER';

const ACTION_LABELS: Record<RolePermissionAction, string> = {
  view: 'View',
  create: 'Create',
  edit: 'Edit',
  delete: 'Delete',
  approve: 'Approve / Reject',
  manage: 'Manage',
};

const ROLE_ORDER: RoleKey[] = ['HR', 'EMPLOYEE', 'TEAM_LEADER', 'MANAGER'];

function cloneMatrix(matrix: RolePermissionMatrix | undefined | null): RolePermissionMatrix {
  const next: RolePermissionMatrix = {};
  if (!matrix) return next;
  for (const [modId, actions] of Object.entries(matrix)) {
    next[modId] = { ...(actions || {}) };
  }
  return next;
}

function matricesEqual(a: RolePermissionMatrix, b: RolePermissionMatrix, catalog: RolePermissionCatalogItem[]): boolean {
  for (const mod of catalog) {
    for (const action of mod.actions) {
      if (Boolean(a?.[mod.id]?.[action]) !== Boolean(b?.[mod.id]?.[action])) {
        return false;
      }
    }
  }
  return true;
}

export const RolePermissionsCard: React.FC = () => {
  const { showToast } = useSocket();
  const [catalog, setCatalog] = useState<RolePermissionCatalogItem[]>([]);
  const [actions, setActions] = useState<RolePermissionAction[]>([
    'view',
    'create',
    'edit',
    'delete',
    'approve',
    'manage',
  ]);
  const [roles, setRoles] = useState<RolePermissionConfig[]>([]);
  const [selectedRole, setSelectedRole] = useState<RoleKey>('HR');
  const [drafts, setDrafts] = useState<Partial<Record<RoleKey, RolePermissionMatrix>>>({});
  const [overwriteCustom, setOverwriteCustom] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);
  const [error, setError] = useState('');

  const applyPayload = useCallback(
    (data: {
      catalog?: RolePermissionCatalogItem[];
      actions?: RolePermissionAction[];
      roles?: RolePermissionConfig[];
    }) => {
      const nextCatalog = Array.isArray(data?.catalog) ? data.catalog : [];
      const nextActions = Array.isArray(data?.actions) && data.actions.length
        ? data.actions
        : (['view', 'create', 'edit', 'delete', 'approve', 'manage'] as RolePermissionAction[]);
      const nextRoles = Array.isArray(data?.roles) ? data.roles : [];
      setCatalog(nextCatalog);
      setActions(nextActions);
      setRoles(nextRoles);
      const nextDrafts: Partial<Record<RoleKey, RolePermissionMatrix>> = {};
      for (const r of nextRoles) {
        nextDrafts[r.role] = cloneMatrix(r.matrix);
      }
      setDrafts(nextDrafts);
      setError('');
    },
    [],
  );

  const loadRolePermissions = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await api.getRolePermissions();
      applyPayload(data);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load role permissions.');
    } finally {
      setLoading(false);
    }
  }, [applyPayload]);

  useEffect(() => {
    let active = true;
    api
      .getRolePermissions()
      .then((data) => {
        if (!active) return;
        applyPayload(data);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Failed to load role permissions.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [applyPayload]);

  const orderedRoles = useMemo(() => {
    return ROLE_ORDER.map((key) => roles.find((r) => r.role === key)).filter(
      (item): item is RolePermissionConfig => Boolean(item),
    );
  }, [roles]);

  const activeConfig = useMemo(
    () => orderedRoles.find((r) => r.role === selectedRole) || orderedRoles[0] || null,
    [orderedRoles, selectedRole],
  );

  const activeMatrix = useMemo(
    () => (activeConfig ? drafts[activeConfig.role] || cloneMatrix(activeConfig.matrix) : {}),
    [activeConfig, drafts],
  );

  const isDirty = useMemo(() => {
    if (!activeConfig) return false;
    return !matricesEqual(activeMatrix, activeConfig.matrix, catalog);
  }, [activeConfig, activeMatrix, catalog]);

  const stats = useMemo(() => {
    let enabledActions = 0;
    let totalActions = 0;
    let enabledModules = 0;
    for (const mod of catalog) {
      totalActions += mod.actions.length;
      const entry = activeMatrix[mod.id] || {};
      let anyOn = false;
      for (const action of mod.actions) {
        if (entry[action]) {
          enabledActions += 1;
          anyOn = true;
        }
      }
      if (anyOn) enabledModules += 1;
    }
    return { enabledActions, totalActions, enabledModules, totalModules: catalog.length };
  }, [catalog, activeMatrix]);

  const updateCell = (mod: RolePermissionCatalogItem, action: RolePermissionAction, checked: boolean) => {
    if (!activeConfig) return;
    setDrafts((prev) => {
      const roleDraft = cloneMatrix(prev[activeConfig.role] || activeConfig.matrix);
      const entry = { ...(roleDraft[mod.id] || {}) };
      entry[action] = checked;

      if (checked && action !== 'view' && mod.actions.includes('view')) {
        entry.view = true;
      }
      if (!checked && action === 'view') {
        for (const a of mod.actions) {
          entry[a] = false;
        }
      }
      roleDraft[mod.id] = entry;
      return { ...prev, [activeConfig.role]: roleDraft };
    });
  };

  const toggleRow = (mod: RolePermissionCatalogItem) => {
    if (!activeConfig) return;
    const entry = activeMatrix[mod.id] || {};
    const allOn = mod.actions.every((a) => Boolean(entry[a]));
    setDrafts((prev) => {
      const roleDraft = cloneMatrix(prev[activeConfig.role] || activeConfig.matrix);
      const nextEntry: Partial<Record<RolePermissionAction, boolean>> = {};
      for (const a of mod.actions) {
        nextEntry[a] = !allOn;
      }
      roleDraft[mod.id] = nextEntry;
      return { ...prev, [activeConfig.role]: roleDraft };
    });
  };

  const handleBulk = (checked: boolean) => {
    if (!activeConfig) return;
    setDrafts((prev) => {
      const next: RolePermissionMatrix = {};
      for (const mod of catalog) {
        const entry: Partial<Record<RolePermissionAction, boolean>> = {};
        for (const action of mod.actions) {
          entry[action] = checked;
        }
        next[mod.id] = entry;
      }
      return { ...prev, [activeConfig.role]: next };
    });
  };

  const handleSave = async () => {
    if (!activeConfig || saving) return;
    setSaving(true);
    try {
      const res = await api.saveRolePermissions(activeConfig.role, {
        matrix: activeMatrix,
        overwriteCustom,
      });
      applyPayload(res);
      setOverwriteCustom(false);
      window.dispatchEvent(new Event('hrms_employees_updated'));
      showToast({
        type: 'success',
        title: `${activeConfig.label} Permissions Saved`,
        message:
          res?.message ||
          `Default permissions updated for ${activeConfig.label} and synced across Web & Mobile.`,
      });
    } catch (err: unknown) {
      showToast({
        type: 'error',
        title: 'Save Failed',
        message: err instanceof Error ? err.message : 'Could not save role permissions.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmReset = async () => {
    if (!activeConfig) return;
    setResetting(true);
    try {
      const res = await api.resetRolePermissions(activeConfig.role, { overwriteCustom });
      applyPayload(res);
      setOverwriteCustom(false);
      setConfirmResetOpen(false);
      window.dispatchEvent(new Event('hrms_employees_updated'));
      showToast({
        type: 'success',
        title: `${activeConfig.label} Reset`,
        message: res?.message || `${activeConfig.label} reverted to system default permissions.`,
      });
    } catch (err: unknown) {
      showToast({
        type: 'error',
        title: 'Reset Failed',
        message: err instanceof Error ? err.message : 'Could not reset role permissions.',
      });
    } finally {
      setResetting(false);
    }
  };

  if (loading) {
    return (
      <div className="bg-white rounded-3xl p-6 sm:p-7 border border-slate-200/90 shadow-xs space-y-5">
        <div className="animate-pulse space-y-4">
          <div className="h-5 w-56 bg-slate-200 rounded-lg" />
          <div className="h-3.5 w-80 bg-slate-100 rounded" />
          <div className="flex gap-2">
            {ROLE_ORDER.map((r) => (
              <div key={r} className="h-12 w-32 bg-slate-100 rounded-2xl" />
            ))}
          </div>
          <div className="space-y-2.5 pt-2">
            {Array.from({ length: 8 }).map((_, idx) => (
              <div key={idx} className="h-11 w-full bg-slate-100 rounded-xl" />
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="bg-white rounded-3xl p-6 sm:p-7 border border-rose-200 shadow-xs space-y-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center shrink-0">
            <AlertCircle className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-slate-900">Could not load Role &amp; Permissions</h3>
            <p className="text-xs text-rose-700 mt-0.5">{error}</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void loadRolePermissions()}
          className="px-4 py-2 rounded-xl bg-[#086B43] hover:bg-[#065736] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Retry</span>
        </button>
      </div>
    );
  }

  return (
    <div className="bg-white rounded-3xl p-5 sm:p-7 border border-slate-200/90 shadow-xs space-y-5 animate-in fade-in duration-200">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
        <div>
          <h3 className="text-base font-black text-slate-900 flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-[#086B43]" />
            <span>Role &amp; Permissions</span>
          </h3>
          <p className="text-xs text-slate-500 mt-0.5 max-w-2xl">
            Configure default module-wise permissions for each role. Changes apply automatically to new hires, role
            changes, and existing users assigned to that role across Web and Mobile.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void loadRolePermissions()}
          disabled={saving || resetting}
          className="self-start px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Refresh</span>
        </button>
      </div>

      {/* Role Selection Tabs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
        {orderedRoles.map((roleItem) => {
          const active = roleItem.role === activeConfig?.role;
          const roleDirty = !matricesEqual(
            drafts[roleItem.role] || roleItem.matrix,
            roleItem.matrix,
            catalog,
          );
          return (
            <button
              key={roleItem.role}
              type="button"
              onClick={() => setSelectedRole(roleItem.role)}
              className={`p-3 rounded-2xl border text-left transition cursor-pointer ${
                active
                  ? 'bg-[#E8F5EC] border-[#086B43] shadow-xs'
                  : 'bg-white border-slate-200 hover:border-emerald-300 hover:bg-slate-50/70'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className={`text-xs font-bold ${active ? 'text-[#065C32]' : 'text-slate-900'}`}>
                  {roleItem.label}
                </span>
                <span
                  className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                    roleDirty
                      ? 'bg-amber-100 text-amber-800'
                      : roleItem.isCustomized
                        ? 'bg-emerald-600 text-white'
                        : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  {roleDirty ? 'Unsaved' : roleItem.isCustomized ? 'Custom' : 'Default'}
                </span>
              </div>
              <div className="mt-1.5 flex items-center gap-1.5 text-[11px] text-slate-500">
                <Users className="w-3 h-3 shrink-0" />
                <span>
                  {roleItem.userCount} active user{roleItem.userCount === 1 ? '' : 's'}
                </span>
              </div>
            </button>
          );
        })}
      </div>

      {activeConfig && (
        <>
          {/* Active Role Summary + Bulk Toolbar */}
          <div className="p-4 rounded-2xl bg-[#F5FAF7] border border-[#DCE5E1] flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h4 className="text-sm font-bold text-[#0F2A1D]">{activeConfig.label} Role Defaults</h4>
                <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-white border border-[#CFEAD8] text-[#065C32]">
                  {stats.enabledModules} / {stats.totalModules} modules · {stats.enabledActions} / {stats.totalActions} permissions
                </span>
              </div>
              <p className="text-xs text-[#526D5F] mt-0.5">{activeConfig.description}</p>
              {activeConfig.customOverrideCount > 0 && (
                <p className="text-[11px] text-amber-800 mt-1">
                  {activeConfig.customOverrideCount} user{activeConfig.customOverrideCount === 1 ? ' has' : 's have'} manual
                  custom overrides. By default they are preserved when you save.
                </p>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => handleBulk(true)}
                className="h-9 px-3 rounded-xl border border-[#CFEAD8] bg-white hover:bg-[#E8F5EC] text-[#065C32] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <CheckSquare className="w-3.5 h-3.5" />
                <span>Select All</span>
              </button>
              <button
                type="button"
                onClick={() => handleBulk(false)}
                className="h-9 px-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Square className="w-3.5 h-3.5" />
                <span>Deselect All</span>
              </button>
              <button
                type="button"
                disabled={resetting || saving}
                onClick={() => setConfirmResetOpen(true)}
                className="h-9 px-3 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset</span>
              </button>
            </div>
          </div>

          {/* Module-Wise Permission Matrix */}
          <div className="rounded-2xl border border-[#E2EAE5] overflow-hidden">
            <div className="overflow-x-auto [scrollbar-width:thin]">
              <table className="w-full min-w-[780px] text-left border-collapse">
                <thead>
                  <tr className="bg-[#E5F5EB] border-b border-[#CFEAD8] text-[11px] font-bold text-[#0F2A1D] uppercase tracking-wider">
                    <th className="py-3 px-4 w-[260px]">Module</th>
                    {actions.map((action) => (
                      <th key={action} className="py-3 px-2.5 text-center whitespace-nowrap">
                        {ACTION_LABELS[action]}
                      </th>
                    ))}
                    <th className="py-3 px-3 text-center whitespace-nowrap">Row</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EEF2F0]">
                  {catalog.map((mod) => {
                    const entry = activeMatrix[mod.id] || {};
                    const allRowOn = mod.actions.every((a) => Boolean(entry[a]));
                    return (
                      <tr key={mod.id} className="hover:bg-[#F8FCFA] transition-colors">
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-bold text-slate-900">{mod.label}</span>
                            <span className="text-[9px] font-semibold uppercase tracking-wide px-1.5 py-0.5 rounded bg-slate-100 text-slate-500">
                              {mod.category}
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-500 mt-0.5">{mod.description}</p>
                        </td>

                        {actions.map((action) => {
                          const supported = mod.actions.includes(action);
                          if (!supported) {
                            return (
                              <td key={action} className="py-3 px-2.5 text-center text-slate-300 text-xs select-none">
                                —
                              </td>
                            );
                          }
                          const checked = Boolean(entry[action]);
                          return (
                            <td key={action} className="py-3 px-2.5 text-center">
                              <button
                                type="button"
                                role="checkbox"
                                aria-checked={checked}
                                aria-label={`${mod.label} ${ACTION_LABELS[action]}`}
                                onClick={() => updateCell(mod, action, !checked)}
                                className={`w-6 h-6 mx-auto rounded-lg border flex items-center justify-center transition cursor-pointer ${
                                  checked
                                    ? 'bg-[#086B43] border-[#086B43] text-white shadow-2xs'
                                    : 'bg-white border-slate-300 text-transparent hover:border-[#086B43]'
                                }`}
                              >
                                <Check className="w-3.5 h-3.5 stroke-[3]" />
                              </button>
                            </td>
                          );
                        })}

                        <td className="py-3 px-3 text-center">
                          <button
                            type="button"
                            onClick={() => toggleRow(mod)}
                            className={`px-2 py-1 rounded-lg text-[10px] font-bold border transition cursor-pointer ${
                              allRowOn
                                ? 'bg-slate-100 border-slate-200 text-slate-700 hover:bg-slate-200'
                                : 'bg-white border-[#CFEAD8] text-[#065C32] hover:bg-[#E8F5EC]'
                            }`}
                          >
                            {allRowOn ? 'Clear' : 'All'}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Footer Bar */}
          <div className="pt-2 flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-t border-slate-100">
            <label className="inline-flex items-center gap-2 text-xs text-slate-600 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={overwriteCustom}
                onChange={(e) => setOverwriteCustom(e.target.checked)}
                className="w-4 h-4 rounded accent-[#086B43] cursor-pointer"
              />
              <span>
                Also overwrite users with manual custom overrides
                {activeConfig.customOverrideCount > 0 ? ` (${activeConfig.customOverrideCount})` : ''}
              </span>
            </label>

            <div className="flex items-center gap-2.5 self-end sm:self-auto">
              {isDirty && (
                <span className="text-[11px] font-semibold text-amber-700">Unsaved changes</span>
              )}
              <button
                type="button"
                disabled={saving || resetting || !isDirty}
                onClick={() => void handleSave()}
                className="h-10 px-5 rounded-xl bg-[#086B43] hover:bg-[#065736] text-white text-xs font-bold inline-flex items-center gap-2 shadow-xs transition cursor-pointer disabled:opacity-50"
              >
                {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                <span>Save {activeConfig.label} Permissions</span>
              </button>
            </div>
          </div>
        </>
      )}

      <ConfirmDialog
        isOpen={confirmResetOpen}
        title={`Reset ${activeConfig?.label || ''} Permissions`}
        message={`Revert default permissions for the ${activeConfig?.label || ''} role back to system defaults?${overwriteCustom ? ' Manual custom overrides will also be cleared.' : ' Manual custom overrides will be preserved.'}`}
        confirmLabel="Reset to Default"
        variant="danger"
        busy={resetting}
        onCancel={() => setConfirmResetOpen(false)}
        onConfirm={handleConfirmReset}
      />
    </div>
  );
};
