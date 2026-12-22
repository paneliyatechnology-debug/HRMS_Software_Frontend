'use client';

import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import {
  X,
  Check,
  CreditCard,
  Lock,
  LogOut,
  Crown,
  Star,
  Calendar,
  ShoppingCart,
  ArrowRight,
  Zap,
  Users,
  ShieldCheck,
  Headphones,
  Loader2,
  ChevronLeft,
  ChevronRight,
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

// Helper to dynamically load Razorpay Checkout script
const loadRazorpayScript = (): Promise<boolean> => {
  return new Promise((resolve) => {
    if (typeof window === 'undefined') return resolve(false);
    if ((window as any).Razorpay) return resolve(true);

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
  employees: 'Employee Management',
  reports: 'Reports & Analytics',
  attendance: 'Attendance Tracking',
  leaves: 'Leave Management',
  tasks: 'Tasks & Projects',
  chat: 'Team Chat & Calls',
  meetings: 'Video Meetings',
};

const SUBSCRIPTION_BENEFITS = [
  {
    icon: Zap,
    title: 'Full Access',
    description: 'Use all enabled HRMS workspace features',
  },
  {
    icon: Users,
    title: 'Manage Your Team',
    description: 'Add and manage your employees & departments',
  },
  {
    icon: ShieldCheck,
    title: 'Secure & Reliable',
    description: 'Enterprise-grade data security & isolation',
  },
  {
    icon: Headphones,
    title: 'Customer Support',
    description: 'Get assistance from our support team',
  },
];

type LivePlan = {
  id: string;
  name: string;
  price: number;
  durationMonths: number;
  description?: string | null;
  features?: string[];
};

export const UpgradePlanModal: React.FC<UpgradePlanModalProps> = ({
  isOpen,
  onClose,
  onPlanUpdated,
  mandatory = false,
  expired = false,
  onLogout,
}) => {
  const router = useRouter();
  const { user } = useAuth();
  const { showToast } = useSocket();
  const [upgradingPlanId, setUpgradingPlanId] = useState<string | null>(null);
  const [backendPlans, setBackendPlans] = useState<LivePlan[]>([]);
  const [plansLoading, setPlansLoading] = useState<boolean>(true);
  const [plansError, setPlansError] = useState('');
  const [activePlanId, setActivePlanId] = useState('');
  const [activeSlide, setActiveSlide] = useState(0);
  const [touchStartX, setTouchStartX] = useState<number | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    let isMounted = true;
    setPlansError('');
    setPlansLoading(true);
    api.getCompanyPremium()
      .then((res) => {
        if (!isMounted || !res) return;
        const status = res?.data || res;
        setActivePlanId(String(status?.order?.status === 'Active' ? status.order.planId || '' : ''));
      })
      .catch(() => undefined);

    api.getPremiumPlans()
      .then((res) => {
        if (!isMounted || !res) return;
        const list = Array.isArray(res) ? res : (res?.data || []);
        setBackendPlans(list);
      })
      .catch((error: unknown) => {
        if (!isMounted) return;
        setPlansError(error instanceof Error ? error.message : 'Plans could not be loaded.');
      })
      .finally(() => {
        if (isMounted) setPlansLoading(false);
      });

    return () => {
      isMounted = false;
    };
  }, [isOpen]);

  useModalOverlay({ isOpen: isOpen && !mandatory, onClose, closeOnEscape: !mandatory });

  if (!isOpen) return null;

  const handleSelectPlan = async (plan: LivePlan) => {
    if (upgradingPlanId) return;
    if (plan.id === activePlanId) {
      showToast({
        type: 'info',
        title: 'Already Subscribed',
        message: `${plan.name} is already active for this company.`,
      });
      return;
    }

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
      if (!isLoaded || !(window as any).Razorpay) {
        throw new Error('Razorpay payment gateway script could not be loaded in browser');
      }

      const options = {
        key: keyVal,
        amount: amountPaise,
        currency: 'INR',
        name: user?.companyName || 'MyOwn HRMS',
        description: `${plan.name} · ${plan.durationMonths} month${plan.durationMonths === 1 ? '' : 's'}`,
        image: '/logo.png',
        order_id: orderId,
        handler: async function (response: {
          razorpay_payment_id: string;
          razorpay_order_id: string;
          razorpay_signature: string;
        }) {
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
            setUpgradingPlanId(null);
            onPlanUpdated?.();
            if (mandatory) {
              router.replace('/dashboard');
            } else {
              onClose();
            }
          } catch (verErr: unknown) {
            showToast({
              type: 'error',
              title: 'Verification Warning',
              message: verErr instanceof Error ? verErr.message : 'Signature mismatch.',
            });
            setUpgradingPlanId(null);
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
          color: '#076B40',
        },
        modal: {
          ondismiss: function () {
            setUpgradingPlanId(null);
            showToast({
              type: 'info',
              title: 'Payment Cancelled',
              message: 'Razorpay checkout was dismissed without payment.',
            });
          },
        },
      };

      const rzpInstance = new (window as any).Razorpay(options);
      rzpInstance.on('payment.failed', function (resp: any) {
        setUpgradingPlanId(null);
        showToast({
          type: 'error',
          title: 'Payment Failed',
          message: resp.error?.description || 'Transaction declined by bank/gateway.',
        });
      });
      rzpInstance.open();
    } catch (err: any) {
      console.error('Razorpay Checkout initialization failed:', err);
      showToast({
        type: 'error',
        title: 'Payment Gateway Notice',
        message: err.message || 'Could not connect to payment gateway. Please check your internet connection.',
      });
      setUpgradingPlanId(null);
    }
  };

  if (mandatory) {
    const fullName = `${user?.firstName || ''} ${user?.lastName || ''}`.trim() || 'Administrator';
    const initials = fullName
      .split(' ')
      .filter(Boolean)
      .slice(0, 2)
      .map((p) => p[0]?.toUpperCase() || '')
      .join('') || 'A';
    const roleLabel = String(user?.role || 'ADMIN').replace(/_/g, ' ');

    return (
      <div className="min-h-screen w-full bg-[#F5F9F7] text-[#17221D] flex flex-col">
        {/* Application Header (no sidebar, visible Logout) */}
        <header className="sticky top-0 z-30 h-16 bg-white/95 backdrop-blur-md border-b border-[#D5E9DF] px-4 sm:px-6 lg:px-10">
          <div className="max-w-6xl mx-auto h-full flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <img src="/logo.png" alt="MyOwn HRMS" className="h-9 w-9 rounded-lg object-contain shrink-0" />
              <div className="leading-tight min-w-0">
                <div className="text-base font-extrabold tracking-tight text-[#064D32] truncate">MyOwn HRMS</div>
                <div className="text-[11px] font-medium text-slate-500 truncate">
                  {user?.companyName || 'Enterprise'}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2.5 sm:gap-3 shrink-0">
              <div className="hidden sm:flex items-center gap-2.5 pr-1">
                <div className="w-8 h-8 rounded-full bg-[#076B40] text-white text-xs font-bold flex items-center justify-center shrink-0">
                  {initials}
                </div>
                <div className="leading-tight">
                  <div className="text-xs font-bold text-slate-900">{fullName}</div>
                  <div className="text-[10px] font-semibold text-slate-500 capitalize">{roleLabel.toLowerCase()}</div>
                </div>
              </div>
              {onLogout && (
                <button
                  type="button"
                  onClick={onLogout}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-bold text-rose-600 hover:bg-rose-100 transition cursor-pointer"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  <span>Logout</span>
                </button>
              )}
            </div>
          </div>
        </header>

        {/* Main Content */}
        <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-10 py-6 sm:py-8 space-y-6">
          {/* Hero Banner */}
          <section className="relative overflow-hidden rounded-[20px] bg-gradient-to-r from-[#064D32] via-[#076B40] to-[#0B8752] text-white px-6 py-7 sm:px-9 sm:py-8 shadow-[0_12px_30px_rgba(7,107,64,0.16)]">
            {/* Subtle decorative background curves */}
            <svg
              className="pointer-events-none absolute inset-0 h-full w-full opacity-20"
              viewBox="0 0 1200 260"
              preserveAspectRatio="none"
              aria-hidden="true"
            >
              <path
                d="M520,260 C680,140 850,40 1200,70 L1200,260 Z"
                fill="#FFFFFF"
                fillOpacity="0.18"
              />
              <path
                d="M720,260 C870,170 1020,120 1200,150 L1200,260 Z"
                fill="#E8F7EE"
                fillOpacity="0.22"
              />
            </svg>

            <div className="relative z-10 flex flex-col md:flex-row items-center justify-between gap-6">
              <div className="max-w-xl space-y-3 text-center md:text-left">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 border border-white/25 px-3 py-1 text-xs font-bold text-white backdrop-blur-xs">
                  <Crown className="w-3.5 h-3.5 text-amber-300" />
                  <span>{expired ? 'Plan Expired' : 'Plan Required'}</span>
                </span>
                <h1 className="text-2xl sm:text-3xl lg:text-[34px] font-extrabold tracking-tight leading-tight">
                  Upgrade Your Plan
                </h1>
                <p className="text-sm sm:text-[15px] text-emerald-50/90 leading-relaxed">
                  {expired
                    ? 'Your company subscription has expired. Activate a plan below to restore full access to your MyOwn HRMS workspace.'
                    : 'Purchase a plan to continue using MyOwn HRMS. Unlock your workspace features, manage your team, and run your organization efficiently.'}
                </p>
              </div>

              <div className="shrink-0 w-52 sm:w-64 md:w-72">
                <img
                  src="/images/premium-hero.png"
                  alt="MyOwn HRMS Premium"
                  className="w-full h-auto object-contain drop-shadow-[0_14px_24px_rgba(0,0,0,0.22)] rounded-xl"
                />
              </div>
            </div>
          </section>

          {plansError && (
            <div className="rounded-2xl border border-rose-200 bg-rose-50 px-5 py-4 text-sm font-medium text-rose-700">
              {plansError}
            </div>
          )}

          {/* Two-Column Subscription Section */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Left Column: Plan Cards */}
            <div className="lg:col-span-7 space-y-5">
              {plansLoading && backendPlans.length === 0 ? (
                <div className="rounded-[20px] border border-[#D5E9DF] bg-white p-8 flex items-center justify-center gap-3 text-sm font-semibold text-slate-500">
                  <Loader2 className="w-5 h-5 animate-spin text-[#076B40]" />
                  <span>Loading subscription plans...</span>
                </div>
              ) : !plansError && backendPlans.length === 0 ? (
                <div className="rounded-[20px] border border-[#D5E9DF] bg-white p-8 text-center text-sm text-slate-500">
                  No active plans are configured yet. Please contact your Super Admin.
                </div>
              ) : (() => {
                const safeSlide = Math.min(activeSlide, Math.max(0, backendPlans.length - 1));
                return (
                  <div className="space-y-3">
                    {backendPlans.length > 1 && (
                      <div className="flex items-center justify-between gap-2 bg-white border border-[#D5E9DF] rounded-2xl px-3 py-2">
                        <button
                          type="button"
                          onClick={() => setActiveSlide((prev) => (prev <= 0 ? backendPlans.length - 1 : prev - 1))}
                          aria-label="Previous plan"
                          className="w-8 h-8 rounded-xl border border-[#D5E9DF] bg-[#F5F9F7] hover:bg-[#E8F7EE] text-[#076B40] flex items-center justify-center transition cursor-pointer shrink-0"
                        >
                          <ChevronLeft className="w-4 h-4" />
                        </button>
                        <div className="flex items-center gap-1.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                          {backendPlans.map((p, idx) => (
                            <button
                              key={p.id}
                              type="button"
                              onClick={() => setActiveSlide(idx)}
                              className={`px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition cursor-pointer ${
                                idx === safeSlide
                                  ? 'bg-[#076B40] text-white shadow-xs'
                                  : 'bg-[#F5F9F7] text-slate-600 hover:bg-[#E8F7EE] hover:text-[#076B40]'
                              }`}
                            >
                              {p.name}
                            </button>
                          ))}
                        </div>
                        <button
                          type="button"
                          onClick={() => setActiveSlide((prev) => (prev >= backendPlans.length - 1 ? 0 : prev + 1))}
                          aria-label="Next plan"
                          className="w-8 h-8 rounded-xl border border-[#D5E9DF] bg-[#F5F9F7] hover:bg-[#E8F7EE] text-[#076B40] flex items-center justify-center transition cursor-pointer shrink-0"
                        >
                          <ChevronRight className="w-4 h-4" />
                        </button>
                      </div>
                    )}

                    <div
                      className="overflow-hidden rounded-[20px]"
                      onTouchStart={(e) => setTouchStartX(e.touches[0]?.clientX ?? null)}
                      onTouchEnd={(e) => {
                        if (touchStartX === null || backendPlans.length <= 1) return;
                        const endX = e.changedTouches[0]?.clientX ?? touchStartX;
                        const diff = touchStartX - endX;
                        if (Math.abs(diff) > 45) {
                          if (diff > 0) {
                            setActiveSlide((prev) => (prev >= backendPlans.length - 1 ? 0 : prev + 1));
                          } else {
                            setActiveSlide((prev) => (prev <= 0 ? backendPlans.length - 1 : prev - 1));
                          }
                        }
                        setTouchStartX(null);
                      }}
                    >
                      <div
                        className="flex transition-transform duration-300 ease-out"
                        style={{ transform: `translateX(-${safeSlide * 100}%)` }}
                      >
                        {backendPlans.map((plan, index) => {
                          const isCurrent = plan.id === activePlanId;
                          const isUpgradingThis = upgradingPlanId === plan.id;
                          const months = Number(plan.durationMonths) || 1;
                          const price = Number(plan.price) || 0;
                          const featuresList = Array.isArray(plan.features) ? plan.features : [];
                          const isRecommended = index === 0;

                          return (
                            <div key={plan.id} className="w-full shrink-0">
                              <div className="rounded-[20px] border border-[#D5E9DF] bg-white p-6 sm:p-7 shadow-[0_8px_24px_rgba(7,107,64,0.06)] space-y-5">
                                {/* Plan Header */}
                                <div className="flex flex-wrap items-start justify-between gap-3">
                                  <div className="flex items-center gap-3.5 min-w-0">
                                    <div className="w-12 h-12 rounded-2xl bg-[#E8F7EE] border border-[#D5E9DF] flex items-center justify-center text-[#076B40] shrink-0">
                                      <Crown className="w-6 h-6" />
                                    </div>
                                    <div className="min-w-0">
                                      <h2 className="text-xl font-extrabold text-[#17221D] truncate">{plan.name}</h2>
                                      <p className="text-xs sm:text-sm text-slate-500">
                                        {plan.description || 'Company subscription plan'}
                                      </p>
                                    </div>
                                  </div>

                                  {isCurrent ? (
                                    <span className="inline-flex items-center gap-1 rounded-full bg-[#076B40] px-3 py-1 text-xs font-bold text-white">
                                      <Check className="w-3.5 h-3.5" />
                                      <span>Active</span>
                                    </span>
                                  ) : isRecommended ? (
                                    <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 border border-amber-200 px-3 py-1 text-xs font-bold text-amber-800">
                                      <Star className="w-3.5 h-3.5 fill-amber-500 text-amber-500" />
                                      <span>Recommended</span>
                                    </span>
                                  ) : null}
                                </div>

                                {/* Price & Validity */}
                                <div className="pb-5 border-b border-[#E8F2EC]">
                                  <div className="flex items-baseline gap-1.5">
                                    <span className="text-4xl font-extrabold tracking-tight text-[#17221D]">
                                      ₹{price.toLocaleString('en-IN')}
                                    </span>
                                    <span className="text-sm font-semibold text-slate-500">
                                      / {months === 1 ? 'month' : `${months} months`}
                                    </span>
                                  </div>
                                  <div className="mt-2 inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600">
                                    <Calendar className="w-3.5 h-3.5 text-[#076B40]" />
                                    <span>
                                      Valid for <strong>{months} month{months === 1 ? '' : 's'}</strong>
                                    </span>
                                  </div>
                                </div>

                                {/* Included Features (2-column grid on desktop) */}
                                {featuresList.length > 0 && (
                                  <div className="space-y-3">
                                    <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#064D32]">
                                      Included Features
                                    </h3>
                                    <ul className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2.5">
                                      {featuresList.map((featKey) => (
                                        <li key={featKey} className="flex items-center gap-2.5 text-sm font-medium text-slate-700">
                                          <span className="w-5 h-5 rounded-full bg-[#E8F7EE] text-[#076B40] flex items-center justify-center shrink-0">
                                            <Check className="w-3.5 h-3.5 stroke-[2.5]" />
                                          </span>
                                          <span>{PLAN_FEATURE_LABELS[featKey] || featKey.replace(/_/g, ' ')}</span>
                                        </li>
                                      ))}
                                    </ul>
                                  </div>
                                )}

                                {/* Purchase CTA */}
                                <button
                                  type="button"
                                  disabled={Boolean(upgradingPlanId) || isCurrent}
                                  onClick={() => void handleSelectPlan(plan)}
                                  className={`w-full h-12 rounded-xl px-5 text-sm font-bold flex items-center justify-center gap-2 transition ${
                                    isCurrent
                                      ? 'bg-slate-100 text-slate-400 border border-slate-200 cursor-not-allowed'
                                      : 'bg-[#076B40] hover:bg-[#064D32] text-white shadow-sm cursor-pointer disabled:opacity-60'
                                  }`}
                                >
                                  {isUpgradingThis ? (
                                    <>
                                      <Loader2 className="w-4 h-4 animate-spin" />
                                      <span>Opening Razorpay Checkout...</span>
                                    </>
                                  ) : isCurrent ? (
                                    <span>Current Active Plan</span>
                                  ) : (
                                    <>
                                      <ShoppingCart className="w-4 h-4" />
                                      <span>Purchase {plan.name} Plan</span>
                                      <ArrowRight className="w-4 h-4" />
                                    </>
                                  )}
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    {backendPlans.length > 1 && (
                      <div className="flex items-center justify-center gap-1.5 pt-1">
                        {backendPlans.map((p, idx) => (
                          <button
                            key={p.id}
                            type="button"
                            onClick={() => setActiveSlide(idx)}
                            aria-label={`Select ${p.name}`}
                            className={`h-2 rounded-full transition-all cursor-pointer ${
                              idx === safeSlide ? 'w-6 bg-[#076B40]' : 'w-2 bg-[#D5E9DF] hover:bg-[#9FD3B8]'
                            }`}
                          />
                        ))}
                      </div>
                    )}
                  </div>
                );
              })()}
            </div>

            {/* Right Column: Benefits Card */}
            <aside className="lg:col-span-5 rounded-[20px] border border-[#D5E9DF] bg-[#E8F7EE] p-6 sm:p-7 space-y-5">
              <h2 className="text-lg font-extrabold text-[#064D32]">Why Upgrade to Premium?</h2>
              <div className="space-y-4">
                {SUBSCRIPTION_BENEFITS.map((item) => {
                  const Icon = item.icon;
                  return (
                    <div key={item.title} className="flex items-start gap-3.5">
                      <div className="w-10 h-10 rounded-xl bg-white border border-[#D5E9DF] text-[#076B40] flex items-center justify-center shrink-0">
                        <Icon className="w-5 h-5" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-sm font-bold text-[#17221D]">{item.title}</div>
                        <div className="text-xs text-slate-600 mt-0.5 leading-relaxed">{item.description}</div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </aside>
          </div>

          {/* Secure Razorpay Checkout Footer */}
          <footer className="rounded-2xl border border-[#D5E9DF] bg-white px-5 py-3.5 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-600">
            <div className="flex items-center gap-2">
              <span className="w-6 h-6 rounded-lg bg-[#E8F7EE] text-[#076B40] flex items-center justify-center shrink-0">
                <Lock className="w-3.5 h-3.5" />
              </span>
              <span className="font-semibold text-[#17221D]">Secure Razorpay Checkout</span>
              <span className="text-slate-300">|</span>
              <span>UPI, Cards, Net Banking &amp; More</span>
            </div>
            <div className="text-[11px] font-semibold text-slate-500">
              Powered by <span className="font-extrabold text-[#076B40]">Razorpay</span>
            </div>
          </footer>
        </main>
      </div>
    );
  }

  const planCols = backendPlans.length <= 1 ? 'grid-cols-1' : backendPlans.length === 2 ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3';

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/15 backdrop-blur-xs p-3 sm:p-5"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex w-full max-w-3xl max-h-[90vh] flex-col overflow-hidden rounded-2xl border border-[#D5E9DF] bg-white shadow-2xl"
      >
        <div className="flex items-start justify-between gap-3 border-b border-slate-100 px-5 py-4">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wide text-[#076B40]">
              Subscription Plans
            </p>
            <h2 className="mt-1 text-lg font-bold text-slate-900">Choose a plan</h2>
            <p className="mt-1 text-xs text-slate-500">
              Pay with UPI, cards, or net banking. The plan turns on after payment is confirmed.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-5">
          {plansError && (
            <p className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{plansError}</p>
          )}
          {!plansError && backendPlans.length === 0 && (
            <p className="py-10 text-center text-sm text-slate-500">No active plans yet. A super admin can add one from Settings.</p>
          )}
          <div className={`grid gap-4 ${planCols}`}>
            {backendPlans.map((plan) => {
              const isCurrent = plan.id === activePlanId;
              const isUpgradingThis = upgradingPlanId === plan.id;
              const months = Number(plan.durationMonths) || 1;
              const price = Number(plan.price) || 0;
              return (
                <div
                  key={plan.id}
                  className={`flex min-w-0 flex-col rounded-2xl border p-5 ${isCurrent ? 'border-[#076B40] bg-[#E8F7EE]/50' : 'border-[#D5E9DF] bg-white'}`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="truncate text-base font-bold text-slate-900">{plan.name}</h3>
                    {isCurrent && (
                      <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#076B40] px-2 py-0.5 text-[10px] font-bold uppercase text-white">
                        <Check className="h-3 w-3" />
                        Active
                      </span>
                    )}
                  </div>
                  <p className="mt-2 line-clamp-2 min-h-10 text-sm text-slate-500">{plan.description || 'Company plan'}</p>
                  <div className="mt-4 flex items-baseline justify-between gap-2">
                    <p className="text-3xl font-bold text-slate-900">₹{price.toLocaleString('en-IN')}</p>
                    <span className="inline-flex items-center rounded-full bg-[#E8F7EE] border border-[#D5E9DF] px-2.5 py-0.5 text-[11px] font-bold text-[#076B40]">
                      {months} Month{months === 1 ? '' : 's'}
                    </span>
                  </div>
                  <p className="mt-1 text-xs font-medium text-slate-500">Valid for {months} month{months === 1 ? '' : 's'}</p>
                  {Array.isArray(plan.features) && plan.features.length > 0 && (
                    <div className="mt-4 flex-1 border-t border-slate-100 pt-3">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-2">
                        Included Features
                      </p>
                      <ul className="space-y-1.5">
                        {plan.features.map((featKey) => (
                          <li key={featKey} className="flex items-center gap-2 text-xs text-slate-700">
                            <Check className="h-3.5 w-3.5 shrink-0 text-[#076B40]" />
                            <span>{PLAN_FEATURE_LABELS[featKey] || featKey}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                  <button
                    type="button"
                    disabled={Boolean(upgradingPlanId) || isCurrent}
                    onClick={() => void handleSelectPlan(plan)}
                    className={`mt-5 flex w-full items-center justify-center gap-2 rounded-xl px-3 py-2.5 text-xs font-bold cursor-pointer ${isCurrent
                      ? 'cursor-not-allowed bg-white text-slate-400 border border-slate-200'
                      : 'bg-[#076B40] text-white hover:bg-[#064D32]'}`}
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

        <div className="flex items-center gap-2 border-t border-slate-100 bg-[#F5F9F7] px-5 py-3 text-xs text-slate-500">
          <Lock className="h-3.5 w-3.5 shrink-0 text-[#076B40]" />
          <span>Secure Razorpay checkout · UPI, cards, and net banking</span>
        </div>
      </div>
    </div>
  );
};
