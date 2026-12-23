'use client';

import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  Check,
  CreditCard,
  Crown,
  Loader2,
  Lock,
  LogOut,
  RefreshCw,
  UserRound,
  X,
} from 'lucide-react';
import { api } from '../../lib/api';
import { useAuth } from '../../context/AuthContext';
import { useSocket } from '../../context/SocketContext';
import { useModalOverlay } from '../../lib/useModalOverlay';

interface UpgradePlanModalProps {
  isOpen: boolean;
  onClose: () => void;
  companyId?: string;
  onPlanUpdated?: () => void;
  mandatory?: boolean;
  expired?: boolean;
  onLogout?: () => void;
}

type RazorpayPaymentResponse = {
  razorpay_payment_id: string;
  razorpay_order_id: string;
  razorpay_signature: string;
};

type RazorpayFailedResponse = {
  error?: { description?: string };
};

type RazorpayInstance = {
  on: (event: string, handler: (resp: RazorpayFailedResponse) => void) => void;
  open: () => void;
};

type RazorpayWindow = Window & {
  Razorpay?: new (options: Record<string, unknown>) => RazorpayInstance;
};

// Helper to dynamically load Razorpay Checkout script
const loadRazorpayScript = (): Promise<boolean> => {
  return new Promise((resolve) => {
    if (typeof window === 'undefined') return resolve(false);
    if ((window as RazorpayWindow).Razorpay) return resolve(true);

    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    script.onload = () => resolve(true);
    script.onerror = () => {
      console.warn('Failed to load official Razorpay Checkout SDK');
      resolve(false);
    };
    document.body.appendChild(script);
  });
};

const PLAN_FEATURE_LABELS: Record<string, string> = {
  face_clock: 'Face Clock Kiosk',
  face_selfie: 'Selfie Face Verification',
  payroll: 'Payroll & Payslips',
  geofence: 'Office Geofence',
  recruitment: 'Recruitment & Hiring',
  ai_assistant: 'AI Assistant',
};

const PLAN_FEATURE_ICONS: Record<string, string> = {
  face_clock: '/plan-ui/icons/face-clock.svg',
  face_selfie: '/plan-ui/icons/verification.svg',
  payroll: '/plan-ui/icons/payroll.svg',
  geofence: '/plan-ui/icons/geofence.svg',
  recruitment: '/plan-ui/icons/recruitment.svg',
  ai_assistant: '/plan-ui/icons/ai-assistant.svg',
};

type LivePlan = {
  id: string;
  name: string;
  price: number;
  durationMonths: number;
  description?: string | null;
  features?: string[];
};

const RazorpayBrandMark: React.FC = () => (
  <span className="inline-flex items-center gap-1.5" aria-label="Razorpay">
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <path d="M14.5 2L5 22h4.2l9.5-20h-4.2z" fill="#3395FF" />
      <path d="M10.8 11.2L5.7 22H10l5.1-10.8h-4.3z" fill="#072654" />
    </svg>
    <span className="text-[14px] font-extrabold italic tracking-tight text-[#072654]">
      Razorpay
    </span>
  </span>
);

export const UpgradePlanModal: React.FC<UpgradePlanModalProps> = ({
  isOpen,
  onClose,
  onPlanUpdated,
  mandatory = false,
  expired = false,
  onLogout,
}) => {
  const { user } = useAuth();
  const { showToast } = useSocket();
  const [upgradingPlanId, setUpgradingPlanId] = useState<string | null>(null);
  const [backendPlans, setBackendPlans] = useState<LivePlan[]>([]);
  const [selectedPlanId, setSelectedPlanId] = useState<string>('');
  const [loadingPlans, setLoadingPlans] = useState(false);
  const [plansError, setPlansError] = useState('');
  const [activePlanId, setActivePlanId] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const checkoutLockRef = useRef(false);

  const retryLoadPlans = useCallback(() => {
    setLoadingPlans(true);
    setPlansError('');
    setReloadKey((k) => k + 1);
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    let isMounted = true;

    Promise.allSettled([
      api.getCompanyPremium(),
      api.getPremiumPlans(),
    ]).then(([statusRes, plansRes]) => {
      if (!isMounted) return;
      let currentActiveId = '';
      if (statusRes.status === 'fulfilled' && statusRes.value) {
        const status = statusRes.value?.data || statusRes.value;
        currentActiveId = String(
          status?.order?.status === 'Active' ? status.order.planId || '' : '',
        );
        setActivePlanId(currentActiveId);
      }

      if (plansRes.status === 'fulfilled' && plansRes.value) {
        const list: LivePlan[] = Array.isArray(plansRes.value)
          ? plansRes.value
          : plansRes.value?.data || [];
        setBackendPlans(list);
        setPlansError('');
        setSelectedPlanId((prev) => {
          if (prev && list.some((p) => p.id === prev)) return prev;
          if (currentActiveId && list.some((p) => p.id === currentActiveId)) return currentActiveId;
          return list[0]?.id || '';
        });
      } else if (plansRes.status === 'rejected') {
        const err = plansRes.reason;
        setPlansError(err instanceof Error ? err.message : 'Plans could not be loaded.');
      }
      setLoadingPlans(false);
    });

    return () => {
      isMounted = false;
    };
  }, [isOpen, reloadKey]);

  useModalOverlay({ isOpen, onClose: mandatory ? undefined : onClose, closeOnEscape: !mandatory });

  if (!isOpen) return null;

  const releaseCheckoutLock = () => {
    checkoutLockRef.current = false;
    setUpgradingPlanId(null);
  };

  const handleSelectPlan = async (plan: LivePlan) => {
    if (checkoutLockRef.current || upgradingPlanId) return;

    if (plan.id === activePlanId) {
      showToast({
        type: 'info',
        title: 'Already Subscribed',
        message: `${plan.name} is already active for this company.`,
      });
      return;
    }

    checkoutLockRef.current = true;
    setUpgradingPlanId(plan.id);

    try {
      const checkoutRes = await api.startPlanCheckout({ planId: plan.id });
      const cData = checkoutRes?.data || checkoutRes;
      const orderId = String(cData?.orderId || cData?.razorpayOrderId || '');
      const amountPaise = Number(cData?.amount);
      const keyVal = String(cData?.keyId || '');
      if (!orderId || !keyVal || !Number.isFinite(amountPaise)) {
        throw new Error('Razorpay order was not created.');
      }

      const isLoaded = await loadRazorpayScript();
      const RazorpayCtor = (window as RazorpayWindow).Razorpay;
      if (!isLoaded || !RazorpayCtor) {
        throw new Error('Razorpay payment gateway script could not be loaded in browser');
      }

      // Launch official Razorpay Checkout modal
      const options = {
        key: keyVal,
        amount: amountPaise,
        currency: 'INR',
        name: user?.companyName || 'MyOwn HRMS',
        description: `${plan.name} · ${plan.durationMonths} month${plan.durationMonths === 1 ? '' : 's'}`,
        image: 'https://cdn-icons-png.flaticon.com/512/9442/9442657.png',
        order_id: orderId,
        handler: async function (response: RazorpayPaymentResponse) {
          try {
            await api.verifyPlanPayment({
              razorpayOrderId: response.razorpay_order_id,
              razorpayPaymentId: response.razorpay_payment_id,
              razorpaySignature: response.razorpay_signature,
            });
            showToast({
              type: 'success',
              title: 'Payment Successful',
              message: `${plan.name} is now active.`,
            });
            releaseCheckoutLock();
            onPlanUpdated?.();
            onClose();
          } catch (verErr: unknown) {
            showToast({
              type: 'error',
              title: 'Verification Warning',
              message: verErr instanceof Error ? verErr.message : 'Signature mismatch.',
            });
            releaseCheckoutLock();
          }
        },
        prefill: {
          name: `${user?.firstName || ''} ${user?.lastName || ''}`.trim() || 'Company Administrator',
          email: user?.email || '',
          contact: user?.phone || '',
        },
        notes: {
          planId: plan.id,
          planName: plan.name,
        },
        theme: {
          color: '#0A4D33',
        },
        modal: {
          ondismiss: function () {
            releaseCheckoutLock();
            showToast({
              type: 'info',
              title: 'Payment Cancelled',
              message: 'Razorpay checkout was dismissed without payment.',
            });
          },
        },
      };

      const rzpInstance = new RazorpayCtor(options);
      rzpInstance.on('payment.failed', function (resp: RazorpayFailedResponse) {
        releaseCheckoutLock();
        showToast({
          type: 'error',
          title: 'Payment Failed',
          message: resp.error?.description || 'Transaction declined by bank/gateway.',
        });
      });
      rzpInstance.open();
    } catch (err: unknown) {
      console.error('Razorpay Checkout initialization failed:', err);
      showToast({
        type: 'error',
        title: 'Payment Gateway Notice',
        message:
          err instanceof Error
            ? err.message
            : 'Could not connect to payment gateway. Please check your internet connection.',
      });
      releaseCheckoutLock();
    }
  };

  if (mandatory) {
    const selectedPlan =
      backendPlans.find((p) => p.id === selectedPlanId) || backendPlans[0] || null;
    const selectedIndex = selectedPlan
      ? backendPlans.findIndex((p) => p.id === selectedPlan.id)
      : 0;
    const months = selectedPlan ? Number(selectedPlan.durationMonths) || 1 : 0;
    const price = selectedPlan ? Number(selectedPlan.price) || 0 : 0;
    const isCurrent = Boolean(selectedPlan && selectedPlan.id === activePlanId);
    const isUpgradingThis = Boolean(selectedPlan && upgradingPlanId === selectedPlan.id);
    const isAnyUpgrading = Boolean(upgradingPlanId);
    const features = Array.isArray(selectedPlan?.features) ? selectedPlan.features : [];
    const dotCount = backendPlans.length > 1 ? Math.min(backendPlans.length, 5) : 3;

    return (
      <div className="fixed inset-0 z-[100] flex flex-col overflow-x-hidden overflow-y-auto bg-[#F5FAF7] text-[#0F172A]">
        {/* Decorative flowing mint waves (CSS/SVG background accents) */}
        <div className="pointer-events-none fixed inset-0 overflow-hidden" aria-hidden="true">
          <svg
            className="absolute -left-24 top-0 h-[420px] w-[760px] max-w-none opacity-85"
            viewBox="0 0 760 420"
            fill="none"
          >
            <path
              d="M0 0H760C620 48 510 156 365 205C220 254 115 245 0 385V0Z"
              fill="url(#planWaveTopLeft)"
            />
            <defs>
              <linearGradient id="planWaveTopLeft" x1="0" y1="0" x2="620" y2="310" gradientUnits="userSpaceOnUse">
                <stop stopColor="#65D08A" stopOpacity="0.48" />
                <stop offset="0.55" stopColor="#BCEACE" stopOpacity="0.28" />
                <stop offset="1" stopColor="#F5FAF7" stopOpacity="0" />
              </linearGradient>
            </defs>
          </svg>
          <svg
            className="absolute -right-24 top-8 h-[420px] w-[720px] max-w-none opacity-80"
            viewBox="0 0 720 420"
            fill="none"
          >
            <path
              d="M720 0H120C275 56 380 148 515 215C610 262 675 290 720 355V0Z"
              fill="url(#planWaveTopRight)"
            />
            <defs>
              <linearGradient id="planWaveTopRight" x1="720" y1="20" x2="180" y2="320" gradientUnits="userSpaceOnUse">
                <stop stopColor="#77D49A" stopOpacity="0.42" />
                <stop offset="0.6" stopColor="#CBEED7" stopOpacity="0.24" />
                <stop offset="1" stopColor="#F5FAF7" stopOpacity="0" />
              </linearGradient>
            </defs>
          </svg>
          <svg
            className="absolute -bottom-8 -right-12 h-[340px] w-[720px] max-w-none opacity-90"
            viewBox="0 0 720 340"
            fill="none"
          >
            <path
              d="M720 340H80C240 278 395 268 545 186C635 136 680 78 720 0V340Z"
              fill="url(#planWaveBottomRight)"
            />
            <path
              d="M720 340H295C420 296 545 256 720 145V340Z"
              fill="url(#planWaveBottomRightDeep)"
            />
            <defs>
              <linearGradient id="planWaveBottomRight" x1="720" y1="340" x2="220" y2="90" gradientUnits="userSpaceOnUse">
                <stop stopColor="#26A95F" stopOpacity="0.46" />
                <stop offset="0.6" stopColor="#94DEB0" stopOpacity="0.26" />
                <stop offset="1" stopColor="#F5FAF7" stopOpacity="0" />
              </linearGradient>
              <linearGradient id="planWaveBottomRightDeep" x1="720" y1="340" x2="360" y2="160" gradientUnits="userSpaceOnUse">
                <stop stopColor="#0E8B46" stopOpacity="0.45" />
                <stop offset="1" stopColor="#5CCB89" stopOpacity="0" />
              </linearGradient>
            </defs>
          </svg>
          <svg
            className="absolute -bottom-12 -left-16 h-[240px] w-[520px] max-w-none opacity-75"
            viewBox="0 0 520 240"
            fill="none"
          >
            <path
              d="M0 240H480C340 218 220 162 118 92C68 58 28 28 0 0V240Z"
              fill="url(#planWaveBottomLeft)"
            />
            <defs>
              <linearGradient id="planWaveBottomLeft" x1="0" y1="240" x2="400" y2="70" gradientUnits="userSpaceOnUse">
                <stop stopColor="#86DCAA" stopOpacity="0.35" />
                <stop offset="1" stopColor="#F5FAF7" stopOpacity="0" />
              </linearGradient>
            </defs>
          </svg>
        </div>

        {/* Full-width top header */}
        <header className="relative z-20 w-full border-b border-[#E2EFE7] bg-white/95 backdrop-blur-sm">
          <div className="mx-auto flex w-full max-w-[1440px] items-center justify-between gap-3 px-4 py-3 sm:px-8 sm:py-3.5">
            <div className="flex min-w-0 items-center gap-3">
              <img
                src="/logo.png"
                alt="MyOwn HRMS logo"
                className="h-9 w-9 shrink-0 object-contain sm:h-10 sm:w-10"
              />
              <div className="min-w-0">
                <img
                  src="/brand-name.png"
                  alt="MyOwn HRMS"
                  className="h-[18px] w-auto object-contain object-left sm:h-[21px]"
                />
                <p className="mt-0.5 truncate text-[11px] font-medium text-[#4F6359] sm:text-xs">
                  Enterprise Workforce Management
                </p>
              </div>
            </div>

            {onLogout && (
              <button
                type="button"
                onClick={onLogout}
                className="inline-flex shrink-0 items-center gap-2 rounded-full border border-[#0A4D33]/45 bg-white px-4 py-2 text-xs font-semibold text-[#0A4D33] transition-colors hover:border-[#0A4D33] hover:bg-[#E8F5EC] sm:px-5 sm:text-sm cursor-pointer"
              >
                <UserRound className="h-4 w-4 sm:hidden" />
                <LogOut className="hidden h-4 w-4 sm:block" />
                <span>Logout</span>
              </button>
            )}
          </div>
        </header>

        {/* Centered subscription card */}
        <main className="relative z-10 flex flex-1 items-center justify-center px-3 py-5 sm:px-6 sm:py-7 lg:px-8">
          <div className="flex w-full max-w-[1280px] flex-col overflow-hidden rounded-[28px] border border-[#DCEEE2] bg-white shadow-[0_24px_70px_-24px_rgba(10,77,51,0.22)] md:flex-row">
            {/* Left Section (30%) */}
            <aside className="relative flex flex-col items-center justify-center bg-gradient-to-b from-[#E8F5EC] via-[#EEF9F2] to-[#F4FBF6] px-6 py-7 text-center md:w-[34%] md:px-6 md:py-8 lg:w-[30%] lg:px-7 lg:py-10">
              <div
                className="pointer-events-none absolute left-1/2 top-1/3 h-48 w-48 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#C9EDD5]/55 blur-2xl"
                aria-hidden="true"
              />
              <img
                src="/plan-ui/hrms-illustration.png"
                alt="MyOwn HRMS dashboard illustration"
                className="relative z-10 h-auto w-44 max-w-[260px] select-none object-contain sm:w-52 md:w-full"
                style={{
                  maskImage: 'radial-gradient(ellipse 92% 90% at 50% 50%, black 66%, transparent 100%)',
                  WebkitMaskImage: 'radial-gradient(ellipse 92% 90% at 50% 50%, black 66%, transparent 100%)',
                }}
              />
              <h2 className="relative z-10 mt-5 text-[22px] font-extrabold leading-tight tracking-tight text-[#0A4D33] md:text-[21px] lg:mt-6 lg:text-[24px]">
                Unlock Full HRMS
                <br className="hidden md:block" /> Features
              </h2>
              <p className="relative z-10 mt-2.5 max-w-[240px] text-xs leading-relaxed text-[#4C655A] sm:text-sm">
                Purchase a plan to continue using your company workspace with all premium features.
              </p>
              <div className="relative z-10 mt-6 flex items-center justify-center gap-2 lg:mt-7">
                {Array.from({ length: dotCount }).map((_, idx) => {
                  const isActiveDot =
                    backendPlans.length > 1 ? idx === selectedIndex % dotCount : idx === 0;
                  const targetPlan = backendPlans.length > 1 ? backendPlans[idx] : undefined;
                  return (
                    <button
                      key={idx}
                      type="button"
                      disabled={!targetPlan || isAnyUpgrading}
                      onClick={() => targetPlan && setSelectedPlanId(targetPlan.id)}
                      aria-label={targetPlan ? `Select ${targetPlan.name}` : `Slide ${idx + 1}`}
                      className={`h-2 rounded-full transition-all ${
                        isActiveDot ? 'w-2.5 bg-[#0A4D33]' : 'w-2 bg-[#CFE3D6]'
                      } ${targetPlan ? 'cursor-pointer hover:bg-[#065C32]/70' : 'cursor-default'}`}
                    />
                  );
                })}
              </div>
            </aside>

            {/* Right Section (70%) */}
            <section className="flex min-w-0 flex-1 flex-col justify-between bg-white md:w-[66%] lg:w-[70%]">
              <div className="flex flex-1 flex-col justify-center px-5 py-6 sm:px-8 sm:py-8 lg:px-12 lg:py-9">
                {/* Plan required badge */}
                <span className="inline-flex w-fit items-center gap-1.5 rounded-full bg-[#0A4D33] px-3.5 py-1.5 text-[11px] font-bold uppercase tracking-wider text-white shadow-xs">
                  <Crown className="h-3.5 w-3.5 fill-current" />
                  <span>{expired ? 'Plan Expired' : 'Plan Required'}</span>
                </span>

                {/* Main heading & description */}
                <h1 className="mt-3.5 text-2xl font-extrabold leading-tight tracking-tight text-[#0F172A] sm:text-[30px] lg:text-[34px]">
                  {expired ? 'Your company plan has expired' : 'Purchase a plan to continue'}
                </h1>
                <p className="mt-2 max-w-2xl text-sm leading-relaxed text-[#52606D] sm:text-[15px]">
                  Select and purchase a plan below to unlock your company workspace. You can only
                  logout until a plan is active.
                </p>

                {/* Error state */}
                {plansError && (
                  <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3.5 text-sm text-rose-700">
                    <span>{plansError}</span>
                    <button
                      type="button"
                      onClick={retryLoadPlans}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-rose-300 bg-white px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100 cursor-pointer"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      Retry
                    </button>
                  </div>
                )}

                {/* Loading skeleton */}
                {loadingPlans && backendPlans.length === 0 && !plansError && (
                  <div className="mt-6 space-y-5" aria-label="Loading subscription plans">
                    <div className="h-28 animate-pulse rounded-2xl border border-[#DCEEE2] bg-[#E8F5EC]/70" />
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      {Array.from({ length: 6 }).map((_, i) => (
                        <div key={i} className="h-11 animate-pulse rounded-xl bg-[#F0F7F2]" />
                      ))}
                    </div>
                    <div className="h-14 animate-pulse rounded-2xl bg-[#065C32]/15" />
                  </div>
                )}

                {/* Empty state */}
                {!loadingPlans && !plansError && backendPlans.length === 0 && (
                  <div className="mt-6 rounded-2xl border border-[#DCEEE2] bg-[#F5FAF7] px-6 py-10 text-center">
                    <p className="text-sm font-medium text-[#4C655A]">
                      No active plans yet. A super admin can add one from Settings.
                    </p>
                  </div>
                )}

                {/* Dynamic plan selector when multiple plans are returned */}
                {backendPlans.length > 1 && (
                  <div className="mt-5 flex flex-wrap gap-2" role="tablist" aria-label="Available plans">
                    {backendPlans.map((plan) => {
                      const isSelected = selectedPlan?.id === plan.id;
                      const isActive = plan.id === activePlanId;
                      return (
                        <button
                          key={plan.id}
                          type="button"
                          role="tab"
                          aria-selected={isSelected}
                          disabled={isAnyUpgrading}
                          onClick={() => setSelectedPlanId(plan.id)}
                          className={`inline-flex items-center gap-2 rounded-full border px-4 py-1.5 text-xs font-bold transition-all sm:text-sm cursor-pointer disabled:cursor-not-allowed disabled:opacity-60 ${
                            isSelected
                              ? 'border-[#0A4D33] bg-[#0A4D33] text-white shadow-xs'
                              : 'border-[#CBE4D3] bg-[#F5FAF7] text-[#0A4D33] hover:bg-[#E8F5EC]'
                          }`}
                        >
                          <span>{plan.name}</span>
                          <span className={isSelected ? 'text-[#D6F5DF]' : 'text-[#3B6B52]'}>
                            ₹{(Number(plan.price) || 0).toLocaleString('en-IN')}
                          </span>
                          {isActive && (
                            <span className="rounded-full bg-[#16A34A] px-1.5 py-0.5 text-[10px] font-bold uppercase text-white">
                              Active
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}

                {/* Active selected plan content */}
                {selectedPlan && (
                  <>
                    {/* Light green gradient pricing card */}
                    <div className="relative mt-5 overflow-hidden rounded-2xl border border-[#CBE8D4] bg-gradient-to-r from-[#EEF8F2] via-[#E5F5EA] to-[#C8E9D2] px-5 py-4 sm:px-7 sm:py-5">
                      <svg
                        className="pointer-events-none absolute -right-4 bottom-0 h-full w-64 opacity-70"
                        viewBox="0 0 260 120"
                        fill="none"
                        preserveAspectRatio="none"
                        aria-hidden="true"
                      >
                        <path
                          d="M40 120C105 92 150 38 260 14V120H40Z"
                          fill="#AEE0BE"
                          fillOpacity="0.4"
                        />
                        <path
                          d="M115 120C165 96 205 62 260 44V120H115Z"
                          fill="#8AD4A4"
                          fillOpacity="0.32"
                        />
                      </svg>
                      <div className="relative z-10 flex flex-wrap items-center justify-between gap-4">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-baseline gap-2.5">
                            <p className="text-4xl font-extrabold leading-none tracking-tight text-[#0A4D33] tabular-nums sm:text-[46px]">
                              ₹{price.toLocaleString('en-IN')}
                            </p>
                            {isCurrent && (
                              <span className="inline-flex items-center gap-1 rounded-full bg-[#16A34A] px-2.5 py-0.5 text-[11px] font-bold uppercase text-white">
                                <Check className="h-3 w-3 stroke-[3]" />
                                Active
                              </span>
                            )}
                          </div>
                          <p className="mt-1.5 text-sm font-medium text-[#365346]">
                            Valid for {months} month{months === 1 ? '' : 's'}
                          </p>
                        </div>

                        <div className="inline-flex shrink-0 items-center gap-2 rounded-full border border-[#B5DEC2] bg-white px-4 py-2 text-sm font-bold text-[#0A4D33] shadow-xs">
                          <img
                            src="/plan-ui/icons/calendar.svg"
                            alt=""
                            className="h-4 w-4 shrink-0"
                            aria-hidden="true"
                          />
                          <span>
                            {months} Month{months === 1 ? '' : 's'}
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Included Features 2-column grid */}
                    {features.length > 0 && (
                      <div className="mt-5">
                        <div className="flex items-center gap-3">
                          <h3 className="shrink-0 text-sm font-bold text-[#14231C]">
                            Included Features
                          </h3>
                          <span className="h-px flex-1 bg-[#E3EDE7]" />
                        </div>

                        <ul className="mt-2.5 grid grid-cols-1 gap-x-8 sm:grid-cols-2">
                          {features.map((featKey) => {
                            const iconSrc = PLAN_FEATURE_ICONS[featKey];
                            const label = PLAN_FEATURE_LABELS[featKey] || featKey;
                            return (
                              <li
                                key={featKey}
                                className="flex min-w-0 items-center justify-between gap-3 border-b border-[#EDF3EF] py-2.5"
                              >
                                <div className="flex min-w-0 items-center gap-3">
                                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#E8F5EC]">
                                    {iconSrc ? (
                                      <img
                                        src={iconSrc}
                                        alt=""
                                        className="h-[18px] w-[18px] object-contain"
                                        aria-hidden="true"
                                      />
                                    ) : (
                                      <Check className="h-4 w-4 text-[#0A4D33]" />
                                    )}
                                  </span>
                                  <span className="truncate text-sm font-semibold text-[#1E293B]">
                                    {label}
                                  </span>
                                </div>
                                <span
                                  className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#16A34A] text-white"
                                  aria-hidden="true"
                                >
                                  <Check className="h-3 w-3 stroke-[3]" />
                                </span>
                              </li>
                            );
                          })}
                        </ul>
                      </div>
                    )}

                    {/* Payment Button */}
                    <button
                      type="button"
                      disabled={isAnyUpgrading || isCurrent}
                      onClick={() => void handleSelectPlan(selectedPlan)}
                      className={`mt-6 flex w-full items-center justify-center gap-2.5 rounded-2xl px-6 py-3.5 text-base font-bold transition-all sm:py-4 sm:text-[17px] ${
                        isCurrent
                          ? 'cursor-not-allowed border border-[#DCEEE2] bg-[#F5FAF7] text-[#5C7066]'
                          : 'cursor-pointer bg-[#065C32] text-white shadow-[0_12px_26px_-10px_rgba(6,92,50,0.65)] hover:bg-[#0A4D33] active:scale-[0.995] disabled:cursor-not-allowed disabled:opacity-65'
                      }`}
                    >
                      {isUpgradingThis ? (
                        <>
                          <Loader2 className="h-5 w-5 animate-spin" />
                          <span>Opening Razorpay...</span>
                        </>
                      ) : isCurrent ? (
                        <span>Current plan</span>
                      ) : (
                        <>
                          <CreditCard className="h-5 w-5" />
                          <span>Pay ₹{price.toLocaleString('en-IN')}</span>
                        </>
                      )}
                    </button>
                  </>
                )}
              </div>

              {/* Footer bar */}
              <footer className="flex flex-wrap items-center justify-between gap-2.5 border-t border-[#E6EFE9] bg-[#FBFDFB] px-5 py-3.5 text-xs text-[#4C5C54] sm:px-8 sm:text-[13px] lg:px-12">
                <div className="flex items-center gap-2">
                  <Lock className="h-4 w-4 shrink-0 text-[#0A4D33]" />
                  <span>Secure Razorpay checkout · UPI, cards, and net banking</span>
                </div>
                <div className="inline-flex items-center gap-2 text-[#52606D]">
                  <span className="text-xs font-medium">Powered by</span>
                  <RazorpayBrandMark />
                </div>
              </footer>
            </section>
          </div>
        </main>
      </div>
    );
  }

  // Non-mandatory modal (used from SettingsModule) — preserved untouched in layout & behavior
  const planCols =
    backendPlans.length <= 1
      ? 'grid-cols-1'
      : backendPlans.length === 2
        ? 'grid-cols-1 sm:grid-cols-2'
        : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3';

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/15 backdrop-blur-xs p-3 sm:p-5"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex w-full max-w-3xl max-h-[90vh] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl"
      >
        <div className="flex items-start justify-between gap-3 border-b border-slate-100 px-5 py-4">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wide text-emerald-700">
              Razorpay test mode
            </p>
            <h2 className="mt-1 text-lg font-bold text-slate-900">Choose a plan</h2>
            <p className="mt-1 text-xs text-slate-500">
              Pay with UPI, cards, or net banking. The plan turns on after payment is confirmed.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-5">
          {plansError && (
            <p className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
              {plansError}
            </p>
          )}
          {!plansError && backendPlans.length === 0 && (
            <p className="py-10 text-center text-sm text-slate-500">
              No active plans yet. A super admin can add one from Settings.
            </p>
          )}
          <div className={`grid gap-4 ${planCols}`}>
            {backendPlans.map((plan) => {
              const isCurrent = plan.id === activePlanId;
              const isUpgradingThis = upgradingPlanId === plan.id;
              const isAnyUpgrading = Boolean(upgradingPlanId);
              const months = Number(plan.durationMonths) || 1;
              const price = Number(plan.price) || 0;
              return (
                <div
                  key={plan.id}
                  className={`flex min-w-0 flex-col rounded-2xl border p-5 ${
                    isCurrent ? 'border-emerald-300 bg-emerald-50/40' : 'border-slate-200 bg-white'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="truncate text-base font-bold text-slate-900">{plan.name}</h3>
                    {isCurrent && (
                      <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-600 px-2 py-0.5 text-[10px] font-bold uppercase text-white">
                        <Check className="h-3 w-3" />
                        Active
                      </span>
                    )}
                  </div>
                  <p className="mt-2 line-clamp-2 min-h-10 text-sm text-slate-500">
                    {plan.description || 'Company plan'}
                  </p>
                  <div className="mt-4 flex items-baseline justify-between gap-2">
                    <p className="text-3xl font-bold text-slate-900">
                      ₹{price.toLocaleString('en-IN')}
                    </p>
                    <span className="inline-flex items-center rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700">
                      {months} Month{months === 1 ? '' : 's'}
                    </span>
                  </div>
                  <p className="mt-1 text-xs font-medium text-slate-500">
                    Valid for {months} month{months === 1 ? '' : 's'}
                  </p>
                  {Array.isArray(plan.features) && plan.features.length > 0 && (
                    <div className="mt-4 flex-1 border-t border-slate-100 pt-3">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-2">
                        Included Features
                      </p>
                      <ul className="space-y-1.5">
                        {plan.features.map((featKey) => (
                          <li key={featKey} className="flex items-center gap-2 text-xs text-slate-700">
                            <Check className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                            <span>{PLAN_FEATURE_LABELS[featKey] || featKey}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                  <button
                    type="button"
                    disabled={isAnyUpgrading || isCurrent}
                    onClick={() => void handleSelectPlan(plan)}
                    className={`mt-5 flex w-full items-center justify-center gap-2 rounded-xl px-3 py-2.5 text-xs font-bold ${
                      isCurrent
                        ? 'cursor-not-allowed bg-white text-slate-400 border border-slate-200'
                        : 'bg-emerald-700 text-white hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-65'
                    }`}
                  >
                    {isUpgradingThis ? (
                      'Opening Razorpay...'
                    ) : isCurrent ? (
                      'Current plan'
                    ) : (
                      <>
                        <CreditCard className="h-4 w-4" />
                        Pay ₹{price.toLocaleString('en-IN')}
                      </>
                    )}
                  </button>
                </div>
              );
            })}
          </div>
        </div>

        <div className="flex items-center gap-2 border-t border-slate-100 bg-slate-50 px-5 py-3 text-xs text-slate-500">
          <Lock className="h-3.5 w-3.5 shrink-0 text-slate-400" />
          <span>Secure Razorpay checkout · UPI, cards, and net banking</span>
        </div>
      </div>
    </div>
  );
};
