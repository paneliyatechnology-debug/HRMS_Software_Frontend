'use client';

import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { createPortal } from 'react-dom';
import { BouncingDotsLoader } from '../common/BouncingDotsLoader';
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
  ChevronLeft,
  ChevronRight,
  Layers,
  Sparkles,
  X,
  RefreshCw,
  AlertTriangle,
  RotateCcw,
  ClipboardList,
  Play,
} from 'lucide-react';
import { api } from '../../lib/api';
import { useSocket } from '../../context/SocketContext';
import { useAuth } from '../../context/AuthContext';
import { canManageTasks } from '../../lib/rolePermissions';
import { Employee, Department } from '../../types/hrms';
import { ExpandableSearchButton } from '../common/ExpandableSearchButton';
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
  teamName?: string | null;
  departmentId?: string | null;
  departmentName?: string | null;
  assigneeId?: string;
  assigneeName?: string | null;
  createdByName?: string | null;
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
  createdById?: string;
  creatorId?: string;
  assignedById?: string;
  createdBy?: string | { id?: string; userId?: string; employeeId?: string };
  assignedBy?: string | { id?: string; userId?: string; employeeId?: string };
  createdAt?: string;
  updatedAt?: string;
}

const PRIORITY_BADGES: Record<string, { label: string; bg: string; text: string; border: string; cardCls: string; cardStyle: React.CSSProperties }> = {
  LOW: {
    label: 'Low',
    bg: 'bg-emerald-50',
    text: 'text-emerald-700',
    border: 'border-emerald-200',
    cardCls: 'border-l-[3px]',
    cardStyle: { backgroundColor: '#F0FDF4', borderColor: '#BBF7D0', borderLeftColor: '#16A34A' },
  },
  MEDIUM: {
    label: 'Medium',
    bg: 'bg-blue-50',
    text: 'text-blue-700',
    border: 'border-blue-200',
    cardCls: 'border-l-[3px]',
    cardStyle: { backgroundColor: '#EFF6FF', borderColor: '#BFDBFE', borderLeftColor: '#2563EB' },
  },
  HIGH: {
    label: 'High',
    bg: 'bg-amber-50',
    text: 'text-amber-700',
    border: 'border-amber-200',
    cardCls: 'border-l-[3px]',
    cardStyle: { backgroundColor: '#FFFBEB', borderColor: '#FDE68A', borderLeftColor: '#D97706' },
  },
  URGENT: {
    label: 'Urgent',
    bg: 'bg-rose-50',
    text: 'text-rose-700',
    border: 'border-rose-200',
    cardCls: 'border-l-[3px]',
    cardStyle: { backgroundColor: '#FFF1F2', borderColor: '#FECDD3', borderLeftColor: '#E11D48' },
  },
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
  const [taskPage, setTaskPage] = useState(1);
  const [taskPageSize, setTaskPageSize] = useState(10);
  const [pageSizeMenuOpen, setPageSizeMenuOpen] = useState(false);
  const [serverTotal, setServerTotal] = useState<number | null>(null);
  const [serverTotalPages, setServerTotalPages] = useState<number | null>(null);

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

  const hasLoadedOnceRef = useRef(false);

  // Fetch Tasks
  const fetchTasks = useCallback(async (showFullLoader = !hasLoadedOnceRef.current) => {
    if (showFullLoader) setLoading(true);
    setError(null);
    try {
      const searchVal = searchQuery.trim();
      const res = await api.listTasks({
        page: taskPage,
        limit: taskPageSize,
        ...(searchVal ? { search: searchVal } : {}),
      });
      const list = Array.isArray(res) ? res : res?.data || [];
      setTasks(list);
      if (!Array.isArray(res) && typeof res?.total === 'number') {
        setServerTotal(res.total);
        setServerTotalPages(typeof res.totalPages === 'number' ? res.totalPages : Math.max(1, Math.ceil(res.total / taskPageSize)));
      } else {
        setServerTotal(null);
        setServerTotalPages(null);
      }
      hasLoadedOnceRef.current = true;
    } catch (err: any) {
      console.warn('Could not fetch tasks:', err);
      if (!hasLoadedOnceRef.current) {
        setError(err.message || 'Failed to connect to tasks backend service.');
        setTasks([]);
      }
    } finally {
      setLoading(false);
    }
  }, [searchQuery, taskPage, taskPageSize]);

  useEffect(() => {
    setTaskPage(1);
  }, [searchQuery, statusFilter, priorityFilter, taskPageSize]);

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

  const lastLocalTaskMutationAtRef = useRef<number>(0);

  useEffect(() => {
    const onTaskUpdate = (event: Event) => {
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      if (Date.now() - lastLocalTaskMutationAtRef.current < 3000) return;
      const detail = (event as CustomEvent).detail;
      const isTargetedNotification = Boolean(detail && detail.module === 'tasks');
      // Team Leaders / Managers / Admins see live updates for their team;
      // regular Employees only refetch when they receive a targeted task notification.
      if (!isTargetedNotification && !canManageTasks(user)) return;
      void fetchTasks(false);
    };
    window.addEventListener('hrms_tasks_updated', onTaskUpdate);
    return () => {
      window.removeEventListener('hrms_tasks_updated', onTaskUpdate);
    };
  }, [fetchTasks, user]);

  const getTodayLocalDate = () => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  };

  // Open Create Modal
  const handleOpenCreateModal = () => {
    setFormTitle('');
    setFormDescription('');
    setFormPriority('MEDIUM');
    setFormStatus('TODO');
    setFormAssigneeId('');
    setFormTeamId(teams[0]?.id || '');
    setFormStartDate(getTodayLocalDate());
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
  const isTaskCreator = (task: TaskItem) => {
    const myIds = new Set(
      [user?.id, user?.employeeId, (user as any)?.userId].filter(Boolean).map((v) => String(v))
    );
    const rawCreators = [
      task.createdById,
      task.creatorId,
      task.assignedById,
      typeof task.createdBy === 'string' ? task.createdBy : task.createdBy?.id,
      typeof task.createdBy === 'object' && task.createdBy !== null ? task.createdBy.userId : undefined,
      typeof task.createdBy === 'object' && task.createdBy !== null ? task.createdBy.employeeId : undefined,
      typeof task.assignedBy === 'string' ? task.assignedBy : task.assignedBy?.id,
      typeof task.assignedBy === 'object' && task.assignedBy !== null ? task.assignedBy.userId : undefined,
      typeof task.assignedBy === 'object' && task.assignedBy !== null ? task.assignedBy.employeeId : undefined,
    ]
      .filter(Boolean)
      .map((v) => String(v));
    if (rawCreators.length === 0) return canManageTasks(user);
    return rawCreators.some((cid) => myIds.has(cid));
  };

  const handleOpenEditModal = (task: TaskItem) => {
    if (portalMode === 'employee' || !isTaskCreator(task)) return;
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

  const applyTaskStatusUpdate = async (
    task: TaskItem,
    newStatus: string,
    startDate: string,
    dueDate: string
  ) => {
    const cleanDue = (dueDate || task.dueDate || task.endDate || '').toString().slice(0, 10);
    const rawStart = (startDate || task.startDate || cleanDue || getTodayLocalDate()).toString().slice(0, 10);
    const resolvedStartDate = cleanDue && rawStart > cleanDue ? cleanDue : rawStart;
    const resolvedTeamId = task.teamId || (task.team as any)?.id || undefined;
    const resolvedAssigneeId = task.assigneeId || (task.assignee as any)?.id || undefined;
    const matchedTeam = teams.find((t) => String(t.id) === String(resolvedTeamId));
    const matchedEmp = employees.find((emp: any) => String(emp.id) === String(resolvedAssigneeId));
    const previousTasks = tasks;

    // Optimistic update for instant UI feedback
    setTasks((prev) =>
      prev.map((t) =>
        t.id === task.id
          ? {
              ...t,
              status: newStatus,
              priority: task.priority || t.priority,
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

    setStatusSubmitting(true);
    lastLocalTaskMutationAtRef.current = Date.now();
    try {
      await api.editTask(task.id, {
        title: task.title,
        description: task.description || undefined,
        status: newStatus,
        priority: task.priority || 'MEDIUM',
        startDate: resolvedStartDate,
        dueDate: dueDate || undefined,
        endDate: dueDate || undefined,
        teamId: resolvedTeamId,
        assigneeId: resolvedAssigneeId,
      });
      showToast?.({
        type: 'success',
        title: 'Status Updated',
        message: `Task moved to ${newStatus}.`,
      });
      setStatusChangeModal(null);
    } catch (err: any) {
      setTasks(previousTasks);
      showToast?.({
        type: 'error',
        title: 'Status Update Failed',
        message: err.message || 'Could not update status.',
      });
    } finally {
      setStatusSubmitting(false);
    }
  };

  // Drag & Drop Status Change -> updates task status & details automatically without opening modal
  const handleDropStatusChange = async (task: TaskItem, newStatus: string) => {
    if (!newStatus || newStatus === task.status) return;
    const todayStr = getTodayLocalDate();
    const defaultStart =
      newStatus === 'IN_PROGRESS'
        ? todayStr
        : task.startDate
          ? String(task.startDate).split('T')[0]
          : todayStr;
    const rawDue = task.dueDate || task.endDate || '';
    const defaultDue = rawDue ? String(rawDue).split('T')[0] : '';
    await applyTaskStatusUpdate(task, newStatus, defaultStart, defaultDue);
  };

  // Inline Quick Status Change -> opens confirmation modal with all required fields
  const handleQuickStatusChange = (task: TaskItem, newStatus: string) => {
    if (!newStatus || newStatus === task.status) return;
    const todayStr = getTodayLocalDate();
    const defaultStart =
      newStatus === 'IN_PROGRESS'
        ? todayStr
        : task.startDate
          ? String(task.startDate).split('T')[0]
          : todayStr;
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
    const { task, newStatus, startDate, dueDate } = statusChangeModal;
    await applyTaskStatusUpdate(task, newStatus, startDate, dueDate);
  };

  // Filtered Tasks (search handled via backend payload)
  const filteredTasks = useMemo(() => {
    return tasks.filter((t) => {
      const matchStatus = statusFilter === 'ALL' || t.status === statusFilter;
      const matchPriority = priorityFilter === 'ALL' || t.priority === priorityFilter;
      return matchStatus && matchPriority;
    });
  }, [tasks, statusFilter, priorityFilter]);

  const effectiveTotal = serverTotal !== null && statusFilter === 'ALL' && priorityFilter === 'ALL'
    ? serverTotal
    : filteredTasks.length;
  const effectiveTotalPages = serverTotalPages !== null && statusFilter === 'ALL' && priorityFilter === 'ALL'
    ? Math.max(1, serverTotalPages)
    : Math.max(1, Math.ceil(effectiveTotal / taskPageSize));
  const safeTaskPage = Math.min(taskPage, effectiveTotalPages);
  const paginatedTasks = useMemo(() => {
    if (serverTotal !== null && statusFilter === 'ALL' && priorityFilter === 'ALL' && filteredTasks.length <= taskPageSize) {
      return filteredTasks;
    }
    const startIdx = (safeTaskPage - 1) * taskPageSize;
    return filteredTasks.slice(startIdx, startIdx + taskPageSize);
  }, [filteredTasks, serverTotal, statusFilter, priorityFilter, taskPageSize, safeTaskPage]);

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
    <div className="h-[calc(100dvh-136px)] lg:h-[calc(100dvh-64px)] w-full bg-white flex flex-col select-none overflow-hidden">
      {/* ── KPI Metric Strip ───────────────────────────────────── */}
      <div className="px-3 sm:px-4 py-2.5 border-b border-[#E2EAE5] grid grid-cols-2 lg:grid-cols-4 gap-3 bg-white shrink-0">
        {[
          { label: 'Total Tasks', value: stats.total, Icon: ClipboardList },
          { label: 'In Progress', value: stats.inProgress, Icon: RefreshCw },
          { label: 'Pending Review', value: stats.inReview + stats.todo, Icon: Clock },
          { label: 'Completed', value: stats.completed, Icon: CheckCircle2 },
        ].map(({ label, value, Icon }) => (
          <div
            key={label}
            className="px-3.5 py-2.5 rounded-xl bg-gradient-to-br from-[#ECFDF5] via-[#F2FBF6] to-white border border-[#CBEAD8] shadow-2xs flex items-center justify-between gap-2"
          >
            <div className="min-w-0">
              <span className="text-[11px] font-semibold text-[#166534]">{label}</span>
              <p className="text-xl font-bold tracking-tight text-[#0F2A1D] tabular-nums">{value}</p>
            </div>
            <div className="w-9 h-9 rounded-xl border border-[#166534]/30 text-[#166534] flex items-center justify-center shrink-0">
              <Icon className="w-4 h-4" />
            </div>
          </div>
        ))}
      </div>

      {/* ── Search & Filter Toolbar ─────────────────────────── */}
      <div className="relative z-30 px-3 sm:px-3 py-1 border-b border-[#E2EAE5] bg-white flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 shrink-0">
        <ExpandableSearchButton
          value={searchQuery}
          onChange={setSearchQuery}
          placeholder="Search task title or description..."
          buttonLabel="Search"
          buttonClassName="h-8 rounded-[12px] border-[#E2EAE5] text-[#111827]"
          inputClassName="h-8 rounded-[12px] border-[#E2EAE5]"
        />

        <div className="flex items-center justify-end shrink-0">
          <TasksCombinedFilterDropdown
            statusFilter={statusFilter}
            onSelectStatus={setStatusFilter}
            priorityFilter={priorityFilter}
            onSelectPriority={setPriorityFilter}
          />
        </div>
      </div>

      {/* â”€â”€ Error Banner â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ */}
      {error && (
        <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 text-amber-800 text-xs flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={() => void fetchTasks(true)}
            className="px-3 py-1 rounded-lg bg-amber-200/80 hover:bg-amber-300 text-amber-900 font-bold text-[11px] transition cursor-pointer"
          >
            Retry
          </button>
        </div>
      )}

      {/* ── Tasks Table / Cards ────────────────────────────── */}
      <div className="flex-1 min-h-0 overflow-y-auto flex flex-col">
      {loading ? (
        <div className="bg-white rounded-3xl border border-[#E1E8E4] p-12 text-center shadow-xs">
          <BouncingDotsLoader size="md" colorClass="bg-[#065D35]" className="mx-auto mb-2" />
          <p className="text-xs font-bold text-[#182820]">Loading tasks from backend database...</p>
        </div>
      ) : filteredTasks.length === 0 ? (
        <div className="relative flex-1 overflow-hidden bg-white p-8 sm:p-12 text-center flex flex-col items-center justify-center">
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
              className="w-40 h-28 mx-auto mb-3 object-contain select-none"
            />
            <p className="text-lg font-extrabold text-[#182820]">
              {tasks.length === 0 ? 'No Tasks Created Yet' : 'No tasks found'}
            </p>
            <p className="text-xs text-[#68766F] mt-1.5 max-w-sm mx-auto">
              {searchQuery || statusFilter !== 'ALL' || priorityFilter !== 'ALL'
                ? 'Try adjusting your search query or filters to find what you are looking for.'
                : canManageTasks(user)
                  ? 'Create the first task deliverable for your team using the button below.'
                  : 'No tasks have been assigned to you yet.'}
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
                  className="px-3 py-1 rounded-xl text-xs font-semibold text-[#087C35] bg-[#F2F8F5] border border-[#cdebd9] hover:bg-[#d9f3e4] transition inline-flex items-center gap-1.5 cursor-pointer shadow-2xs"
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
                  className="px-2.5 py-1 rounded-xl text-xs font-bold text-white transition inline-flex items-center gap-1.5 cursor-pointer shadow-sm hover:opacity-95 active:scale-95"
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
        <div className={`flex-1 grid grid-cols-1 ${statusFilter === 'ALL' ? 'md:grid-cols-2 xl:grid-cols-4' : 'max-w-xl'} divide-y md:divide-y-0 md:divide-x divide-[#E2EAE5] bg-white`}>
          {([
            {
              key: 'TODO',
              title: 'To Do',
              subtitle: 'Ready to start',
              dotCls: 'bg-amber-500',
              headerBg: 'bg-amber-50/70 border-amber-200/80 text-amber-900',
              cardBg: 'bg-white border-[#E2EAE5] border-l-[3px] border-l-amber-400 hover:border-[#cbd5e1] hover:border-l-amber-500',
              items: paginatedTasks.filter((t) => t.status !== 'IN_PROGRESS' && t.status !== 'IN_REVIEW' && t.status !== 'COMPLETED'),
            },
            {
              key: 'IN_PROGRESS',
              title: 'In Progress',
              subtitle: 'Currently active',
              dotCls: 'bg-sky-500 animate-pulse',
              headerBg: 'bg-sky-50/70 border-sky-200/80 text-sky-900',
              cardBg: 'bg-white border-[#E2EAE5] border-l-[3px] border-l-sky-500 hover:border-[#cbd5e1] hover:border-l-sky-600',
              items: paginatedTasks.filter((t) => t.status === 'IN_PROGRESS'),
            },
            {
              key: 'IN_REVIEW',
              title: 'In Review',
              subtitle: 'Awaiting review',
              dotCls: 'bg-violet-500',
              headerBg: 'bg-violet-50/70 border-violet-200/80 text-violet-900',
              cardBg: 'bg-white border-[#E2EAE5] border-l-[3px] border-l-violet-500 hover:border-[#cbd5e1] hover:border-l-violet-600',
              items: paginatedTasks.filter((t) => t.status === 'IN_REVIEW'),
            },
            {
              key: 'COMPLETED',
              title: 'Completed',
              subtitle: 'Finished',
              dotCls: 'bg-emerald-600',
              headerBg: 'bg-emerald-50/70 border-emerald-200/80 text-emerald-900',
              cardBg: 'bg-white border-[#E2EAE5] border-l-[3px] border-l-emerald-500 hover:border-[#cbd5e1] hover:border-l-emerald-600',
              items: paginatedTasks.filter((t) => t.status === 'COMPLETED'),
            },
          ] as const).map((lane) => {
            if (statusFilter !== 'ALL' && statusFilter !== lane.key) return null;

            return (
              <div
                key={lane.key}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  const taskId = e.dataTransfer.getData('text/plain');
                  const dragged = filteredTasks.find((t) => t.id === taskId);
                  if (dragged && dragged.status !== lane.key) {
                    void handleDropStatusChange(dragged, lane.key);
                  }
                }}
                className="p-4 sm:p-5 flex flex-col gap-3 min-h-[260px] bg-white"
              >
                <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-[#EEF4F0]">
                  <div className="flex items-center gap-2 min-w-0">
                    <h3 className="text-sm font-bold text-[#111827] truncate">{lane.title}</h3>
                    <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold border ${lane.headerBg}`}>
                      {lane.items.length}
                    </span>
                  </div>
                  <span className="text-[11px] text-[#64748B] hidden sm:inline">{lane.subtitle}</span>
                </div>

                {lane.items.length === 0 ? (
                  <div className="flex-1 flex items-center justify-center py-8 px-4 rounded-xl border border-dashed border-slate-200 bg-slate-50/40 text-center text-xs text-slate-400">
                    {lane.key === 'IN_PROGRESS'
                      ? 'No tasks in progress. Click "Start" on a To Do card to begin.'
                      : `No ${lane.title.toLowerCase()} tasks.`}
                  </div>
                ) : (
                  <div className="space-y-1.5 flex-1 max-h-[calc(100dvh-310px)] overflow-y-auto [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden">
                    {lane.items.map((task) => {
                      const pBadge = PRIORITY_BADGES[String(task.priority || 'MEDIUM').toUpperCase()] || PRIORITY_BADGES.MEDIUM;
                      const matchedEmp = employees.find((e) => e.id === task.assigneeId);
                      const assigneeName =
                        task.assigneeName ||
                        task.assignee?.fullName ||
                        (task.assignee?.firstName ? `${task.assignee.firstName} ${task.assignee.lastName || ''}`.trim() : null) ||
                        (matchedEmp ? `${matchedEmp.firstName} ${matchedEmp.lastName}`.trim() : null) ||
                        'Unassigned';
                      const shortDate = task.dueDate || task.endDate
                        ? new Date(task.dueDate || task.endDate!).toLocaleDateString('en-GB', { day: '2-digit', month: 'short' })
                        : null;

                      return (
                        <div
                          key={task.id}
                          draggable
                          onDragStart={(e) => {
                            e.dataTransfer.setData('text/plain', task.id);
                          }}
                          style={{ backgroundColor: '#EFF6FF', borderColor: '#BFDBFE', borderLeftColor: '#2563EB' }}
                          className="group rounded-lg border border-l-[3px] px-2.5 py-2 shadow-2xs hover:shadow-xs transition-all cursor-grab active:cursor-grabbing"
                        >
                          {/* Row 1: Title + Priority + Quick Icons */}
                          <div className="flex items-center justify-between gap-1.5">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <h4 className="text-[12.5px] font-semibold text-[#111827] truncate">
                                {task.title}
                              </h4>
                              <span className={`inline-flex items-center px-1.5 py-[1px] rounded text-[9px] font-bold border shrink-0 ${pBadge.bg} ${pBadge.text} ${pBadge.border}`}>
                                {pBadge.label}
                              </span>
                            </div>

                            <div className="flex items-center gap-0.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => handleOpenViewModal(task)}
                                className="p-1 rounded text-slate-400 hover:text-slate-800 hover:bg-slate-100 transition cursor-pointer"
                                title="View details"
                              >
                                <Eye className="w-3 h-3" />
                              </button>
                              {portalMode !== 'employee' && isTaskCreator(task) && (
                                <button
                                  type="button"
                                  onClick={() => handleOpenEditModal(task)}
                                  className="p-1 rounded text-slate-400 hover:text-blue-600 hover:bg-blue-50 transition cursor-pointer"
                                  title="Edit task"
                                >
                                  <Edit2 className="w-3 h-3" />
                                </button>
                              )}
                              {canManageTasks(user) && (
                                <button
                                  type="button"
                                  onClick={() => setDeletingTaskId(task.id)}
                                  className="p-1 rounded text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition cursor-pointer"
                                  title="Delete task"
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              )}
                            </div>
                          </div>

                          {/* Row 2: Assignee + Date + Compact Action Pill */}
                          <div className="mt-1.5 flex items-center justify-between gap-2 text-[10.5px]">
                            <div className="flex items-center gap-1.5 min-w-0 text-[#475569]">
                              <div className="w-4 h-4 rounded-full bg-[#eef5f0] border border-[#dce8e0] text-[#1b4332] flex items-center justify-center text-[8px] font-bold shrink-0">
                                {assigneeName[0]?.toUpperCase() || 'U'}
                              </div>
                              <span className="truncate font-medium max-w-[110px]">{assigneeName}</span>
                              {shortDate && (
                                <span className="text-[10px] text-[#64748B] shrink-0">• {shortDate}</span>
                              )}
                            </div>

                            {lane.key === 'TODO' ? (
                              <button
                                type="button"
                                onClick={() => void handleQuickStatusChange(task, 'IN_PROGRESS')}
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#166534] hover:bg-[#14532D] text-white text-[10px] font-semibold transition cursor-pointer active:scale-95 shrink-0"
                              >
                                <Play className="w-2.5 h-2.5 fill-current" />
                                <span>Start</span>
                              </button>
                            ) : lane.key === 'IN_PROGRESS' ? (
                              <button
                                type="button"
                                onClick={() => void handleQuickStatusChange(task, 'IN_REVIEW')}
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-violet-600 hover:bg-violet-700 text-white text-[10px] font-semibold transition cursor-pointer active:scale-95 shrink-0"
                              >
                                <Eye className="w-2.5 h-2.5" />
                                <span>Review</span>
                              </button>
                            ) : lane.key === 'IN_REVIEW' ? (
                              <button
                                type="button"
                                onClick={() => void handleQuickStatusChange(task, 'COMPLETED')}
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-semibold transition cursor-pointer active:scale-95 shrink-0"
                              >
                                <CheckCircle2 className="w-2.5 h-2.5" />
                                <span>Done</span>
                              </button>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-700 shrink-0">
                                <CheckCircle2 className="w-2.5 h-2.5" />
                                <span>Done</span>
                              </span>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
      </div>

      {/* Attendance-style Pagination Footer */}
      {!loading && !error && effectiveTotal > 0 && (
        <div className="shrink-0 px-3 sm:px-4 py-2 border-t border-[#E2EAE5] bg-white flex flex-wrap items-center justify-between gap-2 text-xs text-[#64748B]">
          <div className="flex items-center gap-2">
            <span className="font-medium text-[#475569]">Rows per page</span>
            <div className="relative">
              <button
                type="button"
                onClick={() => setPageSizeMenuOpen((prev) => !prev)}
                className="h-7 px-2.5 rounded-lg border border-[#E2EAE5] bg-white hover:bg-[#F8FBF9] text-[#111827] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <span>{taskPageSize} / page</span>
                <ChevronDown className="w-3.5 h-3.5 text-[#166534]" />
              </button>
              {pageSizeMenuOpen && (
                <div className="absolute left-0 bottom-full mb-1.5 w-28 p-1 rounded-xl bg-white border border-[#E2EAE5] shadow-[0_12px_28px_-10px_rgba(15,23,42,0.18)] z-40 flex flex-col gap-0.5">
                  {[10, 20, 50, 100].map((size) => (
                    <button
                      key={size}
                      type="button"
                      onClick={() => {
                        setTaskPageSize(size);
                        setTaskPage(1);
                        setPageSizeMenuOpen(false);
                      }}
                      className={`w-full text-left px-2.5 py-1 rounded-lg text-xs font-semibold cursor-pointer ${
                        taskPageSize === size ? 'bg-[#166534] text-white' : 'text-[#111827] hover:bg-[#E5F5EB]'
                      }`}
                    >
                      {size} / page
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="flex items-center gap-3">
            <span className="font-medium text-[#475569] tabular-nums">
              Showing {Math.min((safeTaskPage - 1) * taskPageSize + 1, effectiveTotal)}–{Math.min(safeTaskPage * taskPageSize, effectiveTotal)} of {effectiveTotal}
            </span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                disabled={safeTaskPage <= 1}
                onClick={() => setTaskPage((p) => Math.max(1, p - 1))}
                className="h-7 w-7 rounded-lg border border-[#E2EAE5] bg-white hover:bg-[#F8FBF9] text-[#111827] inline-flex items-center justify-center disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                aria-label="Previous page"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <span className="h-7 min-w-[28px] px-2 rounded-lg bg-[#166534] text-white font-bold inline-flex items-center justify-center tabular-nums">
                {safeTaskPage}
              </span>
              <button
                type="button"
                disabled={safeTaskPage >= effectiveTotalPages}
                onClick={() => setTaskPage((p) => Math.min(effectiveTotalPages, p + 1))}
                className="h-7 w-7 rounded-lg border border-[#E2EAE5] bg-white hover:bg-[#F8FBF9] text-[#111827] inline-flex items-center justify-center disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                aria-label="Next page"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Ã¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•Â
          CREATE / EDIT TASK MODAL
      Ã¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•Â */}
      {(createModalOpen || Boolean(editTaskData)) && typeof document !== 'undefined' && createPortal(
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-[9999] flex items-center justify-center p-4 bg-slate-900/15 animate-in fade-in duration-200"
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
                    className="w-full px-2.5 py-1 bg-slate-50 border border-slate-200 rounded-xl focus:outline-hidden focus:border-emerald-600 focus:bg-white transition"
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
                    className="w-full px-2.5 py-1 bg-slate-50 border border-slate-200 rounded-xl focus:outline-hidden focus:border-emerald-600 focus:bg-white transition"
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
                      className="w-full px-2.5 py-1 bg-slate-50 border border-slate-200 rounded-xl font-semibold text-slate-700 focus:outline-hidden focus:border-emerald-600 cursor-pointer"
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
                      className="w-full px-2.5 py-1 bg-slate-50 border border-slate-200 rounded-xl font-semibold text-slate-700 focus:outline-hidden focus:border-emerald-600 cursor-pointer"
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
                      className="w-full px-2.5 py-1 bg-slate-50 border border-slate-200 rounded-xl font-semibold text-slate-700 focus:outline-hidden focus:border-emerald-600 cursor-pointer"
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
                      className="w-full px-2.5 py-1 bg-slate-50 border border-slate-200 rounded-xl font-semibold text-slate-700 focus:outline-hidden focus:border-emerald-600 cursor-pointer"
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
                      className="w-full px-2.5 py-1 bg-slate-50 border border-slate-200 rounded-xl focus:outline-hidden focus:border-emerald-600 focus:bg-white transition text-slate-700 text-xs font-medium"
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
                      className="w-full px-2.5 py-1 bg-slate-50 border border-slate-200 rounded-xl focus:outline-hidden focus:border-emerald-600 focus:bg-white transition text-slate-700 text-xs font-medium"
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
                  className="px-3 py-1 rounded-xl text-slate-600 hover:bg-slate-100 font-bold text-xs transition cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting || Boolean(selectedFormTeam && !teamHasLeader)}
                  title={selectedFormTeam && !teamHasLeader ? 'No Team Leader assigned to this team' : undefined}
                  className="flex items-center gap-1.5 px-3 py-1 rounded-xl text-white font-bold text-xs shadow-sm transition active:scale-95 disabled:opacity-50 hover:opacity-90 cursor-pointer"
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

      {/* Ã¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•Â
          VIEW TASK DETAILS MODAL (calls GET /tasks/:id)
      Ã¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•Â */}
      {Boolean(viewTaskData) && typeof document !== 'undefined' && createPortal(
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-[9999] flex items-center justify-center p-3 sm:p-4 bg-slate-900/15 animate-in fade-in duration-200"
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
                      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Department</span>
                      <p className="font-medium text-slate-700 mt-0.5">{viewTaskData?.departmentName || '—'}</p>
                    </div>
                    <div>
                      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Team</span>
                      <p className="font-medium text-slate-700 mt-0.5">{viewTaskData?.team?.name || viewTaskData?.teamName || '—'}</p>
                    </div>
                    <div>
                      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Assigned To</span>
                      <p className="font-medium text-slate-700 mt-0.5">
                        {viewTaskData?.assignee?.fullName || viewTaskData?.assigneeName || '—'}
                      </p>
                    </div>
                    <div>
                      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Assigned / Created By</span>
                      <p className="font-medium text-slate-700 mt-0.5">{viewTaskData?.createdByName || '—'}</p>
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
                className="px-3 py-1 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs transition cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* Ã¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•Â
          DELETE CONFIRMATION MODAL (calls DELETE /tasks/:id)
      Ã¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•ÂÃ¢•Â */}
      {Boolean(deletingTaskId) && typeof document !== 'undefined' && createPortal(
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-[9999] flex items-center justify-center p-3 sm:p-4 bg-slate-900/15 animate-in fade-in duration-200"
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
                className="px-3 py-1 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs transition cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={handleDeleteTask}
                className="flex items-center gap-1.5 px-3 py-1 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs shadow-sm transition active:scale-95 disabled:opacity-50 cursor-pointer"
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
          className="fixed inset-0 z-[9999] flex items-center justify-center p-3 sm:p-4 bg-slate-900/15 animate-in fade-in duration-200"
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
                    className="w-full px-2.5 py-1 bg-slate-50 border border-slate-200 rounded-xl font-semibold text-slate-700 focus:outline-hidden focus:border-emerald-600 cursor-pointer"
                  >
                    <option value="TODO">To Do</option>
                    <option value="IN_PROGRESS">In Progress</option>
                    <option value="IN_REVIEW">In Review</option>
                    <option value="COMPLETED">Completed</option>
                  </ThemedSelect>
                </div>

                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">
                    Priority
                  </label>
                  <div className="w-full px-2.5 py-1 bg-slate-100/80 border border-slate-200 rounded-xl font-semibold text-slate-600 cursor-not-allowed select-none">
                    {(PRIORITY_BADGES[statusChangeModal.task.priority] || PRIORITY_BADGES.MEDIUM).label}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">
                    Team
                  </label>
                  <div className="w-full px-2.5 py-1 bg-slate-100/80 border border-slate-200 rounded-xl font-semibold text-slate-600 cursor-not-allowed select-none truncate">
                    {teams.find((t) => String(t.id) === String(statusChangeModal.teamId))?.name ||
                      statusChangeModal.task.team?.name ||
                      'No Team'}
                  </div>
                </div>

                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">
                    Assignee
                  </label>
                  <div className="w-full px-2.5 py-1 bg-slate-100/80 border border-slate-200 rounded-xl font-semibold text-slate-600 cursor-not-allowed select-none truncate">
                    {(() => {
                      const emp = employees.find((e) => String(e.id) === String(statusChangeModal.assigneeId));
                      if (emp) return `${emp.firstName} ${emp.lastName}`.trim();
                      const a = statusChangeModal.task.assignee;
                      if (a?.fullName) return a.fullName;
                      if (a?.firstName) return `${a.firstName} ${a.lastName || ''}`.trim();
                      return 'Unassigned';
                    })()}
                  </div>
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
                    className="w-full px-2.5 py-1 bg-slate-50 border border-slate-200 rounded-xl text-slate-700 text-xs font-medium"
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
                    className="w-full px-2.5 py-1 bg-slate-50 border border-slate-200 rounded-xl text-slate-700 text-xs font-medium"
                  />
                </div>
              </div>

              <div className="pt-2 border-t border-slate-100 flex items-center justify-end gap-2">
                <button
                  type="button"
                  disabled={statusSubmitting}
                  onClick={() => setStatusChangeModal(null)}
                  className="px-3 py-1 rounded-xl text-slate-600 hover:bg-slate-100 font-bold text-xs transition cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={statusSubmitting || !statusChangeModal.startDate}
                  className="flex items-center gap-1.5 px-3 py-1 rounded-xl text-white font-bold text-xs shadow-sm transition active:scale-95 disabled:opacity-50 hover:opacity-90 cursor-pointer"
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

const TASK_STATUS_OPTIONS = [
  { value: 'ALL', label: 'All' },
  { value: 'TODO', label: 'To Do' },
  { value: 'IN_PROGRESS', label: 'In Progress' },
  { value: 'IN_REVIEW', label: 'In Review' },
  { value: 'COMPLETED', label: 'Completed' },
] as const;

const TASK_PRIORITY_OPTIONS = [
  { value: 'ALL', label: 'All' },
  { value: 'LOW', label: 'Low' },
  { value: 'MEDIUM', label: 'Medium' },
  { value: 'HIGH', label: 'High' },
  { value: 'URGENT', label: 'Urgent' },
] as const;

function TasksCombinedFilterDropdown({
  statusFilter,
  onSelectStatus,
  priorityFilter,
  onSelectPriority,
}: {
  statusFilter: string;
  onSelectStatus: (status: string) => void;
  priorityFilter: string;
  onSelectPriority: (priority: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [activeSubMenu, setActiveSubMenu] = useState<'status' | 'priority' | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const barRef = useRef<HTMLDivElement | null>(null);
  const btnRefs = useRef<Record<'status' | 'priority', HTMLButtonElement | null>>({
    status: null,
    priority: null,
  });
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [pill, setPill] = useState<{ left: number; width: number }>({ left: 0, width: 0 });

  const openMenu = () => {
    if (closeTimerRef.current) {
      clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
    setOpen(true);
  };

  const scheduleClose = () => {
    if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
    closeTimerRef.current = setTimeout(() => {
      setOpen(false);
      setActiveSubMenu(null);
    }, 160);
  };

  const activePillKey: 'status' | 'priority' | null =
    activeSubMenu || (statusFilter !== 'ALL' ? 'status' : priorityFilter !== 'ALL' ? 'priority' : null);

  const updatePill = useCallback(() => {
    if (!activePillKey) {
      setPill({ left: 0, width: 0 });
      return;
    }
    const activeEl = btnRefs.current[activePillKey];
    const parentEl = barRef.current;
    if (!activeEl || !parentEl) return;
    const elRect = activeEl.getBoundingClientRect();
    const parentRect = parentEl.getBoundingClientRect();
    setPill({
      left: elRect.left - parentRect.left - parentEl.clientLeft,
      width: elRect.width,
    });
  }, [activePillKey]);

  React.useLayoutEffect(() => {
    updatePill();
  }, [updatePill, open, statusFilter, priorityFilter]);

  useEffect(() => {
    window.addEventListener('resize', updatePill);
    return () => window.removeEventListener('resize', updatePill);
  }, [updatePill]);

  useEffect(() => {
    if (!open) {
      setActiveSubMenu(null);
      return;
    }
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
        setActiveSubMenu(null);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [open]);

  const hasFilter = statusFilter !== 'ALL' || priorityFilter !== 'ALL';
  const statusLabel =
    statusFilter === 'ALL'
      ? 'Status'
      : TASK_STATUS_OPTIONS.find((o) => o.value === statusFilter)?.label || statusFilter;
  const priorityLabel =
    priorityFilter === 'ALL'
      ? 'Priority'
      : TASK_PRIORITY_OPTIONS.find((o) => o.value === priorityFilter)?.label || priorityFilter;

  return (
    <div
      ref={containerRef}
      onMouseEnter={openMenu}
      onMouseLeave={scheduleClose}
      className="relative flex items-center gap-1.5 shrink-0"
    >
      <div
        className={`flex items-center gap-1.5 transition-all duration-300 ease-out origin-right ${
          open
            ? 'max-w-[420px] opacity-100 translate-x-0 overflow-visible'
            : 'max-w-0 w-0 opacity-0 translate-x-3 overflow-hidden pointer-events-none'
        }`}
      >
        <div
          ref={barRef}
          className="relative inline-flex items-center gap-1 p-1 rounded-2xl bg-[#EAF1ED] border border-[#DDE7E1] whitespace-nowrap"
        >
          <span
            aria-hidden="true"
            className="pointer-events-none absolute top-1 bottom-1 left-0 rounded-xl bg-[#166534] shadow-sm transition-all duration-300 ease-out"
            style={{
              transform: `translateX(${pill.left}px)`,
              width: `${pill.width}px`,
              opacity: pill.width > 0 ? 1 : 0,
            }}
          />

          {/* Status Field Pill */}
          <div className="relative z-10">
            <button
              ref={(el) => {
                btnRefs.current.status = el;
              }}
              type="button"
              onClick={() => setActiveSubMenu((prev) => (prev === 'status' ? null : 'status'))}
              className={`h-6 px-2.5 rounded-xl text-[11.5px] font-semibold inline-flex items-center transition-colors duration-200 cursor-pointer whitespace-nowrap ${
                activePillKey === 'status'
                  ? 'text-white'
                  : statusFilter !== 'ALL'
                    ? 'text-[#166534] bg-white/80'
                    : 'text-[#334155] hover:text-[#166534]'
              }`}
            >
              <span>{statusLabel}</span>
            </button>
            {activeSubMenu === 'status' && (
              <div className="absolute left-0 top-full mt-2 w-36 p-1 rounded-xl bg-white border border-[#E2EAE5] shadow-[0_14px_34px_-12px_rgba(15,23,42,0.18)] z-50 flex flex-col gap-0.5 animate-in fade-in slide-in-from-top-1 duration-150">
                {TASK_STATUS_OPTIONS.map((opt) => {
                  const active = statusFilter === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => {
                        onSelectStatus(opt.value);
                        setActiveSubMenu(null);
                      }}
                      className={`w-full text-left px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                        active ? 'bg-[#166534] text-white' : 'text-[#111827] hover:bg-[#E5F5EB]/70'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Priority Field Pill */}
          <div className="relative z-10">
            <button
              ref={(el) => {
                btnRefs.current.priority = el;
              }}
              type="button"
              onClick={() => setActiveSubMenu((prev) => (prev === 'priority' ? null : 'priority'))}
              className={`h-6 px-2.5 rounded-xl text-[11.5px] font-semibold inline-flex items-center transition-colors duration-200 cursor-pointer whitespace-nowrap ${
                activePillKey === 'priority'
                  ? 'text-white'
                  : priorityFilter !== 'ALL'
                    ? 'text-[#166534] bg-white/80'
                    : 'text-[#334155] hover:text-[#166534]'
              }`}
            >
              <span>{priorityLabel}</span>
            </button>
            {activeSubMenu === 'priority' && (
              <div className="absolute right-0 top-full mt-2 w-32 p-1 rounded-xl bg-white border border-[#E2EAE5] shadow-[0_14px_34px_-12px_rgba(15,23,42,0.18)] z-50 flex flex-col gap-0.5 animate-in fade-in slide-in-from-top-1 duration-150">
                {TASK_PRIORITY_OPTIONS.map((opt) => {
                  const active = priorityFilter === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => {
                        onSelectPriority(opt.value);
                        setActiveSubMenu(null);
                      }}
                      className={`w-full text-left px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                        active ? 'bg-[#166534] text-white' : 'text-[#111827] hover:bg-[#E5F5EB]/70'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {hasFilter && (
            <button
              type="button"
              onClick={() => {
                onSelectStatus('ALL');
                onSelectPriority('ALL');
                setActiveSubMenu(null);
              }}
              title="Reset filters"
              className="relative z-10 h-6 px-2 rounded-xl text-[11px] font-semibold text-[#166534] hover:bg-white transition-colors cursor-pointer whitespace-nowrap"
            >
              Reset
            </button>
          )}
        </div>
      </div>

      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        title="Filter by status and priority"
        aria-label="Filter by status and priority"
        className={`h-8 w-8 inline-flex items-center justify-center rounded-[12px] border transition-colors cursor-pointer shrink-0 ${
          hasFilter || open
            ? 'bg-[#166534] text-white border-[#166534] shadow-xs'
            : 'bg-white text-[#111827] border-[#E2EAE5] hover:bg-[#E5F5EB]/60'
        }`}
      >
        <Filter className="w-3.5 h-3.5" />
      </button>
    </div>
  );
}
