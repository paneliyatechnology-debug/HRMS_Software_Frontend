'use client';

import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Globe2, Loader2, MapPin, RefreshCw, Users, X } from 'lucide-react';
import { api } from '../../lib/api';

type RoleScope = 'ALL_NON_ADMIN' | 'EMPLOYEE';

interface GlobalFeatureStatus {
  key: string;
  label: string;
  description: string;
  whereUsed: string;
  moduleId: string;
  perms: string[];
  enabledCount: number;
  totalCount: number;
  status: 'all_on' | 'all_off' | 'mixed';
}

interface GlobalAccessModalProps {
  isOpen: boolean;
  onClose: () => void;
  onUpdated: () => void;
  onToast: (toast: { title: string; message: string; type: 'success' | 'error' }) => void;
}

export const GlobalAccessModal: React.FC<GlobalAccessModalProps> = ({
  isOpen,
  onClose,
  onUpdated,
  onToast,
}) => {
  const [roleScope, setRoleScope] = useState<RoleScope>('ALL_NON_ADMIN');
  const [features, setFeatures] = useState<GlobalFeatureStatus[]>([]);
  const [totalEmployees, setTotalEmployees] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState(0);

  useEffect(() => {
    if (!isOpen) return;
    let active = true;
    api
      .getGlobalEmployeeAccess(roleScope)
      .then((res) => {
        if (!active) return;
        const list = Array.isArray(res?.features)
          ? res.features.filter((f: GlobalFeatureStatus) => f.key === 'selfie_face_punch')
          : [];
        setFeatures(list);
        setTotalEmployees(Number(res?.totalEmployees || 0));
        setError('');
      })
      .catch((err: unknown) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Could not load global access settings.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [isOpen, roleScope, reloadTick]);

  if (!isOpen) return null;

  const handleScopeChange = (next: RoleScope) => {
    if (next === roleScope || busyKey) return;
    setLoading(true);
    setError('');
    setRoleScope(next);
  };

  const handleRetry = () => {
    setLoading(true);
    setError('');
    setReloadTick((t) => t + 1);
  };

  const handleToggle = async (feat: GlobalFeatureStatus) => {
    if (busyKey) return;
    // If all ON -> turn OFF for everyone. If OFF or MIXED -> turn ON for everyone.
    const nextEnabled = feat.status !== 'all_on';
    setBusyKey(feat.key);
    try {
      const res = await api.updateGlobalEmployeeAccess({
        featureKey: feat.key,
        enabled: nextEnabled,
        roleScope,
      });
      if (Array.isArray(res?.features)) {
        setFeatures(res.features.filter((f: GlobalFeatureStatus) => f.key === 'selfie_face_punch'));
      }
      if (typeof res?.totalEmployees === 'number') setTotalEmployees(res.totalEmployees);
      onToast({
        title: nextEnabled ? 'Enabled for Everyone' : 'Disabled for Everyone',
        message:
          res?.message ||
          `${feat.label} ${nextEnabled ? 'enabled' : 'disabled'} across selected staff.`,
        type: 'success',
      });
      onUpdated();
    } catch (err: unknown) {
      onToast({
        title: 'Update Failed',
        message: err instanceof Error ? err.message : 'Could not update global access.',
        type: 'error',
      });
    } finally {
      setBusyKey(null);
    }
  };

  const modalContent = (
    <div
      className="fixed inset-0 z-[200] flex items-center justify-center bg-slate-900/15 p-3 sm:p-4 animate-in fade-in duration-150"
      onClick={onClose}
    >
      <div
        className="w-full max-w-3xl max-h-[88dvh] flex flex-col rounded-2xl bg-white border border-slate-200/80 shadow-2xl overflow-hidden animate-in zoom-in-95 duration-150"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between gap-3 bg-white shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-emerald-50 text-[#166534] border border-emerald-200 flex items-center justify-center shrink-0">
              <Globe2 className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-base font-bold text-[#0F172A] truncate">
                Global Employee Access
              </h3>
              <p className="text-xs text-[#52606D] truncate mt-0.5">
                One switch turns a feature ON or OFF for all staff — updates API &amp; UI live everywhere.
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

        {/* Scope Selector Bar */}
        <div className="px-5 py-3 border-b border-slate-100 bg-slate-50/70 flex flex-wrap items-center justify-between gap-2.5 shrink-0">
          <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1 gap-1">
            {[
              { id: 'ALL_NON_ADMIN' as const, label: 'All Staff (HR, Manager, Employee)' },
              { id: 'EMPLOYEE' as const, label: 'Employees Only' },
            ].map((opt) => {
              const active = roleScope === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  disabled={Boolean(busyKey)}
                  onClick={() => handleScopeChange(opt.id)}
                  style={active ? { backgroundColor: '#166534', color: '#ffffff' } : undefined}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer disabled:opacity-50 ${
                    active
                      ? 'bg-[#166534] text-white shadow-xs'
                      : 'text-[#4C655A] hover:bg-[#E8F5EC]'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#166534] bg-white border border-slate-200 rounded-full px-3 py-1">
            <Users className="w-3.5 h-3.5" />
            <span>
              {totalEmployees} active {roleScope === 'EMPLOYEE' ? 'employee' : 'staff member'}
              {totalEmployees === 1 ? '' : 's'}
            </span>
          </span>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-3 [scrollbar-width:thin]">
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 px-3.5 py-2.5 text-xs text-emerald-950">
            <strong>How it works:</strong> Toggle any switch below to apply immediately to everyone in{' '}
            <strong>{roleScope === 'EMPLOYEE' ? 'Employees Only' : 'All Staff'}</strong>. If a card shows{' '}
            <span className="font-semibold text-amber-800">MIXED</span>, some users currently have it ON and
            others OFF — clicking it enables it for everyone. For one-person exceptions, use the{' '}
            <strong>Key icon</strong> on that employee row.
          </div>

          {error && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700">
              <span>{error}</span>
              <button
                type="button"
                onClick={handleRetry}
                className="inline-flex items-center gap-1 rounded-lg border border-rose-300 bg-white px-2.5 py-1 font-semibold hover:bg-rose-100 cursor-pointer"
              >
                <RefreshCw className="w-3 h-3" />
                Retry
              </button>
            </div>
          )}

          {loading && features.length === 0 && !error && (
            <div className="grid grid-cols-1 gap-2.5">
              {Array.from({ length: 5 }).map((_, i) => (
                <div key={i} className="h-20 rounded-xl bg-[#F0F7F2] animate-pulse" />
              ))}
            </div>
          )}

          {features.length > 0 && (
            <div className="space-y-2.5">
              {features.map((feat) => {
                const isBusy = busyKey === feat.key;
                const isAllOn = feat.status === 'all_on';
                const isMixed = feat.status === 'mixed';
                const badgeClass = isAllOn
                  ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
                  : isMixed
                    ? 'bg-amber-100 text-amber-800 border-amber-200'
                    : 'bg-slate-100 text-slate-600 border-slate-200';
                const badgeText = isAllOn
                  ? `ON · ${feat.enabledCount}/${feat.totalCount}`
                  : isMixed
                    ? `MIXED · ${feat.enabledCount}/${feat.totalCount}`
                    : `OFF · ${feat.enabledCount}/${feat.totalCount}`;

                return (
                  <div
                    key={feat.key}
                    className={`flex items-center justify-between gap-4 rounded-xl border p-4 transition ${
                      isAllOn
                        ? 'border-emerald-200 bg-emerald-50/50'
                        : isMixed
                          ? 'border-amber-200 bg-amber-50/40'
                          : 'border-slate-200 bg-white'
                    }`}
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-bold text-[#0F172A]">{feat.label}</span>
                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${badgeClass}`}>
                          {badgeText}
                        </span>
                      </div>
                      <p className="text-xs text-[#4C5C54] leading-snug">{feat.description}</p>
                      <p className="inline-flex items-center gap-1 text-[11px] font-medium text-[#0A4D33]/85">
                        <MapPin className="w-3 h-3 shrink-0" />
                        <span>Controls: {feat.whereUsed}</span>
                      </p>
                    </div>

                    <button
                      type="button"
                      role="switch"
                      aria-checked={isAllOn}
                      aria-label={`Toggle ${feat.label} globally`}
                      disabled={Boolean(busyKey) || totalEmployees === 0}
                      onClick={() => void handleToggle(feat)}
                      style={{
                        width: 48,
                        height: 26,
                        backgroundColor: isAllOn ? '#166534' : isMixed ? '#f59e0b' : '#e2e8f0',
                        borderColor: isAllOn ? '#166534' : isMixed ? '#d97706' : '#cbd5e1',
                      }}
                      className="relative inline-flex shrink-0 items-center rounded-full border transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {isBusy ? (
                        <Loader2 className="w-4 h-4 animate-spin text-white mx-auto" />
                      ) : (
                        <span
                          style={{
                            transform: isAllOn
                              ? 'translateX(23px)'
                              : isMixed
                                ? 'translateX(13px)'
                                : 'translateX(3px)',
                          }}
                          className="inline-block h-5 w-5 rounded-full bg-white shadow-sm transition-transform"
                        />
                      )}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-slate-100 bg-slate-50/80 flex items-center justify-between gap-2 shrink-0">
          <span className="text-[11px] text-[#52606D]">
            Changes apply immediately via API + real-time sync (no Save button needed).
          </span>
          <button
            type="button"
            onClick={onClose}
            style={{ backgroundColor: '#166534', color: '#ffffff' }}
            className="px-4 py-1.5 rounded-lg bg-[#166534] hover:bg-[#14532D] text-white text-xs font-semibold transition cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modalContent, document.body) : modalContent;
};
