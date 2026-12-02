'use client';

import React, { useState, useEffect } from 'react';
import { BouncingDotsLoader } from '../common/BouncingDotsLoader';
import {
  Plus,
  Briefcase,
  Calendar,
  CalendarDays,
  CheckCircle2,
  ChevronDown,
  CircleCheck,
  UserPlus,
  X,
  MoreVertical,
  DollarSign,
  MapPin,
  FileSpreadsheet,
  Mail,
  Phone,
  Building2,
  Search,
  Award,
  FileText,
  UsersRound,
  UserRoundPlus,
  Edit2,
  Trash2,
  Eye,
  ExternalLink,
  Loader2,
  Send,
} from 'lucide-react';
import { JobOpening, Candidate, CandidateStatus, Department } from '../../types/hrms';
import { api } from '../../lib/api';
import { useSocket } from '../../context/SocketContext';
import { BulkCandidateImportModal } from '../modals/BulkCandidateImportModal';

interface RecruitmentModuleProps {
  jobs: JobOpening[];
  candidates: Candidate[];
  departments?: Department[];
  onRefresh: () => void;
  onImportCandidates?: (newCandidates: Candidate[]) => void;
}

export const RecruitmentModule: React.FC<RecruitmentModuleProps> = ({
  jobs,
  candidates,
  departments = [],
  onRefresh,
  onImportCandidates,
}) => {
  const { showToast } = useSocket();
  const [selectedJob, setSelectedJob] = useState<string>('ALL');

  // Modals state
  const [createJobModalOpen, setCreateJobModalOpen] = useState(false);
  const [addCandidateModalOpen, setAddCandidateModalOpen] = useState(false);
  const [importCandidatesModalOpen, setImportCandidatesModalOpen] = useState(false);
  const [interviewModalCand, setInterviewModalCand] = useState<Candidate | null>(null);

  // In-memory session candidates for frontend-only bulk import
  const [sessionImportedCandidates, setSessionImportedCandidates] = useState<Candidate[]>([]);

  // Combined candidates (existing backend candidates + session imported candidates)
  const allCandidates = React.useMemo(() => {
    const propIds = new Set(candidates.map((c) => c.id));
    const uniqueSession = sessionImportedCandidates.filter((c) => !propIds.has(c.id));
    return [...candidates, ...uniqueSession];
  }, [candidates, sessionImportedCandidates]);

  // Job Opening Edit & Delete states
  const [editingJob, setEditingJob] = useState<JobOpening | null>(null);
  const [editJobTitle, setEditJobTitle] = useState('');
  const [editJobLocation, setEditJobLocation] = useState('');
  const [editJobDescription, setEditJobDescription] = useState('');
  const [savingJobEdit, setSavingJobEdit] = useState(false);
  const [deletingJob, setDeletingJob] = useState<JobOpening | null>(null);
  const [deletingJobSubmitting, setDeletingJobSubmitting] = useState(false);
  const [publicJobData, setPublicJobData] = useState<any | null>(null);
  const [loadingPublicJob, setLoadingPublicJob] = useState(false);

  // Send Offer Letter Modal states
  const [offerLetterCand, setOfferLetterCand] = useState<Candidate | null>(null);
  const [offerDesignation, setOfferDesignation] = useState('');
  const [offerJoiningDate, setOfferJoiningDate] = useState('');
  const [offerLocation, setOfferLocation] = useState('Office Headquarters');
  const [offerBasicSalary, setOfferBasicSalary] = useState(50000);
  const [offerHra, setOfferHra] = useState(20000);
  const [offerAllowances, setOfferAllowances] = useState(10000);
  const [submittingOffer, setSubmittingOffer] = useState(false);

  useEffect(() => {
    const isAnyOpen =
      createJobModalOpen ||
      addCandidateModalOpen ||
      importCandidatesModalOpen ||
      !!interviewModalCand ||
      !!editingJob ||
      !!deletingJob ||
      !!publicJobData ||
      !!offerLetterCand;
    if (!isAnyOpen) return;
    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (createJobModalOpen) setCreateJobModalOpen(false);
        if (addCandidateModalOpen) setAddCandidateModalOpen(false);
        if (importCandidatesModalOpen) setImportCandidatesModalOpen(false);
        if (interviewModalCand) setInterviewModalCand(null);
        if (editingJob) setEditingJob(null);
        if (deletingJob) setDeletingJob(null);
        if (publicJobData) setPublicJobData(null);
        if (offerLetterCand) setOfferLetterCand(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = originalOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [
    createJobModalOpen,
    addCandidateModalOpen,
    importCandidatesModalOpen,
    interviewModalCand,
    editingJob,
    deletingJob,
    publicJobData,
    offerLetterCand,
  ]);

  // New Job Form State
  const [jobTitle, setJobTitle] = useState('');
  const [jobDepartment, setJobDepartment] = useState('Engineering & Technology');
  const [jobLocation, setJobLocation] = useState('Surat, Gujarat (Hybrid)');
  const [jobOpeningsCount, setJobOpeningsCount] = useState(1);
  const [jobSalaryRange, setJobSalaryRange] = useState('₹10,00,000 - ₹15,00,000');
  const [jobDescription, setJobDescription] = useState('');
  const [jobSubmitting, setJobSubmitting] = useState(false);

  // New Candidate Form State
  const [candFullName, setCandFullName] = useState('');
  const [candEmail, setCandEmail] = useState('');
  const [candPhone, setCandPhone] = useState('');
  const [candExperience, setCandExperience] = useState(3);
  const [candCurrentCompany, setCandCurrentCompany] = useState('');
  const [candSkills, setCandSkills] = useState('React, TypeScript, Node.js');
  const [candJobId, setCandJobId] = useState(jobs[0]?.id || 'job-1');
  const [candSubmitting, setCandSubmitting] = useState(false);

  // Interview Form State
  const [interviewRound, setInterviewRound] = useState('Technical Architecture Round');
  const [interviewerName, setInterviewerName] = useState('Technical Hiring Lead');
  const [interviewScheduledAt, setInterviewScheduledAt] = useState('2026-10-25 10:00 AM IST');
  const [interviewSubmitting, setInterviewSubmitting] = useState(false);

  // Convert to employee loading
  const [convertingId, setConvertingId] = useState<string | null>(null);

  // Active Stage Filter for candidate list
  const [selectedStage, setSelectedStage] = useState<CandidateStatus | 'ALL'>('ALL');
  const [candidateSearchQuery, setCandidateSearchQuery] = useState('');

  const stageCardsConfig: {
    stage: CandidateStatus | 'ALL';
    label: string;
    description: string;
    icon: any;
    color: string;
    bgLight: string;
    borderClass: string;
    textColor: string;
  }[] = [
    {
      stage: 'ALL',
      label: 'All Candidates',
      description: 'Total active applicants',
      icon: UsersRound,
      color: '#087C35',
      bgLight: 'bg-[#E8F5EC]',
      borderClass: 'border-[#CDE7D6]',
      textColor: 'text-[#087C35]',
    },
    {
      stage: 'Applied',
      label: 'Applied',
      description: 'New applications received',
      icon: FileText,
      color: '#087C35',
      bgLight: 'bg-[#E8F5EC]',
      borderClass: 'border-[#CDE7D6]',
      textColor: 'text-[#087C35]',
    },
    {
      stage: 'Screening',
      label: 'Screening',
      description: 'Profile & resume review',
      icon: Search,
      color: '#087C35',
      bgLight: 'bg-[#E8F5EC]',
      borderClass: 'border-[#CDE7D6]',
      textColor: 'text-[#087C35]',
    },
    {
      stage: 'Interview',
      label: 'Interview',
      description: 'Rounds in progress',
      icon: CalendarDays,
      color: '#087C35',
      bgLight: 'bg-[#E8F5EC]',
      borderClass: 'border-[#CDE7D6]',
      textColor: 'text-[#087C35]',
    },
    {
      stage: 'Offer',
      label: 'Offer Sent',
      description: 'Formal employment offers',
      icon: Award,
      color: '#087C35',
      bgLight: 'bg-[#E8F5EC]',
      borderClass: 'border-[#CDE7D6]',
      textColor: 'text-[#087C35]',
    },
    {
      stage: 'Hired',
      label: 'Hired & Onboarded',
      description: 'Staff roster converted',
      icon: CircleCheck,
      color: '#087C35',
      bgLight: 'bg-[#E8F5EC]',
      borderClass: 'border-[#CDE7D6]',
      textColor: 'text-[#087C35]',
    },
  ];

  const handleCreateJob = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!jobTitle.trim()) return;

    setJobSubmitting(true);
    try {
      const matchedDept = departments.find(
        (d) => d.name === jobDepartment || d.id === jobDepartment
      );
      await api.createJob({
        title: jobTitle,
        departmentId: matchedDept?.id,
        departmentName: matchedDept?.name || jobDepartment,
        location: jobLocation,
        openingsCount: Number(jobOpeningsCount),
        salaryRange: jobSalaryRange,
        description: jobDescription,
      });
      showToast?.({
        title: 'Job Opening Published',
        message: `${jobTitle} has been published to the careers roster.`,
        type: 'success',
      });
      setCreateJobModalOpen(false);
      setJobTitle('');
      setJobDescription('');
      onRefresh();
    } catch (err) {
      console.error(err);
    } finally {
      setJobSubmitting(false);
    }
  };

  const handleAddCandidate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!candFullName.trim() || !candEmail.trim()) return;

    setCandSubmitting(true);
    try {
      const selectedJobObj = jobs.find((j) => j.id === candJobId) || jobs[0];
      await api.createCandidate({
        jobId: candJobId,
        jobTitle: selectedJobObj?.title || 'Software Engineer',
        fullName: candFullName,
        email: candEmail,
        phone: candPhone,
        experienceYears: Number(candExperience),
        currentCompany: candCurrentCompany,
        skills: candSkills.split(',').map((s) => s.trim()),
      });
      showToast?.({
        title: 'Candidate Profile Added',
        message: `${candFullName} has entered the talent pipeline.`,
        type: 'success',
      });
      setAddCandidateModalOpen(false);
      setCandFullName('');
      setCandEmail('');
      setCandPhone('');
      onRefresh();
    } catch (err) {
      console.error(err);
    } finally {
      setCandSubmitting(false);
    }
  };

  const handleScheduleInterview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!interviewModalCand) return;

    setInterviewSubmitting(true);
    try {
      await api.scheduleInterview(interviewModalCand.id, {
        round: interviewRound,
        interviewerName,
        scheduledAt: interviewScheduledAt,
      });
      showToast?.({
        title: 'Interview Scheduled',
        message: `${interviewRound} scheduled for ${interviewModalCand.fullName}.`,
        type: 'success',
      });
      setInterviewModalCand(null);
      onRefresh();
    } catch (err) {
      console.error(err);
    } finally {
      setInterviewSubmitting(false);
    }
  };

  const handleStageChange = async (candidateId: string, newStage: CandidateStatus) => {
    // If it's a session-imported candidate, update directly in session memory
    const isSessionCand = sessionImportedCandidates.some((c) => c.id === candidateId);
    if (isSessionCand) {
      setSessionImportedCandidates((prev) =>
        prev.map((c) => (c.id === candidateId ? { ...c, status: newStage } : c))
      );
      showToast?.({
        title: 'Pipeline Updated',
        message: `Candidate moved to ${newStage} stage.`,
        type: 'info',
      });
      return;
    }

    try {
      await api.updateCandidateStatus(candidateId, newStage);
      showToast?.({
        title: 'Pipeline Updated',
        message: `Candidate moved to ${newStage} stage.`,
        type: 'info',
      });
      onRefresh();
    } catch (err) {
      console.error(err);
    }
  };

  const handleHireToEmployee = async (candidate: Candidate) => {
    setConvertingId(candidate.id);
    try {
      await api.convertCandidateToEmployee(candidate.id, 'HR Administration');
      showToast?.({
        title: 'Hired & Onboarded!',
        message: `${candidate.fullName} has been converted into an active employee roster.`,
        type: 'success',
      });
      onRefresh();
    } catch (err) {
      console.error(err);
    } finally {
      setConvertingId(null);
    }
  };

  // Open Edit Job Modal
  const handleOpenEditJob = (job: JobOpening) => {
    setEditingJob(job);
    setEditJobTitle(job.title);
    setEditJobLocation(job.location || '');
    setEditJobDescription(job.description || '');
  };

  // Save Edit Job (PATCH /openings/:id)
  const handleSaveEditJob = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingJob || !editJobTitle.trim()) return;
    setSavingJobEdit(true);
    try {
      await api.editOpening(editingJob.id, {
        title: editJobTitle.trim(),
        location: editJobLocation.trim(),
        description: editJobDescription.trim(),
      });
      showToast?.({
        type: 'success',
        title: 'Opening Updated',
        message: `${editJobTitle} details saved.`,
      });
      setEditingJob(null);
      onRefresh();
    } catch (err: any) {
      showToast?.({
        type: 'error',
        title: 'Update Failed',
        message: err.message || 'Could not update opening.',
      });
    } finally {
      setSavingJobEdit(false);
    }
  };

  // Delete Job (DELETE /openings/:id)
  const handleDeleteJob = async () => {
    if (!deletingJob) return;
    setDeletingJobSubmitting(true);
    try {
      await api.deleteOpening(deletingJob.id);
      showToast?.({
        type: 'success',
        title: 'Opening Deleted',
        message: `${deletingJob.title} has been removed.`,
      });
      setDeletingJob(null);
      onRefresh();
    } catch (err: any) {
      showToast?.({
        type: 'error',
        title: 'Delete Failed',
        message: err.message || 'Could not delete opening.',
      });
    } finally {
      setDeletingJobSubmitting(false);
    }
  };

  // View Public Job (GET /openings/:id/public)
  const handleViewPublicJob = async (job: JobOpening) => {
    setPublicJobData(job);
    setLoadingPublicJob(true);
    try {
      const data = await api.getPublicOpening(job.id);
      if (data) setPublicJobData(data);
    } catch (err) {
      console.warn('Could not load public opening details:', err);
    } finally {
      setLoadingPublicJob(false);
    }
  };

  // Open Offer Letter Modal
  const handleOpenOfferLetterModal = (cand: Candidate) => {
    setOfferLetterCand(cand);
    setOfferDesignation(cand.jobTitle || 'Software Engineer');
    setOfferJoiningDate(new Date(Date.now() + 14 * 86400000).toISOString().split('T')[0]);
    setOfferLocation('Surat, Gujarat');
    setOfferBasicSalary(50000);
    setOfferHra(20000);
    setOfferAllowances(10000);
  };

  // Submit Offer Letter (POST /applications/:id/offer)
  const handleSendOfferLetter = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!offerLetterCand) return;
    setSubmittingOffer(true);
    try {
      await api.sendOfferLetter(offerLetterCand.id, {
        designation: offerDesignation.trim(),
        joiningDate: offerJoiningDate,
        location: offerLocation.trim(),
        basicSalary: Number(offerBasicSalary),
        hra: Number(offerHra),
        allowances: Number(offerAllowances),
      });
      showToast?.({
        type: 'success',
        title: 'Offer Letter Dispatched',
        message: `Official offer letter sent to ${offerLetterCand.fullName} (${offerLetterCand.email}).`,
      });
      setOfferLetterCand(null);
      onRefresh();
    } catch (err: any) {
      showToast?.({
        type: 'error',
        title: 'Failed to Send Offer',
        message: err.message || 'Could not send offer letter.',
      });
    } finally {
      setSubmittingOffer(false);
    }
  };

  const handleImportSuccess = (
    newCandidates: Candidate[],
    summary: { importedCount: number; skippedCount: number; failedCount: number }
  ) => {
    setSessionImportedCandidates((prev) => [...prev, ...newCandidates]);
    onImportCandidates?.(newCandidates);
    showToast?.({
      title: 'Candidates Imported Successfully',
      message: `Imported ${summary.importedCount} candidates into Applied stage. ${summary.skippedCount} skipped, ${summary.failedCount} failed.`,
      type: 'success',
    });
  };

  const filteredCandidates = allCandidates.filter((c) => {
    if (selectedJob !== 'ALL' && c.jobId !== selectedJob) return false;
    return true;
  });

  // Filtered candidates for the bottom roster list
  const displayedCandidates = React.useMemo(() => {
    return filteredCandidates.filter((c) => {
      // 1. Stage filter
      if (selectedStage !== 'ALL' && c.status !== selectedStage) {
        return false;
      }
      // 2. Search query filter
      if (candidateSearchQuery.trim()) {
        const q = candidateSearchQuery.toLowerCase().trim();
        const matchName = (c.fullName || '').toLowerCase().includes(q);
        const matchEmail = (c.email || '').toLowerCase().includes(q);
        const matchPhone = (c.phone || '').toLowerCase().includes(q);
        const matchJob = (c.jobTitle || '').toLowerCase().includes(q);
        const matchCompany = (c.currentCompany || '').toLowerCase().includes(q);
        const matchSkills = (c.skills || []).some((s) => s.toLowerCase().includes(q));
        if (!matchName && !matchEmail && !matchPhone && !matchJob && !matchCompany && !matchSkills) {
          return false;
        }
      }
      return true;
    });
  }, [filteredCandidates, selectedStage, candidateSearchQuery]);

  return (
    <div className="space-y-5 w-full select-none animate-in fade-in relative">
      {/* Top Action Section: Left Heading, Right Controls */}
      <div className="relative rounded-2xl px-1 pt-1 pb-1 overflow-hidden">
        <img
          src="/images/recruitment/recruitment-header-wave.png"
          alt=""
          aria-hidden="true"
          className="pointer-events-none select-none absolute -top-2 -left-2 w-44 opacity-40 mix-blend-multiply"
        />
        <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#E8F5EC] border border-[#CDE7D6] text-[#087C35] flex items-center justify-center shrink-0">
              <UsersRound className="w-5 h-5" strokeWidth={2} />
            </div>
            <div className="min-w-0">
              <h2 className="text-lg sm:text-xl font-extrabold text-[#182820] tracking-tight leading-tight">
                Candidate Pipeline Stages
              </h2>
              <p className="text-[11.5px] text-[#68766F] mt-0.5 leading-snug">
                Click any stage card below to filter candidates in the roster.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap lg:flex-nowrap items-center gap-2 shrink-0">
            <div className="relative shrink-0">
              <select
                id="select-job-requisition-filter"
                value={selectedJob}
                onChange={(e) => setSelectedJob(e.target.value)}
                className="appearance-none pl-3 pr-7 py-2 rounded-xl border border-[#E1E8E4] text-xs font-semibold text-[#182820] bg-white hover:border-[#95D5B2] focus:outline-none focus:border-[#087C35] shadow-2xs cursor-pointer whitespace-nowrap"
              >
                <option value="ALL">All Requisitions ({jobs.length})</option>
                {jobs.map((job) => (
                  <option key={job.id} value={job.id}>
                    {job.title}
                  </option>
                ))}
              </select>
              <ChevronDown className="w-3.5 h-3.5 text-[#68766F] pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2" strokeWidth={2} />
            </div>

            <button
              id="btn-import-candidates-modal"
              type="button"
              onClick={() => setImportCandidatesModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white hover:bg-[#F2F8F5] text-[#182820] hover:text-[#065D35] border border-[#E1E8E4] hover:border-[#95D5B2] text-xs font-bold transition shadow-2xs cursor-pointer whitespace-nowrap shrink-0 focus:outline-none"
              title="Import multiple candidates from Excel (.xlsx) or CSV"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-[#087C35] shrink-0" strokeWidth={2} />
              <span>Import Candidates</span>
            </button>

            <button
              id="btn-add-candidate-modal"
              type="button"
              onClick={() => setAddCandidateModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white hover:bg-[#F2F8F5] text-[#182820] hover:text-[#065D35] border border-[#E1E8E4] hover:border-[#95D5B2] text-xs font-bold transition shadow-2xs cursor-pointer whitespace-nowrap shrink-0 focus:outline-none"
            >
              <UserRoundPlus className="w-3.5 h-3.5 text-[#087C35] shrink-0" strokeWidth={2} />
              <span>Add Candidate</span>
            </button>

            <button
              id="btn-create-job-modal"
              type="button"
              onClick={() => setCreateJobModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-gradient-to-r from-[#087C35] to-[#065D35] hover:opacity-95 text-white text-xs font-bold transition shadow-xs cursor-pointer whitespace-nowrap shrink-0 focus:outline-none"
            >
              <Plus className="w-3.5 h-3.5 shrink-0" strokeWidth={2.2} />
              <span>Create Job Opening</span>
            </button>
          </div>
        </div>
      </div>

      {/* Published Requisitions Cards */}
      {jobs.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {jobs.map((job) => (
          <div
            key={job.id}
            className="p-5 rounded-2xl bg-white border border-slate-200/90 shadow-2xs hover:shadow-xs transition flex flex-col justify-between"
          >
            <div>
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-800">
                  {job.departmentName}
                </span>
                <span className="text-xs font-bold text-slate-900 font-mono">
                  {job.salaryRange}
                </span>
              </div>
              <h3 className="font-bold text-sm text-slate-900 mt-2.5">{job.title}</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                {job.location} • {job.experienceLevel} • {job.openingsCount} Openings
              </p>
              <p className="text-xs text-slate-600 mt-2 line-clamp-2 leading-relaxed">
                {job.description}
              </p>
            </div>
            <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
              <span className="font-semibold text-slate-700">{job.applicantCount || 0} Applicants</span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => handleViewPublicJob(job)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition cursor-pointer"
                  title="View Public Opening"
                >
                  <Eye className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => handleOpenEditJob(job)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-blue-600 hover:bg-blue-50 transition cursor-pointer"
                  title="Edit Opening"
                >
                  <Edit2 className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setDeletingJob(job)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition cursor-pointer"
                  title="Delete Opening"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
                <button
                  onClick={() => setSelectedJob(job.id)}
                  className="text-xs font-bold text-[#2d6a4f] hover:text-[#1b4332] hover:underline cursor-pointer ml-1"
                >
                  Pipeline &rarr;
                </button>
              </div>
            </div>
          </div>
        ))}
        </div>
      )}

      {/* =========================================================================
          TOP STAGE OVERVIEW CARDS (CLICK TO FILTER CANDIDATES BELOW)
          ========================================================================= */}
      <div className="space-y-3">
        <div className="flex justify-end px-1">
          <span className="text-[11px] font-bold text-[#065D35] bg-[#E8F5EC] px-3 py-1 rounded-full border border-[#CDE7D6]">
            Active Filter: {selectedStage === 'ALL' ? 'All Candidates' : selectedStage} (
            {selectedStage === 'ALL'
              ? filteredCandidates.length
              : filteredCandidates.filter((c) => c.status === selectedStage).length}
            )
          </span>
        </div>

        {/* 6 Stage Summary Cards */}
        <div className="grid grid-cols-1 min-[440px]:grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3.5">
          {stageCardsConfig.map((cfg) => {
            const isSelected = selectedStage === cfg.stage;
            const count =
              cfg.stage === 'ALL'
                ? filteredCandidates.length
                : filteredCandidates.filter((c) => c.status === cfg.stage).length;
            const totalCount = filteredCandidates.length;
            const percentage = totalCount > 0 ? Math.round((count / totalCount) * 100) : 0;
            const Icon = cfg.icon;

            return (
              <div
                key={cfg.stage}
                onClick={() => setSelectedStage(cfg.stage)}
                className={`p-4 rounded-2xl border transition-all duration-200 cursor-pointer flex flex-col justify-between group select-none h-full ${
                  isSelected
                    ? 'border-[1.5px] border-[#065D35] bg-[#F2F8F5] shadow-sm ring-2 ring-[#087C35]/15'
                    : 'border-[#E1E8E4] bg-white hover:border-[#95D5B2] hover:bg-[#F2F8F5]/50 hover:-translate-y-0.5 shadow-2xs hover:shadow-sm'
                }`}
              >
                <div className="flex items-center justify-between mb-3">
                  <div
                    className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 border ${cfg.bgLight} ${cfg.borderClass} ${cfg.textColor}`}
                  >
                    <Icon className="w-4 h-4" strokeWidth={2} />
                  </div>
                  {isSelected ? (
                    <span className="w-2.5 h-2.5 rounded-full bg-[#087C35] ring-4 ring-[#087C35]/20" />
                  ) : (
                    <span className="text-[11px] font-bold text-[#68766F] bg-[#F4F7F5] px-2 py-0.5 rounded-md">
                      {percentage}%
                    </span>
                  )}
                </div>

                <div>
                  <span className="text-[11px] font-bold uppercase tracking-wide text-[#182820] block leading-snug">
                    {cfg.label}
                  </span>
                  <div className="flex items-baseline gap-1.5 mt-1">
                    <span
                      className={`text-2xl font-bold tracking-tight ${
                        isSelected ? 'text-[#065D35]' : 'text-[#182820]'
                      }`}
                    >
                      {count}
                    </span>
                    <span className="text-[11px] font-medium text-[#68766F]">Candidates</span>
                  </div>
                </div>

                <div className="mt-3 pt-2.5 border-t border-[#EEF4F0] flex items-center justify-between gap-1.5 text-[10.5px]">
                  <span className="text-[#68766F] font-medium leading-snug">{cfg.description}</span>
                  {isSelected && (
                    <span className="text-[9.5px] font-bold text-[#065D35] bg-white px-2 py-0.5 rounded-md border border-[#CDE7D6] shrink-0">
                      Selected
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* =========================================================================
          BOTTOM CANDIDATE LIST (DYNAMICALLY FILTERED BY CLICKED CARD)
          ========================================================================= */}
      <div className="bg-white rounded-3xl border border-[#E1E8E4] shadow-sm p-5 sm:p-6 space-y-5">
        {/* Section Header: Title, Active Filter Badge & Search Filter */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[#EEF4F0]">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#087C35] to-[#065D35] text-white flex items-center justify-center shrink-0 shadow-xs">
              <UsersRound className="w-5 h-5" strokeWidth={2} />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-base font-extrabold text-[#182820] tracking-tight">
                  {selectedStage === 'ALL'
                    ? 'All Pipeline Candidates'
                    : `${selectedStage} Candidates`}
                </h3>
                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[#E8F5EC] text-[#065D35] border border-[#CDE7D6]">
                  {displayedCandidates.length}{' '}
                  {displayedCandidates.length === 1 ? 'Applicant' : 'Applicants'}
                </span>
              </div>
              <p className="text-xs text-[#68766F] mt-0.5">
                {selectedStage === 'ALL'
                  ? 'Complete list of all candidate records across all stages.'
                  : `Showing candidates currently in the ${selectedStage} stage. Click any stage card above to change.`}
              </p>
            </div>
          </div>

          {/* Search & Reset Controls */}
          <div className="flex flex-wrap items-center gap-2.5 w-full sm:w-auto">
            <div className="relative flex-1 sm:w-64">
              <Search className="w-4 h-4 text-[#68766F] absolute left-3 top-1/2 -translate-y-1/2" strokeWidth={2} />
              <input
                type="text"
                placeholder="Search candidate name, email, skills..."
                value={candidateSearchQuery}
                onChange={(e) => setCandidateSearchQuery(e.target.value)}
                className="w-full pl-9 pr-8 py-2 rounded-xl border border-[#E1E8E4] text-xs bg-[#F4F7F5] text-[#182820] placeholder:text-[#68766F] focus:bg-white focus:border-[#087C35] focus:outline-hidden"
              />
              {candidateSearchQuery && (
                <button
                  type="button"
                  onClick={() => setCandidateSearchQuery('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#68766F] hover:text-[#182820] cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {selectedStage !== 'ALL' && (
              <button
                type="button"
                onClick={() => setSelectedStage('ALL')}
                className="px-3 py-2 rounded-xl border border-[#E1E8E4] bg-[#F4F7F5] hover:bg-white text-[#182820] text-xs font-semibold transition cursor-pointer flex items-center gap-1 shadow-2xs"
              >
                <X className="w-3.5 h-3.5" />
                <span>View All Stages</span>
              </button>
            )}
          </div>
        </div>

        {/* Candidate List Container */}
        {displayedCandidates.length === 0 ? (
          <div className="relative overflow-hidden text-center py-12 px-4 rounded-2xl bg-gradient-to-b from-[#F4FAF7] to-[#E9F5EE] border border-[#DCEEE3]">
            <img
              src="/images/recruitment/recruitment-bottom-wave-left.png"
              alt=""
              aria-hidden="true"
              className="pointer-events-none select-none absolute bottom-0 left-0 w-44 sm:w-56 opacity-90"
            />
            <img
              src="/images/recruitment/recruitment-bottom-wave-right.png"
              alt=""
              aria-hidden="true"
              className="pointer-events-none select-none absolute bottom-0 right-0 w-44 sm:w-56 opacity-90"
            />
            <div className="relative z-10 max-w-md mx-auto">
              <img
                src="/images/recruitment/empty-pipeline-illustration.png"
                alt="No candidates found"
                className="w-32 sm:w-40 h-auto mx-auto mb-3"
              />
              <h4 className="text-base font-extrabold text-[#182820]">
                {selectedStage === 'ALL'
                  ? 'No candidates found in pipeline'
                  : `No candidates found in "${selectedStage}" stage`}
              </h4>
              <p className="text-xs text-[#68766F] mt-1">
                {candidateSearchQuery
                  ? 'No candidates match your search query. Try clearing the search.'
                  : 'There are no candidates available for the selected filter.'}
              </p>
              <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setAddCandidateModalOpen(true)}
                  className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-full bg-white hover:bg-[#E8F5EC] text-[#065D35] border border-[#95D5B2] text-xs font-bold shadow-xs transition cursor-pointer"
                >
                  <Plus className="w-4 h-4 text-[#087C35]" strokeWidth={2.2} />
                  <span>Add Candidate</span>
                </button>
                {selectedStage !== 'ALL' && (
                  <button
                    type="button"
                    onClick={() => setSelectedStage('ALL')}
                    className="px-4 py-2.5 rounded-full border border-[#E1E8E4] bg-white/80 hover:bg-white text-xs font-bold text-[#182820] cursor-pointer"
                  >
                    View All Candidates
                  </button>
                )}
                {candidateSearchQuery && (
                  <button
                    type="button"
                    onClick={() => setCandidateSearchQuery('')}
                    className="px-4 py-2.5 rounded-full border border-[#E1E8E4] bg-white/80 hover:bg-white text-xs font-bold text-[#182820] cursor-pointer"
                  >
                    Clear Search
                  </button>
                )}
              </div>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            {displayedCandidates.map((cand) => (
              <div
                key={cand.id}
                className="p-4 sm:p-4.5 rounded-2xl border border-slate-200/90 hover:border-[#95d5b2] hover:bg-[#d8f3dc]/10 transition-all bg-white flex flex-col lg:flex-row lg:items-center justify-between gap-4 shadow-2xs"
              >
                {/* Left: Avatar, Name, Job Title, Contact, Skills */}
                <div className="flex items-start gap-3.5 min-w-0">
                  <div className="w-12 h-12 rounded-2xl bg-[#d8f3dc] border border-[#95d5b2] text-[#1b4332] flex items-center justify-center font-black text-sm shrink-0 shadow-2xs">
                    {cand.fullName
                      .split(' ')
                      .map((n) => n[0])
                      .slice(0, 2)
                      .join('')
                      .toUpperCase() || 'CD'}
                  </div>

                  <div className="min-w-0 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <h4 className="text-sm font-black text-slate-900 truncate">
                        {cand.fullName}
                      </h4>
                      <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-slate-200">
                        <Briefcase className="w-3 h-3 text-slate-500" />
                        <span>{cand.jobTitle}</span>
                      </span>
                      <span className="text-[10px] font-mono font-bold px-1.5 py-0.2 rounded bg-slate-100 text-slate-600 border border-slate-200">
                        {cand.experienceYears}y exp
                      </span>
                      {cand.source && (
                        <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-slate-100 text-slate-500 border border-slate-200">
                          {cand.source}
                        </span>
                      )}
                    </div>

                    {/* Contact & Company Info */}
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500 font-medium">
                      {cand.email && (
                        <a
                          href={`mailto:${cand.email}`}
                          className="flex items-center gap-1 hover:text-[#1b4332] hover:underline"
                        >
                          <Mail className="w-3.5 h-3.5 text-slate-400" />
                          <span>{cand.email}</span>
                        </a>
                      )}
                      {cand.phone && (
                        <a
                          href={`tel:${cand.phone}`}
                          className="flex items-center gap-1 hover:text-[#1b4332] hover:underline"
                        >
                          <Phone className="w-3.5 h-3.5 text-slate-400" />
                          <span>{cand.phone}</span>
                        </a>
                      )}
                      {cand.currentCompany && (
                        <span className="flex items-center gap-1 text-slate-600">
                          <Building2 className="w-3.5 h-3.5 text-slate-400" />
                          <span>{cand.currentCompany}</span>
                        </span>
                      )}
                      {cand.appliedDate && (
                        <span className="text-[11px] text-slate-400">
                          Applied: {cand.appliedDate}
                        </span>
                      )}
                    </div>

                    {/* Skills pills */}
                    {cand.skills && cand.skills.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1 pt-0.5">
                        {cand.skills.map((skill) => (
                          <span
                            key={skill}
                            className="px-2 py-0.5 rounded-md bg-[#f8f9fa] text-slate-700 border border-slate-200/80 text-[10px] font-medium"
                          >
                            {skill}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                {/* Right: Stage Switcher & Context Action Buttons */}
                <div className="flex flex-wrap items-center justify-between lg:justify-end gap-2.5 pt-3 lg:pt-0 border-t lg:border-t-0 border-slate-100 shrink-0">
                  {/* Stage Dropdown */}
                  <div className="flex items-center gap-1.5">
                    <span className="text-[11px] font-bold text-slate-500">Stage:</span>
                    <select
                      value={cand.status}
                      onChange={(e) =>
                        handleStageChange(cand.id, e.target.value as CandidateStatus)
                      }
                      className={`text-xs font-bold px-3 py-1.5 rounded-xl border transition cursor-pointer focus:outline-hidden ${
                        cand.status === 'Applied'
                          ? 'bg-sky-50 text-sky-800 border-sky-200'
                          : cand.status === 'Screening'
                            ? 'bg-amber-50 text-amber-800 border-amber-200'
                            : cand.status === 'Interview'
                              ? 'bg-purple-50 text-purple-800 border-purple-200'
                              : cand.status === 'Offer'
                                ? 'bg-orange-50 text-orange-800 border-orange-200'
                                : cand.status === 'Hired'
                                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                  : 'bg-slate-50 text-slate-700 border-slate-200'
                      }`}
                    >
                      <option value="Applied">Applied</option>
                      <option value="Screening">Screening</option>
                      <option value="Interview">Interview</option>
                      <option value="Offer">Offer</option>
                      <option value="Hired">Hired</option>
                    </select>
                  </div>

                  {/* Stage Context Actions */}
                  {cand.status === 'Interview' && (
                    <button
                      id={`btn-schedule-interview-${cand.id}`}
                      type="button"
                      onClick={() => setInterviewModalCand(cand)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-xs font-bold transition shadow-2xs cursor-pointer"
                    >
                      <Calendar className="w-3.5 h-3.5" />
                      <span>Schedule Interview</span>
                    </button>
                  )}

                  {cand.status === 'Offer' && (
                    <button
                      type="button"
                      onClick={() => handleOpenOfferLetterModal(cand)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-xs font-bold transition shadow-2xs cursor-pointer"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>Send Offer Letter</span>
                    </button>
                  )}

                  {(cand.status === 'Offer' || cand.status === 'Hired') && (
                    <button
                      id={`btn-hire-${cand.id}`}
                      type="button"
                      disabled={convertingId === cand.id}
                      onClick={() => handleHireToEmployee(cand)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#2d6a4f] hover:bg-[#1b4332] text-white text-xs font-bold transition shadow-2xs cursor-pointer disabled:opacity-50"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>
                        {convertingId === cand.id ? 'Converting...' : 'Convert to Staff'}
                      </span>
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* CREATE JOB MODAL */}
      {createJobModalOpen && (
        <div
          id="create-job-modal"
          onClick={(e) => {
            if (e.target === e.currentTarget) setCreateJobModalOpen(false);
          }}
          className="fixed inset-0 z-[100] flex items-center justify-center p-3 sm:p-4 bg-white/45 backdrop-blur-md animate-in fade-in duration-200 cursor-pointer"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl sm:rounded-3xl max-w-lg w-full shadow-2xl border border-slate-200/80 overflow-hidden cursor-default transition-all my-auto max-h-[90vh] flex flex-col"
          >
            <div className="p-4 sm:p-5 border-b border-slate-100 flex items-center justify-between gap-3 shrink-0 bg-white">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center font-bold shrink-0">
                  <Briefcase className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-base sm:text-lg font-bold text-slate-900 truncate">Publish New Job Opening</h3>
                  <p className="text-xs text-slate-500 truncate mt-0.5">Define position details &amp; requirements</p>
                </div>
              </div>
              <button
                onClick={() => setCreateJobModalOpen(false)}
                className="p-2 rounded-xl text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateJob} className="flex-1 flex flex-col overflow-hidden">
              <div className="p-4 sm:p-6 overflow-y-auto space-y-3.5 text-xs flex-1">
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1.5">
                    Job Title *
                  </label>
                  <input
                    id="input-job-title"
                    type="text"
                    required
                    value={jobTitle}
                    onChange={(e) => setJobTitle(e.target.value)}
                    placeholder="e.g. Senior AI Engineer"
                    className="w-full px-3.5 py-2.5 text-xs sm:text-sm rounded-xl border border-slate-200 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 text-slate-800"
                  />
                </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-semibold text-slate-700 block mb-1">
                    Department
                  </label>
                  <select
                    id="select-job-department"
                    value={jobDepartment}
                    onChange={(e) => setJobDepartment(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 bg-slate-50 text-slate-800"
                  >
                    {departments.length > 0 ? (
                      departments.map((d) => (
                        <option key={d.id} value={d.name}>
                          {d.name}
                        </option>
                      ))
                    ) : (
                      <>
                        <option value="Engineering & Technology">Engineering & Technology</option>
                        <option value="Product & UX Design">Product & UX Design</option>
                        <option value="Administration & Management">Administration</option>
                      </>
                    )}
                  </select>
                </div>
                <div>
                  <label className="text-xs font-semibold text-slate-700 block mb-1">
                    Openings Count
                  </label>
                  <input
                    id="input-job-openings"
                    type="number"
                    min="1"
                    value={jobOpeningsCount}
                    onChange={(e) => setJobOpeningsCount(Number(e.target.value))}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 bg-slate-50"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-semibold text-slate-700 block mb-1">
                    Location
                  </label>
                  <input
                    id="input-job-location"
                    type="text"
                    value={jobLocation}
                    onChange={(e) => setJobLocation(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 bg-slate-50"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-slate-700 block mb-1">
                    Salary Band
                  </label>
                  <input
                    id="input-job-salary"
                    type="text"
                    value={jobSalaryRange}
                    onChange={(e) => setJobSalaryRange(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 bg-slate-50"
                  />
                </div>
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-700 block mb-1">
                  Description & Requirements
                </label>
                <textarea
                  id="input-job-description"
                  rows={3}
                  value={jobDescription}
                  onChange={(e) => setJobDescription(e.target.value)}
                  placeholder="Outline responsibilities and key requirements..."
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 bg-slate-50"
                />
              </div>

              </div>

              <div className="p-4 bg-slate-50/80 border-t border-slate-100 flex items-center justify-end gap-2.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setCreateJobModalOpen(false)}
                  className="px-4 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-semibold text-xs sm:text-sm transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  id="btn-submit-create-job"
                  type="submit"
                  disabled={jobSubmitting}
                  className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 active:scale-95 text-white font-bold text-xs sm:text-sm shadow-xs transition-all cursor-pointer disabled:opacity-50"
                >
                  {jobSubmitting ? 'Publishing...' : 'Publish Opening'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ADD CANDIDATE MODAL */}
      {addCandidateModalOpen && (
        <div
          id="add-candidate-modal"
          onClick={(e) => {
            if (e.target === e.currentTarget) setAddCandidateModalOpen(false);
          }}
          className="fixed inset-0 z-[100] flex items-center justify-center p-3 sm:p-4 bg-white/45 backdrop-blur-md animate-in fade-in duration-200 cursor-pointer"
        >
          <div onClick={(e) => e.stopPropagation()} className="bg-white rounded-2xl sm:rounded-3xl max-w-lg w-full shadow-2xl border border-slate-200/80 overflow-hidden cursor-default transition-all my-auto max-h-[90vh] flex flex-col">
            <div className="p-4 sm:p-5 border-b border-slate-100 flex items-center justify-between gap-3 shrink-0 bg-white">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
                  <UserPlus className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base sm:text-lg font-bold text-slate-900 truncate">Add Candidate to Pipeline</h3>
                  <p className="text-xs text-slate-500 mt-0.5">Register a new applicant into recruitment stages</p>
                </div>
              </div>
              <button
                onClick={() => setAddCandidateModalOpen(false)}
                className="p-2 rounded-xl text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleAddCandidate} className="flex flex-col flex-1 min-h-0">
              <div className="p-4 sm:p-6 overflow-y-auto space-y-4 text-xs sm:text-sm flex-1">
                <div>
                  <label className="text-xs font-semibold text-slate-700 block mb-1.5">
                    Target Job Opening *
                  </label>
                  <select
                    value={candJobId}
                    onChange={(e) => setCandJobId(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-xs sm:text-sm rounded-xl border border-slate-200 bg-white text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
                  >
                    {jobs.map((j) => (
                      <option key={j.id} value={j.id}>
                        {j.title}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="text-xs font-semibold text-slate-700 block mb-1.5">
                    Full Name *
                  </label>
                  <input
                    id="input-cand-fullname"
                    type="text"
                    required
                    value={candFullName}
                    onChange={(e) => setCandFullName(e.target.value)}
                    placeholder="e.g. Lucas Scott"
                    className="w-full px-3.5 py-2.5 text-xs sm:text-sm rounded-xl border border-slate-200 bg-white text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs font-semibold text-slate-700 block mb-1.5">Email *</label>
                    <input
                      id="input-cand-email"
                      type="email"
                      required
                      value={candEmail}
                      onChange={(e) => setCandEmail(e.target.value)}
                      placeholder="candidate@example.com"
                      className="w-full px-3.5 py-2.5 text-xs sm:text-sm rounded-xl border border-slate-200 bg-white text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-slate-700 block mb-1.5">Phone</label>
                    <input
                      id="input-cand-phone"
                      type="text"
                      value={candPhone}
                      onChange={(e) => setCandPhone(e.target.value)}
                      placeholder="+91 98765 00000"
                      className="w-full px-3.5 py-2.5 text-xs sm:text-sm rounded-xl border border-slate-200 bg-white text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs font-semibold text-slate-700 block mb-1.5">
                      Experience (Years)
                    </label>
                    <input
                      type="number"
                      min="0"
                      value={candExperience}
                      onChange={(e) => setCandExperience(Number(e.target.value))}
                      className="w-full px-3.5 py-2.5 text-xs sm:text-sm rounded-xl border border-slate-200 bg-white text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-slate-700 block mb-1.5">
                      Current Company
                    </label>
                    <input
                      type="text"
                      value={candCurrentCompany}
                      onChange={(e) => setCandCurrentCompany(e.target.value)}
                      placeholder="e.g. Acme Corp"
                      className="w-full px-3.5 py-2.5 text-xs sm:text-sm rounded-xl border border-slate-200 bg-white text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
                    />
                  </div>
                </div>

                <div>
                  <label className="text-xs font-semibold text-slate-700 block mb-1.5">Skills</label>
                  <input
                    type="text"
                    value={candSkills}
                    onChange={(e) => setCandSkills(e.target.value)}
                    placeholder="Comma-separated (e.g. React, NestJS, TypeScript)"
                    className="w-full px-3.5 py-2.5 text-xs sm:text-sm rounded-xl border border-slate-200 bg-white text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
                  />
                </div>
              </div>

              <div className="p-4 bg-slate-50/80 border-t border-slate-100 flex items-center justify-end gap-2.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setAddCandidateModalOpen(false)}
                  className="px-4 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-semibold text-xs sm:text-sm transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  id="btn-submit-add-candidate"
                  type="submit"
                  disabled={candSubmitting}
                  className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 active:scale-95 text-white font-bold text-xs sm:text-sm shadow-xs transition-all cursor-pointer disabled:opacity-50"
                >
                  {candSubmitting ? 'Adding...' : 'Add to Pipeline'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* SCHEDULE INTERVIEW MODAL */}
      {interviewModalCand && (
        <div
          id="schedule-interview-modal"
          onClick={(e) => {
            if (e.target === e.currentTarget) setInterviewModalCand(null);
          }}
          className="fixed inset-0 z-[100] flex items-center justify-center p-3 sm:p-4 bg-white/45 backdrop-blur-md animate-in fade-in duration-200 cursor-pointer"
        >
          <div onClick={(e) => e.stopPropagation()} className="bg-white rounded-2xl sm:rounded-3xl max-w-lg w-full shadow-2xl border border-slate-200/80 overflow-hidden cursor-default transition-all my-auto max-h-[90vh] flex flex-col">
            <div className="p-4 sm:p-5 border-b border-slate-100 flex items-center justify-between gap-3 shrink-0 bg-white">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
                  <Calendar className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base sm:text-lg font-bold text-slate-900 truncate">Schedule Interview Round</h3>
                  <p className="text-xs text-slate-500 truncate mt-0.5">Candidate: {interviewModalCand.fullName}</p>
                </div>
              </div>
              <button
                onClick={() => setInterviewModalCand(null)}
                className="p-2 rounded-xl text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleScheduleInterview} className="flex flex-col flex-1 min-h-0">
              <div className="p-4 sm:p-6 overflow-y-auto space-y-4 text-xs sm:text-sm flex-1">
                <div>
                  <label className="text-xs font-semibold text-slate-700 block mb-1.5">
                    Interview Round *
                  </label>
                  <input
                    id="input-interview-round"
                    type="text"
                    required
                    value={interviewRound}
                    onChange={(e) => setInterviewRound(e.target.value)}
                    placeholder="e.g., Technical Round 1"
                    className="w-full px-3.5 py-2.5 text-xs sm:text-sm rounded-xl border border-slate-200 bg-white text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                  />
                </div>

                <div>
                  <label className="text-xs font-semibold text-slate-700 block mb-1.5">
                    Interviewer Name & Role *
                  </label>
                  <input
                    id="input-interviewer-name"
                    type="text"
                    required
                    value={interviewerName}
                    onChange={(e) => setInterviewerName(e.target.value)}
                    placeholder="e.g., Jane Doe (Tech Lead)"
                    className="w-full px-3.5 py-2.5 text-xs sm:text-sm rounded-xl border border-slate-200 bg-white text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                  />
                </div>

                <div>
                  <label className="text-xs font-semibold text-slate-700 block mb-1.5">
                    Scheduled Date & Time *
                  </label>
                  <input
                    id="input-interview-time"
                    type="text"
                    required
                    value={interviewScheduledAt}
                    onChange={(e) => setInterviewScheduledAt(e.target.value)}
                    placeholder="e.g., 2026-11-25 10:30 AM"
                    className="w-full px-3.5 py-2.5 text-xs sm:text-sm rounded-xl border border-slate-200 bg-white text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                  />
                </div>
              </div>

              <div className="p-4 bg-slate-50/80 border-t border-slate-100 flex items-center justify-end gap-2.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setInterviewModalCand(null)}
                  className="px-4 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-semibold text-xs sm:text-sm transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  id="btn-confirm-schedule-interview"
                  type="submit"
                  disabled={interviewSubmitting}
                  className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 active:scale-95 text-white font-bold text-xs sm:text-sm shadow-xs transition-all cursor-pointer disabled:opacity-50"
                >
                  {interviewSubmitting ? 'Booking...' : 'Confirm Schedule'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
                        {/* Bulk Candidate Import Modal (Frontend SheetJS Excel/CSV) */}
      <BulkCandidateImportModal
        isOpen={importCandidatesModalOpen}
        onClose={() => setImportCandidatesModalOpen(false)}
        existingCandidates={allCandidates}
        availableJobs={jobs}
        onImportSuccess={handleImportSuccess}
      />

      {/* ── Edit Job Opening Modal ────────────────────────── */}
      {Boolean(editingJob) && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-white/45 backdrop-blur-md animate-in fade-in duration-200"
          onClick={() => setEditingJob(null)}
        >
          <div
            className="w-full max-w-lg bg-white rounded-3xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[90vh] animate-in zoom-in-95 duration-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50/50">
              <div className="flex items-center gap-2">
                <Edit2 className="w-4 h-4 text-emerald-600" />
                <h3 className="text-sm font-bold text-slate-900">Edit Job Opening</h3>
              </div>
              <button
                type="button"
                onClick={() => setEditingJob(null)}
                className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveEditJob} className="p-6 space-y-4 text-xs flex-1 overflow-y-auto">
              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">
                  Job Title <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={editJobTitle}
                  onChange={(e) => setEditJobTitle(e.target.value)}
                  className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:outline-hidden focus:border-emerald-600 focus:bg-white transition"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">
                  Location
                </label>
                <input
                  type="text"
                  value={editJobLocation}
                  onChange={(e) => setEditJobLocation(e.target.value)}
                  className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:outline-hidden focus:border-emerald-600 focus:bg-white transition"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">
                  Role Description &amp; Requirements
                </label>
                <textarea
                  rows={4}
                  value={editJobDescription}
                  onChange={(e) => setEditJobDescription(e.target.value)}
                  className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:outline-hidden focus:border-emerald-600 focus:bg-white transition"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setEditingJob(null)}
                  className="px-4 py-2 rounded-xl text-slate-600 hover:bg-slate-100 font-bold text-xs transition cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingJobEdit}
                  className="flex items-center gap-1.5 px-4 py-2 rounded-xl text-white font-bold text-xs shadow-sm transition active:scale-95 disabled:opacity-50 hover:opacity-90 cursor-pointer"
                  style={{ background: 'linear-gradient(135deg, #2d6a4f, #1b4332)' }}
                >
                  {savingJobEdit && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>Save Changes</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── Delete Job Opening Modal ──────────────────────── */}
      {Boolean(deletingJob) && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-[100] flex items-center justify-center p-3 sm:p-4 bg-white/45 backdrop-blur-md animate-in fade-in duration-200"
          onClick={() => setDeletingJob(null)}
        >
          <div
            className="w-full max-w-sm bg-white rounded-2xl sm:rounded-3xl shadow-2xl border border-slate-200/80 max-h-[90vh] overflow-y-auto my-auto p-6 text-center animate-in zoom-in-95 duration-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-12 h-12 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center mx-auto mb-3">
              <Trash2 className="w-6 h-6" />
            </div>
            <h3 className="text-base font-bold text-slate-900">Delete Job Opening</h3>
            <p className="text-xs text-slate-500 mt-1 mb-5 leading-relaxed">
              Are you sure you want to delete <span className="font-bold text-slate-800">{deletingJob?.title}</span>?
            </p>
            <div className="flex items-center justify-center gap-2">
              <button
                type="button"
                onClick={() => setDeletingJob(null)}
                className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs transition cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deletingJobSubmitting}
                onClick={handleDeleteJob}
                className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs shadow-sm transition active:scale-95 disabled:opacity-50 cursor-pointer"
              >
                {deletingJobSubmitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Delete</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Public Opening View Modal ─────────────────────── */}
      {Boolean(publicJobData) && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-[100] flex items-center justify-center p-3 sm:p-4 bg-white/45 backdrop-blur-md animate-in fade-in duration-200"
          onClick={() => setPublicJobData(null)}
        >
          <div
            className="w-full max-w-md bg-white rounded-2xl sm:rounded-3xl shadow-2xl border border-slate-200/80 max-h-[90vh] overflow-hidden flex flex-col my-auto animate-in zoom-in-95 duration-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50/50 shrink-0">
              <div className="flex items-center gap-2">
                <ExternalLink className="w-4 h-4 text-emerald-600" />
                <h3 className="text-sm font-bold text-slate-900">Public Job Opening</h3>
              </div>
              <button
                type="button"
                onClick={() => setPublicJobData(null)}
                className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-6 space-y-4 text-xs overflow-y-auto">
              {loadingPublicJob ? (
                <div className="py-8 text-center">
                  <BouncingDotsLoader size="md" colorClass="bg-[#1b4332]" className="mx-auto mb-2" />
                  <p className="text-slate-500 font-medium">Fetching public posting data...</p>
                </div>
              ) : (
                <>
                  <div>
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Position</span>
                    <h4 className="text-base font-bold text-slate-900 mt-0.5">{publicJobData?.title}</h4>
                  </div>
                  <div>
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Department &amp; Location</span>
                    <p className="font-semibold text-slate-700 mt-0.5">
                      {publicJobData?.departmentName || 'General'} • {publicJobData?.location || 'Surat, Gujarat'}
                    </p>
                  </div>
                  <div>
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Description</span>
                    <p className="text-slate-600 leading-relaxed mt-0.5 whitespace-pre-wrap">
                      {publicJobData?.description || 'No description provided.'}
                    </p>
                  </div>
                  {publicJobData?.requirements && (
                    <div>
                      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Requirements</span>
                      <p className="text-slate-600 leading-relaxed mt-0.5 whitespace-pre-wrap">
                        {publicJobData.requirements}
                      </p>
                    </div>
                  )}
                </>
              )}
            </div>
            <div className="px-6 py-4 border-t border-slate-100 flex justify-end bg-slate-50/50">
              <button
                type="button"
                onClick={() => setPublicJobData(null)}
                className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs transition cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Send Offer Letter Modal ───────────────────────── */}
      {Boolean(offerLetterCand) && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-white/45 backdrop-blur-md animate-in fade-in duration-200"
          onClick={() => setOfferLetterCand(null)}
        >
          <div
            className="w-full max-w-lg bg-white rounded-3xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[90vh] animate-in zoom-in-95 duration-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50/50">
              <div className="flex items-center gap-2">
                <Send className="w-4 h-4 text-emerald-600" />
                <div>
                  <h3 className="text-sm font-bold text-slate-900">Generate &amp; Dispatch Offer Letter</h3>
                  <p className="text-[11px] text-slate-500">For candidate: {offerLetterCand?.fullName}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setOfferLetterCand(null)}
                className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSendOfferLetter} className="p-6 space-y-4 text-xs flex-1 overflow-y-auto">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">
                    Offered Designation <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={offerDesignation}
                    onChange={(e) => setOfferDesignation(e.target.value)}
                    className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:outline-hidden focus:border-emerald-600 focus:bg-white transition"
                  />
                </div>

                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">
                    Joining Date <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="date"
                    required
                    value={offerJoiningDate}
                    onChange={(e) => setOfferJoiningDate(e.target.value)}
                    className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:outline-hidden focus:border-emerald-600 focus:bg-white transition"
                  />
                </div>
              </div>

              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">
                  Work Location
                </label>
                <input
                  type="text"
                  value={offerLocation}
                  onChange={(e) => setOfferLocation(e.target.value)}
                  className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:outline-hidden focus:border-emerald-600 focus:bg-white transition"
                />
              </div>

              <div className="grid grid-cols-3 gap-3 pt-2 border-t border-slate-100">
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">
                    Basic Salary (₹)
                  </label>
                  <input
                    type="number"
                    value={offerBasicSalary}
                    onChange={(e) => setOfferBasicSalary(Number(e.target.value))}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:outline-hidden focus:border-emerald-600 focus:bg-white transition"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">
                    HRA (₹)
                  </label>
                  <input
                    type="number"
                    value={offerHra}
                    onChange={(e) => setOfferHra(Number(e.target.value))}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:outline-hidden focus:border-emerald-600 focus:bg-white transition"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">
                    Allowances (₹)
                  </label>
                  <input
                    type="number"
                    value={offerAllowances}
                    onChange={(e) => setOfferAllowances(Number(e.target.value))}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:outline-hidden focus:border-emerald-600 focus:bg-white transition"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setOfferLetterCand(null)}
                  className="px-4 py-2 rounded-xl text-slate-600 hover:bg-slate-100 font-bold text-xs transition cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submittingOffer}
                  className="flex items-center gap-1.5 px-4 py-2 rounded-xl text-white font-bold text-xs shadow-sm transition active:scale-95 disabled:opacity-50 hover:opacity-90 cursor-pointer"
                  style={{ background: 'linear-gradient(135deg, #2d6a4f, #1b4332)' }}
                >
                  {submittingOffer && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>Dispatch Offer Letter</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
