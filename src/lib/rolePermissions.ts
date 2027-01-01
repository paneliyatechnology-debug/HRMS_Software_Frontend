import { User, Role } from '../types/hrms';

/**
 * Module IDs used across HRMS routing and sidebar
 */


export type HrmsModuleId =
  | 'dashboard'
  | 'companies'
  | 'plans'
  | 'orders'
  | 'support'
  | 'attendance'
  | 'face-clock'
  | 'leaves'
  | 'employees'
  | 'team-directory'
  | 'organization'
  | 'tasks'
  | 'payroll'
  | 'payslips'
  | 'recruitment'
  | 'resignations'
  | 'announcements'
  | 'documents'
  | 'chat'
  | 'meetings'
  | 'calendar'
  | 'notifications'
  | 'reports'
  | 'audit-logs'
  | 'settings'
  | 'profile';

/**
 * Strict role-based module accessibility based on Postman API specifications:
 * - Admin: Full access across all administration, workforce, and company modules.
 * - HR: Attendance, Leaves, Employees (Users), Payroll, Recruitment, Resignations, Notices, Documents, Chat, Calendar, Reports.
 *       Tasks are included. Organization stays with Admin and Manager.
 * - Manager: Dashboard, Attendance, Leaves, Organization (Departments/Teams), Tasks, Payslips, Resignations, Notices, Documents, Chat, Calendar.
 *       (Excludes: Employees directory, Recruitment, Admin Payroll Management, Reports, Settings).
 * - Employee: Dashboard, Attendance, Leaves, Tasks, Payslips, Resignations, Notices, Documents, Chat, Calendar, Profile.
 *       (Excludes: Employees directory, Organization, Payroll Management, Recruitment, Reports, Settings).
 */
export const ROLE_MODULE_PERMISSIONS: Record<string, HrmsModuleId[]> = {
  SUPER_ADMIN: [
    'dashboard',
    'companies',
    'plans',
    'orders',
    'support',
    'audit-logs',
    'profile',
  ],
  ADMIN: [
    'dashboard',
    'attendance',
    'face-clock',
    'leaves',
    'employees',
    'organization',
    // 'tasks',
    'payroll',
    'recruitment',
    'resignations',
    'announcements',
    'documents',
    'chat',
    'meetings',
    'calendar',
    'reports',
    'audit-logs',
    'settings',
    'profile',
  ],
  HR: [
    'dashboard',
    'attendance',
    'leaves',
    'resignations',
    'chat',
    'payslips',
    'calendar',
    'notifications',
    'profile',
  ],
  HR_ADMIN: [
    'dashboard',
    'attendance',
    'leaves',
    'resignations',
    'chat',
    'payslips',
    'calendar',
    'notifications',
    'profile',
  ],
  MANAGER: [
    'dashboard',
    'attendance',
    'leaves',
    'organization',
    'tasks',
    'payslips',
    'resignations',
    'announcements',
    'documents',
    'chat',
    'meetings',
    'calendar',
    'profile',
  ],
  SUPERVISOR: [
    'dashboard',
    'attendance',
    'leaves',
    'organization',
    'tasks',
    'payslips',
    'resignations',
    'announcements',
    'documents',
    'chat',
    'meetings',
    'calendar',
    'profile',
  ],
  TEAM_LEADER: [
    'dashboard',
    'attendance',
    'leaves',
    'tasks',
    'payslips',
    'resignations',
    'team-directory',
    'announcements',
    'documents',
    'chat',
    'meetings',
    'calendar',
    'profile',
  ],
  EMPLOYEE: [
    'dashboard',
    'attendance',
    'leaves',
    'tasks',
    'payslips',
    'resignations',
    'announcements',
    'documents',
    'chat',
    'meetings',
    'calendar',
    'profile',
  ],
};

/**
 * Normalizes an arbitrary role string to standard uppercase role key
 */
export function normalizeRoleKey(role?: string): string {
  if (!role) return 'EMPLOYEE';
  const r = role.trim().toUpperCase();
  if (r === 'SUPER_ADMIN' || r === 'SUPERADMIN') return 'SUPER_ADMIN';
  if (r === 'ADMIN' || r === 'COMPANY_ADMIN' || r === 'ORG_ADMIN') return 'ADMIN';
  if (r === 'HR' || r === 'HR_ADMIN') return 'HR';
  if (r === 'MANAGER') return 'MANAGER';
  if (r === 'TEAM_LEADER' || r === 'TEAM_LEAD' || r === 'LEAD') return 'TEAM_LEADER';
  if (r === 'SUPERVISOR') return 'SUPERVISOR';
  return 'EMPLOYEE';
}

const SHARED_MODULES = new Set([
  'dashboard',
  'companies',
  'plans',
  'orders',
  'support',
  'profile',
  'announcements',
  'documents',
  'team-directory',
  'chat',
  'meetings',
  'calendar',
  'notifications',
  'resignations',
  'reports',
  'settings',
]);

function industryAllowsModule(moduleId: string, keys: string[]) {
  if (SHARED_MODULES.has(moduleId)) return true;
  const has = (...names: string[]) => names.some((name) => keys.includes(name));
  if (moduleId === 'employees') return has('employee', 'employees', 'staff', 'directory', 'users', 'store-employees');
  if (moduleId === 'attendance') return has('attendance', 'shift', 'shifts', 'roster', 'staff-scheduling');
  if (moduleId === 'leaves') return has('leave', 'leaves');
  if (moduleId === 'payroll' || moduleId === 'payslips') return has('payroll', 'salary', 'salaries', 'payslip', 'payslips');
  if (moduleId === 'recruitment') return has('recruitment', 'hiring', 'jobs', 'candidates');
  if (moduleId === 'organization') return has('departments', 'department', 'teams', 'team', 'organization');
  if (moduleId === 'tasks') return has('tasks', 'task', 'projects', 'project', 'performance');
  return false;
}

/**
 * Checks whether a module is permitted for the given user:
 * 1. Matches against the strict role permissions defined in the API specification.
 * 2. If the user object returned by /users/profile contains explicit allowedModules / modules,
 *    it also validates that the module is included in that dynamic list.
 */
export const CUSTOMIZABLE_MODULES: { id: HrmsModuleId; label: string; description: string }[] = [
  { id: 'dashboard', label: 'Dashboard', description: 'Main overview & quick stats' },
  { id: 'attendance', label: 'Attendance', description: 'Clock in/out & attendance logs' },
  { id: 'leaves', label: 'Leaves (My Leave & Approvals)', description: 'Personal apply leave + team approvals' },
  { id: 'employees', label: 'Employees', description: 'Staff directory & profiles' },
  { id: 'organization', label: 'Organization', description: 'Departments & teams' },
  { id: 'tasks', label: 'Tasks (My Tasks & Board)', description: 'Own assigned tasks + task management' },
  { id: 'payroll', label: 'Payroll (Company Management)', description: 'Run payroll & manage salaries' },
  { id: 'payslips', label: 'My Payslips (Self-Service)', description: 'View own salary & payslips' },
  { id: 'recruitment', label: 'Recruitment', description: 'Job openings & candidates' },
  { id: 'resignations', label: 'Resignations', description: 'Resignation & exit tracking' },
  { id: 'team-directory', label: 'Team Directory', description: 'View team members' },
  { id: 'announcements', label: 'Announcements', description: 'Notices & circulars' },
  { id: 'documents', label: 'Documents', description: 'Company & personal files' },
  { id: 'chat', label: 'Chat', description: 'Direct & group messaging' },
  { id: 'calendar', label: 'Calendar', description: 'Holidays & events' },
  { id: 'reports', label: 'Reports', description: 'Analytics & exports' },
  { id: 'face-clock', label: 'Face Clock & Recognition', description: 'Kiosk face scan & recognition punch' },
  { id: 'profile', label: 'Profile', description: 'Own profile & account' },
];

export const CUSTOMIZABLE_PERMISSIONS: { key: string; label: string; category: string }[] = [
  { key: 'users.manage', label: 'Add & Manage Employees', category: 'Workforce' },
  { key: 'attendance.manage', label: 'Manage Company Attendance', category: 'Attendance' },
  { key: 'attendance.own', label: 'Mark & View Own Attendance', category: 'Attendance' },
  { key: 'leave.manage', label: 'Approve / Reject Leaves', category: 'Leaves' },
  { key: 'leave.type.manage', label: 'Manage Leave Types', category: 'Leaves' },
  { key: 'leave.apply', label: 'Apply Own Leave', category: 'Leaves' },
  { key: 'leave.apply.other', label: 'Apply Leave for Others', category: 'Leaves' },
  { key: 'payroll.manage', label: 'Manage Salaries & Payroll', category: 'Payroll' },
  { key: 'payroll.own', label: 'View Own Payslips', category: 'Payroll' },
  { key: 'task.manage', label: 'Assign & Manage Tasks', category: 'Tasks' },
  { key: 'task.own', label: 'Update Own Assigned Tasks', category: 'Tasks' },
  { key: 'department.manage', label: 'Manage Departments', category: 'Organization' },
  { key: 'team.manage', label: 'Manage Teams & Group Chats', category: 'Organization' },
  { key: 'recruitment.manage', label: 'Manage Jobs & Candidates', category: 'Recruitment' },
  { key: 'face.clock', label: 'Use Face Clock Kiosk (Face Scan)', category: 'Attendance' },
  { key: 'face.recognition', label: 'Use Face Recognition Attendance', category: 'Attendance' },
  { key: 'profile.view', label: 'View Own Profile', category: 'Account' },
];

export const ROLE_PERMISSION_DEFAULTS: Record<string, string[]> = {
  ADMIN: [
    'platform.manage', 'company.manage', 'users.manage', 'workspace.admin', 'workspace.hr', 'workspace.employee',
    'profile.view', 'leave.apply.other', 'leave.manage', 'leave.type.manage', 'payroll.manage',
    /* 'task.manage', */ 'department.manage', 'team.manage', 'recruitment.manage', 'face.clock', 'face.recognition', 'premium.manage',
  ],
  HR: [
    'workspace.hr', 'workspace.employee', 'profile.view', 'attendance.own',
    'leave.apply', 'payroll.own', 'task.own',
  ],
  MANAGER: [
    'workspace.employee', 'profile.view', 'leave.apply', 'attendance.own', 'payroll.own',
    'task.manage', 'task.own', 'department.manage', 'team.manage',
  ],
  SUPERVISOR: [
    'workspace.employee', 'profile.view', 'leave.apply', 'leave.manage', 'attendance.own', 'attendance.manage', 'team.manage',
  ],
  TEAM_LEADER: [
    'workspace.employee', 'profile.view', 'leave.apply', 'leave.manage', 'attendance.own', 'payroll.own', 'task.manage', 'task.own', 'team.manage',
  ],
  EMPLOYEE: ['workspace.employee', 'profile.view', 'leave.apply', 'attendance.own', 'payroll.own', 'task.own'],
};

export function getEffectiveRoles(user?: User | null): string[] {
  if (!user) return ['EMPLOYEE'];
  const rawList = Array.isArray((user as User & { roles?: string[] }).roles)
    ? (user as User & { roles?: string[] }).roles!
    : [];
  const normalized = rawList.map((r) => normalizeRoleKey(r)).filter(Boolean);
  if (normalized.length > 0) return Array.from(new Set(normalized));
  return [normalizeRoleKey(user.role)];
}

export function pickPrimaryRole(roles: string[]): Role {
  const normalized = roles.map((r) => normalizeRoleKey(r));
  for (const r of ['SUPER_ADMIN', 'ADMIN', 'HR', 'MANAGER', 'TEAM_LEADER', 'SUPERVISOR', 'EMPLOYEE']) {
    if (normalized.includes(r)) return r as Role;
  }
  return 'EMPLOYEE';
}

export function isModuleAllowedForUser(moduleId: string, user?: User | null): boolean {
  if (!user) return false;
  if (moduleId === 'notifications') return true;
  if (moduleId === 'audit-logs' && userHasPermissionKey(user, 'audit_logs.view') === true) return true;

  const effectiveRoles = getEffectiveRoles(user);
  const normalizedRole = normalizeRoleKey(user.role);

  // Admin & Super Admin always have full access to their role's modules
  if (effectiveRoles.includes('ADMIN') || effectiveRoles.includes('SUPER_ADMIN')) {
    const allowedList = ROLE_MODULE_PERMISSIONS[normalizedRole] || ROLE_MODULE_PERMISSIONS.EMPLOYEE;
    return allowedList.includes(moduleId as HrmsModuleId);
  }

  const industryKeys = Array.isArray((user as User & { industryModules?: string[] }).industryModules)
    ? (user as User & { industryModules?: string[] }).industryModules!.map((key) => String(key).toLowerCase())
    : [];
  if (industryKeys.length > 0 && !industryAllowsModule(moduleId, industryKeys)) {
    return false;
  }

  // Dynamic role/user effective allowedModules from backend (single source of truth),
  // with backward-compatible fallback to legacy customModules on the user object.
  const customModules = (user as User & { customModules?: string[] | null }).customModules;
  const roleAllowedModules = (user as User & { allowedModules?: string[] }).allowedModules;
  const hasCustomAccess = Boolean((user as User & { hasCustomAccess?: boolean }).hasCustomAccess);
  const effectiveModulesSource = Array.isArray(customModules)
    ? customModules
    : Array.isArray(roleAllowedModules) && (roleAllowedModules.length > 0 || hasCustomAccess)
      ? roleAllowedModules
      : null;

  if (effectiveModulesSource) {
    const normalized = effectiveModulesSource.map((m) => String(m).toLowerCase().trim());
    if (normalized.includes(moduleId.toLowerCase())) return true;
    if (moduleId === 'meetings' && normalized.includes('chat')) return true;
    if (Array.isArray(customModules) || hasCustomAccess) {
      if (moduleId === 'leaves' && userHasPermissionKey(user, 'leave.apply') === true) return true;
      if (moduleId === 'attendance' && userHasPermissionKey(user, 'attendance.own') === true) return true;
      if (moduleId === 'payslips' && userHasPermissionKey(user, 'payroll.own') === true) return true;
      if (moduleId === 'tasks' && userHasPermissionKey(user, 'task.own') === true) return true;
      return false;
    }
    if (moduleId === 'profile') return true;
    return false;
  }

  const unionSet = new Set<HrmsModuleId>();
  for (const r of effectiveRoles) {
    for (const m of ROLE_MODULE_PERMISSIONS[r] || ROLE_MODULE_PERMISSIONS.EMPLOYEE) {
      unionSet.add(m);
    }
  }
  const allowedList = Array.from(unionSet);

  // 1. Strict base check by role
  if (!allowedList.includes(moduleId as HrmsModuleId)) {
    return false;
  }

  // 2. Dynamic check if the profile API provides dynamic module entitlements
  const extraUser = user as User & {
    allowedModules?: unknown[];
    modules?: unknown[];
    accessibleModules?: unknown[];
    modulePermissions?: unknown[];
  };
  const dynamicModules =
    extraUser.allowedModules ||
    extraUser.modules ||
    extraUser.accessibleModules ||
    extraUser.modulePermissions;

  if (Array.isArray(dynamicModules) && dynamicModules.length > 0) {
    const normDynamic = dynamicModules.map((m) => {
      if (m && typeof m === 'object') {
        const entry = m as { key?: unknown; name?: unknown };
        return String(entry.key || entry.name || '').toLowerCase().trim();
      }
      return String(m).toLowerCase().trim();
    });
    const matches = normDynamic.some((m: string) => {
      if (m === moduleId.toLowerCase()) return true;
      if (moduleId === 'employees' && (m === 'staff' || m === 'users' || m === 'directory')) return true;
      if (moduleId === 'attendance' && (m === 'roster' || m === 'shifts' || m === 'tracker')) return true;
      if (moduleId === 'leaves' && (m === 'leave' || m === 'leave-types' || m === 'requests')) return true;
      if (moduleId === 'organization' && (m === 'departments' || m === 'teams' || m === 'department' || m === 'team')) return true;
      if (moduleId === 'payroll' && (m === 'salaries' || m === 'salary' || m === 'payslips')) return true;
      if (moduleId === 'payslips' && (m === 'payroll' || m === 'salary' || m === 'payslip')) return true;
      if (moduleId === 'recruitment' && (m === 'openings' || m === 'applications' || m === 'jobs' || m === 'candidates')) return true;
      if (moduleId === 'resignations' && (m === 'resignation' || m === 'clearance')) return true;
      if (moduleId === 'announcements' && (m === 'notices' || m === 'noticeboard' || m === 'board' || m === 'notice')) return true;
      if (moduleId === 'documents' && (m === 'document' || m === 'files')) return true;
      if (moduleId === 'chat' && (m === 'messages' || m === 'messaging')) return true;
      if (moduleId === 'meetings' && (m === 'chat' || m === 'meeting' || m === 'meet' || m === 'video')) return true;
      if (moduleId === 'meetings' && (m === 'meeting' || m === 'meet' || m === 'video')) return true;
      if (moduleId === 'calendar' && (m === 'holidays' || m === 'holiday')) return true;
      if (moduleId === 'reports' && (m === 'analytics' || m === 'reporting')) return true;
      if (moduleId === 'settings' && (m === 'config' || m === 'preferences')) return true;
      if (moduleId === 'profile' && (m === 'user' || m === 'my-profile')) return true;
      if (moduleId === 'tasks' && (m === 'task' || m === 'projects' || m === 'project' || m === 'tasks-projects' || m === 'tasks & projects' || m === 'performance')) return true;
      return false;
    });
    if (!matches) return false;
  }

  return true;
}

function userHasPermissionKey(user: User | null | undefined, ...keys: string[]): boolean | null {
  if (!user) return false;
  const role = normalizeRoleKey(user.role);
  if (role === 'SUPER_ADMIN') return false;
  if (role === 'ADMIN') return true;
  const custom = (user as User & { customPermissions?: string[] | null }).customPermissions;
  if (Array.isArray(custom)) {
    return keys.some((k) => custom.includes(k));
  }
  const hasCustomAccess = Boolean((user as User & { hasCustomAccess?: boolean }).hasCustomAccess);
  if (Array.isArray(user.permissions) && (user.permissions.length > 0 || hasCustomAccess)) {
    const set = new Set(user.permissions.map((p) => (typeof p === 'string' ? p : p.key)));
    return keys.some((k) => set.has(k));
  }
  return null;
}

/**
 * Returns whether user is permitted to punch in/out (Clock or break: Employee, HR, Manager).
 * Admin and Super Admin cannot punch as per backend API collection.
 */
export function canUseFaceSelfie(user?: User | null): boolean {
  if (!user) return false;
  return userHasPermissionKey(user, 'face.recognition') === true;
}

export function canUseFaceClock(user?: User | null): boolean {
  if (!user) return false;
  if ((user as User & { faceKioskOnly?: boolean }).faceKioskOnly) return true;
  const role = normalizeRoleKey(user.role);
  if (role === 'SUPER_ADMIN') return false;
  if (role === 'ADMIN') return true;
  return userHasPermissionKey(user, 'face.clock') === true;
}

export function canUserPunch(user?: User | null): boolean {
  if (!user) return false;
  const role = normalizeRoleKey(user.role);
  if (role === 'ADMIN' || role === 'SUPER_ADMIN') return false;
  const perm = userHasPermissionKey(user, 'attendance.own');
  if (perm !== null) return perm;
  return role === 'EMPLOYEE' || role === 'HR' || role === 'MANAGER' || role === 'TEAM_LEADER' || role === 'SUPERVISOR';
}

export function canApplyOwnLeave(user?: User | null): boolean {
  if (!user) return false;
  const role = normalizeRoleKey(user.role);
  if (role === 'ADMIN' || role === 'SUPER_ADMIN') return false;
  const perm = userHasPermissionKey(user, 'leave.apply');
  if (perm !== null) return perm;
  return true;
}

export function hasModuleAction(
  user: User | null | undefined,
  moduleId: string,
  action: 'view' | 'create' | 'edit' | 'delete' | 'approve' | 'manage',
  fallbackPermKeys?: string[],
): boolean {
  if (!user) return false;
  const role = normalizeRoleKey(user.role);
  if (role === 'ADMIN' || role === 'SUPER_ADMIN') return true;
  const matrix = user.permissionMatrix;
  if (matrix && typeof matrix === 'object') {
    const modEntry = matrix[moduleId];
    if (Array.isArray(modEntry)) {
      return modEntry.includes(action) || modEntry.includes('manage');
    }
    if (modEntry && typeof modEntry === 'object' && action in modEntry) {
      return Boolean(modEntry[action] || modEntry.manage);
    }
  }
  if (fallbackPermKeys?.length) {
    const perm = userHasPermissionKey(user, ...fallbackPermKeys);
    if (perm !== null) return perm;
  }
  return false;
}

/**
 * Returns whether user can create staff/users in Directory (Admin and HR only).
 */
export function canCreateUser(user?: User | null): boolean {
  if (!user) return false;
  const role = normalizeRoleKey(user.role);
  if (role === 'ADMIN' || role === 'SUPER_ADMIN') return true;
  if (user.permissionMatrix?.[ 'employees' ]) {
    return hasModuleAction(user, 'employees', 'create', ['users.manage']);
  }
  const perm = userHasPermissionKey(user, 'users.manage');
  if (perm !== null) return perm;
  return false;
}

/**
 * Returns whether user can delete staff/users in Directory (Admin and HR only as per requirements).
 */
export function canDeleteUser(user?: User | null): boolean {
  if (!user) return false;
  const role = normalizeRoleKey(user.role);
  if (role === 'ADMIN' || role === 'SUPER_ADMIN') return true;
  if (user.permissionMatrix?.['employees']) {
    return hasModuleAction(user, 'employees', 'delete', ['users.manage']);
  }
  const perm = userHasPermissionKey(user, 'users.manage');
  if (perm !== null) return perm;
  return role === 'HR';
}

/**
 * Returns whether user can approve or reject leaves (Admin, Super Admin, HR only).
 */
export function canApproveRejectLeave(user?: User | null): boolean {
  if (!user) return false;
  const role = normalizeRoleKey(user.role);
  if (role === 'ADMIN' || role === 'SUPER_ADMIN' || role === 'TEAM_LEADER' || role === 'SUPERVISOR') return true;
  const custom = (user as User & { customPermissions?: string[] | null }).customPermissions;
  if (Array.isArray(custom) && custom.length > 0) {
    return custom.includes('leave.manage');
  }
  if (user.hasCustomAccess && Array.isArray(user.permissions)) {
    return userHasPermissionKey(user, 'leave.manage') === true;
  }
  if (role === 'HR') return true;
  const perm = userHasPermissionKey(user, 'leave.manage');
  if (perm !== null) return perm;
  return false;
}

/**
 * Returns whether user has administrative rights to manage resignation notice periods and clearance
 */
export function canManageResignations(user?: User | null): boolean {
  if (!user) return false;
  const perm = userHasPermissionKey(user, 'users.manage', 'leave.manage');
  if (perm !== null) return perm;
  const role = normalizeRoleKey(user.role);
  return role === 'ADMIN' || role === 'SUPER_ADMIN' || role === 'HR';
}

/**
 * Returns whether user can manage (create, edit, delete) leave types (Admin, Super Admin, HR)
 */
export function canManageLeaveTypes(user?: User | null): boolean {
  if (!user) return false;
  const perm = userHasPermissionKey(user, 'leave.type.manage');
  if (perm !== null) return perm;
  const role = normalizeRoleKey(user.role);
  return role === 'ADMIN' || role === 'SUPER_ADMIN' || role === 'HR';
}

/**
 * Returns whether user can publish or delete notices/announcements (Admin, Super Admin, HR, Manager).
 * Employee can view and dismiss notices, but cannot create or delete board notices.
 */
export function canManageNotices(user?: User | null): boolean {
  if (!user) return false;
  const perm = userHasPermissionKey(user, 'users.manage', 'team.manage', 'company.manage');
  if (perm !== null) return perm;
  const role = normalizeRoleKey(user.role);
  return role === 'ADMIN' || role === 'SUPER_ADMIN';
}

/**
 * Returns whether user can create or delete tasks (Admin, Super Admin, HR, Manager).
 * Employee can view and edit task status, but cannot create or delete tasks.
 */
export function canManageTasks(user?: User | null): boolean {
  if (!user) return false;
  const role = normalizeRoleKey(user.role);
  const rolesList = Array.isArray(user.roles) ? user.roles.map((r) => normalizeRoleKey(r)) : [];
  const allRoles = new Set([role, ...rolesList]);
  if (
    allRoles.has('ADMIN') ||
    allRoles.has('SUPER_ADMIN') ||
    allRoles.has('TEAM_LEADER') ||
    allRoles.has('SUPERVISOR')
  ) {
    return true;
  }
  const custom = (user as User & { customPermissions?: string[] | null }).customPermissions;
  if (Array.isArray(custom) && custom.length > 0) {
    return custom.includes('task.manage');
  }
  if (user.hasCustomAccess && Array.isArray(user.permissions)) {
    return userHasPermissionKey(user, 'task.manage') === true;
  }
  if (role === 'MANAGER') return true;
  const perm = userHasPermissionKey(user, 'task.manage');
  if (perm !== null) return perm;
  return false;
}

/**
 * Returns whether user can manage organization structure (Departments, Teams) (Admin, Super Admin, Manager).
 */
export function canManageOrganization(user?: User | null): boolean {
  if (!user) return false;
  const perm = userHasPermissionKey(user, 'department.manage', 'team.manage');
  if (perm !== null) return perm;
  const role = normalizeRoleKey(user.role);
  return role === 'ADMIN' || role === 'SUPER_ADMIN' || role === 'MANAGER' || role === 'TEAM_LEADER' || role === 'SUPERVISOR';
}

/**
 * Returns whether user can manage recruitment (Jobs, Candidates, Applications, Offers) (Admin, Super Admin, HR).
 */
export function canManageRecruitment(user?: User | null): boolean {
  if (!user) return false;
  const perm = userHasPermissionKey(user, 'recruitment.manage');
  if (perm !== null) return perm;
  const role = normalizeRoleKey(user.role);
  return role === 'ADMIN' || role === 'SUPER_ADMIN' || role === 'HR';
}

/**
 * Returns whether user can manage payroll (Generate payroll, set salary, mark paid) (Admin, Super Admin, HR).
 * Employee and Manager can only view their personal payslips.
 */
export function canManagePayroll(user?: User | null): boolean {
  if (!user) return false;
  const perm = userHasPermissionKey(user, 'payroll.manage');
  if (perm !== null) return perm;
  const role = normalizeRoleKey(user.role);
  return role === 'ADMIN' || role === 'SUPER_ADMIN' || role === 'HR';
}

/**
 * Returns whether user can configure attendance settings or biometric sync (Admin, Super Admin, HR).
 */
export function canManageAttendanceSettings(user?: User | null): boolean {
  if (!user) return false;
  const perm = userHasPermissionKey(user, 'attendance.manage');
  if (perm !== null) return perm;
  const role = normalizeRoleKey(user.role);
  return role === 'ADMIN' || role === 'SUPER_ADMIN' || role === 'HR';
}

/**
 * Returns whether user can create or delete group chats (Admin, Super Admin, HR, Manager).
 */
export function canManageChatGroups(user?: User | null): boolean {
  if (!user) return false;
  const perm = userHasPermissionKey(user, 'team.manage', 'users.manage');
  if (perm !== null) return perm;
  const role = normalizeRoleKey(user.role);
  return role === 'ADMIN' || role === 'SUPER_ADMIN';
}

/**
 * Returns the complete list of allowed modules for a given user
 */
export function getAllowedModulesForUser(user?: User | null): HrmsModuleId[] {
  if (!user) return [];
  const effectiveRoles = getEffectiveRoles(user);
  const customModules = (user as User & { customModules?: string[] | null }).customModules;
  const dynamicModules = (user as User & { allowedModules?: string[] }).allowedModules;
  const hasCustomAccess = Boolean((user as User & { hasCustomAccess?: boolean }).hasCustomAccess);
  if (
    (Array.isArray(customModules) ||
      (Array.isArray(dynamicModules) && (dynamicModules.length > 0 || hasCustomAccess))) &&
    !effectiveRoles.includes('ADMIN') &&
    !effectiveRoles.includes('SUPER_ADMIN')
  ) {
    const allIds = CUSTOMIZABLE_MODULES.map((m) => m.id);
    return allIds.filter((m) => isModuleAllowedForUser(m, user));
  }
  const unionSet = new Set<HrmsModuleId>();
  for (const r of effectiveRoles) {
    for (const m of ROLE_MODULE_PERMISSIONS[r] || ROLE_MODULE_PERMISSIONS.EMPLOYEE) {
      unionSet.add(m);
    }
  }
  return Array.from(unionSet).filter((m) => isModuleAllowedForUser(m, user));
}
