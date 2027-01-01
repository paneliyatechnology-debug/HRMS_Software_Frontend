'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import {
  Clock,
  Users,
  Calendar,
  CheckCircle2,
  ArrowRight,
  Shield,
  Lock,
  Play,
  Pause,
  UserCheck,
  Building2,
  FileText,
  CreditCard,
  Megaphone,
} from 'lucide-react';
import { LandingNav } from '../../components/landing/LandingNav';
import { LandingFooter } from '../../components/landing/LandingFooter';
import { Tilt3D, Reveal3D, Ambient3DScene, BottomCta3D, LaunchWorkspaceButton } from '../../components/landing/Motion3D';

export default function PortalsPage() {
  const [activePortalTab, setActivePortalTab] = useState<'employee' | 'admin'>('employee');

  const [simulatedClockedIn, setSimulatedClockedIn] = useState(true);
  const [simulatedOnBreak, setSimulatedOnBreak] = useState(false);
  const [timerSeconds, setTimerSeconds] = useState(16338);

  useEffect(() => {
    if (!simulatedClockedIn || simulatedOnBreak) return;
    const interval = setInterval(() => {
      setTimerSeconds((prev) => prev + 1);
    }, 1000);
    return () => clearInterval(interval);
  }, [simulatedClockedIn, simulatedOnBreak]);

  const formatTimer = (totalSec: number) => {
    const hrs = Math.floor(totalSec / 3600);
    const mins = Math.floor((totalSec % 3600) / 60);
    const secs = totalSec % 60;
    return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  };

  return (
    <div className="min-h-screen w-full bg-[#f8f9fa] text-slate-800 selection:bg-emerald-600 selection:text-white relative overflow-x-clip font-sans">
      <Ambient3DScene />
      <LandingNav activePage="portals" />

      {/* 3D Hero Header */}
      <section className="relative pt-12 sm:pt-16 pb-12 sm:pb-16 text-center">
        <Reveal3D className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="space-y-4">
            <h1 className="text-3xl sm:text-4xl lg:text-5xl font-black text-slate-900 tracking-tight leading-tight">
              Tailored Experiences for{' '}
              <span className="text-[#2d6a4f]">Admins &amp; Employees.</span>
            </h1>

            <p className="text-xs sm:text-sm lg:text-base text-slate-600 font-medium leading-relaxed max-w-2xl mx-auto">
              A single multi-tenant platform with distinct, dedicated workspaces. Company owners manage staff and statutory payroll, while employees enjoy seamless self-service.
            </p>

            <div className="pt-2 flex flex-col sm:flex-row items-center justify-center gap-3">
              <LaunchWorkspaceButton
                label="Launch Company Workspace"
                className="h-11 px-5 rounded-2xl bg-[#1b4332] hover:bg-[#2d6a4f] text-white font-bold text-xs sm:text-sm shadow-md hover:shadow-lg hover:-translate-y-0.5 transition-all active:scale-95 flex items-center gap-2 cursor-pointer"
                iconClassName="w-4 h-4 text-[#d8f3dc]"
                trailClassName="bg-gradient-to-r from-transparent to-[#d8f3dc]"
              />
              <Link
                href="/login"
                className="h-11 px-5 rounded-2xl bg-white hover:bg-slate-50 text-slate-800 font-bold text-xs sm:text-sm border border-slate-200 transition-all active:scale-95 flex items-center gap-2 cursor-pointer"
              >
                <Lock className="w-3.5 h-3.5 text-[#2d6a4f]" />
                <span>Sign In to Portal</span>
              </Link>
            </div>
          </div>
        </Reveal3D>
      </section>

      {/* 3D Interactive Dual-Portal Stage */}
      <section className="py-12 sm:py-16 bg-white border-y border-slate-200/80">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex justify-center mb-10">
            <div className="inline-flex p-1.5 rounded-2xl bg-[#eaf5ee] border border-[#95d5b2]/80 shadow-inner gap-1">
              <button
                type="button"
                onClick={() => setActivePortalTab('employee')}
                className={`px-5 sm:px-7 py-2.5 rounded-xl text-xs sm:text-sm font-bold transition-all duration-200 cursor-pointer flex items-center gap-2 ${
                  activePortalTab === 'employee'
                    ? 'bg-gradient-to-r from-[#1b4332] to-[#2d6a4f] text-white shadow-md shadow-emerald-900/20'
                    : 'text-[#1b4332]/80 hover:text-[#1b4332] hover:bg-white/70'
                }`}
              >
                <UserCheck className={`w-4 h-4 ${activePortalTab === 'employee' ? 'text-[#d8f3dc]' : 'text-[#2d6a4f]'}`} />
                <span>Employee Self-Service Portal</span>
              </button>
              <button
                type="button"
                onClick={() => setActivePortalTab('admin')}
                className={`px-5 sm:px-7 py-2.5 rounded-xl text-xs sm:text-sm font-bold transition-all duration-200 cursor-pointer flex items-center gap-2 ${
                  activePortalTab === 'admin'
                    ? 'bg-gradient-to-r from-[#1b4332] to-[#2d6a4f] text-white shadow-md shadow-emerald-900/20'
                    : 'text-[#1b4332]/80 hover:text-[#1b4332] hover:bg-white/70'
                }`}
              >
                <Building2 className={`w-4 h-4 ${activePortalTab === 'admin' ? 'text-[#d8f3dc]' : 'text-[#2d6a4f]'}`} />
                <span>Company Owner &amp; HR Admin Console</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
            {activePortalTab === 'employee' ? (
              <>
                <Reveal3D key="emp-left" className="lg:col-span-6">
                  <div className="space-y-5">
                    <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-bold bg-[#d8f3dc] text-[#1b4332]">
                      <Clock className="w-3.5 h-3.5 text-[#2d6a4f]" />
                      <span>Employee Autonomy &amp; Speed</span>
                    </div>
                    <h3 className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight leading-tight">
                      Instant Clock-in, Break Tracking &amp; Leave Requests.
                    </h3>
                    <p className="text-xs sm:text-sm text-slate-600 leading-relaxed font-medium">
                      Employees can independently clock in/out with live work session timers, pause work for lunch or tea breaks, check remaining leave quotas, and download salary payslips directly without HR dependency.
                    </p>

                    <div className="space-y-3 pt-2">
                      {[
                        {
                          icon: CheckCircle2,
                          title: 'Personal Live Attendance Hub',
                          desc: 'Live work session counter with real-time break recording.',
                        },
                        {
                          icon: Calendar,
                          title: 'Leave Quota Visibility & Apply',
                          desc: 'Real-time balance breakdown across Casual, Sick, and Annual leaves.',
                        },
                        {
                          icon: CreditCard,
                          title: 'Payslip Archive & PDF Download',
                          desc: 'View and download transparent monthly payslips anytime.',
                        },
                      ].map((item) => {
                        const Icon = item.icon;
                        return (
                          <Tilt3D key={item.title} intensity={6} glare>
                            <div className="flex items-start gap-3 p-4 rounded-2xl bg-[#f8f9fa] border border-slate-200/90 hover:border-[#95d5b2] shadow-[0_6px_16px_-6px_rgba(15,23,42,0.08)]">
                              <div
                                style={{ transform: 'translateZ(18px)' }}
                                className="w-8 h-8 rounded-xl bg-[#d8f3dc] text-[#1b4332] flex items-center justify-center shrink-0 mt-0.5"
                              >
                                <Icon className="w-4 h-4 text-[#2d6a4f]" />
                              </div>
                              <div>
                                <h4 className="text-xs font-bold text-slate-900">{item.title}</h4>
                                <p className="text-[11px] text-slate-500">{item.desc}</p>
                              </div>
                            </div>
                          </Tilt3D>
                        );
                      })}
                    </div>
                  </div>
                </Reveal3D>

                <Reveal3D key="emp-right" className="lg:col-span-6" delayMs={80}>
                  <Tilt3D intensity={8} glare>
                    <div className="bg-gradient-to-br from-white via-[#f7fbf8] to-[#eef7f1] rounded-3xl border border-[#95d5b2]/70 p-6 sm:p-8 shadow-[0_28px_56px_-14px_rgba(27,67,50,0.22)] space-y-6">
                      <div className="flex items-center justify-between pb-4 border-b border-emerald-100">
                        <div className="flex items-center gap-3">
                          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#1b4332] to-[#2d6a4f] text-white flex items-center justify-center font-bold shadow-sm">
                            <Clock className="w-5 h-5 text-[#d8f3dc]" />
                          </div>
                          <div>
                            <span className="text-sm font-bold text-slate-900 block">Live Shift Console</span>
                            <span className="text-[11px] text-slate-500 block">General Shift &bull; 09:00 AM - 06:00 PM</span>
                          </div>
                        </div>
                        <span
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-bold ${
                            !simulatedClockedIn
                              ? 'bg-slate-100 text-slate-600 border border-slate-200'
                              : simulatedOnBreak
                              ? 'bg-amber-100 text-amber-800 border border-amber-200'
                              : 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                          }`}
                        >
                          {simulatedClockedIn && (
                            <span
                              className={`w-1.5 h-1.5 rounded-full animate-pulse ${
                                simulatedOnBreak ? 'bg-amber-500' : 'bg-emerald-600'
                              }`}
                            />
                          )}
                          {!simulatedClockedIn ? 'CLOCKED OUT' : simulatedOnBreak ? 'ON BREAK' : 'CLOCKED IN'}
                        </span>
                      </div>

                      <div
                        style={{ transform: 'translateZ(24px)' }}
                        className={`text-center py-5 rounded-2xl transition-all duration-300 ${
                          !simulatedClockedIn
                            ? 'bg-slate-100 border border-slate-200 text-slate-700 shadow-xs'
                            : simulatedOnBreak
                            ? 'bg-gradient-to-br from-amber-600 via-amber-500 to-amber-600 text-white border border-amber-400/50 shadow-[0_14px_30px_-10px_rgba(217,119,6,0.45)]'
                            : 'bg-gradient-to-br from-[#1b4332] via-[#2d6a4f] to-[#1b4332] text-white border border-[#40916c]/40 shadow-[0_14px_30px_-10px_rgba(27,67,50,0.45)]'
                        }`}
                      >
                        <p
                          className={`text-[11px] font-bold uppercase tracking-widest mb-1.5 flex items-center justify-center gap-1.5 ${
                            !simulatedClockedIn ? 'text-slate-500' : 'text-[#d8f3dc]'
                          }`}
                        >
                          {simulatedClockedIn && !simulatedOnBreak && (
                            <span className="w-2 h-2 rounded-full bg-emerald-300 animate-pulse" />
                          )}
                          <span>Elapsed Work Time</span>
                        </p>
                        <p className="font-mono text-3xl sm:text-4xl font-black tracking-wider">
                          {formatTimer(timerSeconds)}
                        </p>
                      </div>

                      <div className="grid grid-cols-2 gap-3" style={{ transform: 'translateZ(18px)' }}>
                        <button
                          type="button"
                          onClick={() => setSimulatedClockedIn(!simulatedClockedIn)}
                          className={`py-3 px-4 rounded-xl font-bold text-xs flex items-center justify-center gap-2 transition-all duration-200 hover:-translate-y-0.5 active:scale-95 cursor-pointer ${
                            simulatedClockedIn
                              ? 'bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 shadow-2xs'
                              : 'bg-gradient-to-r from-[#1b4332] to-[#2d6a4f] hover:from-[#2d6a4f] hover:to-[#1b4332] text-white shadow-sm'
                          }`}
                        >
                          <Clock className="w-4 h-4" />
                          <span>{simulatedClockedIn ? 'Clock Out' : 'Clock In'}</span>
                        </button>

                        <button
                          type="button"
                          disabled={!simulatedClockedIn}
                          onClick={() => setSimulatedOnBreak(!simulatedOnBreak)}
                          className={`py-3 px-4 rounded-xl font-bold text-xs flex items-center justify-center gap-2 transition-all duration-200 cursor-pointer ${
                            !simulatedClockedIn
                              ? 'opacity-40 cursor-not-allowed bg-slate-100 text-slate-400 border border-slate-200'
                              : simulatedOnBreak
                              ? 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm hover:-translate-y-0.5 active:scale-95'
                              : 'bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 shadow-2xs hover:-translate-y-0.5 active:scale-95'
                          }`}
                        >
                          {simulatedOnBreak ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
                          <span>{simulatedOnBreak ? 'Resume Work' : 'Take Break'}</span>
                        </button>
                      </div>

                      <div className="pt-3 border-t border-emerald-100" style={{ transform: 'translateZ(12px)' }}>
                        <p className="text-[11px] font-bold text-[#1b4332] uppercase tracking-wider mb-2.5">
                          Your Leave Quotas
                        </p>
                        <div className="grid grid-cols-3 gap-2.5 text-center">
                          <div className="p-2.5 rounded-xl bg-emerald-50/80 border border-emerald-200/80">
                            <span className="text-[10px] font-semibold text-emerald-700 block">Annual</span>
                            <span className="text-sm font-black text-emerald-950">14/18</span>
                          </div>
                          <div className="p-2.5 rounded-xl bg-teal-50/80 border border-teal-200/80">
                            <span className="text-[10px] font-semibold text-teal-700 block">Casual</span>
                            <span className="text-sm font-black text-teal-950">06/08</span>
                          </div>
                          <div className="p-2.5 rounded-xl bg-amber-50/70 border border-amber-200/80">
                            <span className="text-[10px] font-semibold text-amber-700 block">Sick</span>
                            <span className="text-sm font-black text-amber-950">07/07</span>
                          </div>
                        </div>
                      </div>
                    </div>
                  </Tilt3D>
                </Reveal3D>
              </>
            ) : (
              <>
                <Reveal3D key="admin-left" className="lg:col-span-6">
                  <div className="space-y-5">
                    <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-bold bg-[#d8f3dc] text-[#1b4332]">
                      <Shield className="w-3.5 h-3.5 text-[#2d6a4f]" />
                      <span>Company Control &amp; Authority</span>
                    </div>
                    <h3 className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight leading-tight">
                      Complete Organization Oversight &amp; Statutory Governance.
                    </h3>
                    <p className="text-xs sm:text-sm text-slate-600 leading-relaxed font-medium">
                      Company Owners and HR Managers gain full administrative command. Approve employee leaves, monitor live attendance punches across departments, compute monthly salaries with PF/ESIC deductions, and broadcast company notices.
                    </p>

                    <div className="space-y-3 pt-2">
                      {[
                        {
                          icon: Users,
                          title: 'Employee Management & Onboarding',
                          desc: 'Create employee accounts, assign designations, and configure shifts.',
                        },
                        {
                          icon: CreditCard,
                          title: 'Statutory Payroll Calculations',
                          desc: 'One-click monthly payroll generation with statutory deductions.',
                        },
                        {
                          icon: Megaphone,
                          title: 'Broadcast Notice Engine',
                          desc: 'Publish urgent company notices, department memos, and policy updates.',
                        },
                      ].map((item) => {
                        const Icon = item.icon;
                        return (
                          <Tilt3D key={item.title} intensity={6} glare>
                            <div className="flex items-start gap-3 p-4 rounded-2xl bg-[#f8f9fa] border border-slate-200/90 hover:border-[#95d5b2] shadow-[0_6px_16px_-6px_rgba(15,23,42,0.08)]">
                              <div
                                style={{ transform: 'translateZ(18px)' }}
                                className="w-8 h-8 rounded-xl bg-[#d8f3dc] text-[#1b4332] flex items-center justify-center shrink-0 mt-0.5"
                              >
                                <Icon className="w-4 h-4 text-[#2d6a4f]" />
                              </div>
                              <div>
                                <h4 className="text-xs font-bold text-slate-900">{item.title}</h4>
                                <p className="text-[11px] text-slate-500">{item.desc}</p>
                              </div>
                            </div>
                          </Tilt3D>
                        );
                      })}
                    </div>
                  </div>
                </Reveal3D>

                <Reveal3D key="admin-right" className="lg:col-span-6" delayMs={80}>
                  <Tilt3D intensity={8} glare>
                    <div className="bg-white rounded-3xl border border-slate-200/90 p-6 sm:p-8 shadow-[0_28px_56px_-14px_rgba(27,67,50,0.2)] space-y-5">
                      <div className="flex items-center justify-between pb-4 border-b border-slate-100">
                        <div className="flex items-center gap-3">
                          <div className="w-10 h-10 rounded-xl flex items-center justify-center p-0.5">
                            <img src="/logo.png" alt="Logo" className="w-full h-full object-contain" />
                          </div>
                          <div>
                            <span className="text-sm font-bold text-slate-900 block">Admin Command Console</span>
                            <span className="text-[11px] text-slate-500 block">Workspace Management &amp; Approvals</span>
                          </div>
                        </div>
                        <span className="px-2.5 py-1 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200">
                          ADMIN PRIVILEGES
                        </span>
                      </div>

                      <div className="space-y-3" style={{ transform: 'translateZ(20px)' }}>
                        <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200/80 flex items-center justify-between">
                          <div className="flex items-center gap-3">
                            <div className="w-8 h-8 rounded-lg bg-emerald-100 text-emerald-800 flex items-center justify-center font-bold text-xs">
                              <CheckCircle2 className="w-4 h-4 text-emerald-700" />
                            </div>
                            <div>
                              <p className="text-xs font-bold text-slate-900">Leave Approvals Queue</p>
                              <p className="text-[11px] text-slate-500">Instant approve or reject with comments</p>
                            </div>
                          </div>
                          <span className="text-xs font-bold text-emerald-700">1-Click</span>
                        </div>

                        <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200/80 flex items-center justify-between">
                          <div className="flex items-center gap-3">
                            <div className="w-8 h-8 rounded-lg bg-blue-100 text-blue-800 flex items-center justify-center font-bold text-xs">
                              <Clock className="w-4 h-4 text-blue-700" />
                            </div>
                            <div>
                              <p className="text-xs font-bold text-slate-900">Live Team Attendance Roster</p>
                              <p className="text-[11px] text-slate-500">Track on-duty, on-break &amp; absent staff</p>
                            </div>
                          </div>
                          <span className="text-xs font-bold text-blue-700">Live Sync</span>
                        </div>

                        <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200/80 flex items-center justify-between">
                          <div className="flex items-center gap-3">
                            <div className="w-8 h-8 rounded-lg bg-amber-100 text-amber-800 flex items-center justify-center font-bold text-xs">
                              <FileText className="w-4 h-4 text-amber-700" />
                            </div>
                            <div>
                              <p className="text-xs font-bold text-slate-900">Monthly Statutory Payroll</p>
                              <p className="text-[11px] text-slate-500">Automatic PF, ESIC &amp; PT deductions</p>
                            </div>
                          </div>
                          <span className="text-xs font-bold text-amber-700">Automated</span>
                        </div>
                      </div>
                    </div>
                  </Tilt3D>
                </Reveal3D>
              </>
            )}
          </div>
        </div>
      </section>

      <BottomCta3D
        title="Ready to Onboard Your Organization?"
        subtitle="Register your company workspace today or sign in to experience effortless attendance, leave approvals, and employee self-service."
      />
      <LandingFooter />
    </div>
  );
}
