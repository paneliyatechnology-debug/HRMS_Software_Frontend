'use client';

import React, { useEffect, useState, useCallback } from 'react';
import { createPortal } from 'react-dom';
import {
  Building2,
  CircleCheck,
  CircleX,
  Search,
  CheckCircle2,
  XCircle,
  Clock,
  RefreshCw,
  Mail,
  Phone,
  MapPin,
  Briefcase,
  BriefcaseBusiness,
  Eye,
  FileText,
  Lock,
  Map,
  Plus,
  UserRound,
  X,
  Trash2,
} from 'lucide-react';
import { api } from '../../lib/api';
import { useCompanyLive } from '../../lib/useCompanyLive';
import { useSocket } from '../../context/SocketContext';
import { ThemedSelect } from '../common/ThemedControls';

type CompanyStatus = 'Active' | 'Inactive' | 'Pending' | 'Rejected';

interface CompanyItem {
  id: string;
  name: string;
  email: string;
  phone?: string | null;
  gstNumber?: string | null;
  industrySector?: string | null;
  state?: string | null;
  city?: string | null;
  address?: string | null;
  status: CompanyStatus;
  createdAt?: string;
}

export const CompaniesModule: React.FC = () => {
  const { showToast } = useSocket();
  const showToastRef = React.useRef(showToast);
  showToastRef.current = showToast;
  const hasLoadedOnceRef = React.useRef(false);
  const [companies, setCompanies] = useState<CompanyItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [viewingCompany, setViewingCompany] = useState<CompanyItem | null>(null);
  const [deletingCompany, setDeletingCompany] = useState<CompanyItem | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [createErrors, setCreateErrors] = useState<Record<string, string>>({});
  const [industries, setIndustries] = useState<Array<{ code: string; name: string }>>([]);
  const [createForm, setCreateForm] = useState({
    companyName: '',
    firstName: '',
    lastName: '',
    email: '',
    phone: '',
    industry: '',
    gstNumber: '',
    city: '',
    state: '',
    address: '',
    password: '',
  });

  useEffect(() => {
    api.listIndustries().then((list) => {
      if (Array.isArray(list) && list.length > 0) {
        setIndustries(list);
        setCreateForm((prev) => (prev.industry ? prev : { ...prev, industry: list[0].code || list[0].name }));
      }
    });
  }, []);

  const handleCreateCompany = async (e: React.FormEvent) => {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (!createForm.companyName.trim()) errs.companyName = 'Company name is required.';
    if (!createForm.firstName.trim()) errs.firstName = 'Admin first name is required.';
    if (!createForm.lastName.trim()) errs.lastName = 'Admin last name is required.';
    if (!createForm.email.trim() || !createForm.email.includes('@')) errs.email = 'Enter a valid official email.';
    if (!createForm.industry.trim()) errs.industry = 'Industry sector is required.';
    if (createForm.password.trim() && createForm.password.trim().length < 6) {
      errs.password = 'Password must be at least 6 characters.';
    }
    setCreateErrors(errs);
    if (Object.keys(errs).length > 0) {
      showToastRef.current({
        type: 'error',
        title: 'Missing Fields',
        message: 'Please fix the highlighted fields.',
      });
      return;
    }
    setCreating(true);
    try {
      await api.createCompany({
        companyName: createForm.companyName.trim(),
        firstName: createForm.firstName.trim(),
        lastName: createForm.lastName.trim(),
        email: createForm.email.trim().toLowerCase(),
        phone: createForm.phone.trim() || undefined,
        industry: createForm.industry.trim(),
        gstNumber: createForm.gstNumber.trim() || undefined,
        city: createForm.city.trim() || undefined,
        state: createForm.state.trim() || undefined,
        address: createForm.address.trim() || undefined,
        password: createForm.password.trim() || undefined,
      });
      showToastRef.current({
        type: 'success',
        title: 'Company Created',
        message: `${createForm.companyName.trim()} is now active.`,
      });
      setCreateOpen(false);
      setCreateForm({
        companyName: '',
        firstName: '',
        lastName: '',
        email: '',
        phone: '',
        industry: industries[0]?.code || industries[0]?.name || '',
        gstNumber: '',
        city: '',
        state: '',
        address: '',
        password: '',
      });
      await loadCompanies(true);
    } catch (err: unknown) {
      showToastRef.current({
        type: 'error',
        title: 'Create Failed',
        message: err instanceof Error ? err.message : 'Could not create company.',
      });
    } finally {
      setCreating(false);
    }
  };

  const loadCompanies = useCallback(async (silent = false) => {
    const shouldShowLoader = !silent && !hasLoadedOnceRef.current;
    if (shouldShowLoader) setLoading(true);
    try {
      const res = await api.listCompanies({
        page: 1,
        limit: 50,
        search: search.trim() || undefined,
        status: statusFilter !== 'ALL' ? statusFilter : undefined,
      });
      const list = Array.isArray(res?.data) ? res.data : Array.isArray(res) ? res : [];
      setCompanies(list);
      hasLoadedOnceRef.current = true;
    } catch (err: unknown) {
      if (!silent) {
        showToastRef.current({
          type: 'error',
          title: 'Failed to load companies',
          message: err instanceof Error ? err.message : 'Could not fetch companies.',
        });
        setCompanies([]);
      }
    } finally {
      if (shouldShowLoader) setLoading(false);
    }
  }, [search, statusFilter]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadCompanies();
    }, 200);
    return () => clearTimeout(timer);
  }, [loadCompanies]);

  useCompanyLive(['settings', 'all'], () => {
    void loadCompanies(true);
  });

  const handleStatusChange = async (company: CompanyItem, nextStatus: CompanyStatus) => {
    const prevStatus = company.status;
    setBusyId(company.id);
    setCompanies((prev) =>
      prev
        .map((c) => (c.id === company.id ? { ...c, status: nextStatus } : c))
        .filter((c) => statusFilter === 'ALL' || c.status === statusFilter),
    );
    try {
      await api.updateCompanyStatus(company.id, nextStatus);
      showToast({
        type: 'success',
        title: nextStatus === 'Active' ? 'Company Approved' : nextStatus === 'Rejected' ? 'Company Rejected' : 'Status Updated',
        message: `${company.name} is now ${nextStatus}.`,
      });
      void loadCompanies(true);
    } catch (err: unknown) {
      setCompanies((prev) => prev.map((c) => (c.id === company.id ? { ...c, status: prevStatus } : c)));
      showToast({
        type: 'error',
        title: 'Action Failed',
        message: err instanceof Error ? err.message : 'Could not update company status.',
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteCompany = async (company: CompanyItem) => {
    setBusyId(company.id);
    try {
      await api.deleteCompany(company.id);
      setCompanies((prev) => prev.filter((c) => c.id !== company.id));
      showToast({
        type: 'success',
        title: 'Company Deleted',
        message: `${company.name} has been permanently deleted.`,
      });
      setDeletingCompany(null);
      void loadCompanies(true);
    } catch (err: unknown) {
      showToast({
        type: 'error',
        title: 'Delete Failed',
        message: err instanceof Error ? err.message : 'Could not delete company.',
      });
    } finally {
      setBusyId(null);
    }
  };

  const pendingCount = companies.filter((c) => c.status === 'Pending').length;
  const activeCount = companies.filter((c) => c.status === 'Active').length;
  const rejectedCount = companies.filter((c) => c.status === 'Rejected' || c.status === 'Inactive').length;

  return (
    <div className="min-h-[calc(100dvh-64px)] w-full bg-white p-4 sm:p-6 space-y-5">
      {/* 1. Companies Header Banner */}
      <div
        className="relative min-h-[140px] lg:h-[160px] rounded-[16px] p-6 border border-[#D5EBDD] overflow-hidden flex flex-col md:flex-row md:items-center justify-between gap-4"
        style={{
          background: 'linear-gradient(120deg, #E8F7EF 0%, #DCF2E6 60%, #D2EDE0 100%)',
        }}
      >
        {/* Decorative subtle wave */}
        <svg
          viewBox="0 0 800 180"
          preserveAspectRatio="none"
          className="pointer-events-none select-none absolute inset-0 w-full h-full opacity-55"
          aria-hidden="true"
        >
          <path d="M0 130 C220 70, 480 170, 800 40 L800 180 L0 180 Z" fill="#FFFFFF" fillOpacity="0.45" />
          <path d="M360 180 C520 105, 650 60, 800 95 L800 180 Z" fill="#C7EBD7" fillOpacity="0.55" />
        </svg>

        {/* Left Section: Icon, Divider, Heading & Subtitle */}
        <div className="relative z-10 flex items-center gap-4 min-w-0">
          <div className="w-[52px] h-[52px] rounded-2xl bg-[#E1F3E8] border border-[#C6E6D4] text-[#086B43] flex items-center justify-center shrink-0">
            <Building2 className="w-6 h-6" />
          </div>
          <div className="hidden sm:block w-px h-10 bg-[#C2E2CF] shrink-0" aria-hidden="true" />
          <div className="min-w-0 space-y-0.5">
            <h1 className="text-[26px] sm:text-[28px] lg:text-[30px] font-bold text-[#111827] leading-tight tracking-tight truncate">
              Companies
            </h1>
            <p className="text-[14px] sm:text-[15px] text-[#475569] leading-snug">
              Manage and monitor all registered companies.
            </p>
          </div>
        </div>

        {/* Middle Section: Transparent Building Illustration aligned to bottom */}
        <div className="relative z-10 hidden lg:flex items-end justify-center self-end -mb-6 shrink-0 pointer-events-none select-none">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/images/companies/company-building.svg"
            alt="Registered companies"
            className="w-[280px] xl:w-[320px] h-auto max-h-[144px] object-contain"
          />
        </div>

        {/* Right Section: Action Buttons */}
        <div className="relative z-10 flex flex-wrap items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => void loadCompanies()}
            disabled={loading}
            className="h-[44px] px-4 rounded-xl bg-white border border-[#DCE6E0] text-[#111827] hover:bg-[#F8FAF9] text-sm font-semibold inline-flex items-center gap-2 shadow-2xs transition cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-4 h-4 text-[#086B43] ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="h-[44px] px-4 rounded-xl bg-[#086B43] hover:bg-[#065736] text-white text-sm font-semibold inline-flex items-center gap-2 shadow-2xs transition cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Add Company</span>
          </button>
        </div>
      </div>

      {/* 2. Statistics Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {/* Active Companies */}
        <div className="relative min-h-[110px] rounded-[14px] bg-[#EAF8EF] border border-[#CDEBD8] p-5 shadow-2xs flex items-center justify-between gap-3 overflow-hidden">
          <div className="flex items-center gap-3.5 min-w-0 relative z-10">
            <div className="w-11 h-11 rounded-full bg-white/80 border border-[#BCE3CB] text-[#086B43] flex items-center justify-center shrink-0">
              <CircleCheck className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <p className="text-[11px] font-bold uppercase tracking-wider text-[#335C48]">Active Companies</p>
              <p className="text-[28px] font-extrabold text-[#111827] leading-tight tabular-nums mt-0.5">{activeCount}</p>
            </div>
          </div>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/images/companies/active-companies.png"
            alt=""
            aria-hidden="true"
            className="h-[68px] w-auto object-contain select-none pointer-events-none opacity-85 shrink-0"
          />
        </div>

        {/* Pending Approval */}
        <div className="relative min-h-[110px] rounded-[14px] bg-[#EAF5FC] border border-[#CDE4F5] p-5 shadow-2xs flex items-center justify-between gap-3 overflow-hidden">
          <div className="flex items-center gap-3.5 min-w-0 relative z-10">
            <div className="w-11 h-11 rounded-full bg-white/80 border border-[#BBDDF4] text-sky-700 flex items-center justify-center shrink-0">
              <Clock className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <p className="text-[11px] font-bold uppercase tracking-wider text-sky-900/70">Pending Approval</p>
              <p className="text-[28px] font-extrabold text-[#111827] leading-tight tabular-nums mt-0.5">{pendingCount}</p>
            </div>
          </div>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/images/companies/pending-approval.png"
            alt=""
            aria-hidden="true"
            className="h-[68px] w-auto object-contain select-none pointer-events-none opacity-85 shrink-0"
          />
        </div>

        {/* Rejected / Inactive */}
        <div className="relative min-h-[110px] rounded-[14px] bg-[#FDEDF0] border border-[#F6D2DA] p-5 shadow-2xs flex items-center justify-between gap-3 overflow-hidden">
          <div className="flex items-center gap-3.5 min-w-0 relative z-10">
            <div className="w-11 h-11 rounded-full bg-white/80 border border-[#F1C4CE] text-rose-600 flex items-center justify-center shrink-0">
              <CircleX className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <p className="text-[11px] font-bold uppercase tracking-wider text-rose-900/70">Rejected / Inactive</p>
              <p className="text-[28px] font-extrabold text-[#111827] leading-tight tabular-nums mt-0.5">{rejectedCount}</p>
            </div>
          </div>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/images/companies/rejected-inactive.png"
            alt=""
            aria-hidden="true"
            className="h-[68px] w-auto object-contain select-none pointer-events-none opacity-85 shrink-0"
          />
        </div>
      </div>

      {/* 3. Search and Filter Section */}
      <div className="bg-white rounded-[16px] border border-[#E2EAE5] p-3.5 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-[#64748B] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by company name, email, phone, or city..."
            className="w-full h-[42px] pl-10 pr-3.5 text-xs rounded-xl border border-[#E2EAE5] bg-[#F8FAF9] text-[#111827] placeholder:text-[#64748B] focus:bg-white focus:outline-none focus:border-[#086B43]"
          />
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          {(['ALL', 'Pending', 'Active', 'Inactive', 'Rejected'] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`h-[40px] px-4 rounded-xl text-xs font-semibold transition cursor-pointer ${
                statusFilter === st
                  ? 'bg-[#086B43] text-white shadow-xs'
                  : 'bg-white text-[#111827] border border-[#E2EAE5] hover:bg-[#F6F8F7]'
              }`}
            >
              {st === 'ALL' ? 'All' : st}
            </button>
          ))}
        </div>
      </div>

      {/* 4. Companies Table */}
      <div className="bg-white rounded-[16px] border border-[#E2EAE5] shadow-xs overflow-hidden">
        {loading ? (
          <div className="p-10 text-center text-xs text-[#64748B]">Loading companies...</div>
        ) : companies.length === 0 ? (
          <div className="p-10 text-center text-xs text-[#64748B]">
            No companies found matching your filter.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#D5EBDD] bg-[#E8F7EF] text-[11px] font-bold uppercase tracking-wider text-[#086B43]">
                  <th className="py-3.5 px-5">Company</th>
                  <th className="py-3.5 px-4">Contact</th>
                  <th className="py-3.5 px-4">Industry &amp; Location</th>
                  <th className="py-3.5 px-4">Status</th>
                  <th className="py-3.5 px-5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2EAE5]/70">
                {companies.map((comp) => {
                  const isBusy = busyId === comp.id;
                  const statusBadge =
                    comp.status === 'Active'
                      ? 'bg-[#EAF8EF] text-[#086B43] border-[#CDEBD8]'
                      : comp.status === 'Pending'
                        ? 'bg-amber-50 text-amber-700 border-amber-200'
                        : 'bg-[#FDEDF0] text-rose-700 border-[#F6D2DA]';
                  return (
                    <tr key={comp.id} className="hover:bg-[#F0F9F4]/50 transition-colors">
                      <td className="py-4 px-5">
                        <div className="flex items-center gap-3">
                          <div className="w-10 h-10 rounded-xl bg-[#E8F7EF] text-[#086B43] flex items-center justify-center shrink-0">
                            <Building2 className="w-5 h-5" />
                          </div>
                          <div className="min-w-0">
                            <p className="font-bold text-[#111827] text-sm leading-snug">{comp.name}</p>
                            {comp.gstNumber && (
                              <p className="text-[11px] text-[#64748B] font-mono mt-0.5">GST: {comp.gstNumber}</p>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="py-4 px-4 space-y-1">
                        <p className="text-[#111827] flex items-center gap-1.5" title={comp.email}>
                          <Mail className="w-3.5 h-3.5 text-[#64748B] shrink-0" />
                          <span className="truncate max-w-[210px]">{comp.email}</span>
                        </p>
                        {comp.phone && (
                          <p className="text-[#64748B] flex items-center gap-1.5">
                            <Phone className="w-3.5 h-3.5 text-[#64748B] shrink-0" />
                            <span>{comp.phone}</span>
                          </p>
                        )}
                      </td>
                      <td className="py-4 px-4 space-y-1">
                        {comp.industrySector && (
                          <p className="text-[#111827] flex items-center gap-1.5">
                            <Briefcase className="w-3.5 h-3.5 text-[#64748B] shrink-0" />
                            <span>{comp.industrySector}</span>
                          </p>
                        )}
                        {(comp.city || comp.state) && (
                          <p className="text-[#64748B] flex items-center gap-1.5">
                            <MapPin className="w-3.5 h-3.5 text-[#64748B] shrink-0" />
                            <span>{[comp.city, comp.state].filter(Boolean).join(', ')}</span>
                          </p>
                        )}
                      </td>
                      <td className="py-4 px-4">
                        {comp.status === 'Active' || comp.status === 'Inactive' ? (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleStatusChange(comp, comp.status === 'Active' ? 'Inactive' : 'Active')}
                            title={`Click to set ${comp.status === 'Active' ? 'Inactive' : 'Active'}`}
                            className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-full text-[11px] font-bold border transition-all cursor-pointer disabled:opacity-50 ${
                              comp.status === 'Active'
                                ? 'bg-[#EAF8EF] text-[#086B43] border-[#CDEBD8] hover:bg-[#DCF2E6]'
                                : 'bg-slate-100 text-slate-600 border-slate-300 hover:bg-slate-200'
                            }`}
                          >
                            <span
                              className={`relative inline-flex h-4 w-7 items-center rounded-full transition-colors ${
                                comp.status === 'Active' ? 'bg-[#086B43]' : 'bg-slate-400'
                              }`}
                            >
                              <span
                                className={`inline-block h-3 w-3 transform rounded-full bg-white transition-transform ${
                                  comp.status === 'Active' ? 'translate-x-3.5' : 'translate-x-0.5'
                                }`}
                              />
                            </span>
                            {comp.status}
                          </button>
                        ) : (
                          <span className={`inline-block px-3 py-1 rounded-full text-[11px] font-bold border ${statusBadge}`}>
                            {comp.status}
                          </span>
                        )}
                      </td>
                      <td className="py-4 px-5 text-right">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            title="View Company Details"
                            onClick={() => setViewingCompany(comp)}
                            className="w-9 h-9 rounded-xl bg-[#F3F4F6] hover:bg-[#E5E7EB] text-[#374151] inline-flex items-center justify-center transition cursor-pointer"
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                          {comp.status === 'Pending' && (
                            <>
                              <button
                                type="button"
                                title="Accept Company"
                                disabled={isBusy}
                                onClick={() => void handleStatusChange(comp, 'Active')}
                                className="w-9 h-9 rounded-xl transition bg-[#086B43] hover:bg-[#065736] text-white inline-flex items-center justify-center cursor-pointer disabled:opacity-50"
                              >
                                <CheckCircle2 className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                title="Reject Company"
                                disabled={isBusy}
                                onClick={() => void handleStatusChange(comp, 'Rejected')}
                                className="w-9 h-9 rounded-xl border transition bg-white border-rose-200 text-rose-600 hover:bg-rose-50 inline-flex items-center justify-center cursor-pointer disabled:opacity-50"
                              >
                                <XCircle className="w-4 h-4" />
                              </button>
                            </>
                          )}
                          <button
                            type="button"
                            title="Delete Company"
                            disabled={isBusy}
                            onClick={() => setDeletingCompany(comp)}
                            className="w-9 h-9 rounded-xl border border-[#F6D2DA] bg-[#FDEDF0] hover:bg-[#FADCE3] text-rose-600 inline-flex items-center justify-center transition cursor-pointer disabled:opacity-50"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* View Company Details Modal */}
      {viewingCompany &&
        typeof document !== 'undefined' &&
        createPortal(
          <div className="fixed inset-0 z-[100] bg-slate-900/20 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 space-y-4 shadow-2xl border border-slate-200">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <Building2 className="w-4 h-4 text-emerald-600" />
                <span>{viewingCompany.name}</span>
              </h3>
              <button
                type="button"
                onClick={() => setViewingCompany(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-2 text-xs text-slate-600">
              <p><strong className="text-slate-900">Status:</strong> {viewingCompany.status}</p>
              <p><strong className="text-slate-900">Email:</strong> {viewingCompany.email}</p>
              {viewingCompany.phone && <p><strong className="text-slate-900">Phone:</strong> {viewingCompany.phone}</p>}
              {viewingCompany.gstNumber && <p><strong className="text-slate-900">GST:</strong> {viewingCompany.gstNumber}</p>}
              {viewingCompany.industrySector && <p><strong className="text-slate-900">Industry:</strong> {viewingCompany.industrySector}</p>}
              {(viewingCompany.city || viewingCompany.state) && (
                <p><strong className="text-slate-900">Location:</strong> {[viewingCompany.city, viewingCompany.state].filter(Boolean).join(', ')}</p>
              )}
              {viewingCompany.address && <p><strong className="text-slate-900">Address:</strong> {viewingCompany.address}</p>}
            </div>
            <div className="flex justify-end gap-2 pt-2">
              {viewingCompany.status === 'Pending' && (
                <>
                  <button
                    type="button"
                    disabled={busyId === viewingCompany.id}
                    onClick={async () => {
                      const target = viewingCompany;
                      setViewingCompany(null);
                      await handleStatusChange(target, 'Active');
                    }}
                    className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
                  >
                    Accept
                  </button>
                  <button
                    type="button"
                    disabled={busyId === viewingCompany.id}
                    onClick={async () => {
                      const target = viewingCompany;
                      setViewingCompany(null);
                      await handleStatusChange(target, 'Rejected');
                    }}
                    className="px-4 py-2 rounded-xl bg-rose-50 text-rose-600 border border-rose-200 hover:bg-rose-100 text-xs font-bold cursor-pointer"
                  >
                    Reject
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={() => setViewingCompany(null)}
                className="px-4 py-2 rounded-xl bg-slate-100 text-slate-700 text-xs font-bold cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>,
        document.body,
      )}

      {deletingCompany &&
        typeof document !== 'undefined' &&
        createPortal(
          <div className="fixed inset-0 z-[100] bg-slate-900/20 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl border border-slate-200 max-w-md w-full p-6 shadow-2xl space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-lg font-extrabold text-slate-900">Delete Company</h3>
                <p className="text-xs text-slate-500 mt-1">
                  Are you sure you want to delete <span className="font-bold text-slate-800">{deletingCompany.name}</span>? All associated users will also be removed.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDeletingCompany(null)}
                className="p-2 rounded-xl hover:bg-slate-100 text-slate-500 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={busyId === deletingCompany.id}
                onClick={() => setDeletingCompany(null)}
                className="px-4 py-2 rounded-xl bg-slate-100 text-slate-700 text-xs font-bold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busyId === deletingCompany.id}
                onClick={() => void handleDeleteCompany(deletingCompany)}
                className="px-4 py-2 rounded-xl bg-rose-600 text-white hover:bg-rose-700 text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                {busyId === deletingCompany.id ? 'Deleting...' : 'Delete'}
              </button>
            </div>
          </div>
        </div>,
        document.body,
      )}
      {createOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            onClick={() => !creating && setCreateOpen(false)}
            className="fixed inset-0 z-[100] bg-slate-900/30 backdrop-blur-xs flex items-center justify-center p-4"
          >
            <form
              noValidate
              onSubmit={handleCreateCompany}
              onClick={(e) => e.stopPropagation()}
              className="bg-white rounded-[24px] border border-[#E2EAE5] w-[calc(100%-32px)] max-w-[800px] max-h-[92dvh] shadow-2xl flex flex-col overflow-hidden"
            >
              {/* Fixed Decorative Mint-Green Header */}
              <div
                className="relative px-6 py-5 border-b border-[#D5EBDD] overflow-hidden shrink-0 flex items-center justify-between gap-4"
                style={{
                  background: 'linear-gradient(120deg, #E8F7EF 0%, #DCF2E6 65%, #D2EDE0 100%)',
                }}
              >
                <svg
                  viewBox="0 0 800 160"
                  preserveAspectRatio="none"
                  className="pointer-events-none select-none absolute inset-0 w-full h-full opacity-50"
                  aria-hidden="true"
                >
                  <path d="M0 115 C220 65, 480 145, 800 40 L800 160 L0 160 Z" fill="#FFFFFF" fillOpacity="0.45" />
                </svg>

                <div className="relative z-10 flex items-center gap-3.5 min-w-0">
                  <div className="w-11 h-11 rounded-xl bg-white/90 border border-[#C6E6D4] text-[#086B43] flex items-center justify-center shrink-0 shadow-2xs">
                    <Building2 className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-lg sm:text-xl font-bold text-[#111827] leading-tight">Create Company</h3>
                    <p className="text-xs sm:text-[13px] text-[#475569] mt-0.5">
                      Register &amp; activate a new company workspace
                    </p>
                  </div>
                </div>

                <div className="relative z-10 flex items-center gap-3 shrink-0">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src="/images/companies/create-company/company-modal-illustration.png"
                    alt=""
                    aria-hidden="true"
                    className="hidden sm:block h-[68px] w-auto object-contain select-none pointer-events-none"
                  />
                  <button
                    type="button"
                    disabled={creating}
                    onClick={() => setCreateOpen(false)}
                    aria-label="Close modal"
                    className="w-9 h-9 rounded-full bg-white/90 hover:bg-white border border-[#D5EBDD] text-[#475569] hover:text-[#111827] flex items-center justify-center transition cursor-pointer shadow-2xs"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Scrollable Form Body */}
              <div className="flex-1 min-h-0 overflow-y-auto px-6 py-5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {/* Company Name — full width */}
                  <div className="sm:col-span-2">
                    <label className="block text-[13px] font-semibold text-[#111827] mb-1.5">
                      Company Name <span className="text-rose-500">*</span>
                    </label>
                    <div className="relative">
                      <Building2 className="w-4 h-4 text-[#64748B] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        required
                        value={createForm.companyName}
                        onChange={(e) => {
                          setCreateForm((f) => ({ ...f, companyName: e.target.value }));
                          if (createErrors.companyName) setCreateErrors((er) => ({ ...er, companyName: '' }));
                        }}
                        placeholder="e.g. Acme Technologies Pvt Ltd"
                        className="w-full h-[45px] pl-10 pr-3.5 rounded-[10px] border border-[#DCE5E1] bg-[#F7F9FA] text-[14px] text-[#111827] placeholder:text-[#94A3B8] focus:bg-white focus:outline-none focus:border-[#086B43]"
                      />
                    </div>
                    {createErrors.companyName && (
                      <p className="text-xs text-rose-600 mt-1">{createErrors.companyName}</p>
                    )}
                  </div>

                  {/* Admin First Name | Admin Last Name */}
                  <div>
                    <label className="block text-[13px] font-semibold text-[#111827] mb-1.5">
                      Admin First Name <span className="text-rose-500">*</span>
                    </label>
                    <div className="relative">
                      <UserRound className="w-4 h-4 text-[#64748B] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        required
                        value={createForm.firstName}
                        onChange={(e) => {
                          setCreateForm((f) => ({ ...f, firstName: e.target.value }));
                          if (createErrors.firstName) setCreateErrors((er) => ({ ...er, firstName: '' }));
                        }}
                        placeholder="First name"
                        className="w-full h-[45px] pl-10 pr-3.5 rounded-[10px] border border-[#DCE5E1] bg-[#F7F9FA] text-[14px] text-[#111827] placeholder:text-[#94A3B8] focus:bg-white focus:outline-none focus:border-[#086B43]"
                      />
                    </div>
                    {createErrors.firstName && (
                      <p className="text-xs text-rose-600 mt-1">{createErrors.firstName}</p>
                    )}
                  </div>

                  <div>
                    <label className="block text-[13px] font-semibold text-[#111827] mb-1.5">
                      Admin Last Name <span className="text-rose-500">*</span>
                    </label>
                    <div className="relative">
                      <UserRound className="w-4 h-4 text-[#64748B] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        required
                        value={createForm.lastName}
                        onChange={(e) => {
                          setCreateForm((f) => ({ ...f, lastName: e.target.value }));
                          if (createErrors.lastName) setCreateErrors((er) => ({ ...er, lastName: '' }));
                        }}
                        placeholder="Last name"
                        className="w-full h-[45px] pl-10 pr-3.5 rounded-[10px] border border-[#DCE5E1] bg-[#F7F9FA] text-[14px] text-[#111827] placeholder:text-[#94A3B8] focus:bg-white focus:outline-none focus:border-[#086B43]"
                      />
                    </div>
                    {createErrors.lastName && (
                      <p className="text-xs text-rose-600 mt-1">{createErrors.lastName}</p>
                    )}
                  </div>

                  {/* Official Email | Phone */}
                  <div>
                    <label className="block text-[13px] font-semibold text-[#111827] mb-1.5">
                      Official Email <span className="text-rose-500">*</span>
                    </label>
                    <div className="relative">
                      <Mail className="w-4 h-4 text-[#64748B] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="email"
                        required
                        value={createForm.email}
                        onChange={(e) => {
                          setCreateForm((f) => ({ ...f, email: e.target.value }));
                          if (createErrors.email) setCreateErrors((er) => ({ ...er, email: '' }));
                        }}
                        placeholder="admin@company.com"
                        className="w-full h-[45px] pl-10 pr-3.5 rounded-[10px] border border-[#DCE5E1] bg-[#F7F9FA] text-[14px] text-[#111827] placeholder:text-[#94A3B8] focus:bg-white focus:outline-none focus:border-[#086B43]"
                      />
                    </div>
                    {createErrors.email && (
                      <p className="text-xs text-rose-600 mt-1">{createErrors.email}</p>
                    )}
                  </div>

                  <div>
                    <label className="block text-[13px] font-semibold text-[#111827] mb-1.5">Phone</label>
                    <div className="relative">
                      <Phone className="w-4 h-4 text-[#64748B] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        value={createForm.phone}
                        onChange={(e) => setCreateForm((f) => ({ ...f, phone: e.target.value }))}
                        placeholder="9876543210"
                        className="w-full h-[45px] pl-10 pr-3.5 rounded-[10px] border border-[#DCE5E1] bg-[#F7F9FA] text-[14px] text-[#111827] placeholder:text-[#94A3B8] focus:bg-white focus:outline-none focus:border-[#086B43]"
                      />
                    </div>
                  </div>

                  {/* Industry Sector | GST Number */}
                  <div>
                    <label className="block text-[13px] font-semibold text-[#111827] mb-1.5">
                      Industry Sector <span className="text-rose-500">*</span>
                    </label>
                    {industries.length > 0 ? (
                      <div className="relative">
                        <BriefcaseBusiness className="w-4 h-4 text-[#64748B] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none z-10" />
                        <ThemedSelect
                          value={createForm.industry}
                          onChange={(e) => {
                            setCreateForm((f) => ({ ...f, industry: e.target.value }));
                            if (createErrors.industry) setCreateErrors((er) => ({ ...er, industry: '' }));
                          }}
                          className="w-full h-[45px] pl-10 pr-3 rounded-[10px] border border-[#DCE5E1] bg-[#F7F9FA] text-[14px] font-medium text-[#111827]"
                        >
                          {industries.map((ind) => (
                            <option key={ind.code} value={ind.code}>
                              {ind.name}
                            </option>
                          ))}
                        </ThemedSelect>
                      </div>
                    ) : (
                      <div className="relative">
                        <BriefcaseBusiness className="w-4 h-4 text-[#64748B] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          type="text"
                          required
                          value={createForm.industry}
                          onChange={(e) => {
                            setCreateForm((f) => ({ ...f, industry: e.target.value }));
                            if (createErrors.industry) setCreateErrors((er) => ({ ...er, industry: '' }));
                          }}
                          placeholder="IT & Software Services"
                          className="w-full h-[45px] pl-10 pr-3.5 rounded-[10px] border border-[#DCE5E1] bg-[#F7F9FA] text-[14px] text-[#111827] placeholder:text-[#94A3B8] focus:bg-white focus:outline-none focus:border-[#086B43]"
                        />
                      </div>
                    )}
                    {createErrors.industry && (
                      <p className="text-xs text-rose-600 mt-1">{createErrors.industry}</p>
                    )}
                  </div>

                  <div>
                    <label className="block text-[13px] font-semibold text-[#111827] mb-1.5">GST Number</label>
                    <div className="relative">
                      <FileText className="w-4 h-4 text-[#64748B] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        value={createForm.gstNumber}
                        onChange={(e) => setCreateForm((f) => ({ ...f, gstNumber: e.target.value.toUpperCase() }))}
                        placeholder="24AAAAA0000A1Z5"
                        className="w-full h-[45px] pl-10 pr-3.5 rounded-[10px] border border-[#DCE5E1] bg-[#F7F9FA] text-[14px] text-[#111827] placeholder:text-[#94A3B8] focus:bg-white focus:outline-none focus:border-[#086B43] font-mono"
                      />
                    </div>
                  </div>

                  {/* City | State */}
                  <div>
                    <label className="block text-[13px] font-semibold text-[#111827] mb-1.5">City</label>
                    <div className="relative">
                      <MapPin className="w-4 h-4 text-[#64748B] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        value={createForm.city}
                        onChange={(e) => setCreateForm((f) => ({ ...f, city: e.target.value }))}
                        placeholder="Ahmedabad"
                        className="w-full h-[45px] pl-10 pr-3.5 rounded-[10px] border border-[#DCE5E1] bg-[#F7F9FA] text-[14px] text-[#111827] placeholder:text-[#94A3B8] focus:bg-white focus:outline-none focus:border-[#086B43]"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-[13px] font-semibold text-[#111827] mb-1.5">State</label>
                    <div className="relative">
                      <Map className="w-4 h-4 text-[#64748B] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        value={createForm.state}
                        onChange={(e) => setCreateForm((f) => ({ ...f, state: e.target.value }))}
                        placeholder="Gujarat"
                        className="w-full h-[45px] pl-10 pr-3.5 rounded-[10px] border border-[#DCE5E1] bg-[#F7F9FA] text-[14px] text-[#111827] placeholder:text-[#94A3B8] focus:bg-white focus:outline-none focus:border-[#086B43]"
                      />
                    </div>
                  </div>

                  {/* Address — full width */}
                  <div className="sm:col-span-2">
                    <label className="block text-[13px] font-semibold text-[#111827] mb-1.5">Address</label>
                    <div className="relative">
                      <MapPin className="w-4 h-4 text-[#64748B] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        value={createForm.address}
                        onChange={(e) => setCreateForm((f) => ({ ...f, address: e.target.value }))}
                        placeholder="Office address"
                        className="w-full h-[45px] pl-10 pr-3.5 rounded-[10px] border border-[#DCE5E1] bg-[#F7F9FA] text-[14px] text-[#111827] placeholder:text-[#94A3B8] focus:bg-white focus:outline-none focus:border-[#086B43]"
                      />
                    </div>
                  </div>

                  {/* Preserved Optional Admin Password */}
                  <div className="sm:col-span-2">
                    <label className="block text-[13px] font-semibold text-[#111827] mb-1.5">
                      Admin Password <span className="text-[#64748B] font-normal text-xs">(optional — auto-generated &amp; emailed if blank)</span>
                    </label>
                    <div className="relative">
                      <Lock className="w-4 h-4 text-[#64748B] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="password"
                        minLength={6}
                        value={createForm.password}
                        onChange={(e) => {
                          setCreateForm((f) => ({ ...f, password: e.target.value }));
                          if (createErrors.password) setCreateErrors((er) => ({ ...er, password: '' }));
                        }}
                        placeholder="Minimum 6 characters"
                        className="w-full h-[45px] pl-10 pr-3.5 rounded-[10px] border border-[#DCE5E1] bg-[#F7F9FA] text-[14px] text-[#111827] placeholder:text-[#94A3B8] focus:bg-white focus:outline-none focus:border-[#086B43]"
                      />
                    </div>
                    {createErrors.password && (
                      <p className="text-xs text-rose-600 mt-1">{createErrors.password}</p>
                    )}
                  </div>
                </div>
              </div>

              {/* Fixed Footer */}
              <div className="px-6 py-4 border-t border-[#E2EAE5] bg-white flex items-center justify-between gap-3 shrink-0">
                <button
                  type="button"
                  disabled={creating}
                  onClick={() => setCreateOpen(false)}
                  className="h-11 px-5 rounded-xl bg-white border border-[#DCE5E1] hover:bg-[#F7F9FA] text-[#111827] text-xs font-semibold cursor-pointer transition disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creating}
                  className="h-11 px-5 rounded-xl bg-[#086B43] hover:bg-[#065736] text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-xs cursor-pointer transition disabled:opacity-50"
                >
                  <Plus className="w-4 h-4" />
                  <span>{creating ? 'Creating...' : 'Create Company'}</span>
                </button>
              </div>
            </form>
          </div>,
          document.body,
        )}
    </div>
  );
};
