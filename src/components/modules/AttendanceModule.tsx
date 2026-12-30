'use client';

import React, { useState, useEffect, useCallback, useRef, useDeferredValue } from 'react';
import { createPortal } from 'react-dom';
import { BouncingDotsLoader } from '../common/BouncingDotsLoader';
import { ConfirmDialog } from '../common/ConfirmDialog';
import { useCompanyLive } from '../../lib/useCompanyLive';
import { getSharpAvatarUrl } from '../../lib/imageUtils';
import { computeRowDurationsFromSnapshot } from '../../lib/attendanceTimer';
import { exportAutoFitExcel } from '../../lib/excelExport';
import {
  Calendar as CalendarIcon,
  CalendarCheck,
  BarChart2,
  Plus,
  Download,
  Star,
  Check,
  AlertCircle,
  X,
  Plane,
  Home,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Clock,
  User,
  List,
  CalendarDays,
  ShieldCheck,
  Coffee,
  Pause,
  Sliders,
  Cpu,
  AlertTriangle,
  Search,
  MapPin,
  LocateFixed,
  Eye,
  EyeOff,
  Mail,
  Lock,
  Store,
  UserPlus,
  Pencil,
  Trash2,
  Users,
  TrendingUp,
  LayoutGrid,
  FileSpreadsheet,
  Play,
  Square,
  RotateCcw,
  RefreshCw,
  Loader2,
  ArrowRight,
  ScanFace,
} from 'lucide-react';
import dynamic from 'next/dynamic';
import { ThemedSelect, ThemedDateInput } from '../common/ThemedControls';
import { formatDisplayDate } from '../../lib/dateUtils';

const BiometricHubModal = dynamic(
  () => import('../modals/BiometricHubModal').then((m) => m.BiometricHubModal),
  { ssr: false }
);
import { AttendanceRecord, Employee } from '../../types/hrms';
import {
  getAllAttendanceRecords,
  getTodayRecordForEmployee,
  getLiveActiveSeconds,
  getLiveBreakSeconds,
  parseBreakTimeToSeconds,
  formatSecondsToWords,
  formatSecondsToHMS,
  getTodayDateString,
  normalizePunchType,
  parsePunchTimestamp,
  parseTimeStringToTimestamp,
  performCheckIn,
  performTakeBreak,
  performResumeWork,
  performCheckOut,
  extractRecordsFromWorkStatus,
  updateLocalRecordFromBackend,
  isMatchEmployee,
} from '../../lib/attendanceService';
import {
  getEmployeeWFHMap,
  setEmployeeWFHStatus,
  isEmployeeWFHEnabled,
  getCurrentGPSLocation,
} from '../../lib/geoService';
import { api, clearApiCache } from '../../lib/api';
import { useSocket } from '../../context/SocketContext';
import { useAuth, isUserAdminRole } from '../../context/AuthContext';
import { useWorkSession } from '../../context/WorkSessionContext';
import { TrackedHoursChart } from '../attendance/TrackedHoursChart';
import { ModernDigitClock } from '../common/ModernDigitClock';
import { DailyShiftConsole } from '../common/DailyShiftConsole';
import { isDateWeekend, getWorkScheduleConfig } from '../../lib/shiftScheduleService';
import { canManageAttendanceSettings, canUserPunch, canUseFaceClock, hasModuleAction } from '../../lib/rolePermissions';

interface AttendanceModuleProps {
  records: AttendanceRecord[];
  employees: Employee[];
  initialTab?: 'today' | 'summary' | string;
  onOpenPunchModal: () => void;
  onRefresh: () => void;
  portalMode?: 'employee' | 'admin';
  loading?: boolean;
}

export const AttendanceModule: React.FC<AttendanceModuleProps> = ({
  records,
  employees,
  initialTab = 'today',
  onOpenPunchModal,
  onRefresh,
  portalMode = 'admin',
  loading = false,
}) => {
  const { user, planStatus } = useAuth();
  const { showToast } = useSocket();
  const {
    status: sessionWorkStatus,
    todaySummary,
    liveWorkedHMS: sessionWorkedHMS,
    liveBreakWords: sessionBreakWords,
    liveBreakHMS: sessionBreakHMS,
    elapsedSeconds: sessionElapsedSeconds,
    breakSeconds: sessionBreakSeconds,
    totalWorkedSeconds: sessionTotalWorkedSeconds,
    totalBreakSeconds: sessionTotalBreakSeconds,
    totalWorkedHMS,
    totalBreakHMS,
    activeSession,
    lastCompletedSession,
    punches: sessionPunches,
    attendanceLogic: sessionAttendanceLogic,
    refresh: refreshWorkSession,
  } = useWorkSession();
  // Permission-aware check: Admin always sees company attendance; HR/others see company attendance only if attendance.manage is enabled
  const rawRole = (user?.role || '').trim().toUpperCase();
  const hasAttendanceManage = canManageAttendanceSettings(user);
  const userIsAdminRole =
    rawRole === 'ADMIN' ||
    rawRole === 'SUPER_ADMIN' ||
    rawRole === 'COMPANY_ADMIN' ||
    rawRole === 'ORG_ADMIN' ||
    hasAttendanceManage;

  const isEmployeeView =
    rawRole === 'ADMIN' || rawRole === 'SUPER_ADMIN' || rawRole === 'COMPANY_ADMIN' || rawRole === 'ORG_ADMIN'
      ? false
      : !hasAttendanceManage;
  const isAdminUser = !isEmployeeView && userIsAdminRole;
  const canEditAttendanceLog = !isEmployeeView && hasModuleAction(user, 'attendance', 'edit', ['attendance.manage']);
  const canDeleteAttendanceLog = !isEmployeeView && hasModuleAction(user, 'attendance', 'delete', ['attendance.manage']);

  const myEmpId = String(user?.employeeId || user?.id || '').trim();
  const myEmpCode = String((user as any)?.employeeCode || '').trim();
  const myEmail = String(user?.email || '').trim().toLowerCase();
  const myFirst = String(user?.firstName || '').trim().toLowerCase();
  const myLast = String(user?.lastName || '').trim().toLowerCase();
  const myFullName = `${myFirst} ${myLast}`.trim();

  // Match the logged in employee from employees list
  const matchedEmployee = React.useMemo(() => {
    return employees.find((emp) => {
      const eId = String(emp.id || (emp as any)._id || '').trim();
      const eUserId = String((emp as any).userId || '').trim();
      const eCode = String(emp.employeeCode || '').trim();
      const eEmail = String(emp.email || '').trim().toLowerCase();
      const eName = `${emp.firstName || ''} ${emp.lastName || ''}`.trim().toLowerCase();

      return (
        (myEmpId && (eId.toLowerCase() === myEmpId.toLowerCase() || eUserId.toLowerCase() === myEmpId.toLowerCase())) ||
        (user?.id && (eId.toLowerCase() === String(user.id).toLowerCase() || eUserId.toLowerCase() === String(user.id).toLowerCase())) ||
        (myEmpCode && eCode.toLowerCase() === myEmpCode.toLowerCase()) ||
        (myEmail && eEmail === myEmail) ||
        (myFullName && eName === myFullName)
      );
    });
  }, [employees, myEmpId, user?.id, myEmpCode, myEmail, myFullName]);

  // Current employee fallback in case employee not registered in employees list
  const currentEmpFallback: Employee = React.useMemo(() => ({
    id: myEmpId || 'emp-self',
    employeeCode: myEmpCode || 'EMP-SELF',
    firstName: user?.firstName || 'Employee',
    lastName: user?.lastName || '',
    email: user?.email || '',
    phone: (user as any)?.phone || '',
    avatarUrl: user?.avatarUrl || '',
    gender: 'Other',
    dateOfBirth: '',
    address: '',
    emergencyContact: { name: '', relationship: '', phone: '' },
    joiningDate: '',
    employmentType: 'Full-time',
    status: 'Active',
    departmentId: (user as any)?.departmentId || '',
    departmentName: (user as any)?.departmentName || '',
    designationId: (user as any)?.designationId || '',
    designationTitle: (user as any)?.designationTitle || '',
    reportingManagerId: '',
    reportingManagerName: '-',
    workLocationId: '',
    workLocationName: '',
    shift: 'General Shift',
    bankDetails: { bankName: '', accountNumber: '', ifscOrRouting: '', accountHolderName: '' },
    taxInformation: { taxId: '', panOrSsn: '', taxRegime: '' },
    education: [],
    previousExperience: [],
    skills: [],
    salary: { basic: 0, hra: 0, allowances: 0, bonus: 0, pf: 0, tax: 0, professionalTax: 0, gross: 0, net: 0 },
    createdAt: '',
    updatedAt: '',
  }), [myEmpId, myEmpCode, user]);

  const selfEmployee: Employee = matchedEmployee || currentEmpFallback;

  // Set of all identifier keys for this employee to match attendance records accurately
  const myCandidateIds = React.useMemo(() => {
    const ids = new Set<string>();
    if (selfEmployee.id) ids.add(selfEmployee.id.toLowerCase());
    if (matchedEmployee?.id) ids.add(matchedEmployee.id.toLowerCase());
    if ((matchedEmployee as any)?._id) ids.add(String((matchedEmployee as any)._id).toLowerCase());
    if ((matchedEmployee as any)?.userId) ids.add(String((matchedEmployee as any).userId).toLowerCase());
    if (user?.employeeId) ids.add(String(user.employeeId).toLowerCase());
    if (user?.id) ids.add(String(user.id).toLowerCase());
    if (myEmpId) ids.add(myEmpId.toLowerCase());
    return ids;
  }, [selfEmployee.id, matchedEmployee, user?.employeeId, user?.id, myEmpId]);

  const isMyAttendanceRecord = (r: AttendanceRecord): boolean => {
    if (!r) return false;
    const recEmpId = String(r.employeeId || '').toLowerCase().trim();
    if (recEmpId && myCandidateIds.has(recEmpId)) return true;
    if ((r as any).userId && myCandidateIds.has(String((r as any).userId).toLowerCase().trim())) return true;
    if (isMatchEmployee(r, selfEmployee.id) || isMatchEmployee(r, user?.id) || isMatchEmployee(r, user?.employeeId) || isMatchEmployee(r, myEmpId)) return true;
    if (r.employeeName && myFullName && r.employeeName.toLowerCase().trim() === myFullName) return true;
    if (matchedEmployee && r.employeeName && `${matchedEmployee.firstName} ${matchedEmployee.lastName}`.toLowerCase().trim() === r.employeeName.toLowerCase().trim()) return true;
    if (isEmployeeView && !recEmpId && !(r as any).userId && (!r.employeeName || r.employeeName === 'Staff Member')) return true;
    return false;
  };

  const resolvedTab: 'today' | 'summary' = 'today';

  const [attendanceSearch, setAttendanceSearch] = useState('');
  const [selectedEmp, setSelectedEmp] = useState('All');
  const [selectedDept, setSelectedDept] = useState('All');
  const [selectedDesig, setSelectedDesig] = useState('All');
  const getWeekStartDateString = () => {
    const todayStr = getTodayDateString();
    const baseDate = new Date(`${todayStr}T00:00:00`);
    const weekStartDate = new Date(baseDate);
    weekStartDate.setDate(baseDate.getDate() - ((baseDate.getDay() + 6) % 7));
    return `${weekStartDate.getFullYear()}-${String(weekStartDate.getMonth() + 1).padStart(2, '0')}-${String(weekStartDate.getDate()).padStart(2, '0')}`;
  };

  const [selectedDate, setSelectedDate] = useState(() => getTodayDateString());
  const [startDate, setStartDate] = useState(() => getWeekStartDateString());
  const [endDate, setEndDate] = useState(() => getTodayDateString());
  const [endDateOpenSignal, setEndDateOpenSignal] = useState(0);
  const [empStartDate, setEmpStartDate] = useState(() => getWeekStartDateString());
  const [empEndDate, setEmpEndDate] = useState(() => getTodayDateString());
  const [empEndDateOpenSignal, setEmpEndDateOpenSignal] = useState(0);
  const [showCustomDateFilter, setShowCustomDateFilter] = useState(false);
  const isDateRangeMode = Boolean(
    startDate && endDate && (startDate !== endDate || startDate !== getTodayDateString()),
  );
  const [dateRecords, setDateRecords] = useState<AttendanceRecord[]>([]);
  const [dateLoading, setDateLoading] = useState(false);
  const [attendancePage, setAttendancePage] = useState(1);
  const [attendancePageSize, setAttendancePageSize] = useState(10);
  const [liveNowMs, setLiveNowMs] = useState<number>(() => Date.now());
  const [selectedMonth, setSelectedMonth] = useState(() => {
    const mNames = [
      'January', 'February', 'March', 'April', 'May', 'June',
      'July', 'August', 'September', 'October', 'November', 'December'
    ];
    return mNames[new Date().getMonth()] || 'November';
  });
  const [selectedYear, setSelectedYear] = useState(() => String(new Date().getFullYear()));
  const [liveRecords, setLiveRecords] = useState<AttendanceRecord[]>([]);
  const [liveWorkedHMS, setLiveWorkedHMS] = useState('00:00:00');
  const [liveBreakWords, setLiveBreakWords] = useState('0s');
  const [actionLoading, setActionLoading] = useState(false);
  const [nowTick, setNowTick] = useState(() => Date.now());
  const [summaryViewMode, setSummaryViewMode] = useState<'cards' | 'grid'>('cards');
  const [detailEmp, setDetailEmp] = useState<Employee | null>(null);
  const [detailModalTab, setDetailModalTab] = useState<'logs' | 'matrix'>('logs');
  const [detailEmpLoading, setDetailEmpLoading] = useState(false);
  const [detailEmpRecords, setDetailEmpRecords] = useState<AttendanceRecord[]>([]);
  const [detailEmpStatusData, setDetailEmpStatusData] = useState<any | null>(null);
  const [expandedPunchId, setExpandedPunchId] = useState<string | null>(null);
  const [viewingLogDetail, setViewingLogDetail] = useState<{
    rec: AttendanceRecord;
    punchesList: any[];
    isWorking: boolean;
    isOnBreak: boolean;
    dateFormatted: string;
  } | null>(null);
  const [expandedAdminEmpId, setExpandedAdminEmpId] = useState<string | null>(null);
  const [selectedRecordKey, setSelectedRecordKey] = useState<string | null>(null);
  const [isPunchLogsExpanded, setIsPunchLogsExpanded] = useState(false);

  useEffect(() => {
    if (viewingLogDetail) {
      window.dispatchEvent(
        new CustomEvent('hrms_header_subroute', {
          detail: {
            title: `Punch Logs (${viewingLogDetail.dateFormatted || 'Details'})`,
            onBack: () => setViewingLogDetail(null),
          },
        })
      );
    } else if (detailEmp) {
      const empName = `${detailEmp.firstName || ''} ${detailEmp.lastName || ''}`.trim();
      window.dispatchEvent(
        new CustomEvent('hrms_header_subroute', {
          detail: {
            title: empName || 'Employee Logs',
            onBack: () => setDetailEmp(null),
          },
        })
      );
    } else {
      window.dispatchEvent(new CustomEvent('hrms_header_subroute', { detail: null }));
    }
  }, [viewingLogDetail, detailEmp]);

  const hasLoadedDataRef = useRef(false);
  useEffect(() => {
    if (employees.length > 0 || records.length > 0) {
      hasLoadedDataRef.current = true;
    }
  }, [employees, records]);

  const fetchDateRangeRecords = useCallback(async (from: string, to: string) => {
    if (!from || !to) {
      setDateRecords([]);
      return;
    }
    setDateLoading(true);
    try {
      const isSingleDay = from === to;
      const sameMonth = from.slice(0, 7) === to.slice(0, 7);
      const monthNum = Number(from.slice(5, 7));
      const yearNum = Number(from.slice(0, 4));
      const collected: AttendanceRecord[] = [];
      let pageNum = 1;
      while (pageNum <= 20) {
        const queryParams: Record<string, any> = isSingleDay
          ? { date: from, startDate: from, endDate: to, page: pageNum, limit: 100 }
          : sameMonth
            ? { date: 'all', startDate: from, endDate: to, month: monthNum, year: yearNum, page: pageNum, limit: 100 }
            : { date: 'all', startDate: from, endDate: to, page: pageNum, limit: 100 };
        const res: any = await api.getAttendance(queryParams);
        const list: AttendanceRecord[] = Array.isArray(res) ? res : Array.isArray(res?.data) ? res.data : [];
        collected.push(...list);
        if (list.length < 100) break;
        pageNum += 1;
      }
      const normalizeDate = (r: any): string => {
        const raw = r?.date || r?.todayDate || r?.attendanceDate || r?.startTime || r?.createdAt || '';
        if (!raw) return '';
        if (typeof raw === 'string' && raw.includes('T')) {
          const parsed = new Date(raw);
          if (!isNaN(parsed.getTime())) {
            return `${parsed.getFullYear()}-${String(parsed.getMonth() + 1).padStart(2, '0')}-${String(parsed.getDate()).padStart(2, '0')}`;
          }
          return raw.split('T')[0];
        }
        return String(raw).slice(0, 10);
      };
      const inRange = collected.filter((r) => {
        const d = normalizeDate(r);
        if (!d) return false;
        return d >= from && d <= to;
      });
      setDateRecords(inRange);
    } catch {
      setDateRecords([]);
    } finally {
      setDateLoading(false);
    }
  }, []);

  useEffect(() => {
    if (isEmployeeView) return;
    void fetchDateRangeRecords(startDate, endDate);
  }, [isEmployeeView, startDate, endDate, fetchDateRangeRecords]);

  useEffect(() => {
    if (!isEmployeeView) return;
    if (!empStartDate && !empEndDate) return;
    void fetchDateRangeRecords(empStartDate || empEndDate, empEndDate || empStartDate);
  }, [isEmployeeView, empStartDate, empEndDate, fetchDateRangeRecords]);

  useEffect(() => {
    setAttendancePage(1);
  }, [attendanceSearch, selectedDept, selectedEmp, selectedDesig, selectedDate, startDate, endDate, empStartDate, empEndDate, isEmployeeView, attendancePageSize]);

  const renderPaginationBar = (_totalItems: number) => null;

  const isDataLoading = Boolean(loading);

  const getPunchTypeBadge = (type: string) => {
    const t = String(type || '').toUpperCase();
    if (t === 'IN' || t === 'CLOCK_IN' || t === 'CLOCK-IN') {
      return {
        label: 'IN',
        title: 'Clocked In',
        color: 'bg-emerald-50 text-emerald-700 border-emerald-200',
        dotColor: 'bg-emerald-500',
        dotBorderColor: 'border-emerald-500',
      };
    }
    if (t === 'BREAK_START' || t === 'BREAK' || t === 'TAKE_BREAK') {
      return {
        label: 'BREAK',
        title: 'Break Started',
        color: 'bg-amber-50 text-amber-700 border-amber-200',
        dotColor: 'bg-amber-500',
        dotBorderColor: 'border-amber-500',
      };
    }
    if (t === 'BREAK_END' || t === 'RESUME' || t === 'RESUME_WORK') {
      return {
        label: 'RESUME',
        title: 'Work Resumed',
        color: 'bg-blue-50 text-blue-700 border-blue-200',
        dotColor: 'bg-blue-500',
        dotBorderColor: 'border-blue-500',
      };
    }
    if (t === 'OUT' || t === 'CLOCK_OUT' || t === 'CLOCK-OUT') {
      return {
        label: 'OUT',
        title: 'Clocked Out',
        color: 'bg-rose-50 text-rose-700 border-rose-200',
        dotColor: 'bg-rose-500',
        dotBorderColor: 'border-rose-500',
      };
    }
    return {
      label: t || 'LOG',
      title: 'Activity Punch',
      color: 'bg-slate-50 text-slate-700 border-slate-200',
      dotColor: 'bg-slate-400',
      dotBorderColor: 'border-slate-400',
    };
  };

  const renderPunchTimeline = (
    punches: any[],
    rec: AttendanceRecord | null,
    isWorking: boolean,
    isOnBreak: boolean,
    titleDate?: string
  ) => {
    const rawPunches = Array.isArray(punches) && punches.length > 0 ? punches : [];

    let displayList = rawPunches;
    if (displayList.length === 0 && rec) {
      const syn: any[] = [];
      if (rec.checkIn && rec.checkIn !== '-') {
        syn.push({
          id: 'syn-in',
          type: 'IN',
          time: rec.checkIn,
          punchedAt: rec.checkIn.includes('T') ? rec.checkIn : undefined,
        });
      }
      if (isOnBreak) {
        syn.push({
          id: 'syn-break',
          type: 'BREAK',
          time: 'Active Break',
        });
      }
      if (rec.checkOut && rec.checkOut !== '-') {
        syn.push({
          id: 'syn-out',
          type: 'OUT',
          time: rec.checkOut,
          punchedAt: rec.checkOut.includes('T') ? rec.checkOut : undefined,
        });
      } else if (isWorking) {
        syn.push({
          id: 'syn-working',
          type: 'RESUME',
          time: 'In Progress',
        });
      }
      displayList = syn;
    }

    return (
      <div className="bg-slate-50/90 rounded-2xl border border-slate-200/90 p-4 sm:p-5 shadow-2xs space-y-4">
        {/* Visual Punch Logs - Clean Chronological List View */}
        {displayList.length === 0 ? (
          <div className="py-6 text-center space-y-1.5">
            <div className="w-9 h-9 rounded-full bg-white border border-slate-200 text-slate-400 flex items-center justify-center mx-auto">
              <Clock className="w-4 h-4" />
            </div>
            <p className="text-xs font-bold text-slate-700">No punch records found</p>
            <p className="text-[11px] text-slate-400">
              No punch activity registered for this record yet. Entries will appear automatically once punched.
            </p>
          </div>
        ) : (
          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xs">
            {/* Desktop / Tablet List Table */}
            <div className="hidden sm:block overflow-x-auto w-full">
              <table className="w-full text-left text-xs min-w-[560px]">
                <thead className="bg-slate-50/90 border-b border-slate-200 text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                  <tr>
                    <th className="py-2.5 px-3.5 w-12 text-center">#</th>
                    <th className="py-2.5 px-3.5">Action</th>
                    <th className="py-2.5 px-3.5">Face</th>
                    <th className="py-2.5 px-3.5">Punch Time</th>
                    <th className="py-2.5 px-3.5">Date</th>
                    <th className="py-2.5 px-3.5">Activity Description</th>
                    <th className="py-2.5 px-3.5 text-right">Audit</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-normal">
                  {displayList.map((p: any, idx: number) => {
                    const badge = getPunchTypeBadge(p.type);
                    const timeStr = formatIsoTo12HourTime(p.punchedAt || p.time || p.timestamp) || p.time || '-';
                    const iso = p.punchedAt || p.time;
                    const fullDateStr = iso && typeof iso === 'string' && iso.includes('T')
                      ? new Date(iso).toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric' })
                      : (titleDate || 'Today');
                    const desc = badge.title || (p.type === 'IN' ? 'Clock In / Work Started' : p.type === 'OUT' ? 'Clock Out / Work Ended' : p.type === 'BREAK' ? 'Break Interval Started' : 'Active Work Resumed');
                    const faceUrl = (p.type === 'IN' || p.type === 'OUT') ? (p.photoUrl || p.photo || '') : '';

                    return (
                      <tr key={p.id || `punch-list-${idx}`} className="hover:bg-slate-50/80 transition-colors">
                        <td className="py-2.5 px-3.5 text-center font-mono font-normal text-slate-500">
                          #{idx + 1}
                        </td>
                        <td className="py-2.5 px-3.5">
                          <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-normal border ${badge.color}`}>
                            <span className={`w-1.5 h-1.5 rounded-full ${badge.dotColor}`} />
                            {badge.label}
                          </span>
                        </td>
                        <td className="py-2.5 px-3.5">
                          {faceUrl ? (
                            <a href={faceUrl} target="_blank" rel="noreferrer" title={p.type === 'IN' ? 'Clock in face' : 'Clock out face'}>
                              <img src={faceUrl} alt={p.type === 'IN' ? 'Clock in face' : 'Clock out face'} className="w-10 h-10 rounded-lg object-cover border border-slate-200" />
                            </a>
                          ) : (
                            <span className="text-[10px] text-slate-400">-</span>
                          )}
                        </td>
                        <td className="py-2.5 px-3.5 font-mono font-normal text-slate-700 text-xs">
                          {timeStr}
                        </td>
                        <td className="py-2.5 px-3.5 text-slate-500 font-mono font-normal text-[11px]">
                          {fullDateStr}
                        </td>
                        <td className="py-2.5 px-3.5 text-slate-700 font-normal text-xs">
                          {desc}
                        </td>
                        <td className="py-2.5 px-3.5 text-right">
                          <span className="inline-flex items-center gap-1 text-[10px] font-normal text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-100">
                            <Check className="w-3 h-3 text-emerald-600" />
                            Logged
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile Vertical List View */}
            <div className="sm:hidden divide-y divide-slate-100">
              {displayList.map((p: any, idx: number) => {
                const badge = getPunchTypeBadge(p.type);
                const timeStr = formatIsoTo12HourTime(p.punchedAt || p.time || p.timestamp) || p.time || '-';
                const desc = badge.title || (p.type === 'IN' ? 'Clock In' : p.type === 'OUT' ? 'Clock Out' : p.type === 'BREAK' ? 'Break' : 'Resumed');
                const faceUrl = (p.type === 'IN' || p.type === 'OUT') ? (p.photoUrl || p.photo || '') : '';

                return (
                  <div key={p.id || `punch-m-list-${idx}`} className="py-2.5 px-3 flex items-center justify-between gap-2 hover:bg-slate-50/70">
                    <div className="flex items-center gap-2 min-w-0">
                      {faceUrl ? (
                        <a href={faceUrl} target="_blank" rel="noreferrer">
                          <img src={faceUrl} alt={p.type === 'IN' ? 'Clock in face' : 'Clock out face'} className="w-9 h-9 rounded-lg object-cover border border-slate-200 shrink-0" />
                        </a>
                      ) : null}
                      <span className="font-mono font-normal text-slate-400 text-xs shrink-0">#{idx + 1}</span>
                      <span className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-normal border shrink-0 ${badge.color}`}>
                        <span className={`w-1.5 h-1.5 rounded-full ${badge.dotColor}`} />
                        {badge.label}
                      </span>
                      <span className="text-xs text-slate-800 font-normal truncate">{desc}</span>
                    </div>
                    <span className="font-mono font-normal text-xs text-slate-700 shrink-0 bg-slate-50 px-2 py-0.5 rounded border border-slate-200">
                      {timeStr}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    );
  };

  // Dedicated state for authoritative work status response (/api/attendance/work/status)
  const [workStatusData, setWorkStatusData] = useState<any>(null);
  const [attendanceSummaryData, setAttendanceSummaryData] = useState<any | null>(null);
  const [attendanceCalendarData, setAttendanceCalendarData] = useState<any | null>(null);
  const [monthlyRecords, setMonthlyRecords] = useState<AttendanceRecord[]>([]);
  const [historySessions, setHistorySessions] = useState<any[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState('');
  const isFetchingWorkStatusRef = React.useRef(false);

  const MONTH_NAMES = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December'
  ];
  const currentMonthIdx = Math.max(0, MONTH_NAMES.indexOf(selectedMonth));
  const currentYearNum = parseInt(selectedYear, 10) || 2026;
  const totalDaysInSelectedMonth = new Date(currentYearNum, currentMonthIdx + 1, 0).getDate();

  const detailEmpReqIdRef = React.useRef(0);

  const fetchEmpWorkStatus = React.useCallback(async (empToLoad: Employee) => {
    if (!empToLoad) return;
    const reqId = ++detailEmpReqIdRef.current;
    setDetailEmpLoading(true);
    try {
      const month = currentMonthIdx + 1;
      const year = currentYearNum;
      const empMonthRecords = await api.getAttendance({
        employeeId: empToLoad.id,
        month,
        year,
        limit: 100,
      });
      if (reqId !== detailEmpReqIdRef.current) return;
      setDetailEmpStatusData(null);
      setDetailEmpRecords(Array.isArray(empMonthRecords) ? empMonthRecords : []);
    } catch (err) {
      if (reqId !== detailEmpReqIdRef.current) return;
      console.warn('[AttendanceModule] Failed to fetch employee monthly attendance:', err);
    } finally {
      if (reqId === detailEmpReqIdRef.current) {
        setDetailEmpLoading(false);
      }
    }
  }, [currentMonthIdx, currentYearNum]);

  useEffect(() => {
    if (detailEmp) {
      fetchEmpWorkStatus(detailEmp);
    } else {
      setDetailEmpRecords([]);
      setDetailEmpLoading(false);
      setDetailEmpStatusData(null);
    }
  }, [detailEmp?.id, fetchEmpWorkStatus]);

  const fetchAttendanceSummaryAndCalendar = useCallback(async () => {
    if ((resolvedTab as string) !== 'summary') return;
    try {
      const month = currentMonthIdx + 1;
      const year = currentYearNum;
      const [calRes, monthAttRes] = await Promise.all([
        api.getAttendanceCalendar({ month, year }).catch(() => null),
        api.getAttendance({ month, year, limit: 1000 }).catch(() => []),
      ]);
      if (calRes) setAttendanceCalendarData(calRes);
      setMonthlyRecords(Array.isArray(monthAttRes) ? monthAttRes : []);
    } catch (err) {
      console.warn('[AttendanceModule] Could not load attendance calendar:', err);
    }
  }, [currentMonthIdx, currentYearNum]);

  useEffect(() => {
    if (sessionAttendanceLogic) {
      setWorkStatusData(sessionAttendanceLogic);
    }
  }, [sessionAttendanceLogic]);

  const fetchWorkStatus = useCallback(async () => {
    if (isFetchingWorkStatusRef.current) return;
    isFetchingWorkStatusRef.current = true;
    try {
      const data: any = await api.getAttendanceLogic();
      if (!data || typeof data !== 'object') return;
      setWorkStatusData(data);
    } catch (err) {
      console.warn('[AttendanceModule] Could not load work status from /api/attendance/logic:', err);
    } finally {
      isFetchingWorkStatusRef.current = false;
    }
  }, []);

  const loadWorkHistory = useCallback(async () => {
    if (!isEmployeeView) return;
    setHistoryLoading(true);
    setHistoryError('');
    try {
      const res: any = await api.getWorkHistory(1, 100);
      setHistorySessions(Array.isArray(res?.sessions) ? res.sessions : []);
    } catch (err: any) {
      setHistorySessions([]);
      setHistoryError(err?.message || 'Could not load attendance log history.');
    } finally {
      setHistoryLoading(false);
    }
  }, [isEmployeeView]);

  useEffect(() => {
    if (isEmployeeView && (empStartDate || empEndDate)) return;
    void loadWorkHistory();
  }, [isEmployeeView, empStartDate, empEndDate, loadWorkHistory]);

  useCompanyLive(['all', 'attendance', 'leaves', 'employees', 'settings'], () => {
    if (isEmployeeView) return;
    void fetchAttendanceSummaryAndCalendar();
    void fetchWorkStatus();
    if (!isEmployeeView || (!empStartDate && !empEndDate)) {
      void loadWorkHistory();
    }
  });

  const fetchWorkStatusRef = useRef(fetchWorkStatus);
  fetchWorkStatusRef.current = fetchWorkStatus;
  const loadWorkHistoryRef = useRef(loadWorkHistory);
  loadWorkHistoryRef.current = loadWorkHistory;
  const fetchSummaryCalRef = useRef(fetchAttendanceSummaryAndCalendar);
  fetchSummaryCalRef.current = fetchAttendanceSummaryAndCalendar;

  // Sync logged in employee's work status from backend on mount (only if not yet loaded by WorkSessionContext), and on real punch updates
  useEffect(() => {
    if (!sessionAttendanceLogic) {
      fetchWorkStatusRef.current();
    }

    const handleUpdate = () => {
      fetchWorkStatusRef.current();
    };
    window.addEventListener('hrms_work_status_updated', handleUpdate);
    return () => {
      window.removeEventListener('hrms_work_status_updated', handleUpdate);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    void fetchAttendanceSummaryAndCalendar();
  }, [fetchAttendanceSummaryAndCalendar]);

  const daysInMonth = React.useMemo(() => {
    return Array.from({ length: totalDaysInSelectedMonth }, (_, i) => {
      const day = i + 1;
      const date = new Date(currentYearNum, currentMonthIdx, day);
      const dayName = date.toLocaleDateString('en-US', { weekday: 'short' }).toUpperCase();
      const dayOfWeek = date.getDay(); // 0 = Sun, 6 = Sat
      return { day, dayName, dayOfWeek };
    });
  }, [totalDaysInSelectedMonth, currentYearNum, currentMonthIdx]);

  // Helper to compute monthly metrics for each employee from live database records
  const getEmployeeMonthlyMetrics = (emp: Employee) => {
    const empRecordsMap = new Map<string, AttendanceRecord>();
    const extraDetailRecs =
      detailEmp && (emp.id === detailEmp.id || (emp.employeeCode && emp.employeeCode === detailEmp.employeeCode))
        ? detailEmpRecords
        : [];
    const allEmpRecs = [
      ...records.filter(
        (r) =>
          r.employeeId === emp.id ||
          (emp.employeeCode && r.employeeCode === emp.employeeCode) ||
          (r.employeeName &&
            r.employeeName.trim().toLowerCase() ===
            `${emp.firstName || ''} ${emp.lastName || ''}`.trim().toLowerCase())
      ),
      ...monthlyRecords.filter(
        (r) =>
          r.employeeId === emp.id ||
          (emp.employeeCode && r.employeeCode === emp.employeeCode) ||
          (r.employeeName &&
            r.employeeName.trim().toLowerCase() ===
            `${emp.firstName || ''} ${emp.lastName || ''}`.trim().toLowerCase())
      ),
      ...liveRecords.filter((r) => r.employeeId === emp.id),
      ...extraDetailRecs,
    ];
    allEmpRecs.forEach((r) => {
      if (!r.date) return;
      const prev = empRecordsMap.get(r.date);
      if (!prev) {
        empRecordsMap.set(r.date, r);
        return;
      }
      const prevScore = (Array.isArray(prev.punches) ? prev.punches.length * 4 : 0) + (prev.checkIn ? 2 : 0) + ((prev as any).totalMinutes > 0 ? 1 : 0);
      const nextScore = (Array.isArray(r.punches) ? r.punches.length * 4 : 0) + (r.checkIn ? 2 : 0) + ((r as any).totalMinutes > 0 ? 1 : 0);
      if (nextScore >= prevScore) {
        empRecordsMap.set(r.date, r);
      }
    });

    let presentDays = 0;
    let lateDays = 0;
    let halfDays = 0;
    let absentDays = 0;
    let onLeaveDays = 0;
    let totalWorkSeconds = 0;

    const todayStr = getTodayDateString();
    const monthStr = String(currentMonthIdx + 1).padStart(2, '0');
    const rawEmpStart =
      (emp as any)?.createdAt ||
      (emp as any)?.joiningDate ||
      (emp.id === user?.id || emp.id === user?.employeeId ? (user as any)?.createdAt || (user as any)?.joiningDate : '') ||
      '';
    const empJoinedDateStr = rawEmpStart && /^\d{4}-\d{2}-\d{2}/.test(String(rawEmpStart))
      ? String(rawEmpStart).slice(0, 10)
      : '';
    const scheduleCfg = getWorkScheduleConfig(user?.companyId);
    const holidayDatesSet = new Set<string>(
      Array.isArray(attendanceCalendarData?.days)
        ? attendanceCalendarData.days
            .filter((d: any) => d?.holidayName || d?.status === 'Holiday')
            .map((d: any) => String(d.date || '').slice(0, 10))
        : [],
    );

    daysInMonth.forEach(({ day }) => {
      const dayStr = String(day).padStart(2, '0');
      const dateStr = `${currentYearNum}-${monthStr}-${dayStr}`;
      const rec = empRecordsMap.get(dateStr);

      if (rec) {
        const st = String(rec.status || '').toLowerCase();
        if (st === 'present' || st === 'late') {
          presentDays++;
        } else if (st === 'half day') {
          halfDays++;
        } else if (st === 'absent') {
          absentDays++;
        } else if (st === 'leave' || st === 'on leave') {
          onLeaveDays++;
        } else if (rec.checkIn) {
          presentDays++;
        }

        const canonical = computeRowDurationsFromSnapshot(rec as any, liveNowMs);
        const secs = canonical ? canonical.workedSeconds : (secondsFromPunches(rec).work || getLiveActiveSeconds(rec));
        if (secs > 0) {
          totalWorkSeconds += secs;
        }
      } else {
        if (empJoinedDateStr && dateStr < empJoinedDateStr) {
          return;
        }
        const isWeekend = isDateWeekend(dateStr, scheduleCfg);
        const isHoliday = holidayDatesSet.has(dateStr);
        if (!isWeekend && !isHoliday && dateStr < todayStr && allEmpRecs.length > 0) {
          absentDays++;
        }
      }
    });

    const todaySummary = detailEmp && detailEmp.id === emp.id ? detailEmpStatusData?.todaySummary : null;
    if (todaySummary?.totalSecondsWorked && todaySummary.totalSecondsWorked > 0) {
      const todayRec = empRecordsMap.get(todayStr);
      const todayCanonical = todayRec ? computeRowDurationsFromSnapshot(todayRec as any, liveNowMs) : null;
      const todayRecSecs = todayCanonical
        ? todayCanonical.workedSeconds
        : todayRec
          ? (secondsFromPunches(todayRec).work || getLiveActiveSeconds(todayRec))
          : 0;
      if (todaySummary.totalSecondsWorked > todayRecSecs) {
        totalWorkSeconds += todaySummary.totalSecondsWorked - todayRecSecs;
      }
    }
    if (todaySummary?.totalSessionsToday && todaySummary.totalSessionsToday > 0) {
      presentDays = Math.max(presentDays, 1);
    }

    const elapsedWorkDays = daysInMonth.filter(({ day }) => {
      const dayStr = String(day).padStart(2, '0');
      const dateStr = `${currentYearNum}-${monthStr}-${dayStr}`;
      return !isDateWeekend(dateStr, scheduleCfg) && !holidayDatesSet.has(dateStr) && dateStr <= todayStr;
    }).length;

    const effectivePresent = presentDays + halfDays * 0.5;
    const workingDays = Math.max(1, elapsedWorkDays);
    const score = Math.min(100, Math.round((effectivePresent / workingDays) * 100));
    const avgDailyHours = effectivePresent > 0 ? (totalWorkSeconds / 3600 / effectivePresent).toFixed(1) : '0.0';

    const distinctByDate = new Map<string, AttendanceRecord>();
    [...allEmpRecs, ...extraDetailRecs].forEach((r) => {
      const key = r.date || r.id || `${r.checkIn}-${r.checkOut || 'active'}`;
      distinctByDate.set(key, r);
    });
    const distinctLogs = Array.from(distinctByDate.values());

    return {
      presentDays,
      lateDays,
      halfDays,
      absentDays,
      onLeaveDays,
      workingDays,
      score,
      totalHours: Number((totalWorkSeconds / 3600).toFixed(2)),
      avgDailyHours,
      allRecords: distinctLogs.sort((a, b) => {
        const dateA = String((a as any).workDate || a.date || '').slice(0, 10);
        const dateB = String((b as any).workDate || b.date || '').slice(0, 10);
        if (dateA !== dateB) return dateB.localeCompare(dateA);
        return String(b.createdAt || '').localeCompare(String(a.createdAt || ''));
      }),
    };
  };

  const deferredAttendanceSearch = useDeferredValue(attendanceSearch);
  const attQ = deferredAttendanceSearch.trim().toLowerCase();

  const effectiveEmployees = React.useMemo(() => {
    if (employees.length > 0) return employees;
    if (isEmployeeView) return [];
    const seen = new Map<string, Employee>();
    const derived: Employee[] = [];
    const isPlaceholder = (v: string) =>
      ['', '-', 'n/a', 'na', 'null', 'undefined', 'emp-self', 'emp'].includes(v.trim().toLowerCase());
    const extractAvatar = (r: any) => {
      const punchWithPhoto = Array.isArray(r?.punches)
        ? r.punches.find((p: any) => p?.photoUrl || p?.avatarUrl)
        : null;
      return String(
        r?.avatarUrl ||
          r?.photoUrl ||
          r?.avatar ||
          r?.employeeAvatar ||
          r?.user?.avatarUrl ||
          r?.user?.photoUrl ||
          punchWithPhoto?.photoUrl ||
          punchWithPhoto?.avatarUrl ||
          ''
      ).trim();
    };
    const pool = [...records, ...liveRecords, ...dateRecords];
    pool.forEach((r) => {
      const rawEmpId = String(r.employeeId || (r as any).userId || '').trim();
      const rawCode = String(r.employeeCode || '').trim();
      const empId = isPlaceholder(rawEmpId) ? '' : rawEmpId;
      const empCode = isPlaceholder(rawCode) ? '' : rawCode;
      const fullName = String(r.employeeName || '').trim();
      const dedupeKey = (empId || empCode || fullName || String(r.id || '')).toLowerCase();
      if (!dedupeKey) return;
      const recAvatar = extractAvatar(r);
      const existing = seen.get(dedupeKey);
      if (existing) {
        if (!existing.avatarUrl && recAvatar) {
          existing.avatarUrl = recAvatar;
        }
        return;
      }
      const parts = fullName.split(/\s+/).filter(Boolean);
      const firstName = parts[0] || 'Employee';
      const lastName = parts.slice(1).join(' ');
      const isSelf =
        (user?.id && empId === String(user.id)) ||
        (user?.employeeId && empId === String(user.employeeId)) ||
        (myFullName && fullName.toLowerCase() === myFullName);
      const empObj: Employee = {
        ...(currentEmpFallback as Employee),
        id: empId || String(r.id || dedupeKey),
        employeeCode: empCode,
        firstName,
        lastName,
        email: String((r as any).employeeEmail || ''),
        avatarUrl: recAvatar || (isSelf ? (user?.avatarUrl || '') : ''),
        departmentName: String((r as any).departmentName || 'General'),
        designationTitle: String((r as any).designationTitle || ''),
      };
      seen.set(dedupeKey, empObj);
      derived.push(empObj);
    });
    return derived;
  }, [employees, isEmployeeView, records, liveRecords, dateRecords, currentEmpFallback, user?.id, user?.employeeId, user?.avatarUrl, myFullName]);

  // In employee view, visibleEmployees MUST ONLY contain the single logged-in employee!
  const visibleEmployees = React.useMemo(() => {
    if (isEmployeeView) {
      return [selfEmployee];
    }
    return attQ
      ? effectiveEmployees.filter((emp) => {
        const name = `${emp.firstName || ''} ${emp.lastName || ''}`.toLowerCase();
        const code = (emp.employeeCode || '').toLowerCase();
        const dept = (emp.departmentName || '').toLowerCase();
        const desig = (emp.designationTitle || '').toLowerCase();
        return (
          name.includes(attQ) ||
          code.includes(attQ) ||
          dept.includes(attQ) ||
          desig.includes(attQ)
        );
      })
      : effectiveEmployees;
  }, [isEmployeeView, selfEmployee, attQ, effectiveEmployees]);

  const rangeFilteredRecords = React.useMemo(() => {
    if (!isDateRangeMode) return [];
    return dateRecords
      .filter((r) => {
        const emp = employees.find(
          (e) =>
            e.id === r.employeeId ||
            (e.employeeCode && r.employeeCode === e.employeeCode) ||
            (`${e.firstName || ''} ${e.lastName || ''}`.trim().toLowerCase() === String(r.employeeName || '').trim().toLowerCase())
        );
        if (isEmployeeView && !isMyAttendanceRecord(r)) return false;
        if (selectedEmp !== 'All' && r.employeeId !== selectedEmp && emp?.id !== selectedEmp) return false;
        if (selectedDept !== 'All' && (emp?.departmentName || '') !== selectedDept) return false;
        if (selectedDesig !== 'All' && (emp?.designationTitle || '') !== selectedDesig) return false;
        if (attQ) {
          const text = `${emp?.firstName || ''} ${emp?.lastName || ''} ${r.employeeName || ''} ${emp?.employeeCode || r.employeeCode || ''} ${emp?.departmentName || ''}`.toLowerCase();
          if (!text.includes(attQ)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        const dCmp = String(b.date || '').localeCompare(String(a.date || ''));
        if (dCmp !== 0) return dCmp;
        return String(a.employeeName || '').localeCompare(String(b.employeeName || ''));
      });
  }, [isDateRangeMode, dateRecords, employees, isEmployeeView, selectedEmp, selectedDept, selectedDesig, attQ]);

  const getEmpTodayRecord = (emp: Employee): AttendanceRecord | null => {
    const todayStr = getTodayDateString();
    const targetDate = !isEmployeeView && selectedDate ? selectedDate : todayStr;
    const isTodaySelected = targetDate === todayStr;
    const isValidKey = (val: string) =>
      Boolean(val) && !['-', 'n/a', 'na', 'null', 'undefined', 'emp-self', 'emp'].includes(val);

    const candIds = [
      emp.id,
      (emp as any)._id,
      (emp as any).userId,
      emp.employeeCode,
    ]
      .map((id) => String(id || '').trim().toLowerCase())
      .filter(isValidKey);

    const isMatch = (r: AttendanceRecord) => {
      const rId = String(r.id || '').trim().toLowerCase();
      const rEmpId = String(r.employeeId || '').trim().toLowerCase();
      const rUserId = String((r as any).userId || '').trim().toLowerCase();
      const rCode = String((r as any).employeeCode || '').trim().toLowerCase();
      if (
        (isValidKey(rId) && candIds.includes(rId)) ||
        (isValidKey(rEmpId) && candIds.includes(rEmpId)) ||
        (isValidKey(rUserId) && candIds.includes(rUserId)) ||
        (isValidKey(rCode) && candIds.includes(rCode))
      ) {
        return true;
      }
      if (emp.firstName && r.employeeName) {
        const full = `${emp.firstName} ${emp.lastName || ''}`.trim().toLowerCase();
        if (r.employeeName.toLowerCase().trim() === full) return true;
      }
      return false;
    };

    if (!isTodaySelected) {
      const fromSelectedDate = dateRecords.find(
        (r) => ((r.date || (r as any).workDate) === targetDate) && isMatch(r),
      );
      if (fromSelectedDate) return fromSelectedDate;
      const fromRecords = records.find(
        (r) => ((r.date || (r as any).workDate) === targetDate) && isMatch(r),
      );
      return fromRecords || null;
    }

    const dbRec = records.find((r) => r.date === targetDate && isMatch(r));
    if (dbRec) return dbRec;

    const rec = getTodayRecordForEmployee(emp.id);
    if (rec && isEmployeeView) return rec;

    const live = liveRecords.find((r) => r.date === targetDate && isMatch(r));
    if (live) return live;

    return null;
  };

  const myTodayRecord = getEmpTodayRecord(selfEmployee);
  const myIsWorking = myTodayRecord && !myTodayRecord.isCompleted && !myTodayRecord.isOnBreak && !myTodayRecord.checkOut;
  const myIsOnBreak = myTodayRecord && !myTodayRecord.isCompleted && myTodayRecord.isOnBreak;
  const myIsDone = myTodayRecord && (myTodayRecord.isCompleted || Boolean(myTodayRecord.checkOut));

  // Format daily record date string into display-ready object
  const formatDailyDate = (dateStr?: string) => {
    if (!dateStr) return { formatted: '-', dayName: '', isToday: false };
    const todayStr = getTodayDateString();
    const isToday = dateStr === todayStr;
    try {
      const parts = dateStr.split('-');
      if (parts.length === 3) {
        const y = parseInt(parts[0], 10);
        const m = parseInt(parts[1], 10) - 1;
        const d = parseInt(parts[2], 10);
        const dt = new Date(y, m, d);
        const dayName = dt.toLocaleDateString('en-US', { weekday: 'short' });
        const monthName = dt.toLocaleDateString('en-US', { month: 'short' });
        return {
          formatted: `${String(d).padStart(2, '0')} ${monthName} ${y}`,
          dayName,
          isToday,
        };
      }
    } catch { }
    return { formatted: dateStr, dayName: '', isToday };
  };

  const formatIsoTo12HourTime = (isoOrTime?: string): string => {
    if (!isoOrTime) return '';
    if (typeof isoOrTime === 'string' && isoOrTime.includes(':') && !isoOrTime.includes('T') && !isoOrTime.includes('-')) {
      return isoOrTime;
    }
    try {
      const d = new Date(isoOrTime);
      if (isNaN(d.getTime())) return String(isoOrTime);
      return d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true });
    } catch {
      return String(isoOrTime);
    }
  };

  // Daily attendance for the logged-in employee, including past days from /attendance/work/history
  const employeeDailyRecords = React.useMemo(() => {
    const todayDateStr = getTodayDateString();
    const map = new Map<string, AttendanceRecord>();

    const cleanRecordDate = (r: any): string => {
      const d = r?.date || r?.todayDate || r?.attendanceDate || r?.startTime || r?.createdAt;
      if (!d) return '';
      if (typeof d === 'string' && d.includes('T')) {
        const parsed = new Date(d);
        if (!isNaN(parsed.getTime())) {
          const month = String(parsed.getMonth() + 1).padStart(2, '0');
          const day = String(parsed.getDate()).padStart(2, '0');
          return `${parsed.getFullYear()}-${month}-${day}`;
        }
        return d.split('T')[0];
      }
      return String(d).slice(0, 10);
    };

    (records || []).forEach((r) => {
      if (r && isMyAttendanceRecord(r)) {
        const cleanDate = cleanRecordDate(r) || todayDateStr;
        map.set(cleanDate, { ...r, date: cleanDate });
      }
    });

    (liveRecords || []).forEach((r) => {
      if (r && isMyAttendanceRecord(r)) {
        const cleanDate = cleanRecordDate(r) || todayDateStr;
        map.set(cleanDate, { ...r, date: cleanDate });
      }
    });

    if (historySessions.length > 0) {
      map.clear();
    }
    historySessions.forEach((session) => {
      const cleanDate = cleanRecordDate(session);
      if (!cleanDate || !session?.id) return;
      const active = session.status === 'ACTIVE' || session.status === 'ON_BREAK';
      const breakSeconds = Number(session.totalBreakSeconds) || 0;
      const workSeconds = Number(session.durationSeconds) || 0;
      map.set(cleanDate, ({
        id: session.id,
        employeeId: session.employeeId || selfEmployee?.id || myEmpId,
        employeeName: session.employeeName || (selfEmployee ? `${selfEmployee.firstName} ${selfEmployee.lastName}`.trim() : ''),
        employeeCode: selfEmployee?.employeeCode,
        date: cleanDate,
        checkIn: formatIsoTo12HourTime(session.startTime) || '-',
        checkOut: active ? undefined : formatIsoTo12HourTime(session.endTime),
        status: session.status === 'ON_BREAK' ? 'On Break' : active ? 'Working' : 'Completed',
        isCompleted: !active,
        isOnBreak: session.status === 'ON_BREAK',
        activeSeconds: workSeconds,
        breakSeconds,
        breakDurationMinutes: Math.round(breakSeconds / 60),
        workingHours: +(workSeconds / 3600).toFixed(2),
        overtimeHours: 0,
        formattedTotalBreak: session.formattedTotalBreak || formatSecondsToWords(breakSeconds),
        durationFormatted: session.durationFormatted || formatSecondsToHMS(workSeconds),
        createdAt: session.startTime,
      } as unknown as AttendanceRecord));
    });

    (dateRecords || []).forEach((r) => {
      if (r && isMyAttendanceRecord(r)) {
        const cleanDate = cleanRecordDate(r);
        if (cleanDate && !map.has(cleanDate)) {
          map.set(cleanDate, { ...r, date: cleanDate });
        }
      }
    });

    // 3. Ensure today's live record is present with most current ticking/punch state
    const todayRec = historySessions.length === 0 && selfEmployee ? getEmpTodayRecord(selfEmployee) : null;
    if (todayRec) {
      const cleanDate = todayRec.date && !todayRec.date.includes('T') ? todayRec.date : todayDateStr;
      map.set(cleanDate, { ...todayRec, date: cleanDate });
    }

    // 4. Authoritative overlay from /api/attendance/logic (todayDate, status, start time, end time, break time, active work time, punches)
    const statusDataToUse =
      workStatusData ||
      sessionAttendanceLogic ||
      (todaySummary ? { todaySummary, activeSession, lastCompletedSession } : null);

    if (statusDataToUse) {
      const summary = statusDataToUse.todaySummary;
      const active = statusDataToUse.activeSession;
      const lastComp = statusDataToUse.lastCompletedSession;
      const session = active || lastComp;

      // Extract logic, attendance, and punches from /api/attendance/logic response
      const logic = statusDataToUse.logic || statusDataToUse.data?.logic;
      const attendance = statusDataToUse.attendance || statusDataToUse.data?.attendance;
      const rawPunchesList: any[] = Array.isArray(statusDataToUse.punches)
        ? statusDataToUse.punches
        : Array.isArray(statusDataToUse.data?.punches)
          ? statusDataToUse.data.punches
          : Array.isArray(sessionPunches) && sessionPunches.length > 0
            ? sessionPunches
            : [];

      // Find first punch-in and last punch-out
      const inPunch = rawPunchesList.find((p: any) => {
        const t = String(p?.type || '').toUpperCase();
        return t === 'IN' || t === 'CLOCK_IN' || t === 'CLOCK-IN';
      });
      const outPunch = rawPunchesList.slice().reverse().find((p: any) => {
        const t = String(p?.type || '').toUpperCase();
        return t === 'OUT' || t === 'CLOCK_OUT' || t === 'CLOCK-OUT';
      });

      const rawInTime =
        inPunch?.punchedAt ||
        inPunch?.time ||
        inPunch?.timestamp ||
        attendance?.checkInAt ||
        attendance?.checkIn ||
        session?.startTime ||
        session?.startedAt ||
        active?.startTime;

      const rawOutTime =
        outPunch?.punchedAt ||
        outPunch?.time ||
        outPunch?.timestamp ||
        attendance?.checkOutAt ||
        attendance?.checkOut ||
        lastComp?.endTime ||
        session?.endTime;

      const todayKey =
        attendance?.date ||
        summary?.todayDate ||
        (statusDataToUse.serverTime ? statusDataToUse.serverTime.split('T')[0] : todayDateStr);

      const isOnBreak = Boolean(
        logic?.onBreak ||
        logic?.next === 'break-end' ||
        statusDataToUse.isOnBreak ||
        (active && active.status === 'ON_BREAK')
      );

      const hasActive = Boolean(
        isOnBreak ||
        logic?.next === 'check-out' ||
        logic?.next === 'clock-out' ||
        statusDataToUse.hasActiveSession ||
        (active && active.status !== 'COMPLETED')
      );

      const isCompleted = Boolean(
        !hasActive &&
        (outPunch ||
          logic?.next === 'check-in' ||
          logic?.next === 'clock-in' ||
          attendance?.checkOutAt ||
          lastComp ||
          (summary && summary.totalSessionsToday > 0))
      );

      const checkInTime = formatIsoTo12HourTime(rawInTime);
      const checkOutTime = hasActive ? undefined : formatIsoTo12HourTime(rawOutTime);

      const breakTimeStr =
        sessionBreakWords && sessionBreakWords !== '0s'
          ? sessionBreakWords
          : logic?.breakHours && logic.breakHours !== '00:00:00'
            ? logic.breakHours
            : logic?.breakMinutes && logic.breakMinutes > 0
              ? formatSecondsToWords(logic.breakMinutes * 60)
              : summary?.totalBreakFormatted && summary.totalBreakFormatted !== '0s'
                ? summary.totalBreakFormatted
                : statusDataToUse.formattedTotalBreak &&
                  statusDataToUse.formattedTotalBreak !== '0s' &&
                  statusDataToUse.formattedTotalBreak !== '00h 00m 00s'
                  ? statusDataToUse.formattedTotalBreak
                  : summary?.totalBreakSecondsToday && summary.totalBreakSecondsToday > 0
                    ? formatSecondsToWords(summary.totalBreakSecondsToday)
                    : session?.totalBreakSeconds && session.totalBreakSeconds > 0
                      ? formatSecondsToWords(session.totalBreakSeconds)
                      : '00h 00m 00s';

      const attTotalHours = attendance?.totalHours ?? logic?.totalHours;
      const attTotalMinutes = Number(attendance?.totalMinutes ?? logic?.totalMinutes ?? 0);
      const activeWorkedStr =
        sessionWorkedHMS && sessionWorkedHMS !== '00:00:00'
          ? sessionWorkedHMS
          : attTotalHours && attTotalHours !== '00:00:00'
            ? attTotalHours
            : attTotalMinutes > 0
              ? formatSecondsToHMS(attTotalMinutes * 60)
              : summary?.totalDurationFormatted ||
              lastComp?.durationFormatted ||
              (summary?.totalSecondsWorked ? formatSecondsToHMS(summary.totalSecondsWorked) : undefined) ||
              (session?.durationSeconds ? formatSecondsToHMS(session.durationSeconds) : (hasActive ? liveWorkedHMS : '00:00:00'));

      const statusStr = isCompleted
        ? 'Completed'
        : isOnBreak
          ? 'On Break'
          : hasActive
            ? 'Working'
            : attendance?.status
              ? (attendance.status === 'PRESENT' ? 'Present' : attendance.status)
              : 'Present';

      const existingToday =
        map.get(todayKey) ||
        Array.from(map.values()).find((r) => r.date === todayKey);

      const authoritativeTodayRec: AttendanceRecord = {
        ...(existingToday || {}),
        id: attendance?.id || session?.id || existingToday?.id || `ws-${todayKey}`,
        employeeId: selfEmployee.id || myEmpId,
        employeeName: `${selfEmployee.firstName} ${selfEmployee.lastName}`.trim(),
        employeeCode: selfEmployee.employeeCode,
        date: todayKey,
        checkIn: checkInTime && checkInTime !== '-' ? checkInTime : (existingToday?.checkIn || '-'),
        checkOut: checkOutTime && checkOutTime !== '-' ? checkOutTime : existingToday?.checkOut,
        status: statusStr,
        isCompleted,
        isOnBreak,
        punches: rawPunchesList.length > 0 ? rawPunchesList : existingToday?.punches,
        activeSeconds: (typeof logic?.accumulatedWorkSeconds === 'number' ? logic.accumulatedWorkSeconds : undefined) ?? ((attTotalMinutes > 0 ? attTotalMinutes * 60 : undefined) || summary?.totalSecondsWorked || session?.durationSeconds || existingToday?.activeSeconds || 0),
        breakSeconds: (typeof logic?.accumulatedBreakSeconds === 'number' ? logic.accumulatedBreakSeconds : undefined) ?? ((logic?.breakMinutes ? logic.breakMinutes * 60 : undefined) || summary?.totalBreakSecondsToday || session?.totalBreakSeconds || existingToday?.breakSeconds || 0),
        formattedTotalBreak: breakTimeStr,
        durationFormatted: activeWorkedStr,
        breakDurationMinutes: logic?.breakMinutes || Math.round((summary?.totalBreakSecondsToday || session?.totalBreakSeconds || 0) / 60),
        workingHours: Number(((attTotalMinutes > 0 ? attTotalMinutes * 60 : (summary?.totalSecondsWorked || session?.durationSeconds || 0)) / 3600).toFixed(2)),
        overtimeHours: 0,
        createdAt: rawInTime || session?.startTime || existingToday?.createdAt || new Date().toISOString(),
        sessionStartTime: rawInTime || statusDataToUse.clock?.sessionStartTime || existingToday?.sessionStartTime,
        openBreakStartTime: logic?.activeBreakStartedAt || statusDataToUse.clock?.openBreakStartTime || null,
        completedBreakSeconds: typeof logic?.accumulatedBreakSeconds === 'number' ? logic.accumulatedBreakSeconds : statusDataToUse.clock?.completedBreakSeconds,
        sessionClosedBreakSeconds: typeof logic?.accumulatedBreakSeconds === 'number' ? logic.accumulatedBreakSeconds : statusDataToUse.clock?.sessionClosedBreakSeconds,
        completedWorkSeconds: typeof logic?.accumulatedWorkSeconds === 'number' ? logic.accumulatedWorkSeconds : statusDataToUse.clock?.completedWorkSeconds,
        isLive: hasActive,
      } as any;

      for (const [k, v] of map.entries()) {
        if (v.date === todayKey && k !== todayKey) map.delete(k);
      }
      map.set(todayKey, authoritativeTodayRec);
    }

    if (startDate !== todayDateStr || endDate !== todayDateStr) {
      return dateRecords
        .filter((r) => isMyAttendanceRecord(r))
        .sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
    }

    // Sort descending by workDate (newest first)
    return Array.from(map.values()).sort((a, b) => {
      const aDate = String((a as any).workDate || a.date || '').slice(0, 10);
      const bDate = String((b as any).workDate || b.date || '').slice(0, 10);
      return bDate.localeCompare(aDate);
    });
  }, [records, liveRecords, historySessions, dateRecords, startDate, endDate, selfEmployee, isMyAttendanceRecord, myEmpId, nowTick, todaySummary, workStatusData, activeSession, lastCompletedSession, liveWorkedHMS, sessionWorkedHMS, sessionBreakWords, sessionBreakHMS, totalWorkedHMS, totalBreakHMS, sessionPunches, sessionAttendanceLogic]);

  const filteredEmployeeDailyRecords = React.useMemo(() => {
    if (!empStartDate && !empEndDate) return employeeDailyRecords;
    return employeeDailyRecords.filter((rec) => {
      const d = String(rec.date || '').slice(0, 10);
      if (!d) return false;
      if (empStartDate && d < empStartDate) return false;
      if (empEndDate && d > empEndDate) return false;
      return true;
    });
  }, [employeeDailyRecords, empStartDate, empEndDate]);

  // Helper to reliably extract and format break time for any attendance record
  const secondsFromPunches = (rec: AttendanceRecord) => {
    const at = (punch: any) => parsePunchTimestamp(punch);
    const punches = Array.isArray((rec as any).punches) ? [...(rec as any).punches].sort((a, b) => at(a) - at(b)) : [];
    let work = 0;
    let brk = 0;
    const hasInPunch = punches.some((p) => normalizePunchType(p?.type) === 'IN');
    const fallbackInMs = !hasInPunch
      ? ((rec as any).checkInAt
          ? new Date((rec as any).checkInAt).getTime()
          : rec.checkIn && rec.checkIn !== '-'
            ? parseTimeStringToTimestamp(rec.checkIn, rec.date, rec.createdAt)
            : 0)
      : 0;
    let open: number | null = Number.isFinite(fallbackInMs) && fallbackInMs > 0 ? fallbackInMs : null;
    let breakOpen: number | null = null;
    const now = Date.now();
    for (const punch of punches) {
      const type = normalizePunchType(punch?.type);
      const time = at(punch);
      if (!Number.isFinite(time) || time <= 0) continue;
      if (type === 'BREAK_END') {
        if (breakOpen) brk += Math.max(0, time - breakOpen);
        open = time;
        breakOpen = null;
      } else if (type === 'IN') {
        if (open) work += Math.max(0, time - open);
        if (breakOpen) {
          brk += Math.max(0, time - breakOpen);
          breakOpen = null;
        }
        open = time;
      } else if (type === 'BREAK_START') {
        if (open) {
          work += Math.max(0, time - open);
          open = null;
        }
        breakOpen = time;
      } else if (type === 'OUT') {
        if (open) {
          work += Math.max(0, time - open);
          open = null;
        }
        if (breakOpen) {
          brk += Math.max(0, time - breakOpen);
          breakOpen = null;
        }
      }
    }
    const isCompleted = Boolean(rec.isCompleted || (rec.checkOut && rec.checkOut !== '-'));
    if (!isCompleted) {
      if (open) work += Math.max(0, now - open);
      if (breakOpen) brk += Math.max(0, now - breakOpen);
    }
    if (!punches.length) {
      work = Number((rec as any).totalMinutes || 0) * 60000;
    }
    return { work: Math.floor(work / 1000), breakSeconds: Math.floor(brk / 1000) };
  };

  const getRecordBreakDisplay = (rec: AttendanceRecord) => {
    const mine = isMyAttendanceRecord(rec);
    const anyRec = rec as any;
    if (mine && rec.date === getTodayDateString()) {
      if (sessionBreakWords && sessionBreakWords !== '0s') {
        return sessionBreakWords;
      }
      if (typeof anyRec.breakSeconds === 'number' && anyRec.breakSeconds > 0) {
        return formatSecondsToWords(anyRec.breakSeconds);
      }
    }
    const fromPunches = secondsFromPunches(rec).breakSeconds;
    if (fromPunches > 0) return formatSecondsToWords(fromPunches);
    if (mine && anyRec.sessionStartTime && anyRec.isLive) {
      const liveBrk = getLiveBreakSeconds(rec);
      if (liveBrk > 0) return formatSecondsToWords(liveBrk);
    }
    if (rec.breakDurationMinutes && rec.breakDurationMinutes > 0) return `${rec.breakDurationMinutes}m`;
    return '0s';
  };

  const getRecordActiveWorkedDisplay = (rec: AttendanceRecord) => {
    const mine = isMyAttendanceRecord(rec);
    const isToday = rec.date === getTodayDateString();
    if (mine && isToday) {
      if (totalWorkedHMS && totalWorkedHMS !== '00:00:00') {
        return totalWorkedHMS;
      }
      if (sessionWorkedHMS && sessionWorkedHMS !== '00:00:00') {
        return sessionWorkedHMS;
      }
    }

    const breakSecs = getLiveBreakSeconds(rec) || secondsFromPunches(rec).breakSeconds;

    // When clocked out, compute net duration strictly as (checkOut - checkIn - breakSecs)
    if (rec.checkIn && rec.checkOut && rec.checkIn !== '-' && rec.checkOut !== '-') {
      const inTs = parseTimeStringToTimestamp(rec.checkIn, rec.date, rec.createdAt);
      const outTs = parseTimeStringToTimestamp(rec.checkOut, rec.date);
      if (inTs > 0 && outTs > inTs) {
        const gross = Math.max(0, Math.floor((outTs - inTs) / 1000));
        const net = Math.max(0, gross - breakSecs);
        return formatSecondsToHMS(net);
      }
    }

    const liveSecs = getLiveActiveSeconds(rec);
    if (liveSecs > 0) return formatSecondsToHMS(liveSecs);

    const seconds = secondsFromPunches(rec).work;
    if (seconds > 0) return formatSecondsToHMS(seconds);
    const hours = String((rec as any).totalHours || '');
    if (hours && hours !== '00:00') return hours.length === 5 ? `${hours}:00` : hours;
    return '00:00:00';
  };

  const parseColonTimeToSeconds = (str?: string): number => {
    if (!str || typeof str !== 'string') return 0;
    const parts = str.trim().split(':').map(Number);
    if (parts.some((n) => isNaN(n))) return 0;
    if (parts.length === 2) return parts[0] * 3600 + parts[1] * 60;
    if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
    return 0;
  };

  const formatSecondsToHhMm = (secs: number): string => {
    if (!secs || isNaN(secs) || secs < 0) return '00h 00m';
    const h = Math.floor(secs / 3600);
    const m = Math.floor((secs % 3600) / 60);
    return `${String(h).padStart(2, '0')}h ${String(m).padStart(2, '0')}m`;
  };

  const getRecordBreakSeconds = (rec: AttendanceRecord): number => {
    const mine = isMyAttendanceRecord(rec);
    const isToday = rec.date === getTodayDateString();
    if (mine && isToday) {
      if (typeof sessionTotalBreakSeconds === 'number' && sessionTotalBreakSeconds > 0) {
        return sessionTotalBreakSeconds;
      }
      if (typeof sessionBreakSeconds === 'number' && sessionBreakSeconds > 0) {
        return sessionBreakSeconds;
      }
      if (totalBreakHMS && totalBreakHMS !== '00:00:00') {
        const parsed = parseColonTimeToSeconds(totalBreakHMS);
        if (parsed > 0) return parsed;
      }
      if (sessionBreakHMS && sessionBreakHMS !== '00:00:00') {
        const parsed = parseColonTimeToSeconds(sessionBreakHMS);
        if (parsed > 0) return parsed;
      }
      if (rec.formattedTotalBreak) {
        const parsed = parseBreakTimeToSeconds(rec.formattedTotalBreak);
        if (parsed > 0) return parsed;
      }
      if (rec.breakSeconds && rec.breakSeconds > 0) {
        return rec.breakSeconds;
      }
      const live = getLiveBreakSeconds(rec);
      if (live > 0) return live;
    }
    if (rec.breakSeconds && rec.breakSeconds > 0) {
      return rec.breakSeconds;
    }
    if (rec.breakDurationMinutes && rec.breakDurationMinutes > 0) {
      return rec.breakDurationMinutes * 60;
    }
    if (rec.formattedTotalBreak) {
      const parsed = parseBreakTimeToSeconds(rec.formattedTotalBreak);
      if (parsed > 0) return parsed;
    }
    const fromPunches = secondsFromPunches(rec).breakSeconds;
    if (fromPunches > 0) return fromPunches;
    return 0;
  };

  const getRecordBreakHhMm = (rec: AttendanceRecord) => {
    const secs = getRecordBreakSeconds(rec);
    return formatSecondsToHhMm(secs);
  };

  const getRecordWorkedSeconds = (rec: AttendanceRecord): number => {
    const mine = isMyAttendanceRecord(rec);
    const isToday = rec.date === getTodayDateString();
    if (mine && isToday) {
      if (typeof sessionTotalWorkedSeconds === 'number' && sessionTotalWorkedSeconds > 0) {
        return sessionTotalWorkedSeconds;
      }
      if (typeof sessionElapsedSeconds === 'number' && sessionElapsedSeconds > 0) {
        return sessionElapsedSeconds;
      }
      if (sessionWorkedHMS && sessionWorkedHMS !== '00:00:00') {
        const parsed = parseColonTimeToSeconds(sessionWorkedHMS);
        if (parsed > 0) return parsed;
      }
      if (totalWorkedHMS && totalWorkedHMS !== '00:00:00') {
        const parsed = parseColonTimeToSeconds(totalWorkedHMS);
        if (parsed > 0) return parsed;
      }
      const durFmt = (rec as any).durationFormatted;
      if (durFmt && durFmt !== '00:00:00') {
        const parsed = parseColonTimeToSeconds(durFmt);
        if (parsed > 0) return parsed;
      }
      if (rec.activeSeconds && rec.activeSeconds > 0) {
        return rec.activeSeconds;
      }
      const live = getLiveActiveSeconds(rec);
      if (live > 0) return live;
    }
    if (rec.activeSeconds && rec.activeSeconds > 0) {
      return rec.activeSeconds;
    }
    const pastDurFmt = (rec as any).durationFormatted;
    if (pastDurFmt && pastDurFmt !== '00:00:00') {
      const parsed = parseColonTimeToSeconds(pastDurFmt);
      if (parsed > 0) return parsed;
    }
    if (rec.workingHours && rec.workingHours > 0) {
      return Math.round(rec.workingHours * 3600);
    }
    if (rec.checkIn && rec.checkOut && rec.checkIn !== '-' && rec.checkOut !== '-') {
      const inTs = parseTimeStringToTimestamp(rec.checkIn, rec.date, rec.createdAt);
      const outTs = parseTimeStringToTimestamp(rec.checkOut, rec.date);
      const breakSecs = getRecordBreakSeconds(rec);
      if (inTs > 0 && outTs > inTs) {
        const gross = Math.max(0, Math.floor((outTs - inTs) / 1000));
        return Math.max(0, gross - breakSecs);
      }
    }
    const fromPunches = secondsFromPunches(rec).work;
    if (fromPunches > 0) return fromPunches;
    return 0;
  };

  const getRecordWorkedHhMm = (rec: AttendanceRecord) => {
    const secs = getRecordWorkedSeconds(rec);
    return formatSecondsToHhMm(secs);
  };


  // Modal: HR Regularization
  const [isRegModalOpen, setIsRegModalOpen] = useState(false);
  useEffect(() => {
    const isAnyOpen = isRegModalOpen || !!detailEmp;
    if (!isAnyOpen) return;
    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (isRegModalOpen) setIsRegModalOpen(false);
        if (detailEmp) setDetailEmp(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = originalOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isRegModalOpen, detailEmp]);

  const [regEmpId, setRegEmpId] = useState(employees[0]?.id || 'emp-1');
  const [regDate, setRegDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [regCheckIn, setRegCheckIn] = useState('09:00 AM');
  const [regCheckOut, setRegCheckOut] = useState('06:00 PM');
  const [regStatus, setRegStatus] = useState<'Present' | 'Half Day' | 'Late'>('Present');
  const [regRemarks, setRegRemarks] = useState('Missed punch due to biometric maintenance');

  // Modal: Biometric Hardware Sync
  const [isBiometricModalOpen, setIsBiometricModalOpen] = useState(false);
  const [bioDeviceId, setBioDeviceId] = useState('GATE-01-TERMINAL');
  const [bioEmployeeCode, setBioEmployeeCode] = useState('EMP-1');
  const [bioSyncing, setBioSyncing] = useState(false);

  // Work From Home (WFH) Map: employeeId -> boolean
  const [wfhMap, setWfhMap] = useState<Record<string, boolean>>(() => getEmployeeWFHMap());
  const [wfhNotice, setWfhNotice] = useState<string | null>(null);
  const [wfhRequests, setWfhRequests] = useState<any[]>([]);
  const [wfhLoading, setWfhLoading] = useState(false);
  const [isWfhModalOpen, setIsWfhModalOpen] = useState(false);
  const [wfhStartDate, setWfhStartDate] = useState(() => getTodayDateString());
  const [wfhEndDate, setWfhEndDate] = useState(() => getTodayDateString());
  const [wfhReason, setWfhReason] = useState('');
  const [wfhSubmitting, setWfhSubmitting] = useState(false);
  const [wfhProcessingId, setWfhProcessingId] = useState<string | null>(null);
  const [isKioskUsersOpen, setIsKioskUsersOpen] = useState(false);
  const [kioskUsers, setKioskUsers] = useState<any[]>([]);
  const [kioskUsersLoading, setKioskUsersLoading] = useState(false);
  const [kioskFirstName, setKioskFirstName] = useState('Face');
  const [kioskLastName, setKioskLastName] = useState('Kiosk');
  const [kioskEmail, setKioskEmail] = useState('');
  const [kioskPassword, setKioskPassword] = useState('');
  const [kioskShowPassword, setKioskShowPassword] = useState(false);
  const [kioskSubmitting, setKioskSubmitting] = useState(false);

  const loadKioskUsers = useCallback(async () => {
    setKioskUsersLoading(true);
    try {
      const rows = await api.listFaceKioskUsers();
      setKioskUsers(Array.isArray(rows) ? rows : []);
    } catch {
      setKioskUsers([]);
    } finally {
      setKioskUsersLoading(false);
    }
  }, []);

  const handleCreateKioskUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!kioskEmail.trim() || kioskPassword.length < 6) return;
    setKioskSubmitting(true);
    try {
      await api.createFaceKioskUser({
        firstName: kioskFirstName.trim() || 'Face',
        lastName: kioskLastName.trim() || 'Kiosk',
        email: kioskEmail.trim(),
        password: kioskPassword,
      });
      showToast({
        type: 'success',
        title: 'Face Kiosk User Created',
        message: 'This user can log in to the mobile app and will only see the Face Scan screen.',
      });
      setKioskEmail('');
      setKioskPassword('');
      await loadKioskUsers();
    } catch (err: any) {
      showToast({
        type: 'error',
        title: 'Creation Failed',
        message: err?.message || 'Could not create Face Kiosk user.',
      });
    } finally {
      setKioskSubmitting(false);
    }
  };

  const loadWfhRequests = useCallback(async () => {
    setWfhLoading(true);
    try {
      const rows = await api.listWfhRequests();
      setWfhRequests(Array.isArray(rows) ? rows : []);
    } catch {
      setWfhRequests([]);
    } finally {
      setWfhLoading(false);
    }
  }, []);

  useCompanyLive(['attendance', 'employees'], () => {
    if (isWfhModalOpen) {
      void loadWfhRequests();
    }
  });

  const canManageWfh =
    !isEmployeeView ||
    ['TEAM_LEADER', 'SUPERVISOR'].includes(String(user?.role || '').toUpperCase());
  const pendingWfhCount = wfhRequests.filter(
    (r) => r.status === 'Pending' && String(r.userId || r.employeeId) !== String(user?.id || ''),
  ).length;

  const handleSubmitWfhRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!wfhStartDate || !wfhReason.trim()) return;
    setWfhSubmitting(true);
    try {
      await api.createWfhRequest({
        startDate: wfhStartDate,
        endDate: wfhEndDate || wfhStartDate,
        reason: wfhReason.trim(),
      });
      showToast({
        type: 'success',
        title: 'WFH Request Submitted',
        message: 'Your day-wise Work From Home request has been sent for approval.',
      });
      setWfhReason('');
      await loadWfhRequests();
    } catch (err: any) {
      showToast({
        type: 'error',
        title: 'WFH Request Failed',
        message: err?.message || 'Could not submit WFH request.',
      });
    } finally {
      setWfhSubmitting(false);
    }
  };

  const handleDecideWfh = async (id: string, action: 'accept' | 'reject') => {
    setWfhProcessingId(id);
    try {
      if (action === 'accept') {
        await api.acceptWfhRequest(id, 'Approved.');
      } else {
        await api.rejectWfhRequest(id, 'Rejected.');
      }
      showToast({
        type: 'success',
        title: action === 'accept' ? 'WFH Approved' : 'WFH Rejected',
        message:
          action === 'accept'
            ? 'Direct clock-in (without face/location check) is enabled for the approved date(s).'
            : 'WFH request has been rejected.',
      });
      await loadWfhRequests();
      await refreshWorkSession();
    } catch (err: any) {
      showToast({
        type: 'error',
        title: 'Action Failed',
        message: err?.message || 'Could not update WFH request.',
      });
    } finally {
      setWfhProcessingId(null);
    }
  };

  const [confirmAction, setConfirmAction] = useState<{
    title: string;
    message: string;
    confirmLabel: string;
    onConfirm: () => Promise<void>;
  } | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);

  const handleCancelWfh = (id: string) => {
    setConfirmAction({
      title: 'Cancel WFH Request',
      message: 'Are you sure you want to cancel this Work From Home request?',
      confirmLabel: 'Cancel Request',
      onConfirm: async () => {
        setWfhProcessingId(id);
        try {
          await api.cancelWfhRequest(id);
          showToast({
            type: 'info',
            title: 'WFH Request Cancelled',
            message: 'Your WFH request has been cancelled.',
          });
          await loadWfhRequests();
          await refreshWorkSession();
        } catch (err: any) {
          showToast({
            type: 'error',
            title: 'Cancel Failed',
            message: err?.message || 'Could not cancel WFH request.',
          });
        } finally {
          setWfhProcessingId(null);
        }
      },
    });
  };

  const isDeletableAttendanceId = (id?: string | null) => {
    const val = String(id || '').trim();
    return Boolean(val && !val.startsWith('att-') && !val.startsWith('ws-'));
  };

  const [editingAttendance, setEditingAttendance] = useState<{
    rec: AttendanceRecord;
    employeeName: string;
  } | null>(null);
  const [editCheckInTime, setEditCheckInTime] = useState('');
  const [editCheckOutTime, setEditCheckOutTime] = useState('');
  const [editStatus, setEditStatus] = useState('');
  const [editWorkMode, setEditWorkMode] = useState<'Office' | 'Work From Home'>('Office');
  const [editNote, setEditNote] = useState('');
  const [editReason, setEditReason] = useState('');
  const [editExistingPunches, setEditExistingPunches] = useState<Array<{ type: string; punchedAt: string }>>([]);
  const [editLoadingDetail, setEditLoadingDetail] = useState(false);
  const [editSaving, setEditSaving] = useState(false);
  const [editError, setEditError] = useState('');

  const toIstTimeInput = (rawIso?: string | null, fallback12h?: string): string => {
    if (rawIso) {
      const dt = new Date(rawIso);
      if (!Number.isNaN(dt.getTime())) {
        const parts = new Intl.DateTimeFormat('en-GB', {
          timeZone: 'Asia/Kolkata',
          hour: '2-digit',
          minute: '2-digit',
          hourCycle: 'h23',
        }).formatToParts(dt);
        const hh = parts.find((p) => p.type === 'hour')?.value || '';
        const mm = parts.find((p) => p.type === 'minute')?.value || '';
        const normHh = hh === '24' ? '00' : hh;
        if (/^\d{2}$/.test(normHh) && /^\d{2}$/.test(mm)) return `${normHh}:${mm}`;
      }
    }
    if (fallback12h && fallback12h !== '-') {
      const match = String(fallback12h).trim().match(/^(\d{1,2}):(\d{2})(?:\s*(AM|PM))?$/i);
      if (match) {
        let hh = Number(match[1]);
        const mm = Number(match[2]);
        const meridiem = (match[3] || '').toUpperCase();
        if (meridiem === 'PM' && hh < 12) hh += 12;
        if (meridiem === 'AM' && hh === 12) hh = 0;
        if (hh >= 0 && hh <= 23 && mm >= 0 && mm <= 59) {
          return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
        }
      }
    }
    return '';
  };

  const openEditAttendanceModal = (rec: AttendanceRecord, employeeName: string) => {
    if (!rec?.id || !isDeletableAttendanceId(rec.id)) return;
    const rawPunches = Array.isArray(rec.punches)
      ? rec.punches
          .filter((p) => p?.type && p?.punchedAt)
          .map((p) => ({ type: String(p.type).toUpperCase(), punchedAt: String(p.punchedAt) }))
      : [];
    const inPunch = rawPunches.find((p) => p.type === 'IN' || p.type === 'CLOCK_IN');
    const outPunch = [...rawPunches].reverse().find((p) => p.type === 'OUT' || p.type === 'CLOCK_OUT');

    setEditingAttendance({ rec, employeeName });
    setEditCheckInTime(toIstTimeInput(inPunch?.punchedAt || rec.checkInAt, rec.checkIn));
    setEditCheckOutTime(toIstTimeInput(outPunch?.punchedAt || rec.checkOutAt, rec.checkOut));
    setEditStatus('');
    setEditWorkMode(rec.isWFH ? 'Work From Home' : 'Office');
    setEditNote(rec.remarks || '');
    setEditReason('');
    setEditExistingPunches(rawPunches);
    setEditError('');
    setEditLoadingDetail(true);

    void api
      .getAttendanceRecord(rec.id)
      .then((detail: any) => {
        const att = detail?.attendance || detail;
        const freshPunches: Array<{ type: string; punchedAt: string }> = Array.isArray(detail?.punches)
          ? detail.punches
              .filter((p: any) => p?.type && p?.punchedAt)
              .map((p: any) => ({ type: String(p.type).toUpperCase(), punchedAt: String(p.punchedAt) }))
          : [];
        if (freshPunches.length > 0) {
          setEditExistingPunches(freshPunches);
          const fIn = freshPunches.find((p) => p.type === 'IN' || p.type === 'CLOCK_IN');
          const fOut = [...freshPunches].reverse().find((p) => p.type === 'OUT' || p.type === 'CLOCK_OUT');
          if (fIn?.punchedAt) setEditCheckInTime(toIstTimeInput(fIn.punchedAt));
          if (fOut?.punchedAt) setEditCheckOutTime(toIstTimeInput(fOut.punchedAt));
        }
        if (att?.workMode === 'Work From Home' || att?.workMode === 'Office') {
          setEditWorkMode(att.workMode);
        }
        if (att?.note !== undefined && att?.note !== null) {
          setEditNote(String(att.note));
        }
      })
      .catch(() => {
        // Keep values from the table row if detail fetch fails
      })
      .finally(() => {
        setEditLoadingDetail(false);
      });
  };

  const handleSaveAttendanceEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingAttendance?.rec?.id) return;
    const reason = editReason.trim();
    if (reason.length < 3) {
      setEditError('Please enter a reason (at least 3 characters).');
      return;
    }

    const workDate = String(editingAttendance.rec.date || '').slice(0, 10);
    const isLockedStatus = ['Leave', 'Holiday', 'Weekly Off'].includes(editStatus);
    const payload: {
      reason: string;
      status?: string;
      workMode?: string;
      note?: string;
      punches?: Array<{ type: string; punchedAt: string }>;
    } = {
      reason,
      workMode: editWorkMode,
      note: editNote.trim(),
    };
    if (editStatus) payload.status = editStatus;

    if (!isLockedStatus) {
      if (!/^\d{2}:\d{2}$/.test(editCheckInTime)) {
        setEditError('Please enter a valid Clock In time.');
        return;
      }
      if (!/^\d{4}-\d{2}-\d{2}$/.test(workDate)) {
        setEditError('Attendance date is invalid.');
        return;
      }
      const inIso = `${workDate}T${editCheckInTime}:00+05:30`;
      const inMs = new Date(inIso).getTime();
      if (Number.isNaN(inMs)) {
        setEditError('Clock In time is invalid.');
        return;
      }
      let outIso: string | null = null;
      let outMs: number | null = null;
      if (editCheckOutTime) {
        if (!/^\d{2}:\d{2}$/.test(editCheckOutTime)) {
          setEditError('Clock Out time is invalid.');
          return;
        }
        outIso = `${workDate}T${editCheckOutTime}:00+05:30`;
        outMs = new Date(outIso).getTime();
        if (Number.isNaN(outMs) || outMs <= inMs) {
          setEditError('Clock Out time must be after Clock In time.');
          return;
        }
      }

      const punchesPayload: Array<{ type: string; punchedAt: string }> = [
        { type: 'IN', punchedAt: inIso },
      ];
      const sortedBreaks = [...editExistingPunches]
        .map((p) => ({
          type: String(p.type || '').toUpperCase(),
          ms: p.punchedAt ? new Date(p.punchedAt).getTime() : NaN,
        }))
        .filter((p) => (p.type === 'BREAK_START' || p.type === 'BREAK_END') && Number.isFinite(p.ms))
        .sort((a, b) => a.ms - b.ms);
      let openBreak: { type: string; punchedAt: string } | null = null;
      for (const b of sortedBreaks) {
        const within = b.ms > inMs && (outMs === null || b.ms < outMs);
        if (!within) continue;
        if (b.type === 'BREAK_START' && !openBreak) {
          openBreak = { type: 'BREAK_START', punchedAt: new Date(b.ms).toISOString() };
        } else if (b.type === 'BREAK_END' && openBreak) {
          punchesPayload.push(openBreak, { type: 'BREAK_END', punchedAt: new Date(b.ms).toISOString() });
          openBreak = null;
        }
      }
      if (openBreak && outMs === null) {
        punchesPayload.push(openBreak);
      }
      if (outIso) {
        punchesPayload.push({ type: 'OUT', punchedAt: outIso });
      }
      payload.punches = punchesPayload;
    }

    setEditSaving(true);
    setEditError('');
    try {
      await api.correctAttendance(editingAttendance.rec.id, payload);
      showToast({
        type: 'success',
        title: 'Attendance Updated',
        message: `Updated attendance log for ${editingAttendance.employeeName}.`,
      });
      setEditingAttendance(null);
      setViewingLogDetail((prev) => (prev && prev.rec?.id === editingAttendance.rec.id ? null : prev));
      if (detailEmp) {
        void fetchEmpWorkStatus(detailEmp);
      }
      if (isDateRangeMode) {
        void fetchDateRangeRecords(startDate, endDate);
      }
      onRefresh();
    } catch (err: unknown) {
      setEditError(err instanceof Error ? err.message : 'Could not update attendance log.');
    } finally {
      setEditSaving(false);
    }
  };

  const requestDeleteAttendanceLog = (rec: AttendanceRecord | null | undefined, label?: string) => {
    const targetId = rec?.id;
    if (!targetId || !isDeletableAttendanceId(targetId)) return;
    const desc = label ? ` for ${label}` : rec?.date ? ` (${rec.date})` : '';
    setConfirmAction({
      title: 'Delete Attendance Log',
      message: `Delete this clock-in attendance log${desc}? This action cannot be undone.`,
      confirmLabel: 'Delete Log',
      onConfirm: async () => {
        try {
          await api.deleteAttendance(targetId);
          setDateRecords((prev) => prev.filter((item) => item.id !== targetId));
          setDetailEmpRecords((prev) => prev.filter((item) => item.id !== targetId));
          setViewingLogDetail((prev) => (prev && prev.rec?.id === targetId ? null : prev));
          showToast({ type: 'success', title: 'Log Deleted', message: 'Clock-in attendance log removed.' });
          onRefresh();
        } catch (err: unknown) {
          const msg = err instanceof Error ? err.message : 'Could not delete attendance log.';
          showToast({ type: 'error', title: 'Delete Failed', message: msg });
        }
      },
    });
  };

  useEffect(() => {
    const handleWFHUpdate = () => {
      setWfhMap(getEmployeeWFHMap());
    };
    window.addEventListener('hrms_wfh_status_updated', handleWFHUpdate);
    return () => window.removeEventListener('hrms_wfh_status_updated', handleWFHUpdate);
  }, []);

  const handleToggleWFH = (emp: Employee) => {
    const msg = `WFH Configuration Blocked: Backend API endpoint for employee Work From Home assignment is not implemented.`;
    setWfhNotice(msg);
    setTimeout(() => setWfhNotice(null), 6000);
  };

  const handleRegularizeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const result = await api.regularizeAttendance({
        employeeId: regEmpId,
        date: regDate,
        checkIn: regCheckIn,
        checkOut: regCheckOut,
        status: regStatus,
        remarks: regRemarks,
      });

      showToast({
        type: 'success',
        title: 'Attendance Regularized',
        message: `Punches for ${regDate} corrected and logged in audit trail.`,
      });
      setIsRegModalOpen(false);
      onRefresh();
    } catch (err: any) {
      showToast({
        type: 'error',
        title: 'Regularization Failed',
        message: err.message || 'Could not regularize attendance.',
      });
    }
  };

  const handleBiometricSyncSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBioSyncing(true);
    try {
      const nowStr = new Date().toISOString();
      await api.syncBiometricAttendance([
        {
          deviceId: 'ZK-DEV-01',
          employeeCode: bioEmployeeCode,
          punchTime: nowStr,
          type: 'IN',
        },
      ]);

      showToast({
        type: 'success',
        title: 'Biometric Machine Synced',
        message: `Synchronized biometric punch logs from ${bioDeviceId}.`,
      });
      setIsBiometricModalOpen(false);
      onRefresh();
    } catch (err: any) {
      showToast({
        type: 'error',
        title: 'Sync Failed',
        message: err.message || 'Could not sync biometric machine.',
      });
    } finally {
      setBioSyncing(false);
    }
  };

  useEffect(() => {
    const tick = () => {
      setNowTick(Date.now());
      const all = getAllAttendanceRecords();
      setLiveRecords(all.length > 0 ? all : (records || []));

      const myRec = getEmpTodayRecord(selfEmployee);
      if (myRec) {
        const isDone = Boolean(myRec.isCompleted || (myRec.checkOut && myRec.checkOut !== '-') || (myRec as any).status === 'Completed');
        if (isDone) {
          setLiveWorkedHMS('00:00:00');
          setLiveBreakWords('0s');
        } else {
          const active = getLiveActiveSeconds(myRec);
          const brk = getLiveBreakSeconds(myRec);
          const activeStr =
            sessionWorkedHMS && sessionWorkedHMS !== '00:00:00'
              ? sessionWorkedHMS
              : totalWorkedHMS && totalWorkedHMS !== '00:00:00'
                ? totalWorkedHMS
                : active > 0
                  ? formatSecondsToHMS(active)
                  : '00:00:00';
          const breakStr =
            sessionBreakWords && sessionBreakWords !== '0s'
              ? sessionBreakWords
              : formatSecondsToWords(brk);
          setLiveWorkedHMS(activeStr);
          setLiveBreakWords(breakStr);
        }
      } else if (sessionWorkStatus === 'completed') {
        setLiveWorkedHMS('00:00:00');
        setLiveBreakWords('0s');
      } else if (sessionWorkedHMS && sessionWorkedHMS !== '00:00:00') {
        setLiveWorkedHMS(sessionWorkedHMS);
        setLiveBreakWords(sessionBreakWords || '0s');
      } else {
        setLiveWorkedHMS('00:00:00');
        setLiveBreakWords('0s');
      }
    };

    tick();
    const interval = setInterval(() => {
      setLiveNowMs(Date.now());
      tick();
    }, 1000);
    const handleUpdate = () => tick();
    window.addEventListener('hrms_attendance_updated', handleUpdate);

    return () => {
      clearInterval(interval);
      window.removeEventListener('hrms_attendance_updated', handleUpdate);
    };
  }, [selfEmployee, records]);

  const tryGpsCoords = async () => {
    try {
      const coords = await Promise.race([
        getCurrentGPSLocation(),
        new Promise<null>((resolve) => setTimeout(() => resolve(null), 4000)),
      ]);
      if (!coords) return {};
      return { latitude: coords.latitude, longitude: coords.longitude, accuracy: coords.accuracy };
    } catch {
      return {};
    }
  };

  const handleCheckInAction = async () => {
    setActionLoading(true);
    try {
      const gps = await tryGpsCoords();
      const res = await api.startWork({ workMode: 'Office', note: '', ...gps });
      performCheckIn({
        id: selfEmployee.id || myEmpId,
        firstName: selfEmployee.firstName,
        lastName: selfEmployee.lastName,
        employeeCode: selfEmployee.employeeCode,
        remarks: 'Morning shift clock-in',
      });
      showToast({ title: 'Shift Started', message: res?.message || 'Clocked in successfully! Work timer has started.', type: 'success' });
      onRefresh();
    } catch (err: any) {
      if (err?.code === 'FACE_REQUIRED' && typeof window !== 'undefined') {
        window.dispatchEvent(new Event('hrms_open_clock_modal'));
      }
      showToast({ title: 'Clock In Failed', message: err.message || 'Unable to clock in.', type: 'error' });
    } finally {
      setActionLoading(false);
    }
  };

  const handleTakeBreakAction = async () => {
    setActionLoading(true);
    try {
      const gps = await tryGpsCoords();
      const res = await api.startBreak({ workMode: 'Office', ...gps });
      const localRes = performTakeBreak(selfEmployee.id || myEmpId);
      showToast({ title: 'Break Started', message: res?.message || localRes?.message || 'Work timer paused! Enjoy your break.', type: 'info' });
      onRefresh();
    } catch (err: any) {
      showToast({ title: 'Break Error', message: err.message || 'Unable to start break.', type: 'error' });
    } finally {
      setActionLoading(false);
    }
  };

  const handleResumeWorkAction = async () => {
    setActionLoading(true);
    try {
      const gps = await tryGpsCoords();
      const res = await api.resumeBreak({ workMode: 'Office', ...gps });
      const localRes = performResumeWork(selfEmployee.id || myEmpId);
      showToast({ title: 'Work Resumed', message: res?.message || localRes?.message || 'Work timer resumed and counting!', type: 'success' });
      onRefresh();
    } catch (err: any) {
      showToast({ title: 'Resume Error', message: err.message || 'Unable to resume work.', type: 'error' });
    } finally {
      setActionLoading(false);
    }
  };

  const handleCheckOutAction = async () => {
    setActionLoading(true);
    try {
      const gps = await tryGpsCoords();
      const res = await api.stopWork({ workMode: 'Office', note: '', ...gps });
      const outRes = performCheckOut(selfEmployee.id || myEmpId, {
        remarks: 'Evening clock-out',
      });
      showToast({
        title: 'Shift Clocked Out',
        message: res?.message || outRes.message || 'Clock-out complete! Final day hours calculated.',
        type: 'success',
      });
      onRefresh();
    } catch (err: any) {
      if (err?.code === 'FACE_REQUIRED' && typeof window !== 'undefined') {
        window.dispatchEvent(new Event('hrms_open_clock_modal'));
      }
      showToast({ title: 'Clock Out Failed', message: err.message || 'Unable to clock out.', type: 'error' });
    } finally {
      setActionLoading(false);
    }
  };

  const exportCSV = () => {
    const rows: Array<Array<string | number>> = [];
    let fileName = '';

    if (isEmployeeView) {
      const todayDateStr = getTodayDateString();
      fileName = `My_Attendance_Records_${todayDateStr}.xlsx`;
      rows.push(['Date', 'Employee ID', 'Employee Name', 'Clock In', 'Clock Out', 'Break Time', 'Worked Duration', 'Status']);

      let list = filteredEmployeeDailyRecords.length > 0 ? [...filteredEmployeeDailyRecords] : (empStartDate || empEndDate ? [] : records.filter(isMyAttendanceRecord));

      // If list is empty, synthesize today's record from live work session or today's record fallback
      if (list.length === 0) {
        const todayRec = selfEmployee ? getEmpTodayRecord(selfEmployee) : null;
        if (todayRec) {
          list = [todayRec];
        } else {
          list = [{
            id: `ws-${todayDateStr}`,
            employeeId: selfEmployee.id || myEmpId,
            employeeName: `${selfEmployee.firstName} ${selfEmployee.lastName}`.trim(),
            employeeCode: selfEmployee.employeeCode,
            date: todaySummary?.todayDate || todayDateStr,
            checkIn: formatIsoTo12HourTime(activeSession?.startTime || lastCompletedSession?.startTime) || '-',
            checkOut: formatIsoTo12HourTime(lastCompletedSession?.endTime) || (activeSession ? 'Working...' : '-'),
            status: activeSession ? (activeSession.status === 'ON_BREAK' ? 'On Break' : 'Working') : (lastCompletedSession ? 'Completed' : 'Present'),
            isCompleted: Boolean(!activeSession && lastCompletedSession),
            formattedTotalBreak: todaySummary?.totalBreakFormatted || '00h 00m 00s',
            durationFormatted: todaySummary?.totalDurationFormatted || lastCompletedSession?.durationFormatted || '00:00:00',
          } as any];
        }
      }

      list.forEach((rec) => {
        let rawDate =
          rec.date ||
          (rec as any).todayDate ||
          (rec as any).attendanceDate ||
          (rec as any).workDate ||
          (rec as any).startTime ||
          (rec as any).startedAt ||
          (rec as any).createdAt ||
          (rec as any).serverTime ||
          todaySummary?.todayDate ||
          workStatusData?.todaySummary?.todayDate ||
          todayDateStr;

        if (typeof rawDate === 'string' && rawDate.includes('T')) {
          rawDate = rawDate.split('T')[0];
        }

        const dateIso = String(rawDate || todayDateStr);
        const dateFormatted = formatDailyDate(dateIso).formatted;
        const dateStr = dateFormatted && dateFormatted !== '-' ? dateFormatted : dateIso;

        const empCode = selfEmployee?.employeeCode || rec.employeeCode || selfEmployee?.id || '';
        const empName = `${selfEmployee?.firstName || ''} ${selfEmployee?.lastName || ''}`.trim();
        const checkIn = rec.checkIn || '-';
        const checkOut = rec.checkOut || (rec.isCompleted ? 'Completed' : ((rec.status as string) === 'Working' ? 'Working...' : '-'));
        const breakStr = getRecordBreakDisplay(rec);
        const workHours = getRecordActiveWorkedDisplay(rec);
        const status = rec.status || 'Present';
        rows.push([dateStr, empCode, empName, checkIn, checkOut, breakStr, workHours, status]);
      });
    } else if (resolvedTab === 'today') {
      const todayDateStr = getTodayDateString();
      fileName = `Attendance_Workforce_${todayDateStr}.xlsx`;
      rows.push(['Date', 'Employee ID', 'Employee Name', 'Department', 'Clock In', 'Clock Out', 'Break Time', 'Active Worked', 'Working Hours', 'Status', 'Office / Location', 'Device / IP']);

      visibleEmployees.forEach((emp) => {
        const rec = getEmpTodayRecord(emp);
        const isDone = rec && (rec.isCompleted || Boolean(rec.checkOut && rec.checkOut !== '-') || (rec as any).status === 'Completed');
        const isOnBreak = rec && !isDone && Boolean(rec.isOnBreak);
        const isWorking = rec && !isDone && !isOnBreak && Boolean(rec.checkIn && rec.checkIn !== '-');

        const liveSecs = rec ? getLiveActiveSeconds(rec) : 0;
        const breakSecs = rec ? getLiveBreakSeconds(rec) : 0;

        let rawEmpDate =
          rec?.date ||
          (rec as any)?.todayDate ||
          (rec as any)?.attendanceDate ||
          (rec as any)?.startTime ||
          (rec as any)?.createdAt ||
          todayDateStr;
        if (typeof rawEmpDate === 'string' && rawEmpDate.includes('T')) {
          rawEmpDate = rawEmpDate.split('T')[0];
        }
        const empDateIso = String(rawEmpDate || todayDateStr);
        const empDateFormatted = formatDailyDate(empDateIso).formatted;
        const dateStr = empDateFormatted && empDateFormatted !== '-' ? empDateFormatted : empDateIso;

        const empCode = emp.employeeCode || emp.id || '';
        const empName = `${emp.firstName || ''} ${emp.lastName || ''}`.trim();
        const dept = emp.departmentName || 'General';
        const checkIn = rec?.checkIn || '-';
        const checkOut = rec?.checkOut || (isWorking ? 'In Progress' : '-');

        const breakTimeStr = (rec as any)?.formattedTotalBreak || (breakSecs > 0 ? formatSecondsToWords(breakSecs) : rec?.breakDurationMinutes ? `${rec.breakDurationMinutes}m` : '0m');
        const activeWorkedStr = rec ? getRecordActiveWorkedDisplay(rec) : '00:00:00';
        const workingHoursStr = rec?.workingHours ? rec.workingHours.toFixed(2) : (liveSecs > 0 ? (liveSecs / 3600).toFixed(2) : '0.00');

        const statusStr = rec
          ? (isOnBreak ? 'On Break' : isWorking ? 'Working Now' : isDone ? 'Shift Completed' : rec.status || 'Present')
          : 'Not Punched';

        const officeLoc = (rec as any)?.officeLocationName || '';
        const devInfo = (rec as any)?.deviceInfo || rec?.checkInDevice?.deviceType || 'Web Punch';
        const ip = (rec as any)?.ipAddress || '';
        const deviceIpStr = ip ? `${devInfo} (${ip})` : devInfo;

        rows.push([dateStr, empCode, empName, dept, checkIn, checkOut, breakTimeStr, activeWorkedStr, workingHoursStr, statusStr, officeLoc, deviceIpStr]);
      });
    } else if (resolvedTab === 'summary') {
      fileName = `Attendance_Summary_${selectedMonth}_${selectedYear}.xlsx`;
      rows.push(['Employee ID', 'Employee Name', 'Department', 'Month', 'Year', 'Present Days', 'Half Days', 'Absent Days', 'Total Work Hours', 'Daily Average (Hrs)']);

      visibleEmployees.forEach((emp) => {
        const m = getEmployeeMonthlyMetrics(emp);
        const empCode = emp.employeeCode || emp.id || '';
        const empName = `${emp.firstName || ''} ${emp.lastName || ''}`.trim();
        const dept = emp.departmentName || 'General';

        rows.push([empCode, empName, dept, selectedMonth, selectedYear, m.presentDays, m.halfDays, m.absentDays, m.totalHours, m.avgDailyHours]);
      });
    } else {
      const todayDateStr = getTodayDateString();
      fileName = `Attendance_Records_${todayDateStr}.xlsx`;
      rows.push(['Date', 'Employee ID', 'Employee Name', 'Department', 'Clock In', 'Clock Out', 'Break Time', 'Work Hours', 'Status']);
      records.forEach((rec) => {
        const emp = effectiveEmployees.find((e) => e.id === rec.employeeId);
        const empCode = emp?.employeeCode || rec.employeeId || '';
        const empName = emp ? `${emp.firstName} ${emp.lastName}` : (rec as any).employeeName || 'Staff';
        const dept = emp?.departmentName || 'General';

        let rawDate =
          rec.date ||
          (rec as any).todayDate ||
          (rec as any).attendanceDate ||
          (rec as any).startTime ||
          (rec as any).createdAt ||
          todayDateStr;
        if (typeof rawDate === 'string' && rawDate.includes('T')) {
          rawDate = rawDate.split('T')[0];
        }
        const dateIso = String(rawDate || todayDateStr);
        const dateFormatted = formatDailyDate(dateIso).formatted;
        const dateStr = dateFormatted && dateFormatted !== '-' ? dateFormatted : dateIso;

        const checkIn = rec.checkIn || '-';
        const checkOut = rec.checkOut || '-';
        const breakStr = getRecordBreakDisplay(rec);
        const workHours = getRecordActiveWorkedDisplay(rec);
        const status = rec.status || 'Present';

        rows.push([dateStr, empCode, empName, dept, checkIn, checkOut, breakStr, workHours, status]);
      });
    }

    exportAutoFitExcel(rows, fileName, 'Attendance');
  };

  return (
    <div className="min-h-[calc(100dvh-64px)] w-full bg-white flex flex-col select-none animate-in fade-in">
      {!detailEmp && !viewingLogDetail && (
        <>
      {/* Compact Daily Shift Clock Banner (same as Dashboard) */}
      {resolvedTab === 'today' && canUserPunch(user) && (
        <div className="px-4 sm:px-6 pt-3">
          <DailyShiftConsole variant="banner" clockSize="sm" showHeaderClock={false} />
        </div>
      )}

      {/* Attendance Statistics Strip (above Filter Toolbar) */}
      {resolvedTab === 'today' && !isEmployeeView && (() => {
        const todayDate = selectedDate || getTodayDateString();
        const mergedRecords = selectedDate !== getTodayDateString()
          ? dateRecords
          : (Array.isArray(records) && records.length > 0 ? records : liveRecords);
        const employeeTodayRecords = effectiveEmployees
          .map((emp) => getEmpTodayRecord(emp))
          .filter(Boolean) as AttendanceRecord[];
        const todayRecords = employeeTodayRecords.length > 0
          ? employeeTodayRecords
          : mergedRecords.filter((r) => r.date === todayDate);
        const isTodayViewing = todayDate === getTodayDateString();
        const isRecDone = (r: AttendanceRecord) =>
          Boolean(r.isCompleted || (r.checkOut && r.checkOut.trim() !== '' && r.checkOut !== '-') || (r as any).status === 'Completed');
        const isRecBreak = (r: AttendanceRecord) =>
          Boolean(isTodayViewing && !isRecDone(r) && r.isOnBreak);
        const isRecWorking = (r: AttendanceRecord) =>
          Boolean(isTodayViewing && !isRecDone(r) && !r.isOnBreak && ((r.checkIn && r.checkIn !== '-') || (r as any).clock?.isLive));

        const workingCount = todayRecords.filter(isRecWorking).length;
        const onBreakCount = todayRecords.filter(isRecBreak).length;
        const completedCount = todayRecords.filter(isRecDone).length;

        return (
          <div className="px-4 sm:px-6 py-3 border-b border-[#E2EAE5] grid grid-cols-2 lg:grid-cols-4 gap-3 bg-white">
            <div className="px-3.5 py-2.5 rounded-xl bg-[#F8FBF9] border border-[#E2EAE5] flex items-center justify-between gap-2">
              <div>
                <span className="text-[11px] font-semibold text-[#64748B]">Punched Today</span>
                {isDataLoading ? (
                  <div className="h-6 w-16 bg-slate-200/80 animate-pulse rounded mt-1" />
                ) : (
                  <p className="text-xl font-bold tracking-tight text-[#111827] tabular-nums">
                    {todayRecords.length} / {effectiveEmployees.length}
                  </p>
                )}
              </div>
              <Users className="w-4 h-4 text-[#166534] shrink-0" />
            </div>

            <div className="px-3.5 py-2.5 rounded-xl bg-[#F8FBF9] border border-[#E2EAE5] flex items-center justify-between gap-2">
              <div>
                <span className="text-[11px] font-semibold text-[#64748B]">Working Now</span>
                {isDataLoading ? (
                  <div className="h-6 w-10 bg-slate-200/80 animate-pulse rounded mt-1" />
                ) : (
                  <p className="text-xl font-bold tracking-tight text-[#111827] tabular-nums">
                    {workingCount}
                  </p>
                )}
              </div>
              <Clock className="w-4 h-4 text-[#166534] shrink-0" />
            </div>

            <div className="px-3.5 py-2.5 rounded-xl bg-[#F8FBF9] border border-[#E2EAE5] flex items-center justify-between gap-2">
              <div>
                <span className="text-[11px] font-semibold text-[#64748B]">On Break</span>
                {isDataLoading ? (
                  <div className="h-6 w-10 bg-slate-200/80 animate-pulse rounded mt-1" />
                ) : (
                  <p className="text-xl font-bold tracking-tight text-[#111827] tabular-nums">
                    {onBreakCount}
                  </p>
                )}
              </div>
              <Pause className="w-4 h-4 text-[#166534] shrink-0" />
            </div>

            <div className="px-3.5 py-2.5 rounded-xl bg-[#F8FBF9] border border-[#E2EAE5] flex items-center justify-between gap-2">
              <div>
                <span className="text-[11px] font-semibold text-[#64748B]">Shift Completed</span>
                {isDataLoading ? (
                  <div className="h-6 w-10 bg-slate-200/80 animate-pulse rounded mt-1" />
                ) : (
                  <p className="text-xl font-bold tracking-tight text-[#111827] tabular-nums">
                    {completedCount}
                  </p>
                )}
              </div>
              <Check className="w-4 h-4 text-[#166534] shrink-0" />
            </div>
          </div>
        );
      })()}

      {/* 2. Flat Attendance Filter Toolbar */}
      {(resolvedTab === 'today' || (resolvedTab as string) === 'summary') && (
        <div className="px-4 sm:px-6 py-3 border-b border-[#E2EAE5] bg-[#F8FBF9] flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2.5 w-full sm:w-auto">
            {/* Kiosk Users */}
            {!isEmployeeView && canUseFaceClock(user) && planStatus.premium && planStatus.features.includes('face_clock') && (
              <>
                {['ADMIN', 'SUPER_ADMIN'].includes(String(user?.role || '').toUpperCase()) && (
                  <button
                    type="button"
                    onClick={() => {
                      void loadKioskUsers();
                      setIsKioskUsersOpen(true);
                    }}
                    className="h-[42px] inline-flex items-center gap-2 px-3.5 rounded-[12px] border border-[#E2EAE5] bg-white hover:bg-[#E5F5EB]/60 text-[#111827] text-xs font-semibold shadow-2xs transition-colors cursor-pointer shrink-0"
                  >
                    <Users className="w-4 h-4 text-[#166534]" />
                    <span>Kiosk Users</span>
                  </button>
                )}
              </>
            )}
            {!isEmployeeView && (
              <div className="relative min-w-0 w-full sm:w-60">
                <Search className="w-4 h-4 text-[#64748B] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={attendanceSearch}
                  onChange={(e) => setAttendanceSearch(e.target.value)}
                  placeholder="Filter staff by name/ID..."
                  className="w-full h-[42px] pl-10 pr-8 rounded-[12px] border border-[#E2EAE5] bg-white text-xs text-[#111827] placeholder-[#64748B] focus:outline-none focus:border-[#166534] shadow-2xs"
                />
                {attendanceSearch && (
                  <button
                    onClick={() => setAttendanceSearch('')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#64748B] hover:text-[#111827]"
                    title="Clear"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            )}
            {resolvedTab === 'today' && isEmployeeView && (() => {
              const todayStr = getTodayDateString();
              const baseDate = new Date(`${todayStr}T00:00:00`);
              const weekStartDate = new Date(baseDate);
              weekStartDate.setDate(baseDate.getDate() - ((baseDate.getDay() + 6) % 7));
              const weekStartStr = `${weekStartDate.getFullYear()}-${String(weekStartDate.getMonth() + 1).padStart(2, '0')}-${String(weekStartDate.getDate()).padStart(2, '0')}`;
              const monthStartStr = `${todayStr.slice(0, 7)}-01`;
              const presets: Array<{ id: 'today' | 'week' | 'month'; label: string; from: string; to: string }> = [
                { id: 'today', label: 'Today', from: todayStr, to: todayStr },
                { id: 'week', label: 'This Week', from: weekStartStr, to: todayStr },
                { id: 'month', label: 'This Month', from: monthStartStr, to: todayStr },
              ];
              const isPresetActive = presets.some((p) => empStartDate === p.from && empEndDate === p.to);
              const isCustomActive = showCustomDateFilter || (Boolean(empStartDate || empEndDate) && !isPresetActive);
              return (
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <div className="inline-flex flex-wrap items-center gap-1.5">
                  {presets.map((p) => {
                    const isActive = empStartDate === p.from && empEndDate === p.to;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => {
                          setEmpStartDate(p.from);
                          setEmpEndDate(p.to);
                          setShowCustomDateFilter(false);
                        }}
                        className={`h-[42px] px-3 rounded-[12px] border text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                          isActive
                            ? 'bg-[#166534] text-white border-[#166534] shadow-xs'
                            : 'bg-white text-[#334155] border-[#E2EAE5] hover:bg-[#E8F7ED] hover:text-[#166534] hover:border-[#CFEAD8]'
                        }`}
                      >
                        {p.label}
                      </button>
                    );
                  })}
                  <div className="relative">
                    <button
                      type="button"
                      onClick={() => setShowCustomDateFilter((prev) => !prev)}
                      className={`h-[42px] px-3 rounded-[12px] border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                        isCustomActive
                          ? 'bg-[#166534] text-white border-[#166534] shadow-xs'
                          : 'bg-white text-[#334155] border-[#E2EAE5] hover:bg-[#E8F7ED] hover:text-[#166534] hover:border-[#CFEAD8]'
                      }`}
                    >
                      <CalendarIcon className="w-3.5 h-3.5" />
                      <span>Custom</span>
                    </button>
                    {showCustomDateFilter && (
                      <div className="absolute left-0 top-full mt-2 z-40 p-3 rounded-2xl bg-white border border-[#E2EAE5] shadow-[0_14px_34px_-12px_rgba(15,23,42,0.18)] flex flex-wrap sm:flex-nowrap items-center gap-2 min-w-max">
                        <span className="text-xs font-semibold text-[#64748B]">From:</span>
                        <ThemedDateInput
                          value={empStartDate}
                          max={empEndDate || todayStr}
                          onChange={(e) => {
                            const nextStart = e.target.value || '';
                            setEmpStartDate(nextStart);
                            if (nextStart && empEndDate && nextStart > empEndDate) {
                              setEmpEndDate(nextStart);
                            }
                            if (e?.fromPicker && nextStart) {
                              setTimeout(() => setEmpEndDateOpenSignal((n) => n + 1), 60);
                            }
                          }}
                          className="w-[135px] h-[38px] shrink-0 px-2.5 rounded-[10px] border border-[#E2EAE5] bg-white text-xs font-semibold text-[#111827] focus:outline-none focus:border-[#166534]"
                          title="Start date"
                        />
                        <span className="text-xs font-semibold text-[#64748B]">to</span>
                        <ThemedDateInput
                          value={empEndDate}
                          min={empStartDate || undefined}
                          max={todayStr}
                          openSignal={empEndDateOpenSignal}
                          onChange={(e) => {
                            const nextEnd = e.target.value || '';
                            setEmpEndDate(nextEnd);
                            if (nextEnd && empStartDate && nextEnd < empStartDate) {
                              setEmpStartDate(nextEnd);
                            }
                          }}
                          className="w-[135px] h-[38px] shrink-0 px-2.5 rounded-[10px] border border-[#E2EAE5] bg-white text-xs font-semibold text-[#111827] focus:outline-none focus:border-[#166534]"
                          title="End date"
                        />
                        <button
                          type="button"
                          onClick={() => setShowCustomDateFilter(false)}
                          className="h-[38px] px-3 rounded-[10px] bg-[#166534] hover:bg-[#14532D] text-white text-xs font-semibold cursor-pointer"
                        >
                          Done
                        </button>
                      </div>
                    )}
                  </div>
                </div>
                {dateLoading && (
                  <span className="text-xs font-medium text-[#64748B]">Loading...</span>
                )}
              </div>
              );
            })()}
            {resolvedTab === 'today' && !isEmployeeView && (() => {
              const todayStr = getTodayDateString();
              const baseDate = new Date(`${todayStr}T00:00:00`);
              const weekStartDate = new Date(baseDate);
              weekStartDate.setDate(baseDate.getDate() - ((baseDate.getDay() + 6) % 7));
              const weekStartStr = `${weekStartDate.getFullYear()}-${String(weekStartDate.getMonth() + 1).padStart(2, '0')}-${String(weekStartDate.getDate()).padStart(2, '0')}`;
              const monthStartStr = `${todayStr.slice(0, 7)}-01`;
              const presets: Array<{ id: 'today' | 'week' | 'month'; label: string; from: string; to: string }> = [
                { id: 'today', label: 'Today', from: todayStr, to: todayStr },
                { id: 'week', label: 'This Week', from: weekStartStr, to: todayStr },
                { id: 'month', label: 'This Month', from: monthStartStr, to: todayStr },
              ];
              const isPresetActive = presets.some((p) => startDate === p.from && endDate === p.to);
              const isCustomActive = showCustomDateFilter || !isPresetActive;
              return (
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <div className="inline-flex flex-wrap items-center gap-1.5">
                  {presets.map((p) => {
                    const isActive = startDate === p.from && endDate === p.to;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => {
                          setStartDate(p.from);
                          setEndDate(p.to);
                          setSelectedDate(p.to);
                          setShowCustomDateFilter(false);
                        }}
                        className={`h-[42px] px-3 rounded-[12px] border text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                          isActive
                            ? 'bg-[#166534] text-white border-[#166534] shadow-xs'
                            : 'bg-white text-[#334155] border-[#E2EAE5] hover:bg-[#E8F7ED] hover:text-[#166534] hover:border-[#CFEAD8]'
                        }`}
                      >
                        {p.label}
                      </button>
                    );
                  })}
                  <div className="relative">
                    <button
                      type="button"
                      onClick={() => setShowCustomDateFilter((prev) => !prev)}
                      className={`h-[42px] px-3 rounded-[12px] border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                        isCustomActive
                          ? 'bg-[#166534] text-white border-[#166534] shadow-xs'
                          : 'bg-white text-[#334155] border-[#E2EAE5] hover:bg-[#E8F7ED] hover:text-[#166534] hover:border-[#CFEAD8]'
                      }`}
                    >
                      <CalendarIcon className="w-3.5 h-3.5" />
                      <span>Custom</span>
                    </button>
                    {showCustomDateFilter && (
                      <div className="absolute left-0 top-full mt-2 z-40 p-3 rounded-2xl bg-white border border-[#E2EAE5] shadow-[0_14px_34px_-12px_rgba(15,23,42,0.18)] flex flex-wrap sm:flex-nowrap items-center gap-2 min-w-max">
                        <span className="text-xs font-semibold text-[#64748B]">From:</span>
                        <ThemedDateInput
                          value={startDate}
                          max={endDate || todayStr}
                          onChange={(e) => {
                            const nextStart = e.target.value || todayStr;
                            setStartDate(nextStart);
                            if (nextStart > endDate) {
                              setEndDate(nextStart);
                              setSelectedDate(nextStart);
                            } else if (nextStart === endDate) {
                              setSelectedDate(nextStart);
                            }
                            if (e?.fromPicker && nextStart) {
                              setTimeout(() => setEndDateOpenSignal((n) => n + 1), 60);
                            }
                          }}
                          className="w-[135px] h-[38px] shrink-0 px-2.5 rounded-[10px] border border-[#E2EAE5] bg-white text-xs font-semibold text-[#111827] focus:outline-none focus:border-[#166534]"
                          title="Start date"
                        />
                        <span className="text-xs font-semibold text-[#64748B]">to</span>
                        <ThemedDateInput
                          value={endDate}
                          min={startDate}
                          max={todayStr}
                          openSignal={endDateOpenSignal}
                          onChange={(e) => {
                            const nextEnd = e.target.value || todayStr;
                            setEndDate(nextEnd);
                            if (nextEnd < startDate) {
                              setStartDate(nextEnd);
                            }
                            setSelectedDate(nextEnd);
                          }}
                          className="w-[135px] h-[38px] shrink-0 px-2.5 rounded-[10px] border border-[#E2EAE5] bg-white text-xs font-semibold text-[#111827] focus:outline-none focus:border-[#166534]"
                          title="End date"
                        />
                        <button
                          type="button"
                          onClick={() => setShowCustomDateFilter(false)}
                          className="h-[38px] px-3 rounded-[10px] bg-[#166534] hover:bg-[#14532D] text-white text-xs font-semibold cursor-pointer"
                        >
                          Done
                        </button>
                      </div>
                    )}
                  </div>
                </div>
                {dateLoading && (
                  <span className="text-xs font-medium text-[#64748B]">Loading...</span>
                )}
              </div>
              );
            })()}
          </div>

          <div className="ml-auto flex flex-wrap items-center gap-2.5">
            {/* Filters dropdowns for Summary */}
            {(resolvedTab as string) === 'summary' && (
              <div className="flex items-center gap-2 text-xs">
                <span className="font-bold text-slate-500">Month:</span>
                <ThemedSelect
                  value={selectedMonth}
                  onChange={(e) => setSelectedMonth(e.target.value)}
                  className="w-[155px] shrink-0 py-1.5 px-2.5 rounded-xl bg-white border border-slate-200 font-semibold text-slate-800 shadow-2xs"
                >
                  <option value="October">October 2026</option>
                  <option value="November">November 2026</option>
                  <option value="December">December 2026</option>
                </ThemedSelect>
              </div>
            )}
            <button
              type="button"
              onClick={() => {
                void loadWfhRequests();
                setIsWfhModalOpen(true);
              }}
              className="h-[42px] inline-flex items-center gap-2 px-3.5 rounded-[12px] border border-[#E2EAE5] bg-white hover:bg-[#E5F5EB]/60 text-[#111827] text-xs font-semibold shadow-2xs transition-colors cursor-pointer shrink-0"
            >
              <Home className="w-4 h-4 text-[#166534]" />
              <span>{isEmployeeView && !canManageWfh ? 'Request WFH' : 'WFH Requests'}</span>
              {canManageWfh && pendingWfhCount > 0 && (
                <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-amber-500 text-white text-[10px] font-bold inline-flex items-center justify-center">
                  {pendingWfhCount}
                </span>
              )}
            </button>
          </div>
        </div>
      )}

      {/* TAB: Today's Live Attendance & Break Tracker */}
      {resolvedTab === 'today' && (
          <div className="flex-1 bg-white">
            {/* WFH Action Toast Notice */}
            {wfhNotice && (
              <div className="mb-3 p-3 rounded-2xl bg-purple-50 border-2 border-purple-400 text-purple-950 text-xs font-bold flex items-center justify-between shadow-xs animate-in fade-in">
                <div className="flex items-center gap-2">
                  <Home className="w-4 h-4 text-purple-700 shrink-0" />
                  <span>{wfhNotice}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setWfhNotice(null)}
                  className="text-purple-700 hover:text-purple-950 font-bold ml-2 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}

            {/* 4. Attendance Log Container (Flat Edge-to-Edge) */}
            <div className="bg-white overflow-hidden">
              <div className="px-4 sm:px-6 py-3 border-b border-[#E2EAE5] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-xl border border-[#CFEAD8] text-[#166534] flex items-center justify-center shrink-0">
                    <CalendarCheck className="w-5 h-5" />
                  </div>
                  <div className="flex flex-wrap items-center gap-2.5">
                    <h3 className="text-base font-bold text-[#111827] tracking-tight">
                      {isEmployeeView
                        ? 'Daily Attendance Records'
                        : isDateRangeMode
                          ? `Attendance Log (${startDate} to ${endDate})`
                          : startDate !== getTodayDateString()
                            ? `Attendance Log (${startDate})`
                            : "Today's log"}
                    </h3>
                    <span className="text-xs font-semibold text-[#166534]">
                      {isDataLoading || dateLoading ? (
                        <span className="inline-flex items-center gap-1.5 text-[#64748B] font-medium">
                          <span className="w-1.5 h-1.5 rounded-full bg-[#166534] animate-ping" />
                          Loading...
                        </span>
                      ) : isEmployeeView ? (
                        `${filteredEmployeeDailyRecords.length} ${filteredEmployeeDailyRecords.length === 1 ? 'Day Logged' : 'Days Logged'}`
                      ) : isDateRangeMode ? (
                        `${rangeFilteredRecords.length} ${rangeFilteredRecords.length === 1 ? 'Record' : 'Records'}`
                      ) : (
                        `${visibleEmployees.length} Employees`
                      )}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={exportCSV}
                    className="h-[38px] px-3.5 rounded-[12px] text-xs font-semibold text-[#111827] bg-white border border-[#E2EAE5] hover:bg-[#F6F8F7] transition-colors flex items-center gap-1.5 cursor-pointer shadow-2xs"
                    title={isEmployeeView ? 'Export Attendance' : 'Export CSV'}
                  >
                    <Download className="w-4 h-4 text-[#64748B]" />
                    <span>{isEmployeeView ? 'Export Attendance' : 'Export CSV'}</span>
                  </button>
                </div>
              </div>

              {/* VIEW 1: Employee Daily Attendance */}
              {isEmployeeView ? (
                <>
                  {historyError ? (
                    <div className="py-10 px-4 text-center">
                      <h4 className="text-sm font-bold text-rose-700">Attendance history could not be loaded</h4>
                      <p className="text-xs text-slate-500 mt-1">{historyError}</p>
                    </div>
                  ) : historyLoading && filteredEmployeeDailyRecords.length === 0 ? (
                    <div className="py-14 px-4 text-center text-xs text-slate-500">Loading attendance log history...</div>
                  ) : filteredEmployeeDailyRecords.length === 0 ? (
                    <div className="py-14 px-4 text-center">
                      <div className="w-12 h-12 rounded-2xl text-emerald-600 flex items-center justify-center mx-auto mb-3 border border-emerald-200">
                        <Clock className="w-6 h-6" />
                      </div>
                      <h4 className="text-sm font-bold text-slate-800">
                        {empStartDate || empEndDate ? 'No Attendance Found for Selected Dates' : 'No Daily Attendance Records Yet'}
                      </h4>
                      <p className="text-xs text-slate-400 mt-1 max-w-sm mx-auto">
                        {empStartDate || empEndDate
                          ? 'Try choosing a different date range or clear the filter to view all days.'
                          : 'Your daily attendance entries will automatically appear here once you punch in.'}
                      </p>
                    </div>
                  ) : (
                    <>
                      {/* Mobile Cards View (Visible on < md) */}
                      <div className="md:hidden divide-y divide-slate-100">
                        {filteredEmployeeDailyRecords
                          .map((rec, recIdx) => {
                            const dateInfo = formatDailyDate(rec.date);
                            const isToday = dateInfo.isToday;
                            const isWorking = isToday && !rec.isCompleted && !rec.isOnBreak && !rec.checkOut && Boolean(rec.checkIn && rec.checkIn !== '-');
                            const isOnBreak = isToday && !rec.isCompleted && Boolean(rec.isOnBreak);
                            const isDone = isToday ? Boolean(rec.isCompleted || rec.checkOut) : Boolean(rec.checkOut);
                            const liveSecs = getLiveActiveSeconds(rec);
                            const breakSecs = getLiveBreakSeconds(rec);
                            const rowKey = `${rec.id || rec.date}-m-${recIdx}`;
                            const punchesList = Array.isArray(rec.punches) ? rec.punches : [];

                            return (
                              <div key={rowKey} className="p-3.5 space-y-2.5">
                                <div className="flex items-center justify-between gap-2">
                                  <div>
                                    <div className="flex items-center gap-1.5">
                                      <span className="text-xs font-bold text-slate-900">{dateInfo.formatted}</span>
                                      {isToday && (
                                        <span className="px-1.5 py-0.5 rounded text-[9px] font-black bg-blue-100 text-blue-800">
                                          TODAY
                                        </span>
                                      )}
                                    </div>
                                    <span className="text-[10px] text-slate-400 font-medium">
                                      {!isEmployeeView && rec.employeeName ? `${rec.employeeName} • ` : ''}
                                      {dateInfo.dayName}
                                    </span>
                                  </div>

                                  <div>
                                    {isWorking ? (
                                      <span className="text-[11px] font-semibold text-emerald-700">
                                        Working
                                      </span>
                                    ) : isOnBreak ? (
                                      <span className="text-[11px] font-semibold text-[#b45309]">
                                        On Break
                                      </span>
                                    ) : isDone ? (
                                      <span className="text-[11px] font-semibold text-slate-600">
                                        Completed
                                      </span>
                                    ) : (
                                      <span className="text-[11px] font-semibold text-slate-600">
                                        {rec.status || 'Present'}
                                      </span>
                                    )}
                                  </div>
                                </div>

                                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 bg-slate-50 p-2.5 rounded-xl border border-slate-100 text-xs">
                                  <div>
                                    <span className="text-[10px] text-slate-400 font-medium block">Punches (In → Out)</span>
                                    <span className="font-semibold text-slate-800 text-[11px]">
                                      {rec.checkIn || '-'} → {rec.checkOut || (isWorking ? 'Active' : '-')}
                                    </span>
                                  </div>
                                  <div>
                                    <span className="text-[10px] text-slate-400 font-medium block">Break Time</span>
                                    <span className="font-mono font-medium text-slate-700 text-[11px]">
                                      {getRecordBreakDisplay(rec)}
                                    </span>
                                  </div>
                                  <div>
                                    <span className="text-[10px] text-slate-400 font-medium block">Active Worked</span>
                                    <span className="font-mono font-bold text-emerald-700 text-[11px]">
                                      {getRecordActiveWorkedDisplay(rec)}
                                    </span>
                                  </div>
                                </div>

                                <div
                                  onClick={() =>
                                    setViewingLogDetail({
                                      rec,
                                      punchesList,
                                      isWorking: Boolean(isWorking),
                                      isOnBreak: Boolean(isOnBreak),
                                      dateFormatted: dateInfo.formatted,
                                    })
                                  }
                                  className="pt-2 border-t border-slate-100 flex items-center justify-between cursor-pointer group"
                                >
                                  <div className="flex items-center gap-1.5">
                                    <Clock className="w-3.5 h-3.5 text-emerald-600" />
                                    <span className="text-xs font-semibold text-slate-700 group-hover:text-emerald-700 transition">
                                      {punchesList.length > 0
                                        ? `${punchesList.length} Punch Logs Recorded`
                                        : rec.checkIn && rec.checkIn !== '-'
                                          ? 'View Activity Logs'
                                          : 'View Record Details'}
                                    </span>
                                  </div>
                                  <div
                                    className="inline-flex items-center justify-center w-8 h-8 rounded-lg border border-[#E2EAE5] bg-white group-hover:bg-[#E8F7ED] group-hover:border-[#CFEAD8] text-[#166534] transition-colors"
                                    title="View Logs"
                                    aria-label="View Logs"
                                  >
                                    <Eye className="w-4 h-4" />
                                  </div>
                                </div>
                              </div>
                            );
                          })}
                      </div>

                      {/* Desktop Table View (Visible on >= md) */}
                      <div className="hidden md:block overflow-x-auto w-full [scrollbar-width:thin]">
                        <table className="w-full text-left text-xs min-w-[760px]">
                          <thead className="bg-[#E5F5EB] border-b border-[#D5E9DD] text-[12px] font-semibold text-[#111827] uppercase tracking-wider">
                            <tr>
                              {!isEmployeeView && <th className="py-3 px-4 font-bold text-slate-500">EMPLOYEE</th>}
                              <th className="py-3 px-4 font-bold text-slate-500">DATE &amp; DAY</th>
                              <th className="py-3 px-4 font-bold text-slate-500">STATUS</th>
                              <th className="py-3 px-4 font-bold text-slate-500">CLOCK IN</th>
                              <th className="py-3 px-4 font-bold text-slate-500">CLOCK OUT</th>
                              <th className="py-3 px-4 font-bold text-slate-500">BREAK TIME</th>
                              <th className="py-3 px-4 font-bold text-slate-500">ACTIVE WORKED</th>
                              <th className="py-3 px-4 font-bold text-slate-500 text-right">PUNCH LOGS</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[#f0f6f2]">
                            {filteredEmployeeDailyRecords
                              .map((rec, recIdx) => {
                              const dateInfo = formatDailyDate(rec.date);
                              const isToday = dateInfo.isToday;
                              const isWorking = isToday && !rec.isCompleted && !rec.isOnBreak && !rec.checkOut && Boolean(rec.checkIn && rec.checkIn !== '-');
                              const isOnBreak = isToday && !rec.isCompleted && Boolean(rec.isOnBreak);
                              const rowKey = `${rec.id || rec.date}-d-${recIdx}`;
                              const isSelected = (selectedRecordKey && selectedRecordKey === rowKey) || (!selectedRecordKey && recIdx === 0);
                              const punchesList = Array.isArray(rec.punches) ? rec.punches : [];

                              return (
                                <tr
                                  key={rowKey}
                                  onClick={() => setSelectedRecordKey(rowKey)}
                                  className={`hover:bg-[#E8F5EC]/30 transition-colors cursor-pointer ${isSelected ? 'bg-[#E8F5EC]/20' : ''
                                    }`}
                                >
                                  {!isEmployeeView && (
                                    <td className="py-3.5 px-4 font-normal text-slate-900">
                                      {rec.employeeName || rec.employeeId}
                                    </td>
                                  )}
                                  <td className="py-3.5 px-4 font-normal text-xs text-[#17251F]">
                                    {dateInfo.formatted}, {dateInfo.dayName}
                                  </td>

                                  <td className="py-3.5 px-4">
                                    <span className="text-xs font-normal text-[#087A50]">
                                      {isWorking ? 'Present' : isOnBreak ? 'On Break' : rec.status || 'Present'}
                                    </span>
                                  </td>

                                  <td className="py-3.5 px-4 font-mono font-normal text-xs text-[#17251F]">
                                    {rec.checkIn && rec.checkIn !== '-' ? rec.checkIn : '-'}
                                  </td>

                                  <td className="py-3.5 px-4 font-mono font-normal text-xs text-slate-700">
                                    {rec.checkOut && rec.checkOut !== '-' ? rec.checkOut : '-'}
                                  </td>

                                  <td className="py-3.5 px-4 font-mono font-normal text-xs text-slate-700">
                                    {getRecordBreakHhMm(rec)}
                                  </td>

                                  <td className="py-3.5 px-4 font-mono font-normal text-xs text-[#087A50]">
                                    {getRecordWorkedHhMm(rec)}
                                  </td>

                                  <td className="py-3.5 px-4 text-right">
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setSelectedRecordKey(rowKey);
                                        setViewingLogDetail({
                                          rec,
                                          punchesList,
                                          isWorking: Boolean(isWorking),
                                          isOnBreak: Boolean(isOnBreak),
                                          dateFormatted: dateInfo.formatted,
                                        });
                                      }}
                                      className="inline-flex items-center justify-center w-8 h-8 rounded-lg border border-[#E2EAE5] bg-white hover:bg-[#E8F7ED] hover:border-[#CFEAD8] text-[#166534] transition-colors cursor-pointer"
                                      title="View Logs"
                                      aria-label="View Logs"
                                    >
                                      <Eye className="w-4 h-4" />
                                    </button>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                      {renderPaginationBar(filteredEmployeeDailyRecords.length)}
                    </>
                  )}
                </>
              ) : (
                (() => {
                  const adminRows: { emp: Employee; rec: AttendanceRecord | null; rowKey: string }[] = isDateRangeMode
                    ? rangeFilteredRecords.map((rec) => {
                        const emp =
                          effectiveEmployees.find(
                            (e) =>
                              e.id === rec.employeeId ||
                              (e.employeeCode && rec.employeeCode === e.employeeCode) ||
                              (`${e.firstName || ''} ${e.lastName || ''}`.trim().toLowerCase() ===
                                String(rec.employeeName || '').trim().toLowerCase())
                          ) ||
                          ({
                            id: rec.employeeId || '',
                            firstName: rec.employeeName || 'Employee',
                            lastName: '',
                            employeeCode: rec.employeeCode || '',
                            departmentName: 'General',
                            avatarUrl: (rec as any).avatarUrl || (rec as any).photoUrl || (rec as any).avatar || '',
                          } as Employee);
                        return { emp, rec, rowKey: `${rec.id || `${emp.id}-${rec.date}`}` };
                      })
                    : visibleEmployees.map((emp) => ({
                        emp,
                        rec: getEmpTodayRecord(emp),
                        rowKey: emp.id,
                      }));

                  return (
                <>
                  {/* VIEW 2: Admin Today's Live Workforce Shift Log */}
                  <div className="md:hidden divide-y divide-slate-100">
                    {isDataLoading || dateLoading ? (
                      <div className="divide-y divide-slate-100">
                        {Array.from({ length: 4 }).map((_, idx) => (
                          <div key={`skel-m-${idx}`} className="p-3.5 space-y-2.5 animate-pulse">
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-2.5">
                                <div className="w-8 h-8 rounded-full bg-slate-200 shrink-0" />
                                <div className="space-y-1">
                                  <div className="w-24 h-3.5 bg-slate-200 rounded" />
                                  <div className="w-16 h-2.5 bg-slate-100 rounded" />
                                </div>
                              </div>
                              <div className="w-16 h-5 bg-slate-100 rounded-full" />
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 bg-slate-50 p-2.5 rounded-xl border border-slate-100">
                              <div className="space-y-1">
                                <div className="w-10 h-2 bg-slate-200 rounded" />
                                <div className="w-20 h-3 bg-slate-200 rounded" />
                              </div>
                              <div className="space-y-1">
                                <div className="w-14 h-2 bg-slate-200 rounded" />
                                <div className="w-16 h-3 bg-slate-200 rounded" />
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    ) : adminRows.length === 0 ? (
                      <div className="p-8 text-center space-y-3">
                        <div className="w-10 h-10 rounded-xl text-slate-400 border border-slate-200 flex items-center justify-center mx-auto">
                          <Search className="w-5 h-5" />
                        </div>
                        <p className="text-xs font-bold text-slate-800">{isDateRangeMode ? 'No attendance records found' : 'No employees found'}</p>
                        <p className="text-[11px] text-slate-400 max-w-xs mx-auto">
                          {isDateRangeMode
                            ? `No attendance records found between ${startDate} and ${endDate}.`
                            : `No staff members match "${attendanceSearch || selectedDept || selectedEmp}". Try resetting your filters.`}
                        </p>
                        {(attendanceSearch || selectedDept !== 'All' || selectedEmp !== 'All') && (
                          <button
                            type="button"
                            onClick={() => {
                              setAttendanceSearch('');
                              setSelectedDept('All');
                              setSelectedEmp('All');
                            }}
                            className="px-3 py-1 rounded-lg text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 transition inline-flex items-center gap-1.5 cursor-pointer shadow-2xs"
                          >
                            <RotateCcw className="w-3 h-3" />
                            <span>Clear Filters</span>
                          </button>
                        )}
                      </div>
                    ) : (
                      adminRows
                        .map(({ emp, rec, rowKey }) => {
                          const isRecToday = !rec?.date || rec.date === getTodayDateString();
                          const isDone = rec && (rec.isCompleted || Boolean(rec.checkOut && rec.checkOut !== '-') || (rec as any).status === 'Completed');
                          const isOnBreak = rec && isRecToday && !isDone && Boolean(rec.isOnBreak);
                          const isWorking = rec && isRecToday && !isDone && !isOnBreak && Boolean(rec.checkIn && rec.checkIn !== '-');

                          const liveSecs = rec ? getLiveActiveSeconds(rec) : 0;
                          const breakSecs = rec ? getLiveBreakSeconds(rec) : 0;
                          const isWfhActive = Boolean(wfhMap[emp.id] || wfhMap[emp.id.toLowerCase()]);
                          const isExpanded = expandedAdminEmpId === rowKey;

                          return (
                            <div
                              key={rowKey}
                              className="p-3.5 space-y-2.5 transition-colors cursor-pointer hover:bg-slate-50/70"
                              onClick={() => {
                                setDetailModalTab('logs');
                                setDetailEmp(emp);
                              }}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <div className="flex items-center gap-2.5 min-w-0">
                                  <div className="w-8 h-8 rounded-full border font-bold text-xs flex items-center justify-center shrink-0 bg-slate-100 border-slate-200 text-slate-700">
                                    {emp.firstName?.[0] || 'E'}
                                  </div>
                                  <div className="min-w-0">
                                    <p className="font-normal text-xs text-slate-900 truncate flex items-center gap-1.5">
                                      <span className="truncate">{emp.firstName} {emp.lastName}</span>
                                      {(emp.id === user?.employeeId || emp.id === user?.id || (Boolean(emp.email) && emp.email === user?.email)) && (
                                        <span className="shrink-0 text-[9px] font-normal px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200">
                                          You
                                        </span>
                                      )}
                                    </p>
                                  </div>
                                </div>

                                <div className="shrink-0 flex items-center gap-2">
                                  {isWorking ? (
                                    <span className="text-[11px] font-semibold text-emerald-700">
                                      Working
                                    </span>
                                  ) : isOnBreak ? (
                                    <span className="text-[11px] font-semibold text-[#b45309]">
                                      On Break
                                    </span>
                                  ) : isDone ? (
                                    <span className="text-[11px] font-semibold text-slate-600">
                                      Completed
                                    </span>
                                  ) : (
                                    <span className="text-[11px] font-medium text-slate-400">
                                      Not Punched
                                    </span>
                                  )}
                                  {!isEmployeeView && rec && isDeletableAttendanceId(rec.id) && (
                                    <>
                                      {canEditAttendanceLog && (
                                        <button
                                          type="button"
                                          title="Edit clock-in/out time"
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            openEditAttendanceModal(rec, `${emp.firstName} ${emp.lastName}`.trim());
                                          }}
                                          className="p-1.5 rounded-lg border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 transition-colors cursor-pointer"
                                        >
                                          <Pencil className="w-3.5 h-3.5" />
                                        </button>
                                      )}
                                      {canDeleteAttendanceLog && (
                                        <button
                                          type="button"
                                          title="Delete clock-in log"
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            requestDeleteAttendanceLog(rec, `${emp.firstName} ${emp.lastName}`.trim());
                                          }}
                                          className="p-1.5 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 transition-colors cursor-pointer"
                                        >
                                          <Trash2 className="w-3.5 h-3.5" />
                                        </button>
                                      )}
                                    </>
                                  )}
                                  <ArrowRight className="w-4 h-4 text-slate-400" />
                                </div>
                              </div>

                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 bg-slate-50 p-2.5 rounded-xl border border-slate-100 text-xs">
                                <div>
                                  <span className="text-[10px] text-slate-400 font-medium block">Punches</span>
                                  <span className="font-semibold text-slate-800 text-[11px]">
                                    {rec?.checkIn || '-'} → {rec?.checkOut || (isWorking ? 'Active' : '-')}
                                  </span>
                                </div>
                                <div>
                                  <span className="text-[10px] text-slate-400 font-medium block">Active Worked</span>
                                  <span className="font-mono font-bold text-emerald-700 text-[11px]">
                                    {rec ? getRecordActiveWorkedDisplay(rec) : '-'}
                                  </span>
                                </div>
                              </div>
                            </div>
                          );
                        }))}
                  </div>

                  <div className="hidden md:block pt-3">
                    <div className="max-h-[540px] overflow-y-auto overflow-x-auto w-full px-4 [scrollbar-width:thin]">
                      <table className="w-full text-left text-[14px] min-w-[780px] border-separate border-spacing-0">
                        <thead className="sticky top-0 z-20 bg-[#E5F5EB] text-[13px] font-semibold text-[#111827]">
                          <tr className="bg-[#E5F5EB]">
                            <th className="py-3.5 px-5 font-semibold rounded-l-xl bg-[#E5F5EB]">Employee Name</th>
                            {isDateRangeMode && <th className="py-3.5 px-4 font-semibold bg-[#E5F5EB]">Date</th>}
                            <th className="py-3.5 px-4 font-semibold bg-[#E5F5EB]">Clock In</th>
                            <th className="py-3.5 px-4 font-semibold bg-[#E5F5EB]">Clock Out</th>
                            <th className="py-3.5 px-4 font-semibold bg-[#E5F5EB]">Total Work Time</th>
                            <th className="py-3.5 px-4 font-semibold bg-[#E5F5EB]">Break</th>
                            <th className="py-3.5 px-4 font-semibold bg-[#E5F5EB]">Type</th>
                            <th className="py-3.5 px-4 font-semibold bg-[#E5F5EB]">Status</th>
                            <th className="py-3.5 px-5 font-semibold text-right rounded-r-xl bg-[#E5F5EB]">Activity Logs</th>
                          </tr>
                        </thead>
                      <tbody className="divide-y divide-[#EEF2F0]">
                        {isDataLoading || dateLoading ? (
                          Array.from({ length: 6 }).map((_, idx) => (
                            <tr key={`skel-d-${idx}`} className="animate-pulse">
                              <td className="py-4 px-5 flex items-center gap-3">
                                <div className="w-9 h-9 rounded-full bg-slate-200 shrink-0" />
                                <div className="space-y-1.5 min-w-0">
                                  <div className="w-28 h-3.5 bg-slate-200 rounded" />
                                  <div className="w-20 h-2.5 bg-slate-100 rounded" />
                                </div>
                              </td>
                              <td className="py-4 px-4">
                                <div className="w-32 h-3.5 bg-slate-100 rounded" />
                              </td>
                              <td className="py-4 px-4">
                                <div className="w-16 h-3.5 bg-slate-100 rounded" />
                              </td>
                              <td className="py-4 px-4">
                                <div className="w-14 h-3.5 bg-slate-100 rounded" />
                              </td>
                              <td className="py-4 px-4">
                                <div className="w-14 h-3.5 bg-slate-100 rounded" />
                              </td>
                              <td className="py-4 px-4">
                                <div className="w-20 h-6 bg-slate-100 rounded-full" />
                              </td>
                              <td className="py-4 px-5 text-right">
                                <div className="w-16 h-7 bg-slate-100 rounded-full ml-auto" />
                              </td>
                            </tr>
                          ))
                        ) : adminRows.length === 0 ? (
                          <tr>
                            <td colSpan={isDateRangeMode ? 9 : 8} className="py-12 text-center">
                              <div className="max-w-sm mx-auto space-y-3">
                                <div className="w-10 h-10 rounded-xl text-slate-400 border border-slate-200 flex items-center justify-center mx-auto">
                                  <Search className="w-5 h-5" />
                                </div>
                                <div>
                                  <h4 className="text-xs font-bold text-slate-800">{isDateRangeMode ? 'No Attendance Records Found' : 'No Employees Found'}</h4>
                                  <p className="text-[11px] text-slate-400 mt-0.5">
                                    {isDateRangeMode
                                      ? `No attendance records found between ${startDate} and ${endDate}.`
                                      : `No staff members match "${attendanceSearch || selectedDept || selectedEmp}".`}
                                  </p>
                                </div>
                                {(attendanceSearch || selectedDept !== 'All' || selectedEmp !== 'All') && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setAttendanceSearch('');
                                      setSelectedDept('All');
                                      setSelectedEmp('All');
                                    }}
                                    className="px-3.5 py-1.5 rounded-lg text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 transition inline-flex items-center gap-1.5 cursor-pointer shadow-2xs"
                                  >
                                    <RotateCcw className="w-3.5 h-3.5" />
                                    <span>Clear Filters</span>
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        ) : (
                          adminRows
                            .map(({ emp, rec, rowKey }) => {
                              const isRecToday = !rec?.date || rec.date === getTodayDateString();
                              const isDone = rec && (rec.isCompleted || Boolean(rec.checkOut && rec.checkOut !== '-') || (rec as any).status === 'Completed');
                              const rawPunches: Array<{ type?: string; punchedAt?: string; time?: string }> = Array.isArray((rec as any)?.punches) ? (rec as any).punches : [];
                              const sortedPunches = [...rawPunches]
                                .map((p) => ({
                                  type: String(p.type || '').toUpperCase(),
                                  ms: p.punchedAt ? new Date(p.punchedAt).getTime() : NaN,
                                }))
                                .filter((p) => Number.isFinite(p.ms))
                                .sort((a, b) => a.ms - b.ms);
                              const lastPunchType = sortedPunches.length > 0 ? sortedPunches[sortedPunches.length - 1].type : '';
                              const isOnBreak = Boolean(rec && isRecToday && !isDone && (rec.isOnBreak || lastPunchType === 'BREAK' || lastPunchType === 'BREAK_START'));
                              const isWorking = Boolean(rec && isRecToday && !isDone && !isOnBreak && (lastPunchType === 'IN' || lastPunchType === 'CLOCK_IN' || lastPunchType === 'RESUME' || lastPunchType === 'BREAK_END' || (rec.checkIn && rec.checkIn !== '-')));
                              const isMissingOut = Boolean(rec && !isRecToday && !isDone && rec.checkIn && rec.checkIn !== '-');

                              let computedWorkMs = 0;
                              let computedBreakMs = 0;
                              if (sortedPunches.length > 0) {
                                let activeStart: number | null = null;
                                let breakStart: number | null = null;
                                for (const p of sortedPunches) {
                                  if (p.type === 'IN' || p.type === 'CLOCK_IN' || p.type === 'RESUME' || p.type === 'BREAK_END') {
                                    if (breakStart !== null) {
                                      computedBreakMs += Math.max(0, p.ms - breakStart);
                                      breakStart = null;
                                    }
                                    if (activeStart === null) activeStart = p.ms;
                                  } else if (p.type === 'BREAK' || p.type === 'BREAK_START') {
                                    if (activeStart !== null) {
                                      computedWorkMs += Math.max(0, p.ms - activeStart);
                                      activeStart = null;
                                    }
                                    if (breakStart === null) breakStart = p.ms;
                                  } else if (p.type === 'OUT' || p.type === 'CLOCK_OUT') {
                                    if (activeStart !== null) {
                                      computedWorkMs += Math.max(0, p.ms - activeStart);
                                      activeStart = null;
                                    }
                                    if (breakStart !== null) {
                                      computedBreakMs += Math.max(0, p.ms - breakStart);
                                      breakStart = null;
                                    }
                                  }
                                }
                                if (isRecToday && !isDone) {
                                  if (activeStart !== null) computedWorkMs += Math.max(0, liveNowMs - activeStart);
                                  if (breakStart !== null) computedBreakMs += Math.max(0, liveNowMs - breakStart);
                                }
                              } else if (rec && isRecToday && !isDone && (rec as any).checkInAt) {
                                const inMs = new Date((rec as any).checkInAt).getTime();
                                if (Number.isFinite(inMs)) {
                                  computedWorkMs = Math.max(0, liveNowMs - inMs);
                                }
                              }

                              const formatCompactHm = (ms: number) => {
                                const totalMins = Math.floor(ms / 60000);
                                const hrs = Math.floor(totalMins / 60);
                                const mins = totalMins % 60;
                                return `${String(hrs).padStart(2, '0')}h ${String(mins).padStart(2, '0')}m`;
                              };

                              const canonicalDurations = rec
                                ? computeRowDurationsFromSnapshot(rec as any, liveNowMs)
                                : null;
                              const canonicalWorkSecs = canonicalDurations ? canonicalDurations.workedSeconds : null;
                              const canonicalBreakSecs = canonicalDurations ? canonicalDurations.breakSeconds : null;

                              const backendWorkTime = rec
                                ? canonicalWorkSecs !== null
                                  ? formatCompactHm(canonicalWorkSecs * 1000)
                                  : (sortedPunches.length > 0 || (isRecToday && !isDone && (rec as any).checkInAt)) && computedWorkMs >= 0
                                    ? formatCompactHm(computedWorkMs)
                                    : (rec as any).durationFormatted ||
                                      (rec.workingHours ? `${rec.workingHours} hrs` : '-')
                                : '-';
                              const backendBreakTime = rec
                                ? canonicalBreakSecs !== null
                                  ? (canonicalBreakSecs > 0 ? formatSecondsToWords(canonicalBreakSecs) : '0s')
                                  : sortedPunches.length > 0
                                    ? (computedBreakMs > 0 ? formatSecondsToWords(Math.floor(computedBreakMs / 1000)) : '0s')
                                    : (rec as any).formattedTotalBreak ||
                                      (rec.breakDurationMinutes ? `${rec.breakDurationMinutes}m` : '0s')
                                : '0s';
                              const isWfhActive = Boolean(wfhMap[emp.id] || wfhMap[emp.id.toLowerCase()]);
                              const isExpanded = expandedAdminEmpId === rowKey;

                              return (
                                <React.Fragment key={rowKey}>
                                  <tr
                                    onClick={() => {
                                      setDetailModalTab('logs');
                                      setDetailEmp(emp);
                                    }}
                                    className="hover:bg-slate-50/70 transition-colors cursor-pointer"
                                  >
                                    <td className="py-4 px-5">
                                      <div className="flex items-center gap-3">
                                        {(() => {
                                          const rowAvatar =
                                            emp.avatarUrl ||
                                            (rec as any)?.avatarUrl ||
                                            (rec as any)?.photoUrl ||
                                            (rec as any)?.user?.photoUrl ||
                                            (rec as any)?.user?.avatarUrl ||
                                            '';
                                          return rowAvatar ? (
                                            <img
                                              src={getSharpAvatarUrl(rowAvatar, 96)}
                                              alt={`${emp.firstName} ${emp.lastName}`}
                                              className="w-9 h-9 rounded-full object-cover border border-slate-200/80 shrink-0"
                                            />
                                          ) : (
                                            <div className="w-9 h-9 rounded-full border font-semibold text-xs flex items-center justify-center shrink-0 bg-emerald-50 border-emerald-200/70 text-emerald-700">
                                              {emp.firstName?.[0] || 'E'}
                                            </div>
                                          );
                                        })()}
                                        <div className="min-w-0">
                                          <p className="font-normal text-[13.5px] text-slate-900 leading-tight flex items-center gap-1.5 truncate">
                                            <span className="truncate">{emp.firstName} {emp.lastName}</span>
                                            {(emp.id === user?.employeeId || emp.id === user?.id || (Boolean(emp.email) && emp.email === user?.email)) && (
                                              <span className="text-[10px] font-normal px-1.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 shrink-0">
                                                You
                                              </span>
                                            )}
                                          </p>
                                        </div>
                                      </div>
                                    </td>
                                    {isDateRangeMode && (
                                      <td className="py-4 px-4 text-[12.5px] font-normal text-slate-700 tabular-nums whitespace-nowrap">
                                        {formatDisplayDate(rec?.date)}
                                      </td>
                                    )}
                                    <td className="py-4 px-4 text-[13px] font-normal text-slate-700 tabular-nums whitespace-nowrap">
                                      {rec?.checkIn && rec.checkIn !== '-' ? rec.checkIn : <span className="text-slate-400">-</span>}
                                    </td>
                                    <td className="py-4 px-4 text-[13px] font-normal text-slate-700 tabular-nums whitespace-nowrap">
                                      {rec?.checkOut && rec.checkOut !== '-' ? rec.checkOut : <span className="text-slate-400">-</span>}
                                    </td>
                                    <td className="py-4 px-4 text-[13px] font-normal text-slate-800 tabular-nums whitespace-nowrap">
                                      <span className={isWorking ? 'text-emerald-700' : 'text-slate-800'}>
                                        {backendWorkTime}
                                      </span>
                                    </td>
                                    <td className="py-4 px-4 text-[13px] font-normal text-slate-600 tabular-nums whitespace-nowrap">
                                      <span className={isOnBreak ? 'text-amber-700 font-normal' : ''}>
                                        {backendBreakTime}
                                      </span>
                                    </td>
                                    <td className="py-4 px-4 text-[13px] font-normal text-slate-700 whitespace-nowrap">
                                      {isWfhActive ? (
                                        <span className="text-purple-700">Remote</span>
                                      ) : (
                                        <span>Office</span>
                                      )}
                                    </td>
                                    <td className="py-4 px-4 whitespace-nowrap font-medium">
                                      {isWorking ? (
                                        <span className="text-xs font-semibold text-[#15803D]">
                                          Working
                                        </span>
                                      ) : isOnBreak ? (
                                        <span className="text-xs font-semibold text-amber-700">
                                          On Break
                                        </span>
                                      ) : isDone ? (
                                        <span className="text-xs font-semibold text-[#15803D]">
                                          Completed
                                        </span>
                                      ) : isMissingOut ? (
                                        <span className="text-xs font-semibold text-amber-700">
                                          Missing Out
                                        </span>
                                      ) : (
                                        <span className="text-xs font-semibold text-[#DC2626]">
                                          Not Punched
                                        </span>
                                      )}
                                    </td>
                                    <td className="py-4 px-5 text-right whitespace-nowrap">
                                      <div className="inline-flex items-center justify-end gap-2">
                                        {!isEmployeeView && rec && isDeletableAttendanceId(rec.id) && (
                                          <>
                                            {canEditAttendanceLog && (
                                              <button
                                                type="button"
                                                title="Edit clock-in/out time"
                                                onClick={(e) => {
                                                  e.stopPropagation();
                                                  openEditAttendanceModal(rec, `${emp.firstName} ${emp.lastName}`.trim());
                                                }}
                                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-[12px] text-xs font-semibold transition-colors cursor-pointer border border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                                              >
                                                <Pencil className="w-3.5 h-3.5" />
                                                <span>Edit</span>
                                              </button>
                                            )}
                                            {canDeleteAttendanceLog && (
                                              <button
                                                type="button"
                                                title="Delete clock-in log"
                                                onClick={(e) => {
                                                  e.stopPropagation();
                                                  requestDeleteAttendanceLog(rec, `${emp.firstName} ${emp.lastName}`.trim());
                                                }}
                                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-[12px] text-xs font-semibold transition-colors cursor-pointer border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100"
                                              >
                                                <Trash2 className="w-3.5 h-3.5" />
                                                <span>Delete</span>
                                              </button>
                                            )}
                                          </>
                                        )}
                                        <button
                                          type="button"
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            setDetailModalTab('logs');
                                            setDetailEmp(emp);
                                          }}
                                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[12px] text-xs font-semibold transition-colors cursor-pointer border bg-white text-[#111827] border-[#E2EAE5] hover:bg-[#E8F7ED] hover:text-[#166534] hover:border-[#CFEAD8]"
                                        >
                                          <span>Logs</span>
                                          <ArrowRight className="w-3.5 h-3.5" />
                                        </button>
                                      </div>
                                    </td>
                                  </tr>
                                </React.Fragment>
                              );
                            })
                        )}
                      </tbody>
                    </table>
                    </div>
                  </div>
                  {renderPaginationBar(adminRows.length)}
                </>
                  );
                })()
              )}
            </div>
          </div>
      )}

      {/* TAB 1: Attendance Summary (Employee-Wise & Grid View) - strictly disabled for admin */}
      {(resolvedTab as string) === 'summary' && isEmployeeView && (
        <div className="space-y-4 animate-in fade-in">
          {/* Top Header Card */}
          <div className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-2xs space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl text-emerald-700 border border-emerald-200 flex items-center justify-center font-bold">
                  <CalendarIcon className="w-5 h-5 text-emerald-600" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-slate-900 tracking-tight">
                    {isEmployeeView ? "My Monthly Attendance Summary" : "Employee-Wise Attendance Summary"}
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Monthly scorecard, present/late ratios, work hours, and punch records for {selectedMonth} {selectedYear}
                  </p>
                </div>
              </div>

              {/* View Switcher and Actions */}
              <div className="flex items-center gap-2">
                <div className="flex items-center bg-slate-100 p-1 rounded-xl border border-slate-200 text-xs font-semibold">
                  <button
                    type="button"
                    onClick={() => setSummaryViewMode('cards')}
                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg transition-all ${summaryViewMode === 'cards'
                      ? 'bg-white text-emerald-700 font-bold shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                      }`}
                  >
                    <List className="w-3.5 h-3.5" />
                    <span>Employee Scorecard</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setSummaryViewMode('grid')}
                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg transition-all ${summaryViewMode === 'grid'
                      ? 'bg-white text-emerald-700 font-bold shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                      }`}
                  >
                    <LayoutGrid className="w-3.5 h-3.5" />
                    <span>31-Day Calendar Grid</span>
                  </button>
                </div>

                <button
                  type="button"
                  onClick={exportCSV}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 transition shadow-2xs"
                >
                  <Download className="w-3.5 h-3.5 text-slate-500" />
                  <span className="hidden sm:inline">Export CSV</span>
                </button>
              </div>
            </div>

            {/* Quick KPI Strip */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2">
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80">
                <div className="flex items-center gap-2 text-slate-500 text-[11px] font-semibold">
                  <Users className="w-3.5 h-3.5 text-indigo-500" />
                  <span>Total Employees</span>
                </div>
                <div className="text-xl font-semibold tracking-tight text-slate-800 mt-1">
                  {visibleEmployees.length}
                </div>
                <div className="text-[10px] text-slate-400 mt-0.5">Staff on company roster</div>
              </div>

              <div className="p-3 rounded-xl bg-emerald-50/60 border border-emerald-200/70">
                <div className="flex items-center gap-2 text-emerald-700 text-[11px] font-semibold">
                  <Check className="w-3.5 h-3.5 text-emerald-600 stroke-[3]" />
                  <span>Avg Attendance Rate</span>
                </div>
                <div className="text-xl font-semibold tracking-tight text-emerald-800 mt-1">
                  {visibleEmployees.length > 0
                    ? Math.round(
                      visibleEmployees.reduce(
                        (acc, e) => acc + getEmployeeMonthlyMetrics(e).score,
                        0
                      ) / visibleEmployees.length
                    )
                    : 100}
                  %
                </div>
                <div className="text-[10px] text-emerald-600 mt-0.5">Overall company performance</div>
              </div>

              <div className="p-3 rounded-xl bg-blue-50/60 border border-blue-200/70">
                <div className="flex items-center gap-2 text-blue-700 text-[11px] font-semibold">
                  <CalendarDays className="w-3.5 h-3.5 text-blue-600" />
                  <span>Calendar Days</span>
                </div>
                <div className="text-xl font-semibold tracking-tight text-blue-800 mt-1">
                  {daysInMonth.length} Days
                </div>
                <div className="text-[10px] text-blue-600 mt-0.5">Total days in {selectedMonth}</div>
              </div>

              <div className="p-3 rounded-xl bg-purple-50/60 border border-purple-200/70">
                <div className="flex items-center gap-2 text-purple-700 text-[11px] font-semibold">
                  <Plane className="w-3.5 h-3.5 text-purple-600" />
                  <span>Leaves &amp; Absences</span>
                </div>
                <div className="text-xl font-semibold tracking-tight text-purple-800 mt-1">
                  {visibleEmployees.reduce(
                    (acc, e) =>
                      acc +
                      getEmployeeMonthlyMetrics(e).absentDays +
                      getEmployeeMonthlyMetrics(e).onLeaveDays,
                    0
                  )}
                </div>
                <div className="text-[10px] text-purple-600 mt-0.5">Approved leaves &amp; time off</div>
              </div>
            </div>
          </div>

          {/* VIEW 1: Clean Employee-Wise Scorecard (DEFAULT) */}
          {summaryViewMode === 'cards' && (
            <div className="bg-white border border-slate-200/90 rounded-2xl shadow-2xs overflow-hidden">
              <div className="p-4 border-b border-slate-100 flex items-center justify-between">
                <div>
                  <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                    Employee Monthly Scorecard ({selectedMonth} {selectedYear})
                  </h3>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Click &ldquo;View Full Log&rdquo; on any employee to inspect their day-by-day punch timing.
                  </p>
                </div>
                <span className="text-xs font-semibold px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700">
                  {visibleEmployees.length} Employee{visibleEmployees.length !== 1 ? 's' : ''}
                </span>
              </div>

              {isDataLoading ? (
                <div className="p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {Array.from({ length: 6 }).map((_, idx) => (
                    <div key={`skel-sc-${idx}`} className="p-4 rounded-xl border border-slate-100 bg-white space-y-3 animate-pulse">
                      <div className="flex items-center gap-2.5">
                        <div className="w-8 h-8 rounded-full bg-slate-200 shrink-0" />
                        <div className="space-y-1">
                          <div className="w-24 h-3.5 bg-slate-200 rounded" />
                          <div className="w-16 h-2.5 bg-slate-100 rounded" />
                        </div>
                      </div>
                      <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-100">
                        <div className="h-6 bg-slate-100 rounded" />
                        <div className="h-6 bg-slate-100 rounded" />
                        <div className="h-6 bg-slate-100 rounded" />
                      </div>
                    </div>
                  ))}
                </div>
              ) : visibleEmployees.length === 0 ? (
                <div className="py-16 text-center text-slate-500">
                  <div className="w-12 h-12 rounded-2xl text-emerald-600 flex items-center justify-center mx-auto mb-3 border border-emerald-200">
                    <Users className="w-6 h-6" />
                  </div>
                  <h4 className="text-sm font-bold text-slate-800">No Employees in this Workspace Yet</h4>
                  <p className="text-xs text-slate-400 mt-1 max-w-sm mx-auto">
                    Once you add employees using the &ldquo;Add Employee&rdquo; button, their attendance scorecards and monthly logs will appear here.
                  </p>
                </div>
              ) : (
                <>
                  {/* Mobile Scorecard Cards (Visible on < md) */}
                  <div className="md:hidden divide-y divide-slate-100">
                    {visibleEmployees.map((emp) => {
                      const metrics = getEmployeeMonthlyMetrics(emp);
                      const todayRec = getEmpTodayRecord(emp);
                      const isWorkingNow = todayRec && !todayRec.isCompleted && !todayRec.isOnBreak;
                      const isDoneToday = todayRec && todayRec.isCompleted;

                      return (
                        <div
                          key={emp.id}
                          className="p-4 space-y-3 hover:bg-slate-50/70 transition-colors cursor-pointer"
                          onClick={() => setDetailEmp(emp)}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2.5 min-w-0">
                              <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-emerald-600 to-teal-700 text-white font-bold text-xs flex items-center justify-center shrink-0 shadow-2xs overflow-hidden">
                                {emp.avatarUrl ? (
                                  <img
                                    src={getSharpAvatarUrl(emp.avatarUrl, 96)}
                                    alt={emp.firstName}
                                    onError={(e) => {
                                      e.currentTarget.style.display = 'none';
                                    }}
                                    className="w-full h-full object-cover object-top"
                                  />
                                ) : (
                                  <span>
                                    {emp.firstName?.[0] || 'E'}
                                    {emp.lastName?.[0] || ''}
                                  </span>
                                )}
                              </div>
                              <div className="min-w-0">
                                <p className="font-bold text-xs text-slate-900 truncate flex items-center gap-1.5">
                                  <span className="truncate">{emp.firstName} {emp.lastName}</span>
                                  {(emp.id === user?.employeeId || emp.id === user?.id || (Boolean(emp.email) && emp.email === user?.email)) && (
                                    <span className="shrink-0 text-[9px] font-bold px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200">
                                      You
                                    </span>
                                  )}
                                </p>
                                <p className="text-[10px] text-slate-400 font-mono">
                                  {emp.employeeCode || emp.id} • {emp.departmentName || 'Staff'}
                                </p>
                              </div>
                            </div>

                            {/* Attendance Score Badge */}
                            <span className={`px-2 py-0.5 rounded-full text-[11px] font-black shrink-0 ${metrics.score >= 90
                              ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                              : metrics.score >= 75
                                ? 'bg-amber-50 text-amber-800 border border-amber-200'
                                : 'bg-rose-50 text-rose-800 border border-rose-200'
                              }`}>
                              {metrics.score}% Score
                            </span>
                          </div>

                          {/* 3-Column Micro Metrics Grid */}
                          <div className="grid grid-cols-3 gap-2 bg-slate-50 p-2.5 rounded-xl border border-slate-100 text-center">
                            <div>
                              <span className="text-[10px] text-slate-400 font-medium block">Present</span>
                              <span className="font-bold text-emerald-700 text-xs">{metrics.presentDays} Days</span>
                            </div>
                            <div>
                              <span className="text-[10px] text-slate-400 font-medium block">Half Day</span>
                              <span className={`font-bold text-xs ${metrics.halfDays > 0 ? 'text-amber-700' : 'text-slate-400'}`}>
                                {metrics.halfDays}
                              </span>
                            </div>
                            <div>
                              <span className="text-[10px] text-slate-400 font-medium block">Leaves/Off</span>
                              <span className={`font-bold text-xs ${metrics.onLeaveDays + metrics.absentDays > 0 ? 'text-purple-700' : 'text-slate-400'}`}>
                                {metrics.onLeaveDays + metrics.absentDays}
                              </span>
                            </div>
                          </div>

                          {/* Progress Bar & Logged Hours */}
                          <div className="space-y-1">
                            <div className="flex items-center justify-between text-[10px] text-slate-500 font-medium">
                              <span>Total Hours: <strong className="text-slate-800">{metrics.totalHours} hrs</strong> (~{metrics.avgDailyHours} h/d)</span>
                              <span className="font-semibold text-emerald-700 inline-flex items-center gap-1">
                                {isWorkingNow ? <><span className="w-2 h-2 rounded-full bg-emerald-500 inline-block" /> Currently Working</> : isDoneToday ? 'Shift Done' : 'Not Punched Today'}
                              </span>
                            </div>
                            <div className="w-full h-1.5 rounded-full bg-slate-100 overflow-hidden">
                              <div
                                className={`h-full rounded-full transition-all ${metrics.score >= 90
                                  ? 'bg-emerald-500'
                                  : metrics.score >= 75
                                    ? 'bg-amber-500'
                                    : 'bg-rose-500'
                                  }`}
                                style={{ width: `${metrics.score}%` }}
                              />
                            </div>
                          </div>

                          {/* Tap Action */}
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setDetailEmp(emp);
                            }}
                            className="w-full py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 text-xs font-bold transition flex items-center justify-center gap-1.5 cursor-pointer"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span>View Full Monthly Log</span>
                          </button>
                        </div>
                      );
                    })}
                  </div>

                  {/* Desktop Scorecard Table (Visible on >= md) */}
                  <div className="hidden md:block overflow-x-auto [scrollbar-width:thin]">
                    <table className="w-full min-w-[760px] text-left text-xs border-collapse">
                      <thead>
                        <tr className="bg-slate-50/80 border-b border-slate-100 text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                          <th className="py-3 px-4">Employee</th>
                          <th className="py-3 px-3">Present Days</th>
                          <th className="py-3 px-3">Half Days</th>
                          <th className="py-3 px-3">Leaves / Off</th>
                          <th className="py-3 px-4">Attendance Score</th>
                          <th className="py-3 px-3">Hours Logged</th>
                          <th className="py-3 px-3">Today&apos;s Live Status</th>
                          <th className="py-3 px-4 text-right">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {isDataLoading ? (
                          Array.from({ length: 6 }).map((_, idx) => (
                            <tr key={`skel-d-${idx}`} className="animate-pulse">
                              <td className="py-3 px-4 flex items-center gap-2.5">
                                <div className="w-7 h-7 rounded-full bg-slate-200 shrink-0" />
                                <div className="space-y-1 min-w-0">
                                  <div className="w-28 h-3.5 bg-slate-200 rounded" />
                                  <div className="w-16 h-2.5 bg-slate-100 rounded" />
                                </div>
                              </td>
                              <td className="py-3 px-4">
                                <div className="w-20 h-3.5 bg-slate-100 rounded" />
                              </td>
                              <td className="py-3 px-4">
                                <div className="w-12 h-3.5 bg-slate-100 rounded" />
                              </td>
                              <td className="py-3 px-4">
                                <div className="w-12 h-3.5 bg-slate-100 rounded" />
                              </td>
                              <td className="py-3 px-4">
                                <div className="w-16 h-3.5 bg-slate-100 rounded" />
                              </td>
                              <td className="py-3 px-4">
                                <div className="w-12 h-3.5 bg-slate-100 rounded" />
                              </td>
                              <td className="py-3 px-4">
                                <div className="w-16 h-5 bg-slate-100 rounded-full" />
                              </td>
                              <td className="py-3 px-4 text-right">
                                <div className="w-14 h-6 bg-slate-100 rounded-lg ml-auto" />
                              </td>
                            </tr>
                          ))
                        ) : visibleEmployees.length === 0 ? (
                          <tr>
                            <td colSpan={7} className="py-12 text-center">
                              <div className="max-w-sm mx-auto space-y-3">
                                <div className="w-10 h-10 rounded-xl text-slate-400 border border-slate-200 flex items-center justify-center mx-auto">
                                  <Search className="w-5 h-5" />
                                </div>
                                <div>
                                  <h4 className="text-xs font-bold text-slate-800">No Employees Found</h4>
                                  <p className="text-[11px] text-slate-400 mt-0.5">
                                    No staff members match &quot;{attendanceSearch || selectedDept || selectedEmp}&quot;.
                                  </p>
                                </div>
                                {(attendanceSearch || selectedDept !== 'All' || selectedEmp !== 'All') && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setAttendanceSearch('');
                                      setSelectedDept('All');
                                      setSelectedEmp('All');
                                    }}
                                    className="px-3.5 py-1.5 rounded-lg text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 transition inline-flex items-center gap-1.5 cursor-pointer shadow-2xs"
                                  >
                                    <RotateCcw className="w-3.5 h-3.5" />
                                    <span>Clear Filters</span>
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        ) : (
                          visibleEmployees
                            .map((emp) => {
                              const metrics = getEmployeeMonthlyMetrics(emp);
                              const todayRec = getEmpTodayRecord(emp);
                              const isWorkingNow = todayRec && !todayRec.isCompleted && !todayRec.isOnBreak;
                              const isDoneToday = todayRec && todayRec.isCompleted;

                              return (
                                <tr
                                  key={emp.id}
                                  className="hover:bg-slate-50/70 transition-colors group cursor-pointer"
                                  onClick={() => setDetailEmp(emp)}
                                >
                                  {/* 1. Employee Info */}
                                  <td className="py-3 px-4">
                                    <div className="flex items-center gap-3">
                                      <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-emerald-600 to-teal-700 text-white font-bold text-xs flex items-center justify-center shrink-0 shadow-2xs overflow-hidden">
                                        {emp.avatarUrl ? (
                                          <img
                                            src={getSharpAvatarUrl(emp.avatarUrl, 96)}
                                            alt={emp.firstName}
                                            onError={(e) => {
                                              e.currentTarget.style.display = 'none';
                                            }}
                                            className="w-full h-full object-cover object-top"
                                          />
                                        ) : (
                                          <span>
                                            {emp.firstName?.[0] || 'E'}
                                            {emp.lastName?.[0] || ''}
                                          </span>
                                        )}
                                      </div>
                                      <div>
                                        <div className="font-bold text-slate-900 group-hover:text-emerald-700 transition-colors flex items-center gap-1.5">
                                          <span>{emp.firstName} {emp.lastName}</span>
                                          {(emp.id === user?.employeeId || emp.id === user?.id || (Boolean(emp.email) && emp.email === user?.email)) && (
                                            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200">
                                              You
                                            </span>
                                          )}
                                        </div>
                                        <div className="flex items-center gap-1.5 text-[11px] text-slate-500 mt-0.5">
                                          <span className="font-mono text-emerald-800 font-semibold bg-emerald-50 px-1 py-0.2 rounded border border-emerald-200/60">
                                            {emp.employeeCode || emp.id}
                                          </span>
                                          <span>•</span>
                                          <span className="truncate max-w-[120px]">{emp.departmentName || 'Engineering'}</span>
                                        </div>
                                      </div>
                                    </div>
                                  </td>

                                  {/* 2. Present Days */}
                                  <td className="py-3 px-3">
                                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                                      <Check className="w-3.5 h-3.5 stroke-[3]" />
                                      <span>{metrics.presentDays} Days</span>
                                    </span>
                                  </td>

                                  {/* 3. Half Days */}
                                  <td className="py-3 px-3">
                                    {metrics.halfDays > 0 ? (
                                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold bg-amber-50 text-amber-700 border border-amber-200">
                                        <Clock className="w-3.5 h-3.5" />
                                        <span>{metrics.halfDays} Days</span>
                                      </span>
                                    ) : (
                                      <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium bg-slate-50 text-slate-400">
                                        0 Days
                                      </span>
                                    )}
                                  </td>

                                  {/* 4. Leaves & Off */}
                                  <td className="py-3 px-3">
                                    {metrics.onLeaveDays > 0 || metrics.absentDays > 0 ? (
                                      <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold bg-purple-50 text-purple-700 border border-purple-200">
                                        <Plane className="w-3 h-3" />
                                        <span>{metrics.onLeaveDays + metrics.absentDays} Off</span>
                                      </span>
                                    ) : (
                                      <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium bg-slate-50 text-slate-400">
                                        0 Leave
                                      </span>
                                    )}
                                  </td>

                                  {/* 5. Attendance Score */}
                                  <td className="py-3 px-4">
                                    <div className="w-32">
                                      <div className="flex items-center justify-between text-[11px] font-bold mb-1">
                                        <span className={metrics.score >= 90 ? 'text-emerald-700' : metrics.score >= 75 ? 'text-amber-700' : 'text-rose-700'}>
                                          {metrics.score}%
                                        </span>
                                        <span className="text-[10px] text-slate-400 font-normal">
                                          {metrics.score >= 90 ? 'Excellent' : metrics.score >= 75 ? 'Good' : 'Needs Review'}
                                        </span>
                                      </div>
                                      <div className="w-full h-2 rounded-full bg-slate-100 overflow-hidden">
                                        <div
                                          className={`h-full rounded-full transition-all ${metrics.score >= 90
                                            ? 'bg-emerald-500'
                                            : metrics.score >= 75
                                              ? 'bg-amber-500'
                                              : 'bg-rose-500'
                                            }`}
                                          style={{ width: `${metrics.score}%` }}
                                        />
                                      </div>
                                    </div>
                                  </td>

                                  {/* 6. Hours Logged */}
                                  <td className="py-3 px-3">
                                    <div className="font-semibold text-slate-800">
                                      {metrics.totalHours} hrs
                                    </div>
                                    <div className="text-[10px] text-slate-400">
                                      ~{metrics.avgDailyHours} h/day
                                    </div>
                                  </td>

                                  {/* 7. Today's Live Status */}
                                  <td className="py-3 px-3">
                                    {isWorkingNow ? (
                                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-800 animate-pulse">
                                        <span className="w-2 h-2 rounded-full bg-emerald-600" />
                                        Working ({todayRec?.checkIn})
                                      </span>
                                    ) : isDoneToday ? (
                                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-blue-50 text-blue-700 border border-blue-200">
                                        <Check className="w-3 h-3" />
                                        Punched Out
                                      </span>
                                    ) : (
                                      <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium bg-slate-100 text-slate-500">
                                        Not Punched
                                      </span>
                                    )}
                                  </td>

                                  {/* 8. Action Button */}
                                  <td className="py-3 px-4 text-right" onClick={(e) => e.stopPropagation()}>
                                    <button
                                      type="button"
                                      onClick={() => setDetailEmp(emp)}
                                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-semibold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200/80 transition cursor-pointer"
                                    >
                                      <Eye className="w-3.5 h-3.5" />
                                      <span>View Log</span>
                                    </button>
                                  </td>
                                </tr>
                              );
                            }))}
                      </tbody>
                    </table>
                  </div>
                  {renderPaginationBar(visibleEmployees.length)}
                </>
              )}
            </div>
          )}

          {/* VIEW 2: 31-Day Calendar Grid View (With Improved Visuals) */}
          {summaryViewMode === 'grid' && (
            <div className="bg-white border border-slate-200/90 rounded-2xl p-4 shadow-2xs space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-3 border-b border-slate-100 gap-2">
                <div className="flex items-center gap-2">
                  <div className="p-1.5 rounded-lg bg-indigo-50 text-indigo-600 shrink-0">
                    <CalendarIcon className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">
                      31-Day Calendar Matrix ({selectedMonth} {selectedYear})
                    </h3>
                    <p className="text-[11px] text-slate-500">
                      Horizontal timeline of daily punch records across all team members.
                    </p>
                  </div>
                </div>

                {/* Status Legend Row (Visible on ALL devices) */}
                <div className="flex flex-wrap items-center gap-2 sm:gap-3 text-[10px] sm:text-[11px] font-semibold text-slate-600 pt-1 sm:pt-0">
                  <div className="flex items-center gap-1">
                    <Star className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-indigo-500 fill-indigo-500 shrink-0" />
                    <span>Holiday</span>
                  </div>
                  <div className="flex items-center gap-1">
                    <CalendarIcon className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-rose-500 shrink-0" />
                    <span>Day Off</span>
                  </div>
                  <div className="flex items-center gap-1">
                    <Check className="w-3.5 h-3.5 text-emerald-600 stroke-[3] shrink-0" />
                    <span>Present</span>
                  </div>
                  <div className="flex items-center gap-1">
                    <span className="w-3.5 h-3.5 rounded-full bg-amber-500 text-white text-[9px] font-black flex items-center justify-center shrink-0">!</span>
                    <span>Late</span>
                  </div>
                  <div className="flex items-center gap-1">
                    <X className="w-3.5 h-3.5 text-slate-500 stroke-[3] shrink-0" />
                    <span>Absent</span>
                  </div>
                  <div className="flex items-center gap-1">
                    <Plane className="w-3.5 h-3.5 text-purple-600 shrink-0" />
                    <span>On Leave</span>
                  </div>
                </div>
              </div>

              {/* Mobile Swipe Hint */}
              <div className="flex items-center gap-1.5 text-[11px] text-slate-500 font-medium sm:hidden px-1">
                <ArrowRight className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                <span>Swipe horizontally to view days 1 to 31</span>
              </div>

              {/* Matrix Table */}
              <div className="overflow-x-auto border border-slate-100 rounded-xl [scrollbar-width:thin] pb-3">
                <table className="w-full text-center border-collapse">
                  <thead>
                    <tr className="text-[10px] font-bold text-slate-500 uppercase tracking-wider bg-slate-50">
                      <th className="py-2.5 px-4 text-left font-bold text-slate-700 sticky left-0 bg-slate-50 z-10 w-48 border-r border-slate-200">
                        EMPLOYEE
                      </th>
                      {daysInMonth.map(({ day, dayName }) => (
                        <th key={day} className="py-2 px-1.5 min-w-8 border-r border-slate-100 last:border-0">
                          <div className="font-bold text-slate-800">{day}</div>
                          <div className="text-[9px] text-slate-400 font-semibold">{dayName}</div>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs">
                    {visibleEmployees.map((emp) => {
                      return (
                        <tr key={emp.id} className="hover:bg-slate-50/60 transition-colors">
                          <td className="py-3 px-4 text-left sticky left-0 bg-white z-10 font-bold text-slate-900 border-r border-slate-200 flex items-center gap-2">
                            <div className="w-7 h-7 rounded-lg border border-emerald-200 text-emerald-800 font-bold text-[10px] flex items-center justify-center shrink-0">
                              {emp.firstName?.[0] || 'E'}
                              {emp.lastName?.[0] || ''}
                            </div>
                            <span className="truncate max-w-[140px]">
                              {emp.firstName} {emp.lastName}
                            </span>
                            {(emp.id === user?.employeeId || emp.id === user?.id || (Boolean(emp.email) && emp.email === user?.email)) && (
                              <span className="ml-1.5 text-[9px] font-bold px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200">
                                You
                              </span>
                            )}
                          </td>

                          {daysInMonth.map(({ day }) => {
                            const dayStr = String(day).padStart(2, '0');
                            const monthStr = String(currentMonthIdx + 1).padStart(2, '0');
                            const dateStr = `${currentYearNum}-${monthStr}-${dayStr}`;
                            const record = isEmployeeView
                              ? monthlyRecords.find((r) => r.date === dateStr && isMyAttendanceRecord(r)) ||
                              records.find((r) => r.date === dateStr && isMyAttendanceRecord(r)) ||
                              liveRecords.find((r) => r.date === dateStr && isMyAttendanceRecord(r))
                              : monthlyRecords.find((r) => r.employeeId === emp.id && r.date === dateStr) ||
                              records.find((r) => r.employeeId === emp.id && r.date === dateStr) ||
                              liveRecords.find((r) => r.employeeId === emp.id && r.date === dateStr);

                            let icon = <span className="text-slate-300">-</span>;

                            if (record) {
                              const st = String(record.status).toLowerCase();
                              if (st === 'present') {
                                icon = <Check className="w-3.5 h-3.5 text-emerald-600 mx-auto stroke-[2.5]" />;
                              } else if (st === 'late') {
                                icon = (
                                  <span className="w-3.5 h-3.5 rounded-full bg-amber-500 text-white text-[9px] font-black mx-auto flex items-center justify-center">
                                    !
                                  </span>
                                );
                              } else if (st === 'absent') {
                                icon = <X className="w-3.5 h-3.5 text-slate-500 mx-auto stroke-[2.5]" />;
                              }
                            } else if (day === 2 || day === 20 || day === 21) {
                              icon = <Star className="w-3.5 h-3.5 text-indigo-500 fill-indigo-500 mx-auto" />;
                            } else if (day % 7 === 3 || day % 7 === 4) {
                              icon = <CalendarIcon className="w-3 h-3 text-rose-300 mx-auto" />;
                            }

                            return (
                              <td key={day} className="py-2 px-1 text-center align-middle border-r border-slate-100 last:border-0">
                                {icon}
                              </td>
                            );
                          })}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}
        </>
      )}

      {/* PUNCH LOGS DEDICATED PAGE */}
      {viewingLogDetail && !detailEmp && (
        <div className="flex-1 flex flex-col bg-white animate-in fade-in duration-200">
          <div className="px-4 sm:px-6 py-3 border-b border-[#E2EAE5] bg-[#F8FBF9] flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => setViewingLogDetail(null)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#dce6e0] bg-white hover:bg-[#eef6f1] text-xs font-semibold text-[#1b4332] transition cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
              <span>Back to Attendance</span>
            </button>
            {!isEmployeeView && isDeletableAttendanceId(viewingLogDetail.rec?.id) && (canEditAttendanceLog || canDeleteAttendanceLog) && (
              <div className="inline-flex items-center gap-2">
                {canEditAttendanceLog && (
                  <button
                    type="button"
                    onClick={() =>
                      openEditAttendanceModal(
                        viewingLogDetail.rec,
                        viewingLogDetail.rec.employeeName || viewingLogDetail.dateFormatted
                      )
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-xs font-bold text-emerald-700 transition cursor-pointer"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    <span>Edit Time</span>
                  </button>
                )}
                {canDeleteAttendanceLog && (
                  <button
                    type="button"
                    onClick={() => requestDeleteAttendanceLog(viewingLogDetail.rec, viewingLogDetail.dateFormatted)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-xs font-bold text-rose-700 transition cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Delete Log</span>
                  </button>
                )}
              </div>
            )}
          </div>
          <div className="p-4 sm:p-6">
            {renderPunchTimeline(
              viewingLogDetail.punchesList,
              viewingLogDetail.rec,
              viewingLogDetail.isWorking,
              viewingLogDetail.isOnBreak,
              viewingLogDetail.dateFormatted
            )}
          </div>
        </div>
      )}

          {/* EMPLOYEE DETAILED LOG PAGE */}
          {detailEmp && (() => {
            const m = getEmployeeMonthlyMetrics(detailEmp);
            const monthStr = String(currentMonthIdx + 1).padStart(2, '0');
            const todayStr = getTodayDateString();

            return (
              <div className="flex-1 flex flex-col bg-white animate-in fade-in duration-200">
                <div className="px-4 sm:px-6 py-3 border-b border-[#E2EAE5] bg-[#F8FBF9] flex items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => setDetailEmp(null)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#dce6e0] bg-white hover:bg-[#eef6f1] text-xs font-semibold text-[#1b4332] transition cursor-pointer"
                  >
                    <ChevronLeft className="w-4 h-4" />
                    <span>Back to Attendance</span>
                  </button>
                </div>

                <div className="w-full p-4 sm:p-6 space-y-5 flex flex-col">
                  {/* Page Header */}
                  <div className="flex items-start justify-between pb-3 border-b border-slate-100">
                    <div className="flex items-center gap-3">
                      <div className="relative w-12 h-12 rounded-2xl text-emerald-700 font-bold text-sm flex items-center justify-center border border-emerald-200 shrink-0">
                        {detailEmp.avatarUrl ? (
                          <img
                            src={getSharpAvatarUrl(detailEmp.avatarUrl, 128)}
                            alt={detailEmp.firstName}
                            onError={(e) => {
                              e.currentTarget.style.display = 'none';
                            }}
                            className="w-full h-full object-cover object-top rounded-2xl"
                          />
                        ) : (
                          <span>{detailEmp.firstName?.[0]}{detailEmp.lastName?.[0]}</span>
                        )}
                        <span className="absolute -bottom-0.5 -right-0.5 w-3.5 h-3.5 rounded-full bg-emerald-500 border-2 border-white" />
                      </div>
                      <div>
                        <div className="flex items-center gap-2">
                          <h3 className="text-base font-bold text-slate-900">
                            {detailEmp.firstName} {detailEmp.lastName}
                          </h3>
                          <span className="font-mono text-[11px] px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-800 font-bold border border-emerald-200">
                            {detailEmp.employeeCode || detailEmp.id}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500 mt-0.5">
                          <span>{detailEmp.departmentName || 'General Staff'}</span>
                          <span>•</span>
                          <span>{detailEmp.designationTitle || 'Employee'}</span>
                          <span>•</span>
                          <span className="text-slate-400">{detailEmp.shift || 'General Shift (9 AM - 6 PM)'}</span>
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => fetchEmpWorkStatus(detailEmp)}
                        disabled={detailEmpLoading}
                        className="p-1.5 rounded-xl hover:bg-slate-100 text-slate-400 hover:text-emerald-600 transition cursor-pointer disabled:opacity-50"
                        title="Refresh live punch status from /api/attendance/work/status"
                      >
                        <RotateCcw className={`w-4 h-4 ${detailEmpLoading ? 'animate-spin' : ''}`} />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDetailEmp(null)}
                        className="p-1.5 rounded-xl hover:bg-slate-100 text-slate-400 hover:text-slate-600 transition cursor-pointer"
                        title="Close"
                      >
                        <X className="w-5 h-5" />
                      </button>
                    </div>
                  </div>

                  {/* Real Metrics KPI Strip */}
                  {(() => {
                    const todaySummary = detailEmpStatusData?.todaySummary;
                    const basePresent = m.presentDays + m.halfDays * 0.5;
                    const presentCount = todaySummary?.totalSessionsToday && todaySummary.totalSessionsToday > 0
                      ? Math.max(1, basePresent)
                      : basePresent;
                    const totalWorkMins = Math.round(Number(m.totalHours || 0) * 60);
                    const totalWorkHrsStr =
                      totalWorkMins > 0
                        ? `${Math.floor(totalWorkMins / 60)}h ${String(totalWorkMins % 60).padStart(2, '0')}m`
                        : todaySummary?.totalDurationFormatted || '0h 00m';
                    const formatMins = (mins: number) => {
                      const mVal = Math.max(0, Math.round(mins));
                      if (mVal >= 60) return `${Math.floor(mVal / 60)}h ${String(mVal % 60).padStart(2, '0')}m`;
                      return `${mVal}m`;
                    };
                    const getBreakDetails = (rec: any) => {
                      const punches = Array.isArray(rec?.punches)
                        ? [...rec.punches].sort((a, b) => new Date(a.punchedAt).getTime() - new Date(b.punchedAt).getTime())
                        : [];
                      const sessions: Array<{ start: string; end: string | null; minutes: number; active: boolean }> = [];
                      let openStart: Date | null = null;
                      const fmtTime = (d: Date) => d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true });
                      for (const p of punches) {
                        const t = String(p?.type || '').toUpperCase();
                        const at = p?.punchedAt ? new Date(p.punchedAt) : null;
                        if (!at || Number.isNaN(at.getTime())) continue;
                        if (t === 'BREAK_START' || t === 'BREAK') {
                          openStart = at;
                        } else if ((t === 'BREAK_END' || t === 'OUT') && openStart) {
                          const mins = Math.max(0, Math.round((at.getTime() - openStart.getTime()) / 60000));
                          sessions.push({
                            start: fmtTime(openStart),
                            end: t === 'BREAK_END' ? fmtTime(at) : null,
                            minutes: mins,
                            active: false,
                          });
                          openStart = null;
                        }
                      }
                      if (openStart) {
                        const mins = Math.max(0, Math.round((Date.now() - openStart.getTime()) / 60000));
                        sessions.push({ start: fmtTime(openStart), end: null, minutes: mins, active: true });
                      }
                      const punchMins = sessions.reduce((acc, s) => acc + s.minutes, 0);
                      const totalMinutes = Math.max(Number(rec?.breakDurationMinutes || 0), punchMins);
                      return { sessions, count: sessions.length, totalMinutes };
                    };
                    const breakTotals = m.allRecords.reduce(
                      (acc, r) => {
                        const d = getBreakDetails(r);
                        return { minutes: acc.minutes + d.totalMinutes, count: acc.count + d.count };
                      },
                      { minutes: 0, count: 0 },
                    );
                    const totalBreakStr =
                      breakTotals.minutes > 0 || breakTotals.count > 0
                        ? formatMins(breakTotals.minutes)
                        : todaySummary?.totalBreakFormatted || detailEmpStatusData?.formattedTotalBreak || '0m';
                    const avgHrsStr = Number(m.avgDailyHours) > 0 ? `${m.avgDailyHours} h/day` : (todaySummary?.totalDurationFormatted ? `${todaySummary.totalDurationFormatted}/day` : '0.0 h/day');

                    return (
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
                        <div className="p-2.5 rounded-xl bg-emerald-50/70 border border-emerald-200/80">
                          <div className="text-[10px] font-semibold text-emerald-700 uppercase tracking-wider">Present Days</div>
                          <div className="text-lg font-semibold tracking-tight text-emerald-800 mt-0.5">{presentCount} {presentCount === 1 ? 'Day' : 'Days'}</div>
                        </div>
                        <div className="p-2.5 rounded-xl bg-amber-50/70 border border-amber-200/80">
                          <div className="text-[10px] font-semibold text-amber-700 uppercase tracking-wider">Total Break Taken</div>
                          <div className="text-lg font-semibold tracking-tight text-amber-800 mt-0.5">
                            {totalBreakStr}
                            {breakTotals.count > 0 && (
                              <span className="ml-1.5 text-xs font-semibold text-amber-700/90">
                                ({breakTotals.count} {breakTotals.count === 1 ? 'time' : 'times'})
                              </span>
                            )}
                          </div>
                        </div>
                        <div className="p-2.5 rounded-xl bg-indigo-50/70 border border-indigo-200/80">
                          <div className="text-[10px] font-semibold text-indigo-700 uppercase tracking-wider">Total Work Hours</div>
                          <div className="text-lg font-semibold tracking-tight text-indigo-800 mt-0.5">{totalWorkHrsStr}</div>
                        </div>
                        <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                          <div className="text-[10px] font-semibold text-slate-500 uppercase tracking-wider">Daily Average</div>
                          <div className="text-lg font-semibold tracking-tight text-slate-800 mt-0.5">{avgHrsStr}</div>
                        </div>
                      </div>
                    );
                  })()}

                  {/* Real-time Status Banner from /api/attendance/work/status */}
                  {detailEmpStatusData && (
                    <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200 text-xs flex flex-wrap items-center justify-between gap-2.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold ${detailEmpStatusData.isOnBreak || detailEmpStatusData.activeSession?.status === 'ON_BREAK'
                          ? 'bg-amber-100 text-amber-900 border border-amber-300'
                          : detailEmpStatusData.hasActiveSession || detailEmpStatusData.activeSession?.status === 'ACTIVE'
                            ? 'bg-emerald-100 text-emerald-900 border border-emerald-300'
                            : 'bg-slate-200/80 text-slate-700'
                          }`}>
                          <span className={`w-2 h-2 rounded-full ${detailEmpStatusData.isOnBreak || detailEmpStatusData.activeSession?.status === 'ON_BREAK'
                            ? 'bg-amber-500 animate-pulse'
                            : detailEmpStatusData.hasActiveSession || detailEmpStatusData.activeSession?.status === 'ACTIVE'
                              ? 'bg-emerald-500 animate-pulse'
                              : 'bg-slate-400'
                            }`} />
                          {detailEmpStatusData.isOnBreak || detailEmpStatusData.activeSession?.status === 'ON_BREAK'
                            ? <span className="inline-flex items-center gap-1"><Coffee className="w-3 h-3" /> Currently on Break</span>
                            : detailEmpStatusData.hasActiveSession || detailEmpStatusData.activeSession?.status === 'ACTIVE'
                              ? 'Live Shift Active'
                              : 'Shift Completed'}
                        </span>

                        {detailEmpStatusData.currentBreak && (
                          <span className="text-amber-800 font-semibold text-[11px]">
                            Break Elapsed: <strong>{detailEmpStatusData.currentBreak.formattedElapsed}</strong>
                          </span>
                        )}

                        {detailEmpStatusData.activeSession && (
                          <span className="text-slate-600 text-[11px]">
                            Total Session Time: <strong className="text-slate-900">{detailEmpStatusData.activeSession.formattedTotalAttendance || detailEmpStatusData.activeSession.formattedElapsed || '-'}</strong>
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-2 text-[11px] text-slate-500">
                        {(detailEmpStatusData.assignedOffice || detailEmpStatusData.activeSession?.officeLocationName) && (
                          <span className="flex items-center gap-1 font-semibold text-slate-700">
                            <MapPin className="w-3.5 h-3.5 text-emerald-600" />
                            {detailEmpStatusData.assignedOffice?.name || detailEmpStatusData.activeSession?.officeLocationName}
                          </span>
                        )}
                        {detailEmpStatusData.todaySummary?.totalSessionsToday !== undefined && (
                          <span className="px-2 py-0.5 rounded-md bg-white border border-slate-200 font-bold text-slate-800">
                            {detailEmpStatusData.todaySummary.totalSessionsToday} Sessions Today
                          </span>
                        )}
                      </div>
                    </div>
                  )}

                  {/* View Tabs inside Modal */}
                  <div className="flex items-center gap-2 border-b border-slate-100 pb-2">
                    <button
                      type="button"
                      onClick={() => setDetailModalTab('logs')}
                      className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition flex items-center gap-1.5 cursor-pointer ${detailModalTab === 'logs'
                        ? 'bg-emerald-600 text-white shadow-xs'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                        }`}
                    >
                      <Clock className="w-3.5 h-3.5" />
                      <span>Punch Logs & History {detailEmpLoading ? '(Syncing...)' : `(${m.allRecords.length})`}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setDetailModalTab('matrix')}
                      className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition flex items-center gap-1.5 cursor-pointer ${detailModalTab === 'matrix'
                        ? 'bg-emerald-600 text-white shadow-xs'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                        }`}
                    >
                      <CalendarDays className="w-3.5 h-3.5" />
                      <span>Monthly Calendar ({selectedMonth} {currentYearNum})</span>
                    </button>
                  </div>

                  {/* TAB 1: Real Punch Logs & History */}
                  {detailModalTab === 'logs' && (
                    <div className="flex-1 overflow-y-auto border border-slate-100 rounded-2xl [scrollbar-width:thin] min-h-[220px]">
                      {detailEmpLoading ? (
                        <div className="py-14 px-4 text-center">
                          <BouncingDotsLoader size="md" colorClass="bg-[#1b4332]" className="mx-auto mb-2" />
                          <h4 className="text-sm font-bold text-slate-800">Checking Live Attendance Records...</h4>
                          <p className="text-xs text-slate-400 mt-1 max-w-md mx-auto">
                            Querying /api/attendance/work/status for {detailEmp.firstName} {detailEmp.lastName}...
                          </p>
                        </div>
                      ) : m.allRecords.length === 0 ? (
                        <div className="py-14 px-4 text-center">
                          <div className="w-12 h-12 rounded-2xl text-slate-400 border border-slate-200 flex items-center justify-center mx-auto mb-3">
                            <Clock className="w-6 h-6" />
                          </div>
                          <h4 className="text-sm font-bold text-slate-800">No Punch Logs Recorded</h4>
                          <p className="text-xs text-slate-400 mt-1 max-w-md mx-auto">
                            No attendance punch records exist in the database for {detailEmp.firstName} {detailEmp.lastName} yet. Records will automatically appear here once the employee punches in/out.
                          </p>
                        </div>
                      ) : (
                        <table className="w-full text-left text-xs border-collapse">
                          <thead className="bg-slate-50 sticky top-0 z-10 border-b border-slate-100 text-[10px] font-bold text-slate-500 uppercase tracking-wider">
                            <tr>
                              <th className="py-2.5 px-3">Date</th>
                              <th className="py-2.5 px-3">Status</th>
                              <th className="py-2.5 px-3">Punch In</th>
                              <th className="py-2.5 px-3">Punch Out</th>
                              <th className="py-2.5 px-3">Break</th>
                              <th className="py-2.5 px-3">Work Hours</th>
                              <th className="py-2.5 px-3 text-right">Device / Source</th>
                              {(canEditAttendanceLog || canDeleteAttendanceLog) && <th className="py-2.5 px-3 text-right">Action</th>}
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {m.allRecords.map((rec) => {
                              const recDate = new Date(rec.date);
                              const dayLabel = rec.date === todayStr ? 'Today' : recDate.toLocaleDateString('en-US', { weekday: 'short' });
                              const formattedDate = recDate.toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric' });
                              const st = String(rec.status || 'Present').toLowerCase();
                              const isWorkingNow = rec.checkIn && !rec.checkOut && rec.date === todayStr;

                              return (
                                <tr key={rec.id || rec.date} className="hover:bg-slate-50/70 transition-colors">
                                  <td className="py-2.5 px-3 font-normal text-slate-900">
                                    <div>{formattedDate}</div>
                                    <div className="text-[10px] text-slate-400 font-normal">{dayLabel}</div>
                                  </td>
                                  <td className="py-2.5 px-3">
                                    <span
                                      className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-normal ${rec.isOnBreak || st === 'on_break'
                                        ? 'bg-amber-100 text-amber-900 border border-amber-300'
                                        : st === 'late'
                                          ? 'bg-amber-50 text-amber-700 border border-amber-200'
                                          : st === 'half day'
                                            ? 'bg-indigo-50 text-indigo-700 border border-indigo-200'
                                            : st === 'absent'
                                              ? 'bg-rose-50 text-rose-700 border border-rose-200'
                                              : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                        }`}
                                    >
                                      {rec.isOnBreak || st === 'on_break' ? <span className="inline-flex items-center gap-1"><Coffee className="w-3 h-3" /> On Break</span> : (rec.status || 'Present')}
                                    </span>
                                  </td>
                                  <td className="py-2.5 px-3 font-mono font-normal text-slate-800">
                                    {rec.checkIn || (rec.checkInAt ? new Date(rec.checkInAt).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true }) : '-')}
                                  </td>
                                  <td className="py-2.5 px-3 font-mono font-normal text-slate-800">
                                    {rec.isOnBreak ? (
                                      <span className="inline-flex items-center gap-1 text-[11px] font-normal text-amber-700 animate-pulse">
                                        <Pause className="w-2.5 h-2.5" />
                                        Break Active
                                      </span>
                                    ) : isWorkingNow ? (
                                      <span className="inline-flex items-center gap-1 text-[11px] font-normal text-emerald-700 animate-pulse">
                                        <span className="w-2 h-2 rounded-full bg-emerald-500" />
                                        In Progress
                                      </span>
                                    ) : (
                                      rec.checkOut || '-'
                                    )}
                                  </td>
                                  <td className="py-2.5 px-3 text-slate-700 font-mono align-top">
                                    {(() => {
                                      const canonical = computeRowDurationsFromSnapshot(rec as any, liveNowMs);
                                      const punches = Array.isArray((rec as any)?.punches)
                                        ? [...(rec as any).punches].sort((a: any, b: any) => new Date(a.punchedAt).getTime() - new Date(b.punchedAt).getTime())
                                        : [];
                                      const sessions: Array<{ start: string; end: string | null; seconds: number; active: boolean }> = [];
                                      let openStart: Date | null = null;
                                      const fmtTime = (d: Date) => d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true });
                                      for (const p of punches) {
                                        const t = String(p?.type || '').toUpperCase();
                                        const at = p?.punchedAt ? new Date(p.punchedAt) : null;
                                        if (!at || Number.isNaN(at.getTime())) continue;
                                        if (t === 'BREAK_START' || t === 'BREAK') {
                                          openStart = at;
                                        } else if ((t === 'BREAK_END' || t === 'OUT') && openStart) {
                                          const secs = Math.max(0, Math.floor((at.getTime() - openStart.getTime()) / 1000));
                                          sessions.push({
                                            start: fmtTime(openStart),
                                            end: t === 'BREAK_END' ? fmtTime(at) : null,
                                            seconds: secs,
                                            active: false,
                                          });
                                          openStart = null;
                                        }
                                      }
                                      if (openStart) {
                                        const secs = Math.max(0, Math.floor((liveNowMs - openStart.getTime()) / 1000));
                                        sessions.push({ start: fmtTime(openStart), end: null, seconds: secs, active: true });
                                      }
                                      const punchTotalSecs = sessions.reduce((acc, s) => acc + s.seconds, 0);
                                      const totalSecs = canonical
                                        ? canonical.breakSeconds
                                        : Math.max(Number(rec.breakDurationMinutes || 0) * 60, punchTotalSecs);
                                      const totalLabel = totalSecs > 0 ? formatSecondsToWords(totalSecs) : '0s';

                                      if (sessions.length === 0) {
                                        return <span>{(rec as any).formattedTotalBreak || totalLabel}</span>;
                                      }

                                      return (
                                        <div className="space-y-1">
                                          <div className="flex items-center gap-1.5 font-semibold text-amber-800">
                                            <span>{totalLabel}</span>
                                          </div>
                                          <div className="space-y-0.5">
                                            {sessions.map((s, idx) => (
                                              <div key={idx} className="text-[10.5px] leading-tight text-slate-600 whitespace-nowrap">
                                                <span>{s.start}</span>
                                                <span className="mx-1 text-slate-400">→</span>
                                                {s.active ? (
                                                  <span className="text-amber-700 font-semibold">Active ({formatSecondsToWords(s.seconds)})</span>
                                                ) : (
                                                  <span>{s.end || '-'} ({formatSecondsToWords(s.seconds)})</span>
                                                )}
                                              </div>
                                            ))}
                                          </div>
                                        </div>
                                      );
                                    })()}
                                  </td>
                                  <td className="py-2.5 px-3 font-mono font-normal text-slate-900">
                                    {(() => {
                                      const canonical = computeRowDurationsFromSnapshot(rec as any, liveNowMs);
                                      if (canonical) return formatSecondsToHMS(canonical.workedSeconds);
                                      const fromPunches = secondsFromPunches(rec).work;
                                      if (fromPunches > 0) return formatSecondsToHMS(fromPunches);
                                      const liveSecs = getLiveActiveSeconds(rec);
                                      if (liveSecs > 0) return formatSecondsToHMS(liveSecs);
                                      const df = String((rec as any).durationFormatted || '');
                                      if (df && df !== '00:00:00') return df;
                                      return rec.workingHours ? `${rec.workingHours} hrs` : (isWorkingNow ? 'Active' : '-');
                                    })()}
                                  </td>
                                  <td className="py-2.5 px-3 text-right">
                                    <div className="inline-flex flex-col items-end gap-0.5">
                                      <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-normal bg-slate-100 text-slate-700">
                                        {(rec as any).officeLocationName || (rec as any).deviceInfo || rec.checkInDevice?.deviceType || (rec.isWFH ? 'Remote / WFH' : 'Web Punch')}
                                      </span>
                                      {(rec as any).ipAddress && (
                                        <span className="text-[9px] font-mono text-slate-400">IP: {(rec as any).ipAddress}</span>
                                      )}
                                    </div>
                                  </td>
                                  {(canEditAttendanceLog || canDeleteAttendanceLog) && (
                                    <td className="py-2.5 px-3 text-right whitespace-nowrap">
                                      {isDeletableAttendanceId(rec.id) ? (
                                        <div className="inline-flex items-center justify-end gap-1.5">
                                          {canEditAttendanceLog && (
                                            <button
                                              type="button"
                                              title="Edit clock-in/out time"
                                              onClick={() =>
                                                openEditAttendanceModal(
                                                  rec,
                                                  `${detailEmp.firstName} ${detailEmp.lastName}`.trim()
                                                )
                                              }
                                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-[11px] font-semibold text-emerald-700 transition cursor-pointer"
                                            >
                                              <Pencil className="w-3 h-3" />
                                              <span>Edit</span>
                                            </button>
                                          )}
                                          {canDeleteAttendanceLog && (
                                            <button
                                              type="button"
                                              title="Delete clock-in log"
                                              onClick={() =>
                                                requestDeleteAttendanceLog(
                                                  rec,
                                                  `${detailEmp.firstName} ${detailEmp.lastName} (${formattedDate})`.trim()
                                                )
                                              }
                                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-[11px] font-semibold text-rose-700 transition cursor-pointer"
                                            >
                                              <Trash2 className="w-3 h-3" />
                                              <span>Delete</span>
                                            </button>
                                          )}
                                        </div>
                                      ) : (
                                        <span className="text-[10px] text-slate-300">-</span>
                                      )}
                                    </td>
                                  )}
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      )}
                    </div>
                  )}

                  {/* TAB 2: Dynamic Monthly Calendar Matrix */}
                  {detailModalTab === 'matrix' && (
                    <div className="flex-1 overflow-x-auto overflow-y-auto border border-slate-100 rounded-2xl [scrollbar-width:thin] min-h-[220px]">
                      <table className="w-full min-w-[540px] text-left text-xs border-collapse">
                        <thead className="bg-slate-50 sticky top-0 z-10 border-b border-slate-100 text-[10px] font-bold text-slate-500 uppercase tracking-wider">
                          <tr>
                            <th className="py-2.5 px-3">Date</th>
                            <th className="py-2.5 px-3">Status</th>
                            <th className="py-2.5 px-3">Punch In</th>
                            <th className="py-2.5 px-3">Punch Out</th>
                            <th className="py-2.5 px-3">Work Hours</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {daysInMonth.map(({ day, dayName, dayOfWeek }) => {
                            const dayStr = String(day).padStart(2, '0');
                            const dateStr = `${currentYearNum}-${monthStr}-${dayStr}`;
                            const rec = m.allRecords.find((r) => r.date === dateStr);

                            const isWeekend = isDateWeekend(dateStr, getWorkScheduleConfig(user?.companyId));
                            const rawDetailStart =
                              (detailEmp as any)?.createdAt || (detailEmp as any)?.joiningDate || '';
                            const detailJoinedStr =
                              rawDetailStart && /^\d{4}-\d{2}-\d{2}/.test(String(rawDetailStart))
                                ? String(rawDetailStart).slice(0, 10)
                                : '';
                            const isBeforeJoining = Boolean(detailJoinedStr && dateStr < detailJoinedStr);
                            const isPast = dateStr < todayStr;
                            const isToday = dateStr === todayStr;

                            let statusLabel = 'Not Punched';
                            let statusClass = 'bg-slate-100 text-slate-500';

                            if (rec) {
                              const st = String(rec.status || 'Present').toLowerCase();
                              if (st === 'late') {
                                statusLabel = 'Late';
                                statusClass = 'bg-amber-50 text-amber-700 border border-amber-200';
                              } else if (st === 'half day') {
                                statusLabel = 'Half Day';
                                statusClass = 'bg-indigo-50 text-indigo-700 border border-indigo-200';
                              } else if (st === 'absent') {
                                statusLabel = 'Absent';
                                statusClass = 'bg-rose-50 text-rose-700 border border-rose-200';
                              } else {
                                statusLabel = 'Present';
                                statusClass = 'bg-emerald-50 text-emerald-700 border border-emerald-200';
                              }
                            } else if (isBeforeJoining) {
                              statusLabel = 'Not Joined';
                              statusClass = 'bg-slate-50 text-slate-400';
                            } else if (isWeekend) {
                              statusLabel = 'Weekend Off';
                              statusClass = 'bg-slate-100 text-slate-400';
                            } else if (isToday) {
                              statusLabel = 'Today';
                              statusClass = 'bg-blue-50 text-blue-700 border border-blue-200';
                            } else if (isPast) {
                              statusLabel = 'No Record';
                              statusClass = 'bg-slate-50 text-slate-400 border border-slate-100';
                            } else {
                              statusLabel = 'Upcoming';
                              statusClass = 'bg-slate-50 text-slate-400';
                            }

                            const inTime =
                              rec?.checkIn ||
                              (rec?.checkInAt
                                ? new Date(rec.checkInAt).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true })
                                : '-');
                            const outTime = rec?.checkOut || ((inTime !== '-') && isToday ? 'Working' : '-');
                            const calLiveSecs = rec ? getLiveActiveSeconds(rec) : 0;
                            const calMins = Math.floor(calLiveSecs / 60);
                            const duration =
                              calLiveSecs > 0
                                ? `${String(Math.floor(calMins / 60)).padStart(2, '0')}h ${String(calMins % 60).padStart(2, '0')}m`
                                : rec?.workingHours
                                  ? `${String(Math.floor(Number(rec.workingHours))).padStart(2, '0')}h ${String(Math.round((Number(rec.workingHours) % 1) * 60)).padStart(2, '0')}m`
                                  : '-';

                            return (
                              <tr key={day} className={`hover:bg-slate-50/70 ${isToday ? 'bg-blue-50/30' : ''}`}>
                                <td className="py-2.5 px-3 font-semibold text-slate-800">
                                  <span>{day} {selectedMonth.slice(0, 3)} {currentYearNum}</span>{' '}
                                  <span className="text-[10px] text-slate-400 font-normal">({dayName})</span>
                                </td>
                                <td className="py-2.5 px-3">
                                  <span className={`inline-flex px-2 py-0.5 rounded-md text-[10px] font-bold ${statusClass}`}>
                                    {statusLabel}
                                  </span>
                                </td>
                                <td className="py-2.5 px-3 font-mono text-slate-700">{inTime}</td>
                                <td className="py-2.5 px-3 font-mono text-slate-700">{outTime}</td>
                                <td className="py-2.5 px-3 font-mono font-bold text-slate-800">{duration}</td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}

                  {/* Page Footer */}
                  <div className="pt-2 flex items-center justify-between border-t border-slate-100 text-xs">
                    <span className="text-slate-500 text-[11px]">
                      Showing verified live attendance records for <strong>{detailEmp.firstName} {detailEmp.lastName}</strong>
                    </span>
                  </div>
                </div>
              </div>
            );
          })()}

      {/* Modal: HR Regularization */}
      {isRegModalOpen && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget) setIsRegModalOpen(false);
          }}
          className="fixed inset-0 z-[100] flex items-center justify-center p-3 sm:p-4 bg-slate-900/15 animate-in fade-in duration-200 cursor-pointer"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl sm:rounded-3xl max-w-md w-full shadow-2xl border border-slate-200/80 overflow-hidden cursor-default transition-all my-auto max-h-[90vh] flex flex-col"
          >
            <div className="p-4 sm:p-5 border-b border-slate-100 flex items-center justify-between gap-3 shrink-0 bg-white">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl text-blue-600 border border-blue-200 flex items-center justify-center font-bold shrink-0">
                  <Sliders className="w-5 h-5 text-blue-600" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-base font-bold text-slate-900 truncate">
                    HR Attendance Regularization
                  </h3>
                  <p className="text-xs text-slate-500 truncate mt-0.5">
                    Adjust employee punch record
                  </p>
                </div>
              </div>
              <button
                onClick={() => setIsRegModalOpen(false)}
                className="p-2 rounded-xl text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleRegularizeSubmit} className="mt-4 space-y-3.5 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Select Employee</label>
                <ThemedSelect
                  value={regEmpId}
                  onChange={(e) => setRegEmpId(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-slate-900 font-medium"
                >
                  {employees.map((emp) => (
                    <option key={emp.id} value={emp.id}>
                      {emp.firstName} {emp.lastName}{(emp.id === user?.employeeId || emp.id === user?.id || (Boolean(emp.email) && emp.email === user?.email)) ? ' (You)' : ''} ({emp.employeeCode} - {emp.departmentName})
                    </option>
                  ))}
                </ThemedSelect>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Date</label>
                  <ThemedDateInput
                    value={regDate}
                    min={new Date().toISOString().split('T')[0]}
                    onChange={(e) => setRegDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-slate-900"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Status</label>
                  <ThemedSelect
                    value={regStatus}
                    onChange={(e) => setRegStatus(e.target.value as any)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-slate-900 font-medium"
                  >
                    <option value="Present">Present</option>
                    <option value="Half Day">Half Day</option>
                  </ThemedSelect>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Clock-in Time</label>
                  <input
                    type="text"
                    value={regCheckIn}
                    onChange={(e) => setRegCheckIn(e.target.value)}
                    placeholder="09:00 AM"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-slate-900"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Clock-out Time</label>
                  <input
                    type="text"
                    value={regCheckOut}
                    onChange={(e) => setRegCheckOut(e.target.value)}
                    placeholder="06:00 PM"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-slate-900"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Correction Remarks / Reason *</label>
                <input
                  type="text"
                  required
                  value={regRemarks}
                  onChange={(e) => setRegRemarks(e.target.value)}
                  placeholder="e.g., Missed punch due to biometric maintenance"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-slate-900"
                />
              </div>

              <div className="p-4 bg-slate-50/80 border-t border-slate-100 flex items-center justify-end gap-2.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setIsRegModalOpen(false)}
                  className="px-4 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-semibold text-xs sm:text-sm transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 active:scale-95 text-white font-bold text-xs sm:text-sm shadow-xs transition-all cursor-pointer"
                >
                  Save Regularization
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Biometric Hardware Hub (Multi-Company Ready) */}
      {isBiometricModalOpen && (
        <BiometricHubModal
          isOpen={isBiometricModalOpen}
          onClose={() => setIsBiometricModalOpen(false)}
          employees={employees}
          onRefreshAttendance={onRefresh}
          currentCompanyId={(user as any)?.companyId || 'comp-paneliya'}
          currentCompanyName={(user as any)?.companyName || 'Paneliya Technology Inc.'}
        />
      )}

      {/* Modal: Day-Wise WFH Request & Approval */}
      {isWfhModalOpen && typeof document !== 'undefined' && createPortal(
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-[9999] flex items-center justify-center p-3 sm:p-4 bg-slate-900/25 animate-in fade-in duration-150"
          onClick={() => setIsWfhModalOpen(false)}
        >
          <div
            className="w-full max-w-2xl bg-white rounded-2xl sm:rounded-3xl shadow-2xl border border-slate-200 max-h-[88dvh] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between bg-[#F6F8F7] shrink-0">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-[#E5F5EB] text-[#166534] flex items-center justify-center">
                  <Home className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900">Work From Home (WFH) Requests</h3>
                  <p className="text-[11px] text-slate-500">
                    Approved WFH days allow direct clock-in without face or location checks
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsWfhModalOpen(false)}
                className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-5 overflow-y-auto">
              {canUserPunch(user) && (
                <form onSubmit={handleSubmitWfhRequest} className="p-4 rounded-2xl border border-[#DCE5E1] bg-[#F8FCFA] space-y-3">
                  <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider">Request WFH (Day-Wise)</h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="text-xs font-semibold text-slate-700 block mb-1">Start Date</label>
                      <ThemedDateInput
                        value={wfhStartDate}
                        min={getTodayDateString()}
                        onChange={(e) => {
                          const v = e.target.value;
                          setWfhStartDate(v);
                          if (!wfhEndDate || wfhEndDate < v) setWfhEndDate(v);
                        }}
                        className="w-full h-10 px-3 rounded-xl border border-[#DCE5E1] bg-white text-xs font-medium text-slate-800"
                      />
                    </div>
                    <div>
                      <label className="text-xs font-semibold text-slate-700 block mb-1">End Date</label>
                      <ThemedDateInput
                        value={wfhEndDate}
                        min={wfhStartDate || getTodayDateString()}
                        onChange={(e) => setWfhEndDate(e.target.value)}
                        className="w-full h-10 px-3 rounded-xl border border-[#DCE5E1] bg-white text-xs font-medium text-slate-800"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-slate-700 block mb-1">Reason</label>
                    <input
                      type="text"
                      required
                      value={wfhReason}
                      onChange={(e) => setWfhReason(e.target.value)}
                      placeholder="e.g., Personal work / Internet setup at home"
                      className="w-full h-10 px-3 rounded-xl border border-[#DCE5E1] bg-white text-xs text-slate-800 placeholder-slate-400 focus:outline-none focus:border-[#166534]"
                    />
                  </div>
                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={wfhSubmitting || !wfhStartDate || !wfhReason.trim()}
                      className="h-9 px-4 rounded-xl bg-[#086B43] hover:bg-[#065736] text-white text-xs font-semibold inline-flex items-center gap-1.5 transition disabled:opacity-50 cursor-pointer"
                    >
                      {wfhSubmitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                      <span>Submit WFH Request</span>
                    </button>
                  </div>
                </form>
              )}

              <div className="space-y-2.5">
                <h4 className="text-xs font-bold text-slate-700 uppercase tracking-wider">
                  {canManageWfh ? 'WFH Request Records' : 'My WFH Requests'} ({wfhRequests.length})
                </h4>
                {wfhLoading ? (
                  <div className="py-8 text-center text-xs text-slate-500">Loading WFH requests...</div>
                ) : wfhRequests.length === 0 ? (
                  <div className="py-8 text-center text-xs text-slate-500 border border-dashed border-slate-200 rounded-2xl">
                    No WFH requests found.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {wfhRequests.map((req) => {
                      const isOwn = String(req.userId || req.employeeId) === String(user?.id || '');
                      const busy = wfhProcessingId === req.id;
                      const badgeCls =
                        req.status === 'Approved'
                          ? 'bg-emerald-100 text-emerald-800'
                          : req.status === 'Pending'
                            ? 'bg-amber-100 text-amber-800'
                            : req.status === 'Rejected'
                              ? 'bg-rose-100 text-rose-800'
                              : 'bg-slate-100 text-slate-700';
                      return (
                        <div
                          key={req.id}
                          className="p-3.5 rounded-2xl border border-slate-200 bg-white flex flex-wrap items-center justify-between gap-3"
                        >
                          <div className="min-w-0 space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-xs font-bold text-slate-900">{req.employeeName}</span>
                              <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${badgeCls}`}>
                                {req.status}
                              </span>
                              <span className="text-[11px] font-semibold text-slate-600">
                                {req.startDate === req.endDate ? req.startDate : `${req.startDate} to ${req.endDate}`} ({req.daysCount}d)
                              </span>
                            </div>
                            <p className="text-xs text-slate-600">{req.reason}</p>
                            {req.reviewedByName && (
                              <p className="text-[10px] text-slate-400">
                                {req.status} by {req.reviewedByName}
                              </p>
                            )}
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            {canManageWfh && !isOwn && req.status === 'Pending' && (
                              <>
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => handleDecideWfh(req.id, 'accept')}
                                  className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                                >
                                  Approve
                                </button>
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => handleDecideWfh(req.id, 'reject')}
                                  className="px-3 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-semibold cursor-pointer disabled:opacity-50"
                                >
                                  Reject
                                </button>
                              </>
                            )}
                            {isOwn && (req.status === 'Pending' || (req.status === 'Approved' && req.endDate >= getTodayDateString())) && (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => handleCancelWfh(req.id)}
                                className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold cursor-pointer disabled:opacity-50"
                              >
                                Cancel
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>,
        document.body
      )}
      {/* Modal: Face Scan-Only Kiosk Users (Per Company) */}
      {isKioskUsersOpen && typeof document !== 'undefined' && createPortal(
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-[9999] flex items-center justify-center p-3 sm:p-4 bg-slate-900/30 animate-in fade-in duration-150"
          onClick={() => setIsKioskUsersOpen(false)}
        >
          <div
            className="w-full max-w-[850px] bg-white rounded-[24px] shadow-2xl border border-[#DCE5E1] max-h-[90dvh] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="relative px-6 py-4 border-b border-[#DCE5E1]/80 bg-gradient-to-r from-[#EEF8F2] via-[#F4FBF7] to-[#E2F3E9] flex items-center justify-between gap-4 shrink-0 overflow-hidden">
              <svg
                aria-hidden="true"
                viewBox="0 0 360 100"
                className="pointer-events-none select-none absolute right-0 top-0 h-full w-auto opacity-50"
              >
                <path d="M40,100 C110,40 190,95 270,35 C310,8 340,18 360,30 L360,100 Z" fill="#BCE8CE" />
                <path d="M120,100 C190,60 260,85 360,50 L360,100 Z" fill="#9EDBB8" opacity="0.65" />
              </svg>
              <div className="relative z-10 flex items-center gap-3.5 min-w-0">
                <div className="w-11 h-11 rounded-2xl bg-[#D8F3DC] border border-[#B7E4C7] text-[#086B43] flex items-center justify-center shrink-0">
                  <ScanFace className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-base sm:text-lg font-bold text-[#0F2A1D] leading-tight">
                    Face Scan Kiosk Users
                  </h3>
                  <p className="text-xs text-[#526D5F] mt-0.5">
                    Dedicated company accounts that open only the Face Scan screen in the app
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsKioskUsersOpen(false)}
                aria-label="Close modal"
                className="relative z-10 w-9 h-9 rounded-full bg-white/90 border border-[#DCE5E1] text-slate-500 hover:text-slate-800 hover:bg-white flex items-center justify-center transition cursor-pointer shrink-0 shadow-2xs"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 sm:p-6 space-y-6 overflow-y-auto">
              {/* Create Kiosk User Card (Only 1 allowed per company) */}
              {kioskUsers.length >= 1 ? (
                <div className="p-4 rounded-2xl border border-[#CBEAD8] bg-[#F4FBF7] flex items-start gap-3">
                  <div className="w-8 h-8 rounded-xl bg-[#D8F3DC] text-[#086B43] flex items-center justify-center shrink-0">
                    <ShieldCheck className="w-4 h-4" />
                  </div>
                  <div className="text-xs text-[#1F2937] leading-relaxed">
                    <p className="font-bold text-[#0F2A1D]">Face Kiosk User Limit Reached (1 / 1)</p>
                    <p className="text-[#526D5F] mt-0.5">
                      Only one Face Scan Kiosk account is allowed per company. Remove the existing user below if you want to create a different one.
                    </p>
                  </div>
                </div>
              ) : (
              <form
                onSubmit={handleCreateKioskUser}
                className="p-5 rounded-2xl border border-[#DCE5E1] bg-gradient-to-br from-[#F6FCF8] to-[#ECF8F0] space-y-4"
              >
                <div>
                  <h4 className="text-xs font-extrabold text-[#111827] uppercase tracking-wider">
                    Create Kiosk User
                  </h4>
                  <div className="w-16 h-0.5 bg-[#086B43] rounded-full mt-1.5" />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-[#1F2937] mb-1.5">
                      First Name
                    </label>
                    <div className="relative">
                      <User className="w-4 h-4 text-[#086B43] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        value={kioskFirstName}
                        onChange={(e) => setKioskFirstName(e.target.value)}
                        placeholder="e.g., Face"
                        className="w-full h-11 pl-10 pr-3 rounded-xl border border-[#DCE5E1] bg-white text-sm text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-[#086B43]"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#1F2937] mb-1.5">
                      Last Name
                    </label>
                    <div className="relative">
                      <Store className="w-4 h-4 text-[#086B43] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        value={kioskLastName}
                        onChange={(e) => setKioskLastName(e.target.value)}
                        placeholder="e.g., Kiosk"
                        className="w-full h-11 pl-10 pr-3 rounded-xl border border-[#DCE5E1] bg-white text-sm text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-[#086B43]"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#1F2937] mb-1.5">
                      Email Address <span className="text-rose-500">*</span>
                    </label>
                    <div className="relative">
                      <Mail className="w-4 h-4 text-[#086B43] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="email"
                        required
                        value={kioskEmail}
                        onChange={(e) => setKioskEmail(e.target.value)}
                        placeholder="kiosk@company.com"
                        className="w-full h-11 pl-10 pr-3 rounded-xl border border-[#DCE5E1] bg-white text-sm text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-[#086B43]"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#1F2937] mb-1.5">
                      Password <span className="text-rose-500">*</span>
                    </label>
                    <div className="relative">
                      <Lock className="w-4 h-4 text-[#086B43] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type={kioskShowPassword ? 'text' : 'password'}
                        required
                        minLength={6}
                        value={kioskPassword}
                        onChange={(e) => setKioskPassword(e.target.value)}
                        placeholder="Minimum 6 characters"
                        className="w-full h-11 pl-10 pr-10 rounded-xl border border-[#DCE5E1] bg-white text-sm text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-[#086B43]"
                      />
                      <button
                        type="button"
                        onClick={() => setKioskShowPassword((prev) => !prev)}
                        aria-label={kioskShowPassword ? 'Hide password' : 'Show password'}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                      >
                        {kioskShowPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>
                </div>

                <div className="flex justify-end pt-1">
                  <button
                    type="submit"
                    disabled={kioskSubmitting || !kioskEmail.trim() || kioskPassword.length < 6}
                    className="h-11 px-5 rounded-xl bg-[#086B43] hover:bg-[#065736] text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-2 shadow-xs transition disabled:opacity-50 cursor-pointer"
                  >
                    {kioskSubmitting ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <UserPlus className="w-4 h-4" />
                    )}
                    <span>Create Face Kiosk User</span>
                  </button>
                </div>
              </form>
              )}

              {/* Active Kiosk Users List */}
              <div className="space-y-3">
                <div className="flex items-center gap-3">
                  <h4 className="text-xs font-extrabold text-[#111827] uppercase tracking-wider">
                    Active Kiosk Users ({kioskUsers.length})
                  </h4>
                  <div className="w-12 h-0.5 bg-[#086B43] rounded-full" />
                </div>

                {kioskUsersLoading ? (
                  <div className="py-10 text-center text-xs text-slate-500 rounded-2xl border border-dashed border-[#CBEAD8] bg-[#F8FCFA]">
                    Loading kiosk users...
                  </div>
                ) : kioskUsers.length === 0 ? (
                  <div className="py-9 px-4 text-center rounded-2xl border border-dashed border-[#CBEAD8] bg-[#F8FCFA] space-y-2.5">
                    <div className="w-14 h-14 mx-auto rounded-2xl bg-[#E2F5E9] text-[#086B43] flex items-center justify-center">
                      <ScanFace className="w-7 h-7" />
                    </div>
                    <p className="text-sm font-medium text-slate-700">No Face Kiosk users created yet.</p>
                  </div>
                ) : (
                  <div className="divide-y divide-slate-100 rounded-2xl border border-[#DCE5E1] bg-white overflow-hidden">
                    {kioskUsers.map((ku) => (
                      <div key={ku.id} className="px-4 py-3.5 flex flex-wrap items-center justify-between gap-3 hover:bg-[#F8FCFA] transition">
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-10 h-10 rounded-full bg-[#E5F5EB] text-[#086B43] font-bold text-xs flex items-center justify-center shrink-0">
                            {(ku.firstName?.[0] || 'F').toUpperCase()}
                            {(ku.lastName?.[0] || 'K').toUpperCase()}
                          </div>
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <p className="text-sm font-bold text-slate-900 truncate">
                                {ku.firstName} {ku.lastName}
                              </p>
                              <span className="px-2.5 py-0.5 rounded-full bg-[#E5F5EB] text-[#086B43] text-[10px] font-bold">
                                Face Scan Only
                              </span>
                            </div>
                            <p className="text-xs text-slate-500 truncate mt-0.5">{ku.email}</p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setConfirmAction({
                              title: 'Remove Kiosk User',
                              message: `Are you sure you want to remove "${ku.name || ku.email || 'this user'}"?`,
                              confirmLabel: 'Remove',
                              onConfirm: async () => {
                                try {
                                  await api.deleteUser(ku.id);
                                  await loadKioskUsers();
                                } catch (err: any) {
                                  showToast({ type: 'error', title: 'Delete Failed', message: err?.message || 'Could not remove user.' });
                                }
                              },
                            });
                          }}
                          className="h-9 px-3.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer shrink-0 transition"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Remove</span>
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>,
        document.body
      )}

      {editingAttendance && typeof document !== 'undefined' && createPortal(
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-[9999] flex items-center justify-center p-3 sm:p-4 bg-slate-900/30 animate-in fade-in duration-150"
          onClick={() => {
            if (!editSaving) setEditingAttendance(null);
          }}
        >
          <div
            className="w-full max-w-lg bg-white rounded-2xl sm:rounded-3xl shadow-2xl border border-[#DCE5E1] overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-slate-100 bg-[#F4FBF7] flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-[#D8F3DC] text-[#086B43] flex items-center justify-center shrink-0">
                  <Pencil className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm font-bold text-[#0F2A1D] truncate">Edit Attendance Time</h3>
                  <p className="text-[11px] text-[#526D5F] truncate">
                    {editingAttendance.employeeName} · {formatDisplayDate(editingAttendance.rec.date)}
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={editSaving}
                onClick={() => setEditingAttendance(null)}
                className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-white transition cursor-pointer disabled:opacity-50"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveAttendanceEdit} className="p-5 space-y-4">
              {editLoadingDetail && (
                <div className="text-[11px] text-slate-500 flex items-center gap-1.5">
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-[#086B43]" />
                  <span>Loading latest punches...</span>
                </div>
              )}

              {editError && (
                <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-xs font-medium text-rose-700">
                  {editError}
                </div>
              )}

              {!['Leave', 'Holiday', 'Weekly Off'].includes(editStatus) ? (
                <div className="space-y-2">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Clock In Time (IST) <span className="text-rose-500">*</span>
                      </label>
                      <input
                        type="time"
                        required
                        value={editCheckInTime}
                        onChange={(e) => setEditCheckInTime(e.target.value)}
                        className="w-full h-10 px-3 rounded-xl border border-[#DCE5E1] bg-white text-sm text-slate-800 focus:outline-none focus:border-[#086B43]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Clock Out Time (IST)
                      </label>
                      <input
                        type="time"
                        value={editCheckOutTime}
                        onChange={(e) => setEditCheckOutTime(e.target.value)}
                        className="w-full h-10 px-3 rounded-xl border border-[#DCE5E1] bg-white text-sm text-slate-800 focus:outline-none focus:border-[#086B43]"
                      />
                    </div>
                  </div>
                  {editExistingPunches.some((p) => p.type === 'BREAK_START' || p.type === 'BREAK_END') && (
                    <p className="text-[11px] text-slate-500">
                      Existing break punches within the updated Clock In / Clock Out range will be kept automatically.
                    </p>
                  )}
                </div>
              ) : (
                <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-800">
                  Selecting <strong>{editStatus}</strong> will clear punch times for this date and lock the status.
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Status</label>
                  <ThemedSelect
                    value={editStatus}
                    onChange={(e) => setEditStatus(e.target.value)}
                    className="w-full h-10 px-3 rounded-xl border border-[#DCE5E1] bg-white text-xs font-medium text-slate-800"
                  >
                    <option value="">Auto (Recalculate from time)</option>
                    <option value="Present">Present</option>
                    <option value="Late">Late</option>
                    <option value="Early Leave">Early Leave</option>
                    <option value="Half Day">Half Day</option>
                    <option value="Work From Home">Work From Home</option>
                    <option value="Absent">Absent</option>
                    <option value="Leave">Leave</option>
                    <option value="Holiday">Holiday</option>
                    <option value="Weekly Off">Weekly Off</option>
                  </ThemedSelect>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Work Mode</label>
                  <ThemedSelect
                    value={editWorkMode}
                    onChange={(e) => setEditWorkMode(e.target.value as 'Office' | 'Work From Home')}
                    className="w-full h-10 px-3 rounded-xl border border-[#DCE5E1] bg-white text-xs font-medium text-slate-800"
                  >
                    <option value="Office">Office</option>
                    <option value="Work From Home">Work From Home</option>
                  </ThemedSelect>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Reason for Edit <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  minLength={3}
                  value={editReason}
                  onChange={(e) => setEditReason(e.target.value)}
                  placeholder="e.g., Forgot to clock out / Biometric delay"
                  className="w-full h-10 px-3 rounded-xl border border-[#DCE5E1] bg-white text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-[#086B43]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Note (optional)</label>
                <input
                  type="text"
                  value={editNote}
                  onChange={(e) => setEditNote(e.target.value)}
                  placeholder="Optional remark saved on attendance record"
                  className="w-full h-10 px-3 rounded-xl border border-[#DCE5E1] bg-white text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-[#086B43]"
                />
              </div>

              <div className="pt-2 flex items-center justify-end gap-2 border-t border-slate-100">
                <button
                  type="button"
                  disabled={editSaving}
                  onClick={() => setEditingAttendance(null)}
                  className="h-9 px-4 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold transition cursor-pointer disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={editSaving || editReason.trim().length < 3}
                  className="h-9 px-5 rounded-xl bg-[#086B43] hover:bg-[#065736] text-white text-xs font-semibold inline-flex items-center gap-1.5 transition cursor-pointer disabled:opacity-50"
                >
                  {editSaving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>Save Time</span>
                </button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}

      <ConfirmDialog
        isOpen={Boolean(confirmAction)}
        title={confirmAction?.title || 'Confirm Action'}
        message={confirmAction?.message || 'Are you sure you want to continue?'}
        confirmLabel={confirmAction?.confirmLabel || 'Confirm'}
        variant="danger"
        busy={confirmBusy}
        onCancel={() => setConfirmAction(null)}
        onConfirm={async () => {
          if (!confirmAction) return;
          setConfirmBusy(true);
          try {
            await confirmAction.onConfirm();
          } finally {
            setConfirmBusy(false);
            setConfirmAction(null);
          }
        }}
      />
    </div>
  );
};
