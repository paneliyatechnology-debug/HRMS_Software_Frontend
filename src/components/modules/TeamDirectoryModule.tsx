'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Briefcase,
  Building2,
  Calendar,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  Loader2,
  Mail,
  MessageSquare,
  Phone,
  ArrowRight,
  Search,
  User,
  UserRound,
  Users,
  UsersRound,
} from 'lucide-react';
import { Employee } from '../../types/hrms';
import { useAuth } from '../../context/AuthContext';
import { api } from '../../lib/api';
import { getSharpAvatarUrl } from '../../lib/imageUtils';
import { useCompanyLive } from '../../lib/useCompanyLive';
import { ThemedSelect } from '../common/ThemedControls';

interface TeamDirectoryModuleProps {
  employees?: Employee[];
  onOpenChatWithEmployee?: (employeeId: string, meta?: { name?: string; email?: string }) => void;
}

interface DirectoryPerson {
  id: string;
  name: string;
  role: string;
  designation: string;
  department: string;
  teamName: string;
  teamNames: string[];
  reportingManagerName: string;
  status: string;
  employeeCode?: string;
  joiningDate?: string;
  phone?: string;
  email?: string;
  avatarUrl?: string;
}

type DirectoryTab = 'all' | 'department' | 'team';

export const TeamDirectoryModule: React.FC<TeamDirectoryModuleProps> = ({
  employees = [],
  onOpenChatWithEmployee,
}) => {
  const { user } = useAuth();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [people, setPeople] = useState<DirectoryPerson[]>([]);
  const [departmentsMeta, setDepartmentsMeta] = useState<string[]>([]);
  const [designationsMeta, setDesignationsMeta] = useState<string[]>([]);
  const [teamsMeta, setTeamsMeta] = useState<Array<{ name: string; leaderName?: string; memberIds: Set<string>; memberNames: Set<string> }>>([]);

  const [activeTab, setActiveTab] = useState<DirectoryTab>('all');
  const [searchInput, setSearchInput] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');
  const [deptFilter, setDeptFilter] = useState('All');
  const [desigFilter, setDesigFilter] = useState('All');
  const [teamFilter, setTeamFilter] = useState('All');
  const [statusFilter, setStatusFilter] = useState('All');
  const [page, setPage] = useState(1);
  const [selectedPerson, setSelectedPerson] = useState<DirectoryPerson | null>(null);
  const [profileTab, setProfileTab] = useState<'overview' | 'team'>('overview');
  const [copiedId, setCopiedId] = useState(false);

  useEffect(() => {
    if (selectedPerson) {
      window.dispatchEvent(
        new CustomEvent('hrms_header_subroute', {
          detail: {
            title: selectedPerson.name || 'Employee Profile',
            onBack: () => setSelectedPerson(null),
          },
        })
      );
    } else {
      window.dispatchEvent(new CustomEvent('hrms_header_subroute', { detail: null }));
    }
  }, [selectedPerson]);

  const PAGE_SIZE = 10;

  const normalizeRoleLabel = (rawRole?: string) => {
    const r = String(rawRole || 'EMPLOYEE').trim().toUpperCase();
    if (r === 'ADMIN' || r === 'COMPANY_ADMIN' || r === 'ORG_ADMIN') return 'Admin';
    if (r === 'HR' || r === 'HR_ADMIN') return 'HR';
    if (r === 'TEAM_LEADER' || r === 'SUPERVISOR' || r === 'TEAM_LEAD' || r === 'LEAD') return 'Team Leader';
    if (r === 'MANAGER') return 'Manager';
    return 'Employee';
  };

  const loadDirectory = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [myTeamsRes, allTeamsRes, deptsRes, desigsRes, directRes, staffRes, dashRes, companyRes, directoryUsersRes] = await Promise.all([
        api.listMyTeams().catch(() => null),
        api.listTeams().catch(() => null),
        api.getDepartments().catch(() => []),
        api.getDesignations().catch(() => []),
        api.listDirectChats().catch(() => null),
        api.listStaffThreads().catch(() => null),
        api.getDashboard().catch(() => null),
        api.getMyCompany().catch(() => null),
        api.listCompanyDirectory().catch(() => []),
      ]);

      const extractList = (res: any, key?: string) => {
        if (Array.isArray(res)) return res;
        if (key && Array.isArray(res?.[key])) return res[key];
        if (Array.isArray(res?.data)) return res.data;
        if (Array.isArray(res?.items)) return res.items;
        return [];
      };

      const pickAvatar = (obj: any): string => {
        if (!obj || typeof obj !== 'object') return '';
        const candidates = [
          obj.avatarUrl,
          obj.avatar,
          obj.profilePhoto,
          obj.photoUrl,
          obj.image,
          obj.imageUrl,
          obj.profileImage,
          obj.avatar_url,
          obj.user?.avatarUrl,
          obj.user?.avatar,
          obj.user?.profilePhoto,
          obj.employee?.avatarUrl,
          obj.employee?.avatar,
          obj.employee?.profilePhoto,
        ];
        for (const c of candidates) {
          if (typeof c === 'string' && c.trim()) return c.trim();
        }
        return '';
      };

      const avatarByIdOrName = new Map<string, string>();
      const registerAvatar = (obj: any) => {
        const url = pickAvatar(obj);
        if (!url) return;
        const ids = [obj?.userId, obj?.id, obj?.employeeId, obj?.user?.id, obj?.employee?.id].filter(Boolean);
        for (const id of ids) avatarByIdOrName.set(String(id).trim().toLowerCase(), url);
        const nm = String(
          obj?.name ||
            `${obj?.firstName || obj?.user?.firstName || ''} ${obj?.lastName || obj?.user?.lastName || ''}`
        )
          .trim()
          .toLowerCase();
        if (nm) avatarByIdOrName.set(nm, url);
      };

      const rawTeams = [...extractList(allTeamsRes, 'teams'), ...extractList(myTeamsRes, 'teams')];
      const teamMap = new Map<string, { name: string; leaderName?: string; departmentName?: string; memberIds: Set<string>; memberNames: Set<string> }>();
      for (const t of rawTeams) {
        if (t?.leader) registerAvatar(t.leader);
        const tName = String(t?.name || '').trim();
        if (!tName) continue;
        const existing = teamMap.get(tName.toLowerCase()) || {
          name: tName,
          leaderName:
            t?.leaderName ||
            (t?.leader ? `${t.leader.firstName || ''} ${t.leader.lastName || ''}`.trim() || t.leader.name : '') ||
            t?.managerName ||
            '',
          departmentName: t?.departmentName || t?.department?.name || '',
          memberIds: new Set<string>(),
          memberNames: new Set<string>(),
        };
        const leaderIds = [t?.leaderId, t?.leader?.userId, t?.leader?.employeeId, t?.leader?.id]
          .filter(Boolean)
          .map((v) => String(v).trim());
        leaderIds.forEach((lid) => existing.memberIds.add(lid));
        if (existing.leaderName) existing.memberNames.add(existing.leaderName.trim().toLowerCase());

        const members = Array.isArray(t?.members) ? t.members : [];
        for (const m of members) {
          registerAvatar(m);
          const mIds = [m?.userId, m?.employeeId, m?.id, m?.user?.id, m?.employee?.id]
            .filter(Boolean)
            .map((v) => String(v).trim());
          const mName = String(
            m?.name || `${m?.firstName || m?.user?.firstName || ''} ${m?.lastName || m?.user?.lastName || ''}`
          )
            .trim()
            .toLowerCase();
          mIds.forEach((mid) => existing.memberIds.add(mid));
          if (mName) existing.memberNames.add(mName);
        }
        teamMap.set(tName.toLowerCase(), existing);
      }
      const parsedTeams = Array.from(teamMap.values());
      setTeamsMeta(parsedTeams);

      const rawDepts = extractList(deptsRes, 'departments')
        .map((d: any) => String(d?.name || d?.departmentName || d || '').trim())
        .filter(Boolean);
      setDepartmentsMeta(Array.from(new Set(rawDepts)));

      const rawDesigs = extractList(desigsRes, 'designations')
        .map((d: any) => String(d?.title || d?.name || d || '').trim())
        .filter(Boolean);
      setDesignationsMeta(Array.from(new Set(rawDesigs)));

      const directList = extractList(directRes);
      const staffList = extractList(staffRes, 'staff');
      const dashStaff = Array.isArray((dashRes as any)?.employees) ? (dashRes as any).employees : [];
      const userCompId = String((user as any)?.companyId || '').trim();
      const directoryUsers = (Array.isArray(directoryUsersRes) ? directoryUsersRes : []).filter((u: any) =>
        !userCompId || !u?.companyId || String(u.companyId) === userCompId
      );

      employees.forEach(registerAvatar);
      directoryUsers.forEach(registerAvatar);
      dashStaff.forEach(registerAvatar);
      directList.forEach(registerAvatar);
      staffList.forEach(registerAvatar);

      const findTeamsForPerson = (ids: string[], fullName: string, fallbackTeam?: string) => {
        const lowerName = fullName.trim().toLowerCase();
        const matched: Array<{ name: string; leaderName: string }> = [];
        const seen = new Set<string>();

        if (fallbackTeam && String(fallbackTeam).trim() && String(fallbackTeam).trim() !== 'Unassigned') {
          const clean = String(fallbackTeam).trim();
          seen.add(clean.toLowerCase());
          matched.push({ name: clean, leaderName: '' });
        }

        for (const tm of parsedTeams) {
          if (ids.some((id) => tm.memberIds.has(id)) || (lowerName && tm.memberNames.has(lowerName))) {
            const key = tm.name.toLowerCase();
            if (!seen.has(key)) {
              seen.add(key);
              matched.push({ name: tm.name, leaderName: tm.leaderName || '' });
            }
          }
        }

        const primary =
          matched.find((m) => m.name.toLowerCase() !== 'company chat') || matched[0] || null;
        return {
          teamName: primary?.name || '',
          teamNames: matched.map((m) => m.name),
          leaderName: primary?.leaderName || matched.find((m) => m.leaderName)?.leaderName || '',
        };
      };

      const byKey = new Map<string, DirectoryPerson>();
      const upsert = (raw: any) => {
        if (!raw) return;
        const ids = [raw.userId, raw.id, raw.employeeId, raw.user?.id, raw.employee?.id]
          .filter(Boolean)
          .map((v) => String(v).trim());
        const id = ids[0] || '';
        const name = String(
          raw.name ||
            `${raw.firstName || raw.user?.firstName || ''} ${raw.lastName || raw.user?.lastName || ''}`
        ).trim();
        if (!id && !name) return;

        const lowerName = name.toLowerCase();
        const matchedEntry = Array.from(byKey.entries()).find(
          ([k, v]) => ids.includes(k) || ids.includes(v.id) || (lowerName && v.name.toLowerCase() === lowerName)
        );
        const key = matchedEntry ? matchedEntry[0] : (id || lowerName);
        const existing = matchedEntry ? matchedEntry[1] : byKey.get(key);
        const roleLabel = normalizeRoleLabel(raw.role || raw.user?.role);

        const teamMatch = findTeamsForPerson(ids, name, raw.teamName || raw.team?.name);
        const designation =
          String(raw.designationTitle || raw.designation?.title || raw.designation || raw.jobTitle || existing?.designation || '').trim() ||
          roleLabel;
        const department =
          String(raw.departmentName || raw.department?.name || existing?.department || '').trim() || 'General';
        const reportingManagerName =
          String(raw.reportingManagerName || existing?.reportingManagerName || teamMatch.leaderName || '').trim() ||
          'Not assigned';
        const mergedTeamNames = Array.from(
          new Set([...(existing?.teamNames || []), ...teamMatch.teamNames].filter(Boolean))
        );
        const primaryTeam =
          mergedTeamNames.find((t) => t.toLowerCase() !== 'company chat') ||
          mergedTeamNames[0] ||
          teamMatch.teamName ||
          existing?.teamName ||
          'Unassigned';
        const teamName = primaryTeam;
        const status = String(raw.status || existing?.status || 'Active').trim();
        const resolvedAvatar =
          pickAvatar(raw) ||
          ids.map((cid) => avatarByIdOrName.get(cid.toLowerCase())).find(Boolean) ||
          (lowerName ? avatarByIdOrName.get(lowerName) : undefined) ||
          existing?.avatarUrl;

        byKey.set(key, {
          id: id || existing?.id || key,
          name: name || existing?.name || 'Staff Member',
          role: roleLabel,
          designation,
          department,
          teamName,
          teamNames: mergedTeamNames,
          reportingManagerName,
          status,
          employeeCode: raw.employeeCode || raw.employee?.employeeCode || raw.user?.employeeCode || existing?.employeeCode,
          joiningDate: raw.joiningDate || raw.employee?.joiningDate || raw.createdAt || existing?.joiningDate,
          phone: raw.phone || raw.mobile || raw.user?.phone || raw.employee?.phone || existing?.phone,
          email: raw.email || raw.user?.email || existing?.email,
          avatarUrl: resolvedAvatar,
        });
      };

      employees.forEach(upsert);
      directoryUsers.forEach(upsert);
      dashStaff.forEach(upsert);
      directList.forEach(upsert);
      staffList.forEach(upsert);
      for (const team of rawTeams) {
        if (String(team?.name || '').trim().toLowerCase() === 'company chat') continue;
        if (Array.isArray(team?.members)) {
          team.members.forEach((m: any) => upsert({ ...m, teamName: team.name }));
        }
      }

      if (user) {
        upsert({
          id: user.employeeId || user.id,
          userId: user.id,
          name: `${user.firstName || ''} ${user.lastName || ''}`.trim() || user.email,
          role: user.role,
          designationTitle: (user as any).designationTitle,
          departmentName: (user as any).departmentName,
          reportingManagerName: (user as any).reportingManagerName,
          email: user.email,
          avatarUrl: user.avatarUrl,
          status: 'Active',
        });
      }

      // Enrich colleagues lacking avatarUrl or profile details via GET /users/:id when permitted by backend
      const baseList = Array.from(byKey.values());
      const adminCompanyAvatar = (companyRes as any)?.adminAvatarUrl || '';
      const needProfileFetch = baseList.filter((p) => p.id && !p.avatarUrl);
      if (needProfileFetch.length > 0) {
        const fetchedUsers = await Promise.all(
          needProfileFetch.map((p) =>
            api
              .getUser(p.id)
              .then((res: any) => ({ personId: p.id, raw: res?.data?.user || res?.user || res?.data || res }))
              .catch(() => null)
          )
        );
        for (const item of fetchedUsers) {
          if (item?.raw) upsert({ ...item.raw, id: item.raw.id || item.personId });
        }
      }

      const roleUpper = String(user?.role || '').toUpperCase();
      const isTeamLeaderOnly = roleUpper === 'TEAM_LEADER' || roleUpper === 'SUPERVISOR';
      const ownTeamNames = new Set(
        parsedTeams
          .filter((t) => t.name.toLowerCase() !== 'company chat')
          .map((t) => t.name.toLowerCase())
      );

      const finalPeople = Array.from(byKey.values())
        .filter((p) => {
          if (!isTeamLeaderOnly || ownTeamNames.size === 0) return true;
          return p.teamNames.some((tn) => ownTeamNames.has(tn.toLowerCase()));
        })
        .map((p) => {
          if (!p.avatarUrl && p.role === 'Admin' && adminCompanyAvatar) {
            return { ...p, avatarUrl: adminCompanyAvatar };
          }
          return p;
        });

      setPeople(finalPeople);
    } catch (err: any) {
      setError(err?.message || 'Unable to load company directory.');
    } finally {
      setLoading(false);
    }
  }, [employees, user]);

  useEffect(() => {
    void loadDirectory();
    const onEmpUpdate = () => void loadDirectory();
    window.addEventListener('hrms_employees_updated', onEmpUpdate);
    return () => {
      window.removeEventListener('hrms_employees_updated', onEmpUpdate);
    };
  }, [loadDirectory]);

  useCompanyLive(['all', 'employees', 'organization', 'settings'], () => {
    void loadDirectory();
  });

  const departmentOptions = useMemo(() => {
    const set = new Set<string>(departmentsMeta);
    people.forEach((p) => {
      if (p.department) set.add(p.department);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [departmentsMeta, people]);

  const designationOptions = useMemo(() => {
    const set = new Set<string>(designationsMeta);
    people.forEach((p) => {
      if (p.designation) set.add(p.designation);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [designationsMeta, people]);

  const teamOptions = useMemo(() => {
    const set = new Set<string>(
      teamsMeta
        .map((t) => t.name)
        .filter((name) => name && name.trim().toLowerCase() !== 'company chat')
    );
    people.forEach((p) => {
      if (p.teamName && p.teamName !== 'Unassigned' && p.teamName.trim().toLowerCase() !== 'company chat') {
        set.add(p.teamName);
      }
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [teamsMeta, people]);

  const activeCount = useMemo(
    () => people.filter((p) => p.status.toLowerCase() === 'active').length,
    [people]
  );

  const filteredPeople = useMemo(() => {
    const q = appliedSearch.trim().toLowerCase();
    const deptQ = deptFilter.trim().toLowerCase();
    const desigQ = desigFilter.trim().toLowerCase();
    const teamQ = teamFilter.trim().toLowerCase();
    const statusQ = statusFilter.trim().toLowerCase();
    return people
      .filter((p) => {
        if (deptFilter !== 'All' && p.department.trim().toLowerCase() !== deptQ) return false;
        if (desigFilter !== 'All' && p.designation.trim().toLowerCase() !== desigQ) return false;
        if (teamFilter !== 'All') {
          const matchesTeam =
            p.teamName.trim().toLowerCase() === teamQ ||
            p.teamNames.some((t) => t.trim().toLowerCase() === teamQ);
          if (!matchesTeam) return false;
        }
        if (statusFilter !== 'All' && p.status.trim().toLowerCase() !== statusQ) return false;
        if (!q) return true;
        return (
          p.name.toLowerCase().includes(q) ||
          p.designation.toLowerCase().includes(q) ||
          p.department.toLowerCase().includes(q) ||
          p.teamName.toLowerCase().includes(q) ||
          p.teamNames.some((t) => t.toLowerCase().includes(q)) ||
          p.reportingManagerName.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [people, appliedSearch, deptFilter, desigFilter, teamFilter, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredPeople.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const paginatedPeople = useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE;
    return filteredPeople.slice(start, start + PAGE_SIZE);
  }, [filteredPeople, safePage]);

  useEffect(() => {
    setPage(1);
  }, [appliedSearch, deptFilter, desigFilter, teamFilter, statusFilter]);

  const departmentBreakdown = useMemo(() => {
    return departmentOptions.map((dept) => ({
      name: dept,
      count: people.filter((p) => p.department === dept).length,
    }));
  }, [departmentOptions, people]);

  const designationBreakdown = useMemo(() => {
    return designationOptions.map((desig) => ({
      name: desig,
      count: people.filter((p) => p.designation === desig).length,
    }));
  }, [designationOptions, people]);

  const teamBreakdown = useMemo(() => {
    return teamOptions.map((tm) => {
      const meta = teamsMeta.find((t) => t.name === tm);
      const tmLower = tm.trim().toLowerCase();
      return {
        name: tm,
        leaderName: meta?.leaderName || 'Not assigned',
        count: people.filter(
          (p) =>
            p.teamName.trim().toLowerCase() === tmLower ||
            p.teamNames.some((t) => t.trim().toLowerCase() === tmLower)
        ).length,
      };
    });
  }, [teamOptions, teamsMeta, people]);

  const handleExportCsv = () => {
    const headers = ['Name', 'Designation', 'Department', 'Team', 'Reports To', 'Status'];
    const rows = filteredPeople.map((p) => [
      p.name,
      p.designation,
      p.department,
      p.teamName,
      p.reportingManagerName,
      p.status,
    ]);
    const csv = [headers, ...rows]
      .map((row) => row.map((cell) => `"${String(cell || '').replace(/"/g, '""')}"`).join(','))
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'company-directory.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const applySearchNow = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setAppliedSearch(searchInput);
    setActiveTab('all');
  };

  const startIdx = filteredPeople.length === 0 ? 0 : (safePage - 1) * PAGE_SIZE + 1;
  const endIdx = Math.min(safePage * PAGE_SIZE, filteredPeople.length);

  const openProfile = (person: DirectoryPerson) => {
    setSelectedPerson(person);
    setProfileTab('overview');
    setCopiedId(false);
  };

  const formatJoinDate = (rawDate?: string) => {
    if (!rawDate) return 'Not available';
    const dt = new Date(rawDate);
    if (Number.isNaN(dt.getTime())) return rawDate;
    return dt.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
  };

  if (selectedPerson) {
    const personInitials =
      selectedPerson.name
        .split(' ')
        .filter(Boolean)
        .map((p) => p[0])
        .join('')
        .slice(0, 2)
        .toUpperCase() || 'E';
    const isPersonActive = selectedPerson.status.toLowerCase() === 'active';
    const isSelfPerson =
      selectedPerson.id === user?.id ||
      selectedPerson.id === user?.employeeId ||
      selectedPerson.name.toLowerCase() ===
        `${user?.firstName || ''} ${user?.lastName || ''}`.trim().toLowerCase();

    const managerPerson =
      selectedPerson.reportingManagerName && selectedPerson.reportingManagerName !== 'Not assigned'
        ? people.find(
            (p) => p.name.toLowerCase() === selectedPerson.reportingManagerName.toLowerCase()
          ) || null
        : null;

    const peerColleagues = people.filter(
      (p) =>
        p.id !== selectedPerson.id &&
        ((selectedPerson.teamName !== 'Unassigned' && p.teamName === selectedPerson.teamName) ||
          (selectedPerson.department && p.department === selectedPerson.department))
    );

    return (
      <div className="min-h-[calc(100dvh-64px)] w-full bg-white p-4 sm:p-6 space-y-4 animate-in fade-in">
        {/* Back Button */}
        <div>
          <button
            type="button"
            onClick={() => setSelectedPerson(null)}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-white border border-emerald-200/90 text-xs font-semibold text-[#1b4332] hover:bg-emerald-50 shadow-2xs transition cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Directory</span>
          </button>
        </div>

        {/* 2-Column In-Page Profile View */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Left Summary Card */}
          <div className="lg:col-span-4 relative rounded-3xl border border-slate-200/80 bg-white shadow-sm overflow-hidden">
            <div
              className="absolute inset-x-0 bottom-0 h-28 pointer-events-none"
              style={{
                background:
                  'linear-gradient(160deg, rgba(255,255,255,0) 20%, rgba(216,243,220,0.55) 65%, rgba(45,106,79,0.22) 100%)',
              }}
            />

            <div className="relative p-6 space-y-5">
              {/* Photo & Identity */}
              <div className="flex flex-col items-center text-center">
                {selectedPerson.avatarUrl ? (
                  <img
                    src={getSharpAvatarUrl(selectedPerson.avatarUrl, 240)}
                    alt={selectedPerson.name}
                    className="w-24 h-24 rounded-full object-cover border-4 border-white shadow-md"
                  />
                ) : (
                  <div className="w-24 h-24 rounded-full bg-[#d8f3dc] border-4 border-white shadow-md text-[#1b4332] text-2xl font-bold flex items-center justify-center">
                    {personInitials}
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-center gap-2 mt-3.5">
                  <h2 className="text-lg font-extrabold text-slate-900">{selectedPerson.name}</h2>
                  <span
                    className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${
                      isPersonActive
                        ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                        : 'bg-slate-100 text-slate-600 border border-slate-200'
                    }`}
                  >
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${isPersonActive ? 'bg-emerald-500' : 'bg-slate-400'}`}
                    />
                    <span>{selectedPerson.status || 'Active'}</span>
                  </span>
                </div>
                <p className="text-xs font-medium text-slate-500 mt-0.5">{selectedPerson.designation}</p>

                {/* Circular Quick Action Row */}
                <div className="flex items-center justify-center gap-2.5 mt-4">
                  {selectedPerson.email && (
                    <a
                      href={`mailto:${selectedPerson.email}`}
                      title={`Email ${selectedPerson.email}`}
                      className="w-9 h-9 rounded-full bg-slate-50 border border-slate-200 text-[#1b4332] hover:bg-emerald-50 hover:border-emerald-300 flex items-center justify-center transition"
                    >
                      <Mail className="w-4 h-4" />
                    </a>
                  )}
                  {selectedPerson.phone && (
                    <a
                      href={`tel:${selectedPerson.phone}`}
                      title={`Call ${selectedPerson.phone}`}
                      className="w-9 h-9 rounded-full bg-slate-50 border border-slate-200 text-[#1b4332] hover:bg-emerald-50 hover:border-emerald-300 flex items-center justify-center transition"
                    >
                      <Phone className="w-4 h-4" />
                    </a>
                  )}
                  {!isSelfPerson && onOpenChatWithEmployee && (
                    <button
                      type="button"
                      onClick={() =>
                        onOpenChatWithEmployee(selectedPerson.id, {
                          name: selectedPerson.name,
                          email: selectedPerson.email,
                        })
                      }
                      title={`Chat with ${selectedPerson.name}`}
                      className="w-9 h-9 rounded-full bg-slate-50 border border-slate-200 text-[#1b4332] hover:bg-emerald-50 hover:border-emerald-300 flex items-center justify-center transition cursor-pointer"
                    >
                      <MessageSquare className="w-4 h-4" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      const val = selectedPerson.employeeCode || selectedPerson.email || selectedPerson.name;
                      navigator.clipboard?.writeText(val);
                      setCopiedId(true);
                      setTimeout(() => setCopiedId(false), 1800);
                    }}
                    title="Copy details"
                    className="w-9 h-9 rounded-full bg-slate-50 border border-slate-200 text-slate-600 hover:bg-emerald-50 hover:text-[#1b4332] hover:border-emerald-300 flex items-center justify-center transition cursor-pointer"
                  >
                    {copiedId ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {/* Left Meta Rows */}
              <div className="pt-4 border-t border-slate-100 space-y-3 text-xs">
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 rounded-lg text-[#1b4332] border border-[#b7e4c7] flex items-center justify-center shrink-0">
                    <Briefcase className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <span className="text-[11px] text-slate-400 block">Employee ID</span>
                    <span className="font-semibold text-slate-800 font-mono">
                      {selectedPerson.employeeCode || 'Not assigned'}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 rounded-lg text-[#1b4332] border border-[#b7e4c7] flex items-center justify-center shrink-0">
                    <Building2 className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <span className="text-[11px] text-slate-400 block">Department</span>
                    <span className="font-semibold text-slate-800 truncate block">{selectedPerson.department}</span>
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 rounded-lg text-[#1b4332] border border-[#b7e4c7] flex items-center justify-center shrink-0">
                    <Users className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <span className="text-[11px] text-slate-400 block">Team</span>
                    <span className="font-semibold text-slate-800 truncate block">{selectedPerson.teamName}</span>
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 rounded-lg text-[#1b4332] border border-[#b7e4c7] flex items-center justify-center shrink-0">
                    <User className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <span className="text-[11px] text-slate-400 block">Reporting Manager</span>
                    <span className="font-semibold text-slate-800 truncate block">
                      {selectedPerson.reportingManagerName}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Right Detailed Section */}
          <div className="lg:col-span-8 space-y-4">
            {/* Tabs Bar */}
            <div className="flex items-center gap-6 border-b border-slate-200 px-1">
              <button
                type="button"
                onClick={() => setProfileTab('overview')}
                className={`pb-2.5 text-xs sm:text-sm font-semibold border-b-2 transition cursor-pointer ${
                  profileTab === 'overview'
                    ? 'border-[#1b4332] text-[#1b4332]'
                    : 'border-transparent text-slate-500 hover:text-slate-800'
                }`}
              >
                Overview
              </button>
              <button
                type="button"
                onClick={() => setProfileTab('team')}
                className={`pb-2.5 text-xs sm:text-sm font-semibold border-b-2 transition cursor-pointer ${
                  profileTab === 'team'
                    ? 'border-[#1b4332] text-[#1b4332]'
                    : 'border-transparent text-slate-500 hover:text-slate-800'
                }`}
              >
                Team &amp; Peers ({peerColleagues.length})
              </button>
            </div>

            {profileTab === 'overview' ? (
              <>
                <div className="bg-white rounded-3xl border border-slate-200/80 shadow-xs p-5 sm:p-6 space-y-5">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">About</h3>
                    <p className="text-xs sm:text-[13px] text-slate-600 mt-1.5 leading-relaxed">
                      {selectedPerson.name} works as <strong className="text-slate-800">{selectedPerson.designation}</strong> in the{' '}
                      <strong className="text-slate-800">{selectedPerson.department}</strong> department
                      {selectedPerson.teamName !== 'Unassigned' ? ` (${selectedPerson.teamName})` : ''}.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-slate-100 text-xs">
                    <div className="flex items-center gap-3">
                      <div className="w-9 h-9 rounded-full bg-slate-100 text-slate-600 flex items-center justify-center shrink-0">
                        <Briefcase className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <span className="text-[11px] text-slate-400 block">Designation</span>
                        <span className="font-semibold text-slate-800 truncate block">{selectedPerson.designation}</span>
                      </div>
                    </div>

                    <div className="flex items-center gap-3">
                      <div className="w-9 h-9 rounded-full bg-slate-100 text-slate-600 flex items-center justify-center shrink-0">
                        <Building2 className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <span className="text-[11px] text-slate-400 block">Department</span>
                        <span className="font-semibold text-slate-800 truncate block">{selectedPerson.department}</span>
                      </div>
                    </div>

                    <div className="flex items-center gap-3">
                      <div className="w-9 h-9 rounded-full bg-slate-100 text-slate-600 flex items-center justify-center shrink-0">
                        <Users className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <span className="text-[11px] text-slate-400 block">Team</span>
                        <span className="font-semibold text-slate-800 truncate block">{selectedPerson.teamName}</span>
                      </div>
                    </div>

                    <div className="flex items-center gap-3">
                      <div className="w-9 h-9 rounded-full bg-slate-100 text-slate-600 flex items-center justify-center shrink-0">
                        <Calendar className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <span className="text-[11px] text-slate-400 block">Joining Date</span>
                        <span className="font-semibold text-slate-800 truncate block">
                          {formatJoinDate(selectedPerson.joiningDate)}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-3">
                      <div className="w-9 h-9 rounded-full bg-slate-100 text-slate-600 flex items-center justify-center shrink-0">
                        <Mail className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <span className="text-[11px] text-slate-400 block">Email</span>
                        <span className="font-semibold text-slate-800 truncate block">
                          {selectedPerson.email || 'Not shared'}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-3">
                      <div className="w-9 h-9 rounded-full bg-slate-100 text-slate-600 flex items-center justify-center shrink-0">
                        <Phone className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <span className="text-[11px] text-slate-400 block">Phone</span>
                        <span className="font-semibold text-slate-800 truncate block">
                          {selectedPerson.phone || 'Not shared'}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Reports To Card */}
                <div className="bg-white rounded-3xl border border-slate-200/80 shadow-xs p-5 space-y-3">
                  <h4 className="text-xs font-bold text-slate-800">Reports To</h4>
                  {selectedPerson.reportingManagerName === 'Not assigned' ? (
                    <p className="text-xs text-slate-400">No reporting manager assigned.</p>
                  ) : (
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        {managerPerson?.avatarUrl ? (
                          <img
                            src={getSharpAvatarUrl(managerPerson.avatarUrl, 128)}
                            alt={selectedPerson.reportingManagerName}
                            className="w-10 h-10 rounded-full object-cover border border-slate-200 shrink-0"
                          />
                        ) : (
                          <div className="w-10 h-10 rounded-full bg-[#d8f3dc] text-[#1b4332] text-xs font-bold flex items-center justify-center shrink-0">
                            {selectedPerson.reportingManagerName
                              .split(' ')
                              .filter(Boolean)
                              .map((p) => p[0])
                              .join('')
                              .slice(0, 2)
                              .toUpperCase() || 'RM'}
                          </div>
                        )}
                        <div className="min-w-0">
                          <p className="text-xs sm:text-sm font-bold text-slate-900 truncate">
                            {selectedPerson.reportingManagerName}
                          </p>
                          <p className="text-[11px] text-slate-500 truncate">
                            {managerPerson?.designation || 'Reporting Manager'}
                          </p>
                        </div>
                      </div>

                      {managerPerson && (
                        <button
                          type="button"
                          onClick={() => openProfile(managerPerson)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-emerald-50 hover:border-emerald-200 hover:text-[#1b4332] text-xs font-semibold text-slate-700 transition shrink-0 cursor-pointer"
                        >
                          <span>View Profile</span>
                          <span>&rarr;</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </>
            ) : (
              <div className="bg-white rounded-3xl border border-slate-200/80 shadow-xs p-5 space-y-3">
                <h4 className="text-xs font-bold text-slate-800">
                  Colleagues in {selectedPerson.teamName !== 'Unassigned' ? selectedPerson.teamName : selectedPerson.department}
                </h4>
                {peerColleagues.length === 0 ? (
                  <p className="text-xs text-slate-400 py-6 text-center">No other members found in this group.</p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {peerColleagues.map((peer) => {
                      const pInit =
                        peer.name
                          .split(' ')
                          .filter(Boolean)
                          .map((p) => p[0])
                          .join('')
                          .slice(0, 2)
                          .toUpperCase() || 'E';
                      return (
                        <div
                          key={peer.id}
                          className="p-3 rounded-2xl bg-slate-50/70 border border-slate-200/80 flex items-center justify-between gap-2.5"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            {peer.avatarUrl ? (
                              <img
                                src={getSharpAvatarUrl(peer.avatarUrl, 128)}
                                alt={peer.name}
                                className="w-9 h-9 rounded-full object-cover border border-slate-200 shrink-0"
                              />
                            ) : (
                              <div className="w-9 h-9 rounded-full bg-[#d8f3dc] text-[#1b4332] text-xs font-bold flex items-center justify-center shrink-0">
                                {pInit}
                              </div>
                            )}
                            <div className="min-w-0">
                              <p className="text-xs font-bold text-slate-900 truncate">{peer.name}</p>
                              <p className="text-[11px] text-slate-500 truncate">{peer.designation}</p>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => openProfile(peer)}
                            className="px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-emerald-50 text-[11px] font-semibold text-slate-700 cursor-pointer shrink-0"
                          >
                            View &rarr;
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-[calc(100dvh-64px)] w-full bg-[#F6FAF7] px-4 py-5 space-y-5 flex flex-col animate-in fade-in">
      {/* 1. Green Gradient Hero Banner (1298 x 119px baseline at 1648x928) */}
      <div className="relative overflow-hidden rounded-[20px] min-h-[112px] sm:min-h-[119px] px-6 sm:px-7 py-5 bg-gradient-to-r from-[#0A5C36] via-[#0E7A44] to-[#158A4A] shadow-sm flex items-center justify-between gap-4">
        <img
          src="/images/team-directory/assets/hero-waves.svg"
          alt=""
          aria-hidden="true"
          className="pointer-events-none select-none absolute inset-0 w-full h-full object-cover opacity-90"
        />
        <div className="relative z-10 min-w-0">
          <h1 className="text-[26px] sm:text-[32px] xl:text-[36px] font-bold text-white tracking-tight leading-[1.15]">
            Team &amp; Directory
          </h1>
          <p className="text-[15px] sm:text-[19px] xl:text-[23px] text-white/90 mt-1 font-normal leading-snug">
            View and manage your team members
          </p>
        </div>
        <img
          src="/images/team-directory/assets/hero-team.svg"
          alt="Team illustration"
          className="relative z-10 hidden sm:block h-[76px] xl:h-[90px] w-auto object-contain shrink-0 pointer-events-none select-none"
        />
      </div>

      {/* 2. Three Equal-Width Statistics Cards (~414 x 110px, gap 26px) */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 lg:gap-[26px]">
        <button
          type="button"
          onClick={() => {
            setActiveTab('all');
            setDeptFilter('All');
            setDesigFilter('All');
            setTeamFilter('All');
          }}
          className="text-left bg-white rounded-[18px] border border-[#E2EAE5] min-h-[104px] xl:min-h-[110px] px-5 xl:px-6 py-4 shadow-xs hover:border-[#166534]/40 hover:shadow-sm transition cursor-pointer flex items-center gap-4 xl:gap-5"
        >
          <div className="w-[68px] h-[54px] xl:w-[88px] xl:h-[68px] rounded-[16px] bg-[#EAF6EE] border border-[#D4ECDC] flex items-center justify-center shrink-0">
            <img src="/images/team-directory/assets/employee.svg" alt="" aria-hidden="true" className="w-7 h-7 xl:w-9 xl:h-9 object-contain" />
          </div>
          <div className="min-w-0">
            <span className="text-[13px] xl:text-[15px] font-medium text-[#64748B] block truncate">Total Employees</span>
            <p className="text-[26px] xl:text-[32px] font-bold text-[#111827] tabular-nums mt-1 leading-none">{activeCount}</p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('department')}
          className="text-left bg-white rounded-[18px] border border-[#E2EAE5] min-h-[104px] xl:min-h-[110px] px-5 xl:px-6 py-4 shadow-xs hover:border-[#166534]/40 hover:shadow-sm transition cursor-pointer flex items-center gap-4 xl:gap-5"
        >
          <div className="w-[68px] h-[54px] xl:w-[88px] xl:h-[68px] rounded-[16px] bg-[#EAF6EE] border border-[#D4ECDC] flex items-center justify-center shrink-0">
            <img src="/images/team-directory/assets/department.svg" alt="" aria-hidden="true" className="w-7 h-7 xl:w-9 xl:h-9 object-contain" />
          </div>
          <div className="min-w-0">
            <span className="text-[13px] xl:text-[15px] font-medium text-[#64748B] block truncate">Departments</span>
            <p className="text-[26px] xl:text-[32px] font-bold text-[#111827] tabular-nums mt-1 leading-none">{departmentOptions.length}</p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('team')}
          className="text-left bg-white rounded-[18px] border border-[#E2EAE5] min-h-[104px] xl:min-h-[110px] px-5 xl:px-6 py-4 shadow-xs hover:border-[#166534]/40 hover:shadow-sm transition cursor-pointer flex items-center gap-4 xl:gap-5"
        >
          <div className="w-[68px] h-[54px] xl:w-[88px] xl:h-[68px] rounded-[16px] bg-[#EAF6EE] border border-[#D4ECDC] flex items-center justify-center shrink-0">
            <img src="/images/team-directory/assets/team.svg" alt="" aria-hidden="true" className="w-7 h-7 xl:w-9 xl:h-9 object-contain" />
          </div>
          <div className="min-w-0">
            <span className="text-[13px] xl:text-[15px] font-medium text-[#64748B] block truncate">Teams</span>
            <p className="text-[26px] xl:text-[32px] font-bold text-[#111827] tabular-nums mt-1 leading-none">{teamOptions.length}</p>
          </div>
        </button>
      </div>

      <div className="space-y-5 flex-1">

      {/* 3. All Employees Pill & Export Button Row */}
      <div className="relative z-10 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setActiveTab('all')}
            className={`inline-flex items-center justify-center gap-2 px-5 h-[42px] rounded-full text-[13px] xl:text-[14px] font-semibold border transition cursor-pointer whitespace-nowrap ${
              activeTab === 'all'
                ? 'bg-[#166534] text-white border-[#166534] shadow-xs'
                : 'bg-white text-[#111827] border-[#E2EAE5] hover:bg-[#E5F5EB]/60'
            }`}
          >
            <Users className="w-4 h-4 shrink-0" />
            <span>All Employees ({people.length})</span>
          </button>
        </div>

        <button
          type="button"
          onClick={handleExportCsv}
          disabled={filteredPeople.length === 0}
          className="hidden sm:inline-flex items-center gap-2 px-5 h-[42px] rounded-[12px] border border-[#E2EAE5] bg-white hover:bg-[#E5F5EB]/60 text-[13px] xl:text-[14px] font-semibold text-[#111827] shadow-xs transition cursor-pointer disabled:opacity-50"
        >
          <Download className="w-4 h-4 text-[#166534]" />
          <span>Export</span>
        </button>
      </div>

      {/* 4. Single Horizontal Search & Filter Row */}
      <form onSubmit={applySearchNow} className="relative z-10 flex flex-col lg:flex-row lg:items-center gap-3">
        <div className="flex items-center gap-2 flex-1 min-w-0">
          <div className="relative flex-1 min-w-0">
            <Search className="w-[18px] h-[18px] text-[#64748B] absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => {
                setSearchInput(e.target.value);
                setAppliedSearch(e.target.value);
              }}
              placeholder="Search employees by name..."
              className="w-full h-[46px] xl:h-[50px] pl-11 pr-4 rounded-[12px] border border-[#E2EAE5] bg-white text-[14px] text-[#111827] placeholder:text-[#64748B] focus:outline-none focus:border-[#166534]"
            />
          </div>

          <button
            type="button"
            onClick={handleExportCsv}
            disabled={filteredPeople.length === 0}
            className="sm:hidden shrink-0 inline-flex items-center gap-1.5 px-3.5 h-[46px] rounded-[12px] border border-[#E2EAE5] bg-white hover:bg-[#E5F5EB]/60 text-xs font-semibold text-[#111827] shadow-xs transition cursor-pointer disabled:opacity-50"
          >
            <Download className="w-4 h-4 text-[#166534]" />
            <span>Export</span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 lg:flex lg:items-center gap-3 shrink-0">
          <div className="lg:w-[175px]">
            <ThemedSelect
              value={deptFilter}
              onChange={(e) => {
                setDeptFilter(e.target.value);
                setActiveTab('all');
              }}
              className="w-full h-[46px] xl:h-[50px] px-3.5 rounded-[12px] border border-[#E2EAE5] bg-white text-[13px] font-medium text-[#111827] focus:outline-none focus:border-[#166534] cursor-pointer"
            >
              <option value="All">All Departments</option>
              {departmentOptions.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </ThemedSelect>
          </div>

          <div className="lg:w-[140px]">
            <ThemedSelect
              value={teamFilter}
              onChange={(e) => {
                setTeamFilter(e.target.value);
                setActiveTab('all');
              }}
              className="w-full h-[46px] xl:h-[50px] px-3.5 rounded-[12px] border border-[#E2EAE5] bg-white text-[13px] font-medium text-[#111827] focus:outline-none focus:border-[#166534] cursor-pointer"
            >
              <option value="All">All Teams</option>
              {teamOptions.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </ThemedSelect>
          </div>

          <div className="lg:w-[125px]">
            <ThemedSelect
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setActiveTab('all');
              }}
              className="w-full h-[46px] xl:h-[50px] px-3.5 rounded-[12px] border border-[#E2EAE5] bg-white text-[13px] font-medium text-[#111827] focus:outline-none focus:border-[#166534] cursor-pointer"
            >
              <option value="All">All Status</option>
              <option value="Active">Active</option>
              <option value="Inactive">Inactive</option>
            </ThemedSelect>
          </div>

          <button
            type="submit"
            className="sm:col-span-3 lg:w-auto h-[46px] xl:h-[50px] px-5 rounded-[12px] bg-[#166534] hover:bg-[#14532D] text-white text-[14px] font-semibold inline-flex items-center justify-center gap-2 transition cursor-pointer shadow-xs shrink-0 whitespace-nowrap"
          >
            <Search className="w-4 h-4 shrink-0" />
            <span>Search</span>
          </button>
        </div>
      </form>

      {/* 5. Main Content Area */}
      {error ? (
        <div className="bg-white rounded-2xl border border-rose-200 p-8 text-center text-xs text-rose-700">
          {error}
        </div>
      ) : loading && people.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200/80 py-14 flex items-center justify-center gap-2 text-xs text-slate-500">
          <Loader2 className="w-4 h-4 animate-spin text-[#2d6a4f]" />
          <span>Loading company directory...</span>
        </div>
      ) : activeTab === 'department' ? (
        <div className="relative z-10 grid grid-cols-2 lg:grid-cols-3 gap-2.5 sm:gap-4">
          {departmentBreakdown.length === 0 ? (
            <div className="col-span-full bg-white rounded-[18px] border border-[#E2EAE5] p-10 text-center text-xs text-[#64748B]">
              No departments found.
            </div>
          ) : (
            departmentBreakdown.map((dept) => (
              <button
                key={dept.name}
                type="button"
                onClick={() => {
                  setDeptFilter(dept.name);
                  setActiveTab('all');
                }}
                className="relative overflow-hidden text-left bg-gradient-to-br from-white via-[#F7FBF9] to-[#EDF7F1] rounded-[18px] border border-[#DCEBE2] p-3.5 sm:p-5 shadow-xs hover:border-[#166534]/40 hover:shadow-sm transition cursor-pointer flex items-center justify-between gap-2 sm:gap-3"
              >
                <div aria-hidden="true" className="pointer-events-none absolute -right-5 -bottom-5 w-20 h-20 rounded-full bg-[#166534]/[0.05]" />
                <div className="relative z-10 flex items-center gap-2.5 sm:gap-3.5 min-w-0">
                  <div className="w-9 h-9 sm:w-11 sm:h-11 rounded-xl sm:rounded-2xl border border-[#CBEAD8] bg-white/80 text-[#166534] flex items-center justify-center shrink-0">
                    <Building2 className="w-4 h-4 sm:w-5 sm:h-5" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-[13px] sm:text-[15px] font-semibold text-[#111827] truncate">{dept.name}</p>
                    <p className="text-[11px] sm:text-xs text-[#64748B] truncate">{dept.count} {dept.count === 1 ? 'Employee' : 'Employees'}</p>
                  </div>
                </div>
                <ChevronRight className="relative z-10 w-4 h-4 text-[#64748B] shrink-0 hidden sm:block" />
              </button>
            ))
          )}
        </div>
      ) : activeTab === 'team' ? (
        <div className="relative z-10 grid grid-cols-2 lg:grid-cols-3 gap-2.5 sm:gap-4">
          {teamBreakdown.length === 0 ? (
            <div className="col-span-full bg-white rounded-[18px] border border-[#E2EAE5] p-10 text-center text-xs text-[#64748B]">
              No teams configured yet.
            </div>
          ) : (
            teamBreakdown.map((tm) => (
              <button
                key={tm.name}
                type="button"
                onClick={() => {
                  setTeamFilter(tm.name);
                  setActiveTab('all');
                }}
                className="relative overflow-hidden text-left bg-gradient-to-br from-white via-[#F7FBF9] to-[#EDF7F1] rounded-[18px] border border-[#DCEBE2] p-3.5 sm:p-5 shadow-xs hover:border-[#166534]/40 hover:shadow-sm transition cursor-pointer flex items-center justify-between gap-2 sm:gap-3"
              >
                <div aria-hidden="true" className="pointer-events-none absolute -right-5 -bottom-5 w-20 h-20 rounded-full bg-[#166534]/[0.05]" />
                <div className="relative z-10 flex items-center gap-2.5 sm:gap-3.5 min-w-0">
                  <div className="w-9 h-9 sm:w-11 sm:h-11 rounded-xl sm:rounded-2xl border border-[#CBEAD8] bg-white/80 text-[#166534] flex items-center justify-center shrink-0">
                    <UsersRound className="w-4 h-4 sm:w-5 sm:h-5" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-[13px] sm:text-[15px] font-semibold text-[#111827] truncate">{tm.name}</p>
                    <p className="text-[11px] sm:text-xs text-[#64748B] truncate">
                      Lead: {tm.leaderName} • {tm.count} {tm.count === 1 ? 'Member' : 'Members'}
                    </p>
                  </div>
                </div>
                <ChevronRight className="relative z-10 w-4 h-4 text-[#64748B] shrink-0 hidden sm:block" />
              </button>
            ))
          )}
        </div>
      ) : filteredPeople.length === 0 ? (
        <div className="relative z-10 bg-white rounded-[18px] border border-[#E2EAE5] p-12 text-center space-y-2">
          <p className="text-sm font-semibold text-[#111827]">No matching employees found</p>
          <p className="text-xs text-[#64748B]">Try clearing your search or filter selections.</p>
          {(appliedSearch || deptFilter !== 'All' || desigFilter !== 'All' || teamFilter !== 'All' || statusFilter !== 'All') && (
            <button
              type="button"
              onClick={() => {
                setSearchInput('');
                setAppliedSearch('');
                setDeptFilter('All');
                setDesigFilter('All');
                setTeamFilter('All');
                setStatusFilter('All');
              }}
              className="mt-2 px-4 py-2 rounded-[12px] bg-[#E5F5EB] text-[#166534] text-xs font-semibold cursor-pointer"
            >
              Reset Filters
            </button>
          )}
        </div>
      ) : (
        <>
          {/* 5. Three-Column Employee Profile Card Grid (~416 x 220px, gap 20px, p-6) */}
          <div className="relative z-10 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
            {paginatedPeople.map((person) => {
              const initials =
                person.name
                  .split(' ')
                  .filter(Boolean)
                  .map((p) => p[0])
                  .join('')
                  .slice(0, 2)
                  .toUpperCase() || 'E';

              return (
                <div
                  key={`${person.id}-${person.name}`}
                  className="relative overflow-hidden bg-gradient-to-br from-white via-[#F9FCFA] to-[#EDF8F1] rounded-[18px] border border-[#DCEBE2] min-h-[210px] xl:min-h-[220px] p-6 shadow-xs hover:border-[#166534]/40 hover:shadow-md hover:-translate-y-0.5 transition-all duration-200 flex flex-col justify-between gap-4"
                >
                  <img
                    src="/images/team-directory/assets/card-wave.svg"
                    alt=""
                    aria-hidden="true"
                    className="pointer-events-none select-none absolute bottom-0 right-0 w-40 h-auto opacity-85"
                  />
                  {/* Top: 78x78 Circular Avatar + Name (23px) + Role (18px) */}
                  <div className="relative z-10 flex items-start justify-between gap-3">
                    <div className="flex items-center gap-4 min-w-0">
                      {person.avatarUrl ? (
                        <img
                          src={getSharpAvatarUrl(person.avatarUrl, 160)}
                          alt={person.name}
                          className="w-[64px] h-[64px] xl:w-[78px] xl:h-[78px] rounded-full object-cover border-2 border-white shadow-xs shrink-0"
                        />
                      ) : (
                        <div className="w-[64px] h-[64px] xl:w-[78px] xl:h-[78px] rounded-full bg-[#DCFCE7] border border-[#166534]/15 text-[#166534] text-xl font-bold flex items-center justify-center shrink-0">
                          {initials}
                        </div>
                      )}
                      <div className="min-w-0">
                        <h4 className="text-[19px] xl:text-[23px] font-bold text-[#111827] leading-tight break-words">{person.name}</h4>
                        <p className="text-[14px] xl:text-[18px] font-medium text-[#64748B] mt-1 break-words leading-snug">{person.designation}</p>
                      </div>
                    </div>
                  </div>

                  {/* Middle: Department & Team */}
                  <div className="relative z-10 flex flex-wrap items-center gap-x-5 gap-y-2 text-[14px] xl:text-[15px] text-[#64748B] pt-3 border-t border-[#E2EAE5]/80">
                    <span className="inline-flex items-center gap-1.5 min-w-0">
                      <Building2 className="w-4 h-4 text-[#64748B] shrink-0" />
                      <span className="font-medium text-[#111827]">{person.department}</span>
                    </span>
                    <span className="inline-flex items-center gap-1.5 min-w-0">
                      <Users className="w-4 h-4 text-[#64748B] shrink-0" />
                      <span className="font-medium text-[#111827]">{person.teamName || 'Unassigned'}</span>
                    </span>
                  </div>

                  {/* Bottom: Reports To + View Profile */}
                  <div className="relative z-10 flex items-center justify-between gap-3 pt-1">
                    <span className="inline-flex items-center gap-1.5 text-[13px] xl:text-[14px] text-[#64748B] min-w-0">
                      <UserRound className="w-4 h-4 text-[#64748B] shrink-0" />
                      <span className="truncate">
                        Reports To:{' '}
                        <strong className="text-[#111827] font-semibold">
                          {person.reportingManagerName || 'Not assigned'}
                        </strong>
                      </span>
                    </span>

                    <button
                      type="button"
                      onClick={() => openProfile(person)}
                      className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-full border border-[#CBEAD8] bg-[#F2FBF5] hover:bg-[#166534] hover:border-[#166534] hover:text-white text-[13px] xl:text-[14px] font-semibold text-[#166534] transition shrink-0 cursor-pointer"
                    >
                      <span>View Profile</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {/* 6. Pagination Footer */}
          <div className="relative z-10 flex flex-wrap items-center justify-between gap-3 pt-2">
            <span className="text-[14px] xl:text-[15px] text-[#64748B]">
              Showing {startIdx} – {endIdx} of {filteredPeople.length} employees
            </span>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="w-9 h-9 xl:w-10 xl:h-10 rounded-[10px] border border-[#E2EAE5] bg-white flex items-center justify-center text-[#64748B] hover:bg-[#E5F5EB]/60 disabled:opacity-40 cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              {Array.from({ length: totalPages }, (_, i) => i + 1).map((num) => (
                <button
                  key={num}
                  type="button"
                  onClick={() => setPage(num)}
                  className={`w-9 h-9 xl:w-10 xl:h-10 rounded-[10px] text-[13px] xl:text-[14px] font-semibold border transition cursor-pointer ${
                    num === safePage
                      ? 'bg-[#166534] text-white border-[#166534]'
                      : 'bg-white text-[#64748B] border-[#E2EAE5] hover:bg-[#E5F5EB]/60'
                  }`}
                >
                  {num}
                </button>
              ))}
              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="w-9 h-9 xl:w-10 xl:h-10 rounded-[10px] border border-slate-200 bg-white flex items-center justify-center text-slate-600 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </>
      )}
      </div>
    </div>
  );
};
