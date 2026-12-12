'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { BouncingDotsLoader } from '../common/BouncingDotsLoader';
import { useCompanyLive } from '../../lib/useCompanyLive';
import {
  CheckSquare,
  Plus,
  Search,
  Filter,
  Calendar,
  Clock,
  User,
  AlertCircle,
  MoreVertical,
  CheckCircle2,
  Trash2,
  Edit2,
  Eye,
  Loader2,
  ChevronDown,
  Layers,
  Sparkles,
  X,
  RefreshCw,
  AlertTriangle,
  RotateCcw,
  ClipboardList,
} from 'lucide-react';
import { api } from '../../lib/api';
import { useSocket } from '../../context/SocketContext';
import { useAuth } from '../../context/AuthContext';
import { canManageTasks } from '../../lib/rolePermissions';
import { Employee, Department } from '../../types/hrms';
import { ThemedSelect, ThemedDateInput } from '../common/ThemedControls';

interface TasksModuleProps {
  employees?: Employee[];
  departments?: Department[];
  portalMode?: 'employee' | 'admin';
  onRefresh?: () => void;
}

export interface TaskItem {
  id: string;
  title: string;
  description?: string;
  status: 'TODO' | 'IN_PROGRESS' | 'IN_REVIEW' | 'COMPLETED' | string;
  priority: 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT' | string;
  startDate?: string;
  dueDate?: string;
  endDate?: string;
  teamId?: string;
  assigneeId?: string;
  assignee?: {
    id: string;
    fullName?: string;
    firstName?: string;
    lastName?: string;
    email?: string;
    avatarUrl?: string;
  };
  team?: {
    id: string;
    name: string;
  };
  createdAt?: string;
  updatedAt?: string;
}

const PRIORITY_BADGES: Record<string, { label: string; bg: string; text: string; border: string }> = {
  LOW: { label: 'Low', bg: 'bg-slate-100', text: 'text-slate-700', border: 'border-slate-200' },
  MEDIUM: { label: 'Medium', bg: 'bg-blue-50', text: 'text-blue-700', border: 'border-blue-200' },
  HIGH: { label: 'High', bg: 'bg-amber-50', text: 'text-amber-700', border: 'border-amber-200' },
  URGENT: { label: 'Urgent', bg: 'bg-rose-50', text: 'text-rose-700', border: 'border-rose-200' },
};

const STATUS_CONFIG: Record<string, { label: string; bg: string; text: string }> = {
  TODO: { label: 'To Do', bg: 'bg-slate-100', text: 'text-slate-700' },
  IN_PROGRESS: { label: 'In Progress', bg: 'bg-sky-100', text: 'text-sky-800' },
  IN_REVIEW: { label: 'In Review', bg: 'bg-amber-100', text: 'text-amber-800' },
  COMPLETED: { label: 'Completed', bg: 'bg-emerald-100', text: 'text-emerald-800' },
};

export const TasksModule: React.FC<TasksModuleProps> = ({
  employees = [],
  departments = [],
  portalMode = 'admin',
}) => {
  const { user } = useAuth();
  const { showToast } = useSocket();

  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  // Teams list for selection
  const [teams, setTeams] = useState<any[]>([]);

  // Search & Filter state
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [priorityFilter, setPriorityFilter] = useState<string>('ALL');

  // Modals
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [editTaskData, setEditTaskData] = useState<TaskItem | null>(null);
  const [viewTaskData, setViewTaskData] = useState<TaskItem | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [deletingTaskId, setDeletingTaskId] = useState<string | null>(null);
  const [statusChangeModal, setStatusChangeModal] = useState<{
    task: TaskItem;
    newStatus: string;
    priority: string;
    teamId: string;
    assigneeId: string;
    startDate: string;
    dueDate: string;
  } | null>(null);
  const [statusSubmitting, setStatusSubmitting] = useState(false);

  // Create/Edit form fields
  const [formTitle, setFormTitle] = useState('');
  const [formDescription, setFormDescription] = useState('');
  const [formPriority, setFormPriority] = useState('MEDIUM');
  const [formStatus, setFormStatus] = useState('TODO');
  const [formAssigneeId, setFormAssigneeId] = useState('');
  const [formTeamId, setFormTeamId] = useState('');
  const [formStartDate, setFormStartDate] = useState('');
  const [formEndDate, setFormEndDate] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Fetch Tasks
  const fetchTasks = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.listTasks();
      const list = Array.isArray(res) ? res : res?.data || [];
      setTasks(list);
    } catch (err: any) {
      console.warn('Could not fetch tasks:', err);
      setError(err.message || 'Failed to connect to tasks backend service.');
      setTasks([]);
    } finally {
      setLoading(false);
    }
  }, []);

  // Fetch Teams
  useEffect(() => {
    const fetchTeams = async () => {
      if (!canManageTasks(user)) return;
      try {
        const res = await api.listTeams().catch(() => api.listMyTeams());
        const list = (Array.isArray(res) ? res : res?.data || []).filter(
          (t: any) => String(t?.name || '').trim().toLowerCase() !== 'company chat'
        );
        setTeams(list);
      } catch (err) {
        console.warn('Could not fetch teams for task form:', err);
      }
    };
    fetchTeams();
    fetchTasks();
  }, [fetchTasks, user]);
  useCompanyLive(['tasks', 'organization', 'employees'], () => {
    fetchTasks();
  });

  // Open Create Modal
  const handleOpenCreateModal = () => {
    setFormTitle('');
    setFormDescription('');
    setFormPriority('MEDIUM');
    setFormStatus('TODO');
    setFormAssigneeId('');
    setFormTeamId(teams[0]?.id || '');
    setFormStartDate(new Date().toISOString().split('T')[0]);
    setFormEndDate('');
    setCreateModalOpen(true);
  };

  useEffect(() => {
    const onOpenAddTask = () => {
      if (canManageTasks(user)) {
        handleOpenCreateModal();
      }
    };
    window.addEventListener('hrms_open_add_task_modal', onOpenAddTask);
    return () => window.removeEventListener('hrms_open_add_task_modal', onOpenAddTask);
  });

  // Open Edit Modal
  const handleOpenEditModal = (task: TaskItem) => {
    setEditTaskData(task);
    setFormTitle(task.title || '');
    setFormDescription(task.description || '');
    setFormPriority(task.priority || 'MEDIUM');
    setFormStatus(task.status || 'TODO');
    setFormAssigneeId(task.assigneeId || (task.assignee as any)?.id || '');
    setFormTeamId(task.teamId || (task.team as any)?.id || '');
    setFormStartDate(task.startDate ? task.startDate.split('T')[0] : '');
    setFormEndDate(task.endDate ? task.endDate.split('T')[0] : (task.dueDate ? task.dueDate.split('T')[0] : ''));
  };

  // Open View Modal (calls GET /tasks/:id)
  const handleOpenViewModal = async (task: TaskItem) => {
    setViewTaskData(task);
    setLoadingDetail(true);
    try {
      const detailed = await api.getTask(task.id);
      if (detailed) setViewTaskData(detailed);
    } catch (err) {
      console.warn('Could not load detailed task from backend:', err);
    } finally {
      setLoadingDetail(false);
    }
  };

  // Team Leader presence check for task submission (Prevents 400 Bad Request)
  const selectedFormTeam = teams.find((t) => String(t.id) === String(formTeamId));
  const assigneeOptions = (Array.isArray(selectedFormTeam?.members) ? selectedFormTeam.members : []).filter(
    (member: any) => String(member.status || 'Active') === 'Active',
  );
  const teamHasLeader = selectedFormTeam
    ? Boolean(
        selectedFormTeam.leader ||
        selectedFormTeam.leaderId ||
        selectedFormTeam.leaderUserId ||
        selectedFormTeam.teamLeaderId ||
        selectedFormTeam.leadId ||
        (Array.isArray(selectedFormTeam.members) && selectedFormTeam.members.some((m: any) => m.isLeader || m.role === 'LEADER' || m.role === 'MANAGER'))
      )
    : true;

  useEffect(() => {
    if (createModalOpen && !formTeamId && teams.length > 0) {
      setFormTeamId(String(teams[0].id || ''));
    }
  }, [createModalOpen, formTeamId, teams]);

  useEffect(() => {
    if (!assigneeOptions.length) return;
    if (!assigneeOptions.some((member: any) => member.id === formAssigneeId)) {
      setFormAssigneeId(assigneeOptions[0].id);
    }
  }, [formTeamId, formAssigneeId, assigneeOptions]);

  const assigneeReady = () => {
    if (!formTeamId || !formAssigneeId || !assigneeOptions.some((member: any) => member.id === formAssigneeId)) {
      showToast?.({
        type: 'warning',
        title: 'Team member required',
        message: 'Choose a person who is already on this team.',
      });
      return false;
    }
    return true;
  };

  // Submit Create Task (calls POST /tasks)
  const handleCreateTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formTitle.trim()) return;
    if (!assigneeReady()) return;

    if (selectedFormTeam && !teamHasLeader) {
      showToast?.({
        type: 'warning',
        title: 'Team Leader Required',
        message: 'No Team Leader is assigned to this team. Please assign a Team Leader in Organization > Teams first.',
      });
      return;
    }

    setSubmitting(true);
    try {
      await api.createTask({
        title: formTitle.trim(),
        description: formDescription.trim(),
        priority: formPriority,
        status: formStatus,
        assigneeId: formAssigneeId || undefined,
        teamId: formTeamId || undefined,
        startDate: formStartDate || new Date().toISOString().split('T')[0],
        dueDate: formEndDate || undefined,
        endDate: formEndDate || undefined,
      });
      showToast?.({
        type: 'success',
        title: 'Task Created',
        message: `"${formTitle}" has been scheduled.`,
      });
      setCreateModalOpen(false);
      fetchTasks();
    } catch (err: any) {
      showToast?.({
        type: 'error',
        title: 'Task Creation Failed',
        message: err.message || 'Could not save task.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  // Submit Edit Task (calls PATCH /tasks/:id)
  const handleEditTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editTaskData || !formTitle.trim()) return;
    if (!assigneeReady()) return;

    if (selectedFormTeam && !teamHasLeader) {
      showToast?.({
        type: 'warning',
        title: 'Team Leader Required',
        message: 'No Team Leader is assigned to this team. Please assign a Team Leader in Organization > Teams first.',
      });
      return;
    }

    setSubmitting(true);
    try {
      await api.editTask(editTaskData.id, {
        title: formTitle.trim(),
        description: formDescription.trim(),
        priority: formPriority,
        status: formStatus,
        assigneeId: formAssigneeId || undefined,
        teamId: formTeamId || undefined,
        startDate: formStartDate || new Date().toISOString().split('T')[0],
        dueDate: formEndDate || undefined,
        endDate: formEndDate || undefined,
      });
      showToast?.({
        type: 'success',
        title: 'Task Updated',
        message: 'Changes saved successfully.',
      });
      setEditTaskData(null);
      fetchTasks();
    } catch (err: any) {
      showToast?.({
        type: 'error',
        title: 'Update Failed',
        message: err.message || 'Could not update task.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  // Delete Task (calls DELETE /tasks/:id)
  const handleDeleteTask = async () => {
    if (!deletingTaskId) return;
    setSubmitting(true);
    try {
      await api.deleteTask(deletingTaskId);
      showToast?.({
        type: 'success',
        title: 'Task Deleted',
        message: 'Task removed from workspace.',
      });
      setDeletingTaskId(null);
      fetchTasks();
    } catch (err: any) {
      showToast?.({
        type: 'error',
        title: 'Delete Failed',
        message: err.message || 'Could not delete task.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  // Inline Quick Status Change -> opens confirmation modal with all required fields
  const handleQuickStatusChange = (task: TaskItem, newStatus: string) => {
    if (!newStatus || newStatus === task.status) return;
    const defaultStart = task.startDate
      ? String(task.startDate).split('T')[0]
      : new Date().toISOString().split('T')[0];
    const rawDue = task.dueDate || task.endDate || '';
    const defaultDue = rawDue ? String(rawDue).split('T')[0] : '';
    setStatusChangeModal({
      task,
      newStatus,
      priority: task.priority || 'MEDIUM',
      teamId: task.teamId || (task.team as any)?.id || '',
      assigneeId: task.assigneeId || (task.assignee as any)?.id || '',
      startDate: defaultStart,
      dueDate: defaultDue,
    });
  };

  const handleConfirmStatusChange = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!statusChangeModal) return;
    const { task, newStatus, priority, teamId, assigneeId, startDate, dueDate } = statusChangeModal;
    const resolvedStartDate = startDate || new Date().toISOString().split('T')[0];
    const resolvedTeamId = teamId || task.teamId || (task.team as any)?.id || undefined;
    const resolvedAssigneeId = assigneeId || task.assigneeId || (task.assignee as any)?.id || undefined;
    setStatusSubmitting(true);
    try {
      await api.editTask(task.id, {
        title: task.title,
        description: task.description || undefined,
        status: newStatus,
        priority: priority || task.priority || 'MEDIUM',
        startDate: resolvedStartDate,
        dueDate: dueDate || undefined,
        endDate: dueDate || undefined,
        teamId: resolvedTeamId,
        assigneeId: resolvedAssigneeId,
      });
      const matchedTeam = teams.find((t) => String(t.id) === String(resolvedTeamId));
      const matchedEmp = employees.find((emp: any) => String(emp.id) === String(resolvedAssigneeId));
      setTasks((prev) =>
        prev.map((t) =>
          t.id === task.id
            ? {
                ...t,
                status: newStatus,
                priority: priority || t.priority,
                teamId: resolvedTeamId,
                team: matchedTeam ? { id: matchedTeam.id, name: matchedTeam.name } : t.team,
                assigneeId: resolvedAssigneeId,
                assignee: matchedEmp
                  ? {
                      id: matchedEmp.id,
                      firstName: matchedEmp.firstName,
                      lastName: matchedEmp.lastName,
                      fullName: `${matchedEmp.firstName || ''} ${matchedEmp.lastName || ''}`.trim(),
                      avatarUrl: matchedEmp.avatarUrl,
                    }
                  : t.assignee,
                startDate: resolvedStartDate,
                dueDate: dueDate || t.dueDate,
                endDate: dueDate || t.endDate,
              }
            : t
        )
      );
      showToast?.({
        type: 'success',
        title: 'Status Updated',
        message: `Task moved to ${newStatus}.`,
      });
      setStatusChangeModal(null);
    } catch (err: any) {
      showToast?.({
        type: 'error',
        title: 'Status Update Failed',
        message: err.message || 'Could not update status.',
      });
    } finally {
      setStatusSubmitting(false);
    }
  };

  // Filtered Tasks
  const filteredTasks = useMemo(() => {
    return tasks.filter((t) => {
      const matchSearch =
        !searchQuery ||
        t.title?.toLowerCase().includes(searchQuery.toLowerCase()) ||
        t.description?.toLowerCase().includes(searchQuery.toLowerCase());
      const matchStatus = statusFilter === 'ALL' || t.status === statusFilter;
      const matchPriority = priorityFilter === 'ALL' || t.priority === priorityFilter;
      return matchSearch && matchStatus && matchPriority;
    });
  }, [tasks, searchQuery, statusFilter, priorityFilter]);

  // Statistics
  const stats = useMemo(() => {
    return {
      total: tasks.length,
      todo: tasks.filter((t) => t.status === 'TODO').length,
      inProgress: tasks.filter((t) => t.status === 'IN_PROGRESS').length,
      inReview: tasks.filter((t) => t.status === 'IN_REVIEW').length,
      completed: tasks.filter((t) => t.status === 'COMPLETED').length,
    };
  }, [tasks]);

  return (
    <div className="space-y-5 w-full select-none overflow-x-hidden">
      {/* ── Metric Cards ─────────────────────────────────── */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-4">
        {/* Total Tasks */}
        <div className="relative overflow-hidden p-4 rounded-2xl bg-gradient-to-br from-white to-[#f4f6f5] border border-[#E1E8E4] shadow-xs flex flex-col justify-between min-h-[118px]">
          <svg className="pointer-events-none absolute right-0 bottom-0 w-32 h-14 opacity-70" viewBox="0 0 200 80" preserveAspectRatio="none" aria-hidden="true">
            <path d="M0 80 C60 80 95 45 140 25 S180 5 200 0 V80 Z" fill="#e5e9e7" />
            <path d="M40 80 C100 80 130 60 165 38 S188 22 200 16 V80 Z" fill="#d5dcd8" opacity="0.6" />
          </svg>
          <div className="relative z-10 flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#68766F]">Total Tasks</span>
            <div className="w-8 h-8 rounded-xl border border-slate-200 text-[#68766F] flex items-center justify-center shrink-0">
              <ClipboardList className="w-4 h-4" />
            </div>
          </div>
          <div className="relative z-10 mt-2">
            <div className="text-2xl sm:text-3xl font-extrabold text-[#182820] leading-none">{stats.total}</div>
            <span className="text-[11px] text-[#68766F] font-medium mt-1.5 block">All logged work items</span>
          </div>
        </div>

        {/* In Progress */}
        <div className="relative overflow-hidden p-4 rounded-2xl bg-gradient-to-br from-white to-[#eef9f2] border border-[#cdebd9] shadow-xs flex flex-col justify-between min-h-[118px]">
          <svg className="pointer-events-none absolute right-0 bottom-0 w-32 h-14 opacity-80" viewBox="0 0 200 80" preserveAspectRatio="none" aria-hidden="true">
            <path d="M0 80 C60 80 95 45 140 25 S180 5 200 0 V80 Z" fill="#d9f3e4" />
            <path d="M40 80 C100 80 130 60 165 38 S188 22 200 16 V80 Z" fill="#bde9cf" opacity="0.7" />
          </svg>
          <div className="relative z-10 flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#087C35]">In Progress</span>
            <div className="w-8 h-8 rounded-xl border border-[#cdebd9] text-[#087C35] flex items-center justify-center shrink-0">
              <RefreshCw className="w-4 h-4" />
            </div>
          </div>
          <div className="relative z-10 mt-2">
            <div className="text-2xl sm:text-3xl font-extrabold text-[#087C35] leading-none">{stats.inProgress}</div>
            <span className="text-[11px] text-[#68766F] font-medium mt-1.5 block">Currently active sprints</span>
          </div>
        </div>

        {/* Pending Review */}
        <div className="relative overflow-hidden p-4 rounded-2xl bg-gradient-to-br from-white to-[#fffbeb] border border-[#f5e3aa] shadow-xs flex flex-col justify-between min-h-[118px]">
          <svg className="pointer-events-none absolute right-0 bottom-0 w-32 h-14 opacity-80" viewBox="0 0 200 80" preserveAspectRatio="none" aria-hidden="true">
            <path d="M0 80 C60 80 95 45 140 25 S180 5 200 0 V80 Z" fill="#fef3c7" />
            <path d="M40 80 C100 80 130 60 165 38 S188 22 200 16 V80 Z" fill="#fde68a" opacity="0.7" />
          </svg>
          <div className="relative z-10 flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#C28A08]">Pending Review</span>
            <div className="w-8 h-8 rounded-xl border border-[#f5e3aa] text-[#C28A08] flex items-center justify-center shrink-0">
              <Clock className="w-4 h-4" />
            </div>
          </div>
          <div className="relative z-10 mt-2">
            <div className="text-2xl sm:text-3xl font-extrabold text-[#C28A08] leading-none">{stats.inReview + stats.todo}</div>
            <span className="text-[11px] text-[#68766F] font-medium mt-1.5 block">To-do &amp; Review queue</span>
          </div>
        </div>

        {/* Completed */}
        <div className="relative overflow-hidden p-4 rounded-2xl bg-gradient-to-br from-white to-[#eef9f2] border border-[#cdebd9] shadow-xs flex flex-col justify-between min-h-[118px]">
          <svg className="pointer-events-none absolute right-0 bottom-0 w-32 h-14 opacity-80" viewBox="0 0 200 80" preserveAspectRatio="none" aria-hidden="true">
            <path d="M0 80 C60 80 95 45 140 25 S180 5 200 0 V80 Z" fill="#d9f3e4" />
            <path d="M40 80 C100 80 130 60 165 38 S188 22 200 16 V80 Z" fill="#bde9cf" opacity="0.7" />
          </svg>
          <div className="relative z-10 flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#065D35]">Completed</span>
            <div className="w-8 h-8 rounded-xl border border-[#cdebd9] text-[#087C35] flex items-center justify-center shrink-0">
              <CheckCircle2 className="w-4 h-4" />
            </div>
          </div>
          <div className="relative z-10 mt-2">
            <div className="text-2xl sm:text-3xl font-extrabold text-[#065D35] leading-none">{stats.completed}</div>
            <span className="text-[11px] text-[#68766F] font-medium mt-1.5 block">Verified deliverables</span>
          </div>
        </div>
      </div>

      {/* ── Search & Filter Toolbar ───────────────────────── */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 p-3.5 rounded-2xl bg-white border border-[#E1E8E4] shadow-xs">
        <div className="flex items-center gap-2 flex-1 min-w-0 px-3 py-2 bg-[#f5f7f6] border border-[#E1E8E4] rounded-xl focus-within:border-[#087C35] focus-within:bg-white transition">
          <Search className="w-4 h-4 text-[#68766F] shrink-0" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search task title or description..."
            className="w-full bg-transparent text-xs text-[#182820] placeholder:text-[#68766F] focus:outline-hidden"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <ThemedSelect
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-2 text-xs font-semibold bg-[#f5f7f6] border border-[#E1E8E4] rounded-xl text-[#182820] focus:outline-hidden focus:border-[#087C35] cursor-pointer"
          >
            <option value="ALL">All Statuses</option>
            <option value="TODO">To Do</option>
            <option value="IN_PROGRESS">In Progress</option>
            <option value="COMPLETED">Completed</option>
          </ThemedSelect>

          <ThemedSelect
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value)}
            className="px-3 py-2 text-xs font-semibold bg-[#f5f7f6] border border-[#E1E8E4] rounded-xl text-[#182820] focus:outline-hidden focus:border-[#087C35] cursor-pointer"
          >
            <option value="ALL">All Priorities</option>
            <option value="LOW">Low</option>
            <option value="MEDIUM">Medium</option>
            <option value="HIGH">High</option>
            <option value="URGENT">Urgent</option>
          </ThemedSelect>
        </div>
      </div>

      {/* ── Error Banner ─────────────────────────────────── */}
      {error && (
        <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 text-amber-800 text-xs flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={fetchTasks}
            className="px-3 py-1 rounded-lg bg-amber-200/80 hover:bg-amber-300 text-amber-900 font-bold text-[11px] transition cursor-pointer"
          >
            Retry
          </button>
        </div>
      )}

      {/* ── Tasks Table / Cards ───────────────────────────── */}
      {loading ? (
        <div className="bg-white rounded-3xl border border-[#E1E8E4] p-12 text-center shadow-xs">
          <BouncingDotsLoader size="md" colorClass="bg-[#065D35]" className="mx-auto mb-2" />
          <p className="text-xs font-bold text-[#182820]">Loading tasks from backend database...</p>
        </div>
      ) : filteredTasks.length === 0 ? (
        <div className="relative overflow-hidden bg-white rounded-3xl border border-[#E1E8E4] p-10 sm:p-16 text-center shadow-xs">
          {/* Bottom-left & bottom-right decorative mint waves */}
          <img
            src="/images/task-assets/wave.svg"
            alt=""
            aria-hidden="true"
            className="pointer-events-none absolute left-0 bottom-0 w-64 h-24 object-cover -scale-x-100 opacity-80 select-none"
          />
          <img
            src="/images/task-assets/wave.svg"
            alt=""
            aria-hidden="true"
            className="pointer-events-none absolute right-0 bottom-0 w-64 h-24 object-cover opacity-80 select-none"
          />

          <div className="relative z-10 max-w-md mx-auto">
            <img
              src="/images/task-assets/clipboard.svg"
              alt="No tasks illustration"
              className="w-44 h-32 mx-auto mb-3 object-contain select-none"
            />
            <p className="text-lg font-extrabold text-[#182820]">
              {tasks.length === 0 ? 'No Tasks Created Yet' : 'No tasks found'}
            </p>
            <p className="text-xs text-[#68766F] mt-1.5 max-w-sm mx-auto">
              {searchQuery || statusFilter !== 'ALL' || priorityFilter !== 'ALL'
                ? 'Try adjusting your search query or filters to find what you are looking for.'
                : 'Create the first task deliverable for your team using the button below.'}
            </p>
            {searchQuery || statusFilter !== 'ALL' || priorityFilter !== 'ALL' ? (
              <div className="mt-5">
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setStatusFilter('ALL');
                    setPriorityFilter('ALL');
                  }}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-[#087C35] bg-[#F2F8F5] border border-[#cdebd9] hover:bg-[#d9f3e4] transition inline-flex items-center gap-1.5 cursor-pointer shadow-2xs"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Clear Filters</span>
                </button>
              </div>
            ) : canManageTasks(user) ? (
              <div className="mt-5">
                <button
                  type="button"
                  onClick={handleOpenCreateModal}
                  className="px-5 py-2.5 rounded-xl text-xs font-bold text-white transition inline-flex items-center gap-1.5 cursor-pointer shadow-sm hover:opacity-95 active:scale-95"
                  style={{ background: 'linear-gradient(135deg, #087C35, #065D35)' }}
                >
                  <Plus className="w-4 h-4 stroke-[2.5]" />
                  <span>Create New Task</span>
                </button>
              </div>
            ) : null}
          </div>
        </div>
      ) : (
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-2xs overflow-hidden">
          {/* Mobile Card View (< md) */}
          <div className="md:hidden divide-y divide-slate-100">
            {filteredTasks.map((task) => {
              const pBadge = PRIORITY_BADGES[task.priority] || PRIORITY_BADGES.MEDIUM;
              const sBadge = STATUS_CONFIG[task.status] || STATUS_CONFIG.TODO;
              const matchedEmp = employees.find((e) => e.id === task.assigneeId);
              const assigneeName =
                task.assignee?.fullName ||
                (task.assignee?.firstName ? `${task.assignee.firstName} ${task.assignee.lastName || ''}`.trim() : null) ||
                (matchedEmp ? `${matchedEmp.firstName} ${matchedEmp.lastName}`.trim() : null) ||
                'Unassigned';
              return (
                <div key={`mob-${task.id}`} className="p-4 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h4 className="text-sm font-bold text-slate-900 break-words">{task.title}</h4>
                      {task.description && (
                        <p className="text-xs text-slate-500 line-clamp-2 mt-0.5">{task.description}</p>
                      )}
                    </div>
                    <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold border shrink-0 ${pBadge.bg} ${pBadge.text} ${pBadge.border}`}>
                      {pBadge.label}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-1.5 text-slate-700 font-medium">
                      <div className="w-5 h-5 rounded-full bg-slate-200 text-slate-600 flex items-center justify-center text-[9px] font-black shrink-0">
                        {assigneeName[0]?.toUpperCase() || 'U'}
                      </div>
                      <span className="truncate max-w-[140px]">{assigneeName}</span>
                    </div>
                    <ThemedSelect
                      value={task.status}
                      onChange={(e) => handleQuickStatusChange(task, e.target.value)}
                      className={`text-xs font-bold px-2.5 py-1.5 rounded-full border border-slate-200 cursor-pointer ${sBadge.bg} ${sBadge.text} focus:outline-hidden`}
                    >
                      <option value="TODO">To Do</option>
                      <option value="IN_PROGRESS">In Progress</option>
                      <option value="COMPLETED">Completed</option>
                    </ThemedSelect>
                  </div>
                  <div className="flex items-center justify-between pt-2 border-t border-slate-100">
                    <span className="text-[11px] text-slate-500">
                      {task.endDate || task.dueDate
                        ? `Due: ${new Date(task.endDate || task.dueDate!).toLocaleDateString()}`
                        : task.startDate
                          ? `Start: ${new Date(task.startDate).toLocaleDateString()}`
                          : 'No timeline'}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleOpenViewModal(task)}
                        className="min-h-[38px] px-2.5 rounded-xl bg-slate-50 border border-slate-200 text-slate-700 text-xs font-semibold flex items-center gap-1 cursor-pointer active:scale-95"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>View</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleOpenEditModal(task)}
                        className="min-h-[38px] px-2.5 rounded-xl bg-blue-50 border border-blue-200 text-blue-700 text-xs font-semibold flex items-center gap-1 cursor-pointer active:scale-95"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                        <span>Edit</span>
                      </button>
                      {canManageTasks(user) && (
                        <button
                          type="button"
                          onClick={() => setDeletingTaskId(task.id)}
                          className="min-h-[38px] px-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold flex items-center gap-1 cursor-pointer active:scale-95"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="hidden md:block overflow-x-auto [scrollbar-width:thin]">
            <table className="w-full text-left text-xs min-w-[700px]">
              <thead>
                <tr className="bg-slate-50/80 border-b border-slate-200/80 text-slate-500 font-bold uppercase text-[10px] tracking-wider">
                  <th className="py-3 px-4">Task Deliverable</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">Priority</th>
                  <th className="py-3 px-4">Assignee</th>
                  <th className="py-3 px-4">Timeline</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredTasks.map((task) => {
                  const pBadge = PRIORITY_BADGES[task.priority] || PRIORITY_BADGES.MEDIUM;
                  const sBadge = STATUS_CONFIG[task.status] || STATUS_CONFIG.TODO;

                  const matchedEmp = employees.find((e) => e.id === task.assigneeId);
                  const assigneeName =
                    task.assignee?.fullName ||
                    (task.assignee?.firstName ? `${task.assignee.firstName} ${task.assignee.lastName || ''}`.trim() : null) ||
                    (matchedEmp ? `${matchedEmp.firstName} ${matchedEmp.lastName}`.trim() : null) ||
                    'Unassigned';

                  return (
                    <tr key={task.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3.5 px-4 min-w-[220px]">
                        <div className="font-bold text-slate-900 line-clamp-1">{task.title}</div>
                        {task.description && (
                          <div className="text-[11px] text-slate-400 line-clamp-1 mt-0.5">
                            {task.description}
                          </div>
                        )}
                        {task.team?.name && (
                          <span className="inline-block mt-1 text-[9px] font-bold px-1.5 py-0.5 rounded-sm bg-slate-100 text-slate-600">
                            Team: {task.team.name}
                          </span>
                        )}
                      </td>

                      <td className="py-3.5 px-4">
                        <ThemedSelect
                          value={task.status}
                          onChange={(e) => handleQuickStatusChange(task, e.target.value)}
                          className={`text-[11px] font-bold px-2 py-1 rounded-full border border-slate-200 cursor-pointer ${sBadge.bg} ${sBadge.text} focus:outline-hidden`}
                        >
                          <option value="TODO">To Do</option>
                          <option value="IN_PROGRESS">In Progress</option>
                          <option value="COMPLETED">Completed</option>
                        </ThemedSelect>
                      </td>

                      <td className="py-3.5 px-4">
                        <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold border ${pBadge.bg} ${pBadge.text} ${pBadge.border}`}>
                          {pBadge.label}
                        </span>
                      </td>

                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-1.5 text-slate-700 font-medium">
                          <div className="w-5 h-5 rounded-full bg-slate-200 text-slate-600 flex items-center justify-center text-[9px] font-black shrink-0">
                            {assigneeName[0]?.toUpperCase() || 'U'}
                          </div>
                          <span className="truncate max-w-[120px]">{assigneeName}</span>
                        </div>
                      </td>

                      <td className="py-3.5 px-4 text-slate-500 font-medium">
                        {(task.startDate || task.endDate || task.dueDate) ? (
                          <div className="flex flex-col gap-0.5 text-[11px]">
                            {task.startDate && (
                              <div className="flex items-center gap-1 text-slate-600">
                                <span className="text-[10px] text-slate-400 font-bold">Start:</span>
                                <span>{new Date(task.startDate).toLocaleDateString()}</span>
                              </div>
                            )}
                            {(task.endDate || task.dueDate) && (
                              <div className="flex items-center gap-1 text-slate-500">
                                <span className="text-[10px] text-slate-400 font-bold">End:</span>
                                <span>{new Date(task.endDate || task.dueDate!).toLocaleDateString()}</span>
                              </div>
                            )}
                          </div>
                        ) : (
                          <span className="text-slate-400 text-[11px]">No timeline</span>
                        )}
                      </td>

                      <td className="py-3.5 px-4 text-right">
                        <div className="flex items-center justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => handleOpenViewModal(task)}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition cursor-pointer"
                            title="View details"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleOpenEditModal(task)}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-blue-600 hover:bg-blue-50 transition cursor-pointer"
                            title="Edit task"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                          {canManageTasks(user) && (
                            <button
                              type="button"
                              onClick={() => setDeletingTaskId(task.id)}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition cursor-pointer"
                              title="Delete task"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
          CREATE / EDIT TASK MODAL
      â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â• */}
      {(createModalOpen || Boolean(editTaskData)) && typeof document !== 'undefined' && createPortal(
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-[9999] flex items-center justify-center p-4 bg-slate-900/15 backdrop-blur-xs animate-in fade-in duration-200"
          onClick={() => {
            setCreateModalOpen(false);
            setEditTaskData(null);
          }}
        >
          <div
            className="w-full max-w-lg bg-white rounded-3xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[88dvh] animate-in zoom-in-95 duration-200"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50/50">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl border border-emerald-200 flex items-center justify-center text-emerald-800">
                  <CheckSquare className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    {editTaskData ? 'Edit Task' : 'Create New Task'}
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    {editTaskData ? 'Update deliverable parameters and assignment' : 'Log a new actionable work deliverable'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setCreateModalOpen(false);
                  setEditTaskData(null);
                }}
                className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Modal Body */}
            <form
              onSubmit={editTaskData ? handleEditTask : handleCreateTask}
              className="flex-1 flex flex-col overflow-hidden"
            >
              <div className="p-6 overflow-y-auto space-y-4 text-xs flex-1">
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">
                    Task Title <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={formTitle}
                    onChange={(e) => setFormTitle(e.target.value)}
                    placeholder="e.g. Implement employee payroll calculation module"
                    className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:outline-hidden focus:border-emerald-600 focus:bg-white transition"
                  />
                </div>

                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">
                    Description &amp; Deliverables
                  </label>
                  <textarea
                    rows={3}
                    value={formDescription}
                    onChange={(e) => setFormDescription(e.target.value)}
                    placeholder="Provide acceptance criteria and task context..."
                    className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:outline-hidden focus:border-emerald-600 focus:bg-white transition"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs font-bold text-slate-700 block mb-1">
                      Priority Level
                    </label>
                    <ThemedSelect
                      value={formPriority}
                      onChange={(e) => setFormPriority(e.target.value)}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-semibold text-slate-700 focus:outline-hidden focus:border-emerald-600 cursor-pointer"
                    >
                      <option value="LOW">Low</option>
                      <option value="MEDIUM">Medium</option>
                      <option value="HIGH">High</option>
                      <option value="URGENT">Urgent</option>
                    </ThemedSelect>
                  </div>

                  <div>
                    <label className="text-xs font-bold text-slate-700 block mb-1">
                      Initial Status
                    </label>
                    <ThemedSelect
                      value={formStatus}
                      onChange={(e) => setFormStatus(e.target.value)}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-semibold text-slate-700 focus:outline-hidden focus:border-emerald-600 cursor-pointer"
                    >
                      <option value="TODO">To Do</option>
                      <option value="IN_PROGRESS">In Progress</option>
                      <option value="COMPLETED">Completed</option>
                    </ThemedSelect>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs font-bold text-slate-700 block mb-1">
                      Assignee
                    </label>
                    <ThemedSelect
                      value={formAssigneeId}
                      onChange={(e) => setFormAssigneeId(e.target.value)}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-semibold text-slate-700 focus:outline-hidden focus:border-emerald-600 cursor-pointer"
                    >
                      <option value="">Select a team member</option>
                      {assigneeOptions.map((emp: any) => (
                        <option key={emp.id} value={emp.id}>
                          {emp.firstName} {emp.lastName}
                        </option>
                      ))}
                    </ThemedSelect>
                  </div>

                  <div>
                    <label className="text-xs font-bold text-slate-700 block mb-1">
                      Associated Team
                    </label>
                    <ThemedSelect
                      value={formTeamId}
                      onChange={(e) => setFormTeamId(e.target.value)}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-semibold text-slate-700 focus:outline-hidden focus:border-emerald-600 cursor-pointer"
                    >
                      <option value="">No Team</option>
                      {teams.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.name}
                        </option>
                      ))}
                    </ThemedSelect>
                  </div>
                </div>

                {/* Team Leader Validation Notice (Prevents 400 Bad Request) */}
                {selectedFormTeam && !teamHasLeader && (
                  <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs flex items-start gap-2.5">
                    <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                    <div className="space-y-0.5 min-w-0">
                      <p className="font-bold text-amber-900">Team Leader Not Assigned</p>
                      <p className="text-[11px] text-amber-800 leading-relaxed">
                        Please assign a Team Leader in <span className="font-semibold underline">Organization &gt; Teams</span> first before saving a task for this team.
                      </p>
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs font-bold text-slate-700 block mb-1">
                      Starting Date
                    </label>
                    <ThemedDateInput
                      value={formStartDate}
                      onChange={(e) => setFormStartDate(e.target.value)}
                      className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:outline-hidden focus:border-emerald-600 focus:bg-white transition text-slate-700 text-xs font-medium"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-bold text-slate-700 block mb-1">
                      Ending Date
                    </label>
                    <ThemedDateInput
                      value={formEndDate}
                      min={formStartDate || undefined}
                      onChange={(e) => setFormEndDate(e.target.value)}
                      className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:outline-hidden focus:border-emerald-600 focus:bg-white transition text-slate-700 text-xs font-medium"
                    />
                  </div>
                </div>
              </div>

              {/* Modal Footer */}
              <div className="px-6 py-4 border-t border-slate-100 flex items-center justify-end gap-2 bg-slate-50/50">
                <button
                  type="button"
                  onClick={() => {
                    setCreateModalOpen(false);
                    setEditTaskData(null);
                  }}
                  className="px-4 py-2 rounded-xl text-slate-600 hover:bg-slate-100 font-bold text-xs transition cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting || Boolean(selectedFormTeam && !teamHasLeader)}
                  title={selectedFormTeam && !teamHasLeader ? 'No Team Leader assigned to this team' : undefined}
                  className="flex items-center gap-1.5 px-4 py-2 rounded-xl text-white font-bold text-xs shadow-sm transition active:scale-95 disabled:opacity-50 hover:opacity-90 cursor-pointer"
                  style={{ background: 'linear-gradient(135deg, #2d6a4f, #1b4332)' }}
                >
                  {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>{editTaskData ? 'Save Changes' : 'Create Task'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}

      {/* â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
          VIEW TASK DETAILS MODAL (calls GET /tasks/:id)
      â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â• */}
      {Boolean(viewTaskData) && typeof document !== 'undefined' && createPortal(
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-[9999] flex items-center justify-center p-3 sm:p-4 bg-slate-900/15 backdrop-blur-xs animate-in fade-in duration-200"
          onClick={() => setViewTaskData(null)}
        >
          <div
            className="w-full max-w-md bg-white rounded-2xl sm:rounded-3xl shadow-2xl border border-slate-200/80 max-h-[88dvh] overflow-hidden flex flex-col my-auto animate-in zoom-in-95 duration-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50/50 shrink-0">
              <div className="flex items-center gap-2">
                <CheckSquare className="w-4 h-4 text-emerald-600" />
                <h3 className="text-sm font-bold text-slate-900">Task Information</h3>
              </div>
              <button
                type="button"
                onClick={() => setViewTaskData(null)}
                className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-4 text-xs overflow-y-auto">
              {loadingDetail ? (
                <div className="py-8 text-center">
                  <BouncingDotsLoader size="md" colorClass="bg-[#1b4332]" className="mx-auto mb-2" />
                  <p className="text-slate-500 font-medium">Fetching real-time task data...</p>
                </div>
              ) : (
                <>
                  <div>
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Title</span>
                    <h4 className="text-base font-bold text-slate-900 mt-0.5">{viewTaskData?.title}</h4>
                  </div>

                  <div>
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Description</span>
                    <p className="text-slate-600 leading-relaxed mt-0.5 whitespace-pre-wrap">
                      {viewTaskData?.description || 'No description provided.'}
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-100">
                    <div>
                      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Status</span>
                      <p className="font-bold text-slate-800 mt-0.5">{viewTaskData?.status}</p>
                    </div>
                    <div>
                      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Priority</span>
                      <p className="font-bold text-slate-800 mt-0.5">{viewTaskData?.priority}</p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-100">
                    <div>
                      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Starting Date</span>
                      <p className="font-medium text-slate-700 mt-0.5">
                        {viewTaskData?.startDate ? new Date(viewTaskData.startDate).toLocaleDateString() : 'Not Set'}
                      </p>
                    </div>
                    <div>
                      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Ending Date</span>
                      <p className="font-medium text-slate-700 mt-0.5">
                        {(viewTaskData?.endDate || viewTaskData?.dueDate) ? new Date(viewTaskData.endDate || viewTaskData.dueDate!).toLocaleDateString() : 'Not Set'}
                      </p>
                    </div>
                  </div>
                </>
              )}
            </div>

            <div className="px-6 py-4 border-t border-slate-100 flex justify-end bg-slate-50/50">
              <button
                type="button"
                onClick={() => setViewTaskData(null)}
                className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs transition cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
          DELETE CONFIRMATION MODAL (calls DELETE /tasks/:id)
      â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â• */}
      {Boolean(deletingTaskId) && typeof document !== 'undefined' && createPortal(
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-[9999] flex items-center justify-center p-3 sm:p-4 bg-slate-900/15 backdrop-blur-xs animate-in fade-in duration-200"
          onClick={() => setDeletingTaskId(null)}
        >
          <div
            className="w-full max-w-sm bg-white rounded-2xl sm:rounded-3xl shadow-2xl border border-slate-200/80 max-h-[88dvh] overflow-y-auto my-auto p-6 text-center animate-in zoom-in-95 duration-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-12 h-12 rounded-2xl text-rose-600 border border-rose-200 flex items-center justify-center mx-auto mb-3">
              <Trash2 className="w-6 h-6" />
            </div>
            <h3 className="text-base font-bold text-slate-900">Delete Task</h3>
            <p className="text-xs text-slate-500 mt-1 mb-5 leading-relaxed">
              Are you sure you want to delete this task? This action cannot be undone.
            </p>
            <div className="flex items-center justify-center gap-2">
              <button
                type="button"
                onClick={() => setDeletingTaskId(null)}
                className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs transition cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={handleDeleteTask}
                className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs shadow-sm transition active:scale-95 disabled:opacity-50 cursor-pointer"
              >
                {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Delete</span>
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}
      {/* Status Change Modal (Start Date & Due Date) */}
      {statusChangeModal && typeof document !== 'undefined' && createPortal(
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-[9999] flex items-center justify-center p-3 sm:p-4 bg-slate-900/15 backdrop-blur-xs animate-in fade-in duration-200"
          onClick={() => !statusSubmitting && setStatusChangeModal(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-white rounded-2xl sm:rounded-3xl shadow-2xl border border-slate-200/80 max-h-[88dvh] overflow-y-auto my-auto animate-in zoom-in-95 duration-200"
          >
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50/50">
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-slate-900">Update Task Status</h3>
                <p className="text-[11px] text-slate-500 truncate mt-0.5">
                  {statusChangeModal.task.title}
                </p>
              </div>
              <button
                type="button"
                disabled={statusSubmitting}
                onClick={() => setStatusChangeModal(null)}
                className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleConfirmStatusChange} className="p-6 space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">
                    New Status <span className="text-rose-500">*</span>
                  </label>
                  <ThemedSelect
                    value={statusChangeModal.newStatus}
                    onChange={(e) =>
                      setStatusChangeModal((prev) =>
                        prev ? { ...prev, newStatus: e.target.value } : null
                      )
                    }
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-semibold text-slate-700 focus:outline-hidden focus:border-emerald-600 cursor-pointer"
                  >
                    <option value="TODO">To Do</option>
                    <option value="IN_PROGRESS">In Progress</option>
                    <option value="COMPLETED">Completed</option>
                  </ThemedSelect>
                </div>

                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">
                    Priority
                  </label>
                  <ThemedSelect
                    value={statusChangeModal.priority}
                    onChange={(e) =>
                      setStatusChangeModal((prev) =>
                        prev ? { ...prev, priority: e.target.value } : null
                      )
                    }
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-semibold text-slate-700 focus:outline-hidden focus:border-emerald-600 cursor-pointer"
                  >
                    <option value="LOW">Low</option>
                    <option value="MEDIUM">Medium</option>
                    <option value="HIGH">High</option>
                    <option value="URGENT">Urgent</option>
                  </ThemedSelect>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">
                    Team
                  </label>
                  <ThemedSelect
                    value={statusChangeModal.teamId}
                    onChange={(e) => {
                      const nextTeamId = e.target.value;
                      const nextTeam = teams.find((t) => String(t.id) === String(nextTeamId));
                      const nextMembers = Array.isArray(nextTeam?.members) ? nextTeam.members : [];
                      setStatusChangeModal((prev) => {
                        if (!prev) return null;
                        const keepAssignee = nextMembers.some((m: any) => String(m.id) === String(prev.assigneeId));
                        return {
                          ...prev,
                          teamId: nextTeamId,
                          assigneeId: keepAssignee ? prev.assigneeId : (nextMembers[0]?.id || prev.assigneeId),
                        };
                      });
                    }}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-semibold text-slate-700 focus:outline-hidden focus:border-emerald-600 cursor-pointer"
                  >
                    <option value="">No Team</option>
                    {teams.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </ThemedSelect>
                </div>

                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">
                    Assignee
                  </label>
                  <ThemedSelect
                    value={statusChangeModal.assigneeId}
                    onChange={(e) =>
                      setStatusChangeModal((prev) =>
                        prev ? { ...prev, assigneeId: e.target.value } : null
                      )
                    }
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-semibold text-slate-700 focus:outline-hidden focus:border-emerald-600 cursor-pointer"
                  >
                    <option value="">Select Assignee</option>
                    {(() => {
                      const chosenTeam = teams.find((t) => String(t.id) === String(statusChangeModal.teamId));
                      const pool = chosenTeam && Array.isArray(chosenTeam.members) && chosenTeam.members.length > 0
                        ? chosenTeam.members
                        : employees;
                      return pool.map((emp: any) => (
                        <option key={emp.id} value={emp.id}>
                          {emp.firstName} {emp.lastName}
                        </option>
                      ));
                    })()}
                  </ThemedSelect>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">
                    Start Date <span className="text-rose-500">*</span>
                  </label>
                  <ThemedDateInput
                    value={statusChangeModal.startDate}
                    onChange={(e) =>
                      setStatusChangeModal((prev) =>
                        prev ? { ...prev, startDate: e.target.value } : null
                      )
                    }
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-700 text-xs font-medium"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">
                    Due Date
                  </label>
                  <ThemedDateInput
                    value={statusChangeModal.dueDate}
                    min={statusChangeModal.startDate || undefined}
                    onChange={(e) =>
                      setStatusChangeModal((prev) =>
                        prev ? { ...prev, dueDate: e.target.value } : null
                      )
                    }
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-700 text-xs font-medium"
                  />
                </div>
              </div>

              <div className="pt-2 border-t border-slate-100 flex items-center justify-end gap-2">
                <button
                  type="button"
                  disabled={statusSubmitting}
                  onClick={() => setStatusChangeModal(null)}
                  className="px-4 py-2 rounded-xl text-slate-600 hover:bg-slate-100 font-bold text-xs transition cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={statusSubmitting || !statusChangeModal.startDate}
                  className="flex items-center gap-1.5 px-4 py-2 rounded-xl text-white font-bold text-xs shadow-sm transition active:scale-95 disabled:opacity-50 hover:opacity-90 cursor-pointer"
                  style={{ background: 'linear-gradient(135deg, #2d6a4f, #1b4332)' }}
                >
                  {statusSubmitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>Update Status</span>
                </button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
};
